import {createHash} from 'node:crypto';
import {assessFieldLanguage} from './field-language.js';
import {editorialLanguage as language,editorialPlainText as plain,editorialSameLanguage,EDITORIAL_TRANSLATION_OUTPUT_LIMITS} from './editorial-translation-contracts.js';
import {localeFromPreference,type Locale} from '../i18n/locale.js';
import {findCity} from '../local/cities.js';
import {newsFeed,NEWS_WINDOW_MS} from '../local/news-policy.js';
import {validArchiveCard} from '../share/archive.js';
import {validNewsStorySource,type NewsStorySource} from './news-page-contracts.js';
import {ICEO_SOURCES} from './registry.js';
import type {EvidenceCard} from './contracts.js';

export type TranslationField='title'|'summary';
export type TranslationFieldOutcome='translated'|'unchanged'|'original';
export type EditorialTranslationOriginal=EvidenceCard|NewsStorySource;

/** Exact source reference. Local revision is the checked feed's documentHash, not a global-card hash. */
export interface EditorialTranslationReference {
 readonly kind:NewsStorySource['kind'];
 readonly cardId:string;
 readonly identity:string;
 readonly revision:string;
 readonly contentHash:string;
 readonly sourceUrl:string;
 readonly cityId:string|null;
}
export interface EditorialTranslationSource extends EditorialTranslationReference {
 readonly fields:Readonly<Partial<Record<TranslationField,string>>>;
 readonly availableUntil:string;
}
/** Issued by a trusted server-side rights registry, never by a reader or provider. */
export interface EditorialTranslationGrant extends EditorialTranslationReference {
 readonly decisionId:string;
 readonly sourceLanguage:string;
 readonly targetLanguage:Locale;
 readonly translatorVersion:string;
 readonly fields:readonly TranslationField[];
 readonly evidenceUrl:string;
 readonly reviewedAt:string;
 readonly expiresAt:string;
 readonly transmissionApproved:true;
 readonly publicationApproved:true;
}
/** Explicit approval for sending exact fields while the provider detects each field's language. */
export interface EditorialTranslationDetectionGrant extends Omit<EditorialTranslationGrant,'sourceLanguage'> {
 readonly sourceMode:'detect';
 readonly detectionApproved:true;
}
export type EditorialTranslationAuthorization=EditorialTranslationGrant|EditorialTranslationDetectionGrant;
export interface EditorialTranslationRequest {
 readonly key:string;
 readonly reference:EditorialTranslationReference;
 readonly expiresAt:string;
 readonly sourceMode:'known'|'detect';
 readonly decisionId:string;
 readonly reviewedAt:string;
 readonly translatorVersion:string;
 readonly input:Readonly<{sourceLanguage:string|null;targetLanguage:Locale;fields:Readonly<Partial<Record<TranslationField,string>>>}>;
}
/** A provider outcome alone cannot approve unchanged wording. Resolve this review separately on the server. */
export interface EditorialTranslationUnchangedReview {
 readonly requestKey:string;
 readonly field:TranslationField;
 readonly outputHash:string;
 readonly decisionId:string;
 readonly reviewerId:string;
 readonly reason:'proper-name'|'identifier';
 readonly reviewedAt:string;
 readonly expiresAt:string;
 readonly approved:true;
}
export interface EditorialTranslationProjection extends EditorialTranslationReference {
 readonly key:string;
 readonly sourceMode:'known'|'detect';
 readonly sourceLanguage:string|null;
 readonly sourceLanguages:Readonly<Partial<Record<TranslationField,string>>>;
 readonly targetLanguage:Locale;
 readonly translated:Readonly<Partial<Record<TranslationField,string>>>;
 readonly outcomes:Readonly<Partial<Record<TranslationField,TranslationFieldOutcome>>>;
 readonly unchangedReviewIds:Readonly<Partial<Record<TranslationField,string>>>;
 readonly expiresAt:string;
 readonly decisionId:string;
 readonly translatorVersion:string;
}

const hash=(value:unknown):string=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const identifier=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/u.test(value);
const record=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value:Record<string,unknown>,keys:readonly string[]):boolean=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const fields=Object.freeze(['title','summary'] as const);
const bound=(field:TranslationField):number=>field==='title'?4000:1000;
const referenceKeys=Object.freeze(['kind','cardId','identity','revision','contentHash','sourceUrl','cityId'] as const);
const grantKeys=Object.freeze([...referenceKeys,'decisionId','sourceLanguage','targetLanguage','translatorVersion','fields','evidenceUrl','reviewedAt','expiresAt','transmissionApproved','publicationApproved']);
const detectionGrantKeys=Object.freeze([...grantKeys.filter(key=>key!=='sourceLanguage'),'sourceMode','detectionApproved']);
const reviewKeys=Object.freeze(['requestKey','field','outputHash','decisionId','reviewerId','reason','reviewedAt','expiresAt','approved']);
function evidence(value:unknown):boolean {
 if(typeof value!=='string'||value.length>3000)return false;
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port;}catch{return false;}
}
function instant(value:unknown):number {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(value))return NaN;
 const time=Date.parse(value);return Number.isFinite(time)&&new Date(time).toISOString()===value.replace(/Z$/u,value.includes('.')?'Z':'.000Z')?time:NaN;
}
const policyEnd=(day:string):number=>Date.parse(day+'T00:00:00.000Z')+86400000;
function reference(source:EditorialTranslationReference):EditorialTranslationReference {
 return Object.freeze({kind:source.kind,cardId:source.cardId,identity:source.identity,revision:source.revision,
  contentHash:source.contentHash,sourceUrl:source.sourceUrl,cityId:source.cityId});
}

/**
 * Normalize only a server-resolved, currently valid public original. This function
 * performs no lookup, source acquisition or rights approval. The service resolves
 * ID/revision through NewsCorpusStore.lookup before calling this boundary.
 * Publisher-edition language is not substituted for item-level language evidence.
 */
export function normalizeEditorialTranslationSource(input:EditorialTranslationOriginal,now:number):EditorialTranslationSource|null {
 if(!Number.isFinite(now)||!record(input))return null;
 const candidate:unknown=input.kind==='global'||input.kind==='local'?input:{kind:'global',card:input};
 const cityId=record(candidate)&&candidate.kind==='local'&&record(candidate.card)&&record(candidate.card.news)?candidate.card.news.cityId:undefined;
 const city=typeof cityId==='string'?findCity(cityId)??undefined:undefined;
 if(!validNewsStorySource(candidate,now,city))return null;
 if(candidate.kind==='global'){
  const card=candidate.card;
  if(card.sourceState!=='verified'||!validArchiveCard(card))return null;
  const policies=card.sourceIds.map(id=>ICEO_SOURCES.find(source=>source.id===id));
  if(policies.some(policy=>policy===undefined))return null;
  const until=Math.min(Date.parse(card.observedAt)+3600000,Date.parse(card.date)+86400000,...policies.map(policy=>policy?policyEnd(policy.rightsReviewBy):0));
  if(!Number.isFinite(until)||until<=now)return null;
  return Object.freeze({kind:'global',cardId:card.id,identity:card.identity,revision:card.contentHash,contentHash:card.contentHash,
   sourceUrl:card.sourceUrl,cityId:null,availableUntil:new Date(until).toISOString(),
   fields:Object.freeze({title:card.title,...(card.summary===undefined?{}:{summary:card.summary})})});
 }
 const card=candidate.card,article=card.news,source=article?newsFeed(article.sourceId):undefined;
 if(!article||!source)return null;
 // The feed hash alone does not bind this individual article's selected public text.
 // Bind original metadata too, without using the generated fallback in card.text.
 const contentHash=hash(['dlkt-editorial-local-content-v1',article.id,article.sourceId,article.cityId,article.url,
  article.title,article.summary??null,article.publisher,article.publishedAt,article.byline??null,article.licenseUrl??null,
  article.documentHash,article.documentUrl,article.attribution]);
 const until=Math.min(Date.parse(article.validUntil),Date.parse(article.publishedAt)+NEWS_WINDOW_MS,policyEnd(source.rightsReviewBy));
 if(!Number.isFinite(until)||until<=now)return null;
 return Object.freeze({kind:'local',cardId:article.id,identity:article.url,revision:article.documentHash,contentHash,
  sourceUrl:article.url,cityId:article.cityId,availableUntil:new Date(until).toISOString(),
  fields:Object.freeze({title:article.title,...(article.summary===undefined?{}:{summary:article.summary})})});
}

/** Validate reading authority without inventing a language; same-language originals need no provider call. */
export function prepareEditorialReading(original:EditorialTranslationOriginal,grant:unknown,target:unknown,translatorVersion:unknown,now:number):EditorialTranslationRequest|null {
 const locale=localeFromPreference(target),source=normalizeEditorialTranslationSource(original,now);
 if(!locale||!source||!identifier(translatorVersion)||!record(grant))return null;
 const detection=grant.sourceMode==='detect';
 if(!exact(grant,detection?detectionGrantKeys:grantKeys)||detection&&grant.detectionApproved!==true)return null;
 if(!identifier(grant.decisionId)||referenceKeys.some(key=>grant[key]!==source[key]))return null;
 let sourceLanguage:string|null=null;
 if(!detection){if(!language(grant.sourceLanguage))return null;sourceLanguage=grant.sourceLanguage;}
 if(grant.targetLanguage!==locale||grant.translatorVersion!==translatorVersion||!evidence(grant.evidenceUrl)||grant.transmissionApproved!==true||grant.publicationApproved!==true)return null;
 const reviewed=instant(grant.reviewedAt),expires=instant(grant.expiresAt);
 if(!Number.isFinite(reviewed)||!Number.isFinite(expires)||reviewed>now||expires<=now||expires<=reviewed)return null;
 const approvedFields=grant.fields;
 if(!Array.isArray(approvedFields)||approvedFields.length===0||approvedFields.length>2||new Set(approvedFields).size!==approvedFields.length
  ||!approvedFields.every(field=>field==='title'||field==='summary'))return null;
 const selected=fields.filter(field=>approvedFields.includes(field));
 if(selected.length!==approvedFields.length)return null;
 const input:Partial<Record<TranslationField,string>>={};
 for(const field of selected){const value=source.fields[field];if(!plain(value,bound(field)))return null;input[field]=value;}
 const sourceReference=reference(source),expiresAt=new Date(Math.min(expires,Date.parse(source.availableUntil))).toISOString();
 const sourceMode=detection?'detect':'known';
 // Reobserving unchanged content must not split a grant-limited effective lifetime.
 const key=hash(['dlkt-editorial-translation-v3',sourceReference,expiresAt,sourceMode,sourceLanguage,locale,translatorVersion,selected,grant.decisionId,grant.evidenceUrl,grant.reviewedAt,grant.expiresAt]);
 return Object.freeze({key,reference:sourceReference,expiresAt,sourceMode,decisionId:grant.decisionId,reviewedAt:new Date(reviewed).toISOString(),translatorVersion,
  input:Object.freeze({sourceLanguage,targetLanguage:locale,fields:Object.freeze(input)})});
}

/** Provider identity is independent of observation freshness and rights refreshes.
 * Only a revalidated server request may supply these inputs. Spend markers can
 * survive a shorter output entitlement without retaining the translated text. */
export interface EditorialPaidArticle {
 readonly key:string;
 readonly publishedAt:number;
 readonly chargeUntil:number;
 readonly outputUntil:number;
}
export function paidEditorialArticle(original:NewsStorySource,request:EditorialTranslationRequest,entitlementEnds:readonly number[]):EditorialPaidArticle|null {
 const local=original.kind==='local'?original.card.news:undefined;
 const publishedAt=Date.parse(original.kind==='global'?original.card.date:local?.publishedAt??'');
 const chargeUntil=publishedAt+(original.kind==='global'?86400000:NEWS_WINDOW_MS);
 const policies=original.kind==='global'
  ?original.card.sourceIds.map(id=>ICEO_SOURCES.find(source=>source.id===id)?.rightsReviewBy)
  :[local?newsFeed(local.sourceId)?.rightsReviewBy:undefined];
 if(!policies.length||!entitlementEnds.length||policies.some(day=>!day))return null;
 const outputUntil=Math.min(chargeUntil,...entitlementEnds,...policies.map(day=>policyEnd(day??'')));
 if(!Number.isSafeInteger(publishedAt)||!Number.isSafeInteger(outputUntil)||outputUntil<=publishedAt)return null;
 const ref=request.reference;
 const selected=fields.filter(field=>request.input.fields[field]!==undefined).map(field=>[field,request.input.fields[field]]);
 const key=hash(['dlkt-editorial-paid-article-v1',ref.kind,ref.cardId,ref.identity,ref.sourceUrl,ref.cityId,publishedAt,
  request.sourceMode,request.input.sourceLanguage,request.input.targetLanguage,request.translatorVersion,selected]);
 return Object.freeze({key,publishedAt,chargeUntil,outputUntil});
}

/** Prepare exact approved fields only when translation/detection is actually required. */
export function prepareEditorialTranslation(original:EditorialTranslationOriginal,grant:unknown,target:unknown,translatorVersion:unknown,now:number):EditorialTranslationRequest|null {
 const request=prepareEditorialReading(original,grant,target,translatorVersion,now);
 return request?.input.sourceLanguage&&editorialSameLanguage(request.input.sourceLanguage,request.input.targetLanguage)?null:request;
}

/** Digest used by a trusted per-field review; no review is created or approved here. */
export const editorialTranslationFieldHash=(field:TranslationField,value:string):string=>hash(['dlkt-editorial-field-v1',field,value]);

/**
 * Revalidate source and rights on every response/cache read. Provider field outcomes
 * are untrusted; unchanged wording requires a separate current human-review record
 * bound to the exact request and exact bytes. Independently contradicted output
 * is withheld; ambiguous language is not independent proof of readiness. This
 * does not certify translated meaning.
 */
export function acceptEditorialTranslation(original:EditorialTranslationOriginal,grant:unknown,target:unknown,translatorVersion:unknown,now:number,response:unknown,trustedUnchangedReviews:readonly unknown[]=[]):EditorialTranslationProjection|null {
 const request=prepareEditorialTranslation(original,grant,target,translatorVersion,now);
 if(!request||!record(response)||!exact(response,request.sourceMode==='detect'?['key','targetLanguage','fields','outcomes','sourceLanguages']:['key','targetLanguage','fields','outcomes'])
  ||response.key!==request.key||response.targetLanguage!==request.input.targetLanguage||!record(response.fields)||!record(response.outcomes))return null;
 const required=Object.keys(request.input.fields).sort();
 if(JSON.stringify(required)!==JSON.stringify(Object.keys(response.fields).sort())||JSON.stringify(required)!==JSON.stringify(Object.keys(response.outcomes).sort()))return null;
 if(request.sourceMode==='detect'&&(!record(response.sourceLanguages)||JSON.stringify(required)!==JSON.stringify(Object.keys(response.sourceLanguages).sort())))return null;
 if(!Array.isArray(trustedUnchangedReviews)||trustedUnchangedReviews.length>2)return null;
 const reviews=new Map<TranslationField,EditorialTranslationUnchangedReview>();
 for(const review of trustedUnchangedReviews){
  if(!record(review)||!exact(review,reviewKeys))return null;
  const field=review.field,reason=review.reason;
  if((field!=='title'&&field!=='summary')||!required.includes(field)||reviews.has(field)
   ||review.requestKey!==request.key||!identifier(review.decisionId)||!identifier(review.reviewerId)||(reason!=='proper-name'&&reason!=='identifier')
   ||review.approved!==true||typeof review.outputHash!=='string'||!/^[a-f0-9]{64}$/u.test(review.outputHash))return null;
  const reviewed=instant(review.reviewedAt),expires=instant(review.expiresAt);
  if(!Number.isFinite(reviewed)||!Number.isFinite(expires)||reviewed<Date.parse(request.reviewedAt)||reviewed>now||expires<=now||expires<=reviewed||expires>Date.parse(request.expiresAt))return null;
  reviews.set(field,Object.freeze({requestKey:request.key,field,outputHash:review.outputHash,decisionId:review.decisionId,
   reviewerId:review.reviewerId,reason,reviewedAt:new Date(reviewed).toISOString(),expiresAt:new Date(expires).toISOString(),approved:true}));
 }
 const translated:Partial<Record<TranslationField,string>>={},sourceLanguages:Partial<Record<TranslationField,string>>={},outcomes:Partial<Record<TranslationField,TranslationFieldOutcome>>={},unchangedReviewIds:Partial<Record<TranslationField,string>>={};
 let expires=Date.parse(request.expiresAt);
 for(const field of fields){
  const input=request.input.fields[field];if(input===undefined)continue;
  const value=response.fields[field],outcome=response.outcomes[field],review=reviews.get(field);
  const sourceLanguage=request.sourceMode==='detect'&&record(response.sourceLanguages)?response.sourceLanguages[field]:request.input.sourceLanguage;
  if(!plain(value,EDITORIAL_TRANSLATION_OUTPUT_LIMITS[field])||!language(sourceLanguage))return null;
  sourceLanguages[field]=sourceLanguage;
  const same=value.trim().normalize('NFC')===input.trim().normalize('NFC');
  if(outcome==='translated'){
   if(same||review||editorialSameLanguage(sourceLanguage,request.input.targetLanguage))return null;
  }else if(outcome==='original'){
   if(request.sourceMode!=='detect'||!editorialSameLanguage(sourceLanguage,request.input.targetLanguage)||value!==input||review)return null;
  }else if(outcome==='unchanged'){
   if(value!==input||editorialSameLanguage(sourceLanguage,request.input.targetLanguage)||!review||review.outputHash!==editorialTranslationFieldHash(field,value))return null;
   unchangedReviewIds[field]=review.decisionId;expires=Math.min(expires,Date.parse(review.expiresAt));
  }else return null;
  // The same server boundary rechecks fresh and cached bytes. A reviewed
  // invariant name/identifier follows its separate exact human-review path.
  if(outcome!=='unchanged'&&assessFieldLanguage(value,request.input.targetLanguage)==='contradicted')return null;
  translated[field]=value;outcomes[field]=outcome;
 }
 return Object.freeze({...request.reference,key:request.key,sourceMode:request.sourceMode,sourceLanguage:request.input.sourceLanguage,sourceLanguages:Object.freeze(sourceLanguages),targetLanguage:request.input.targetLanguage,
  translated:Object.freeze(translated),outcomes:Object.freeze(outcomes),unchangedReviewIds:Object.freeze(unchangedReviewIds),
  expiresAt:new Date(expires).toISOString(),decisionId:request.decisionId,translatorVersion:request.translatorVersion});
}
