import type {EvidenceCard} from './contracts.js';
import {validArticleSubject} from './article-subject.js';

/** Suggestions only. A printed mention is not an assertion about an event,
 * participant role, location, outcome or independently verified fact. */
export const EVENT_EXTRACTION_VERSION='dlkt-event-extraction-1' as const;
export type EventMentionKind='entity'|'scope'|'place'|'action';
export type MentionOrigin='title'|'publisher-section'|'publisher-keyword';
export interface EventAliasDefinition {
 readonly kind:EventMentionKind;readonly id:string;readonly aliases:readonly string[];
}
export interface EventMention {
 readonly kind:EventMentionKind;readonly id:string;readonly origin:MentionOrigin;
 readonly fieldIndex:number;readonly start:number;readonly end:number;
}
export interface EventExtraction {
 readonly version:typeof EVENT_EXTRACTION_VERSION;readonly cardId:string;readonly sourceUrl:string;readonly contentHash:string;
 readonly mentions:readonly EventMention[];readonly printedDates:readonly string[];
 readonly invalidDate:boolean;readonly ambiguousTitle:boolean;readonly ambiguousMetadata:boolean;readonly overflow:boolean;
}
interface AliasTarget {readonly kind:EventMentionKind;readonly id:string}
interface TrieNode {readonly next:Map<string,TrieNode>;readonly targets:Map<string,AliasTarget>}
interface Token {readonly word:string;readonly start:number;readonly end:number}
export interface EventMentionExtractor {
 readonly aliasCount:number;has(kind:EventMentionKind,id:string):boolean;
 extract(card:EvidenceCard):EventExtraction|null;
}
const MAX_DEFINITIONS=5000,MAX_ALIASES=20000,MAX_ALIAS_WORDS=12,MAX_MENTIONS=128,MAX_TITLE=4000;
const KINDS=new Set<string>(['entity','scope','place','action']);
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export const validEventIdentifier=(value:unknown):value is string=>typeof value==='string'&&value.length<=128&&/^[a-z0-9][a-z0-9._:-]*$/u.test(value);
const lexical=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const segmenter=new Intl.Segmenter('und',{granularity:'word'});
const normal=(value:string):string=>value.normalize('NFKC').toLowerCase();
function tokens(value:string):Token[]{
 // Offsets always refer to the unchanged original UTF-16 string. We normalize
 // each token, not the entire source. Punctuation is not a wildcard within a token.
 return [...segmenter.segment(value)].flatMap(part=>part.isWordLike?[{word:normal(part.segment),start:part.index,end:part.index+part.segment.length}]:[]);
}
function https(value:unknown):value is string {
 if(typeof value!=='string'||value.length>2048)return false;
 try{const u=new URL(value);return u.protocol==='https:'&&u.href===value&&!u.username&&!u.password&&!u.port&&!u.hash;}catch{return false;}
}
const validDate=(value:string):boolean=>{
 const parsed=Date.parse(value+'T00:00:00.000Z');
 return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===value;
};
// Explicit dates only. Never infer an event date from publication time or URL.
// Numeric DD/MM and MM/DD are intentionally unsupported.
const monthNames:readonly string[]=[
 'january ianuarie janvier enero gennaio januar','february februarie fevrier février febrero febbraio februar',
 'march martie mars marzo marzo märz','april aprilie avril abril aprile','may mai mayo maggio','june iunie juin junio giugno juni',
 'july iulie juillet julio luglio juli','august august aout août agosto','september septembrie septembre septiembre settembre',
 'october octombrie octobre octubre ottobre oktober','november noiembrie novembre noviembre','december decembrie décembre decembre diciembre dicembre dezember'
];
const MONTHS=new Map(monthNames.flatMap((names,index)=>names.split(' ').map(name=>[name,index+1] as const)));
const monthPattern=[...MONTHS.keys()].sort((a,b)=>b.length-a.length||lexical(a,b)).join('|');
function printedDates(title:string):{dates:string[];invalid:boolean}{
 const input=normal(title),dates=new Set<string>();let invalid=false;
 const add=(y:number,m:number,d:number):void=>{
  const date=String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  if(!validDate(date)){invalid=true;return;}dates.add(date);
 };
 for(const match of input.matchAll(/(?<![\p{L}\p{N}])((?:19|20)\d{2})-(\d{2})-(\d{2})(?![\p{L}\p{N}])/gu))add(Number(match[1]),Number(match[2]),Number(match[3]));
 for(const match of input.matchAll(new RegExp('(?<![\\p{L}\\p{N}])(\\d{1,2})\\.?\\s+(?:de\\s+)?('+monthPattern+')\\s+(?:de\\s+)?((?:19|20)\\d{2})(?![\\p{L}\\p{N}])','gu')))
  add(Number(match[3]),MONTHS.get(match[2]??'')??0,Number(match[1]));
 for(const match of input.matchAll(new RegExp('(?<![\\p{L}\\p{N}])('+monthPattern+')\\s+(\\d{1,2}),?\\s+((?:19|20)\\d{2})(?![\\p{L}\\p{N}])','gu')))
  add(Number(match[3]),MONTHS.get(match[1]??'')??0,Number(match[2]));
 for(const match of input.matchAll(/(?<!\d)((?:19|20)\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日/gu))add(Number(match[1]),Number(match[2]),Number(match[3]));
 return {dates:[...dates].sort(lexical),invalid};
}
const node=():TrieNode=>({next:new Map(),targets:new Map()});
const targetKey=(kind:EventMentionKind,id:string):string=>JSON.stringify([kind,id]);
/** A caller-supplied, reviewed multilingual alias dictionary is compiled once.
 * Longest complete token sequence wins; collisions are surfaced, not guessed.
 * No general-purpose NER, translation, location inference or external request. */
export function createEventMentionExtractor(definitions:readonly EventAliasDefinition[]):EventMentionExtractor {
 if(!Array.isArray(definitions)||definitions.length>MAX_DEFINITIONS)throw Error('EVENT_ALIAS_CATALOG_INVALID');
 const root=node(),known=new Set<string>();let aliasCount=0;
 for(const definition of definitions){
  if(!object(definition)||Object.keys(definition).length!==3||typeof definition.kind!=='string'||!KINDS.has(definition.kind)
   ||!validEventIdentifier(definition.id)||!Array.isArray(definition.aliases)||definition.aliases.length===0||definition.aliases.length>32)
   throw Error('EVENT_ALIAS_DEFINITION_INVALID');
  const kind=definition.kind as EventMentionKind,id=definition.id,key=targetKey(kind,id);
  if(known.has(key))throw Error('EVENT_ALIAS_TARGET_DUPLICATE');known.add(key);
  const ownAliases=new Set<string>();
  for(const alias of definition.aliases){
   if(typeof alias!=='string'||alias.length<2||alias.length>160||/[\u0000-\u001f\u007f<>]/u.test(alias))throw Error('EVENT_ALIAS_TEXT_INVALID');
   const words=tokens(alias).map(token=>token.word);
   if(words.length===0||words.length>MAX_ALIAS_WORDS)throw Error('EVENT_ALIAS_TEXT_INVALID');
   const normalized=JSON.stringify(words);
   // Punctuation-equivalent and case-equivalent spellings are redundant, not
   // independent signals. Deduplicate inside one target only.
   if(ownAliases.has(normalized))continue;ownAliases.add(normalized);
   if(++aliasCount>MAX_ALIASES)throw Error('EVENT_ALIAS_CAPACITY');
   let current=root;
   for(const word of words){let next=current.next.get(word);if(!next){next=node();current.next.set(word,next);}current=next;}
   current.targets.set(key,Object.freeze({kind,id}));
  }
 }
 function scan(value:string,origin:MentionOrigin,fieldIndex:number,mentions:EventMention[]):{ambiguous:boolean;overflow:boolean}{
  const words=tokens(value);let ambiguous=false;
  for(let i=0;i<words.length;){
   let current=root,best:TrieNode|undefined,end=i;
   for(let j=i;j<Math.min(words.length,i+MAX_ALIAS_WORDS);j++){
    const word=words[j];if(!word)break;
    // Do not match aliases across sentence boundaries or clause punctuation.
    const previous=words[j-1];if(j>i&&previous&&!/^[\s\p{Pd}'’]*$/u.test(value.slice(previous.end,word.start)))break;
    const next=current.next.get(word.word);if(!next)break;current=next;
    if(current.targets.size>0){best=current;end=j+1;}
   }
   if(!best){i++;continue;}
   if(best.targets.size!==1){ambiguous=true;i=end;continue;}
   const target=best.targets.values().next().value as AliasTarget|undefined;
   const first=words[i],last=words[end-1];
   if(target&&first&&last){
    if(mentions.length>=MAX_MENTIONS)return {ambiguous,overflow:true};
    mentions.push(Object.freeze({...target,origin,fieldIndex,start:first.start,end:last.end}));
   }
   i=end;
  }
  return {ambiguous,overflow:false};
 }
 return Object.freeze({aliasCount,has:(kind:EventMentionKind,id:string)=>known.has(targetKey(kind,id)),
  extract:(card:EvidenceCard):EventExtraction|null=>{
   if(!object(card)||card.kind!=='publication'||card.sourceState!=='verified'||!validEventIdentifier(card.id)||!https(card.sourceUrl)
    ||typeof card.contentHash!=='string'||!/^[0-9a-f]{64}$/u.test(card.contentHash)||typeof card.title!=='string'
    ||card.title.length===0||card.title.length>MAX_TITLE||/[\u0000-\u001f\u007f<>]/u.test(card.title))return null;
   const mentions:EventMention[]=[],title=scan(card.title,'title',0,mentions);let ambiguousMetadata=false,overflow=title.overflow;
   if(!overflow&&validArticleSubject(card.articleSubject,card.sourceUrl)){
    for(const [origin,values] of [['publisher-section',card.articleSubject.sections],['publisher-keyword',card.articleSubject.keywords]] as const){
     for(const [index,value] of values.entries()){
      const status=scan(value,origin,index,mentions);ambiguousMetadata||=status.ambiguous;overflow||=status.overflow;if(overflow)break;
     }
     if(overflow)break;
    }
   }
   const dates=printedDates(card.title);
   return Object.freeze({version:EVENT_EXTRACTION_VERSION,cardId:card.id,sourceUrl:card.sourceUrl,contentHash:card.contentHash,
    mentions:Object.freeze(mentions),printedDates:Object.freeze(dates.dates),invalidDate:dates.invalid,ambiguousTitle:title.ambiguous,ambiguousMetadata,overflow});
  }
 });
}
