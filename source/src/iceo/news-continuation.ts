import {parseNewsroomReadings,NEWSROOM_MAX_BYTES,type NewsroomReadings} from './newsroom-readings.js';
import {pageItemEventTier} from './news-event-geography.js';
import {NEWS_GEOGRAPHIC_GENERATION,NEWS_GENERATION_HEADER,NEWS_READING_HEADERS,newsEditionExpiry,validNewsPage,validNewsStorySourcesPage,validNewsPlanReferencesPage,newsPresentationCategory,eventReadingOriginal,newsSelectionIdentity,geographicPackageSlots,validGeographicResolutionDiversity,newsBrowseProjection,NEWS_MAX_RESPONSE_BYTES,NEWS_SERVER_PAGE_SIZE,type NewsSourceScope,type NewsPage,type NewsPageItem,type NewsStorySummary,type NewsStorySource,type NewsStorySourcesPage,type NewsResolutionEntry,type NewsPlanReferencesPage} from './news-page-contracts.js';
import type {NewsStreamFilter,NewsStreamItem} from './news-stream.js';
import type {City} from '../local/contracts.js';
import type {NewsDayWindow} from './news-day.js';
import {newsEditionSession,newsEditionPageQuery,matchesNewsEditionContext,type NewsContinuationContext,type NewsEditionContext} from './news-edition-context.js';
export type {NewsContinuationContext} from './news-edition-context.js';
import {readingCard} from './reader.js';
import {editorialCategory} from './editorial-categories.js';
import type {Locale} from '../i18n/locale.js';
import {compareNewsOrderPriority,compareNewsOrderStable} from './news-order-evidence.js';
import {appendNewsReadingResolution,EMPTY_NEWS_RESOLUTION,unavailableNewsCounts,type NewsReadingResolutionLedger} from './news-reading-resolution.js';
import {selectFiniteNewsEdition,finiteEditionKeys} from './news-edition-order.js';
import {storyThreadKey,romanianIncidentRecord,romanianLocalIncidentRecord,romanianIncidentThreadKey,printedLocalIncidentPlace} from './story-grouping.js';

/** News ranges in the immutable reading. A partial round survives pages and edition recovery. */
export interface NewsReadingRound {
 readonly start:number;readonly end:number;readonly categories:readonly string[];readonly complete:boolean;
}
/** One failed read remains observable after its bounded, same-request recovery. */
export interface NewsReadingRecovery {
 readonly reason:'unavailable'|'initial-timeout';readonly delayMs:number;readonly actionStartedAt:number;readonly failedAt:number;
 readonly phase:'waiting'|'retrying'|'recovered'|'failed'|'canceled';readonly requestNumber:number;
}
export interface NewsContinuationView {
 readonly page:NewsPage|null;readonly items:readonly NewsPageItem[];readonly loading:boolean;
 readonly recovery:NewsReadingRecovery|null;
 readonly error:'unavailable'|'invalid'|'expired'|null;readonly initialized:boolean;
 readonly activeReceivedCount:number;readonly activeResolvedCount:number;readonly unavailableCount:number;readonly unavailableCounts:Readonly<Record<string,number>>;
 readonly unavailableSourceCount:number;readonly unavailableEntries:readonly NewsResolutionEntry[];
 readonly retainedCount:number;readonly queuedCount:number;readonly readingId:number;
 readonly rounds:readonly NewsReadingRound[];readonly newsExhausted:boolean;readonly manualContinuation:boolean;readonly limitReached:boolean;readonly canContinue:boolean;
}
const MAX_PAGE_BYTES=NEWS_MAX_RESPONSE_BYTES;
async function jsonBody(response:Response,signal:AbortSignal,limit=MAX_PAGE_BYTES):Promise<unknown>{
 if(!(response.headers.get('content-type')??'').toLowerCase().includes('application/json'))throw Error('NEWS_PAGE_INVALID');
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/u.test(length)||Number(length)>limit))throw Error('NEWS_PAGE_INVALID');
 const reader=response.body?.getReader();if(!reader)throw Error('NEWS_PAGE_INVALID');
 const chunks:Uint8Array[]=[];let size=0;
 const cancel=():void=>{void reader.cancel().catch(()=>undefined);};signal.addEventListener('abort',cancel,{once:true});
 try{
  for(;;){signal.throwIfAborted();const entry=await reader.read();if(entry.done)break;size+=entry.value.byteLength;
   if(size>limit){await reader.cancel();throw Error('NEWS_PAGE_INVALID');}chunks.push(entry.value);}
  signal.throwIfAborted();const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as unknown;
 }finally{signal.removeEventListener('abort',cancel);reader.releaseLock();}
}
export async function fetchNewsroomReadings(locale:Locale,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<NewsroomReadings>{
 const query=new URLSearchParams({view:'readings',lang:locale,prepared:'1'});
 const response=await fetcher('/api/news-page?'+query.toString(),{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',headers:{Accept:'application/json'},signal});
 if(!response.ok){await response.body?.cancel();throw Error('NEWSROOM_UNAVAILABLE');}
 const catalog=parseNewsroomReadings(await jsonBody(response,signal,NEWSROOM_MAX_BYTES),locale);
 if(!catalog)throw Error('NEWSROOM_INVALID');
 return catalog;
}
function itemIdentity(item:NewsStorySource):readonly [string,string,string]{
 return item.kind==='global'?[item.card.id,item.card.identity,item.card.sourceUrl]:[item.card.id,item.card.sourceUrl,item.card.sourceUrl];
}
/** Reading memory is bounded like one corpus; aliases cannot grow without limit across refreshes. */
export const NEWS_READING_MAX_ITEMS=5000;
export const NEWS_READING_MAX_KEYS=NEWS_READING_MAX_ITEMS*8;
export const NEWS_REFRESH_MAX_PAGES=3;
const NEWS_READING_ACTION_TIMEOUT_MS=12_000;
const NEWS_READING_MAX_RETRY_AFTER_SECONDS=30;
const NEWS_READING_INITIAL_TIMEOUT_BACKOFF_MS=1000;
function recoveryDelay(response:Response):number|null {
 const value=response.headers.get('retry-after');
 return value!==null&&/^(?:0|[1-9]\d?)$/u.test(value)&&Number(value)<=NEWS_READING_MAX_RETRY_AFTER_SECONDS?Number(value)*1000:null;
}
function waitForRecovery(delay:number,signal:AbortSignal):Promise<void> {
 return new Promise((resolve,reject)=>{
  const abort=():void=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(Error('NEWS_PAGE_UNAVAILABLE'));};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},delay);
  signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
 });
}
/** Abort also bounds a fetch adapter that resolves late instead of honoring its signal. */
function newsPageResponse(fetcher:typeof fetch,url:string,cache:RequestCache,signal:AbortSignal):Promise<Response> {
 return new Promise((resolve,reject)=>{
  let settled=false;
  const abort=():void=>{if(settled)return;settled=true;signal.removeEventListener('abort',abort);reject(Error('NEWS_PAGE_UNAVAILABLE'));};
  signal.addEventListener('abort',abort,{once:true});if(signal.aborted){abort();return;}
  const rejectFetch=(error:unknown):void=>{signal.removeEventListener('abort',abort);if(!settled){settled=true;reject(error);}};
  try{void fetcher(url,{method:'GET',credentials:'omit',cache,headers:NEWS_READING_HEADERS,signal}).then(response=>{
   signal.removeEventListener('abort',abort);
   if(settled||signal.aborted){void response.body?.cancel().catch(()=>undefined);abort();return;}
   settled=true;resolve(response);
  },rejectFetch);}catch(error){rejectFetch(error);}
 });
}
function originals(item:NewsPageItem):readonly NewsStorySource[] {
 const primary:NewsStorySource=item.kind==='global'?{kind:'global',card:item.card}:{kind:'local',card:item.card};
 return [primary,...(item.story?.related??[])];
}
function completeIncidentThread(original:NewsStorySource):string|null {
 if(original.kind==='global')return romanianIncidentThreadKey(romanianIncidentRecord(original.card));
 const article=original.card.news;
 return original.card.kind==='local-news'&&article!==undefined&&printedLocalIncidentPlace(article.title,article.geoAnchors)
  ?romanianIncidentThreadKey(romanianLocalIncidentRecord(article)):null;
}
function originalReadingKeys(original:NewsStorySource):readonly string[] {
 const [id,identity,url]=itemIdentity(original),keys=['id:'+id,'identity:'+identity,'url:'+url];
 // A singleton has no API story summary. Complete local and global identities
 // retain the same conservative event alias across publisher changes.
 const thread=original.kind==='global'?storyThreadKey(original.card):completeIncidentThread(original);
 if(thread!==null)keys.push('thread:'+thread);
 return keys;
}
interface ReadingKeys {readonly aliases:readonly string[];readonly incident:string|null;readonly partialAliases:readonly string[]}
function readingKeys(item:NewsPageItem):ReadingKeys {
 const keys=['item:'+item.key],sources=originals(item),complete=sources.map(completeIncidentThread);
 if(item.story)keys.push('story:'+item.story.key);
 const incidents=[...new Set(complete.filter((thread):thread is string=>thread!==null))],incident=incidents.length===1?incidents[0]!:null;
 const partialAliases:string[]=[];
 for(const [index,original]of sources.entries()){
  const aliases=originalReadingKeys(original);keys.push(...aliases);
  if(incident!==null&&complete[index]===null)partialAliases.push(...aliases);
 }
 if(incident!==null&&complete[0]===null)partialAliases.push('item:'+item.key);
 return {aliases:keys,incident,partialAliases};
}
const incidentBound=(alias:string):string=>'incident-bound:'+alias;
const incidentBinding=(incident:string,alias:string):string=>'incident-binding:'+JSON.stringify([incident,alias]);
function eligibleReadingAlias(seen:ReadonlySet<string>,reading:ReadingKeys,alias:string):boolean {
 return seen.has(alias)&&(reading.incident===null||!seen.has(incidentBound(alias))
  ||seen.has(incidentBinding(reading.incident,alias)));
}
function knownReadingKeys(seen:ReadonlySet<string>,reading:ReadingKeys):boolean {
 return reading.aliases.some(alias=>eligibleReadingAlias(seen,reading,alias));
}
function retainReadingKeys(seen:Set<string>,reading:ReadingKeys):void {
 for(const alias of reading.aliases)seen.add(alias);
 // A missing detail may resolve differently in another edition. Its known URL,
 // ID or headline cannot carry reading memory into another explicit incident.
 // Retain one owner per partial alias; later retargets cannot grow a relation set.
 if(reading.incident!==null)for(const alias of reading.partialAliases)if(!seen.has(incidentBound(alias))){
  seen.add(incidentBound(alias));seen.add(incidentBinding(reading.incident,alias));
 }
}
/** A checked change is separate from the immutable copy first placed in the reading. */
export interface NewsReadingSourceContext {readonly item:NewsPageItem;readonly edition:NewsPage}
export interface NewsReadingPlanReferenceContext {readonly entry:NewsResolutionEntry;readonly edition:NewsPage}
export interface NewsReadingUpdate extends NewsReadingSourceContext {
 readonly changes:readonly NewsStorySource[];readonly sourceCountIncreased:boolean;
}
interface OriginalInformation {readonly signature:string;readonly checkedAt:number}
interface ReadingNovelty {readonly signatures:ReadonlyMap<string,OriginalInformation>;readonly sourceTotal:number;readonly incident:string|null}
const NO_READING_UPDATES:readonly NewsReadingUpdate[]=Object.freeze([]);
function originalIdentity(source:NewsStorySource):string {
 return source.kind==='global'?source.card.identity:source.card.sourceUrl;
}
/** Dates, check hashes and alternate URLs alone do not add publisher information. */
function originalInformation(source:NewsStorySource):string {
 const card=source.card;
 return source.kind==='global'
  ?JSON.stringify([card.publisher,card.title,source.card.summary??null,source.card.byline??null,source.card.licenseUrl??null])
  :JSON.stringify([card.publisher,card.title,source.card.news?.summary??source.card.text,source.card.news?.byline??null,source.card.news?.licenseUrl??null]);
}
/** Use only explicit event anchors already recognized by grouping. The wrapper's
 * publication window and a penalty's excerpt are not a different incident. */
function explicitReadingIncident(source:NewsStorySource):string|null {
 const thread=source.kind==='global'?storyThreadKey(source.card):completeIncidentThread(source);
 if(thread===null)return null;
 const wrapped:unknown=JSON.parse(thread);
 if(!Array.isArray(wrapped))return null;
 const anchor:unknown=wrapped[1]==='window'&&typeof wrapped[2]==='string'?JSON.parse(wrapped[2]):wrapped;
 if(!Array.isArray(anchor))return null;
 if(anchor[1]==='ro-explicit-incident')return JSON.stringify(anchor);
 if(anchor[1]==='reported-penalty')return JSON.stringify(anchor.slice(0,-1));
 return null;
}
function readingOwner(owners:ReadonlyMap<string,string|null>,seen:ReadonlySet<string>,reading:ReadingKeys):string|null {
 let owner:string|null=null;
 for(const alias of reading.aliases){
  if(!eligibleReadingAlias(seen,reading,alias))continue;
  const found=owners.get(alias);if(found===undefined||found===null)return null;
  if(owner!==null&&found!==owner)return null;owner=found;
 }
 if(owner===null)return null;
 // A partial original reused for a different explicit incident cannot enrich
 // either owner merely because the new group also has a complete headline.
 for(const alias of reading.aliases)if(owners.has(alias)&&owners.get(alias)!==owner)return null;
 return owner;
}
function retainReadingOwner(owners:Map<string,string|null>,seen:ReadonlySet<string>,reading:ReadingKeys,owner:string|null):void {
 for(const alias of reading.aliases){
  const prior=owners.get(alias);
  // A new explicit incident may legitimately retain the same partial original.
  // Mark that ownership ambiguous without changing the existing dedup binding.
  if(owner!==null&&prior!==undefined&&prior!==owner){owners.set(alias,null);continue;}
  if(!owners.has(alias)&&eligibleReadingAlias(seen,reading,alias))owners.set(alias,owner);
 }
}

interface ReadingDraft {
 readonly seen:Set<string>;readonly owners:Map<string,string|null>;readonly novelty:Map<string,ReadingNovelty>;
 readonly updates:Map<string,readonly NewsReadingUpdate[]>;readonly currentSources:Map<string,NewsReadingSourceContext>;
 readonly additions:NewsReadingSourceContext[];updateUnits:number;
}
/** Commit displayed originals and separately checked updates to reading memory.
 * A validated buffered original remains edition-local until it is emitted. */
function acceptReadingEntry(draft:ReadingDraft,entry:NewsReadingSourceContext):boolean {
 const {item,edition}=entry,{seen,owners,novelty,updates,currentSources}=draft;
 let updateUnits=draft.updateUnits;
 const reading=readingKeys(item),known=knownReadingKeys(seen,reading),owner=known?readingOwner(owners,seen,reading):item.key;
 if(!known)draft.additions.push(entry);
 let currentInformation=true;
 if(owner!==null){
  const priorNovelty=novelty.get(owner),signatures=new Map(priorNovelty?.signatures),information=new Set([...signatures.values()].map(value=>value.signature)),changes:NewsStorySource[]=[];
  const sources=originals(item),sourceTotal=item.story?.sourceTotal??1;
  const incidents=[...new Set(sources.map(explicitReadingIncident).filter((incident):incident is string=>incident!==null))];
  // A stable original URL can be repurposed to a separately printed event.
  // Preserve legacy prefix suppression, but never attach it to this owner.
  if(priorNovelty!==undefined&&(incidents.length>1||priorNovelty.incident!==null&&incidents.some(incident=>incident!==priorNovelty.incident)))currentInformation=false;
  for(const source of sources){
   if(!currentInformation)break;
   const identity=originalIdentity(source),signature=originalInformation(source),previous=signatures.get(identity);
   const checkedAt=Date.parse(source.kind==='global'?source.card.observedAt:source.card.checkedAt);
   // A newer edition can still contain an older source snapshot. It must
   // not undo a newer checked correction, nor teach aliases from that copy.
   if(previous!==undefined&&previous.signature!==signature&&checkedAt<=previous.checkedAt){currentInformation=false;break;}
   // Same publisher/content at an alternate URL is learned for future
   // association, without pretending it is another substantive report.
   if(priorNovelty!==undefined&&previous?.signature!==signature&&(previous!==undefined||!information.has(signature)))changes.push(source);
   if(previous===undefined||checkedAt>=previous.checkedAt)signatures.set(identity,Object.freeze({signature,checkedAt}));
   information.add(signature);
  }
  if(currentInformation){
   const sourceCountIncreased=priorNovelty!==undefined&&sourceTotal>priorNovelty.sourceTotal;
   if(known&&(changes.length>0||sourceCountIncreased)){
    const update:NewsReadingUpdate=Object.freeze({item,edition,changes:Object.freeze(changes),sourceCountIncreased});
    updates.set(owner,Object.freeze([...(updates.get(owner)??NO_READING_UPDATES),update]));
    // Shared reading budget: a change costs one record plus each retained
    // preview original. No hidden unbounded history sits behind the cards.
    updateUnits+=1+sources.length;
   }
   novelty.set(owner,Object.freeze({signatures,sourceTotal:Math.max(priorNovelty?.sourceTotal??0,sourceTotal),incident:priorNovelty?.incident??(incidents.length===1?incidents[0]!:null)}));
   const priorSources=currentSources.get(owner);
   if(priorSources===undefined||Date.parse(edition.generatedAt)>=Date.parse(priorSources.edition.generatedAt)){
    currentSources.set(owner,Object.freeze({item,edition}));
   }
  }
 }
 if(currentInformation){retainReadingKeys(seen,reading);retainReadingOwner(owners,seen,reading,owner);}
 draft.updateUnits=updateUnits;return !known;
}
const entryCategory=(entry:NewsReadingSourceContext):string=>newsPresentationCategory(entry.item,entry.edition.filter)??'other';
function compareReadingHeads(a:NewsReadingSourceContext,b:NewsReadingSourceContext):number {
 const left=a.item.nf,right=b.item.nf;
 // Page 5 validation requires the shared descriptor; there is no invented runtime score.
 if(left===undefined||right===undefined)throw Error('NEWS_PAGE_INVALID');
 const first=a.item.story?.key??a.item.key,second=b.item.story?.key??b.item.key;
 return compareNewsOrderPriority(left,right)||compareNewsOrderStable(left,right)||(first<second?-1:first>second?1:0);
}
interface MutableReadingRound {start:number;end:number;categories:string[];complete:boolean}
/** Recompose only a not-yet-displayed tail. Unscanned categories are never guessed empty. */
function emitReadingRounds(
 draft:ReadingDraft,queued:NewsReadingSourceContext[],rounds:MutableReadingRound[],
 unscanned:ReadonlyMap<string,number>,baseLength:number,recompose:boolean,visibleTail:string|null,
):void {
 const buckets=new Map<string,{entries:NewsReadingSourceContext[];index:number}>(),aliases=new Map<NewsReadingSourceContext,ReadingKeys>();
 const positions=new Map<NewsReadingSourceContext,number>(),consumed=new Set<NewsReadingSourceContext>();
 for(const [index,entry]of queued.entries()){
  const category=entryCategory(entry),bucket=buckets.get(category)??{entries:[],index:0};
  bucket.entries.push(entry);buckets.set(category,bucket);aliases.set(entry,readingKeys(entry.item));positions.set(entry,index);
 }
 // Only category heads are reconsidered. Every queued alias is parsed once,
 // and a consumed entry advances one queue rather than rescanning the corpus.
 for(;;){
  const heads=new Map<string,NewsReadingSourceContext>();
  for(const [category,bucket]of buckets){
   while(bucket.index<bucket.entries.length){
    const entry=bucket.entries[bucket.index]!,reading=aliases.get(entry)!;
    if(!knownReadingKeys(draft.seen,reading)){heads.set(category,entry);break;}
    bucket.index++;consumed.add(entry);acceptReadingEntry(draft,entry);
   }
  }
  const possible=new Set([...heads.keys(),...[...unscanned].filter(([,count])=>count>0).map(([category])=>category)]);
  let round=rounds.at(-1);
  if(round&&!round.complete){
   const used=new Set(round.categories);if([...possible].every(category=>used.has(category)))round.complete=true;
  }
  if(heads.size===0)break;
  if(!round||round.complete){
   const at=baseLength+draft.additions.length;round={start:at,end:at,categories:[],complete:false};rounds.push(round);
  }
  const used=new Set(round.categories),available=[...possible].filter(category=>!used.has(category));
  if(recompose&&available.some(category=>!heads.has(category)))break;
  let candidates=available.flatMap(category=>{const head=heads.get(category);return head?[head]:[];});
  if(recompose&&used.size===0&&candidates.length>1){
   const previous=round.start===baseLength&&draft.additions.length===0?visibleTail??rounds.at(-2)?.categories.at(-1):rounds.at(-2)?.categories.at(-1);
   candidates=candidates.filter(entry=>entryCategory(entry)!==previous);
  }
  const entry=recompose?candidates.sort(compareReadingHeads)[0]
   :[...heads.values()].sort((a,b)=>positions.get(a)!-positions.get(b)!)[0];
  if(entry===undefined)break;
  const category=entryCategory(entry);
  if(used.has(category))throw Error('NEWS_PAGE_INVALID');
  buckets.get(category)!.index++;consumed.add(entry);
  if(acceptReadingEntry(draft,entry)){round.categories.push(category);round.end=baseLength+draft.additions.length;}
 }
 const pending=queued.filter(entry=>!consumed.has(entry));queued.splice(0,queued.length,...pending);
}


interface GeographicRoundBoundary {readonly starts:boolean;readonly ends:boolean}
/** Follow the server's rounds across scopes and pages, including when earlier
 * cards of a fresh edition are already visible in the retained reading. */
function emitGeographicReading(draft:ReadingDraft,queued:NewsReadingSourceContext[],rounds:MutableReadingRound[],baseLength:number,exhausted:boolean,boundaries:ReadonlyMap<string,GeographicRoundBoundary>):void {
 for(const entry of queued){
  const boundary=boundaries.get(entry.item.key);
  if(!boundary)throw Error('NEWS_PAGE_INVALID');
  let round=rounds.at(-1);
  if(round&&boundary.starts)round.complete=true;
  if(acceptReadingEntry(draft,entry)){
   const category=entryCategory(entry),index=baseLength+draft.additions.length-1;
   // A category filter can project two differently classified primaries onto the same label.
   if(!round||round.complete||round.categories.includes(category)){
    if(round)round.complete=true;
    round={start:index,end:index,categories:[],complete:false};rounds.push(round);
   }
   round.categories.push(category);round.end=index+1;
  }
  if(round&&boundary.ends)round.complete=true;
 }
 queued.length=0;
 const final=rounds.at(-1);if(exhausted&&final)final.complete=true;
}

/** Finite NF keeps every displayed identity reserved across refresh and recovery. */
function emitFiniteReading(
 draft:ReadingDraft,queued:NewsReadingSourceContext[],rounds:MutableReadingRound[],previous:readonly NewsPageItem[],geographicHome:boolean,
):void {
 const entries=new Map(queued.map(entry=>[entry.item,entry]));
 const compare=(a:NewsPageItem,b:NewsPageItem):number=>{
  if(a.nf===undefined||b.nf===undefined)throw Error('NEWS_PAGE_INVALID');
  return compareNewsOrderPriority(a.nf,b.nf);
 };
 const stable=(a:NewsPageItem,b:NewsPageItem):number=>{
  if(a.nf===undefined||b.nf===undefined)throw Error('NEWS_PAGE_INVALID');
  const left=a.story?.key??a.key,right=b.story?.key??b.key;
  return compareNewsOrderStable(a.nf,b.nf)||(left<right?-1:left>right?1:0);
 };
 // A retained card can gain additional cited originals after it was first displayed.
 // Reserve those identities as well, even after the current edition loses the group.
 const updatedKeys=new Set<string>();
 for(const item of previous){
  const current=draft.currentSources.get(item.key),updates=draft.updates.get(item.key)??NO_READING_UPDATES;
  for(const entry of current?[...updates,current]:updates){
   if(entry.item===item)continue;
   const identity=newsSelectionIdentity(entry.item);
   if(identity)for(const key of finiteEditionKeys(identity))updatedKeys.add(key);
  }
 }
 const eligible=queued.map(entry=>entry.item).filter(item=>{
  const identity=newsSelectionIdentity(item);
  return identity!==null&&!finiteEditionKeys(identity).some(key=>updatedKeys.has(key));
 });
 const selected=selectFiniteNewsEdition(eligible,{
  identity:item=>newsSelectionIdentity(item),comparePriority:compare,compareStable:stable,
 },previous);
 // The finite selection reserves identities globally; present its accepted entries in Home's geographic order.
 const accepted=new Set(selected);
 const visible=geographicHome?queued.map(entry=>entry.item).filter(item=>accepted.has(item)):selected;
 for(const item of visible){const entry=entries.get(item);if(entry===undefined)throw Error('NEWS_PAGE_INVALID');acceptReadingEntry(draft,entry);}
 // A conflicting candidate cannot become eligible without a new reading context.
 queued.splice(0);const items=[...previous,...draft.additions.map(entry=>entry.item)];
 rounds.splice(0,rounds.length,...(items.length?[{start:0,end:items.length,categories:items.map(item=>item.category??'other'),complete:true}]:[]));
}

/** Fresh editions are validated independently; an explicit refresh preserves the reading prefix. */
export class NewsContinuation {
 private newerContract=false;
 // A user-triggered retry may refresh an empty, incompatible tab. Never
 // navigate on a transport error or discard an already displayed reading.
 get needsReaderUpdate():boolean {
  return this.newerContract&&this.error==='invalid'&&!this.loading&&this.items.length===0&&this.page===null;
 }
 private context:NewsEditionContext|null=null;
 private key='';private readingKey='';private generation=0;
 private presentationKey='';private recoveryRevision=0;
 private recovery:NewsReadingRecovery|null=null;
 private recoveryController:AbortController|null=null;
 private dayWindow:NewsDayWindow|null=null;
 private page:NewsPage|null=null;
 private activePage:NewsPage|null=null;
 private activeItems:readonly NewsPageItem[]=[];
 private resolution:NewsReadingResolutionLedger=EMPTY_NEWS_RESOLUTION;
 private items:readonly NewsPageItem[]=[];
 private unseen:readonly NewsReadingSourceContext[]=[];
 private rounds:readonly NewsReadingRound[]=[];
 private readingId=0;
 private visibleTailCategory:string|null=null;
 private seen=new Set<string>();
 private owners=new Map<string,string|null>();
 private novelty=new Map<string,ReadingNovelty>();
 private updates=new Map<string,readonly NewsReadingUpdate[]>();
 private currentSources=new Map<string,NewsReadingSourceContext>();
 private updateUnits=0;
 private itemEditions=new Map<string,NewsPage>();
 private planReferences=new WeakMap<NewsPageItem,NewsReadingPlanReferenceContext>();
 private usedCursors=new Set<string>();
 private retainedCount=0;
 private manualContinuation=false;
 private limitReached=false;
 private freshStart=false;
 private positionLeaseUnavailable=false;
 private loading=false;
 private error:NewsContinuationView['error']=null;
 private controller:AbortController|null=null;
 private pending:Promise<void>|null=null;
 constructor(private readonly fetcher:typeof fetch=fetch,private readonly clock:()=>number=Date.now,private readonly changed:()=>void=()=>{}){}
 private dayChanged(at:number):boolean {
  return this.dayWindow!==null&&(at<Date.parse(this.dayWindow.start)||at>=Date.parse(this.dayWindow.end));
 }
 view():NewsContinuationView {
  // A prior calendar day's reading is never exposed as Today's edition, even before a new fetch starts.
  if(this.dayChanged(this.clock()))return Object.freeze({page:null,items:Object.freeze([]),loading:false,recovery:null,error:null,initialized:false,activeReceivedCount:0,activeResolvedCount:0,unavailableCount:0,unavailableCounts:Object.freeze({}),unavailableSourceCount:0,unavailableEntries:Object.freeze([]),retainedCount:0,queuedCount:0,readingId:this.readingId,rounds:Object.freeze([]),newsExhausted:false,manualContinuation:false,limitReached:false,canContinue:false});
  const expired=this.error==='expired'||this.activePage!==null&&Date.parse(newsEditionExpiry(this.activePage))<=this.clock();
  const planExpired=this.activePage?.positionLease===true&&Date.parse(newsEditionExpiry(this.activePage))<=this.clock();
  return Object.freeze({page:this.page,items:this.items,loading:this.loading,recovery:this.recovery,
   error:this.error??(expired?'expired':null),
   initialized:this.context!==null,activeReceivedCount:this.activeItems.length,retainedCount:this.retainedCount,queuedCount:this.unseen.length,readingId:this.readingId,rounds:this.rounds,
    activeResolvedCount:this.activePage?.resolution?this.resolution.entries.length:this.activeItems.length,
    unavailableCount:this.resolution.unavailable.length,unavailableCounts:unavailableNewsCounts(this.resolution),
    unavailableSourceCount:this.resolution.unavailable.reduce((total,entry)=>total+entry.sources.length,0),unavailableEntries:this.resolution.unavailable,
   newsExhausted:!expired&&this.error===null&&this.activePage!==null&&this.activePage.nextCursor===null&&this.unseen.length===0,
   manualContinuation:this.manualContinuation&&(!expired||this.error!==null),limitReached:this.limitReached,
    canContinue:this.context!==null&&!this.limitReached&&!planExpired&&(expired||this.unseen.length>0||this.activePage?.nextCursor!==null)});
 }
 /** The browser reports the actual mixed-feed frontier, including knowledge cards. */
 setVisibleTailCategory(category:string|null):void {
  if(category!==null&&(this.page===null||!Object.hasOwn(this.page.counts,category)))throw Error('NEWS_READING_CATEGORY_INVALID');
  this.visibleTailCategory=category;
 }
 /** The original validated edition context, never the latest edition's source cursor context. */
 editionFor(key:string):NewsPage|null {return this.itemEditions.get(key)??null;}
 /** The exact historical source receipt belongs to this immutable item object. */
 planReferenceFor(item:NewsPageItem):NewsReadingPlanReferenceContext|null {return this.planReferences.get(item)??null;}
 /** Only meaningful checked changes; each keeps its own edition and source times. */
 updatesFor(key:string):readonly NewsReadingUpdate[] {return this.updates.get(key)??NO_READING_UPDATES;}
 /** Fresh source access is independent of a change's historical receipt and notice. */
 currentSourcesFor(key:string):NewsReadingSourceContext|null {return this.currentSources.get(key)??null;}
 /** Presentation/lifecycle changes cancel automatic recovery without discarding the reading. */
 cancelRecovery():void {this.recoveryRevision++;this.recoveryController?.abort();}
 start(context:NewsContinuationContext,restart=false):Promise<void>{
  const session=newsEditionSession(context,this.clock(),this.dayWindow);
  if(session===null)return Promise.reject(Error('NEWS_CONTEXT_INVALID'));
  const {key,day,readingKey}=session;
  // The transport locale can stay fixed while the presentation locale changes.
  // Remember the latter separately so ordinary rerenders do not cancel a new intent.
  if(key!==this.presentationKey||restart){this.presentationKey=key;this.cancelRecovery();}
  const rollover=this.dayWindow!==null&&day!==null&&this.dayWindow.date!==day.date;
  const same=this.key===key&&this.context!==null;
  const sameReading=this.readingKey===readingKey&&this.context!==null;
  if(same&&!restart)return this.pending??Promise.resolve();
  // All-source language changes affect presentation only. Keep the immutable
  // source edition, signed cursor and any pending page bound to their original
  // transport locale. A different locale's first page could belong to a newer
  // corpus and must never replace or extend this reading without a refresh.
  if(!restart&&sameReading&&session.context.sourceScope==='all'&&this.context?.sourceScope==='all'
    &&session.context.pageLease===this.context.pageLease&&session.context.positionLease===this.context.positionLease)return this.pending??Promise.resolve();
  this.controller?.abort();this.generation++;this.context=session.context;this.key=key;this.readingKey=readingKey;this.dayWindow=day;
  if(!sameReading){
   this.page=null;this.items=Object.freeze([]);this.rounds=Object.freeze([]);this.readingId++;this.visibleTailCategory=null;this.seen.clear();this.itemEditions.clear();this.planReferences=new WeakMap();this.owners.clear();this.novelty.clear();this.updates.clear();this.currentSources.clear();this.updateUnits=0;this.limitReached=false;
  }
  this.retainedCount=sameReading?this.items.length:0;
  this.activePage=null;this.activeItems=Object.freeze([]);this.resolution=EMPTY_NEWS_RESOLUTION;this.unseen=Object.freeze([]);this.usedCursors.clear();this.positionLeaseUnavailable=false;this.freshStart=restart||rollover||sameReading&&!same;
  this.loading=false;this.error=null;this.recovery=null;this.pending=null;this.manualContinuation=false;
  return this.next(session.context.pageLease===true);
 }
 /** An explicit NF refresh replaces the finite edition only after a complete valid response. */
 refreshFiniteEdition():Promise<void>{
  const context=this.context;
  if(context===null||context.selection!=='nf')return Promise.resolve();
  this.controller?.abort();const generation=++this.generation,key=this.key;
  const staged=new NewsContinuation(this.fetcher,this.clock);
  this.loading=true;this.error=null;this.manualContinuation=false;
  // The staged reader uses the same timeout, transport bounds and closed NF page contract.
  const loading=staged.start(context,true);this.controller=staged.controller;
  const job=(async():Promise<void>=>{
   try{
    await loading;
    if(generation!==this.generation||key!==this.key)return;
    const value=staged.view(),page=value.page;
    if(value.error!==null||page===null||page.selection!=='nf'||page.nextCursor!==null
     ||page.items.length!==page.total||page.total>Object.keys(page.counts).length
     ||value.queuedCount!==0||!value.newsExhausted){
     this.error=value.error??'invalid';return;
    }
    // Move the validated edition as one unit. No changed event exposes a half-replaced prefix.
    this.context=staged.context;this.key=staged.key;this.readingKey=staged.readingKey;this.dayWindow=staged.dayWindow;
    this.page=staged.page;this.activePage=staged.activePage;this.activeItems=staged.activeItems;this.resolution=staged.resolution;this.positionLeaseUnavailable=staged.positionLeaseUnavailable;
    this.items=staged.items;this.unseen=staged.unseen;this.rounds=staged.rounds;this.readingId++;
    this.visibleTailCategory=null;this.seen=staged.seen;this.itemEditions=staged.itemEditions;this.planReferences=staged.planReferences;
    this.owners=staged.owners;this.novelty=staged.novelty;this.updates=staged.updates;
    this.currentSources=staged.currentSources;this.updateUnits=staged.updateUnits;this.usedCursors=staged.usedCursors;
    this.retainedCount=0;this.limitReached=staged.limitReached;this.freshStart=false;this.error=null;
   }catch{
    if(generation===this.generation&&key===this.key)this.error='unavailable';
   }finally{
    if(generation===this.generation){
     this.loading=false;this.pending=null;this.controller=null;this.changed();
    }
   }
  })();
  this.pending=job;this.changed();return job;
 }
 /** Only the explicit reading-limit action discards same-context reading memory. */
 reset():Promise<void>{
  const context=this.context;if(context===null)return Promise.resolve();
  this.key='';this.readingKey='';return this.start(context,true);
 }
 async next(recoverExpired=false):Promise<void>{
  // Midnight changes the context, not merely the cursor; reset all previous-day aliases and evidence.
  if(this.context!==null&&this.dayChanged(this.clock()))return this.start(this.context,true);
  if(this.loading)return this.pending??Promise.resolve();
  if(!this.context||this.limitReached)return;
  const expired=this.error==='expired'||this.activePage!==null&&Date.parse(newsEditionExpiry(this.activePage))<=this.clock();
  if(expired&&!recoverExpired){this.error='expired';this.changed();return;}
  if(!expired&&this.activePage?.nextCursor===null)return;
  const generation=this.generation,context=this.context,actionStartCount=this.items.length,recoveryRevision=this.recoveryRevision,actionStartedAt=this.clock();
  // The owner stays stable across both I/O windows and the separate cooldown.
  this.newerContract=false;
  const owner=new AbortController();this.controller=owner;this.loading=true;this.error=null;this.recovery=null;this.manualContinuation=false;
  let controller=new AbortController(),timedOut=false,retried=false;
  let deadline=performance.now()+NEWS_READING_ACTION_TIMEOUT_MS;
  let timeout=setTimeout(()=>{timedOut=true;controller.abort();},NEWS_READING_ACTION_TIMEOUT_MS);
  const abortTransport=():void=>controller.abort();owner.signal.addEventListener('abort',abortTransport,{once:true});
  const retryState:{request:Readonly<{url:string;cache:RequestCache}>|null}={request:null};
  const retryRead=async(reason:NewsReadingRecovery['reason'],delayMs:number,requestNumber:number,url:string,cache:RequestCache):Promise<boolean>=>{
   if(retried||context.selection==='nf'||requestNumber>=NEWS_REFRESH_MAX_PAGES||generation!==this.generation
     ||recoveryRevision!==this.recoveryRevision||owner.signal.aborted)return false;
   retried=true;this.recoveryController=owner;clearTimeout(timeout);
   const witness:NewsReadingRecovery=Object.freeze({reason,delayMs,actionStartedAt,failedAt:this.clock(),phase:'waiting',requestNumber});
   this.recovery=witness;this.changed();
   await waitForRecovery(delayMs,owner.signal);
   if(generation!==this.generation||recoveryRevision!==this.recoveryRevision||owner.signal.aborted)throw Error('NEWS_PAGE_UNAVAILABLE');
   controller=new AbortController();timedOut=false;deadline=performance.now()+NEWS_READING_ACTION_TIMEOUT_MS;
   timeout=setTimeout(()=>{timedOut=true;controller.abort();},NEWS_READING_ACTION_TIMEOUT_MS);
   retryState.request=Object.freeze({url,cache});this.recovery=Object.freeze({...witness,phase:'retrying'});this.changed();return true;
  };
  let recovered=false;
  const recover=():boolean=>{
   // Position-based readings keep their committed frontier. Only an explicit
   // refresh may replace this plan; an expired source or response may not.
   if(retried||context.positionLease===true&&!this.positionLeaseUnavailable||!recoverExpired||recovered||generation!==this.generation)return false;
   recovered=true;this.retainedCount=this.items.length;this.activePage=null;this.activeItems=Object.freeze([]);this.resolution=EMPTY_NEWS_RESOLUTION;this.unseen=Object.freeze([]);
   this.usedCursors.clear();this.freshStart=true;return true;
  };
  if(expired)recover();
  // At most three GETs in one action. One recovery can add a <=30s cooldown
  // and one final 12s I/O window: the explicit worst-case wall time is 54s.
  const job=(async():Promise<void>=>{
   try{
    for(let scanned=0;scanned<NEWS_REFRESH_MAX_PAGES;scanned++){
     if(this.activePage&&Date.parse(newsEditionExpiry(this.activePage))<=this.clock()&&!recover()){
      this.error='expired';this.manualContinuation=true;return;
     }
     const cursor=this.activePage?.nextCursor??null;
     if(cursor!==null&&this.usedCursors.has(cursor))throw Error('NEWS_PAGE_INVALID');
     const {positionLease:_positionLease,...legacyContext}=context;
     const wireContext:NewsEditionContext=this.positionLeaseUnavailable?legacyContext:context;
     const query=newsEditionPageQuery(wireContext,cursor);
     if(cursor===null&&this.freshStart&&context.pageLease===true)query.set('renew','1');
     const url='/api/news-page?'+query.toString(),cache:RequestCache=cursor===null&&!this.freshStart?'default':'no-store';
     if(retryState.request!==null&&(retryState.request.url!==url||retryState.request.cache!==cache))throw Error('NEWS_PAGE_INVALID');
     retryState.request=null;
     let response:Response;
     try{response=await newsPageResponse(this.fetcher,url,cache,controller.signal);}
     catch(error){
      // Only the reader's own initial header deadline can retry without an HTTP
      // response. A body failure, navigation abort or continuation timeout cannot.
      if(timedOut&&scanned===0&&cursor===null&&this.activePage===null&&this.activeItems.length===0&&this.resolution.entries.length===0
        &&await retryRead('initial-timeout',NEWS_READING_INITIAL_TIMEOUT_BACKOFF_MS,scanned+1,url,cache))continue;
      throw error;
     }
     if(generation!==this.generation){await response.body?.cancel();return;}
     if(response.status===503){
      const delay=recoveryDelay(response);
      if(delay!==null&&!retried&&context.selection!=='nf'&&scanned+1<NEWS_REFRESH_MAX_PAGES){
       let notice:unknown;
       try{notice=await jsonBody(response,controller.signal,1024);}
       catch{void response.body?.cancel().catch(()=>undefined);throw Error('NEWS_PAGE_UNAVAILABLE');}
       if(typeof notice!=='object'||notice===null||Array.isArray(notice)||Object.keys(notice).length!==1||!('error' in notice)||notice.error!=='NEWS_CORPUS_UNAVAILABLE')throw Error('NEWS_PAGE_UNAVAILABLE');
       // This is one bounded retry of API unavailability, not a claim that the
       // server's configuration, validation or upstream cause was transient.
       if(await retryRead('unavailable',delay,scanned+1,url,cache))continue;
      }else await response.body?.cancel();
      throw Error('NEWS_PAGE_UNAVAILABLE');
     }
     if(response.status===409&&wireContext.positionLease===true&&cursor===null&&this.activePage===null&&this.activeItems.length===0&&this.resolution.entries.length===0){
      const notice=await jsonBody(response,controller.signal,1024);
      if(generation!==this.generation)return;
      if(typeof notice!=='object'||notice===null||Array.isArray(notice)||Object.keys(notice).length!==1||!('error' in notice)||notice.error!=='NEWS_POSITION_LEASE_NOT_READY')throw Error('NEWS_PAGE_INVALID');
      // Only the server's strictly verified previous-schema capability permits
      // this one initial negotiation. A committed position plan never downgrades.
      this.positionLeaseUnavailable=true;this.freshStart=true;
      if(scanned+1===NEWS_REFRESH_MAX_PAGES){this.error='unavailable';this.manualContinuation=true;return;}
      continue;
     }
     if(response.status===410||response.status===400&&cursor!==null){
      await response.body?.cancel();if(generation!==this.generation)return;
      if(wireContext.positionLease===true&&response.status===400)throw Error('NEWS_PAGE_INVALID');
      if(recover())continue;
      this.error='expired';this.manualContinuation=true;return;
     }
     if(!response.ok){await response.body?.cancel();throw Error('NEWS_PAGE_UNAVAILABLE');}
     const value=await jsonBody(response,controller.signal);
     if(generation!==this.generation)return;
     // An expired response is never accepted. At most one fresh cursor can be
     // attempted within this same generation, timeout and three-request budget.
     const validationNow=this.clock();
     if(typeof value==='object'&&value!==null&&'expiresAt' in value&&typeof value.expiresAt==='string'&&Date.parse(value.expiresAt)<=validationNow){
      if(wireContext.positionLease===true){
       // Retry the same uncommitted interval. A first-page retry alone bypasses
       // shared head caching; it has no accepted prefix or cursor to discard.
       if(cursor===null)this.freshStart=true;
       if(scanned+1<NEWS_REFRESH_MAX_PAGES)continue;
       this.error='expired';this.manualContinuation=true;return;
      }
      if(recover())continue;
      this.error='expired';this.manualContinuation=true;return;
     }
     if(!validNewsPage(value,validationNow,context.city)){
      const generationHeader=response.headers.get(NEWS_GENERATION_HEADER);
      this.newerContract=cursor===null&&!response.redirected&&generationHeader!==null&&
       /^[1-9][0-9]{0,5}$/u.test(generationHeader)&&Number(generationHeader)>NEWS_GEOGRAPHIC_GENERATION;
      throw Error('NEWS_PAGE_INVALID');
     }
     if(!matchesNewsEditionContext(value,wireContext))throw Error('NEWS_PAGE_INVALID');
     if(controller.signal.aborted)throw Error('NEWS_PAGE_UNAVAILABLE');
     if(this.dayWindow!==null&&(value.day?.date!==this.dayWindow.date||value.day.timeZone!==this.dayWindow.timeZone||this.dayChanged(this.clock())))throw Error('NEWS_PAGE_INVALID');
     if(Date.parse(value.expiresAt)<=this.clock()){
      if(wireContext.positionLease===true){
       if(cursor===null)this.freshStart=true;
       if(scanned+1<NEWS_REFRESH_MAX_PAGES)continue;
       this.error='expired';this.manualContinuation=true;return;
      }
      if(recover())continue;
      this.error='expired';this.manualContinuation=true;return;
     }
     const resolution=value.resolution?appendNewsReadingResolution(this.resolution,value):EMPTY_NEWS_RESOLUTION;
     if(value.resolution&&value.geographicPackages&&!validGeographicResolutionDiversity(resolution.entries,value.geographicPackages))throw Error('NEWS_PAGE_INVALID');
     const geographicHome=context.geographicHome===true;
     const boundaries=new Map<string,GeographicRoundBoundary>();
     if(geographicHome){
      const positions=value.geographicPositions;
      const needsPositions=value.filter!=='all'&&value.filteredTotal!==value.total;
      if(needsPositions!==(positions!==undefined))throw Error('NEWS_PAGE_INVALID');
      const previous=value.resolution
       ?this.resolution.entries.filter(entry=>entry.outcome==='delivered').at(-1)?.editionPosition??-1
       :this.activePage?.geographicPositions?.at(-1)??-1;
      if(positions?.[0]!==undefined&&positions[0]<=previous)throw Error('NEWS_PAGE_INVALID');
      if(!value.geographicPackages)throw Error('NEWS_PAGE_INVALID');
      const slots=Array.from(geographicPackageSlots(value.geographicPackages));
      const deliveredPositions=value.resolution?new Map(value.resolution.entries.flatMap(entry=>entry.outcome==='delivered'?[[entry.itemKey,entry.editionPosition] as const]:[])):null;
      let previousRound=slots[value.resolution||positions?previous:this.activeItems.length-1]?.round;
      for(const [index,item] of value.items.entries()){
       const position=deliveredPositions?.get(item.key)??positions?.[index]??this.activeItems.length+index;
       const slot=slots[position];
       if(!slot||slot.scope!==pageItemEventTier(item,context.city??null,value.countryCode,value.neighborhood))throw Error('NEWS_PAGE_INVALID');
       boundaries.set(item.key,{starts:slot.round!==previousRound,ends:slot.round!==slots[position+1]?.round});
       previousRound=slot.round;
      }
     }
     const prior=this.activePage;
     if(prior&&(value.epoch!==prior.epoch||value.revision!==prior.revision||value.generatedAt!==prior.generatedAt||value.startedAt!==prior.startedAt
       ||value.period!==prior.period||value.neighborhood!==prior.neighborhood||value.coverage.neighborhood!==prior.coverage.neighborhood||(value.cityConfirmed===true)!==(prior.cityConfirmed===true)||(value.sourceScope??'edition')!==(prior.sourceScope??'edition')||(value.selection??'browse')!==(prior.selection??'browse')||JSON.stringify(value.day)!==JSON.stringify(prior.day)
       ||newsEditionExpiry(value)!==newsEditionExpiry(prior)||(value.editionExpiresAt!==undefined)!==(prior.editionExpiresAt!==undefined)||value.total!==prior.total||value.articleTotal!==prior.articleTotal||value.filteredTotal!==prior.filteredTotal||value.countryCode!==prior.countryCode
       ||JSON.stringify(value.geographicPackages)!==JSON.stringify(prior.geographicPackages)
       ||value.coverage.national!==prior.coverage.national||value.coverage.local!==prior.coverage.local||value.coverage.international!==prior.coverage.international
       ||Object.keys(prior.counts).some(key=>value.counts[key]!==prior.counts[key]||(value.primaryCounts??value.counts)[key] !== (prior.primaryCounts??prior.counts)[key])))throw Error('NEWS_PAGE_INVALID');
     if(value.nextCursor!==null&&(value.nextCursor===cursor||this.usedCursors.has(value.nextCursor)||value.items.length===0&&!value.resolution))throw Error('NEWS_PAGE_INVALID');
     const ids=new Set<string>(),identities=new Set<string>(),urls=new Set<string>(),keys=new Set<string>(),stories=new Set<string>();
     const activeItems=Object.freeze([...this.activeItems,...value.items]);
     for(const item of activeItems){
      if(keys.has(item.key)||item.story&&stories.has(item.story.key))throw Error('NEWS_PAGE_INVALID');
      keys.add(item.key);if(item.story)stories.add(item.story.key);
      for(const original of originals(item)){
       const [id,identity,url]=itemIdentity(original);
       if(ids.has(id)||identities.has(identity)||urls.has(url))throw Error('NEWS_PAGE_INVALID');
       ids.add(id);identities.add(identity);urls.add(url);
      }
     }
     if(value.resolution){
      if(activeItems.length!==resolution.entries.length-resolution.unavailable.length)throw Error('NEWS_PAGE_INVALID');
     }else{
      if(activeItems.length>value.filteredTotal||value.nextCursor===null&&activeItems.length!==value.filteredTotal)throw Error('NEWS_PAGE_INVALID');
      if(value.nextCursor===null&&value.filteredTotal===value.total&&activeItems.reduce((sum,item)=>sum+(item.story?.sourceTotal??1),0)!==value.articleTotal)throw Error('NEWS_PAGE_INVALID');
     }
     // Stage aliases, ownership and updates together: invalid/late/over-budget
     // pages cannot partially change the reading or its separately checked changes.
     const draft:ReadingDraft={seen:new Set(this.seen),owners:new Map(this.owners),novelty:new Map(this.novelty),
      updates:new Map(this.updates),currentSources:new Map(this.currentSources),additions:[],updateUnits:this.updateUnits};
     const queued=[...this.unseen],rounds=this.rounds.map(round=>({...round,categories:[...round.categories]}));
     // Browsing stores only an envelope. A finite NF page has at most18 items and is shared
     // by its source contexts so every source disclosure can validate the complete NF contract.
     const edition=context.selection==='nf'?Object.freeze(value):newsBrowseProjection(value,[]);
     for(const item of value.items){
      const entry=Object.freeze({item,edition});
      if((!geographicHome||context.selection==='nf')&&knownReadingKeys(draft.seen,readingKeys(item)))acceptReadingEntry(draft,entry);else queued.push(entry);
     }
     const unscanned=value.filter==='all'?new Map(Object.entries(value.primaryCounts??value.counts)):new Map([[value.filter,value.filteredTotal]]);
     if(value.resolution){
      if(value.filter==='all')for(const [category,count] of Object.entries(resolution.primaryCounts))unscanned.set(category,(unscanned.get(category)??0)-count);
      else unscanned.set(value.filter,value.filteredTotal-resolution.entries.length);
     }else for(const item of activeItems){const category=newsPresentationCategory(item,value.filter)??'other';unscanned.set(category,(unscanned.get(category)??0)-1);}
     if([...unscanned.values()].some(count=>count<0))throw Error('NEWS_PAGE_INVALID');
     if(context.selection==='nf')emitFiniteReading(draft,queued,rounds,this.items,geographicHome);
     else if(geographicHome)emitGeographicReading(draft,queued,rounds,this.items.length,value.nextCursor===null,boundaries);
     else emitReadingRounds(draft,queued,rounds,unscanned,this.items.length,this.retainedCount>0,this.visibleTailCategory);
     const reserved=new Set(draft.seen);
     for(const entry of queued)retainReadingKeys(reserved,readingKeys(entry.item));
     if(this.items.length+draft.additions.length+queued.length+draft.updateUnits>NEWS_READING_MAX_ITEMS||reserved.size>NEWS_READING_MAX_KEYS){
      this.limitReached=true;return;
     }
     for(const entry of draft.additions)this.itemEditions.set(entry.item.key,entry.edition);
     if(value.resolution)for(const item of value.items){
      const entry=value.resolution.entries.find(entry=>entry.outcome==='delivered'&&entry.itemKey===item.key);
      if(entry)this.planReferences.set(item,Object.freeze({entry,edition}));
     }
     this.seen=draft.seen;this.owners=draft.owners;this.novelty=draft.novelty;this.updates=draft.updates;this.currentSources=draft.currentSources;this.updateUnits=draft.updateUnits;
     const additions=draft.additions.map(entry=>entry.item);
     this.items=Object.freeze([...this.items,...additions]);this.unseen=Object.freeze(queued);
     this.rounds=Object.freeze(rounds.map(round=>Object.freeze({...round,categories:Object.freeze(round.categories)})));
     this.activeItems=activeItems;this.resolution=resolution;this.activePage=value;this.page=value;this.freshStart=false;
     if(this.recovery?.phase==='retrying')this.recovery=Object.freeze({...this.recovery,phase:'recovered'});
     if(cursor!==null)this.usedCursors.add(cursor);
     this.limitReached=this.items.length+this.unseen.length+this.updateUnits>=NEWS_READING_MAX_ITEMS||reserved.size>=NEWS_READING_MAX_KEYS;
     // A renewal may contain mostly already presented reports. Do not spend
     // a whole reader gesture on one or two new items when the existing
     // bounded action can still follow the validated signed cursor.
     // Count only accepted distinct news; original/source updates do not
     // inflate progress. Keep normal first-pass and legacy/NF behavior.
     const newItems=this.items.length-actionStartCount;
     const fillRecoveredPage=geographicHome&&context.pageLease===true&&context.selection==='browse'
       &&this.retainedCount>0&&newItems<NEWS_SERVER_PAGE_SIZE;
     if(value.nextCursor===null||this.limitReached||newItems>0&&!fillRecoveredPage){
      if(recovered&&newItems===0)this.manualContinuation=true;
      return;
     }
     if(scanned+1===NEWS_REFRESH_MAX_PAGES){
      this.manualContinuation=newItems===0;return;
     }
     // Keep the accepted cursor for a fresh reader gesture when slow renewal
     // has spent most of this action. Reserve one request's share before
     // dispatch; the current I/O window cannot extend beyond its deadline.
     if(fillRecoveredPage&&deadline-performance.now()<NEWS_READING_ACTION_TIMEOUT_MS/NEWS_REFRESH_MAX_PAGES){
      this.manualContinuation=newItems===0;return;
     }
    }
    this.manualContinuation=true;
   }catch(error){
    if(generation===this.generation)this.error=error instanceof Error&&error.message==='NEWS_PAGE_INVALID'?'invalid':'unavailable';
   }finally{
    clearTimeout(timeout);owner.signal.removeEventListener('abort',abortTransport);
    if(this.recoveryController===owner)this.recoveryController=null;
    if(generation===this.generation){
     if(this.recovery&&(this.error!==null||this.recovery.phase==='waiting'||this.recovery.phase==='retrying'))this.recovery=Object.freeze({...this.recovery,phase:owner.signal.aborted?'canceled':'failed'});
     this.loading=false;this.pending=null;this.controller=null;this.changed();
    }
   }
  })();
  this.pending=job;this.changed();return job;
 }
}
export class NewsStorySourcesError extends Error {
 constructor(readonly code:'expired'|'unavailable'){super(code);this.name='NewsStorySourcesError';}
}
/** Bounded anonymous transport; the caller additionally checks edition, story, offset and prior identities. */
async function fetchBoundedNewsSourcePage<T extends {readonly nextCursor:string|null}>(kind:'sources'|'references',validate:(value:unknown,now:number,city?:City)=>value is T,cursor:string,signal:AbortSignal,city:City|undefined,fetcher:typeof fetch,clock:()=>number):Promise<T> {
 if(typeof cursor!=='string'||cursor.length>2048||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u.test(cursor)||signal.aborted)throw new NewsStorySourcesError('unavailable');
 const controller=new AbortController(),abort=():void=>controller.abort();
 signal.addEventListener('abort',abort,{once:true});
 const timeout=setTimeout(abort,12_000);
 try{
  const response=await fetcher('/api/news-page?'+new URLSearchParams({[kind]:cursor}).toString(),{method:'GET',credentials:'omit',cache:'no-store',headers:{Accept:'application/json'},signal:controller.signal});
  if(response.status===410){await response.body?.cancel();throw new NewsStorySourcesError('expired');}
  if(!response.ok){await response.body?.cancel();throw new NewsStorySourcesError('unavailable');}
  const value=await jsonBody(response,controller.signal);
  if(!validate(value,clock(),city)||value.nextCursor===cursor)throw new NewsStorySourcesError('unavailable');
  return value;
 }catch(error){if(error instanceof NewsStorySourcesError)throw error;throw new NewsStorySourcesError('unavailable');}
 finally{clearTimeout(timeout);signal.removeEventListener('abort',abort);}
}
export function fetchNewsStorySources(cursor:string,signal:AbortSignal,city?:City,fetcher:typeof fetch=fetch,clock:()=>number=Date.now):Promise<NewsStorySourcesPage> {
 return fetchBoundedNewsSourcePage('sources',validNewsStorySourcesPage,cursor,signal,city,fetcher,clock);
}
/** Historical attribution is a separate, bounded read. It never renews evidence
 * and cannot be substituted for an eligible original or a delivered news card. */
export function fetchNewsPlanReferences(cursor:string,signal:AbortSignal,city?:City,fetcher:typeof fetch=fetch,clock:()=>number=Date.now):Promise<NewsPlanReferencesPage> {
 return fetchBoundedNewsSourcePage('references',validNewsPlanReferencesPage,cursor,signal,city,fetcher,clock);
}
export type NewsContinuationItem=NewsStreamItem&{readonly story?:NewsStorySummary};
interface ReadingEdition {
 readonly filter?:NewsStreamFilter;
 readonly language:Locale;
 readonly countryCode:string|null;
}
function readingSource(item:NewsPageItem,edition:ReadingEdition|undefined):NewsStorySource {
 return edition&&item.story?eventReadingOriginal(item,edition.language,edition.countryCode):item;
}

/** Convert views only; the server already fixed categories and sequence for the entire edition. */
export function continuationItems(items:readonly NewsPageItem[],now:number,edition?:ReadingEdition):readonly NewsContinuationItem[]{
 return items.map(item=>{
  const selected=readingSource(item,edition),presentation=newsPresentationCategory(item,edition?.filter);
  if(selected.kind==='local')return {kind:'local' as const,card:selected.card,key:item.key,category:presentation,
   url:selected.card.sourceUrl,publisher:selected.card.publisher,publishedAt:selected.card.news!.publishedAt,...(item.story?{story:item.story}:{})};
  const card=selected.card,category=editorialCategory(card);
  const related=item.story?[item,...item.story.related].flatMap(source=>source.kind==='global'&&source.card.id!==card.id?[source.card]:[]):[];
  return {kind:'global' as const,key:item.key,category:presentation,url:card.sourceUrl,publisher:card.publisher,publishedAt:card.date,...(item.story?{story:item.story}:{}),
   view:{...readingCard(card,now,related),reason:'Original report in this checked news edition.',localMatch:false,grouping:item.story?.basis??'single' as const,
    storyKey:item.story?.key??'article:'+card.identity,...(category===null?{}:{category})}};
 });
}
