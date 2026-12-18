import {publicSnapshotDigest} from './refresh-ledger.js';
import {nativeOriginalFields} from './news-original-language.js';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {localeFromPreference,type Locale} from '../i18n/locale.js';
import {findCity,listCountries,eventCityProof} from '../local/cities.js';
import type {City} from '../local/contracts.js';
import {newsCard} from '../local/service.js';
import {newsFeed,NEWS_WINDOW_MS,validLocalNewsArticle} from '../local/news-policy.js';
import {ICEO_SOURCES} from './registry.js';
import {rankEditorialOriginals} from './editorial-ranking.js';
import {headlineSignalPriority} from './editorial-categories.js';
import {NEWS_CATEGORIES,newsCategory} from './news-taxonomy.js';
import {validNewsOrderEvidence,compareNewsOrderPriority,compareNewsOrderStable,type NewsOrderEvidence} from './news-order-evidence.js';
import {isWithdrawnNewsUrl,newsLanguageMatches,selectNewsLanguage} from './news-sources.js';
import {balanceNewsEdition,selectFiniteNewsEdition} from './news-edition-order.js';
import {planGeographicEdition,type GeographicEditionPlan} from './news-geographic-edition.js';
import type {NewsStreamFilter} from './news-stream.js';
import {NEWS_ORDER_VERSION,NEWS_CORPUS_MAX_AGE_MS,type NewsCorpusEpoch} from './news-corpus.js';
import {createNewsCorpusStore,NewsCorpusStoreError,type NewsCorpusStore,type NewsReadFailureReason} from './news-corpus-store.js';
import {NewsReadingPlanStoreError,planPutMetrics,type PlanPutMetrics} from './news-reading-plan-store.js';
import {NEWS_READING_PLAN_VERSION,NEWS_READING_PLAN_TTL_MS,validNewsReadingPlan,newsReadingPlanDigest,validNewsReadingPlanHandle,type NewsReadingPlan,type NewsReadingPlanGroup,type NewsReadingPlanSource,type NewsReadingPlanHandle} from './news-reading-plan.js';
import {validNewsNeighborhood} from '../local/edition-area.js';
import {resolveSourceGeography,type NewsCatalogCity} from './news-event-geography.js';
import {groupNewsStories,type NewsStoryGroup} from './news-story.js';
import {validNewsGlobalCard,validNewsLocalCard,NEWS_PAGE_VERSION,NEWS_STORY_SOURCES_VERSION,NEWS_RESOLUTION_VERSION,NEWS_PLAN_REFERENCES_VERSION,NEWS_SERVER_PAGE_SIZE,NEWS_SOURCE_PAGE_SIZE,NEWS_STORY_PREVIEW_SIZE,NEWS_MAX_RESPONSE_BYTES,validNewsCityId,validNewsCountryCode,validNewsEpochId,validNewsStreamFilter,validNewsPage,validNewsStorySourcesPage,validNewsPlanReferencesPage,validNewsSourceScope,validNewsSelection,newsSelectionIdentity,newsCitationKeys,newsReadingRevision,type NativeNewsReading,type NativeReadingField,NEWS_GEOGRAPHIC_SCOPES,type NewsGeographicPackages,geographicHomeAvailable,geographicReadingTiers,geographicPackageSlots,newsCoverageTier,
 type NewsSourceScope,type NewsPage,type NewsPageOriginal,type NewsPageItem,type NewsStorySource,type NewsStorySourcesPage,type NewsCountryCoverage,type NewsPageErrorCode,type NewsSourceIdentity,type NewsPlanSourceReference,type NewsResolutionEntry,type NewsResolutionCause,type NewsPlanReferencesPage} from './news-page-contracts.js';
import type {PersistenceFetch} from '../persistence/contracts.js';
import {newsDayWindow,newsPublishedInDay,validNewsDayWindow,validNewsPeriod,type NewsPeriod,type NewsDayWindow} from './news-day.js';

export interface NewsPageRequest {readonly language:Locale;readonly cityId:string|null;readonly cityConfirmed?:boolean;readonly neighborhood?:string;readonly geographicHome?:boolean|'legacy'|'single';readonly explore?:true;readonly countryCode?:string|null;readonly filter:NewsStreamFilter;readonly cursor:string|null;readonly period?:NewsPeriod;readonly sourceScope?:NewsSourceScope;readonly selection?:'nf'|'browse';readonly pageLease?:true;readonly positionLease?:true}
export interface NewsPageReader {read(query:NewsPageRequest,legacyFinite?:boolean):Promise<NewsPage>;readSources(cursor:string):Promise<NewsStorySourcesPage>;readReferences?(cursor:string):Promise<NewsPlanReferencesPage>}
export type NewsPageFailurePhase='configuration'|'reader'|'capability'|'corpus'|'plan-read'|'plan-put'|'resolve'|'validation'|'enrichment'|'unknown';
export class NewsPageError extends Error {constructor(readonly code:NewsPageErrorCode,readonly phase?:NewsPageFailurePhase,readonly reason?:NewsReadFailureReason){super(code);this.name='NewsPageError';}}
const pagePutFailures=new WeakMap<NewsPageError,PlanPutMetrics>();
export function pagePutMetrics(error:NewsPageError):PlanPutMetrics|undefined {return pagePutFailures.get(error);}
function unavailable(phase:NewsPageFailurePhase,error:unknown):NewsPageError {
 // Store failures may be shared by concurrent reads. Wrap instead of mutating them.
 const reason=error instanceof NewsCorpusStoreError||error instanceof NewsReadingPlanStoreError?error.reason:'unknown';
 const failure=new NewsPageError('NEWS_CORPUS_UNAVAILABLE',phase,reason);
 const metrics=phase==='plan-put'&&error instanceof NewsReadingPlanStoreError?planPutMetrics(error):undefined;
 if(metrics)pagePutFailures.set(failure,metrics);
 return failure;
}
// Subject classification participates in every selection and source-order receipt.
const NEWS_CURSOR_VERSION='news-cursor-12' as const;
// Source cursors include the order of same-story originals shown for the chosen language.
const NEWS_COUNTRY_ORDER_VERSION='dlkt-nf-v2-finite-selection-20261216-r30-geo13' as const;
const LEGACY_HOME_ORDER_VERSION='dlkt-geographic-home-legacy-20261216-r30-geo13' as const;
const SINGLE_HOME_ORDER_VERSION='dlkt-geographic-home-single-20261216-r30-geo13' as const;
// Geography rules participate in the immutable order receipt.
const NEWS_HOME_ORDER_VERSION='dlkt-home-diversity-20261216-r30-geo13' as const;
// Explore filters the same immutable corpus to one verified event scope. Its offsets must never replay against Home.
const NEWS_EXPLORE_ORDER_VERSION='dlkt-explore-20261216-r30-geo13' as const;
function pageOrderVersion(geographicHome:NewsPageRequest['geographicHome'],explore?:true) {
 if(explore===true)return NEWS_EXPLORE_ORDER_VERSION;
 if(geographicHome==='single')return SINGLE_HOME_ORDER_VERSION;
 if(geographicHome==='legacy')return LEGACY_HOME_ORDER_VERSION;
 return geographicHome===true?NEWS_HOME_ORDER_VERSION:NEWS_COUNTRY_ORDER_VERSION;
}
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value:Record<string,unknown>,keys:readonly string[]):boolean=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const TOKEN=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u;
const WRITER=/^[A-Za-z0-9_-]{43,128}$/u;
const HASH=/^[a-f0-9]{64}$/u;
const stamp=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
// Additive country-only context: existing city and unlocated cursors keep their exact order.
let countryCodes:ReadonlySet<string>|null=null;
function knownCountry(value:unknown):value is string {
 if(!validNewsCountryCode(value))return false;
 countryCodes??=new Set(listCountries().map(country=>country.code));
 return countryCodes.has(value);
}
function validRequest(value:unknown):value is NewsPageRequest {
 return object(value)&&['language','cityId','filter','cursor'].every(key=>Object.hasOwn(value,key))
  &&Object.keys(value).every(key=>['language','cityId','cityConfirmed','neighborhood','geographicHome','explore','countryCode','filter','cursor','period','sourceScope','selection','pageLease','positionLease'].includes(key))&&(value.period===undefined||validNewsPeriod(value.period))&&(value.sourceScope===undefined||validNewsSourceScope(value.sourceScope))&&localeFromPreference(value.language)!==null
  &&(value.cityId===null||validNewsCityId(value.cityId))&&(value.cityConfirmed===undefined||typeof value.cityConfirmed==='boolean')&&(value.cityConfirmed!==true||value.cityId!==null)&&(value.countryCode===undefined||value.countryCode===null||knownCountry(value.countryCode))&&validNewsStreamFilter(value.filter)
  &&(value.neighborhood===undefined||value.cityConfirmed===true&&value.geographicHome===true&&validNewsNeighborhood(value.neighborhood))
  &&(value.geographicHome===undefined||typeof value.geographicHome==='boolean'||value.geographicHome==='legacy'||value.geographicHome==='single')&&(!value.geographicHome||geographicHomeAvailable(value.filter,value.cityId,value.countryCode,value.geographicHome===true))
  &&(value.explore===undefined||value.explore===true&&value.geographicHome===undefined&&value.neighborhood===undefined&&value.sourceScope==='all'&&value.selection!=='nf'&&value.positionLease===undefined)
  &&(value.pageLease===undefined||value.pageLease===true&&value.selection!=='nf'&&value.geographicHome!=='legacy'&&value.geographicHome!=='single')
  &&(value.positionLease===undefined||value.positionLease===true&&value.pageLease===true)
  &&(value.selection===undefined||validNewsSelection(value.selection))&&(value.selection!=='nf'||value.filter==='all')
  &&(value.cursor===null||typeof value.cursor==='string'&&value.cursor.length<=2048&&TOKEN.test(value.cursor));
}
export function parseNewsPageRequest(input:string|URL):NewsPageRequest {
 let url:URL;try{url=new URL(input instanceof URL?input.href:input,'https://www.dlkt.info');}catch{throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');}
 const keys=['lang','category','city','cityConfirmed','neighborhood','geographicHome','explore','country','cursor','period','sourceScope','selection','readingFields','lease','renew'],entries=[...url.searchParams];
 if(url.href.length>4096||url.hash||entries.some(([key])=>!keys.includes(key))||keys.some(key=>url.searchParams.getAll(key).length>1)
  ||url.searchParams.has('lease')&&!['page','page2'].includes(url.searchParams.get('lease')??'')
  ||url.searchParams.has('renew')&&(url.searchParams.get('renew')!=='1'||!url.searchParams.has('lease')||url.searchParams.has('cursor')||url.searchParams.get('selection')==='nf')
  ||url.searchParams.has('readingFields')&&!['1','2','3'].includes(url.searchParams.get('readingFields')??'')
  ||url.searchParams.getAll('lang').length!==1||url.searchParams.has('cityConfirmed')&&url.searchParams.get('cityConfirmed')!=='1'
   ||url.searchParams.has('explore')&&url.searchParams.get('explore')!=='1'
   ||url.searchParams.has('geographicHome')&&!['1','2','3'].includes(url.searchParams.get('geographicHome')??''))throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
 const value={language:url.searchParams.get('lang'),cityId:url.searchParams.get('city'),filter:url.searchParams.get('category')??'all',cursor:url.searchParams.get('cursor'),
  ...(url.searchParams.has('lease')?{pageLease:true}:{}),...(url.searchParams.get('lease')==='page2'?{positionLease:true}:{}),...(url.searchParams.has('neighborhood')?{neighborhood:url.searchParams.get('neighborhood')}:{}),
  ...(url.searchParams.has('cityConfirmed')?{cityConfirmed:true}: {}),...(url.searchParams.has('explore')?{explore:true}:{}),...(url.searchParams.has('geographicHome')?{geographicHome:url.searchParams.get('geographicHome')==='1'?'legacy':url.searchParams.get('geographicHome')==='2'?'single':true}: {}),...(url.searchParams.has('country')?{countryCode:url.searchParams.get('country')}: {}),...(url.searchParams.has('period')?{period:url.searchParams.get('period')}: {}),...(url.searchParams.has('sourceScope')?{sourceScope:url.searchParams.get('sourceScope')}: {}),...(url.searchParams.has('selection')?{selection:url.searchParams.get('selection')}: {})};
 if(!validRequest(value))throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
 return value;
}
/** Source continuation carries context only in the signed cursor, never a caller-supplied URL. */
export function parseNewsSourcesRequest(input:string|URL):string|null {
 let url:URL;try{url=new URL(input instanceof URL?input.href:input,'https://www.dlkt.info');}catch{throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');}
 if(!url.searchParams.has('sources'))return null;
 const entries=[...url.searchParams],token=url.searchParams.get('sources');
 if(url.href.length>4096||url.hash||entries.length!==1||entries[0]?.[0]!=='sources'||token===null||token.length>2048||!TOKEN.test(token))throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
 return token;
}
/** References contain only a signed plan handle; no caller-provided original URL is fetched. */
export function parseNewsReferencesRequest(input:string|URL):string|null {
 let url:URL;try{url=new URL(input instanceof URL?input.href:input,'https://www.dlkt.info');}catch{throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');}
 if(!url.searchParams.has('references'))return null;
 const entries=[...url.searchParams],token=url.searchParams.get('references');
 if(url.href.length>4096||url.hash||entries.length!==1||entries[0]?.[0]!=='references'||token===null||token.length>2048||!TOKEN.test(token))throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
 return token;
}
interface Cursor {
 readonly byteLimitedPage?:true;readonly legacyFinite?:true;readonly pageLease?:true;readonly positionLease?:true;readonly planId?:string;
 readonly version:typeof NEWS_CURSOR_VERSION;readonly orderVersion:ReturnType<typeof pageOrderVersion>;readonly epoch:string;readonly revision:number;readonly digest:string;
 readonly language:Locale;readonly cityId:string|null;readonly cityConfirmed:boolean;readonly neighborhood?:string;readonly countryCode:string|null;readonly filter:NewsStreamFilter;readonly after:number;readonly startedAt:string;readonly expiresAt:string;
 readonly period:NewsPeriod;readonly sourceScope:NewsSourceScope;readonly selection:'nf'|'browse';readonly day:NewsDayWindow|null;readonly kind:'page'|'sources'|'references';readonly storyKey:string|null;
}
function validCursor(value:unknown):value is Cursor {
 return object(value)&&exact(value,['version','orderVersion','epoch','revision','digest','language','cityId','cityConfirmed','countryCode','filter','after','startedAt','expiresAt','period','sourceScope','selection','day','kind','storyKey',...(value.byteLimitedPage===true?['byteLimitedPage']:[]),...(value.legacyFinite===true?['legacyFinite']:[]),...(value.pageLease===true?['pageLease']:[]),...(value.positionLease===true?['positionLease','planId']:[]),...(value.neighborhood===undefined?[]:['neighborhood'])])
  &&value.version===NEWS_CURSOR_VERSION&&(value.orderVersion===NEWS_COUNTRY_ORDER_VERSION||value.orderVersion===NEWS_EXPLORE_ORDER_VERSION&&value.selection==='browse'&&value.sourceScope==='all'&&value.neighborhood===undefined&&value.positionLease===undefined&&value.kind!=='references'||value.orderVersion===NEWS_HOME_ORDER_VERSION&&geographicHomeAvailable(value.filter,value.cityId,value.countryCode,true)||(value.orderVersion===SINGLE_HOME_ORDER_VERSION||value.orderVersion===LEGACY_HOME_ORDER_VERSION)&&value.kind==='page'&&geographicHomeAvailable(value.filter,value.cityId,value.countryCode))&&validNewsEpochId(value.epoch)
  &&typeof value.revision==='number'&&Number.isSafeInteger(value.revision)&&value.revision>0&&typeof value.digest==='string'&&HASH.test(value.digest)
  &&localeFromPreference(value.language)!==null&&(value.cityId===null||validNewsCityId(value.cityId))&&validNewsStreamFilter(value.filter)
  &&(value.neighborhood===undefined||value.cityConfirmed===true&&value.orderVersion===NEWS_HOME_ORDER_VERSION&&validNewsNeighborhood(value.neighborhood))
  &&typeof value.cityConfirmed==='boolean'&&(value.cityConfirmed!==true||value.cityId!==null)
  &&(value.countryCode===null||knownCountry(value.countryCode))&&(value.cityId===null||value.countryCode!==null)
  &&typeof value.after==='number'&&Number.isSafeInteger(value.after)&&value.after>=(value.kind==='references'?0:1)&&value.after<5000
  &&(value.kind==='page'?value.storyKey===null&&(value.after%NEWS_SERVER_PAGE_SIZE===0?value.byteLimitedPage===undefined:value.byteLimitedPage===true)
   :(value.kind==='sources'||value.kind==='references'&&value.positionLease===true)&&value.byteLimitedPage===undefined&&typeof value.storyKey==='string'&&/^story:[a-f0-9]{64}$/u.test(value.storyKey))
  &&stamp(value.startedAt)&&stamp(value.expiresAt)&&Date.parse(value.startedAt)<Date.parse(value.expiresAt)&&validNewsPeriod(value.period)&&validNewsSourceScope(value.sourceScope)
  &&validNewsSelection(value.selection)&&(value.pageLease===undefined||value.pageLease===true&&value.selection==='browse'&&value.orderVersion!==SINGLE_HOME_ORDER_VERSION&&value.orderVersion!==LEGACY_HOME_ORDER_VERSION)&&(value.legacyFinite===undefined||value.selection==='nf')&&(value.selection!=='nf'||value.filter==='all'&&value.kind==='sources')
  &&(value.positionLease===undefined||value.positionLease===true&&value.pageLease===true&&typeof value.planId==='string'&&HASH.test(value.planId))
  &&(value.period==='recent'?value.day===null:object(value.day)&&typeof value.day.timeZone==='string'
   &&validNewsDayWindow(value.day,Date.parse(value.startedAt),value.day.timeZone)&&Date.parse(value.expiresAt)<=Date.parse(value.day.end));
}
interface OrderedEdition {readonly legacyFinite:boolean;readonly epoch:Pick<NewsCorpusEpoch,'epoch'|'revision'|'digest'|'generatedAt'|'expiresAt'>;readonly planHandle?:NewsReadingPlanHandle;readonly items:readonly NewsStoryGroup[];readonly orderEvidence:ReadonlyMap<string,NewsOrderEvidence>;readonly articleTotal:number;readonly counts:Readonly<Record<string,number>>;readonly primaryCounts?:Readonly<Record<string,number>>;readonly coverage:NewsCountryCoverage;readonly geographicPackages?:NewsGeographicPackages;readonly eventWitnesses?:ReadonlyMap<string,NewsStorySource>;readonly catalogCities?:ReadonlyMap<string,NewsCatalogCity>;readonly expiresAt:string;readonly period:NewsPeriod;readonly day:NewsDayWindow|null}
type ResolvedPlanGroup={readonly planned:NewsReadingPlanGroup;readonly group:NewsStoryGroup;readonly cause:null}
 |{readonly planned:NewsReadingPlanGroup;readonly group:null;readonly cause:NewsResolutionCause};
const lexical=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const primaryCategory=(group:NewsStoryGroup)=>group.primary.category??group.categories[0]??'other';
/** Resolve each admitted original against the same global identity catalog.
 * Ties retain the stable original order; the witness belongs to the exact
 * source attaining the nearest tier and is never borrowed from another card. */
function groupEventGeography(sources:readonly NewsStorySource[],city:City|null,country:string|null,neighborhood?:string):
 Readonly<ReturnType<typeof resolveSourceGeography>&{source:NewsStorySource}> {
 let nearest:Readonly<ReturnType<typeof resolveSourceGeography>&{source:NewsStorySource}>|undefined;
 for(const source of sources){
  const resolved=resolveSourceGeography(source,city,country,neighborhood,eventCityProof);
  if(!nearest||NEWS_GEOGRAPHIC_SCOPES.indexOf(resolved.tier)<NEWS_GEOGRAPHIC_SCOPES.indexOf(nearest.tier))nearest={...resolved,source};
 }
 if(!nearest)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
 return nearest;
}
const matchesFilter=(group:Pick<NewsStoryGroup,'categories'>,filter:NewsStreamFilter):boolean=>
 filter==='all'||(filter==='other'?group.categories.length===0:group.categories.includes(filter));
/** Keep each tier's ranked heads available by category. Prefer a different category
 * from the last emitted story when the current geographic slot contains one. */
function geographicHomeOrder(tiers:Record<keyof NewsCountryCoverage,NewsStoryGroup[]>,coverage:NewsCountryCoverage):readonly NewsStoryGroup[] {
 const categoryQueues=(items:readonly NewsStoryGroup[])=>{
  const queues=new Map<ReturnType<typeof primaryCategory>,{positions:number[];next:number}>();
  for(const [position,item] of items.entries()){
   const category=primaryCategory(item),queue=queues.get(category);
   if(queue)queue.positions.push(position);
   else queues.set(category,{positions:[position],next:0});
  }
  return queues;
 };
 const queues={local:categoryQueues(tiers.local),national:categoryQueues(tiers.national),international:categoryQueues(tiers.international)};
 const result:NewsStoryGroup[]=[];
 let previous:ReturnType<typeof primaryCategory>|null=null;
 for(const scope of geographicReadingTiers(coverage)){
  const available=queues[scope];
  let first=Infinity,chosen:ReturnType<typeof primaryCategory>|null=null;
  for(const [category,queue] of available){
   if(category===previous&&available.size>1)continue;
   const position=queue.positions[queue.next]!;
   if(position<first){first=position;chosen=category;}
  }
  if(chosen===null)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  result.push(tiers[scope][first]!);
  const queue=available.get(chosen)!;
  if(++queue.next===queue.positions.length)available.delete(chosen);
  previous=chosen;
 }
 return Object.freeze(result);
}
/** Adapt existing verified story and geographic evidence to the ICEO 2 planner.
 * Do not infer location, language or citations in the scheduling boundary. */
function geographicEdition(groups:readonly NewsStoryGroup[],scopes:ReadonlyMap<string,keyof NewsCountryCoverage>,includeNeighborhood:boolean):GeographicEditionPlan<NewsStoryGroup> {
 try{
  return planGeographicEdition(groups.map(group=>{
   const scope=scopes.get(group.storyKey),citationKeys=newsCitationKeys(group.sources);
   if(!scope||!citationKeys)throw Error('ICEO2_EDITION_EVIDENCE');
   return {key:group.storyKey,scope,category:primaryCategory(group),citationKeys,item:group};
  }),includeNeighborhood);
 }catch{throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');}
}
/**
 * The initial preview must contain the originals used to rank, filter and render this story.
 * Source pagination uses the same order even if the transport limit shortens the preview.
 */
function sourceProjection(group:NewsStoryGroup,filter:NewsStreamFilter,nf:NewsOrderEvidence,language:Locale,countryCode:string|null,eventWitness?:NewsStorySource):{sources:readonly NewsStorySource[];minimum:number;nativeReading?:NativeNewsReading|null} {
 const [primary,...related]=group.sources;
 if(!primary)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
 const required=new Set<NewsStorySource>();
 if(eventWitness&&eventWitness!==primary)required.add(eventWitness);
 if(nf.sourceId!==primary.card.id){
  const rank=related.find(source=>source.card.id===nf.sourceId);
  if(!rank)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  required.add(rank);
 }
 if(filter!=='all'&&filter!=='other'&&filter!==group.primary.category){
  const matching=related.find(source=>newsCategory(source.card)===filter);
  if(!matching)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  required.add(matching);
 }
 let native:NewsStorySource|undefined,fields:readonly NativeReadingField[]=[];
 for(const source of group.sources){
  const proof=nativeOriginalFields(source,language);
  if(proof.length>fields.length||proof.length===1&&fields[0]==='summary'&&proof[0]==='title'){native=source;fields=proof;}
  if(fields.length===2)break;
 }
 if(native&&native!==primary)required.add(native);
 const revision=native&&newsReadingRevision(native);
 return {sources:required.size?[primary,...required,...related.filter(source=>!required.has(source))]:group.sources,minimum:required.size,
  nativeReading:native&&revision?{locale:language,sourceId:native.card.id,revision,...(fields.length===1?{field:fields[0]!}:{})}:null};
}
const published=(item:NewsStorySource):string=>item.kind==='global'?item.card.date:item.card.news!.publishedAt;
function itemExpires(item:NewsStorySource):number {
 if(item.kind==='local'){
  const article=item.card.news!,source=newsFeed(article.sourceId);
  return Math.min(Date.parse(article.validUntil),Date.parse(article.publishedAt)+NEWS_WINDOW_MS+1,source?Date.parse(source.rightsReviewBy+'T00:00:00.000Z')+86400000:0);
 }
 const rights=item.card.sourceIds.map(id=>ICEO_SOURCES.find(source=>source.id===id)?.rightsReviewBy).map(day=>day?Date.parse(day+'T00:00:00.000Z')+86400000:0);
 return Math.min(Date.parse(item.card.observedAt)+3600000,Date.parse(item.card.date)+86400000,...rights);
}
type RenewedEvidence=ReadonlyMap<string,NewsStorySource>;
const sourceEvidenceKey=(source:NewsStorySource):string=>source.kind+':'+source.card.id;
const sourceObserved=(source:NewsStorySource):number=>Date.parse(source.kind==='global'?source.card.observedAt:source.card.checkedAt);
/** Only source-check timestamps may differ. The exact immutable content,
 * publisher, attribution, rights, geography and grouping inputs remain bound. */
function immutableOriginalDigest(source:NewsStorySource):string|null {
 if(source.kind==='global'){
  const {observedAt:_observed,...card}=source.card;return publicSnapshotDigest(card);
 }
 const {checkedAt:_checked,validFrom:_from,validTo:_to,news,...card}=source.card;
 if(!news)return null;
 const {checkedAt:_articleChecked,validUntil:_until,...article}=news;
 return publicSnapshotDigest({...card,news:article});
}
/** Durable plans bind the committed local article itself; its derived wrapper is checked separately. */
function immutablePlanOriginalDigest(source:NewsStorySource):string|null {
 if(source.kind==='global')return immutableOriginalDigest(source);
 const article=source.card.news;if(!article)return null;
 const {checkedAt:_checked,validUntil:_until,...immutable}=article;return publicSnapshotDigest(immutable);
}
function sourceIdentity(source:NewsStorySource):NewsSourceIdentity {
 const revision=newsReadingRevision(source);if(!revision)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
 return {kind:source.kind,id:source.card.id,revision};
}
function planReference(source:NewsStorySource):NewsPlanSourceReference {
 return {...sourceIdentity(source),url:source.card.sourceUrl,publisher:source.card.publisher,
  publishedAt:new Date(published(source)).toISOString(),observedAt:new Date(sourceObserved(source)).toISOString(),expiresAt:new Date(itemExpires(source)).toISOString()};
}
function retainedReference(source:NewsReadingPlanSource):NewsPlanSourceReference {
 const {immutableDigest:_digest,...reference}=source;return reference;
}
function planContextKey(query:NewsPageRequest):string {
 const city=query.cityId===null?undefined:findCity(query.cityId);
 return JSON.stringify([query.language,query.cityId,query.cityConfirmed===true,query.neighborhood??null,city?.countryCode??query.countryCode??null,
  query.geographicHome??false,query.filter,query.period??'recent',query.sourceScope??'edition',query.selection??'browse',query.pageLease===true,query.positionLease===true]);
}
function renewedSource(source:NewsStorySource,evidence:RenewedEvidence):NewsStorySource {
 return evidence.get(sourceEvidenceKey(source))??source;
}
function renewedPrimary(original:NewsPageOriginal,evidence:RenewedEvidence):NewsPageOriginal {
 const source=evidence.get(sourceEvidenceKey(original));
 if(original.kind==='global'&&source?.kind==='global')return {...original,card:source.card};
 if(original.kind==='local'&&source?.kind==='local')return {...original,card:source.card};
 return original;
}
/** One immutable full-context order is projected into category pages. Expired
 * originals can only be replaced by exact, independently reobserved originals
 * from a newer committed corpus; there is no expiry extension or skipping. */
export class NewsPageService implements NewsPageReader {
 private readonly key:Buffer;
 private readonly orders=new Map<string,OrderedEdition>();
 constructor(private readonly store:NewsCorpusStore,writerKey:string,private readonly clock:()=>number=Date.now){
  if(!WRITER.test(writerKey))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  this.key=createHmac('sha256',writerKey).update('dlkt-info/news-page/cursor-key/v1').digest();
 }
 private sign(value:Cursor):string {
  const encoded=Buffer.from(JSON.stringify(value),'utf8').toString('base64url');
  return encoded+'.'+createHmac('sha256',this.key).update('dlkt-info/news-page/cursor/v1:'+encoded).digest('base64url');
 }
 private decode(token:string,kind:Cursor['kind']):Cursor {
  if(token.length>2048||!TOKEN.test(token))throw new NewsPageError('NEWS_CURSOR_INVALID');
  const [encoded,signature]=token.split('.');if(!encoded||!signature)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const actual=Buffer.from(signature,'base64url'),expected=createHmac('sha256',this.key).update('dlkt-info/news-page/cursor/v1:'+encoded).digest();
  if(actual.length!==expected.length||actual.toString('base64url')!==signature||!timingSafeEqual(actual,expected))throw new NewsPageError('NEWS_CURSOR_INVALID');
  let value:unknown;
  try{const bytes=Buffer.from(encoded,'base64url');if(bytes.toString('base64url')!==encoded)throw Error('base64');value=JSON.parse(bytes.toString('utf8')) as unknown;}catch{throw new NewsPageError('NEWS_CURSOR_INVALID');}
  if(object(value)&&(typeof value.version==='string'&&/^news-cursor-(?:[1-9]|10|11)$/u.test(value.version)||value.version===NEWS_CURSOR_VERSION&&value.orderVersion!==NEWS_COUNTRY_ORDER_VERSION&&value.orderVersion!==NEWS_EXPLORE_ORDER_VERSION&&value.orderVersion!==NEWS_HOME_ORDER_VERSION&&value.orderVersion!==SINGLE_HOME_ORDER_VERSION&&value.orderVersion!==LEGACY_HOME_ORDER_VERSION))throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!validCursor(value)||value.kind!==kind)throw new NewsPageError('NEWS_CURSOR_INVALID');
  return value;
 }
 private ordered(epoch:NewsCorpusEpoch,query:NewsPageRequest,startedAt:string,countryCode:string|null,timeZone:string,legacyFinite:boolean):OrderedEdition {
  const period=query.period??'recent',sourceScope=query.sourceScope??'edition',selection=query.selection??'browse';
  const key=JSON.stringify([epoch.epoch,epoch.digest,pageOrderVersion(query.geographicHome,query.explore),query.language,query.cityId,query.cityConfirmed===true,query.neighborhood??null,countryCode,startedAt,period,timeZone,sourceScope,selection,legacyFinite,query.pageLease===true]),cached=this.orders.get(key);
  if(cached)return cached;
  if(epoch.corpus.orderVersion!==NEWS_ORDER_VERSION)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  const at=Date.parse(startedAt),day=period==='today'?newsDayWindow(at,timeZone):null;
  const current=epoch.corpus.cards.filter(card=>(day===null||newsPublishedInDay(card.date,day))&&itemExpires({kind:'global',card})>at);
  const eligible=sourceScope==='all'?current:selectNewsLanguage(current,query.language);
  // An explicitly selected/saved city is a reading preference, never GPS or event-location proof.
  const city=query.cityConfirmed===true&&query.cityId!==null?findCity(query.cityId):undefined;
  if(query.cityConfirmed===true&&!city)throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
  // Retain every original's ranking before whole-edition presentation grouping.
  const ranked=rankEditorialOriginals(eligible,at,{countryCode,preferredTopics:[],...(city?{city:{id:city.id,name:city.name,countryCode:city.countryCode,confirmed:true as const}}:{})},{classifyUnclassifiedHeadlines:true});
  const byId=new Map(ranked.map(view=>[view.card.id,view]));
  const broadExplore=query.explore===true&&query.cityId===null;
  const local=epoch.corpus.local.filter(entry=>entry.city.id===query.cityId||broadExplore&&(countryCode===null||entry.city.countryCode===countryCode)).flatMap(entry=>entry.snapshot.articles
   .filter(article=>(day===null||newsPublishedInDay(article.publishedAt,day))&&validLocalNewsArticle(article,entry.city,at)&&(sourceScope==='all'||newsLanguageMatches(newsFeed(article.sourceId)?.language??null,query.language))).map(article=>{const card=newsCard(article,entry.city);return broadExplore?{...card,originCity:entry.city}:card;}));
  const originals:NewsPageOriginal[]=[
   ...ranked.map(view=>({kind:'global' as const,key:'article:'+view.card.id,category:newsCategory(view.card),card:view.card})),
   ...local.map(card=>({kind:'local' as const,key:'local:'+card.id,category:newsCategory(card),card})),
  ];
  const bySource=new Map<string,NewsOrderEvidence>(),sourceKey=(source:NewsStorySource):string=>source.kind+':'+source.card.id;
  for(const item of originals){
   const view=item.kind==='global'?byId.get(item.card.id):undefined;
   if(item.kind==='global'&&view===undefined)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
   // Admitted local article-place references have no global headline ranking.
   // Their unknown urgency stays neutral; topic/publisher country is not impact.
   const evidence={version:'dlkt-nf-1',development:view?.editorial.developmentPriority??1,
    essential:view?.editorial.globalEssential??false,localReference:item.kind==='local',relevance:view?.editorial.relevance.priority??0,
    discovered:view!==undefined&&(view.editorial.classification==='category-discovery'||view.card.sourceIds.includes('news-unclassified')),
    headline:headlineSignalPriority(view?.editorial.headlineSignals??[]),frontpage:view?.editorial.signals.includes('publisher-frontpage')??false,
    publishedAt:new Date(published(item)).toISOString(),sourceId:item.card.id};
   if(!validNewsOrderEvidence(evidence))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
   bySource.set(sourceKey(item),Object.freeze(evidence));
  }
  const evidenceFor=(source:NewsStorySource):NewsOrderEvidence=>{
   const evidence=bySource.get(sourceKey(source));if(evidence===undefined)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');return evidence;
  };
  const comparePriority=(a:NewsStorySource,b:NewsStorySource):number=>compareNewsOrderPriority(evidenceFor(a),evidenceFor(b));
  const compareStable=(a:NewsStorySource,b:NewsStorySource):number=>compareNewsOrderStable(evidenceFor(a),evidenceFor(b));
  originals.sort((a,b)=>comparePriority(a,b)||compareStable(a,b)||lexical(a.key,b.key));
  const orderEvidence=new Map<string,NewsOrderEvidence>();
  const eventGeography=query.geographicHome===true||query.explore===true;
  const groups=groupNewsStories(originals,eventGeography);
  for(const group of groups){
   let best=group.sources[0];if(best===undefined)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
   for(const source of group.sources.slice(1))if((comparePriority(source,best)||compareStable(source,best))<0)best=source;
   orderEvidence.set(group.storyKey,evidenceFor(best));
  }
  const priority=(a:NewsStoryGroup,b:NewsStoryGroup):number=>compareNewsOrderPriority(orderEvidence.get(a.storyKey)!,orderEvidence.get(b.storyKey)!);
  const stable=(a:NewsStoryGroup,b:NewsStoryGroup):number=>compareNewsOrderStable(orderEvidence.get(a.storyKey)!,orderEvidence.get(b.storyKey)!)||lexical(a.storyKey,b.storyKey);
  const eventCity=eventGeography&&query.cityId!==null?findCity(query.cityId):null;
  const eventWitnesses=new Map<string,NewsStorySource>(),catalogCities=new Map<string,NewsCatalogCity>();
  const groupTiers=new Map<string,keyof NewsCountryCoverage>();
  for(const group of groups){
   let tier:keyof NewsCountryCoverage;
   if(eventGeography){
    const resolved=groupEventGeography(group.sources,eventCity,countryCode,query.neighborhood);
    tier=resolved.tier;
    if(resolved.witness)catalogCities.set(group.storyKey,resolved.witness);
    if(group.sources.length>1||resolved.witness)eventWitnesses.set(group.storyKey,resolved.source);
   }else tier=newsCoverageTier(group.primary,countryCode);
   groupTiers.set(group.storyKey,tier);
  }
  const geographicPriority=(a:NewsStoryGroup,b:NewsStoryGroup):number=>
   NEWS_GEOGRAPHIC_SCOPES.indexOf(groupTiers.get(a.storyKey)!)-NEWS_GEOGRAPHIC_SCOPES.indexOf(groupTiers.get(b.storyKey)!)||priority(a,b);
  // World has no geography restriction; a country or city selection cannot borrow
  // a broader/foreign story to fill an empty edition. Filter full story groups,
  // retaining all their admitted originals and category facets.
  const exploreScope=query.cityId!==null?'local':countryCode!==null?'national':'international';
  const scopedGroups=query.explore===true?groups.filter(group=>groupTiers.get(group.storyKey)===exploreScope):groups;
  const rankedGroups=selection==='nf'?selectFiniteNewsEdition(scopedGroups,{
   identity:group=>{
    const cited=newsCitationKeys(group.sources);
    // Older finite readers also reject two unclassified primaries, even when their displayed categories differ.
    const keys=legacyFinite&&cited?[...cited,'legacy-category:'+(group.primary.category??'other')]:cited;
    return newsSelectionIdentity(group.primary,group.storyKey,keys,group.primary.category??group.categories[0]??null);
   },
   comparePriority:query.geographicHome===true?geographicPriority:priority,compareStable:stable,
  }):balanceNewsEdition(scopedGroups,{
   category:primaryCategory,publisher:group=>group.primary.card.publisher,
   comparePriority:priority,compareStable:stable,
  });
  const packageOrder=eventGeography?geographicEdition(rankedGroups,groupTiers,query.neighborhood!==undefined):null;
  // Compatibility selections remain separate; the current homepage uses only the new plan.
  const tiers={local:[] as NewsStoryGroup[],national:[] as NewsStoryGroup[],international:[] as NewsStoryGroup[],neighborhood:[] as NewsStoryGroup[]};
  const counts:Record<string,number>={other:0};
  for(const category of NEWS_CATEGORIES)counts[category.id]=0;
  const primaryCounts={...counts};
  for(const group of rankedGroups){
   const primary=primaryCategory(group);
   primaryCounts[primary]=(primaryCounts[primary]??0)+1;
   for(const category of group.categories.length?group.categories:['other'])counts[category]=(counts[category]??0)+1;
   if(!packageOrder)tiers[groupTiers.get(group.storyKey)!].push(group);
  }
  const coverage=packageOrder?.coverage??{local:tiers.local.length,national:tiers.national.length,international:tiers.international.length};
  let items=rankedGroups;
  if(packageOrder)items=packageOrder.items;
  if(query.geographicHome==='single')items=geographicHomeOrder(tiers,coverage);
  if(query.geographicHome==='legacy')items=Object.freeze([...tiers.local,...tiers.national,...tiers.international]);
  const sources=items.flatMap(group=>group.sources),articleTotal=sources.length;
  const expires=Math.min(Date.parse(epoch.expiresAt),Date.parse(epoch.generatedAt)+NEWS_CORPUS_MAX_AGE_MS,day===null?Infinity:Date.parse(day.end),...(query.pageLease===true?[]:sources.map(itemExpires)));
  const result={legacyFinite,epoch,items,orderEvidence,articleTotal,counts:Object.freeze(counts),...(Object.keys(counts).some(category=>counts[category]!==primaryCounts[category])?{primaryCounts:Object.freeze(primaryCounts)}:{}),coverage:Object.freeze(coverage),...(packageOrder?{geographicPackages:packageOrder.geographicPackages,eventWitnesses,catalogCities}:{}),expiresAt:new Date(expires).toISOString(),period,day};
  if(this.orders.size>=16)this.orders.delete(this.orders.keys().next().value??'');
  this.orders.set(key,result);return result;
 }
 private readingPlan(edition:OrderedEdition,query:NewsPageRequest,startedAt:string,countryCode:string|null):NewsReadingPlan {
  const slots=edition.geographicPackages?Array.from(geographicPackageSlots(edition.geographicPackages)):null;
  const groups:NewsReadingPlanGroup[]=edition.items.map((group,index)=>{
   const nf=edition.orderEvidence.get(group.storyKey),citationKeys=newsCitationKeys(group.sources),scope=slots?.[index]?.scope??newsCoverageTier(group.primary,countryCode);
   if(!nf||!citationKeys)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
   // The existing plan store binds only the selected source and its immutable revision.
   // Reconstruct identity evidence from the exact original on each replay.
   const eventWitness=edition.eventWitnesses?.get(group.storyKey);
   return {key:group.primary.key,storyKey:group.storyKey,basis:group.sources.length===1?'single':group.basis==='single'?'matching-headlines':group.basis,
    primaryCategory:group.primary.category,categories:group.categories,citationKeys,nf,scope,
    ...(eventWitness?{eventWitness:sourceIdentity(eventWitness)}:{}),
    sources:group.sources.map(source=>{const digest=immutablePlanOriginalDigest(source);if(!digest)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');return {...planReference(source),immutableDigest:digest};})};
  });
  const {cursor:_cursor,...context}=query;
  return {version:NEWS_READING_PLAN_VERSION,orderVersion:pageOrderVersion(query.geographicHome),epoch:edition.epoch.epoch,revision:edition.epoch.revision,
   corpusDigest:edition.epoch.digest,generatedAt:edition.epoch.generatedAt,startedAt,
   expiresAt:new Date(Math.min(Date.parse(startedAt)+NEWS_READING_PLAN_TTL_MS,edition.day===null?Infinity:Date.parse(edition.day.end))).toISOString(),
   context:{...context,pageLease:true,positionLease:true},groups,counts:edition.counts,...(edition.primaryCounts?{primaryCounts:edition.primaryCounts}:{}),
   coverage:edition.coverage,...(edition.geographicPackages?{geographicPackages:edition.geographicPackages}:{}),articleTotal:edition.articleTotal,day:edition.day};
 }
 private planCursor(plan:NewsReadingPlan,handle:NewsReadingPlanHandle,kind:Cursor['kind'],after:number,storyKey:string|null):string {
  const query=plan.context,city=query.cityId===null?undefined:findCity(query.cityId);
  return this.sign({version:NEWS_CURSOR_VERSION,orderVersion:pageOrderVersion(query.geographicHome),kind,storyKey,pageLease:true,positionLease:true,planId:handle.id,
   ...(kind==='page'&&after%NEWS_SERVER_PAGE_SIZE?{byteLimitedPage:true as const}:{}),epoch:plan.epoch,revision:plan.revision,digest:plan.corpusDigest,
   language:query.language,cityId:query.cityId,cityConfirmed:query.cityConfirmed===true,...(query.neighborhood?{neighborhood:query.neighborhood}:{}),
   countryCode:city?.countryCode??query.countryCode??null,filter:query.filter,after,startedAt:plan.startedAt,expiresAt:plan.expiresAt,
   period:query.period??'recent',sourceScope:query.sourceScope??'edition',selection:'browse',day:plan.day});
 }
 private queryFromCursor(cursor:Cursor):NewsPageRequest {
  return {language:cursor.language,cityId:cursor.cityId,cityConfirmed:cursor.cityConfirmed,...(cursor.neighborhood?{neighborhood:cursor.neighborhood}:{}),
   ...(cursor.orderVersion===NEWS_HOME_ORDER_VERSION?{geographicHome:true}:{}),countryCode:cursor.countryCode,filter:cursor.filter,
   period:cursor.period,sourceScope:cursor.sourceScope,selection:cursor.selection,pageLease:true,positionLease:true,cursor:null};
 }
 private async loadPlan(cursor:Cursor):Promise<{plan:NewsReadingPlan;handle:NewsReadingPlanHandle}> {
  if(cursor.positionLease!==true||!cursor.planId)throw new NewsPageError('NEWS_CURSOR_INVALID');
  if(Date.parse(cursor.expiresAt)<=this.clock())throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!this.store.plans)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','plan-read');
  let plan:NewsReadingPlan|null;
  try{plan=await this.store.plans.read({id:cursor.planId,digest:cursor.planId});}catch(error){throw unavailable('plan-read',error);}
  if(!plan)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!validNewsReadingPlan(plan,this.clock())||newsReadingPlanDigest(plan)!==cursor.planId)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','plan-read','response-validation');
  if(plan.epoch!==cursor.epoch||plan.revision!==cursor.revision||plan.corpusDigest!==cursor.digest||plan.startedAt!==cursor.startedAt
   ||plan.expiresAt!==cursor.expiresAt||plan.orderVersion!==cursor.orderVersion||JSON.stringify(plan.day)!==JSON.stringify(cursor.day)
   ||planContextKey({...plan.context,cursor:null})!==planContextKey(this.queryFromCursor(cursor)))throw new NewsPageError('NEWS_CONTEXT_MISMATCH');
  return {plan,handle:{id:cursor.planId,digest:cursor.planId,expiresAt:plan.expiresAt}};
 }
 private async currentCorpus():Promise<NewsCorpusEpoch> {
  let current:NewsCorpusEpoch|null;
  try{current=await this.store.read();}catch(error){throw unavailable('corpus',error);}
  if(!current||Date.parse(current.expiresAt)<=this.clock()||Date.parse(current.generatedAt)>this.clock()+5000)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','corpus','response-validation');
  return current;
 }
 private currentSources(plan:NewsReadingPlan,current:NewsCorpusEpoch):ReadonlyMap<string,NewsStorySource> {
  if(current.revision<plan.revision||Date.parse(current.generatedAt)<Date.parse(plan.generatedAt)
   ||current.revision===plan.revision&&(current.epoch!==plan.epoch||current.digest!==plan.corpusDigest||current.generatedAt!==plan.generatedAt))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','resolve','response-validation');
  const sources=new Map<string,NewsStorySource>();
  for(const card of current.corpus.cards)sources.set('global:'+card.id,{kind:'global',card});
  const local=current.corpus.local.find(entry=>entry.city.id===plan.context.cityId);
  if(local)for(const article of local.snapshot.articles){const card=newsCard(article,local.city);sources.set('local:'+card.id,{kind:'local',card});}
  return sources;
 }
 private resolvePlanGroup(plan:NewsReadingPlan,planned:NewsReadingPlanGroup,current:NewsCorpusEpoch,sources:ReadonlyMap<string,NewsStorySource>,now:number):ResolvedPlanGroup {
  const accepted:NewsStorySource[]=[],city=plan.context.cityId===null?undefined:findCity(plan.context.cityId)??undefined;
  for(const reference of planned.sources){
   const source=sources.get(reference.kind+':'+reference.id),digest=source&&immutablePlanOriginalDigest(source);
   const independentlyRenewed=Date.parse(reference.expiresAt)>now||source!==undefined&&sourceObserved(source)>Math.max(Date.parse(plan.generatedAt),Date.parse(reference.observedAt));
   if(source&&independentlyRenewed&&digest===reference.immutableDigest&&newsReadingRevision(source)===reference.revision&&sourceObserved(source)<=now
    &&!isWithdrawnNewsUrl(source.card.sourceUrl)&&itemExpires(source)>now
    &&(source.kind==='global'?source.card.sourceState==='verified'&&validNewsGlobalCard(source.card,now)
     :city!==undefined&&validNewsLocalCard(source.card,city.id,now,city))){accepted.push(source);continue;}
   if(Date.parse(reference.expiresAt)<=now)return {planned,group:null,cause:{...retainedReference(reference),reason:'evidence-expired'}};
   if(source&&digest===reference.immutableDigest&&itemExpires(source)<=now)return {planned,group:null,cause:{...planReference(source),reason:'evidence-expired'}};
   const newer=current.revision>plan.revision&&Date.parse(current.generatedAt)>Date.parse(plan.generatedAt),witness={epoch:current.epoch,revision:current.revision,generatedAt:current.generatedAt};
   if(!source&&newer)return {planned,group:null,cause:{...retainedReference(reference),reason:'not-in-current-corpus',witness}};
   if(source&&digest&&digest!==reference.immutableDigest&&newer)return {planned,group:null,cause:{...retainedReference(reference),reason:'original-changed',witness,
    originalImmutableDigest:reference.immutableDigest,currentImmutableDigest:digest}};
   // A storage, policy or malformed-record failure is not evidence that an original disappeared.
   throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','resolve','response-validation');
  }
  const primary=accepted[0];if(!primary)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','resolve','response-validation');
  const original:NewsPageOriginal=primary.kind==='global'?{kind:'global',key:planned.key,category:planned.primaryCategory,card:primary.card}
   :{kind:'local',key:planned.key,category:planned.primaryCategory,card:primary.card};
  return {planned,cause:null,group:{primary:original,storyKey:planned.storyKey,basis:planned.basis,categories:planned.categories,sources:accepted}};
 }
 private resolvedEdition(plan:NewsReadingPlan,handle:NewsReadingPlanHandle,resolved:readonly ResolvedPlanGroup[]):OrderedEdition {
  const items:NewsStoryGroup[]=[],orderEvidence=new Map<string,NewsOrderEvidence>(),eventWitnesses=new Map<string,NewsStorySource>(),catalogCities=new Map<string,NewsCatalogCity>();
  const eventCity=plan.context.cityId===null?null:findCity(plan.context.cityId);
  const eventCountry=eventCity?.countryCode??plan.context.countryCode??null;
  for(const entry of resolved){
   if(!entry.group)continue;items.push(entry.group);orderEvidence.set(entry.planned.storyKey,entry.planned.nf);
   if(plan.geographicPackages){
    // resolvePlanGroup has already checked every accepted original's immutable
    // digest, revision, current admission and rights. The retained order can
    // only replay if the same source still proves the same geographic scope.
    const nearest=groupEventGeography(entry.group.sources,eventCity,eventCountry,plan.context.neighborhood);
    const identity=entry.planned.eventWitness,selected=sourceIdentity(nearest.source);
    const needsWitness=entry.group.sources.length>1||nearest.witness!==null;
    if(nearest.tier!==entry.planned.scope||needsWitness!==(identity!==undefined)
     ||identity!==undefined&&(identity.kind!==selected.kind||identity.id!==selected.id||identity.revision!==selected.revision))
     throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','resolve','response-validation');
    if(needsWitness)eventWitnesses.set(entry.planned.storyKey,nearest.source);
    if(nearest.witness)catalogCities.set(entry.planned.storyKey,nearest.witness);
   }
  }
  return {legacyFinite:false,planHandle:handle,epoch:{epoch:plan.epoch,revision:plan.revision,digest:plan.corpusDigest,generatedAt:plan.generatedAt,
   expiresAt:new Date(Date.parse(plan.generatedAt)+NEWS_CORPUS_MAX_AGE_MS).toISOString()},items,orderEvidence,articleTotal:plan.articleTotal,counts:plan.counts,
   ...(plan.primaryCounts?{primaryCounts:plan.primaryCounts}:{}),coverage:plan.coverage,
   ...(plan.geographicPackages?{geographicPackages:plan.geographicPackages,eventWitnesses,catalogCities}:{}),expiresAt:plan.expiresAt,period:plan.context.period??'recent',day:plan.day};
 }
 private async readPositions(query:NewsPageRequest,cursor:Cursor|null,countryCode:string|null,timeZone:string):Promise<NewsPage> {
  let plan:NewsReadingPlan,handle:NewsReadingPlanHandle,current:NewsCorpusEpoch;
  if(cursor){
   const [loaded,latest]=await Promise.all([this.loadPlan(cursor),this.currentCorpus()]);({plan,handle}=loaded);current=latest;
  }else{
   if(!this.store.plans)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','capability');
   if(!this.store.plans.capability)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','capability');
   let capability:'ready'|'previous-schema';
   try{capability=await this.store.plans.capability();}catch(error){throw unavailable('capability',error);}
   if(capability==='previous-schema')throw new NewsPageError('NEWS_POSITION_LEASE_NOT_READY');
   if(capability!=='ready')throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','capability','response-validation');
   current=await this.currentCorpus();const startedAt=new Date(this.clock()).toISOString();
   const edition=this.ordered(current,query,startedAt,countryCode,timeZone,false);
   const draft=this.readingPlan(edition,query,startedAt,countryCode);
   if(!validNewsReadingPlan(draft,this.clock()))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','validation','response-validation');
   let committed:{readonly plan:NewsReadingPlan;readonly handle:NewsReadingPlanHandle};
   try{committed=await this.store.plans.put(draft);}catch(error){throw unavailable('plan-put',error);}
   ({plan,handle}=committed);
   if(!validNewsReadingPlanHandle(handle)||!validNewsReadingPlan(plan,this.clock())||handle.digest!==newsReadingPlanDigest(plan)||handle.expiresAt!==plan.expiresAt
    ||plan.epoch!==draft.epoch||plan.revision!==draft.revision||plan.corpusDigest!==draft.corpusDigest||plan.orderVersion!==draft.orderVersion
    ||planContextKey({...plan.context,cursor:null})!==planContextKey(query))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','plan-put','response-validation');
  }
  const filtered=plan.groups.flatMap((group,editionPosition)=>matchesFilter(group,query.filter)?[{group,editionPosition}]:[]),after=cursor?.after??0;
  if(after>filtered.length||cursor&&after===filtered.length)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const sources=this.currentSources(plan,current),checkedAt=this.clock();
  const slice=filtered.slice(after,after+NEWS_SERVER_PAGE_SIZE),resolved=slice.map(entry=>this.resolvePlanGroup(plan,entry.group,current,sources,checkedAt));
  const edition=this.resolvedEdition(plan,handle,resolved),city=query.cityId===null?undefined:findCity(query.cityId)??undefined;
  const records=resolved.map((entry,index)=>{
   const planned=entry.planned,position=after+index,editionPosition=slice[index]!.editionPosition;
   const common={position,editionPosition,key:planned.key,storyKey:planned.storyKey,primaryCategory:planned.primaryCategory??planned.categories[0]??'other' as const,
    categories:planned.categories.length?planned.categories:['other' as const],scope:planned.scope,citationKeys:planned.citationKeys,
    sources:planned.sources.map(source=>({kind:source.kind,id:source.id,revision:source.revision})),sourceReferencesCursor:this.planCursor(plan,handle,'references',0,planned.storyKey)};
   const item=entry.group?this.pageItem(entry.group,edition,query,plan.startedAt,countryCode):null;
   const resolution:NewsResolutionEntry=entry.group?{...common,outcome:'delivered',itemKey:planned.key}:{...common,outcome:'unavailable',cause:entry.cause};
   return {resolved:entry,entry:resolution,item};
  });
  let nextEntryBytes:number|undefined;
  const build=():NewsPage=>{
   const items=records.flatMap(record=>record.item?[record.item]:[]),to=after+records.length;
   const expiry=Math.min(Date.parse(plan.expiresAt),...records.flatMap(record=>record.resolved.group?.sources.map(itemExpires)??[]));
   const positions=plan.geographicPackages&&query.filter!=='all'&&filtered.length!==plan.groups.length?records.flatMap(record=>record.item?[record.entry.editionPosition]:[]):undefined;
   return {version:NEWS_PAGE_VERSION,epoch:plan.epoch,revision:plan.revision,generatedAt:plan.generatedAt,startedAt:plan.startedAt,expiresAt:new Date(expiry).toISOString(),
    editionExpiresAt:plan.expiresAt,positionLease:true,language:query.language,sourceScope:query.sourceScope??'edition',cityId:query.cityId,
    ...(query.neighborhood?{neighborhood:query.neighborhood}:{}),...(query.cityConfirmed===true?{cityConfirmed:true}:{}),countryCode,coverage:plan.coverage,
    ...(plan.geographicPackages?{geographicPackages:plan.geographicPackages}:{}),period:query.period??'recent',day:plan.day,filter:query.filter,items,
    ...(positions?{geographicPositions:positions}:{}),total:plan.groups.length,articleTotal:plan.articleTotal,filteredTotal:filtered.length,counts:plan.counts,
    ...(plan.primaryCounts?{primaryCounts:plan.primaryCounts}:{}),nextCursor:to<filtered.length?this.planCursor(plan,handle,'page',to,null):null,
    resolution:{version:NEWS_RESOLUTION_VERSION,from:after,to,checkedAt:new Date(checkedAt).toISOString(),entries:records.map(record=>record.entry),...(nextEntryBytes===undefined?{}:{nextEntryBytes})}};
  };
  let page=build();
  while(Buffer.byteLength(JSON.stringify(page),'utf8')>NEWS_MAX_RESPONSE_BYTES){
   let trimmed=false;
   for(let index=records.length-1;index>=0;index--){
    const record=records[index]!,group=record.resolved.group,story=record.item?.story;if(!group||!story)continue;
    const minimum=sourceProjection(group,query.filter,record.resolved.planned.nf,query.language,countryCode,edition.eventWitnesses?.get(group.storyKey)).minimum;
    if(story.related.length<=minimum)continue;
    record.item=this.pageItem(group,edition,query,plan.startedAt,countryCode,story.related.length-1);trimmed=true;break;
   }
   if(!trimmed){
    if(records.length<=1)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
    const removed=records.pop()!;nextEntryBytes=Buffer.byteLength(JSON.stringify({entry:removed.entry,item:removed.item}),'utf8');
   }
   page=build();
  }
  const completed=this.clock();
  if(Date.parse(page.expiresAt)<=completed)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!validNewsPage(page,completed,city))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','validation','response-validation');
  return Object.freeze(page);
 }
 /** A newer committed corpus is read once, only when this delivery would
  * expire. Failure to find the exact original leaves the old deadline intact. */
 private async reobservedEvidence(edition:OrderedEdition,sources:readonly NewsStorySource[],enabled:boolean):Promise<RenewedEvidence>{
  const evidence=new Map<string,NewsStorySource>();
  if(!enabled)return evidence;
  const stale=sources.filter(source=>itemExpires(source)<=this.clock());
  if(!stale.length)return evidence;
  let latest:NewsCorpusEpoch|null;
  try{latest=await this.store.read();}catch{return evidence;}
  const now=this.clock(),generation=Date.parse(edition.epoch.generatedAt);
  if(!latest||latest.revision<=edition.epoch.revision||Date.parse(latest.generatedAt)<=generation
    ||Date.parse(latest.generatedAt)>now+5000||Date.parse(latest.expiresAt)<=now)return evidence;
  const global=new Map(latest.corpus.cards.map(card=>[card.id,card]));
  const local=new Map(latest.corpus.local.map(entry=>[entry.city.id,entry]));
  for(const old of stale){
   let current:NewsStorySource|undefined;
   if(old.kind==='global'){
    const card=global.get(old.card.id);
    if(card&&card.sourceState==='verified'&&validNewsGlobalCard(card,now))current={kind:'global',card};
   }else{
    const article=old.card.news,entry=article&&local.get(article.cityId);
    const fresh=entry?.snapshot.articles.find(candidate=>candidate.id===old.card.id);
    if(fresh&&entry&&validLocalNewsArticle(fresh,entry.city,now)){
     const card=old.card.originCity?{...newsCard(fresh,entry.city),originCity:entry.city}:newsCard(fresh,entry.city);
     if(validNewsLocalCard(card,entry.city.id,now,old.card.originCity?undefined:entry.city,old.card.originCity?.countryCode))current={kind:'local',card};
    }
   }
   if(!current||isWithdrawnNewsUrl(current.card.sourceUrl)||itemExpires(current)<=now
     ||sourceObserved(current)<=Math.max(generation,sourceObserved(old))||sourceObserved(current)>now
     ||immutableOriginalDigest(current)!==immutableOriginalDigest(old))continue;
   evidence.set(sourceEvidenceKey(old),current);
  }
  return evidence;
 }
 private sourceCursor(edition:OrderedEdition,query:NewsPageRequest,startedAt:string,countryCode:string|null,storyKey:string,after:number):string {
  const epoch=edition.epoch;
  return this.sign({version:NEWS_CURSOR_VERSION,orderVersion:query.explore===true?NEWS_EXPLORE_ORDER_VERSION:query.geographicHome===true?NEWS_HOME_ORDER_VERSION:NEWS_COUNTRY_ORDER_VERSION,kind:'sources',storyKey,...(query.pageLease===true?{pageLease:true as const}:{}),...(edition.legacyFinite?{legacyFinite:true}:{}),
   ...(edition.planHandle?{positionLease:true as const,planId:edition.planHandle.id}:{}),
   epoch:epoch.epoch,revision:epoch.revision,digest:epoch.digest,language:query.language,cityId:query.cityId,cityConfirmed:query.cityConfirmed===true,...(query.neighborhood?{neighborhood:query.neighborhood}:{}),countryCode,
   filter:query.filter,after,startedAt,expiresAt:edition.expiresAt,period:edition.period,sourceScope:query.sourceScope??'edition',selection:query.selection??'browse',day:edition.day});
 }
 private pageItem(group:NewsStoryGroup,edition:OrderedEdition,query:NewsPageRequest,startedAt:string,countryCode:string|null,preview=NEWS_STORY_PREVIEW_SIZE,evidence:RenewedEvidence=new Map()):NewsPageItem {
  const nf=edition.orderEvidence.get(group.storyKey);if(nf===undefined)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  const catalogCity=edition.catalogCities?.get(group.storyKey),place=catalogCity?{catalogCity}:{};
  const {sources,minimum,nativeReading}=sourceProjection(group,query.filter,nf,query.language,countryCode,edition.eventWitnesses?.get(group.storyKey));
  const primary=renewedPrimary(group.primary,evidence);
  if(group.sources.length===1)return Object.freeze({...primary,nf,...place,nativeReading:nativeReading??null});
  const related=Object.freeze(sources.slice(1,1+Math.max(preview,minimum)).map(source=>renewedSource(source,evidence))),after=1+related.length;
  return Object.freeze({...primary,nf,...place,story:Object.freeze({key:group.storyKey,basis:group.basis==='single'?'matching-headlines' as const:group.basis,
   related,...(query.selection==='nf'&&after<group.sources.length?{citationKeys:newsCitationKeys(group.sources)!}:{}),...(nativeReading!==undefined?{nativeReading}:{}),categories:group.categories,sourceTotal:group.sources.length,nextSourcesCursor:after<group.sources.length?this.sourceCursor(edition,query,startedAt,countryCode,group.storyKey,after):null})});
 }
 async read(query:NewsPageRequest,legacyFinite=false):Promise<NewsPage> {
  if(!validRequest(query))throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
  legacyFinite=legacyFinite&&query.selection==='nf';
  const city=query.cityId===null?undefined:findCity(query.cityId)??undefined;
  if(query.cityId!==null&&!city||city&&query.countryCode!==undefined&&query.countryCode!==null&&query.countryCode!==city.countryCode)throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
  if(city&&query.neighborhood!==undefined&&!validNewsNeighborhood(query.neighborhood,city)){
   const {neighborhood:_parentLabel,...cityEdition}=query;query=cityEdition;
  }
  const countryCode=city?.countryCode??query.countryCode??null,timeZone=city?.timezone??'UTC',period=query.period??'recent',sourceScope=query.sourceScope??'edition',selection=query.selection??'browse',cursor=query.cursor===null?null:this.decode(query.cursor,'page'),now=this.clock();
  if(cursor&&(cursor.language!==query.language||cursor.cityId!==query.cityId||cursor.neighborhood!==query.neighborhood||cursor.cityConfirmed!==(query.cityConfirmed===true)||cursor.countryCode!==countryCode||cursor.filter!==query.filter||cursor.period!==period||cursor.sourceScope!==sourceScope||cursor.selection!==selection||(cursor.pageLease===true)!==(query.pageLease===true)||(cursor.positionLease===true)!==(query.positionLease===true)||(cursor.legacyFinite===true)!==legacyFinite
   ||cursor.period==='today'&&!validNewsDayWindow(cursor.day,Date.parse(cursor.startedAt),timeZone)))throw new NewsPageError('NEWS_CONTEXT_MISMATCH');
  if(cursor&&cursor.orderVersion!==pageOrderVersion(query.geographicHome,query.explore))throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(cursor&&Date.parse(cursor.expiresAt)<=now)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(query.positionLease===true)return this.readPositions(query,cursor,countryCode,timeZone);
  let epoch:NewsCorpusEpoch|null;
  try{epoch=await this.store.read(cursor?.epoch);}catch(error){throw unavailable('corpus',error);}
  if(!epoch)throw new NewsPageError(cursor?'NEWS_EDITION_EXPIRED':'NEWS_CORPUS_UNAVAILABLE','corpus','response-validation');
  if(cursor&&(epoch.epoch!==cursor.epoch||epoch.revision!==cursor.revision||epoch.digest!==cursor.digest))throw new NewsPageError('NEWS_EDITION_EXPIRED');
  let startedAt=cursor?.startedAt??new Date(this.clock()).toISOString();
  if(Date.parse(startedAt)<Date.parse(epoch.generatedAt)-5000||Date.parse(startedAt)>this.clock()+5000)throw new NewsPageError('NEWS_CURSOR_INVALID');
  let edition=this.ordered(epoch,query,startedAt,countryCode,timeZone,legacyFinite),completed=this.clock();
  // A first response has no visible prefix yet. If a marginal source expires
  // during planning, retry once at completion without restamping any evidence.
  if(cursor===null&&Date.parse(edition.expiresAt)<=completed&&Date.parse(epoch.expiresAt)>completed){
   startedAt=new Date(completed).toISOString();edition=this.ordered(epoch,query,startedAt,countryCode,timeZone,legacyFinite);completed=this.clock();
  }
  if(Date.parse(edition.expiresAt)<=completed||cursor&&cursor.expiresAt!==edition.expiresAt)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  const geographicPositions=(query.explore===true||query.geographicHome===true||query.geographicHome==='single')&&query.filter!=='all'&&edition.counts[query.filter]!==edition.items.length?[] as number[]:undefined;
  const filtered=edition.items.filter((group,index)=>{
   if(!matchesFilter(group,query.filter))return false;
   geographicPositions?.push(index);
   return true;
  }),after=cursor?.after??0;
  if(after>filtered.length||cursor&&after===filtered.length)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const visibleGroups=filtered.slice(after,after+NEWS_SERVER_PAGE_SIZE);
  const evidence=await this.reobservedEvidence(edition,visibleGroups.flatMap(group=>group.sources),query.pageLease===true);
  const items=visibleGroups.map(group=>this.pageItem(group,edition,query,startedAt,countryCode,NEWS_STORY_PREVIEW_SIZE,evidence));
  const pageCursor=(next:number):string|null=>next<filtered.length?this.sign({version:NEWS_CURSOR_VERSION,orderVersion:pageOrderVersion(query.geographicHome,query.explore),kind:'page',...(query.pageLease===true?{pageLease:true as const}:{}),...(legacyFinite?{legacyFinite:true}:{}),...(next%NEWS_SERVER_PAGE_SIZE?{byteLimitedPage:true as const}:{}),storyKey:null,epoch:epoch.epoch,revision:epoch.revision,digest:epoch.digest,
   language:query.language,cityId:query.cityId,cityConfirmed:query.cityConfirmed===true,...(query.neighborhood?{neighborhood:query.neighborhood}:{}),countryCode,filter:query.filter,after:next,startedAt,expiresAt:edition.expiresAt,period,sourceScope,selection,day:edition.day}):null;
  const pageExpiry=(count:number):string=>query.pageLease===true
   ?new Date(Math.min(Date.parse(edition.expiresAt),...visibleGroups.slice(0,count).flatMap(group=>group.sources.map(source=>itemExpires(renewedSource(source,evidence)))))).toISOString():edition.expiresAt;
  let page:NewsPage={version:NEWS_PAGE_VERSION,epoch:epoch.epoch,revision:epoch.revision,generatedAt:epoch.generatedAt,startedAt,expiresAt:pageExpiry(items.length),
   ...(query.pageLease===true?{editionExpiresAt:edition.expiresAt}:{}),
   language:query.language,sourceScope,...(query.explore===true?{explore:true as const}:{}),...(selection==='nf'?{selection}:{}),cityId:query.cityId,...(query.neighborhood?{neighborhood:query.neighborhood}:{}),...(query.cityConfirmed===true?{cityConfirmed:true}:{}),countryCode,coverage:edition.coverage,...(edition.geographicPackages?{geographicPackages:edition.geographicPackages}:{}),period,day:edition.day,filter:query.filter,items,...(geographicPositions?{geographicPositions:geographicPositions.slice(after,after+items.length)}:{}),total:edition.items.length,articleTotal:edition.articleTotal,filteredTotal:filtered.length,counts:edition.counts,...(edition.primaryCounts?{primaryCounts:edition.primaryCounts}:{}),nextCursor:pageCursor(after+items.length)};
  // Trim optional previews first. If required originals fill the payload, resume browsing
  // at the first omitted story. The ranking, category and reading-language evidence stays intact.
  while(Buffer.byteLength(JSON.stringify(page),'utf8')>NEWS_MAX_RESPONSE_BYTES){
   let drop=-1;
   for(let index=page.items.length-1;index>=0;index--){
    const item=page.items[index]!,minimum=item.story?sourceProjection(visibleGroups[index]!,query.filter,item.nf!,query.language,countryCode,edition.eventWitnesses?.get(visibleGroups[index]!.storyKey)).minimum:0;
    if((item?.story?.related.length??0)>minimum){drop=index;break;}
   }
   if(drop<0){
    if(selection==='nf'||page.items.length<=1)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
    const retained=page.items.slice(0,-1);
    page={...page,items:retained,expiresAt:pageExpiry(retained.length),...(page.geographicPositions?{geographicPositions:page.geographicPositions.slice(0,retained.length)}:{}),nextCursor:pageCursor(after+retained.length)};
    continue;
   }
   const previous=page.items[drop]!.story!;
   page={...page,items:page.items.map((item,index)=>index===drop?this.pageItem(visibleGroups[index]!,edition,query,startedAt,countryCode,previous.related.length-1,evidence):item)};
  }
  completed=this.clock();
  if(Date.parse(page.expiresAt)<=completed)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!validNewsPage(page,completed,city))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','validation','response-validation');
  return Object.freeze(page);
 }
 async readSources(token:string):Promise<NewsStorySourcesPage> {
  const cursor=this.decode(token,'sources'),city=cursor.cityId===null?undefined:findCity(cursor.cityId)??undefined;
  if(cursor.cityId!==null&&!city||city!==undefined&&cursor.countryCode!==city.countryCode)throw new NewsPageError('NEWS_CONTEXT_MISMATCH');
  if(cursor.period==='today'&&!validNewsDayWindow(cursor.day,Date.parse(cursor.startedAt),city?.timezone??'UTC'))throw new NewsPageError('NEWS_CONTEXT_MISMATCH');
  if(Date.parse(cursor.expiresAt)<=this.clock())throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(cursor.positionLease===true)return this.readPositionSources(cursor);
  let epoch:NewsCorpusEpoch|null;
  try{epoch=await this.store.read(cursor.epoch);}catch(error){throw unavailable('corpus',error);}
  if(!epoch||epoch.epoch!==cursor.epoch||epoch.revision!==cursor.revision||epoch.digest!==cursor.digest)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(Date.parse(cursor.startedAt)<Date.parse(epoch.generatedAt)-5000||Date.parse(cursor.startedAt)>this.clock()+5000)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const query:NewsPageRequest={language:cursor.language,cityId:cursor.cityId,...(cursor.pageLease===true?{pageLease:true}:{}),...(cursor.orderVersion===NEWS_HOME_ORDER_VERSION?{geographicHome:true}:{}),...(cursor.orderVersion===NEWS_EXPLORE_ORDER_VERSION?{explore:true}:{}),cityConfirmed:cursor.cityConfirmed,...(cursor.neighborhood?{neighborhood:cursor.neighborhood}:{}),countryCode:cursor.countryCode,filter:cursor.filter,cursor:null,period:cursor.period,sourceScope:cursor.sourceScope,selection:cursor.selection};
  const committed=epoch,edition=this.ordered(committed,query,cursor.startedAt,cursor.countryCode,city?.timezone??'UTC',cursor.legacyFinite===true);
  if(cursor.expiresAt!==edition.expiresAt||Date.parse(edition.expiresAt)<=this.clock())throw new NewsPageError('NEWS_EDITION_EXPIRED');
  const group=edition.items.find(item=>item.storyKey===cursor.storyKey);
  if(!group||!matchesFilter(group,cursor.filter)||cursor.after>=group.sources.length)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const {sources}=sourceProjection(group,cursor.filter,edition.orderEvidence.get(group.storyKey)!,cursor.language,cursor.countryCode,edition.eventWitnesses?.get(group.storyKey));
  const evidence=await this.reobservedEvidence(edition,group.sources,cursor.pageLease===true);
  let end=Math.min(cursor.after+NEWS_SOURCE_PAGE_SIZE,group.sources.length);
  const sourceExpiry=cursor.pageLease===true
   ?new Date(Math.min(Date.parse(edition.expiresAt),...group.sources.map(source=>itemExpires(renewedSource(source,evidence))))).toISOString():edition.expiresAt;
  const build=():NewsStorySourcesPage=>({version:NEWS_STORY_SOURCES_VERSION,epoch:committed.epoch,revision:committed.revision,
   generatedAt:committed.generatedAt,startedAt:cursor.startedAt,expiresAt:sourceExpiry,...(query.explore===true?{explore:true as const}:{}),...(cursor.pageLease===true?{editionExpiresAt:edition.expiresAt}:{}),language:cursor.language,sourceScope:cursor.sourceScope,...(cursor.selection==='nf'?{selection:cursor.selection}:{}),cityId:cursor.cityId,...(cursor.neighborhood?{neighborhood:cursor.neighborhood}:{}),...(cursor.cityConfirmed?{cityConfirmed:true}:{}),countryCode:cursor.countryCode,
   period:edition.period,day:edition.day,filter:cursor.filter,storyKey:group.storyKey,sourceTotal:group.sources.length,offset:cursor.after,
   sources:Object.freeze(sources.slice(cursor.after,end).map(source=>renewedSource(source,evidence))),nextCursor:end<group.sources.length?this.sourceCursor(edition,query,cursor.startedAt,cursor.countryCode,group.storyKey,end):null});
  let page=build();
  while(Buffer.byteLength(JSON.stringify(page),'utf8')>NEWS_MAX_RESPONSE_BYTES){
   if(end-cursor.after<=1)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');end--;page=build();
  }
  const completed=this.clock();
  if(Date.parse(page.expiresAt)<=completed)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!validNewsStorySourcesPage(page,completed,city))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','validation','response-validation');
  return Object.freeze(page);
 }
 private async readPositionSources(cursor:Cursor):Promise<NewsStorySourcesPage> {
  const [loaded,current]=await Promise.all([this.loadPlan(cursor),this.currentCorpus()]),{plan,handle}=loaded,query=this.queryFromCursor(cursor);
  const planned=plan.groups.find(group=>group.storyKey===cursor.storyKey);
  if(!planned||!matchesFilter(planned,cursor.filter)||cursor.after>=planned.sources.length)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const resolved=this.resolvePlanGroup(plan,planned,current,this.currentSources(plan,current),this.clock());
  if(!resolved.group)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  const edition=this.resolvedEdition(plan,handle,[resolved]),city=cursor.cityId===null?undefined:findCity(cursor.cityId)??undefined;
  const projection=sourceProjection(resolved.group,cursor.filter,planned.nf,cursor.language,cursor.countryCode,edition.eventWitnesses?.get(planned.storyKey));
  let end=Math.min(cursor.after+NEWS_SOURCE_PAGE_SIZE,projection.sources.length);
  const expiresAt=new Date(Math.min(Date.parse(plan.expiresAt),...resolved.group.sources.map(itemExpires))).toISOString();
  const build=():NewsStorySourcesPage=>({version:NEWS_STORY_SOURCES_VERSION,epoch:plan.epoch,revision:plan.revision,generatedAt:plan.generatedAt,startedAt:plan.startedAt,
   expiresAt,editionExpiresAt:plan.expiresAt,positionLease:true,language:cursor.language,sourceScope:cursor.sourceScope,cityId:cursor.cityId,
   ...(cursor.neighborhood?{neighborhood:cursor.neighborhood}:{}),...(cursor.cityConfirmed?{cityConfirmed:true}:{}),countryCode:cursor.countryCode,
   period:cursor.period,day:plan.day,filter:cursor.filter,storyKey:planned.storyKey,sourceTotal:planned.sources.length,offset:cursor.after,
   sources:projection.sources.slice(cursor.after,end),nextCursor:end<projection.sources.length?this.planCursor(plan,handle,'sources',end,planned.storyKey):null});
  let page=build();
  while(Buffer.byteLength(JSON.stringify(page),'utf8')>NEWS_MAX_RESPONSE_BYTES){if(end-cursor.after<=1)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');end--;page=build();}
  const completed=this.clock();
  if(Date.parse(page.expiresAt)<=completed)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!validNewsStorySourcesPage(page,completed,city))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE','validation','response-validation');
  return Object.freeze(page);
 }
 async readReferences(token:string):Promise<NewsPlanReferencesPage> {
  const cursor=this.decode(token,'references'),{plan,handle}=await this.loadPlan(cursor),city=cursor.cityId===null?undefined:findCity(cursor.cityId)??undefined;
  const group=plan.groups.find(entry=>entry.storyKey===cursor.storyKey);
  if(!group||!matchesFilter(group,cursor.filter)||cursor.after>=group.sources.length)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const end=Math.min(cursor.after+NEWS_SOURCE_PAGE_SIZE,group.sources.length);
  const page:NewsPlanReferencesPage={version:NEWS_PLAN_REFERENCES_VERSION,mode:'historical-plan',epoch:plan.epoch,revision:plan.revision,generatedAt:plan.generatedAt,
   startedAt:plan.startedAt,expiresAt:plan.expiresAt,language:cursor.language,cityId:cursor.cityId,countryCode:cursor.countryCode,sourceScope:cursor.sourceScope,
   ...(cursor.cityConfirmed?{cityConfirmed:true}:{}),...(cursor.neighborhood?{neighborhood:cursor.neighborhood}:{}),period:cursor.period,day:plan.day,filter:cursor.filter,
   storyKey:group.storyKey,sourceTotal:group.sources.length,offset:cursor.after,references:group.sources.slice(cursor.after,end).map(retainedReference),
   nextCursor:end<group.sources.length?this.planCursor(plan,handle,'references',end,group.storyKey):null};
  const completed=this.clock();
  if(Date.parse(page.expiresAt)<=completed)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(Buffer.byteLength(JSON.stringify(page),'utf8')>NEWS_MAX_RESPONSE_BYTES||!validNewsPlanReferencesPage(page,completed,city))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  return Object.freeze(page);
 }
}
export function createNewsPageService(environment:Readonly<Record<string,string|undefined>>,fetcher:PersistenceFetch=fetch):NewsPageReader|null {
 const store=createNewsCorpusStore(environment,fetcher),key=environment.DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY;
 return store&&key&&WRITER.test(key)?new NewsPageService(store,key):null;
}
