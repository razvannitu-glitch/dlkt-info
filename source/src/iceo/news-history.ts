import {createHash} from 'node:crypto';
import {findCity} from '../local/cities.js';
import {newsFeed,newsSourceForUrl} from '../local/news-policy.js';
import {newsCard} from '../local/service.js';
import {newsDayWindow,newsPublishedInDay,type NewsDayWindow} from './news-day.js';
import {validNewsCorpusEpoch} from './news-corpus-store.js';
import {publicSnapshotDigest} from './refresh-ledger.js';
import {ICEO_SOURCES} from './registry.js';
import {sourceLanguage,publisherForNewsUrl,canonicalNewsUrl} from './news-sources.js';
import {safeLink} from './source-links.js';
import {newsCategory,isNewsCategoryId,type NewsCategoryId} from './news-taxonomy.js';

/** Seven completed calendar days, plus Today in the unchanged live reader. */
export const HISTORY_DAYS=7;
const DAY=86_400_000;
// Bound physical retention independently of reader timezone, allowing DST and
// the current partial day. Only seven completed local dates are visible.
export const HISTORY_RETENTION_MS=9*DAY;
const MAX_RECORDS=45_000,MAX_GRANTS=2_000,MAX_BATCH=5_000;
const HASH=/^[a-f0-9]{64}$/u;
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value:Record<string,unknown>,keys:readonly string[]):boolean=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max&&value.trim().length>0&&!/[\u0000-\u001f\u007f-\u009f\p{Surrogate}]/u.test(value);
const identifier=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/u.test(value);
const stamp=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
const iso=(value:number):string=>new Date(value).toISOString();
const hash=(value:string):string=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const isHash=(value:unknown):value is string=>typeof value==='string'&&HASH.test(value);
const lexical=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const clock=(value:number):boolean=>Number.isSafeInteger(value)&&Math.abs(value)<8_000_000_000_000_000;
function https(value:unknown):URL|null{
 if(typeof value!=='string'||value.length>3000||/[\u0000-\u0020\u007f\\]/u.test(value))return null;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&u.href===value?u:null;}catch{return null;}
}

export function historicalNewsDays(now:number,timeZone='UTC'):readonly NewsDayWindow[]{
 if(!clock(now))throw Error('NEWS_HISTORY_CLOCK_INVALID');
 let day=newsDayWindow(now,timeZone);
 const days:NewsDayWindow[]=[];
 for(let i=0;i<HISTORY_DAYS;i++){
  day=newsDayWindow(Date.parse(day.start)-1,timeZone);days.push(day);
 }
 return Object.freeze(days);
}
export function historicalNewsDay(date:unknown,now:number,timeZone='UTC'):NewsDayWindow|null{
 if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/u.test(date))return null;
 return historicalNewsDays(now,timeZone).find(day=>day.date===date)??null;
}

/** Trusted editorial decisions, not a licence inferred from discovery, RSS or a publisher domain.
 * No general-purpose public input accepts these records. Review evidence is kept server-side. */
export interface HistoryRightsGrant{
 readonly id:string;
 readonly revision:number;
 readonly kind:'global'|'local';
 readonly publisher:string;
 readonly origin:string;
 readonly pathPrefix:string;
 readonly sourceIds:readonly string[];
 readonly evidenceUrl:string;
 readonly reviewedAt:string;
 readonly expiresAt:string;
 readonly retentionApproved:true;
 readonly commercialHistoricalDisplayApproved:true;
 readonly fields:'original-title-link-metadata';
}
/** Pilot only: the publisher's media reuse policy permits credited reuse at no cost.
 * Original government reporting from the registered news feed, not Features,
 * photos, third-party excerpts, article bodies, or unreviewed sources. */
export const HISTORY_RIGHTS_GRANTS:readonly HistoryRightsGrant[]=Object.freeze([
 Object.freeze({...{"id":"sanews-first-party-titles-20261129","revision":1,"kind":"global","publisher":"SAnews","origin":"https://www.sanews.gov.za","pathPrefix":"/south-africa/","sourceIds":["sanews"],"evidenceUrl":"https://www.sanews.gov.za/content/user-policy","reviewedAt":"2026-11-29T22:16:09.528Z","expiresAt":"2026-12-29T22:16:09.528Z","retentionApproved":true,"commercialHistoricalDisplayApproved":true,"fields":"original-title-link-metadata"} as const,sourceIds:Object.freeze(['sanews'])}),
]);

export interface HistoricalNewsPayload{
 readonly kind:'global'|'local';
 readonly id:string;
 readonly originalRevision:string;
 readonly title:string;
 readonly publisher:string;
 readonly sourceUrl:string;
 readonly sourceIds:readonly string[];
 readonly publishedAt:string;
 readonly sourceCheckedAt:string;
 readonly sourceEditionLanguage:string|null;
 readonly cityId:string|null;
 readonly category:NewsCategoryId|null;
 readonly attribution:string;
 readonly byline:string|null;
 readonly licenseUrl:string|null;
}
export interface HistoricalNewsRecord{
 readonly version:'dlkt-news-history-1';
 readonly original:HistoricalNewsPayload;
 readonly epoch:string;
 readonly epochRevision:number;
 readonly epochDigest:string;
 readonly capturedAt:string;
 readonly expiresAt:string;
 readonly grantId:string;
 readonly grantDigest:string;
 readonly digest:string;
}
export interface HistoryCapture{
 readonly epoch:string;
 readonly revision:number;
 readonly epochDigest:string;
 readonly capturedAt:string;
 readonly considered:number;
 readonly admitted:number;
 readonly omitted:number;
 readonly records:readonly HistoricalNewsRecord[];
}
const payloadKeys=['kind','id','originalRevision','title','publisher','sourceUrl','sourceIds','publishedAt','sourceCheckedAt','sourceEditionLanguage','cityId','category','attribution','byline','licenseUrl'];
const recordKeys=['version','original','epoch','epochRevision','epochDigest','capturedAt','expiresAt','grantId','grantDigest','digest'];
const grantKeys=['id','revision','kind','publisher','origin','pathPrefix','sourceIds','evidenceUrl','reviewedAt','expiresAt','retentionApproved','commercialHistoricalDisplayApproved','fields'];
function validIds(value:unknown):value is readonly string[]{
 return Array.isArray(value)&&value.length>=1&&value.length<=8&&value.every(id=>identifier(id)&&id.length<=80)&&new Set(value).size===value.length;
}
function validGrant(value:unknown):value is HistoryRightsGrant{
 if(!object(value)||!exact(value,grantKeys)||!identifier(value.id)||typeof value.revision!=='number'||!Number.isSafeInteger(value.revision)||value.revision<1
  ||!['global','local'].includes(String(value.kind))||!text(value.publisher,300)||typeof value.origin!=='string'
  ||typeof value.pathPrefix!=='string'||value.pathPrefix.length>1000||!/^\/(?:[A-Za-z0-9._~-]+\/)*$/u.test(value.pathPrefix)
  ||value.pathPrefix.split('/').some(part=>part==='.'||part==='..')||!validIds(value.sourceIds)
  ||!https(value.evidenceUrl)||!stamp(value.reviewedAt)||!stamp(value.expiresAt)||Date.parse(value.expiresAt)<=Date.parse(value.reviewedAt)
  ||value.retentionApproved!==true||value.commercialHistoricalDisplayApproved!==true||value.fields!=='original-title-link-metadata')return false;
 const origin=https(value.origin+'/');
 return origin!==null&&origin.origin===value.origin&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(origin.hostname);
}
function validPayload(value:unknown):value is HistoricalNewsPayload{
 if(!object(value)||!exact(value,payloadKeys)||!['global','local'].includes(String(value.kind))||!identifier(value.id)||!isHash(value.originalRevision)
  ||!text(value.title,4000)||!text(value.publisher,300)||!https(value.sourceUrl)||!validIds(value.sourceIds)||!stamp(value.publishedAt)||!stamp(value.sourceCheckedAt)
  ||(value.sourceEditionLanguage!==null&&!text(value.sourceEditionLanguage,35))||(value.category!==null&&!isNewsCategoryId(value.category))
  ||!text(value.attribution,4000)||(value.byline!==null&&!text(value.byline,600))||(value.licenseUrl!==null&&!https(value.licenseUrl))
  ||(value.byline===null)!==(value.licenseUrl===null))return false;
 if(value.kind==='global'){
  if(value.cityId!==null||safeLink(value.sourceUrl)!==value.sourceUrl||value.id!==hash(value.sourceUrl as string).slice(0,24)
   ||value.sourceEditionLanguage!==sourceLanguage({sourceUrl:value.sourceUrl as string,sourceIds:value.sourceIds}))return false;
  return value.sourceIds.every(id=>{
   const source=ICEO_SOURCES.find(entry=>entry.id===id);
   if(!source)return false;
   if(source.adapter==='news-index')return canonicalNewsUrl(value.sourceUrl as string)===value.sourceUrl&&publisherForNewsUrl(value.sourceUrl as string)?.label===value.publisher;
   const url=https(value.sourceUrl);
   return source.publisher===value.publisher&&url!==null&&(source.adapter==='ecb-rss'?url.origin==='https://www.ecb.europa.eu':source.adapter==='reviewed-feed'&&source.feed!==undefined&&source.feed.articleOrigins.includes(url.origin)&&source.feed.articlePaths.some(prefix=>url.pathname.startsWith(prefix)));
  });
 }
 const local=newsSourceForUrl(value.sourceUrl),city=typeof value.cityId==='string'?findCity(value.cityId):null;
 return local!==undefined&&city!==null&&local.cityId===city.id&&local.publisher===value.publisher
  &&value.sourceIds.length===1&&value.sourceIds[0]===local.id&&value.sourceEditionLanguage===local.language
  &&value.id==='local-news:'+city.id+':'+local.id+':'+createHash('sha256').update(value.sourceUrl as string).digest('hex').slice(0,24)
  &&value.attribution===local.attribution&&(value.licenseUrl??undefined)===local.licenseUrl;
}
function sourceRightsEnd(original:HistoricalNewsPayload):number{
 const dates=original.sourceIds.map(id=>original.kind==='global'?ICEO_SOURCES.find(entry=>entry.id===id)?.rightsReviewBy:newsFeed(id)?.rightsReviewBy);
 if(dates.some(date=>date===undefined||!/^\d{4}-\d\d-\d\d$/u.test(date)))return NaN;
 return Math.min(...dates.map(date=>Date.parse(date+'T00:00:00.000Z')+DAY));
}
function registry(grants:readonly HistoryRightsGrant[]):readonly HistoryRightsGrant[]{
 if(!Array.isArray(grants)||grants.length>MAX_GRANTS||!grants.every(validGrant)||new Set(grants.map(grant=>grant.id)).size!==grants.length)throw Error('NEWS_HISTORY_RIGHTS_INVALID');
 return grants;
}
/** Do not scan or advance archive receipts when no approved source is active. */
export function activeHistoryRights(now:number,grants:readonly HistoryRightsGrant[]=HISTORY_RIGHTS_GRANTS):readonly HistoryRightsGrant[]{
 if(!clock(now))throw Error('NEWS_HISTORY_CLOCK_INVALID');
 return Object.freeze(registry(grants).filter(grant=>Date.parse(grant.reviewedAt)<=now&&now<Date.parse(grant.expiresAt)
  &&grant.sourceIds.every(id=>{
   const cutoff=grant.kind==='global'?ICEO_SOURCES.find(source=>source.id===id)?.rightsReviewBy:newsFeed(id)?.rightsReviewBy;
   return cutoff!==undefined&&/^\\d{4}-\\d\\d-\\d\\d$/u.test(cutoff)&&now<Date.parse(cutoff+'T00:00:00.000Z')+DAY;
  })));
}
function matchingGrant(original:HistoricalNewsPayload,grants:readonly HistoryRightsGrant[],now:number):HistoryRightsGrant|null{
 const url=https(original.sourceUrl);if(!url)return null;
 const matches=grants.filter(grant=>grant.kind===original.kind&&grant.publisher===original.publisher&&grant.origin===url.origin&&url.pathname.startsWith(grant.pathPrefix)
  &&original.sourceIds.every(id=>grant.sourceIds.includes(id))&&Date.parse(grant.reviewedAt)<=now&&now<Date.parse(grant.expiresAt));
 return matches.length===1?matches[0]??null:null;
}
function expires(original:HistoricalNewsPayload,grant:HistoryRightsGrant):number{
 return Math.min(Date.parse(original.publishedAt)+HISTORY_RETENTION_MS,Date.parse(grant.expiresAt),sourceRightsEnd(original));
}
function immutableOriginal(original:HistoricalNewsPayload):HistoricalNewsPayload{return Object.freeze({...original,sourceIds:Object.freeze([...original.sourceIds])});}

/** Capture only an already committed, authenticated server-owned corpus epoch.
 * The caller must obtain it from NewsCorpusStore.read(), not from request input.
 * The live epoch's expiry is not extended. No summaries, bodies or account data are retained. */
export function captureNewsHistory(epoch:unknown,now:number,grants:readonly HistoryRightsGrant[]=HISTORY_RIGHTS_GRANTS):HistoryCapture{
 if(!clock(now)||!validNewsCorpusEpoch(epoch,now)||Date.parse(epoch.publishedAt)>now)throw Error('NEWS_HISTORY_EPOCH_INVALID');
 const approved=registry(grants),capturedAt=iso(now),records:HistoricalNewsRecord[]=[];
 let considered=0;
 const admit=(payload:HistoricalNewsPayload):void=>{
  considered++;
  if(!validPayload(payload)||Date.parse(payload.publishedAt)>now||Date.parse(payload.sourceCheckedAt)>now)return;
  const original=immutableOriginal(payload),grant=matchingGrant(original,approved,now);
  if(!grant)return;
  const end=expires(original,grant);if(!Number.isFinite(end)||end<=now)return;
  const record={version:'dlkt-news-history-1' as const,original,epoch:epoch.epoch,epochRevision:epoch.revision,epochDigest:epoch.digest,
   capturedAt,expiresAt:iso(end),grantId:grant.id,grantDigest:publicSnapshotDigest(grant)};
  records.push(Object.freeze({...record,digest:publicSnapshotDigest(record)}));
 };
 for(const card of epoch.corpus.cards)admit({kind:'global',id:card.id,originalRevision:card.contentHash,title:card.title,publisher:card.publisher,
  sourceUrl:card.sourceUrl,sourceIds:card.sourceIds,publishedAt:card.date,sourceCheckedAt:card.observedAt,sourceEditionLanguage:sourceLanguage(card),
  cityId:null,category:newsCategory(card),attribution:card.attribution,byline:card.byline??null,licenseUrl:card.licenseUrl??null});
 for(const entry of epoch.corpus.local)for(const article of entry.snapshot.articles){
  const source=newsFeed(article.sourceId);
  admit({kind:'local',id:article.id,originalRevision:article.documentHash,title:article.title,publisher:article.publisher,
   sourceUrl:article.url,sourceIds:[article.sourceId],publishedAt:article.publishedAt,sourceCheckedAt:article.checkedAt,sourceEditionLanguage:source?.language??null,
   cityId:entry.city.id,category:newsCategory(newsCard(article,entry.city)),attribution:article.attribution,byline:article.byline??null,licenseUrl:article.licenseUrl??null});
 }
 if(considered>MAX_BATCH)throw Error('NEWS_HISTORY_BATCH_INVALID');
 return Object.freeze({epoch:epoch.epoch,revision:epoch.revision,epochDigest:epoch.digest,capturedAt,considered,admitted:records.length,
  omitted:considered-records.length,records:Object.freeze(records)});
}

/** A stored projection has an integrity digest, not a signature. Only authenticated
 * private storage may supply records. Current grant/registry revalidation is mandatory. */
function eligibleRecord(value:unknown,now:number,grants:readonly HistoryRightsGrant[]):value is HistoricalNewsRecord{
 if(!object(value)||!exact(value,recordKeys)||value.version!=='dlkt-news-history-1'||!validPayload(value.original)
  ||typeof value.epoch!=='string'||!/^[1-9]\d{0,15}$/u.test(value.epoch)||!Number.isSafeInteger(Number(value.epoch))
  ||typeof value.epochRevision!=='number'||!Number.isSafeInteger(value.epochRevision)||value.epochRevision<1
  ||!isHash(value.epochDigest)||!stamp(value.capturedAt)||!stamp(value.expiresAt)||!identifier(value.grantId)||!isHash(value.grantDigest)||!isHash(value.digest))return false;
 const original=value.original,captured=Date.parse(value.capturedAt),end=Date.parse(value.expiresAt);
 if(captured>now||end<=now||end<=captured||Date.parse(original.publishedAt)>captured||Date.parse(original.sourceCheckedAt)>captured)return false;
 const grant=matchingGrant(original,grants,now);
 if(!grant||grant.id!==value.grantId||publicSnapshotDigest(grant)!==value.grantDigest||Date.parse(grant.reviewedAt)>captured||end!==expires(original,grant))return false;
 const {digest,...payload}=value;
 return digest===publicSnapshotDigest(payload);
}
export interface HistoricalEdition{
 readonly version:'dlkt-news-history-edition-1';
 readonly day:NewsDayWindow;
 readonly cityId:string|null;
 readonly status:'partial'|'unavailable';
 readonly records:readonly HistoricalNewsPayload[];
}
/** Input is a bounded set from private history storage, not a public query body.
 * Resolve latest captured revisions before day selection; conflicting latest
 * records are omitted. Absence of retained records is never evidence of no news. */
export function selectHistoricalEdition(records:readonly unknown[],date:unknown,now:number,cityId:string|null,grants:readonly HistoryRightsGrant[]=HISTORY_RIGHTS_GRANTS):HistoricalEdition{
 if(!clock(now)||!Array.isArray(records)||records.length>MAX_RECORDS)throw Error('NEWS_HISTORY_INPUT_INVALID');
 const city=cityId===null?null:findCity(cityId);
 if(cityId!==null&&city===null)throw Error('NEWS_HISTORY_CITY_INVALID');
 const day=historicalNewsDay(date,now,city?.timezone??'UTC');
 if(!day)throw Error('NEWS_HISTORY_DATE_INVALID');
 const approved=registry(grants),latest=new Map<string,HistoricalNewsRecord>(),conflicts=new Set<string>();
 for(const record of records){
  if(!eligibleRecord(record,now,approved))continue;
  if(record.original.cityId!==null&&record.original.cityId!==cityId)continue;
  // Global and local copies of the same original are deduplicated.
  const key=record.original.sourceUrl,prior=latest.get(key);
  if(!prior||record.epochRevision>prior.epochRevision){
   latest.set(key,record);conflicts.delete(key);
  }else if(record.epochRevision===prior.epochRevision&&publicSnapshotDigest(record.original)!==publicSnapshotDigest(prior.original))conflicts.add(key);
 }
 const selected=[...latest.entries()].filter(([key,record])=>!conflicts.has(key)&&newsPublishedInDay(record.original.publishedAt,day))
  .map(([,record])=>immutableOriginal(record.original)).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||lexical(a.sourceUrl,b.sourceUrl));
 return Object.freeze({version:'dlkt-news-history-edition-1',day,cityId,status:selected.length?'partial':'unavailable',records:Object.freeze(selected)});
}
