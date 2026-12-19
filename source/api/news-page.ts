import {withCommissionReadings} from '../src/iceo/commission-readings.js';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {createHash} from 'node:crypto';
import {getVercelOidcTokenSync} from '@vercel/oidc';
import {createEditorialTranslationService} from '../src/iceo/editorial-translation-service.js';
import {createNewsPageService,parseNewsPageRequest,parseNewsSourcesRequest,parseNewsReferencesRequest,NewsPageError,pagePutMetrics,type NewsPageReader,type NewsPageFailurePhase} from '../src/iceo/news-page.js';
import type {PlanPutMetrics} from '../src/iceo/news-reading-plan-store.js';
import type {NewsReadFailureReason} from '../src/iceo/news-corpus-store.js';
import {NEWS_GEOGRAPHIC_GENERATION,NEWS_GENERATION_HEADER,newsOriginalLanguage,validNewsPage,validNewsStorySourcesPage,validNewsPlanReferencesPage,NEWS_MAX_RESPONSE_BYTES,type NewsPage,type NewsPageItem,type NewsStorySourcesPage,type NewsPlanReferencesPage} from '../src/iceo/news-page-contracts.js';
import {newsLanguageMatches} from '../src/iceo/news-sources.js';
import {findCity} from '../src/local/cities.js';
import {localeFromPreference, type Locale} from '../src/i18n/locale.js';
import {NEWSROOM_MAX_BYTES, newsroomRevisionPayload, parseNewsroomReadings, type NewsroomReadings} from '../src/iceo/newsroom-readings.js';
import {readBounded} from '../src/iceo/transport.js';
import {prepareNewsroomCatalog,withPreparedEditorialReadings,withPreparedTranslations,type PagePreparedTranslationReader} from '../src/iceo/newsroom-preparation.js';
import {withPreparedNativeReadings} from '../src/iceo/news-original-language.js';

const NEWSROOM_ORIGIN = 'https://raw.githubusercontent.com/razvannitu-glitch/dlkt-info/refs/heads/dlkt-newsroom/readings/';

export interface NewsPageFailure {readonly event:'news_page_unavailable';readonly phase:NewsPageFailurePhase;readonly reason:NewsReadFailureReason;readonly rpc?:PlanPutMetrics}
const FAILURE_PHASES:readonly string[]=['configuration','reader','capability','corpus','plan-read','plan-put','resolve','validation','enrichment','unknown'];
const FAILURE_REASONS:readonly string[]=['unknown','timeout-before-headers','timeout-after-headers','http-status','response-validation','transport'];
function failureDiagnostic(error:unknown,fallback:NewsPageFailurePhase):NewsPageFailure {
 const phase=error instanceof NewsPageError&&error.phase!==undefined?error.phase:fallback;
 const reason=error instanceof NewsPageError?error.reason:undefined;
 const rpc=phase==='plan-put'&&error instanceof NewsPageError?pagePutMetrics(error):undefined;
 return Object.freeze({event:'news_page_unavailable',phase:typeof phase==='string'&&FAILURE_PHASES.includes(phase)?phase:'unknown',
  reason:typeof reason==='string'&&FAILURE_REASONS.includes(reason)?reason:'unknown',...(rpc?{rpc}:{})});
}
const logFailure=(failure:NewsPageFailure):void=>{console.warn(JSON.stringify(failure));};

function newsroomRequest(input: string): {readonly locale:Locale;readonly prepared:boolean} | null {
  let url: URL;
  try { url = new URL(input, 'https://www.dlkt.info'); }
  catch { throw new NewsPageError('NEWS_PAGE_QUERY_INVALID'); }
  if (!url.searchParams.has('view')) return null;
  const fields = [...url.searchParams];
  const locale = localeFromPreference(url.searchParams.get('lang')),prepared=url.searchParams.has('prepared');
  if (url.href.length > 4096 || url.hash || url.pathname !== '/api/news-page'
      || fields.length !== (prepared?3:2) || new Set(fields.map(([key])=>key)).size!==fields.length
      || fields.some(([key])=>key!=='view'&&key!=='lang'&&key!=='prepared')
      || prepared&&url.searchParams.get('prepared')!=='1' || url.searchParams.get('view') !== 'readings' || !locale)
    throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
  return {locale,prepared};
}

async function readNewsroom(locale: Locale, fetcher: typeof fetch): Promise<NewsroomReadings | null> {
  const url = NEWSROOM_ORIGIN + encodeURIComponent(locale) + '.json';
  try {
    const response = await fetcher(url, {headers: {Accept:'application/json, text/plain'}, method:'GET',
      credentials:'omit', redirect:'error', signal:AbortSignal.timeout(4000)});
    const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (response.status !== 200 || response.redirected || !['text/plain','application/json'].includes(mime ?? '')) {
      await response.body?.cancel();
      return null;
    }
    const snapshot = parseNewsroomReadings(JSON.parse(await readBounded(response, NEWSROOM_MAX_BYTES)) as unknown, locale);
    if (!snapshot || snapshot.rows.some(row => row.revision !== locale + '-' +
        createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24))) return null;
    return snapshot;
  } catch { return null; }
}

// One bounded upstream read per locale and transport. Modern edition pages
// can reuse the same snapshot for the existing 30-second public catalogue
// lifetime. The explicit legacy catalogue route still sees sequential edits.
const pendingNewsroomReads = new WeakMap<typeof fetch, Map<Locale, Promise<NewsroomReadings | null>>>();
const recentNewsroomReads = new WeakMap<typeof fetch, Map<Locale,{value:NewsroomReadings;checkedAt:number;until:number}>>();
function sharedNewsroomRead(locale: Locale, fetcher: typeof fetch, clock:()=>number=Date.now,reuse=false,allowCold=true): Promise<NewsroomReadings | null> {
  let pending = pendingNewsroomReads.get(fetcher);
  if (!pending) {
    pending = new Map();
    pendingNewsroomReads.set(fetcher, pending);
  }
  const existing = pending.get(locale);
  if (existing) return allowCold?existing:Promise.resolve(null);
  let recent=recentNewsroomReads.get(fetcher);
  if(!recent){recent=new Map();recentNewsroomReads.set(fetcher,recent);}
  const cache=recent,cached=cache.get(locale),now=clock();
  if(reuse&&cached&&now>=cached.checkedAt&&now<cached.until)return Promise.resolve(cached.value);
  if(!allowCold)return Promise.resolve(null);
  const read = readNewsroom(locale, fetcher).then(value=>{
    const checkedAt=clock();
    if(value&&Number.isFinite(checkedAt))cache.set(locale,{value,checkedAt,until:checkedAt+30_000});
    else cache.delete(locale);
    return value;
  }).finally(() => pending.delete(locale));
  pending.set(locale, read);
  return read;
}

// The reader's first request has 12s. Reserve the last 2s for the optional
// 1.5s cache projection and serialization. Never cancel a shared public read
// on behalf of one slow consumer or treat timeout as an empty catalogue.
const INITIAL_ENRICHMENT_MS=10_000;
async function beforeDeadline<T>(work:Promise<T>,deadline:number,fallback:T):Promise<T>{
 if(!Number.isFinite(deadline))return work;
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  return await Promise.race([work,new Promise<T>(resolve=>{
   timer=setTimeout(()=>resolve(fallback),Math.max(0,deadline-performance.now()));
  })]);
 }finally{clearTimeout(timer);}
}

// Earlier readers enforce exact wire keys and require a matching publisher edition for native pairs.
function legacyPageItem(item:NewsPageItem):NewsPageItem {
 const {nativeReading:_singleton,nativeOriginalReadings:_auxiliary,publisherReading:_publisher,editorialReading:_editorial,preparedTranslation:_translation,story,...original}=item;
 if(!story)return original;
 const {citationKeys:_citations,nativeReading,...group}=story;
 if(nativeReading===undefined)return {...original,story:group};
 const source=nativeReading&&!nativeReading.field?[item,...story.related].find(entry=>entry.card.id===nativeReading.sourceId):undefined;
 const compatible=nativeReading&&source&&newsLanguageMatches(newsOriginalLanguage(source),nativeReading.locale);
 return {...original,story:{...group,nativeReading:compatible?nativeReading:null}};
}
function legacyNewsPage(page:NewsPage):NewsPage {
 return {...page,items:page.items.map(legacyPageItem)};
}

let singleton:NewsPageReader|null|undefined;
function publicReader():NewsPageReader|null {return singleton??=createNewsPageService(process.env);}
// Disabled until measured cache-read capacity is established. The page
// receives only the readPrepared capability, never a provider-capable read.
function preparedTranslationReader():PagePreparedTranslationReader|null {
 if(process.env.DLKT_INFO_PREPARED_TRANSLATION_DELIVERY_ENABLED!=='1')return null;
 try{
  const env=process.env.DLKT_INFO_TRANSLATION_STORE_ID?{...process.env,VERCEL_OIDC_TOKEN:getVercelOidcTokenSync()}:process.env;
  const service=createEditorialTranslationService(env,{observeFailure:()=>{}});
  return service?Object.freeze({readPrepared:service.readPrepared,planPreparedReads:service.planPreparedReads}):null;
 }catch{return null;}
}
/** News queries read the committed corpus. Reading queries serve only the vetted editorial feed. */
export async function handleNewsPage(request:IncomingMessage,response:ServerResponse,reader?:NewsPageReader|null,clock:()=>number=Date.now,newsroomFetch:typeof fetch=fetch,preparedReader?:PagePreparedTranslationReader|null,observeFailure:(failure:NewsPageFailure)=>void=logFailure):Promise<void> {
 const started=performance.now();
 response.setHeader('Content-Type','application/json; charset=utf-8');response.setHeader('X-Content-Type-Options','nosniff');
 response.setHeader('Cache-Control','no-store');response.setHeader('Referrer-Policy','no-referrer');
 const send=(status:number,value:unknown):void=>{response.statusCode=status;response.end(request.method==='HEAD'?'':JSON.stringify(value));};
 if(!['GET','HEAD'].includes(request.method??'')){response.setHeader('Allow','GET, HEAD');send(405,{error:'METHOD_NOT_ALLOWED'});return;}
 let phase:NewsPageFailurePhase='unknown';
 try{
  const reading = newsroomRequest(request.url ?? '');
  if (reading) {
   const snapshot = await sharedNewsroomRead(reading.locale, newsroomFetch,clock);
   if (!snapshot) {
    response.setHeader('Retry-After','30');
    send(503,{error:'NEWSROOM_READINGS_UNAVAILABLE'});return;
   }
   if (request.headers?.authorization === undefined && request.headers?.cookie === undefined)
    response.setHeader('Cache-Control','public, max-age=0, s-maxage=30, must-revalidate');
   phase='enrichment';const result=reading.prepared?await prepareNewsroomCatalog(snapshot):snapshot;
   if(reading.prepared){
    response.setHeader('X-DLKT-Catalog-Rows',String(snapshot.rows.length));
    response.setHeader('X-DLKT-Prepared-Rows',String(result.rows.length));
   }
   send(200,result);return;
  }
  const referencesCursor=parseNewsReferencesRequest(request.url??''),sourcesCursor=referencesCursor===null?parseNewsSourcesRequest(request.url??''):null;
  const query=referencesCursor===null&&sourcesCursor===null?parseNewsPageRequest(request.url??''):null;
  const readingMode=query===null?null:new URL(request.url??'','https://www.dlkt.info').searchParams.get('readingFields');
  const headlineCapable=readingMode==='4';
  const readingFields=readingMode==='1'||readingMode==='2'||readingMode==='3'||headlineCapable;
  const preparedDelivery=readingMode==='2'||readingMode==='3'||headlineCapable;
  phase='configuration';const source=reader===undefined?publicReader():reader;
  if(!source)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  phase='reader';
  let page:NewsPage|NewsStorySourcesPage|NewsPlanReferencesPage;
  if(referencesCursor!==null){if(!source.readReferences)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');page=await source.readReferences(referencesCursor);}
  else page=sourcesCursor===null?await source.read(query!,!readingFields&&query?.selection==='nf'):await source.readSources(sourcesCursor);
  phase='validation';const city=page.cityId===null?undefined:findCity(page.cityId)??undefined,checkedAt=clock(),expiresAt=Date.parse(page.expiresAt);
  // A signed continuation can expire after the service returns. Verify its contents within
  // the lease so corruption still yields 503 and a valid, expired page can trigger recovery.
  const continuation=referencesCursor!==null||sourcesCursor!==null||query?.cursor!=null;
  const validateAt=continuation?Math.min(checkedAt,expiresAt-1):checkedAt;
  if(!(referencesCursor!==null?validNewsPlanReferencesPage(page,validateAt,city):sourcesCursor===null?validNewsPage(page,validateAt,city):validNewsStorySourcesPage(page,validateAt,city)))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  if(query!==null&&'items' in page&&((query.positionLease===true)!==(page.positionLease===true)
   ||query.positionLease===true&&page.resolution===undefined||query.positionLease!==true&&page.resolution!==undefined))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  if(query!==null&&'items' in page&&((query.explore===true)!==(page.explore===true)))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  if(expiresAt<=checkedAt)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  // Old open readers validate prepared translations as complete pairs. Never
  // send them a valid headline-only receipt, even from a reused page.
  if('items' in page&&!headlineCapable&&page.items.some(item=>item.preparedTranslation&&item.preparedTranslation.reading.fields.summary===undefined))
   page={...page,items:page.items.map(item=>{
    if(!item.preparedTranslation||item.preparedTranslation.reading.fields.summary!==undefined)return item;
    const {preparedTranslation:_headline,...original}=item;return original;
   })};
  let body=JSON.stringify(page);
  if(Buffer.byteLength(body,'utf8')>NEWS_MAX_RESPONSE_BYTES)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  if('items' in page&&!readingFields)body=JSON.stringify(legacyNewsPage(page));
  if('items' in page&&readingFields){
   phase='enrichment';
   // The optional catalogue fetch overlaps existing language verification.
   // Do not start it on a page about to expire. No provider dispatch occurs.
   const catalogueRequested=preparedDelivery&&page.items.length>0&&expiresAt-checkedAt>4500;
   const deadline=preparedDelivery&&request.method==='GET'&&query?.positionLease===true&&!continuation
    ?started+INITIAL_ENRICHMENT_MS:Infinity;
   const catalogue=catalogueRequested
    ?beforeDeadline(sharedNewsroomRead(page.language,newsroomFetch,clock,true,performance.now()<deadline),deadline,null)
    :Promise.resolve(null);
   const prepared=await withPreparedNativeReadings(page,readingMode==='3'||headlineCapable);
   if(!validNewsPage(prepared,validateAt,city))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
   let delivery=prepared;
   body=JSON.stringify(prepared);
   if(Buffer.byteLength(body,'utf8')>NEWS_MAX_RESPONSE_BYTES)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
   const projected=performance.now()<deadline
    ?await beforeDeadline(withCommissionReadings(prepared,newsroomFetch,clock),deadline,prepared):prepared;
   if(projected!==prepared && validNewsPage(projected,validateAt,city)){
    const enriched=JSON.stringify(projected);
    if(Buffer.byteLength(enriched,'utf8')<=NEWS_MAX_RESPONSE_BYTES){delivery=projected;body=enriched;}
   }
   if(preparedDelivery){
    const snapshot=await catalogue;
    // A failed catalogue read is not evidence that reviewed copy is absent.
    // Keep the receipt omitted on this degraded page so the browser can use
    // its existing bounded prepared-catalogue recovery. A valid empty
    // catalogue (or an intentionally skipped short-lease read) stays explicit.
    if(snapshot!==null||!catalogueRequested){
     let ready=await withPreparedEditorialReadings(delivery,snapshot,clock);
     // Older open tabs reject the entire page for a mirror-pair receipt.
     // Negotiate only the projection. Every client gets both original URLs.
     if(ready.items.some(item=>item.story?.basis==='matching-headlines'&&item.editorialReading)){
      response.setHeader('Vary','X-DLKT-Edition-Pairs');
      if(request.headers?.['x-dlkt-edition-pairs']!=='1'){
       ready={...ready,items:ready.items.map(item=>item.story?.basis==='matching-headlines'&&item.editorialReading
        ?{...item,editorialReading:null}:item)};
      }
     }
     if(ready!==delivery&&validNewsPage(ready,validateAt,city)){
      const enriched=JSON.stringify(ready);
      if(Buffer.byteLength(enriched,'utf8')<=NEWS_MAX_RESPONSE_BYTES){delivery=ready;body=enriched;}
     }
    }
    // A HEAD request never consumes optional translation-cache reads.
    const cached=request.method==='GET'&&performance.now()<deadline?(preparedReader===undefined?(reader===undefined?preparedTranslationReader():null):preparedReader):null;
    if(cached)try{
     const translated=await withPreparedTranslations(delivery,cached,clock,headlineCapable);
     if(translated!==delivery&&validNewsPage(translated,Math.min(clock(),expiresAt-1),city)){
      const enriched=JSON.stringify(translated);
      if(Buffer.byteLength(enriched,'utf8')<=NEWS_MAX_RESPONSE_BYTES)body=enriched;
     }
    }catch{/* An optional cache outage must not suppress the committed edition. */}
   }
  }
  const now=clock(),remaining=expiresAt-now;
  if(remaining<=0)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  response.setHeader(NEWS_GENERATION_HEADER,String(NEWS_GEOGRAPHIC_GENERATION));
  response.setHeader('X-DLKT-News-Epoch',page.epoch);response.setHeader('X-DLKT-News-Revision',String(page.revision));
  response.setHeader('X-DLKT-News-Expires-At',page.expiresAt);
  const headers=request.headers??{},ttl=Math.min(10,Math.floor(remaining/1000));
  // This route is public and never personalizes from credentials. Cache only
  // anonymous initial editions keyed by a catalog place. A typed area stays out of shared caches.
  if(sourcesCursor===null&&referencesCursor===null&&query?.cursor===null&&query.neighborhood===undefined&&!new URL(request.url??'','https://www.dlkt.info').searchParams.has('renew')&&headers.authorization===undefined&&headers.cookie===undefined&&ttl>=1){
   response.setHeader('Cache-Control','public, max-age=0, s-maxage='+ttl+', must-revalidate');
   const etag='"'+createHash('sha256').update(body,'utf8').digest('hex')+'"';response.setHeader('ETag',etag);
   const condition=headers['if-none-match'],values=(Array.isArray(condition)?condition.join(','):condition??'').split(',').map(value=>value.trim());
   // The read and validity checks above always precede conditional responses.
   if(values.some(value=>value===etag||value==='W/'+etag||value==='*')){response.statusCode=304;response.end();return;}
  }
  response.statusCode=200;response.end(request.method==='HEAD'?'':body);
 }catch(error){
  const code=error instanceof NewsPageError?error.code:'NEWS_CORPUS_UNAVAILABLE';
  const status=code==='NEWS_EDITION_EXPIRED'?410:code==='NEWS_POSITION_LEASE_NOT_READY'?409:code==='NEWS_CORPUS_UNAVAILABLE'?503:400;
  response.setHeader('Cache-Control','no-store');
  if(status===503){
   response.setHeader('Retry-After','30');
   // Vercel associates this bounded event with the invocation. Only classifications and measured transport counters are logged.
   try{observeFailure(failureDiagnostic(error,phase));}catch{/* Diagnostics cannot change the public failure response. */}
  }
  send(status,{error:code});
 }
}
export default handleNewsPage;
