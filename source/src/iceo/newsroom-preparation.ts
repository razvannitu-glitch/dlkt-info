import {createHash} from 'node:crypto';
import {prepareReadingLanguage} from './reading-language-preparation.js';
import {newsroomRevisionPayload,type NewsroomReadings,type NewsroomReading} from './newsroom-readings.js';
import type {Locale} from '../i18n/locale.js';
import {NEWS_MAX_RESPONSE_BYTES,eventReadingOriginal,newsSourceEvidenceEpoch,newsTranslationContext,confirmedReadingFields,type NewsPage,type NewsPageItem} from './news-page-contracts.js';
import {normalizeEditorialTranslationSource} from './editorial-translation.js';
import {validPreparedTranslationReading,editorialErrorCode,type PreparedTranslationReading} from './editorial-translation-contracts.js';
import type {PreparedEditorialTranslationReader} from './editorial-translation-service.js';
import {verifyPreparedEditorialReading} from './reviewed-event-briefs.js';

/** Editorial authority and source evidence remain separate from the shared
 * ICEO 2 language receipts. The exact signed authoring row must still match. */
async function preparedRow(row:NewsroomReading,locale:Locale):Promise<boolean> {
 const payload=newsroomRevisionPayload(row);
 const digest=createHash('sha256').update(payload).digest('hex');
 if(row.revision!==locale+'-'+digest.slice(0,24))return false;
 const fields=await prepareReadingLanguage(row.title,row.summary,locale);
 return fields.length===2&&row.revision===locale+'-'+digest.slice(0,24)&&newsroomRevisionPayload(row)===payload;
}
/** Only the existing structurally validated upstream catalogue reaches here.
 * No external inference, authorization, or mutation of the original evidence. */
export async function prepareNewsroomCatalog(snapshot:NewsroomReadings):Promise<NewsroomReadings> {
 const rows:NewsroomReading[]=[];
 for(const row of snapshot.rows)if(await preparedRow(row,snapshot.locale))rows.push(row);
 return Object.freeze({version:1 as const,locale:snapshot.locale,rows:Object.freeze(rows)});
}

/** ICEO 2 delivery: check only catalogue rows for this exact page. Keep
 * originals, source order, signed continuations and edition expiry intact.
 * No provider dispatch or invented text; unresolved rows remain explicit null. */
export async function withPreparedEditorialReadings(page:NewsPage,snapshot:NewsroomReadings|null,clock:()=>number=Date.now):Promise<NewsPage> {
 const items:NewsPageItem[]=page.items.map(item=>Object.freeze({...item,editorialReading:null}));
 let bytes=Buffer.byteLength(JSON.stringify({...page,items}),'utf8');
 // A legacy wire response is safer than exceeding the existing hard limit.
 if(bytes>NEWS_MAX_RESPONSE_BYTES)return page;
 if(snapshot?.locale===page.language){
  const rows=new Map(snapshot.rows.map(row=>[row.key,row]));
  for(const [index,item] of items.entries()){
   if(clock()>=Date.parse(page.expiresAt))break;
   const row=rows.get(item.story?.key??item.key);if(!row)continue;
   const receipt=Object.freeze({locale:page.language,row});
   const checked=await verifyPreparedEditorialReading(item,page.language,receipt);
   if(!checked||checked.expiry<=clock()||!await preparedRow(row,page.language)||checked.expiry<=clock()||clock()>=Date.parse(page.expiresAt))continue;
   const candidate=Object.freeze({...item,editorialReading:receipt});
   const delta=Buffer.byteLength(JSON.stringify(candidate),'utf8')-Buffer.byteLength(JSON.stringify(item),'utf8');
   if(bytes+delta>NEWS_MAX_RESPONSE_BYTES)continue;
   items[index]=candidate;bytes+=delta;
  }
 }
 return Object.freeze({...page,items:Object.freeze(items)});
}

/** Optional provider-cache projection. This capability cannot dispatch a paid
 * translation. Existing read limits still apply. Keep the independent page
 * deadline and the active slot even if an injected transport ignores abort. */
export type PagePreparedTranslationReader=Pick<PreparedEditorialTranslationReader,'readPrepared'>;
const MAX_PAGE_CACHE_READS=4,MAX_ACTIVE_CACHE_READS=2,CACHE_DELIVERY_MS=1500;
let activeCacheReads=0;
type CacheProjection={readonly receipt:PreparedTranslationReading|null;readonly stop:boolean};
export async function withPreparedTranslations(page:NewsPage,reader:PagePreparedTranslationReader|null,clock:()=>number=Date.now):Promise<NewsPage>{
 if(!reader||typeof reader.readPrepared!=='function'||!Number.isFinite(clock())||Date.parse(page.expiresAt)-clock()<=CACHE_DELIVERY_MS+15000)return page;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),CACHE_DELIVERY_MS),signal=controller.signal;
 const deadline=clock()+CACHE_DELIVERY_MS,items=[...page.items];
 let attempts=0,bytes=Buffer.byteLength(JSON.stringify(page),'utf8'),changed=false;
 const stopped=():boolean=>signal.aborted||clock()>=deadline||Date.parse(page.expiresAt)<=clock();
 try{
  for(const [index,item] of page.items.entries()){
   if(stopped()||attempts>=MAX_PAGE_CACHE_READS||activeCacheReads>=MAX_ACTIVE_CACHE_READS)break;
   if(item.editorialReading||item.publisherReading||item.preparedTranslation)continue;
   const source=eventReadingOriginal(item,page.language,page.countryCode);
   if(confirmedReadingFields(item,source,page.language)==='both')continue;
   const original=normalizeEditorialTranslationSource(source.kind==='global'?{kind:'global',card:source.card}:{kind:'local',card:source.card},clock());
   const context=newsTranslationContext(source,newsSourceEvidenceEpoch(source,page),page.language);
   if(!original||!context||typeof original.fields.title!=='string'||typeof original.fields.summary!=='string'
    ||original.fields.title.normalize('NFC').trim().replace(/\s+/gu,' ')===original.fields.summary.normalize('NFC').trim().replace(/\s+/gu,' '))continue;
   attempts++;activeCacheReads++;
   const work=(async():Promise<CacheProjection>=>{
    try{
     const reading=await reader.readPrepared(context.query,signal,original.contentHash);
     if(!reading||stopped())return {receipt:null,stop:stopped()};
     const expiry=Math.min(Date.parse(reading.expiresAt),Date.parse(page.expiresAt),Date.parse(original.availableUntil),clock()+300000);
     if(!Number.isFinite(expiry)||expiry<=clock()+15000)return {receipt:null,stop:false};
     const receipt=Object.freeze({contentHash:original.contentHash,reading:Object.freeze({...reading,expiresAt:new Date(expiry).toISOString()})});
     if(!validPreparedTranslationReading(receipt,context,clock())||stopped())return {receipt:null,stop:stopped()};
     if((await prepareReadingLanguage(reading.fields.title,reading.fields.summary,page.language)).length!==2||stopped())return {receipt:null,stop:stopped()};
     return {receipt,stop:false};
    }catch(error){
     const code=typeof error==='object'&&error!==null&&'code' in error&&editorialErrorCode(error.code)?error.code:'TRANSLATION_STORAGE_UNAVAILABLE';
     return {receipt:null,stop:['TRANSLATION_STORAGE_UNAVAILABLE','TRANSLATION_RATE_LIMITED','TRANSLATION_BUDGET_EXHAUSTED','TRANSLATION_DISABLED','TRANSLATION_TIMEOUT'].includes(code)};
    }
   })().finally(()=>{activeCacheReads--;});
   let abort:()=>void=()=>{};
   const cancel=new Promise<CacheProjection>(resolve=>{abort=()=>resolve({receipt:null,stop:true});signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});
   const result=await Promise.race([work,cancel]);signal.removeEventListener('abort',abort);
   if(stopped()||result.stop)break;
   if(!result.receipt)continue;
   const candidate=Object.freeze({...item,preparedTranslation:result.receipt}),delta=Buffer.byteLength(JSON.stringify(candidate),'utf8')-Buffer.byteLength(JSON.stringify(item),'utf8');
   if(bytes+delta>NEWS_MAX_RESPONSE_BYTES)continue;
   items[index]=candidate;bytes+=delta;changed=true;
  }
  return changed?Object.freeze({...page,items:Object.freeze(items)}):page;
 }finally{clearTimeout(timer);controller.abort();}
}
