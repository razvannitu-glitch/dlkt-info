import {createHash} from 'node:crypto';
import {prepareReadingLanguage} from './reading-language-preparation.js';
import {newsroomRevisionPayload,parseNewsroomReadings,type NewsroomReadings,type NewsroomReading} from './newsroom-readings.js';
import type {Locale} from '../i18n/locale.js';
import {NEWS_MAX_RESPONSE_BYTES,eventReadingOriginal,newsSourceEvidenceEpoch,newsTranslationContext,confirmedReadingFields,type NewsPage,type NewsPageItem} from './news-page-contracts.js';
import {normalizeEditorialTranslationSource,type EditorialTranslationSource} from './editorial-translation.js';
import {validPreparedTranslationReading,preparedTranslationShape,editorialErrorCode,type EditorialTranslationReferenceContext,type PreparedTranslationReading} from './editorial-translation-contracts.js';
import type {PreparedEditorialTranslationReader,PreparedEditorialTranslationCandidate,PreparedEditorialTranslationPlan} from './editorial-translation-service.js';
import {verifyPreparedEditorialReading} from './reviewed-event-briefs.js';

const byteLength=(value:unknown):number=>Buffer.byteLength(JSON.stringify(value),'utf8');
const readingKey=(item:NewsPageItem):string=>item.story?.key??item.key;

/** Capture exactly the relevant rows before the first asynchronous check.
 * A duplicate identity cannot choose its own winning revision by array order.
 * Never freeze or retain the caller's mutable publisher or catalogue data. */
function candidateRows(snapshot:NewsroomReadings,keys?:ReadonlySet<string>):readonly NewsroomReading[]{
 const subset=keys?{...snapshot,rows:snapshot.rows.filter(row=>keys.has(row.key))}:snapshot;
 const catalog=parseNewsroomReadings(subset,snapshot.locale);
 if(!catalog)return [];
 return catalog.rows.map(row=>Object.freeze({...row,
  evidence:Object.freeze(row.evidence.map(reference=>Object.freeze({...reference})))}));
}
async function confirmedPair(row:NewsroomReading,locale:Locale):Promise<boolean>{
 return (await prepareReadingLanguage(row.title,row.summary,locale)).length===2;
}

/** A catalogue can establish revision and language. Original membership and
 * the independent evidence deadline must still be verified on each page. */
export async function prepareNewsroomCatalog(snapshot:NewsroomReadings):Promise<NewsroomReadings> {
 const locale=snapshot.locale,rows:NewsroomReading[]=[];
 for(const row of candidateRows(snapshot)){
  const digest=createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex');
  if(row.revision===locale+'-'+digest.slice(0,24)&&await confirmedPair(row,locale))rows.push(row);
 }
 return Object.freeze({version:1 as const,locale,rows:Object.freeze(rows)});
}

/** Null denotes a checked absence. Omission preserves a bounded catalogue
 * recovery path when an approved pair cannot fit in the wire response.
 * Every attached receipt still binds the exact revision and complete evidence. */
export async function withPreparedEditorialReadings(page:NewsPage,snapshot:NewsroomReadings|null,clock:()=>number=Date.now):Promise<NewsPage> {
 const locale=page.language,deadline=Date.parse(page.expiresAt);
 const items:NewsPageItem[]=page.items.map(item=>Object.freeze({...item,editorialReading:null}));
 let bytes=byteLength({...page,items});
 if(bytes>NEWS_MAX_RESPONSE_BYTES)return page;
 if(snapshot?.locale===locale&&Number.isFinite(deadline)){
  const rows=new Map(candidateRows(snapshot,new Set(items.map(readingKey))).map(row=>[row.key,row]));
  for(const [index,item] of items.entries()){
   const row=rows.get(readingKey(item));if(!row)continue;
   const now=clock();if(!Number.isFinite(now)||now>=deadline)break;
   const receipt=Object.freeze({locale,row});
   const checked=await verifyPreparedEditorialReading(item,locale,receipt);
   if(!checked||!Number.isFinite(checked.expiry)||checked.expiry<=clock()||!await confirmedPair(row,locale))continue;
   const completed=clock();if(!Number.isFinite(completed)||completed>=Math.min(deadline,checked.expiry))continue;
   const candidate=Object.freeze({...item,editorialReading:receipt});
   const before=byteLength(item),delta=byteLength(candidate)-before;
   if(bytes+delta<=NEWS_MAX_RESPONSE_BYTES){items[index]=candidate;bytes+=delta;}
   else{
    const {editorialReading:_absent,...recoverable}=item;
    items[index]=Object.freeze(recoverable);bytes+=byteLength(recoverable)-before;
   }
  }
 }
 return Object.freeze({...page,items:Object.freeze(items)});
}

/** Optional provider-cache projection. This capability cannot dispatch a paid
 * translation. Existing read limits still apply. Keep the independent page
 * deadline and the active slot even if an injected transport ignores abort. */
export type PagePreparedTranslationReader=Pick<PreparedEditorialTranslationReader,'readPrepared'>
 &Partial<Pick<PreparedEditorialTranslationReader,'planPreparedReads'>>;
const MAX_PAGE_CACHE_READS=4,MAX_ACTIVE_CACHE_READS=2,CACHE_DELIVERY_MS=1500;
let activeCacheReads=0;
type CacheProjection={readonly receipt:PreparedTranslationReading|null;readonly stop:boolean};
type CacheCandidate={readonly index:number;readonly item:NewsPageItem;readonly original:EditorialTranslationSource;
 readonly context:EditorialTranslationReferenceContext;readonly candidate:PreparedEditorialTranslationCandidate};
/** A timeout never frees an underlying work slot until that work actually
 * settles. Both registry screening and cache reads share the same limit. */
async function cacheWork<T>(signal:AbortSignal,cancelled:T,work:()=>Promise<T>):Promise<T>{
 if(signal.aborted||activeCacheReads>=MAX_ACTIVE_CACHE_READS)return cancelled;
 activeCacheReads++;
 const pending=(async()=>work())().finally(()=>{activeCacheReads--;});
 let abort:()=>void=()=>{};
 const cancel=new Promise<T>(resolve=>{abort=()=>resolve(cancelled);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});
 try{return await Promise.race([pending,cancel]);}
 finally{signal.removeEventListener('abort',abort);}
}
export async function withPreparedTranslations(page:NewsPage,reader:PagePreparedTranslationReader|null,clock:()=>number=Date.now,headlineCapable=false):Promise<NewsPage>{
 if(!reader||typeof reader.readPrepared!=='function'||!Number.isFinite(clock())||Date.parse(page.expiresAt)-clock()<=CACHE_DELIVERY_MS+15000)return page;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),CACHE_DELIVERY_MS),signal=controller.signal;
 const deadline=clock()+CACHE_DELIVERY_MS,items=[...page.items];
 let attempts=0,bytes=byteLength(page),changed=false;
 const stopped=():boolean=>signal.aborted||clock()>=deadline||Date.parse(page.expiresAt)<=clock();
 try{
  const candidates:CacheCandidate[]=[];
  for(const [index,item] of page.items.entries()){
   if(stopped())break;
   if(item.editorialReading||item.publisherReading||item.preparedTranslation)continue;
   const source=eventReadingOriginal(item,page.language,page.countryCode);
   const native=confirmedReadingFields(item,source,page.language);
   if(native==='both')continue;
   const original=normalizeEditorialTranslationSource(source.kind==='global'?{kind:'global',card:source.card}:{kind:'local',card:source.card},clock());
   const context=newsTranslationContext(source,newsSourceEvidenceEpoch(source,page),page.language);
   const shape=original?preparedTranslationShape(original.fields):null;
   if(!original||!context||!shape||shape==='headline'&&(!headlineCapable||native==='title'))continue;
   const candidate:PreparedEditorialTranslationCandidate={query:context.query,expectedContentHash:original.contentHash,shape};
   candidates.push({index,item,original,context,candidate});
  }
  if(!candidates.length||stopped())return page;
  // An ungranted prefix must not consume all four cache admissions or hide
  // an already prepared, authorized original on a later page position.
  let plan:PreparedEditorialTranslationPlan|null=null;
  const planReads=reader.planPreparedReads;
  if(planReads){
   try{plan=await cacheWork<PreparedEditorialTranslationPlan|null>(signal,null,()=>planReads.call(reader,candidates.map(value=>value.candidate),signal));}
   catch{return page;}
   if(!plan||stopped())return page;
  }
  const allowed=plan?new Set(plan.indexes):null;
  for(const [position,{index,item,original,context,candidate:{shape}}] of candidates.entries()){
   if(stopped()||attempts>=MAX_PAGE_CACHE_READS||activeCacheReads>=MAX_ACTIVE_CACHE_READS)break;
   if(allowed&&!allowed.has(position))continue;
   attempts++;
   const result=await cacheWork<CacheProjection>(signal,{receipt:null,stop:true},async()=>{
    try{
     const reading=await (plan?plan.read(position):reader.readPrepared(context.query,signal,original.contentHash,shape));
     if(!reading||stopped())return {receipt:null,stop:stopped()};
     // Validate the unmodified cache response before clamping its lease.
     // Parsing and reformatting an invalid timestamp must never grant it validity.
     if(!validPreparedTranslationReading({contentHash:original.contentHash,reading},context,clock()))return {receipt:null,stop:false};
     const expiry=Math.min(Date.parse(reading.expiresAt),Date.parse(page.expiresAt),Date.parse(original.availableUntil),clock()+300000);
     if(!Number.isFinite(expiry)||expiry<=clock()+15000)return {receipt:null,stop:false};
     const fields=Object.freeze({...reading.fields});
     const receipt=Object.freeze({contentHash:original.contentHash,reading:Object.freeze({...reading,fields,
      query:Object.freeze({...reading.query}),outcomes:Object.freeze({...reading.outcomes}),
      sourceLanguages:Object.freeze({...reading.sourceLanguages}),expiresAt:new Date(expiry).toISOString()})});
     if((await prepareReadingLanguage(fields.title,fields.summary,page.language)).length!==(shape==='headline'?1:2)||stopped())return {receipt:null,stop:stopped()};
     if(!validPreparedTranslationReading(receipt,context,clock())||expiry<=clock()+15000)return {receipt:null,stop:false};
     return {receipt,stop:false};
    }catch(error){
     const code=typeof error==='object'&&error!==null&&'code' in error&&editorialErrorCode(error.code)?error.code:'TRANSLATION_STORAGE_UNAVAILABLE';
     return {receipt:null,stop:['TRANSLATION_STORAGE_UNAVAILABLE','TRANSLATION_RATE_LIMITED','TRANSLATION_BUDGET_EXHAUSTED','TRANSLATION_DISABLED','TRANSLATION_TIMEOUT'].includes(code)};
    }
   });
   if(stopped()||result.stop)break;
   if(!result.receipt)continue;
   const candidate=Object.freeze({...item,preparedTranslation:result.receipt}),delta=byteLength(candidate)-byteLength(item);
   if(bytes+delta>NEWS_MAX_RESPONSE_BYTES)continue;
   items[index]=candidate;bytes+=delta;changed=true;
  }
  return changed?Object.freeze({...page,items:Object.freeze(items)}):page;
 }finally{clearTimeout(timer);controller.abort();}
}
