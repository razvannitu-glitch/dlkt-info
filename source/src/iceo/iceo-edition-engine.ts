import {eventCityProof} from '../local/cities.js';
import type {City} from '../local/contracts.js';
import {resolveSourceGeography,type NewsCatalogCity} from './news-event-geography.js';
import {NEWS_GEOGRAPHIC_SCOPES,newsCitationKeys,newsSelectionIdentity,
 type NewsPageOriginal,type NewsStorySource,type NewsCountryCoverage} from './news-page-contracts.js';
import {compareNewsOrderPriority,compareNewsOrderStable,type NewsOrderEvidence} from './news-order-evidence.js';
import {groupNewsStories,type NewsStoryGroup} from './news-story.js';
import {selectFiniteNewsEdition} from './news-edition-order.js';
import {planGeographicEdition,prepareAreaQueues} from './news-geographic-edition.js';
import {NEWS_CATEGORIES} from './news-taxonomy.js';

type Area=keyof NewsCountryCoverage;
interface Context {
 readonly city:City|null;
 readonly country:string|null;
 readonly neighborhood:string|undefined;
 readonly view:'home'|'explore';
 readonly finite:boolean;
 readonly legacyFinite:boolean;
}
type Proof=ReturnType<typeof resolveSourceGeography>&{readonly source:NewsStorySource};
type Candidate={readonly story:NewsStoryGroup;readonly proof:Proof;readonly evidence:NewsOrderEvidence;readonly references:readonly string[]};
const level=(scope:Area)=>NEWS_GEOGRAPHIC_SCOPES.indexOf(scope);
const lexical=(a:string,b:string)=>a===b?0:a<b?-1:1;
const priority=(a:Candidate,b:Candidate)=>compareNewsOrderPriority(a.evidence,b.evidence);
const stable=(a:Candidate,b:Candidate)=>compareNewsOrderStable(a.evidence,b.evidence)||lexical(a.story.storyKey,b.story.storyKey);
export const primaryCategory=(story:NewsStoryGroup)=>story.primary.category??story.categories[0]??'other';

/** The same decision is used during creation and signed continuation.
 * A location must be proved by an original in this event, never by the UI. */
export function groupEventGeography(sources:readonly NewsStorySource[],city:City|null,country:string|null,neighborhood?:string):Proof {
 let chosen:Proof|undefined;
 for(const source of sources){
  const next=resolveSourceGeography(source,city,country,neighborhood,eventCityProof);
  if(!chosen||level(next.tier)<level(chosen.tier))chosen={source,...next};
 }
 if(!chosen)throw Error('ICEO_MISSING_ORIGINAL');
 return chosen;
}

function categoryCounts(items:readonly NewsStoryGroup[]){
 const counts:Record<string,number>={other:0};
 for(const entry of NEWS_CATEGORIES)counts[entry.id]=0;
 const primaryCounts={...counts};
 for(const item of items){
  const main=primaryCategory(item);
  primaryCounts[main]=(primaryCounts[main]??0)+1;
  for(const facet of item.categories.length?item.categories:['other'])counts[facet]=(counts[facet]??0)+1;
 }
 const different=Object.keys(counts).some(id=>counts[id]!==primaryCounts[id]);
 return {counts:Object.freeze(counts),...(different?{primaryCounts:Object.freeze(primaryCounts)}:{})};
}
export {categoryCounts};

/** The input contains only eligible, verified originals. Language is deliberately
 * absent: changing the presentation cannot select a different event, source
 * or order. The legacy transport is outside this engine. */
export function buildGeographicEdition(originals:readonly NewsPageOriginal[],ctx:Context,evidenceFor:(source:NewsStorySource)=>NewsOrderEvidence){
 const ordered=[...originals].sort((a,b)=>{
  const left=evidenceFor(a),right=evidenceFor(b);
  return compareNewsOrderPriority(left,right)||compareNewsOrderStable(left,right)||lexical(a.key,b.key);
 });
 const target=ctx.city?'local':ctx.country?'national':'international';
 const eligible:Candidate[]=[];
 for(const story of groupNewsStories(ordered,true)){
  const proof=groupEventGeography(story.sources,ctx.city,ctx.country,ctx.neighborhood);
  if(ctx.view==='explore'&&proof.tier!==target)continue;
  const references=newsCitationKeys(story.sources);
  if(!references)throw Error('ICEO_MISSING_CITATIONS');
  let evidence=evidenceFor(proof.source);
  for(const source of story.sources){
   const next=evidenceFor(source);
   if((compareNewsOrderPriority(next,evidence)||compareNewsOrderStable(next,evidence))<0)evidence=next;
  }
  eligible.push({story,proof,evidence,references});
 }
 // Home diversity is decided once, at package creation. A global preliminary
 // balancing pass must not move domestic news behind unrelated world stories.
 const selected=ctx.finite?selectFiniteNewsEdition(eligible,{
  identity:({story,references})=>newsSelectionIdentity(story.primary,story.storyKey,
   ctx.legacyFinite?[...references,'legacy-category:'+(story.primary.category??'other')]:references,
   story.primary.category??story.categories[0]??null),
  comparePriority:(a,b)=>level(a.proof.tier)-level(b.proof.tier)||priority(a,b),compareStable:stable,
 }):eligible.sort((a,b)=>priority(a,b)||stable(a,b));
 const eventWitnesses=new Map<string,NewsStorySource>();
 const catalogCities=new Map<string,NewsCatalogCity>();
 const orderEvidence=new Map<string,NewsOrderEvidence>();
 const plan=planGeographicEdition(prepareAreaQueues(selected.map(({story,proof,evidence,references})=>{
  const key=story.storyKey;
  if(story.sources.length>1||proof.witness)eventWitnesses.set(key,proof.source);
  if(proof.witness)catalogCities.set(key,proof.witness);
  orderEvidence.set(key,evidence);
  return {key,scope:proof.tier,category:primaryCategory(story),citationKeys:references,item:story};
 })),ctx.neighborhood!==undefined);
 return {...plan,...categoryCounts(plan.items),eventWitnesses,catalogCities,orderEvidence};
}
