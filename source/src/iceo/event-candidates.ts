import type {EvidenceCard} from './contracts.js';
import {normalizeEventIdentity,type EventIdentity} from './event-identity.js';
import {createEventMentionExtractor,validEventIdentifier,type EventAliasDefinition,type EventExtraction,type EventMentionKind} from './event-extraction.js';

export const EVENT_CANDIDATE_VERSION='dlkt-event-candidate-1' as const;
export interface EventCatalogEntry {
 readonly event:EventIdentity;readonly actionIds:readonly string[];
 readonly reviewRef:string;readonly authorityUrl:string;
}
/** Intentionally not ReviewedEventEvidence: an automatic suggestion cannot
 * masquerade as an authorized, source-revision-bound review. */
export interface EventCandidate {
 readonly authority:string;readonly eventId:string;readonly registryReviewRef:string;
 readonly printedDateMatched:boolean;readonly scopeOrigin:'title'|'publisher-metadata';
}
export type EventCandidateStatus='candidate-for-review'|'needs-date'|'ambiguous'|'unresolved'|'ineligible'|'capacity';
export interface EventCandidateResult {
 readonly version:typeof EVENT_CANDIDATE_VERSION;readonly cardId:string;
 readonly status:EventCandidateStatus;readonly extraction:EventExtraction|null;
 readonly candidates:readonly EventCandidate[];
}
export interface EventCandidateResolver {
 readonly registrySize:number;resolve(card:EvidenceCard):EventCandidateResult;
}
const MAX_EVENTS=5000,MAX_SCOPE_CANDIDATES=256,MAX_OUTPUT=16;
const lexical=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const https=(value:unknown):value is string=>{
 if(typeof value!=='string'||value.length>2048)return false;
 try{const u=new URL(value);return u.protocol==='https:'&&u.href===value&&!u.username&&!u.password&&!u.port&&!u.hash;}catch{return false;}
};
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function mentions(extraction:EventExtraction,kind:EventMentionKind,titleOnly:boolean):Set<string>{
 return new Set(extraction.mentions.filter(m=>m.kind===kind&&(!titleOnly||m.origin==='title')).map(m=>m.id));
}
/** The registry is supplied by a separately authorized reviewer, not by publisher
 * metadata. This code validates shape, not authenticity. A candidate is a
 * search suggestion; missing/competing dates or evidence never become event facts. */
export function createEventCandidateResolver(aliases:readonly EventAliasDefinition[],registry:readonly EventCatalogEntry[]):EventCandidateResolver {
 if(!Array.isArray(registry)||registry.length>MAX_EVENTS)throw Error('EVENT_CANDIDATE_REGISTRY_INVALID');
 const extractor=createEventMentionExtractor(aliases),seen=new Set<string>(),byScope=new Map<string,EventCatalogEntry[]>();
 for(const entry of registry){
  if(!object(entry)||Object.keys(entry).length!==4||!validEventIdentifier(entry.reviewRef)||!https(entry.authorityUrl)
   ||!Array.isArray(entry.actionIds)||entry.actionIds.length===0||entry.actionIds.length>16
   ||!entry.actionIds.every(id=>validEventIdentifier(id)&&extractor.has('action',id))
   ||new Set(entry.actionIds).size!==entry.actionIds.length)throw Error('EVENT_CANDIDATE_ENTRY_INVALID');
  const event=normalizeEventIdentity(entry.event);
  if(!event||!extractor.has('scope',event.scopeId)||event.participants.some(p=>!extractor.has('entity',p.entityId))
   ||event.locationId!==null&&!extractor.has('place',event.locationId))throw Error('EVENT_CANDIDATE_ENTRY_INVALID');
  const key=JSON.stringify([event.authority,event.eventId]);if(seen.has(key))throw Error('EVENT_CANDIDATE_EVENT_DUPLICATE');seen.add(key);
  // Copy the normalized registry, rather than retaining caller-owned arrays.
  const stored:EventCatalogEntry={event,actionIds:[...entry.actionIds] as string[],reviewRef:entry.reviewRef,authorityUrl:entry.authorityUrl};
  const items=byScope.get(event.scopeId)??[];items.push(stored);byScope.set(event.scopeId,items);
 }
 return Object.freeze({registrySize:seen.size,resolve:(card:EvidenceCard):EventCandidateResult=>{
  const extraction=extractor.extract(card);
  const result=(status:EventCandidateStatus,candidates:readonly EventCandidate[]=[]):EventCandidateResult=>Object.freeze({
   version:EVENT_CANDIDATE_VERSION,cardId:typeof card?.id==='string'?card.id:'',status,extraction,candidates:Object.freeze([...candidates])});
  if(!extraction)return result('ineligible');
  if(extraction.overflow)return result('capacity');
  if(extraction.ambiguousTitle||extraction.invalidDate||extraction.printedDates.length>1)return result('ambiguous');
  const entities=mentions(extraction,'entity',true),actions=mentions(extraction,'action',true),
   titleScopes=mentions(extraction,'scope',true),allScopes=mentions(extraction,'scope',false),places=mentions(extraction,'place',true);
  // Title-level entities and actions must be present. Metadata may suggest a
  // scope but must be bound to the exact original by validArticleSubject.
  if(entities.size===0||actions.size===0||allScopes.size===0)return result('unresolved');
  if(titleScopes.size>1||allScopes.size>1||places.size>1||titleScopes.size===0&&extraction.ambiguousMetadata)return result('ambiguous');
  const scope=[...allScopes][0];if(scope===undefined)return result('unresolved');
  const entries=byScope.get(scope)??[];if(entries.length>MAX_SCOPE_CANDIDATES)return result('capacity');
  const date=extraction.printedDates[0],proposals:EventCandidate[]=[];
  for(const entry of entries){
   const event=entry.event,participants=new Set(event.participants.map(p=>p.entityId));
   // Do not infer roles from mention order; the registry supplies possible roles.
   if(participants.size!==entities.size||[...participants].some(id=>!entities.has(id)))continue;
   if(!entry.actionIds.some(id=>actions.has(id))||[...actions].some(id=>!entry.actionIds.includes(id)))continue;
   if(places.size&&(!event.locationId||!places.has(event.locationId)))continue;
   if(date!==undefined&&date!==event.eventDate)continue;
   if(proposals.length>=MAX_OUTPUT)return result('capacity');
   proposals.push(Object.freeze({authority:event.authority,eventId:event.eventId,registryReviewRef:entry.reviewRef,
    printedDateMatched:date!==undefined,scopeOrigin:titleScopes.size?'title':'publisher-metadata'}));
  }
  proposals.sort((a,b)=>lexical(a.authority,b.authority)||lexical(a.eventId,b.eventId));
  return result(proposals.length===0?'unresolved':proposals.length>1?'ambiguous':date===undefined?'needs-date':'candidate-for-review',proposals);
 }});
}
