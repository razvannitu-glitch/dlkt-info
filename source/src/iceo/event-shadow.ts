import type {EvidenceCard} from './contracts.js';
import {groupStories} from './story-grouping.js';
import {reviewedEventFingerprint,type EventFingerprint} from './event-identity.js';

export const EVENT_SHADOW_VERSION='dlkt-event-shadow-1' as const;
type Decision='same'|'different'|'abstain';
export interface EventPairLabel {readonly leftId:string;readonly rightId:string;readonly sameEvent:boolean}
export interface PairScore {
 readonly truePositive:number;readonly falsePositive:number;readonly trueNegative:number;readonly falseNegative:number;
 readonly abstainedPositive:number;readonly abstainedNegative:number;readonly precision:number|null;readonly recall:number|null;readonly coverage:number|null;
}
export interface ShadowEvent {readonly eventKey:string;readonly originalIds:readonly string[]}
export interface EventShadowReport {
 readonly version:typeof EVENT_SHADOW_VERSION;readonly inputOriginals:number;readonly baselineOriginals:number;
 readonly baselineExcluded:number;readonly baselineGroups:number;readonly identifiedOriginals:number;
 readonly abstainedOriginalIds:readonly string[];readonly conflictingEventKeys:readonly string[];
 readonly events:readonly ShadowEvent[];readonly labeledPairs:number;readonly baseline:PairScore;readonly shadow:PairScore;
}
const MAX_ORIGINALS=5000,MAX_PAIRS=20000;
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const lexical=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const ratio=(numerator:number,denominator:number):number|null=>denominator===0?null:numerator/denominator;
function score(labels:readonly EventPairLabel[],decide:(a:string,b:string)=>Decision):PairScore {
 let truePositive=0,falsePositive=0,trueNegative=0,falseNegative=0,abstainedPositive=0,abstainedNegative=0;
 for(const label of labels){
  const prediction=decide(label.leftId,label.rightId);
  if(prediction==='abstain'){if(label.sameEvent)abstainedPositive++;else abstainedNegative++;}
  else if(prediction==='same'){if(label.sameEvent)truePositive++;else falsePositive++;}
  else {if(label.sameEvent)falseNegative++;else trueNegative++;}
 }
 return Object.freeze({truePositive,falsePositive,trueNegative,falseNegative,abstainedPositive,abstainedNegative,
  precision:ratio(truePositive,truePositive+falsePositive),recall:ratio(truePositive,truePositive+falseNegative+abstainedPositive),
  coverage:ratio(truePositive+falsePositive+trueNegative+falseNegative,labels.length)});
}
function validateLabels(labels:readonly EventPairLabel[],eligible:ReadonlyMap<string,EvidenceCard>):void {
 const pairs=new Set<string>();
 for(const label of labels){
  if(!object(label)||Object.keys(label).length!==3||typeof label.leftId!=='string'||typeof label.rightId!=='string'
   ||typeof label.sameEvent!=='boolean'||label.leftId===label.rightId||!eligible.has(label.leftId)||!eligible.has(label.rightId))throw Error('EVENT_SHADOW_LABEL_INVALID');
  const key=JSON.stringify([label.leftId,label.rightId].sort(lexical));
  if(pairs.has(key))throw Error('EVENT_SHADOW_LABEL_DUPLICATE');pairs.add(key);
 }
}
/** Read-only laboratory over an already eligible corpus. No network, storage,
 * model, publishing side effect or public reader import. Evidence and labels
 * must originate from separately reviewed inputs, not the output being scored.
 * Unreviewed and conflicting identities abstain; they are not negative labels. */
export function evaluateEventShadow(
 originals:readonly EvidenceCard[],evidence:readonly unknown[],labels:readonly EventPairLabel[]=[],
):EventShadowReport {
 if(!Array.isArray(originals)||originals.length>MAX_ORIGINALS||!Array.isArray(evidence)||evidence.length>MAX_ORIGINALS
  ||!Array.isArray(labels)||labels.length>MAX_PAIRS)throw Error('EVENT_SHADOW_INPUT_INVALID');
 const groups=groupStories(originals),eligible=new Map<string,EvidenceCard>(),baselineKeys=new Map<string,string>();
 for(const group of groups)for(const card of [group.card,...group.related]){
  if(eligible.has(card.id))throw Error('EVENT_SHADOW_BASELINE_CONFLICT');
  eligible.set(card.id,card);baselineKeys.set(card.id,group.key);
 }
 validateLabels(labels,eligible);
 const byCard=new Map<string,unknown[]>();
 for(const entry of evidence){
  if(!object(entry)||typeof entry.cardId!=='string'||!eligible.has(entry.cardId))continue;
  const list=byCard.get(entry.cardId)??[];list.push(entry);byCard.set(entry.cardId,list);
 }
 const fingerprints=new Map<string,EventFingerprint>(),signatures=new Map<string,Set<string>>();
 for(const [id,card] of eligible){
  const entries=byCard.get(id);
  // One reviewed assertion per original revision; duplicate/conflicting review
  // entries cannot be selected by input ordering.
  if(entries?.length!==1)continue;
  const fp=reviewedEventFingerprint(card,entries[0]);if(!fp)continue;
  fingerprints.set(id,fp);const values=signatures.get(fp.key)??new Set<string>();values.add(fp.signature);signatures.set(fp.key,values);
 }
 const conflicting=[...signatures].filter(([,values])=>values.size!==1).map(([key])=>key).sort(lexical),conflicts=new Set(conflicting);
 const members=new Map<string,string[]>(),abstained:string[]=[];
 for(const id of eligible.keys()){
  const fp=fingerprints.get(id);
  if(!fp||conflicts.has(fp.key)){abstained.push(id);fingerprints.delete(id);continue;}
  const ids=members.get(fp.key)??[];ids.push(id);members.set(fp.key,ids);
 }
 const events=[...members].sort(([a],[b])=>lexical(a,b)).map(([eventKey,ids])=>Object.freeze({eventKey,originalIds:Object.freeze(ids.sort(lexical))}));
 const identifiedOriginals=fingerprints.size;
 if(identifiedOriginals+abstained.length!==eligible.size)throw Error('EVENT_SHADOW_SOURCE_LOSS');
 return Object.freeze({version:EVENT_SHADOW_VERSION,inputOriginals:originals.length,baselineOriginals:eligible.size,
  baselineExcluded:originals.length-eligible.size,baselineGroups:groups.length,identifiedOriginals,
  abstainedOriginalIds:Object.freeze(abstained.sort(lexical)),conflictingEventKeys:Object.freeze(conflicting),
  events:Object.freeze(events),labeledPairs:labels.length,
  baseline:score(labels,(a,b)=>baselineKeys.get(a)===baselineKeys.get(b)?'same':'different'),
  shadow:score(labels,(a,b)=>{
   const left=fingerprints.get(a),right=fingerprints.get(b);
   if(!left||!right||left.authority!==right.authority)return 'abstain';
   return left.key===right.key?'same':'different';
  })});
}
