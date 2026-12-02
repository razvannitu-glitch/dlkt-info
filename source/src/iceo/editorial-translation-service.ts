import type {NewsStorySource} from './news-page-contracts.js';
import {createNewsCorpusStore,type NewsCorpusStore} from './news-corpus-store.js';
import type {OperationalLedgerStorage} from '../operational-ledger/contracts.js';
import {VercelBlobOperationalLedgerStorage} from '../operational-ledger/storage.js';
import {
 acceptEditorialTranslation,normalizeEditorialTranslationSource,prepareEditorialReading,
 type EditorialTranslationProjection,type EditorialTranslationRequest,type TranslationField,type TranslationFieldOutcome,
} from './editorial-translation.js';
import {
 EDITORIAL_TRANSLATION_FIELDS,EDITORIAL_TRANSLATION_PROVIDER,EDITORIAL_TRANSLATION_VERSION,
 EditorialTranslationError,editorialObject,editorialSameLanguage,validEditorialTranslationQuery,validEditorialTranslationReply,
 type EditorialTranslationQuery,type EditorialTranslationSuccess,
} from './editorial-translation-contracts.js';
import {readEditorialTranslationConfiguration,EDITORIAL_TRANSLATION_TRANSLATOR_VERSION} from './editorial-translation-configuration.js';
import {createEditorialTranslationRightsRegistry,type EditorialTranslationRightsSnapshot} from './editorial-translation-registry.js';
import {createGoogleEditorialTranslationProvider,editorialInputCodepoints,type EditorialTranslationProvider} from './editorial-translation-google.js';
import {EditorialTranslationStore,type EditorialTranslationReservation} from './editorial-translation-store.js';

const DEADLINE_MS=40000,DISPLAY_MAX_AGE_MS=300000;
export interface EditorialTranslationReader {
 read(query:EditorialTranslationQuery,signal?:AbortSignal):Promise<EditorialTranslationSuccess>;
}
export interface EditorialTranslationDependencies {
 readonly corpus?:Pick<NewsCorpusStore,'lookup'>;
 readonly storage?:OperationalLedgerStorage;
 readonly provider?:EditorialTranslationProvider;
 readonly now?:()=>number;
}
interface Context {
 readonly original:NewsStorySource;
 readonly authority:unknown;
 readonly request:EditorialTranslationRequest;
 readonly rights:EditorialTranslationRightsSnapshot;
}
const sourceUnavailable=():never=>{throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');};
function sameContext(before:Context,after:Context):void {
 if(before.request.key!==after.request.key||before.rights.digest!==after.rights.digest||before.rights.revision!==after.rights.revision)
  throw new EditorialTranslationError('TRANSLATION_RIGHTS_CHANGED');
}
/** Creates no credentials, registry records or budgets. An incomplete configuration has no outbound work. */
export function createEditorialTranslationService(environment:Readonly<Record<string,string|undefined>>,dependencies:EditorialTranslationDependencies={}):EditorialTranslationReader|null {
 const configuration=readEditorialTranslationConfiguration(environment);if(configuration.state!=='ready')return null;
 const clock=dependencies.now??Date.now,corpus=dependencies.corpus??createNewsCorpusStore(environment,fetch,clock);
 if(!corpus||typeof corpus.lookup!=='function')return null;
 const corpusReader=corpus;
 const storage=dependencies.storage??new VercelBlobOperationalLedgerStorage(configuration.auth);
 if(typeof storage.read!=='function'||typeof storage.create!=='function'||typeof storage.compareAndSwap!=='function')return null;
 const registry=createEditorialTranslationRightsRegistry(storage,configuration),store=new EditorialTranslationStore(storage,configuration,clock);
 const provider=dependencies.provider??createGoogleEditorialTranslationProvider(configuration.apiKey);
 function context(original:NewsStorySource,rights:EditorialTranslationRightsSnapshot,query:EditorialTranslationQuery):Context {
  const now=clock(),source=normalizeEditorialTranslationSource(original,now);
  if(!source||source.cardId!==query.id||source.revision!==query.revision||source.cityId!==query.cityId||Date.parse(rights.expiresAt)<=now)return sourceUnavailable();
  const candidates:Context[]=[];
  for(const authority of rights.grants){
   if(!editorialObject(authority)||authority.cardId!==query.id||authority.revision!==query.revision||authority.targetLanguage!==query.targetLanguage)continue;
   const request=prepareEditorialReading(original,authority,query.targetLanguage,EDITORIAL_TRANSLATION_TRANSLATOR_VERSION,now);
   if(request)candidates.push({original,authority,request,rights});
  }
  if(candidates.length!==1)throw new EditorialTranslationError('TRANSLATION_RIGHTS_UNAVAILABLE');
  const current=candidates[0];if(!current)throw new EditorialTranslationError('TRANSLATION_RIGHTS_UNAVAILABLE');return current;
 }
 async function lookup(query:EditorialTranslationQuery):Promise<NewsStorySource>{
  try{
   const reference={id:query.id,revision:query.revision,...(query.cityId===null?{}:{cityId:query.cityId})};
   const item=await corpusReader.lookup(reference,query.epoch===null?undefined:query.epoch);
   if(!item)return sourceUnavailable();
   return item.kind==='global'?{kind:'global',card:item.card}:{kind:'local',card:item.card};
  }catch{return sourceUnavailable();}
 }
 async function current(query:EditorialTranslationQuery):Promise<Context>{
  const [original,rights]=await Promise.all([lookup(query),registry.read(clock())]);
  return context(original,rights,query);
 }
 function reply(query:EditorialTranslationQuery,state:Context,projection:EditorialTranslationProjection|null):EditorialTranslationSuccess{
  const now=clock(),request=state.request,fields=projection?.translated??request.input.fields;
  const outcomes:Partial<Record<TranslationField,TranslationFieldOutcome>>={},sourceLanguages:Partial<Record<TranslationField,string>>={};
  if(projection){Object.assign(outcomes,projection.outcomes);Object.assign(sourceLanguages,projection.sourceLanguages);}
  else{
   const language=request.input.sourceLanguage;if(language===null||!editorialSameLanguage(language,query.targetLanguage))return sourceUnavailable();
   for(const field of EDITORIAL_TRANSLATION_FIELDS)if(fields[field]!==undefined){outcomes[field]='original';sourceLanguages[field]=language;}
  }
  const status=Object.values(outcomes).some(value=>value==='translated')?'translated'
   :Object.values(outcomes).some(value=>value==='unchanged')?'reviewed':'original';
  const value:EditorialTranslationSuccess=Object.freeze({
   version:EDITORIAL_TRANSLATION_VERSION,status,query:Object.freeze({...query}),key:request.key,
   expiresAt:new Date(Math.min(Date.parse(projection?.expiresAt??request.expiresAt),Date.parse(state.rights.expiresAt),now+DISPLAY_MAX_AGE_MS)).toISOString(),
   provider:projection===null?null:EDITORIAL_TRANSLATION_PROVIDER,fields:Object.freeze({...fields}),outcomes:Object.freeze(outcomes),sourceLanguages:Object.freeze(sourceLanguages),
  });
  if(!validEditorialTranslationReply(value,query,now))throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
  return value;
 }
 function accept(state:Context,response:unknown):EditorialTranslationProjection{
  const reviews=state.rights.unchangedReviews.filter(value=>editorialObject(value)&&value.requestKey===state.request.key);
  const projection=acceptEditorialTranslation(state.original,state.authority,state.request.input.targetLanguage,EDITORIAL_TRANSLATION_TRANSLATOR_VERSION,clock(),response,reviews);
  if(!projection)throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');return projection;
 }
 return Object.freeze({async read(query:EditorialTranslationQuery,externalSignal?:AbortSignal):Promise<EditorialTranslationSuccess>{
  if(!validEditorialTranslationQuery(query))throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,rejectDeadline:((error:Error)=>void)|undefined;
  const stop=():void=>{controller.abort();rejectDeadline?.(new EditorialTranslationError('TRANSLATION_TIMEOUT'));};
  if(externalSignal?.aborted)throw new EditorialTranslationError('TRANSLATION_TIMEOUT');
  externalSignal?.addEventListener('abort',stop,{once:true});
  const started=clock(),active=():void=>{if(controller.signal.aborted||clock()-started>=DEADLINE_MS)throw new EditorialTranslationError('TRANSLATION_TIMEOUT');};
  const work=(async():Promise<EditorialTranslationSuccess>=>{
   let reservation:EditorialTranslationReservation|null=null;
   try{
    // Prove provider/storage authority before budget writes; limit admitted reads before corpus RPCs.
    const rights=await registry.read(clock());active();await store.permitRead();active();
    const initial=context(await lookup(query),rights,query);active();
    if(initial.request.input.sourceLanguage!==null&&editorialSameLanguage(initial.request.input.sourceLanguage,query.targetLanguage)){
     const fresh=await current(query);active();sameContext(initial,fresh);return reply(query,fresh,null);
    }
    const claim=await store.claim(initial.request.key,editorialInputCodepoints(initial.request),Date.parse(initial.request.expiresAt));active();
    if(claim.state==='pending')throw new EditorialTranslationError('TRANSLATION_PENDING');
    if(claim.state==='cached'){
     const fresh=await current(query);active();sameContext(initial,fresh);
     return reply(query,fresh,accept(fresh,claim.response));
    }
    reservation=claim.reservation;
    // A durable single-owner dispatch intent precedes the final source/rights reads.
    await store.dispatch(reservation);active();
    const before=await current(query);active();sameContext(initial,before);
    if(clock()>reservation.dispatchBefore)throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');
    const response=await provider.translate(before.request,controller.signal);active();
    const after=await current(query);active();sameContext(initial,after);
    // Keep an exact private provider result even if unchanged wording still awaits separate review.
    // Nothing is published until the final acceptance and source/rights revalidation below.
    await store.complete(reservation,response);active();
    const final=await current(query);active();sameContext(initial,final);
    return reply(query,final,accept(final,response));
   }catch(error){
    const code=error instanceof EditorialTranslationError?error.code:'TRANSLATION_STORAGE_UNAVAILABLE';
    if(reservation)await store.fail(reservation.key,reservation.owner,code).catch(()=>undefined);
    throw new EditorialTranslationError(code);
   }
  })();
  try{
   const deadline=new Promise<never>((_resolve,reject)=>{rejectDeadline=reject;timer=setTimeout(stop,DEADLINE_MS);});
   return await Promise.race([work,deadline]);
  }finally{clearTimeout(timer);externalSignal?.removeEventListener('abort',stop);controller.abort();}
 }});
}
