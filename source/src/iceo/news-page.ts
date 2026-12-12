import {publicSnapshotDigest} from './refresh-ledger.js';
import {nativeOriginalFields} from './news-original-language.js';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {localeFromPreference,type Locale} from '../i18n/locale.js';
import {findCity,listCountries,unambiguousEventCity} from '../local/cities.js';
import {newsCard} from '../local/service.js';
import {newsFeed,NEWS_WINDOW_MS,validLocalNewsArticle} from '../local/news-policy.js';
import {ICEO_SOURCES} from './registry.js';
import {rankEditorialOriginals} from './editorial-ranking.js';
import {headlineSignalPriority} from './editorial-categories.js';
import {NEWS_CATEGORIES,newsCategory} from './news-taxonomy.js';
import {validNewsOrderEvidence,compareNewsOrderPriority,compareNewsOrderStable,type NewsOrderEvidence} from './news-order-evidence.js';
import {isWithdrawnNewsUrl,newsLanguageMatches,selectNewsLanguage} from './news-sources.js';
import {balanceNewsEdition,selectFiniteNewsEdition} from './news-edition-order.js';
import type {NewsStreamFilter} from './news-stream.js';
import {NEWS_ORDER_VERSION,NEWS_CORPUS_MAX_AGE_MS,type NewsCorpusEpoch} from './news-corpus.js';
import {createNewsCorpusStore,type NewsCorpusStore} from './news-corpus-store.js';
import {validNewsNeighborhood} from '../local/edition-area.js';
import {newsEventTier,newsSourceEventTier,resolveCatalogCity,type NewsCatalogCity} from './news-event-geography.js';
import {groupNewsStories,type NewsStoryGroup} from './news-story.js';
import {validNewsGlobalCard,validNewsLocalCard,NEWS_PAGE_VERSION,NEWS_STORY_SOURCES_VERSION,NEWS_SERVER_PAGE_SIZE,NEWS_SOURCE_PAGE_SIZE,NEWS_STORY_PREVIEW_SIZE,NEWS_MAX_RESPONSE_BYTES,validNewsCityId,validNewsCountryCode,validNewsEpochId,validNewsStreamFilter,validNewsPage,validNewsStorySourcesPage,validNewsSourceScope,validNewsSelection,newsSelectionIdentity,newsCitationKeys,newsSourcePublisher,newsReadingRevision,type NativeNewsReading,type NativeReadingField,NEWS_GEOGRAPHIC_SCOPES,type NewsGeographicPackages,geographicHomeAvailable,geographicReadingTiers,newsCoverageTier,
 type NewsSourceScope,type NewsPage,type NewsPageOriginal,type NewsPageItem,type NewsStorySource,type NewsStorySourcesPage,type NewsCountryCoverage,type NewsPageErrorCode} from './news-page-contracts.js';
import type {PersistenceFetch} from '../persistence/contracts.js';
import {newsDayWindow,newsPublishedInDay,validNewsDayWindow,validNewsPeriod,type NewsPeriod,type NewsDayWindow} from './news-day.js';

export interface NewsPageRequest {readonly language:Locale;readonly cityId:string|null;readonly cityConfirmed?:boolean;readonly neighborhood?:string;readonly geographicHome?:boolean|'legacy'|'single';readonly countryCode?:string|null;readonly filter:NewsStreamFilter;readonly cursor:string|null;readonly period?:NewsPeriod;readonly sourceScope?:NewsSourceScope;readonly selection?:'nf'|'browse';readonly pageLease?:true}
export interface NewsPageReader {read(query:NewsPageRequest,legacyFinite?:boolean):Promise<NewsPage>;readSources(cursor:string):Promise<NewsStorySourcesPage>}
export class NewsPageError extends Error {constructor(readonly code:NewsPageErrorCode){super(code);this.name='NewsPageError';}}
// Subject classification participates in every selection and source-order receipt.
const NEWS_CURSOR_VERSION='news-cursor-12' as const;
// Source cursors include the order of same-story originals shown for the chosen language.
const NEWS_COUNTRY_ORDER_VERSION='dlkt-nf-v2-finite-selection-20261208-r30' as const;
const LEGACY_HOME_ORDER_VERSION='dlkt-geographic-home-legacy-20261208-r30' as const;
const SINGLE_HOME_ORDER_VERSION='dlkt-geographic-home-single-20261208-r30' as const;
// Geography rules participate in the immutable order receipt.
const NEWS_HOME_ORDER_VERSION='dlkt-home-diversity-20261212-r30-geo6' as const;
function pageOrderVersion(geographicHome:NewsPageRequest['geographicHome']) {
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
  &&Object.keys(value).every(key=>['language','cityId','cityConfirmed','neighborhood','geographicHome','countryCode','filter','cursor','period','sourceScope','selection','pageLease'].includes(key))&&(value.period===undefined||validNewsPeriod(value.period))&&(value.sourceScope===undefined||validNewsSourceScope(value.sourceScope))&&localeFromPreference(value.language)!==null
  &&(value.cityId===null||validNewsCityId(value.cityId))&&(value.cityConfirmed===undefined||typeof value.cityConfirmed==='boolean')&&(value.cityConfirmed!==true||value.cityId!==null)&&(value.countryCode===undefined||value.countryCode===null||knownCountry(value.countryCode))&&validNewsStreamFilter(value.filter)
  &&(value.neighborhood===undefined||value.cityConfirmed===true&&value.geographicHome===true&&validNewsNeighborhood(value.neighborhood))
  &&(value.geographicHome===undefined||typeof value.geographicHome==='boolean'||value.geographicHome==='legacy'||value.geographicHome==='single')&&(!value.geographicHome||geographicHomeAvailable(value.filter,value.cityId,value.countryCode,value.geographicHome===true))
  &&(value.pageLease===undefined||value.pageLease===true&&value.selection!=='nf'&&value.geographicHome!=='legacy'&&value.geographicHome!=='single')
  &&(value.selection===undefined||validNewsSelection(value.selection))&&(value.selection!=='nf'||value.filter==='all')
  &&(value.cursor===null||typeof value.cursor==='string'&&value.cursor.length<=2048&&TOKEN.test(value.cursor));
}
export function parseNewsPageRequest(input:string|URL):NewsPageRequest {
 let url:URL;try{url=new URL(input instanceof URL?input.href:input,'https://www.dlkt.info');}catch{throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');}
 const keys=['lang','category','city','cityConfirmed','neighborhood','geographicHome','country','cursor','period','sourceScope','selection','readingFields','lease'],entries=[...url.searchParams];
 if(url.href.length>4096||url.hash||entries.some(([key])=>!keys.includes(key))||keys.some(key=>url.searchParams.getAll(key).length>1)
  ||url.searchParams.has('lease')&&url.searchParams.get('lease')!=='page'
  ||url.searchParams.has('readingFields')&&url.searchParams.get('readingFields')!=='1'
  ||url.searchParams.getAll('lang').length!==1||url.searchParams.has('cityConfirmed')&&url.searchParams.get('cityConfirmed')!=='1'
   ||url.searchParams.has('geographicHome')&&!['1','2','3'].includes(url.searchParams.get('geographicHome')??''))throw new NewsPageError('NEWS_PAGE_QUERY_INVALID');
 const value={language:url.searchParams.get('lang'),cityId:url.searchParams.get('city'),filter:url.searchParams.get('category')??'all',cursor:url.searchParams.get('cursor'),
  ...(url.searchParams.has('lease')?{pageLease:true}:{}),...(url.searchParams.has('neighborhood')?{neighborhood:url.searchParams.get('neighborhood')}:{}),
  ...(url.searchParams.has('cityConfirmed')?{cityConfirmed:true}: {}),...(url.searchParams.has('geographicHome')?{geographicHome:url.searchParams.get('geographicHome')==='1'?'legacy':url.searchParams.get('geographicHome')==='2'?'single':true}: {}),...(url.searchParams.has('country')?{countryCode:url.searchParams.get('country')}: {}),...(url.searchParams.has('period')?{period:url.searchParams.get('period')}: {}),...(url.searchParams.has('sourceScope')?{sourceScope:url.searchParams.get('sourceScope')}: {}),...(url.searchParams.has('selection')?{selection:url.searchParams.get('selection')}: {})};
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
interface Cursor {
 readonly byteLimitedPage?:true;readonly legacyFinite?:true;readonly pageLease?:true;
 readonly version:typeof NEWS_CURSOR_VERSION;readonly orderVersion:ReturnType<typeof pageOrderVersion>;readonly epoch:string;readonly revision:number;readonly digest:string;
 readonly language:Locale;readonly cityId:string|null;readonly cityConfirmed:boolean;readonly neighborhood?:string;readonly countryCode:string|null;readonly filter:NewsStreamFilter;readonly after:number;readonly startedAt:string;readonly expiresAt:string;
 readonly period:NewsPeriod;readonly sourceScope:NewsSourceScope;readonly selection:'nf'|'browse';readonly day:NewsDayWindow|null;readonly kind:'page'|'sources';readonly storyKey:string|null;
}
function validCursor(value:unknown):value is Cursor {
 return object(value)&&exact(value,['version','orderVersion','epoch','revision','digest','language','cityId','cityConfirmed','countryCode','filter','after','startedAt','expiresAt','period','sourceScope','selection','day','kind','storyKey',...(value.byteLimitedPage===true?['byteLimitedPage']:[]),...(value.legacyFinite===true?['legacyFinite']:[]),...(value.pageLease===true?['pageLease']:[]),...(value.neighborhood===undefined?[]:['neighborhood'])])
  &&value.version===NEWS_CURSOR_VERSION&&(value.orderVersion===NEWS_COUNTRY_ORDER_VERSION||value.orderVersion===NEWS_HOME_ORDER_VERSION&&geographicHomeAvailable(value.filter,value.cityId,value.countryCode,true)||(value.orderVersion===SINGLE_HOME_ORDER_VERSION||value.orderVersion===LEGACY_HOME_ORDER_VERSION)&&value.kind==='page'&&geographicHomeAvailable(value.filter,value.cityId,value.countryCode))&&validNewsEpochId(value.epoch)
  &&typeof value.revision==='number'&&Number.isSafeInteger(value.revision)&&value.revision>0&&typeof value.digest==='string'&&HASH.test(value.digest)
  &&localeFromPreference(value.language)!==null&&(value.cityId===null||validNewsCityId(value.cityId))&&validNewsStreamFilter(value.filter)
  &&(value.neighborhood===undefined||value.cityConfirmed===true&&value.orderVersion===NEWS_HOME_ORDER_VERSION&&validNewsNeighborhood(value.neighborhood))
  &&typeof value.cityConfirmed==='boolean'&&(value.cityConfirmed!==true||value.cityId!==null)
  &&(value.countryCode===null||knownCountry(value.countryCode))&&(value.cityId===null||value.countryCode!==null)
  &&typeof value.after==='number'&&Number.isSafeInteger(value.after)&&value.after>=1&&value.after<5000
  &&(value.kind==='page'?value.storyKey===null&&(value.after%NEWS_SERVER_PAGE_SIZE===0?value.byteLimitedPage===undefined:value.byteLimitedPage===true)
   :value.kind==='sources'&&value.byteLimitedPage===undefined&&typeof value.storyKey==='string'&&/^story:[a-f0-9]{64}$/u.test(value.storyKey))
  &&stamp(value.startedAt)&&stamp(value.expiresAt)&&Date.parse(value.startedAt)<Date.parse(value.expiresAt)&&validNewsPeriod(value.period)&&validNewsSourceScope(value.sourceScope)
  &&validNewsSelection(value.selection)&&(value.pageLease===undefined||value.pageLease===true&&value.selection==='browse'&&value.orderVersion!==SINGLE_HOME_ORDER_VERSION&&value.orderVersion!==LEGACY_HOME_ORDER_VERSION)&&(value.legacyFinite===undefined||value.selection==='nf')&&(value.selection!=='nf'||value.filter==='all'&&value.kind==='sources')
  &&(value.period==='recent'?value.day===null:object(value.day)&&typeof value.day.timeZone==='string'
   &&validNewsDayWindow(value.day,Date.parse(value.startedAt),value.day.timeZone)&&Date.parse(value.expiresAt)<=Date.parse(value.day.end));
}
interface OrderedEdition {readonly legacyFinite:boolean;readonly epoch:NewsCorpusEpoch;readonly items:readonly NewsStoryGroup[];readonly orderEvidence:ReadonlyMap<string,NewsOrderEvidence>;readonly articleTotal:number;readonly counts:Readonly<Record<string,number>>;readonly primaryCounts?:Readonly<Record<string,number>>;readonly coverage:NewsCountryCoverage;readonly geographicPackages?:NewsGeographicPackages;readonly eventWitnesses?:ReadonlyMap<string,NewsStorySource>;readonly catalogCities?:ReadonlyMap<string,NewsCatalogCity>;readonly expiresAt:string;readonly period:NewsPeriod;readonly day:NewsDayWindow|null}
const lexical=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const primaryCategory=(group:NewsStoryGroup)=>group.primary.category??group.categories[0]??'other';
const matchesFilter=(group:NewsStoryGroup,filter:NewsStreamFilter):boolean=>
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
/** Allocate complete stories to the first compatible round. Visit each scope at
 * each rank so a deep queue from one place cannot reserve every early round.
 * Within each round the reader sees the packages in geographic order. */
function geographicHomePackages(tiers:Record<'local'|'national'|'international',NewsStoryGroup[]>&{neighborhood?:NewsStoryGroup[]}) {
 const scopes=NEWS_GEOGRAPHIC_SCOPES.filter(scope=>tiers[scope]!==undefined);
 type Scope=typeof scopes[number];
 const rounds:{reserved:Set<string>;stories:Map<Scope,NewsStoryGroup[]>}[]=[];
 // On a single-publisher tail, skip its entire occupied prefix in constant time.
 const firstFree=new Map<string,number>();
 const depth=Math.max(0,...scopes.map(scope=>tiers[scope]!.length));
 for(let rank=0;rank<depth;rank++){
  for(const scope of scopes){
   const group=tiers[scope]![rank];if(!group)continue;
   const identities=new Set(['category:'+primaryCategory(group)]);
   for(const source of group.sources){
    const publisher=newsSourcePublisher(source),topic=source.kind==='global'?source.card.topic:source.card.news?.topic;
    if(!publisher||!topic)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
    identities.add('publisher:'+publisher);identities.add('topic:'+topic);
   }
   const keys=[...identities];
   let index=0;
   for(const key of keys)index=Math.max(index,firstFree.get(key)??0);
   while(index<rounds.length&&keys.some(key=>rounds[index]!.reserved.has(key)))index++;
   const round=rounds[index]??{reserved:new Set<string>(),stories:new Map<Scope,NewsStoryGroup[]>()};
   rounds[index]=round;
   const packageStories=round.stories.get(scope)??[];
   packageStories.push(group);round.stories.set(scope,packageStories);
   for(const key of identities){
    round.reserved.add(key);
    if(index!==(firstFree.get(key)??0))continue;
    let next=index+1;while(rounds[next]?.reserved.has(key))next++;
    firstFree.set(key,next);
   }
  }
 }
 const items:NewsStoryGroup[]=[];
 const packages:Record<'local'|'national'|'international',number[]>&{neighborhood?:number[]}=
  {local:[],national:[],international:[],...(tiers.neighborhood?{neighborhood:[]}: {})};
 for(const [roundIndex,round] of rounds.entries()){
  for(const scope of scopes){
   const stories=round.stories.get(scope);if(!stories)continue;
   const lengths=packages[scope]!;
   while(lengths.length<roundIndex)lengths.push(0);
   lengths.push(stories.length);items.push(...stories);
  }
 }
 return {items:Object.freeze(items),geographicPackages:packages};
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
  if(object(value)&&(typeof value.version==='string'&&/^news-cursor-(?:[1-9]|10|11)$/u.test(value.version)||value.version===NEWS_CURSOR_VERSION&&value.orderVersion!==NEWS_COUNTRY_ORDER_VERSION&&value.orderVersion!==NEWS_HOME_ORDER_VERSION&&value.orderVersion!==SINGLE_HOME_ORDER_VERSION&&value.orderVersion!==LEGACY_HOME_ORDER_VERSION))throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!validCursor(value)||value.kind!==kind)throw new NewsPageError('NEWS_CURSOR_INVALID');
  return value;
 }
 private ordered(epoch:NewsCorpusEpoch,query:NewsPageRequest,startedAt:string,countryCode:string|null,timeZone:string,legacyFinite:boolean):OrderedEdition {
  const period=query.period??'recent',sourceScope=query.sourceScope??'edition',selection=query.selection??'browse';
  const key=JSON.stringify([epoch.epoch,epoch.digest,pageOrderVersion(query.geographicHome),query.language,query.cityId,query.cityConfirmed===true,query.neighborhood??null,countryCode,startedAt,period,timeZone,sourceScope,selection,legacyFinite,query.pageLease===true]),cached=this.orders.get(key);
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
  const local=epoch.corpus.local.filter(entry=>entry.city.id===query.cityId).flatMap(entry=>entry.snapshot.articles
   .filter(article=>(day===null||newsPublishedInDay(article.publishedAt,day))&&validLocalNewsArticle(article,entry.city,at)&&(sourceScope==='all'||newsLanguageMatches(newsFeed(article.sourceId)?.language??null,query.language))).map(article=>newsCard(article,entry.city)));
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
  const groups=groupNewsStories(originals,query.geographicHome===true);
  for(const group of groups){
   let best=group.sources[0];if(best===undefined)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
   for(const source of group.sources.slice(1))if((comparePriority(source,best)||compareStable(source,best))<0)best=source;
   orderEvidence.set(group.storyKey,evidenceFor(best));
  }
  const priority=(a:NewsStoryGroup,b:NewsStoryGroup):number=>compareNewsOrderPriority(orderEvidence.get(a.storyKey)!,orderEvidence.get(b.storyKey)!);
  const stable=(a:NewsStoryGroup,b:NewsStoryGroup):number=>compareNewsOrderStable(orderEvidence.get(a.storyKey)!,orderEvidence.get(b.storyKey)!)||lexical(a.storyKey,b.storyKey);
  const eventCity=query.geographicHome===true&&query.cityId!==null?findCity(query.cityId):null;
  const eventWitnesses=new Map<string,NewsStorySource>(),catalogCities=new Map<string,NewsCatalogCity>();
  const groupTiers=new Map<string,keyof NewsCountryCoverage>();
  for(const group of groups){
   let tier:keyof NewsCountryCoverage;
   if(query.geographicHome===true){
    tier=newsEventTier(group.sources,eventCity,countryCode,query.neighborhood);
    if(tier==='international'&&countryCode){
     for(const source of group.sources){
      const match=resolveCatalogCity(source,eventCity,countryCode,query.neighborhood,unambiguousEventCity);
      if(match){tier='national';catalogCities.set(group.storyKey,match);eventWitnesses.set(group.storyKey,source);break;}
     }
    }
    if(group.sources.length>1&&!eventWitnesses.has(group.storyKey)){
     const witness=group.sources.find(source=>newsSourceEventTier(source,eventCity,countryCode,query.neighborhood)===tier);
     if(!witness)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
     eventWitnesses.set(group.storyKey,witness);
    }
   }else tier=newsCoverageTier(group.primary,countryCode);
   groupTiers.set(group.storyKey,tier);
  }
  const geographicPriority=(a:NewsStoryGroup,b:NewsStoryGroup):number=>
   NEWS_GEOGRAPHIC_SCOPES.indexOf(groupTiers.get(a.storyKey)!)-NEWS_GEOGRAPHIC_SCOPES.indexOf(groupTiers.get(b.storyKey)!)||priority(a,b);
  const rankedGroups=selection==='nf'?selectFiniteNewsEdition(groups,{
   identity:group=>{
    const cited=newsCitationKeys(group.sources);
    // Older finite readers also reject two unclassified primaries, even when their displayed categories differ.
    const keys=legacyFinite&&cited?[...cited,'legacy-category:'+(group.primary.category??'other')]:cited;
    return newsSelectionIdentity(group.primary,group.storyKey,keys,group.primary.category??group.categories[0]??null);
   },
   comparePriority:query.geographicHome===true?geographicPriority:priority,compareStable:stable,
  }):balanceNewsEdition(groups,{
   category:primaryCategory,publisher:group=>group.primary.card.publisher,
   comparePriority:priority,compareStable:stable,
  });
  const tiers={local:[] as NewsStoryGroup[],national:[] as NewsStoryGroup[],international:[] as NewsStoryGroup[],neighborhood:[] as NewsStoryGroup[]};
  const counts:Record<string,number>={other:0};
  for(const category of NEWS_CATEGORIES)counts[category.id]=0;
  const primaryCounts={...counts};
  for(const group of rankedGroups){
   const primary=primaryCategory(group);
   primaryCounts[primary]=(primaryCounts[primary]??0)+1;
   for(const category of group.categories.length?group.categories:['other'])counts[category]=(counts[category]??0)+1;
   tiers[groupTiers.get(group.storyKey)!].push(group);
  }
  const {neighborhood,...cityTiers}=tiers;
  const coverage={...(query.neighborhood!==undefined?{neighborhood:neighborhood.length}:{}),local:tiers.local.length,national:tiers.national.length,international:tiers.international.length};
  let items=rankedGroups;
  const packageOrder=query.geographicHome===true?geographicHomePackages(query.neighborhood===undefined?cityTiers:tiers):null;
  if(packageOrder)items=packageOrder.items;
  if(query.geographicHome==='single')items=geographicHomeOrder(tiers,coverage);
  if(query.geographicHome==='legacy')items=Object.freeze([...tiers.local,...tiers.national,...tiers.international]);
  const sources=items.flatMap(group=>group.sources),articleTotal=sources.length;
  const expires=Math.min(Date.parse(epoch.expiresAt),Date.parse(epoch.generatedAt)+NEWS_CORPUS_MAX_AGE_MS,day===null?Infinity:Date.parse(day.end),...(query.pageLease===true?[]:sources.map(itemExpires)));
  const result={legacyFinite,epoch,items,orderEvidence,articleTotal,counts:Object.freeze(counts),...(Object.keys(counts).some(category=>counts[category]!==primaryCounts[category])?{primaryCounts:Object.freeze(primaryCounts)}:{}),coverage:Object.freeze(coverage),...(packageOrder?{geographicPackages:packageOrder.geographicPackages,eventWitnesses,catalogCities}:{}),expiresAt:new Date(expires).toISOString(),period,day};
  if(this.orders.size>=16)this.orders.delete(this.orders.keys().next().value??'');
  this.orders.set(key,result);return result;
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
     const card=newsCard(fresh,entry.city);
     if(validNewsLocalCard(card,entry.city.id,now,entry.city))current={kind:'local',card};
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
  return this.sign({version:NEWS_CURSOR_VERSION,orderVersion:query.geographicHome===true?NEWS_HOME_ORDER_VERSION:NEWS_COUNTRY_ORDER_VERSION,kind:'sources',storyKey,...(query.pageLease===true?{pageLease:true as const}:{}),...(edition.legacyFinite?{legacyFinite:true}:{}),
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
  if(cursor&&(cursor.language!==query.language||cursor.cityId!==query.cityId||cursor.neighborhood!==query.neighborhood||cursor.cityConfirmed!==(query.cityConfirmed===true)||cursor.countryCode!==countryCode||cursor.filter!==query.filter||cursor.period!==period||cursor.sourceScope!==sourceScope||cursor.selection!==selection||(cursor.pageLease===true)!==(query.pageLease===true)||(cursor.legacyFinite===true)!==legacyFinite
   ||cursor.period==='today'&&!validNewsDayWindow(cursor.day,Date.parse(cursor.startedAt),timeZone)))throw new NewsPageError('NEWS_CONTEXT_MISMATCH');
  if(cursor&&cursor.orderVersion!==pageOrderVersion(query.geographicHome))throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(cursor&&Date.parse(cursor.expiresAt)<=now)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  let epoch:NewsCorpusEpoch|null;
  try{epoch=await this.store.read(cursor?.epoch);}catch{throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');}
  if(!epoch)throw new NewsPageError(cursor?'NEWS_EDITION_EXPIRED':'NEWS_CORPUS_UNAVAILABLE');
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
  const geographicPositions=(query.geographicHome===true||query.geographicHome==='single')&&query.filter!=='all'&&edition.counts[query.filter]!==edition.items.length?[] as number[]:undefined;
  const filtered=edition.items.filter((group,index)=>{
   if(!matchesFilter(group,query.filter))return false;
   geographicPositions?.push(index);
   return true;
  }),after=cursor?.after??0;
  if(after>filtered.length||cursor&&after===filtered.length)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const visibleGroups=filtered.slice(after,after+NEWS_SERVER_PAGE_SIZE);
  const evidence=await this.reobservedEvidence(edition,visibleGroups.flatMap(group=>group.sources),query.pageLease===true);
  const items=visibleGroups.map(group=>this.pageItem(group,edition,query,startedAt,countryCode,NEWS_STORY_PREVIEW_SIZE,evidence));
  const pageCursor=(next:number):string|null=>next<filtered.length?this.sign({version:NEWS_CURSOR_VERSION,orderVersion:pageOrderVersion(query.geographicHome),kind:'page',...(query.pageLease===true?{pageLease:true as const}:{}),...(legacyFinite?{legacyFinite:true}:{}),...(next%NEWS_SERVER_PAGE_SIZE?{byteLimitedPage:true as const}:{}),storyKey:null,epoch:epoch.epoch,revision:epoch.revision,digest:epoch.digest,
   language:query.language,cityId:query.cityId,cityConfirmed:query.cityConfirmed===true,...(query.neighborhood?{neighborhood:query.neighborhood}:{}),countryCode,filter:query.filter,after:next,startedAt,expiresAt:edition.expiresAt,period,sourceScope,selection,day:edition.day}):null;
  const pageExpiry=(count:number):string=>query.pageLease===true
   ?new Date(Math.min(Date.parse(edition.expiresAt),...visibleGroups.slice(0,count).flatMap(group=>group.sources.map(source=>itemExpires(renewedSource(source,evidence)))))).toISOString():edition.expiresAt;
  let page:NewsPage={version:NEWS_PAGE_VERSION,epoch:epoch.epoch,revision:epoch.revision,generatedAt:epoch.generatedAt,startedAt,expiresAt:pageExpiry(items.length),
   ...(query.pageLease===true?{editionExpiresAt:edition.expiresAt}:{}),
   language:query.language,sourceScope,...(selection==='nf'?{selection}:{}),cityId:query.cityId,...(query.neighborhood?{neighborhood:query.neighborhood}:{}),...(query.cityConfirmed===true?{cityConfirmed:true}:{}),countryCode,coverage:edition.coverage,...(edition.geographicPackages?{geographicPackages:edition.geographicPackages}:{}),period,day:edition.day,filter:query.filter,items,...(geographicPositions?{geographicPositions:geographicPositions.slice(after,after+items.length)}:{}),total:edition.items.length,articleTotal:edition.articleTotal,filteredTotal:filtered.length,counts:edition.counts,...(edition.primaryCounts?{primaryCounts:edition.primaryCounts}:{}),nextCursor:pageCursor(after+items.length)};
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
  if(!validNewsPage(page,completed,city))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  return Object.freeze(page);
 }
 async readSources(token:string):Promise<NewsStorySourcesPage> {
  const cursor=this.decode(token,'sources'),city=cursor.cityId===null?undefined:findCity(cursor.cityId)??undefined;
  if(cursor.cityId!==null&&!city||city!==undefined&&cursor.countryCode!==city.countryCode)throw new NewsPageError('NEWS_CONTEXT_MISMATCH');
  if(cursor.period==='today'&&!validNewsDayWindow(cursor.day,Date.parse(cursor.startedAt),city?.timezone??'UTC'))throw new NewsPageError('NEWS_CONTEXT_MISMATCH');
  if(Date.parse(cursor.expiresAt)<=this.clock())throw new NewsPageError('NEWS_EDITION_EXPIRED');
  let epoch:NewsCorpusEpoch|null;
  try{epoch=await this.store.read(cursor.epoch);}catch{throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');}
  if(!epoch||epoch.epoch!==cursor.epoch||epoch.revision!==cursor.revision||epoch.digest!==cursor.digest)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(Date.parse(cursor.startedAt)<Date.parse(epoch.generatedAt)-5000||Date.parse(cursor.startedAt)>this.clock()+5000)throw new NewsPageError('NEWS_CURSOR_INVALID');
  const query:NewsPageRequest={language:cursor.language,cityId:cursor.cityId,...(cursor.pageLease===true?{pageLease:true}:{}),...(cursor.orderVersion===NEWS_HOME_ORDER_VERSION?{geographicHome:true}:{}),cityConfirmed:cursor.cityConfirmed,...(cursor.neighborhood?{neighborhood:cursor.neighborhood}:{}),countryCode:cursor.countryCode,filter:cursor.filter,cursor:null,period:cursor.period,sourceScope:cursor.sourceScope,selection:cursor.selection};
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
   generatedAt:committed.generatedAt,startedAt:cursor.startedAt,expiresAt:sourceExpiry,...(cursor.pageLease===true?{editionExpiresAt:edition.expiresAt}:{}),language:cursor.language,sourceScope:cursor.sourceScope,...(cursor.selection==='nf'?{selection:cursor.selection}:{}),cityId:cursor.cityId,...(cursor.neighborhood?{neighborhood:cursor.neighborhood}:{}),...(cursor.cityConfirmed?{cityConfirmed:true}:{}),countryCode:cursor.countryCode,
   period:edition.period,day:edition.day,filter:cursor.filter,storyKey:group.storyKey,sourceTotal:group.sources.length,offset:cursor.after,
   sources:Object.freeze(sources.slice(cursor.after,end).map(source=>renewedSource(source,evidence))),nextCursor:end<group.sources.length?this.sourceCursor(edition,query,cursor.startedAt,cursor.countryCode,group.storyKey,end):null});
  let page=build();
  while(Buffer.byteLength(JSON.stringify(page),'utf8')>NEWS_MAX_RESPONSE_BYTES){
   if(end-cursor.after<=1)throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');end--;page=build();
  }
  const completed=this.clock();
  if(Date.parse(page.expiresAt)<=completed)throw new NewsPageError('NEWS_EDITION_EXPIRED');
  if(!validNewsStorySourcesPage(page,completed,city))throw new NewsPageError('NEWS_CORPUS_UNAVAILABLE');
  return Object.freeze(page);
 }
}
export function createNewsPageService(environment:Readonly<Record<string,string|undefined>>,fetcher:PersistenceFetch=fetch):NewsPageReader|null {
 const store=createNewsCorpusStore(environment,fetcher),key=environment.DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY;
 return store&&key&&WRITER.test(key)?new NewsPageService(store,key):null;
}
