import {createHash} from 'node:crypto';
import {groupStories,normalizeStoryText,romanianIncidentRecord,romanianLocalIncidentRecord,romanianIncidentThreadKey,resolvedRomanianIncidentKeys,printedLocalIncidentPlace,type RomanianIncidentRecord} from './story-grouping.js';
import type {NewsPageOriginal,NewsStorySource} from './news-page-contracts.js';

import type {NewsCategoryId} from './news-taxonomy.js';

export interface NewsStoryGroup {
 readonly categories:readonly NewsCategoryId[];
 readonly primary:NewsPageOriginal;
 readonly storyKey:string;
 readonly basis:'single'|'matching-headlines'|'shared-event';
 readonly sources:readonly NewsStorySource[];
}
type Bucket={primary:NewsPageOriginal;thread:string;basis:NewsStoryGroup['basis'];members:NewsPageOriginal[];readonly hasGlobal:boolean};
const normalized=normalizeStoryText;
const lexical=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const published=(item:NewsPageOriginal):string=>item.kind==='global'?item.card.date:item.card.news!.publishedAt;
const summary=(item:NewsPageOriginal):string=>item.kind==='global'?item.card.summary??'':item.card.news!.summary??'';
const source=(item:NewsPageOriginal):NewsStorySource=>item.kind==='global'?{kind:'global',card:item.card}:{kind:'local',card:item.card};
function headline(item:NewsPageOriginal):string|null {
 const title=normalized(item.card.title),words=title.match(/[\p{L}\p{N}]+/gu)??[],time=Date.parse(published(item));
 if(title.length<55||words.length<8||new Set(words.filter(word=>word.length>2)).size<7||!Number.isFinite(time))return null;
 return JSON.stringify([title,Math.floor(time/172800000)]);
}
function compatibleSummary(a:NewsPageOriginal,b:NewsPageOriginal,ambiguous:boolean):boolean {
 const left=normalized(summary(a)),right=normalized(summary(b));
 return left&&right?left===right:!ambiguous;
}
function printedLocalPlace(item:Extract<NewsPageOriginal,{kind:'local'}>):boolean {
 return printedLocalIncidentPlace(item.card.title,item.card.news!.geoAnchors);
}
/**
 * Presentation groups preserve checked originals. The existing engine groups an
 * explicitly identified event, never a consensus claim. Local cross-origin
 * matching accepts only a reviewed explicit incident thread or an identical informative
 * headline with compatible excerpts. Crossing into global reporting needs a printed
 * place. Missing incident details resolve only to one complete identity in a fixed window.
 */
export function groupNewsStories(items:readonly NewsPageOriginal[],preferLocalEvidence=false):readonly NewsStoryGroup[] {
 if(!Array.isArray(items)||items.length>5000)throw Error('NEWS_STORY_INPUT_INVALID');
 const positions=new Map(items.map((item,index)=>[item.key,index]));
 const global=items.filter((item):item is Extract<NewsPageOriginal,{kind:'global'}>=>item.kind==='global');
 const globals=new Map(global.map(item=>[item.card.id,item]));
 const buckets:Bucket[]=[],urls=new Map<string,Bucket>(),retained=new Set<string>();
 const globalUrls=new Set(global.map(item=>item.card.sourceUrl));
 const locals=items.filter((item):item is Extract<NewsPageOriginal,{kind:'local'}>=>item.kind==='local'&&item.card.kind==='local-news'&&item.card.news!==undefined);
 const idVariants=new Map<string,Set<string>>(),urlVariants=new Map<string,Set<string>>();
 const add=(map:Map<string,Set<string>>,key:string,value:string):void=>{const values=map.get(key)??new Set<string>();values.add(value);map.set(key,values);};
 for(const item of locals){
  const signature=JSON.stringify([item.card.sourceUrl,item.card.title,item.card.publisher,published(item),summary(item),item.card.news!.cityId]);
  add(idVariants,item.card.id,signature);add(urlVariants,item.card.sourceUrl,signature);
 }
 const uniqueLocal=new Map<string,Extract<NewsPageOriginal,{kind:'local'}>>();
 const canonicalLocalCopies=new Map<string,Extract<NewsPageOriginal,{kind:'local'}>>();
 for(const item of locals){
  if(idVariants.get(item.card.id)?.size!==1||urlVariants.get(item.card.sourceUrl)?.size!==1)continue;
  const hasGlobal=globalUrls.has(item.card.sourceUrl);if(hasGlobal&&!preferLocalEvidence)continue;
  const originals=hasGlobal?canonicalLocalCopies:uniqueLocal,prior=originals.get(item.card.sourceUrl);
  if(!prior||Date.parse(item.card.checkedAt)>Date.parse(prior.card.checkedAt)||item.card.checkedAt===prior.card.checkedAt&&lexical(item.card.id,prior.card.id)<0)originals.set(item.card.sourceUrl,item);
 }
 // Duplicate URLs cannot create grouping candidates or resurrect a rejected global original.
 // Only a printed local place can contribute a complete target to cross-origin inference.
 const incidentLocals:readonly RomanianIncidentRecord[]=[...uniqueLocal.values()].filter(printedLocalPlace).map(item=>romanianLocalIncidentRecord(item.card.news!));
 for(const group of groupStories(global.map(item=>item.card),(a,b)=>(positions.get('article:'+a.id)??5000)-(positions.get('article:'+b.id)??5000),incidentLocals)){
  const members=[group.card,...group.related].flatMap(card=>{const item=globals.get(card.id);return item?[{...item,card}]:[];});
  const primary=members[0];if(!primary)continue;
  const bucket:Bucket={primary,thread:group.key,basis:group.basis,members,hasGlobal:true};buckets.push(bucket);
  for(const member of members){urls.set(member.card.sourceUrl,bucket);retained.add(member.card.id);}
 }
 // A missing excerpt must not bridge different event details under one
 // informative headline. Index the complete, retained originals before any
 // local attachment, so a later incompatible excerpt cannot be hidden by
 // iteration order or by an earlier excerpt-less match.
 const headlineExcerpts=new Map<string,Set<string>>();
 const indexExcerpt=(item:NewsPageOriginal):void=>{
  const fingerprint=headline(item),excerpt=normalized(summary(item));
  if(fingerprint!==null&&excerpt)add(headlineExcerpts,fingerprint,excerpt);
 };
 for(const bucket of buckets)for(const member of bucket.members)indexExcerpt(member);
 for(const item of uniqueLocal.values())if(printedLocalPlace(item))indexExcerpt(item);
 const incidentKeys=resolvedRomanianIncidentKeys([
  ...global.filter(item=>retained.has(item.card.id)).map(item=>romanianIncidentRecord(item.card)),...incidentLocals,
 ]);
 const incidentLocalCities=new Map<string,Set<string>>();
 for(const item of uniqueLocal.values()){
  const incident=incidentKeys.get('local:'+item.card.id);if(incident===undefined)continue;
  const cities=incidentLocalCities.get(incident)??new Set<string>();cities.add(item.card.news!.cityId);incidentLocalCities.set(incident,cities);
 }
 for(const item of [...uniqueLocal.values()].sort((a,b)=>(positions.get(a.key)??5000)-(positions.get(b.key)??5000)||lexical(a.key,b.key))){
  // The original URL is already represented: keep one source link and the
  // directly checked global original, without rewriting either stored record.
  if(urls.has(item.card.sourceUrl))continue;
  const fingerprint=headline(item),incident=incidentKeys.get('local:'+item.card.id);
  const ambiguousExcerpt=fingerprint!==null&&(headlineExcerpts.get(fingerprint)?.size??0)>1;
  const localIncident=incident!==undefined&&(incidentLocalCities.get(incident)?.size??0)>1?JSON.stringify(['local-incident-city',incident,item.card.news!.cityId]):incident;
  const candidates=incident!==undefined?buckets.filter(bucket=>(bucket.thread===incident||bucket.thread===localIncident)&&(bucket.hasGlobal
   ?printedLocalPlace(item):bucket.members.every(member=>member.kind==='local'&&member.card.news!.cityId===item.card.news!.cityId)))
   :fingerprint===null?[]:buckets.filter(bucket=>bucket.hasGlobal
   ?printedLocalPlace(item)&&bucket.members.some(member=>member.kind==='global'&&headline(member)===fingerprint&&compatibleSummary(member,item,ambiguousExcerpt))
   :bucket.members.every(member=>member.kind==='local'&&member.card.news!.cityId===item.card.news!.cityId&&headline(member)===fingerprint&&normalized(summary(member))===normalized(summary(item))));
  if(candidates.length===1){
   const bucket=candidates[0]!;bucket.members.push(item);
   if(incident!==undefined){
    bucket.basis='shared-event';
    const primary=bucket.primary,primaryIncident=primary.kind==='global'?romanianIncidentThreadKey(romanianIncidentRecord(primary.card))
     :romanianIncidentThreadKey(romanianLocalIncidentRecord(primary.card.news!));
    const localComplete=romanianIncidentThreadKey(romanianLocalIncidentRecord(item.card.news!));
    // A verified local worksite report keeps the shared event in its city tier. Other incidents retain their explicit identity.
    const localWorksite=primary.kind==='global'&&incident.startsWith('worksite:');
    if((primaryIncident!==incident&&localComplete===incident)||localWorksite){bucket.primary=item;bucket.members=[item,...bucket.members.filter(member=>member!==item)];}
   }else if(bucket.basis==='single')bucket.basis='matching-headlines';
   urls.set(item.card.sourceUrl,bucket);
  }else{
   // Ambiguous matches stay separate; no similarity chain joins two groups.
   const thread=localIncident??(fingerprint===null?JSON.stringify(['local-record',item.card.sourceUrl]):JSON.stringify(['local-headline',item.card.news!.cityId,fingerprint,normalized(summary(item)),...(candidates.length>1?[item.card.sourceUrl]:[])]));
   const bucket:Bucket={primary:item,thread,basis:'single',members:[item],hasGlobal:false};buckets.push(bucket);urls.set(item.card.sourceUrl,bucket);
  }
 }
 // In the geographic edition a checked city-feed copy can witness an existing
 // canonical original. Retain one URL, the event identity and the category proof.
 const geographicOriginal=(item:NewsPageOriginal):NewsPageOriginal=>{
  if(!preferLocalEvidence||item.kind!=='global')return item;
  const local=canonicalLocalCopies.get(item.card.sourceUrl);
  if(!local||local.category!==item.category||normalized(local.card.title)!==normalized(item.card.title)
    ||Date.parse(published(local))!==Date.parse(published(item)))return item;
  return local;
 };
 return Object.freeze(buckets.map(bucket=>Object.freeze({
  categories:Object.freeze([...new Set(bucket.members.flatMap(member=>member.category===null?[]:[member.category]))].sort()),
  primary:geographicOriginal(bucket.primary),storyKey:'story:'+createHash('sha256').update(bucket.thread).digest('hex'),
  basis:bucket.members.length>1?bucket.basis:'single' as const,
  sources:Object.freeze(bucket.members.map(member=>source(geographicOriginal(member)))),
 })).sort((a,b)=>(positions.get(a.primary.key)??5000)-(positions.get(b.primary.key)??5000)||lexical(a.storyKey,b.storyKey)));
}
