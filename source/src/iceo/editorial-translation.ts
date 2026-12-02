import {createHash} from 'node:crypto';
import {localeFromPreference,type Locale} from '../i18n/locale.js';
import {findCity} from '../local/cities.js';
import {newsFeed,NEWS_WINDOW_MS} from '../local/news-policy.js';
import {validArchiveCard} from '../share/archive.js';
import {validNewsStorySource,type NewsStorySource} from './news-page-contracts.js';
import {ICEO_SOURCES} from './registry.js';
import type {EvidenceCard} from './contracts.js';

export type TranslationField='title'|'summary';
export type TranslationFieldOutcome='translated'|'unchanged';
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
export interface EditorialTranslationRequest {
 readonly key:string;
 readonly reference:EditorialTranslationReference;
 readonly expiresAt:string;
 readonly input:Readonly<{sourceLanguage:string;targetLanguage:Locale;fields:Readonly<Partial<Record<TranslationField,string>>>}>;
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
 readonly sourceLanguage:string;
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
const plain=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max&&value.trim().length>0&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Surrogate}<>]/u.test(value);
const record=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value:Record<string,unknown>,keys:readonly string[]):boolean=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const fields=Object.freeze(['title','summary'] as const);
const bound=(field:TranslationField):number=>field==='title'?4000:1000;
const referenceKeys=Object.freeze(['kind','cardId','identity','revision','contentHash','sourceUrl','cityId'] as const);
const grantKeys=Object.freeze([...referenceKeys,'decisionId','sourceLanguage','targetLanguage','translatorVersion','fields','evidenceUrl','reviewedAt','expiresAt','transmissionApproved','publicationApproved']);
const reviewKeys=Object.freeze(['requestKey','field','outputHash','decisionId','reviewerId','reason','reviewedAt','expiresAt','approved']);
function language(value:unknown):value is string {
 if(typeof value!=='string'||value.length>35||!/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,3}$/u.test(value)
  ||['und','mul','zxx'].includes(value.split('-')[0]??''))return false;
 try{const parsed=new Intl.Locale(value);return parsed.toString()===value;}catch{return false;}
}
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
 * performs no lookup, source acquisition or rights approval. A future route must
 * resolve ID/revision through NewsCorpusStore.lookup before calling this boundary.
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

/** Prepare only exact approved fields; a syntactically valid grant is not evidence that a real approval exists. */
export function prepareEditorialTranslation(original:EditorialTranslationOriginal,grant:EditorialTranslationGrant|null|undefined,target:unknown,translatorVersion:unknown,now:number):EditorialTranslationRequest|null {
 const locale=localeFromPreference(target),source=normalizeEditorialTranslationSource(original,now);
 if(!locale||!source||!identifier(translatorVersion)||!record(grant)||!exact(grant,grantKeys))return null;
 if(!identifier(grant.decisionId)||referenceKeys.some(key=>grant[key]!==source[key]))return null;
 if(grant.targetLanguage!==locale||grant.translatorVersion!==translatorVersion||!language(grant.sourceLanguage)||grant.sourceLanguage===locale||!evidence(grant.evidenceUrl)||grant.transmissionApproved!==true||grant.publicationApproved!==true)return null;
 const reviewed=instant(grant.reviewedAt),expires=instant(grant.expiresAt);
 if(!Number.isFinite(reviewed)||!Number.isFinite(expires)||reviewed>now||expires<=now||expires<=reviewed)return null;
 if(!Array.isArray(grant.fields)||grant.fields.length===0||grant.fields.length>2||new Set(grant.fields).size!==grant.fields.length||!grant.fields.every(field=>fields.includes(field)))return null;
 const selected=fields.filter(field=>grant.fields.includes(field));
 if(selected.length!==grant.fields.length)return null;
 const input:Partial<Record<TranslationField,string>>={};
 for(const field of selected){const value=source.fields[field];if(!plain(value,bound(field)))return null;input[field]=value;}
 const sourceReference=reference(source),expiresAt=new Date(Math.min(expires,Date.parse(source.availableUntil))).toISOString();
 const key=hash(['dlkt-editorial-translation-v2',sourceReference,source.availableUntil,grant.sourceLanguage,locale,translatorVersion,selected,grant.decisionId,grant.evidenceUrl,grant.reviewedAt,grant.expiresAt]);
 return Object.freeze({key,reference:sourceReference,expiresAt,input:Object.freeze({sourceLanguage:grant.sourceLanguage,targetLanguage:locale,fields:Object.freeze(input)})});
}

/** Digest used by a trusted per-field review; no review is created or approved here. */
export const editorialTranslationFieldHash=(field:TranslationField,value:string):string=>hash(['dlkt-editorial-field-v1',field,value]);

/**
 * Revalidate source and rights on every response/cache read. Provider field outcomes
 * are untrusted; unchanged wording requires a separate current human-review record
 * bound to the exact request and exact bytes. This does not certify translated meaning.
 */
export function acceptEditorialTranslation(original:EditorialTranslationOriginal,grant:EditorialTranslationGrant|null|undefined,target:unknown,translatorVersion:unknown,now:number,response:unknown,trustedUnchangedReviews:readonly EditorialTranslationUnchangedReview[]=[]):EditorialTranslationProjection|null {
 const request=prepareEditorialTranslation(original,grant,target,translatorVersion,now);
 if(!request||!grant||!record(response)||!exact(response,['key','targetLanguage','fields','outcomes'])||response.key!==request.key||response.targetLanguage!==request.input.targetLanguage||!record(response.fields)||!record(response.outcomes))return null;
 const required=Object.keys(request.input.fields).sort();
 if(JSON.stringify(required)!==JSON.stringify(Object.keys(response.fields).sort())||JSON.stringify(required)!==JSON.stringify(Object.keys(response.outcomes).sort()))return null;
 if(!Array.isArray(trustedUnchangedReviews)||trustedUnchangedReviews.length>2)return null;
 const reviews=new Map<TranslationField,EditorialTranslationUnchangedReview>();
 for(const review of trustedUnchangedReviews){
  if(!record(review)||!exact(review,reviewKeys))return null;
  const field=review.field,reason=review.reason;
  if((field!=='title'&&field!=='summary')||!required.includes(field)||reviews.has(field)
   ||review.requestKey!==request.key||!identifier(review.decisionId)||!identifier(review.reviewerId)||(reason!=='proper-name'&&reason!=='identifier')
   ||review.approved!==true||typeof review.outputHash!=='string'||!/^[a-f0-9]{64}$/u.test(review.outputHash))return null;
  const reviewed=instant(review.reviewedAt),expires=instant(review.expiresAt);
  if(!Number.isFinite(reviewed)||!Number.isFinite(expires)||reviewed<instant(grant.reviewedAt)||reviewed>now||expires<=now||expires<=reviewed||expires>Date.parse(request.expiresAt))return null;
  reviews.set(field,Object.freeze({requestKey:request.key,field,outputHash:review.outputHash,decisionId:review.decisionId,
   reviewerId:review.reviewerId,reason,reviewedAt:new Date(reviewed).toISOString(),expiresAt:new Date(expires).toISOString(),approved:true}));
 }
 const translated:Partial<Record<TranslationField,string>>={},outcomes:Partial<Record<TranslationField,TranslationFieldOutcome>>={},unchangedReviewIds:Partial<Record<TranslationField,string>>={};
 let expires=Date.parse(request.expiresAt);
 for(const field of fields){
  const input=request.input.fields[field];if(input===undefined)continue;
  const value=response.fields[field],outcome=response.outcomes[field],review=reviews.get(field);
  if(!plain(value,bound(field)))return null;
  const same=value.trim().normalize('NFC')===input.trim().normalize('NFC');
  if(outcome==='translated'){
   if(same||review)return null;
  }else if(outcome==='unchanged'){
   if(value!==input||!review||review.outputHash!==editorialTranslationFieldHash(field,value))return null;
   unchangedReviewIds[field]=review.decisionId;expires=Math.min(expires,Date.parse(review.expiresAt));
  }else return null;
  translated[field]=value;outcomes[field]=outcome;
 }
 return Object.freeze({...request.reference,key:request.key,sourceLanguage:request.input.sourceLanguage,targetLanguage:request.input.targetLanguage,
  translated:Object.freeze(translated),outcomes:Object.freeze(outcomes),unchangedReviewIds:Object.freeze(unchangedReviewIds),
  expiresAt:new Date(expires).toISOString(),decisionId:grant.decisionId,translatorVersion:grant.translatorVersion});
}
