import {NewsPageService} from '../../.build/src/iceo/news-page.js';
import {newsCitationKeys,newsCoverageTier,geographicPackageSlots} from '../../.build/src/iceo/news-page-contracts.js';
import {publicSnapshotDigest} from '../../.build/src/iceo/refresh-ledger.js';
import {CorpusMemoryStore} from './news-corpus.mjs';

export const KEY='controlled-reading-plan-writer-'.repeat(3);
export function immutableDigest(source){
 if(source.kind==='global'){const {observedAt,...card}=source.card;return publicSnapshotDigest(card);}
 const {checkedAt,validUntil,...article}=source.card.news;
 return publicSnapshotDigest(article);
}
/** Use the real immutable planner; assertions compare its receipt with independently known originals. */
export async function planFixture(origin,{startedAt=Date.parse(origin.generatedAt)+60_000,context={language:'en',cityId:null,countryCode:null,filter:'all',period:'recent',sourceScope:'all'}}={}){
 const store=new CorpusMemoryStore([origin]),service=new NewsPageService(store,KEY,()=>startedAt);
 const query={...context,pageLease:true,cursor:null};await service.read(query);
 const ordered=[...service.orders.values()][0];
 const slots=ordered.geographicPackages?[...geographicPackageSlots(ordered.geographicPackages)]:null;
 return {
  version:'dlkt-news-reading-plan-1',orderVersion:context.geographicHome?'dlkt-home-diversity-20261214-r30-geo8':'dlkt-nf-v2-finite-selection-20261208-r30',
  epoch:origin.epoch,revision:origin.revision,corpusDigest:origin.digest,generatedAt:origin.generatedAt,
  startedAt:new Date(startedAt).toISOString(),expiresAt:new Date(Math.min(startedAt+3_600_000,ordered.day?Date.parse(ordered.day.end):Infinity)).toISOString(),
  context:{...context,pageLease:true,positionLease:true},
  groups:ordered.items.map((group,index)=>({key:group.primary.key,storyKey:group.storyKey,basis:group.basis,primaryCategory:group.primary.category,categories:group.categories,
   citationKeys:newsCitationKeys(group.sources),nf:ordered.orderEvidence.get(group.storyKey),scope:slots?.[index].scope??newsCoverageTier(group.primary,context.countryCode??null),
   ...(ordered.catalogCities?.has(group.storyKey)?{catalogCity:ordered.catalogCities.get(group.storyKey)}:{}),
   ...(ordered.eventWitnesses?.has(group.storyKey)?{eventWitness:(()=>{const source=ordered.eventWitnesses.get(group.storyKey);return {kind:source.kind,id:source.card.id,revision:source.kind==='global'?source.card.contentHash:source.card.news.documentHash};})()}:{}),
   sources:group.sources.map(source=>({kind:source.kind,id:source.card.id,revision:source.kind==='global'?source.card.contentHash:source.card.news.documentHash,
    url:source.card.sourceUrl,publisher:source.card.publisher,publishedAt:source.kind==='global'?source.card.date:source.card.news.publishedAt,
    observedAt:source.kind==='global'?source.card.observedAt:source.card.checkedAt,
    expiresAt:new Date(source.kind==='global'?Math.min(Date.parse(source.card.observedAt)+3_600_000,Date.parse(source.card.date)+86_400_000):Math.min(Date.parse(source.card.validTo),Date.parse(source.card.news.publishedAt)+259_200_001)).toISOString(),
    immutableDigest:immutableDigest(source)}))})),
  counts:ordered.counts,...(ordered.primaryCounts?{primaryCounts:ordered.primaryCounts}:{}),coverage:ordered.coverage,
  ...(ordered.geographicPackages?{geographicPackages:ordered.geographicPackages}:{}),articleTotal:ordered.articleTotal,day:ordered.day
 };
}
