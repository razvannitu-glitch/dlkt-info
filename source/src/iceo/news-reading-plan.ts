import {publicSnapshotDigest} from './refresh-ledger.js';
import {localeFromPreference} from '../i18n/locale.js';
import {findCity,listCountries} from '../local/cities.js';
import {NEWS_CHECK_MS,NEWS_WINDOW_MS,NEWS_TOPIC_LABELS,newsSourceForUrl} from '../local/news-policy.js';
import {validNewsDayWindow,validNewsPeriod,type NewsDayWindow} from './news-day.js';
import {validNewsOrderEvidence,type NewsOrderEvidence} from './news-order-evidence.js';
import {NEWS_CATEGORIES,isNewsCategoryId,type NewsCategoryId} from './news-taxonomy.js';
import {validNewsNeighborhood} from './news-event-geography.js';
import {geographicHomeAvailable,geographicPackageSlots,newsPublisherReference,validGeographicResolutionDiversity,validNewsCityId,validNewsCountryCode,validNewsEpochId,validNewsSourceScope,validNewsStreamFilter,type NewsCountryCoverage,type NewsGeographicPackages} from './news-page-contracts.js';
import {PUBLIC_TOPICS} from './topics.js';
import {safeLink} from './source-links.js';
import type {NewsPageRequest} from './news-page.js';

export const NEWS_READING_PLAN_VERSION='dlkt-news-reading-plan-1' as const;
export const NEWS_READING_PLAN_TTL_MS=3_600_000;
export const NEWS_READING_PLAN_MAX_SOURCES=5000;
export const NEWS_READING_PLAN_MAX_BYTES=4*1024*1024;
export const NEWS_READING_PLAN_MAX_ROWS=4096;
export const NEWS_READING_PLAN_TOTAL_BYTES=512*1024*1024;
export interface NewsReadingPlanSource {
 readonly kind:'global'|'local';readonly id:string;readonly revision:string;
 readonly url:string;readonly publisher:string;readonly publishedAt:string;readonly observedAt:string;
 /** The old source's actual evidence deadline, never the manifest retention deadline. */
 readonly expiresAt:string;readonly immutableDigest:string;
}
export interface NewsReadingPlanIdentity {readonly kind:'global'|'local';readonly id:string;readonly revision:string}
/** Historic plans used the database's legacy city shape. Active geographic
 * identity plans persist only the bound original and reconstruct its proof. */
interface LegacyPlanCatalogCity {readonly id:string;readonly name:string;readonly countryCode:string;readonly sourceId:string;readonly revision:string}
export interface NewsReadingPlanGroup {
 readonly key:string;readonly storyKey:string;readonly basis:'single'|'matching-headlines'|'shared-event';
 readonly primaryCategory:NewsCategoryId|null;readonly categories:readonly NewsCategoryId[];
 readonly citationKeys:readonly string[];readonly nf:NewsOrderEvidence;readonly scope:keyof NewsCountryCoverage;
 readonly catalogCity?:LegacyPlanCatalogCity;readonly eventWitness?:NewsReadingPlanIdentity;
 /** Primary first. Every original remains accountable even when a group is unavailable. */
 readonly sources:readonly NewsReadingPlanSource[];
}
export type NewsReadingPlanContext=Omit<NewsPageRequest,'cursor'|'pageLease'>&{
 readonly pageLease:true;readonly positionLease:true;
};
/** A traversal receipt. It stores no publisher headline, summary, body or translation. */
export interface NewsReadingPlan {
 readonly version:typeof NEWS_READING_PLAN_VERSION;readonly orderVersion:string;
 readonly epoch:string;readonly revision:number;readonly corpusDigest:string;readonly generatedAt:string;
 readonly startedAt:string;readonly expiresAt:string;readonly context:NewsReadingPlanContext;
 readonly groups:readonly NewsReadingPlanGroup[];readonly counts:Readonly<Record<string,number>>;
 readonly primaryCounts?:Readonly<Record<string,number>>;readonly coverage:NewsCountryCoverage;
 readonly geographicPackages?:NewsGeographicPackages;readonly articleTotal:number;readonly day:NewsDayWindow|null;
}
export interface NewsReadingPlanHandle {readonly id:string;readonly digest:string;readonly expiresAt:string}
export interface NewsReadingPlanCommit {readonly handle:NewsReadingPlanHandle;readonly plan:NewsReadingPlan}
export interface NewsReadingPlanStore {
 /** Production distinguishes an exact, attested v11 database from the new v12 capability. */
 capability?():Promise<'ready'|'previous-schema'>;
 put(plan:NewsReadingPlan):Promise<NewsReadingPlanCommit>;
 read(reference:Pick<NewsReadingPlanHandle,'id'|'digest'>):Promise<NewsReadingPlan|null>;
}
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value:Record<string,unknown>,keys:readonly string[]):boolean=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const fields=(value:Record<string,unknown>,required:readonly string[],optional:readonly string[]=[]):boolean=>required.every(key=>Object.hasOwn(value,key))&&Object.keys(value).every(key=>required.includes(key)||optional.includes(key));
const hash=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);
const stamp=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/u.test(value);
const count=(value:unknown,max=NEWS_READING_PLAN_MAX_SOURCES):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=max;
const categoryKeys=['other',...NEWS_CATEGORIES.map(category=>category.id)];
let countries:ReadonlySet<string>|null=null;
function context(value:unknown):value is NewsReadingPlanContext {
 if(!object(value)||!fields(value,['language','cityId','filter','pageLease','positionLease'],['cityConfirmed','neighborhood','geographicHome','countryCode','period','sourceScope','selection'])
  ||localeFromPreference(value.language)===null||value.pageLease!==true||value.positionLease!==true||!validNewsStreamFilter(value.filter)
  ||value.selection!==undefined&&value.selection!=='browse'||value.period!==undefined&&!validNewsPeriod(value.period)
  ||value.sourceScope!==undefined&&!validNewsSourceScope(value.sourceScope)||value.cityId!==null&&!validNewsCityId(value.cityId)
  ||value.cityConfirmed!==undefined&&typeof value.cityConfirmed!=='boolean'||value.cityConfirmed===true&&value.cityId===null
  ||value.geographicHome!==undefined&&typeof value.geographicHome!=='boolean')return false;
 const city=typeof value.cityId==='string'?findCity(value.cityId):null;
 if(value.cityId!==null&&!city)return false;
 const country=value.countryCode??city?.countryCode??null;
 countries??=new Set(listCountries().map(entry=>entry.code));
 if(country!==null&&(!validNewsCountryCode(country)||!countries.has(country))||city&&country!==city.countryCode)return false;
 if(value.geographicHome===true&&!geographicHomeAvailable(value.filter,value.cityId,country,true))return false;
 return value.neighborhood===undefined||value.cityConfirmed===true&&value.geographicHome===true&&typeof value.neighborhood==='string'&&validNewsNeighborhood(value.neighborhood,city??undefined);
}
function identity(value:unknown):value is NewsReadingPlanIdentity {
 return object(value)&&exact(value,['kind','id','revision'])&&(value.kind==='global'||value.kind==='local')&&hash(value.revision)
  &&typeof value.id==='string'&&(value.kind==='global'?/^[a-f0-9]{24}$/u.test(value.id):/^local-news:[1-9]\d{0,11}:[a-z0-9-]{1,80}:[a-f0-9]{24}$/u.test(value.id));
}
function legacyPlanCatalogCity(value:unknown):value is LegacyPlanCatalogCity {
 return object(value)&&exact(value,['id','name','countryCode','sourceId','revision'])
  &&typeof value.id==='string'&&/^\d{1,12}$/u.test(value.id)
  &&typeof value.name==='string'&&value.name.length>=2&&value.name.length<=100&&!/[\u0000-\u001f]/u.test(value.name)
  &&typeof value.countryCode==='string'&&/^[A-Z]{2}$/u.test(value.countryCode)&&typeof value.sourceId==='string'&&value.sourceId.length<=300
  &&hash(value.revision);
}
function source(value:unknown,startedAt:number,cityId:string|null):value is NewsReadingPlanSource {
 if(!object(value)||!exact(value,['kind','id','revision','url','publisher','publishedAt','observedAt','expiresAt','immutableDigest'])
  ||!identity({kind:value.kind,id:value.id,revision:value.revision})||!text(value.url,3000)
  ||(value.kind==='global'?safeLink(value.url)!==value.url:newsSourceForUrl(value.url)?.cityId!==cityId)
  ||!text(value.publisher,300)||!stamp(value.publishedAt)||!stamp(value.observedAt)||!stamp(value.expiresAt)||!hash(value.immutableDigest))return false;
 const published=Date.parse(value.publishedAt),observed=Date.parse(value.observedAt),expires=Date.parse(value.expiresAt);
 if(published>startedAt+300_000||observed>startedAt+300_000||expires<=startedAt)return false;
 if(value.kind==='global'&&(published>startedAt||published<=startedAt-86_400_000||observed<=startedAt-3_600_000||expires>observed+3_600_000||expires>published+86_400_000))return false;
 return value.kind!=='local'||cityId!==null&&String(value.id).startsWith('local-news:'+cityId+':')&&published>=startedAt-NEWS_WINDOW_MS&&observed<=startedAt+5000&&observed>startedAt-NEWS_CHECK_MS&&expires<=observed+NEWS_CHECK_MS&&expires<=published+NEWS_WINDOW_MS+1;
}
function* planPositions(groups:readonly NewsReadingPlanGroup[]) {
 for(const [editionPosition,group] of groups.entries())yield {editionPosition,scope:group.scope,
  primaryCategory:group.primaryCategory??group.categories[0]??'other' as const,citationKeys:group.citationKeys};
}
function packages(value:unknown,coverage:NewsCountryCoverage,groups:readonly NewsReadingPlanGroup[],strict:boolean):value is NewsGeographicPackages {
 const scopes=coverage.neighborhood===undefined?['local','national','international'] as const:['neighborhood','local','national','international'] as const;
 if(!object(value)||!exact(value,scopes))return false;
 const rounds:number[]=[];
 for(const scope of scopes){
  const entries=value[scope];if(!Array.isArray(entries)||entries.length>groups.length||entries.at(-1)===0)return false;
  let total=0;for(const [round,length]of entries.entries()){
   if(!count(length,categoryKeys.length))return false;total+=length;rounds[round]=(rounds[round]??0)+length;
  }
  if(total!==coverage[scope])return false;
 }
 if(!rounds.every(length=>length>0&&length<=categoryKeys.length)||rounds.reduce((sum,length)=>sum+length,0)!==groups.length)return false;
 const schedule=value as unknown as NewsGeographicPackages;
 // The plan uses the same cross-scope round invariant as delivery. All
 // positions, including unavailable and hidden citations, reserve identities.
 if(strict)return validGeographicResolutionDiversity(planPositions(groups),schedule);
 let index=0;
 for(const slot of geographicPackageSlots(schedule))if(slot.scope!==groups[index++]?.scope)return false;
 return index===groups.length;
}
/** Time validates the receipt only. This never declares retained originals current. */
export function validNewsReadingPlan(value:unknown,now=Date.now()):value is NewsReadingPlan {
 if(!Number.isFinite(now)||!object(value)||!fields(value,['version','orderVersion','epoch','revision','corpusDigest','generatedAt','startedAt','expiresAt','context','groups','counts','coverage','articleTotal','day'],['primaryCounts','geographicPackages'])
  ||value.version!==NEWS_READING_PLAN_VERSION||!text(value.orderVersion,128)||!/^dlkt-[a-zA-Z0-9._-]+$/u.test(value.orderVersion)
  ||!validNewsEpochId(value.epoch)||!count(value.revision,Number.MAX_SAFE_INTEGER)||value.revision<1||!hash(value.corpusDigest)
  ||!stamp(value.generatedAt)||!stamp(value.startedAt)||!stamp(value.expiresAt)||!context(value.context)
  ||!Array.isArray(value.groups)||value.groups.length>NEWS_READING_PLAN_MAX_SOURCES||!count(value.articleTotal)
  ||!object(value.counts)||!exact(value.counts,categoryKeys)||!Object.values(value.counts).every(entry=>count(entry)))return false;
 const started=Date.parse(value.startedAt),generated=Date.parse(value.generatedAt),expires=Date.parse(value.expiresAt),ctx=value.context;
 // The source-bound format has been mandatory since geo13.
 // The page reader independently requires the active signed order for replay.
 const identityOrder=/-geo(?:1[3-9]|[2-9][0-9]|[1-9][0-9]{2,})$/u.test(value.orderVersion);
 // Geo20 requires a complete diversity receipt. Historical plan storage keeps
 // its existing format; the reader separately rejects old signed generations.
 const strictCitations=/-geo(?:[2-9][0-9]|[1-9][0-9]{2,})$/u.test(value.orderVersion);
 if(generated>now+5000||started>now+5000||started<generated-5000||started>=generated+NEWS_READING_PLAN_TTL_MS||expires<=now)return false;
 let end=started+NEWS_READING_PLAN_TTL_MS;
 if((ctx.period??'recent')==='recent'){if(value.day!==null)return false;}
 else {
  const city=ctx.cityId===null?null:findCity(ctx.cityId);
  if(!validNewsDayWindow(value.day,started,city?.timezone??'UTC'))return false;
  end=Math.min(end,Date.parse(value.day.end));
 }
 if(expires!==end)return false;
 const scopes=ctx.neighborhood===undefined?['local','national','international']:['neighborhood','local','national','international'];
 if(!object(value.coverage)||!exact(value.coverage,scopes)||!Object.values(value.coverage).every(entry=>count(entry)))return false;
 const keys=new Set<string>(),stories=new Set<string>(),ids=new Set<string>(),urls=new Set<string>();
 const observedCounts=new Map(categoryKeys.map(key=>[key,0])),primaries=new Map(observedCounts),coverage=new Map(scopes.map(key=>[key,0]));
 let originals=0;
 for(const item of value.groups){
  if(!object(item)||!fields(item,['key','storyKey','basis','primaryCategory','categories','citationKeys','nf','scope','sources'],['catalogCity','eventWitness'])
   ||!text(item.key,240)||!text(item.storyKey,70)||!/^story:[a-f0-9]{64}$/u.test(item.storyKey)||keys.has(item.key)||stories.has(item.storyKey)
   ||!['single','matching-headlines','shared-event'].includes(String(item.basis))||item.primaryCategory!==null&&!isNewsCategoryId(item.primaryCategory)
   ||!Array.isArray(item.categories)||item.categories.length>NEWS_CATEGORIES.length||!item.categories.every((category,index,all)=>isNewsCategoryId(category)&&(index===0||category>all[index-1]))
   ||!validNewsOrderEvidence(item.nf)||!scopes.includes(String(item.scope))||!Array.isArray(item.sources)||item.sources.length<1||item.sources.length>NEWS_READING_PLAN_MAX_SOURCES
   ||(item.basis==='single')!==(item.sources.length===1))return false;
  const sources:NewsReadingPlanSource[]=[];
  for(const entry of item.sources){
   if(!source(entry,started,ctx.cityId)||ids.has(entry.id)||urls.has(entry.url))return false;
   ids.add(entry.id);urls.add(entry.url);sources.push(entry);originals++;
  }
  if(originals>NEWS_READING_PLAN_MAX_SOURCES)return false;
  const primary=sources[0]!,nf=item.nf,ranked=sources.find(entry=>entry.id===nf.sourceId);
  if(item.key!==(primary.kind==='global'?'article:':'local:')+primary.id||!ranked||item.nf.publishedAt!==ranked.publishedAt||item.nf.localReference!==(ranked.kind==='local')
   ||item.primaryCategory!==null&&!item.categories.includes(item.primaryCategory)||item.nf.relevance>=8&&ctx.cityConfirmed!==true)return false;
  if(!Array.isArray(item.citationKeys)||item.citationKeys.length<2||item.citationKeys.length>sources.length*2
   ||!item.citationKeys.every((key,index,all)=>text(key,320)&&(index===0||key>all[index-1])
    &&(key.startsWith('topic:')?((PUBLIC_TOPICS as readonly string[]).includes(key.slice(6))||Object.hasOwn(NEWS_TOPIC_LABELS,key.slice(6))):key.startsWith('publisher:')&&key.length>10&&key.slice(10)===key.slice(10).normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' '))))return false;
  if(strictCitations){
   const publishers=new Set<string>();
   for(const entry of sources){
    const publisher=newsPublisherReference(entry.kind,entry.url,entry.publisher);
    if(!publisher)return false;
    publishers.add('publisher:'+publisher);
   }
   const declared=item.citationKeys.filter(key=>key.startsWith('publisher:'));
   if(declared.length!==publishers.size||declared.length===item.citationKeys.length||declared.some(key=>!publishers.has(key)))return false;
  }
  const catalog=item.catalogCity,witness=item.eventWitness;
  if(catalog!==undefined&&(identityOrder||!legacyPlanCatalogCity(catalog)||!sources.some(entry=>entry.id===catalog.sourceId&&entry.revision===catalog.revision)))return false;
  if(identityOrder&&ctx.geographicHome===true&&sources.length>1&&witness===undefined)return false;
  if(witness!==undefined&&(!identity(witness)||!sources.some(entry=>entry.kind===witness.kind&&entry.id===witness.id&&entry.revision===witness.revision)))return false;
  keys.add(item.key);stories.add(item.storyKey);coverage.set(String(item.scope),(coverage.get(String(item.scope))??0)+1);
  for(const category of item.categories.length?item.categories:['other'])observedCounts.set(category,(observedCounts.get(category)??0)+1);
  const category=item.primaryCategory??item.categories[0]??'other';primaries.set(category,(primaries.get(category)??0)+1);
 }
 const counts=value.counts,coverageCounts=value.coverage,primaryCounts=value.primaryCounts??value.counts;
 if(originals!==value.articleTotal||!object(primaryCounts)||!exact(primaryCounts,categoryKeys)||!Object.values(primaryCounts).every(entry=>count(entry))
  ||categoryKeys.some(key=>observedCounts.get(key)!==counts[key]||primaries.get(key)!==primaryCounts[key])
  ||scopes.some(scope=>coverage.get(scope)!==coverageCounts[scope])||ctx.cityId===null&&value.coverage.local!==0||(ctx.countryCode??findCity(ctx.cityId??'')?.countryCode??null)===null&&value.coverage.national!==0)return false;
 if(ctx.geographicHome===true){if(!packages(value.geographicPackages,value.coverage as unknown as NewsCountryCoverage,value.groups as unknown as readonly NewsReadingPlanGroup[],strictCitations))return false;}
 else if(value.geographicPackages!==undefined)return false;
 try{return Buffer.byteLength(JSON.stringify(value),'utf8')<=NEWS_READING_PLAN_MAX_BYTES;}catch{return false;}
}
/** Textual lexical ordering is required: JSON.stringify(object) moves integer category keys ahead
 * of leading-zero keys even after sorting. This matches the database's history_canonical exactly. */
export function newsReadingPlanDigest(plan:NewsReadingPlan):string {
 const canonical=(value:unknown):string=>{
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(object(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
  const result=JSON.stringify(value);if(result===undefined)throw new Error('NEWS_READING_PLAN_INVALID');return result;
 };
 return createHash('sha256').update(canonical(plan)).digest('hex');
}
/** Ordinary heads in one exact context and corpus adopt the first immutable plan, including its start. */
export function newsReadingPlanScopeDigest(plan:NewsReadingPlan):string {
 return publicSnapshotDigest({epoch:plan.epoch,revision:plan.revision,corpusDigest:plan.corpusDigest,context:plan.context,orderVersion:plan.orderVersion});
}
export function validNewsReadingPlanHandle(value:unknown):value is NewsReadingPlanHandle {
 return object(value)&&exact(value,['id','digest','expiresAt'])&&hash(value.id)&&value.id===value.digest&&stamp(value.expiresAt);
}
import {createHash} from 'node:crypto';
