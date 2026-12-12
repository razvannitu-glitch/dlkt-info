import {grantListsTarget,grantForOriginal,reviewedSourceRule} from './editorial-article-grant.js';
import {assessFieldLanguage} from './field-language.js';
import {needsExpandedLanguageEvidence} from './field-language-expanded.js';
import {confirmPreparedReadingField,prepareReadingLanguage} from './reading-language-preparation.js';
import type {NewsStorySource} from './news-page-contracts.js';
import {createNewsCorpusStore,type NewsCorpusStore} from './news-corpus-store.js';
import type {OperationalLedgerStorage} from '../operational-ledger/contracts.js';
import {VercelBlobOperationalLedgerStorage} from '../operational-ledger/storage.js';
import {
 acceptEditorialTranslation,normalizeEditorialTranslationSource,paidEditorialArticle,prepareEditorialReading,
 type EditorialTranslationProjection,type EditorialTranslationRequest,type TranslationField,type TranslationFieldOutcome,
} from './editorial-translation.js';
import {
 EDITORIAL_TRANSLATION_FIELDS,EDITORIAL_TRANSLATION_PROVIDER,EDITORIAL_TRANSLATION_VERSION,
 EditorialTranslationError,editorialErrorCode,editorialHash,editorialInstant,editorialObject,editorialSameLanguage,validEditorialTranslationQuery,validEditorialTranslationReply,
 type EditorialTranslationErrorCode,type EditorialTranslationQuery,type EditorialTranslationSuccess,
} from './editorial-translation-contracts.js';
import {readEditorialTranslationConfiguration,EDITORIAL_TRANSLATION_TRANSLATOR_VERSION} from './editorial-translation-configuration.js';
import {createEditorialTranslationRightsRegistry,type EditorialTranslationRightsSnapshot} from './editorial-translation-registry.js';
import {createGoogleEditorialTranslationProvider,editorialInputCodepoints,type EditorialTranslationProvider} from './editorial-translation-google.js';
import {EditorialTranslationStore,type EditorialTranslationReservation} from './editorial-translation-store.js';

const DEADLINE_MS=40000,DISPLAY_MAX_AGE_MS=300000;
const failurePhases=[
 'unknown','endpoint-request','endpoint-configuration','endpoint-body','endpoint-reader-creation','endpoint-read','endpoint-reply',
 'service-request','service-registry-read','service-read-limit','service-source-lookup','service-grant-selection','service-claim',
 'service-dispatch','service-revalidation','service-context-check','service-dispatch-window','service-provider','service-complete','service-output',
] as const;
export type EditorialTranslationFailurePhase=typeof failurePhases[number];
export interface EditorialTranslationFailureDiagnostic {
 readonly phase:EditorialTranslationFailurePhase;
 readonly code:EditorialTranslationErrorCode;
 /** The provider method was invoked; this does not establish a network request or a charge. */
 readonly providerInvoked?:boolean;
}
export type EditorialTranslationFailureObserver=(failure:EditorialTranslationFailureDiagnostic)=>void;
/** Only fixed enums and an optional boolean cross the diagnostic boundary. */
export function reportEditorialTranslationFailure(phase:EditorialTranslationFailurePhase,code:unknown,observe?:EditorialTranslationFailureObserver,providerInvoked?:boolean):void {
 const failure:EditorialTranslationFailureDiagnostic=Object.freeze({
  phase:failurePhases.some(value=>value===phase)?phase:'unknown',
  code:editorialErrorCode(code)?code:'TRANSLATION_STORAGE_UNAVAILABLE',
  ...(typeof providerInvoked==='boolean'?{providerInvoked}:{}),
 });
 try{if(observe)observe(failure);else console.warn('DLKT_INFO_TRANSLATION_FAILURE',failure);}
 catch{/* Diagnostic delivery cannot change the reader result or cleanup. */}
}
export interface EditorialTranslationReader {
 read(query:EditorialTranslationQuery,signal?:AbortSignal,expectedContentHash?:string):Promise<EditorialTranslationSuccess>;
}
/** Internal prepared-edition consumer. Not an additional public route. */
export interface PreparedEditorialTranslationReader extends EditorialTranslationReader {
 /** Bind the captured exact article bytes independently of a local feed document revision. */
 readPrepared(query:EditorialTranslationQuery,signal?:AbortSignal,expectedContentHash?:string):Promise<EditorialTranslationSuccess|null>;
}
/** Explicit private upstream preparation. Never exposed as an anonymous route.
 * The same pinned rights, source lookups, stable paid identity and shared budget
 * govern every dispatch. An operator cannot supply arbitrary text or a new grant. */
export interface EditorialTranslationPreparationReader extends PreparedEditorialTranslationReader {
 prepareAuthorized(query:EditorialTranslationQuery,signal:AbortSignal|undefined,expectedContentHash:string):Promise<EditorialTranslationSuccess|null>;
}
type ReadingMode='reader'|'cache'|'prepare';
export interface EditorialTranslationDependencies {
 readonly corpus?:Pick<NewsCorpusStore,'lookup'>;
 readonly storage?:OperationalLedgerStorage;
 readonly provider?:EditorialTranslationProvider;
 readonly now?:()=>number;
 readonly observeFailure?:EditorialTranslationFailureObserver;
}
interface Context {
 readonly original:NewsStorySource;
 readonly authority:unknown;
 readonly request:EditorialTranslationRequest;
 readonly rights:EditorialTranslationRightsSnapshot;
}
const sourceUnavailable=():never=>{throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');};
/** A cached supplier result is bound to its immutable paid identity. Rebind
 * only the validated envelope. Current rights and every field/outcome/review
 * are then checked by the same acceptance path used for a fresh result. */
function rebindResponse(response:unknown,expected:string,current:string):unknown{
 if(!editorialObject(response)||response.key!==expected)throw new EditorialTranslationError('TRANSLATION_PROVIDER_INVALID');
 return {...response,key:current};
}
function sameContext(before:Context,after:Context):void {
 if(before.request.key!==after.request.key||before.rights.digest!==after.rights.digest||before.rights.revision!==after.rights.revision)
  throw new EditorialTranslationError('TRANSLATION_RIGHTS_CHANGED');
}
/** This is only a cheap negative check against the pinned registry. The full
 * source, fields and rights are still revalidated on every successful read. */
function candidateAuthorities(rights:EditorialTranslationRightsSnapshot,query:EditorialTranslationQuery,now:number,preflight=false):readonly Record<string,unknown>[] {
 const kind=query.cityId===null?'global':'local';
 const bound=rights.grants.filter(editorialObject).filter(grant=>grant.cardId===query.id&&grant.kind===kind&&grant.cityId===query.cityId);
 const rules=bound.length===0&&query.articlePolicy?rights.grants.filter(editorialObject).filter(grant=>grant.type===query.articlePolicy&&reviewedSourceRule(grant,query.targetLanguage)):[];
 if(preflight&&bound.length===0&&rules.length===0)throw new EditorialTranslationError('TRANSLATION_NO_REVIEWED_GRANT');
 if(bound.length>0&&!bound.some(grant=>grant.revision===query.revision))return sourceUnavailable();
 const candidates=[...bound.filter(grant=>grant.revision===query.revision&&grantListsTarget(grant,query.targetLanguage)),...rules].filter(grant=>grant.translatorVersion===EDITORIAL_TRANSLATION_TRANSLATOR_VERSION&&grant.transmissionApproved===true&&grant.publicationApproved===true
  &&editorialInstant(grant.reviewedAt)<=now&&editorialInstant(grant.expiresAt)>now);
 if(!candidates.length)throw new EditorialTranslationError('TRANSLATION_RIGHTS_UNAVAILABLE');
 return candidates;
}
/** Creates no credentials, registry records or budgets. An incomplete configuration has no outbound work. */
export function createEditorialTranslationService(environment:Readonly<Record<string,string|undefined>>,dependencies:EditorialTranslationDependencies={}):EditorialTranslationPreparationReader|null {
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
  for(const candidate of candidateAuthorities(rights,query,now)){
   const authority=grantForOriginal(candidate,original,query.targetLanguage);if(!authority)continue;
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
 async function current(query:EditorialTranslationQuery,failed:(phase:EditorialTranslationFailurePhase)=>void):Promise<Context>{
  const [original,rights]=await Promise.all([
   lookup(query).catch(error=>{failed('service-source-lookup');throw error;}),
   registry.read(clock()).catch(error=>{failed('service-registry-read');throw error;}),
  ]);
  try{return context(original,rights,query);}
  catch(error){failed('service-grant-selection');throw error;}
 }
 function reply(query:EditorialTranslationQuery,state:Context,projection:EditorialTranslationProjection|null):EditorialTranslationSuccess{
  const now=clock(),request=state.request,fields=projection?.translated??request.input.fields;
  const outcomes:Partial<Record<TranslationField,TranslationFieldOutcome>>={},sourceLanguages:Partial<Record<TranslationField,string>>={};
  if(projection){Object.assign(outcomes,projection.outcomes);Object.assign(sourceLanguages,projection.sourceLanguages);}
  else{
   const language=request.input.sourceLanguage;if(language===null||!editorialSameLanguage(language,query.targetLanguage))return sourceUnavailable();
   for(const field of EDITORIAL_TRANSLATION_FIELDS){
    const text=fields[field];if(text===undefined)continue;
    if(assessFieldLanguage(text,query.targetLanguage)==='contradicted')throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
    outcomes[field]='original';sourceLanguages[field]=language;
   }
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
 /** An unsupported or confusable target needs positive expanded evidence
  * before a fresh or cached result crosses the public service boundary.
  * An exact separately reviewed invariant name retains its existing exception. */
 async function delivered(value:EditorialTranslationSuccess):Promise<EditorialTranslationSuccess>{
  if(needsExpandedLanguageEvidence(value.query.targetLanguage)){
   for(const field of EDITORIAL_TRANSLATION_FIELDS){
    const text=value.fields[field];
    if(text!==undefined&&value.outcomes[field]!=='unchanged'&&!await confirmPreparedReadingField(text,value.query.targetLanguage))
     throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
   }
  }
  if(!validEditorialTranslationReply(value,value.query,clock()))throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
  return value;
 }
 function accept(state:Context,response:unknown):EditorialTranslationProjection{
  const reviews=state.rights.unchangedReviews.filter(value=>editorialObject(value)&&value.requestKey===state.request.key);
  const projection=acceptEditorialTranslation(state.original,state.authority,state.request.input.targetLanguage,EDITORIAL_TRANSLATION_TRANSLATOR_VERSION,clock(),response,reviews);
  if(!projection)throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');return projection;
 }
 /** A prepared edition requires both actual fields and independent positive
  * language evidence. Missing, ambiguous or invariant-only fields cannot be
  * counted as ready. This is not a semantic/accuracy certification. */
 async function prepared(value:EditorialTranslationSuccess):Promise<EditorialTranslationSuccess|null> {
  const {title,summary}=value.fields,locale=value.query.targetLanguage;
  if(title===undefined||summary===undefined||(await prepareReadingLanguage(title,summary,locale)).length!==2)return null;
  return validEditorialTranslationReply(value,value.query,clock())?value:null;
 }
 async function read(query:EditorialTranslationQuery,externalSignal?:AbortSignal,mode:ReadingMode='reader',expectedContentHash?:string):Promise<EditorialTranslationSuccess|null>{
  const cacheOnly=mode==='cache',completePair=mode!=='reader';
  if(!validEditorialTranslationQuery(query)||expectedContentHash!==undefined&&!editorialHash(expectedContentHash)
   ||mode==='prepare'&&!editorialHash(expectedContentHash))throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,rejectDeadline:((error:Error)=>void)|undefined;
  const stop=():void=>{controller.abort();rejectDeadline?.(new EditorialTranslationError('TRANSLATION_TIMEOUT'));};
  if(externalSignal?.aborted)throw new EditorialTranslationError('TRANSLATION_TIMEOUT');
  externalSignal?.addEventListener('abort',stop,{once:true});
  const started=clock(),active=():void=>{if(controller.signal.aborted||clock()-started>=DEADLINE_MS)throw new EditorialTranslationError('TRANSLATION_TIMEOUT');};
  let phase:EditorialTranslationFailurePhase='service-request',failurePhase:EditorialTranslationFailurePhase|null=null,providerInvoked=false,reported=false;
  const markFailure=(value:EditorialTranslationFailurePhase):void=>{failurePhase??=value;};
  const report=(code:unknown):void=>{if(reported)return;reported=true;reportEditorialTranslationFailure(failurePhase??phase,code,dependencies.observeFailure,providerInvoked);};
  const work=(async():Promise<EditorialTranslationSuccess|null>=>{
   let reservation:EditorialTranslationReservation|null=null;
   try{
    // Prove provider/storage authority before budget writes; limit admitted reads before corpus RPCs.
    phase='service-registry-read';const rights=await registry.read(clock());active();
    phase='service-grant-selection';const eligible=candidateAuthorities(rights,query,clock(),true);
    // A proactive job is never allowed to buy a title-only reading. The
    // resolved original and full exact authority are checked again below.
    if(mode==='prepare'&&!eligible.some(grant=>Array.isArray(grant.fields)&&grant.fields.length===2
      &&grant.fields.includes('title')&&grant.fields.includes('summary')))return null;
    phase='service-read-limit';const fence=await store.permitRead();active();
    // Require the existing stable paid-article ledger, including historical
    // spend fencing. A freshness-dependent legacy key must not initiate an
    // additional proactive provider charge.
    if(mode==='prepare'&&fence===null)throw new EditorialTranslationError('TRANSLATION_DISABLED');
    phase='service-source-lookup';const original=await lookup(query);
    phase='service-grant-selection';const initial=context(original,rights,query);active();
    // The local document hash describes a feed, not necessarily the exact
    // selected text. Do not bind a cached result to a different captured article.
    if(expectedContentHash!==undefined&&initial.request.reference.contentHash!==expectedContentHash)return sourceUnavailable();
    // Partial authority cannot produce a complete prepared reading. Avoid the
    // cache lookup altogether in this case, retaining the shared read budget.
    const {title,summary}=initial.request.input.fields;
    if(completePair&&(title===undefined||summary===undefined))return null;
    if(mode==='prepare'&&title!==undefined&&summary!==undefined&&(
      title.normalize('NFC').trim().replace(/\s+/gu,' ')===summary.normalize('NFC').trim().replace(/\s+/gu,' ')
      ||Date.parse(initial.request.expiresAt)-clock()<=15_000))return null;
    if(initial.request.input.sourceLanguage!==null&&editorialSameLanguage(initial.request.input.sourceLanguage,query.targetLanguage)){
     phase='service-revalidation';const fresh=await current(query,markFailure);active();
     phase='service-context-check';sameContext(initial,fresh);phase='service-output';const value=reply(query,fresh,null);const output=await (completePair?prepared(value):delivered(value));active();return output;
    }
    phase='service-claim';
    const points=editorialInputCodepoints(initial.request);
    const cutoverAt=fence?.cutoverAt??null;
    const paid=cutoverAt!==null&&editorialObject(initial.authority)?paidEditorialArticle(original,initial.request,
     [editorialInstant(initial.authority.expiresAt),editorialInstant(rights.expiresAt)]):null;
    if(cutoverAt!==null&&!paid)return sourceUnavailable();
    const historic=paid!==null&&fence!==null&&paid.publishedAt<=fence.cutoverAt
     &&(fence.coveredSince===null||paid.publishedAt<=fence.coveredSince);
    const claim=cacheOnly
     ?await store.cachedReading(paid&&!historic?paid.key:initial.request.key,points,
       paid&&!historic?paid.outputUntil:Date.parse(initial.request.expiresAt),paid!==null&&!historic)
     :historic?await store.priorReading(initial.request.key,points)
     :paid&&cutoverAt!==null?await store.claim(paid.key,points,paid.outputUntil,{cutoverAt,publishedAt:paid.publishedAt,chargeUntil:paid.chargeUntil})
     :await store.claim(initial.request.key,points,Date.parse(initial.request.expiresAt));
    active();
    if(claim===null)return null;
    if(claim.state==='pending')throw new EditorialTranslationError('TRANSLATION_PENDING');
    if(claim.state==='cached'){
     phase='service-revalidation';const fresh=await current(query,markFailure);active();
     phase='service-context-check';sameContext(initial,fresh);
     phase='service-output';
     const response=paid&&!historic?rebindResponse(claim.response,paid.key,fresh.request.key):claim.response;
     const value=reply(query,fresh,accept(fresh,response));const output=await (completePair?prepared(value):delivered(value));active();return output;
    }
    // Defense in depth: a prepared reader may never enter the dispatch path.
    if(cacheOnly)return null;
    reservation=claim.reservation;
    // A durable single-owner dispatch intent precedes the final source/rights reads.
    phase='service-dispatch';await store.dispatch(reservation);active();
    phase='service-revalidation';const before=await current(query,markFailure);active();
    phase='service-context-check';sameContext(initial,before);
    phase='service-dispatch-window';if(clock()>reservation.dispatchBefore)throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');
    phase='service-provider';providerInvoked=true;const response=await provider.translate(before.request,controller.signal);active();
    phase='service-revalidation';const after=await current(query,markFailure);active();
    phase='service-context-check';sameContext(initial,after);
    // Keep an exact private provider result even if unchanged wording still awaits separate review.
    // Nothing is published until the final acceptance and source/rights revalidation below.
    phase='service-complete';
    await store.complete(reservation,paid?rebindResponse(response,before.request.key,paid.key):response);active();
    phase='service-revalidation';const final=await current(query,markFailure);active();
    phase='service-context-check';sameContext(initial,final);
    phase='service-output';const value=reply(query,final,accept(final,response));
    const output=await (completePair?prepared(value):delivered(value));active();return output;
   }catch(error){
    const code=error instanceof EditorialTranslationError?error.code:'TRANSLATION_STORAGE_UNAVAILABLE';
    report(code);
    if(reservation)await store.fail(reservation.key,reservation.owner,code,reservation.paid).catch(()=>undefined);
    throw new EditorialTranslationError(code);
   }
  })();
  try{
   const deadline=new Promise<never>((_resolve,reject)=>{rejectDeadline=reject;timer=setTimeout(stop,DEADLINE_MS);});
   return await Promise.race([work,deadline]);
  }catch(error){report(error instanceof EditorialTranslationError?error.code:'TRANSLATION_STORAGE_UNAVAILABLE');throw error;}
  finally{clearTimeout(timer);externalSignal?.removeEventListener('abort',stop);controller.abort();}
 }
 return Object.freeze({async read(query:EditorialTranslationQuery,signal?:AbortSignal,expectedContentHash?:string):Promise<EditorialTranslationSuccess>{
  const value=await read(query,signal,'reader',expectedContentHash);if(value===null)return sourceUnavailable();return value;
 },readPrepared(query:EditorialTranslationQuery,signal?:AbortSignal,expectedContentHash?:string):Promise<EditorialTranslationSuccess|null>{
  return read(query,signal,'cache',expectedContentHash);
 },prepareAuthorized(query:EditorialTranslationQuery,signal:AbortSignal|undefined,expectedContentHash:string):Promise<EditorialTranslationSuccess|null>{
  return read(query,signal,'prepare',expectedContentHash);
 }});
}
