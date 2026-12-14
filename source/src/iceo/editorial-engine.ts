import type {EvidenceCard,IceoSnapshot,SourceResult} from './contracts.js';
import {ICEO_SOURCES} from './registry.js';
import {iceoEngine,reconcile,fitPublicSnapshot} from './engine.js';
import {discoverNewsWithDiagnostics,mergeNewsCandidates,type NewsCandidate} from './news-discovery.js';
import type {NewsDiagnostics} from './news-diagnostics.js';
import {createNewsCandidateStore} from './news-store.js';
import {newsBackoffFetch} from './news-backoff.js';
import {NEWS_CORPUS_MAX_AGE_MS,buildNewsCorpus,collectCorpusLocalNews,type NewsCorpus,type NewsCorpusLocal,type NewsCorpusEpoch} from './news-corpus.js';
import {createNewsCorpusStore,NewsCorpusStoreError} from './news-corpus-store.js';

export interface EditorialCollection {readonly snapshot:IceoSnapshot;readonly corpus:NewsCorpus;readonly diagnostics:NewsDiagnostics}
interface EditorialData {readonly full:IceoSnapshot;readonly diagnostics:NewsDiagnostics}

function candidateObservationSignature(candidate:NewsCandidate):string{
 return JSON.stringify([candidate.sourceUrl,candidate.title,candidate.publisher,candidate.indexedAt,candidate.category]);
}
/** Completion time belongs to the union; original source observation times stay intact. */
export function finalizeEditorialCollection(full:IceoSnapshot,local:readonly NewsCorpusLocal[],diagnostics:NewsDiagnostics,completed:number):EditorialCollection{
 const snapshot:IceoSnapshot=Object.freeze({...full,generatedAt:new Date(completed).toISOString()});
 return Object.freeze({snapshot:fitPublicSnapshot(snapshot),corpus:buildNewsCorpus(snapshot,local,completed),diagnostics});
}
/** A reviewed publisher feed may carry an excerpt, byline and licence absent from discovery.
 * Keep one complete observation. Mixing origins would invent permissions or refresh old evidence. */
function reconcileEditorialSources(base:IceoSnapshot,discovered:readonly SourceResult[],now:number):IceoSnapshot{
 const publishers=new Map(ICEO_SOURCES.filter(source=>source.adapter==='reviewed-feed').map(source=>[source.id,source]));
 const direct=new Map<string,EvidenceCard>();
 for(const card of base.cards){
  if(card.kind!=='publication'||card.dateLabel!=='Published'||card.identity!==card.sourceUrl||!card.sourceIds.length)continue;
  const original=card.sourceIds.every(id=>{
   const source=publishers.get(id);
   return source?.publisher===card.publisher&&source.feed!==undefined&&source.feed.articleOrigins.includes(source.feed.homeOrigin)
    &&card.sourceUrl.startsWith(source.feed.homeOrigin+'/');
  });
  if(original)direct.set(card.identity,card);
 }
 const preferred=new Map<string,EvidenceCard>();
 const current=(card:EvidenceCard):boolean=>card.sourceState==='verified'&&Date.parse(card.observedAt)>now-NEWS_CORPUS_MAX_AGE_MS;
 const discoveries=discovered.map(result=>({...result,cards:result.cards.map(card=>{
  const primary=direct.get(card.identity);
  if(!primary||card.kind!=='publication'||card.dateLabel!=='Published'||card.sourceUrl!==primary.sourceUrl||card.id!==primary.id
   ||card.publisher!==primary.publisher||card.date!==primary.date||card.title.normalize('NFC')!==primary.title.normalize('NFC')
   ||card.summary!==undefined||card.byline!==undefined||card.licenseUrl!==undefined)return card;
  const chosen=current(primary)?primary:current(card)?card:null;
  if(!chosen)return card;
  preferred.set(card.identity,chosen);
  return chosen;
 })}));
 const official=base.sources.map(health=>({health,cards:base.cards.filter(card=>card.sourceIds.includes(health.id))
  .map(card=>preferred.get(card.identity)??card)}));
 return reconcile([...official,...discoveries]);
}
/** Public news discovery and official records share one read-only catalog; no private profile enters it. */
async function collectEditorialData(
 fetcher:typeof fetch=fetch,clock:()=>number=Date.now,officialLoad:(()=>Promise<IceoSnapshot>)|undefined=undefined,
 environment:Readonly<Record<string,string|undefined>>=process.env,signal?:AbortSignal,previousSnapshot?:Pick<IceoSnapshot,'cards'>,revalidateRetained=false,
):Promise<EditorialData>{
 signal?.throwIfAborted();
 const boundedFetch:typeof fetch=signal?((input,init)=>{signal.throwIfAborted();return fetcher(input,{...init,signal:init?.signal?AbortSignal.any([signal,init.signal]):signal});}):fetcher;
 const now=clock(),official=officialLoad?officialLoad():iceoEngine.snapshot(signal);
 const news=(async()=>{
  const store=createNewsCandidateStore(environment,boundedFetch);let candidates:readonly NewsCandidate[]=[];
  if(store){try{candidates=(await store.read(now)).candidates;}catch{/* Candidate availability cannot create publication evidence. */}}
  signal?.throwIfAborted();
  const newsFetch=environment.VERCEL==='1'?newsBackoffFetch(boundedFetch,clock):boundedFetch;
  return discoverNewsWithDiagnostics(newsFetch,now,candidates,async pool=>{
   if(!store?.writable)return;
   const persistAt=clock(),observed=new Map(candidates.map(candidate=>[candidate.sourceUrl,candidateObservationSignature(candidate)]));
   // A seed can expire while indexes are read; unchanged observations need no write.
   const changed=mergeNewsCandidates(pool,persistAt).filter(candidate=>observed.get(candidate.sourceUrl)!==candidateObservationSignature(candidate));
   if(changed.length)await store.write(changed,persistAt);
  },{
    ...(environment.VERCEL==='1'?{publisherIndexBatch:7,deadlineMs:27_000,maxArticleRequests:60}:{}),
    ...(previousSnapshot?{retainedCards:previousSnapshot.cards}:{}),
    ...(revalidateRetained?{revalidateRetained:true}:{}),
  });
 })();
 const [base,discovered]=await Promise.all([official,news]);signal?.throwIfAborted();
 const combined=reconcileEditorialSources(base,discovered.sources,clock()),conflicts=combined.conflictCount+base.conflictCount;
 return {full:Object.freeze({...combined,mode:'current-source-records',conflictCount:conflicts,state:conflicts>0&&combined.state==='ready'?'partial':combined.state}),diagnostics:discovered.diagnostics};
}
/** Compatibility collector remains bounded; the durable job uses the full collection below. */
export async function collectEditorialSnapshot(
 fetcher:typeof fetch=fetch,clock:()=>number=Date.now,officialLoad:(()=>Promise<IceoSnapshot>)|undefined=undefined,
 environment:Readonly<Record<string,string|undefined>>=process.env,signal?:AbortSignal,previousSnapshot?:IceoSnapshot,
):Promise<IceoSnapshot>{
 return fitPublicSnapshot((await collectEditorialData(fetcher,clock,officialLoad,environment,signal,previousSnapshot)).full);
}
let pending:Promise<IceoSnapshot>|undefined;
export function publicEditorialSnapshot(signal?:AbortSignal,previousSnapshot?:IceoSnapshot):Promise<IceoSnapshot>{
 signal?.throwIfAborted();
 pending??=collectEditorialSnapshot(fetch,Date.now,undefined,process.env,signal,previousSnapshot).finally(()=>{pending=undefined;});
 return pending;
}
/**
 * A confirmed empty or expired shared snapshot needs no retained corpus read.
 * With an eligible catalog, its complete corpus is required: the public snapshot
 * may omit checked originals solely to stay within its transport byte limit.
 */
export async function retainedEditorialCards(
 previousSnapshot:Pick<IceoSnapshot,'cards'|'generatedAt'>|undefined,
 signal:AbortSignal,
 readFull:()=>Promise<NewsCorpusEpoch|null|undefined>,
):Promise<Pick<IceoSnapshot,'cards'>|undefined>{
 signal.throwIfAborted();
 if(!previousSnapshot)return undefined;
 const previous=await readFull();
 signal.throwIfAborted();
 if(!previous)throw new NewsCorpusStoreError('NEWS_CORPUS_UNAVAILABLE');
 // Both records share finalizeEditorialCollection's single completion stamp.
 // A latest corpus left by another publication cannot replace this generation.
 if(previous.generatedAt!==previousSnapshot.generatedAt)throw new NewsCorpusStoreError('NEWS_CORPUS_INVALID');
 return {cards:previous.corpus.cards};
}
let pendingCollection:Promise<EditorialCollection>|undefined;
/** Only the authenticated durable lease holder invokes source collection and corpus staging. */
export function publicEditorialCollection(signal:AbortSignal,previousSnapshot?:IceoSnapshot):Promise<EditorialCollection>{
 signal.throwIfAborted();
 pendingCollection??=(async()=>{
  const retained=await retainedEditorialCards(previousSnapshot,signal,async()=>createNewsCorpusStore(process.env)?.read());
  signal.throwIfAborted();
  const [collected,local]=await Promise.all([collectEditorialData(fetch,Date.now,undefined,process.env,signal,retained,true),collectCorpusLocalNews(signal)]);
  signal.throwIfAborted();
  // Generation describes this completed union. Individual source observation times are never rewritten.
  return finalizeEditorialCollection(collected.full,local,collected.diagnostics,Date.now());
 })().finally(()=>{pendingCollection=undefined;});
 return pendingCollection;
}
