import {localeFromPreference,type Locale} from '../i18n/locale.js';
import type {TranslationField,TranslationFieldOutcome} from './editorial-translation.js';
import type {LocalNewsArticle} from '../local/news-policy.js';

export const EDITORIAL_TRANSLATION_VERSION='dlkt-editorial-reading-1' as const;
export const EDITORIAL_TRANSLATION_ROUTE='/api/news-translate' as const;
export const EDITORIAL_TRANSLATION_MARKER='editorial-reading-v1' as const;
export const EDITORIAL_ORIGINAL_CONTENT_HEADER='x-dlkt-original-content-sha256' as const;
/** Keep the local article identity identical on the server and in the reader.
 * A feed revision alone does not bind the selected title, excerpt or attribution. */
export function editorialLocalContentPayload(article:LocalNewsArticle):string {
 return JSON.stringify(['dlkt-editorial-local-content-v1',article.id,article.sourceId,article.cityId,article.url,
  article.title,article.summary??null,article.publisher,article.publishedAt,article.byline??null,article.licenseUrl??null,
  article.documentHash,article.documentUrl,article.attribution]);
}
export const EDITORIAL_TRANSLATION_PROVIDER='google-basic-v2-nmt' as const;
export const EDITORIAL_TRANSLATION_FIELDS=Object.freeze(['title','summary'] as const);
export const EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES=65536;
export const EDITORIAL_TRANSLATION_MAX_INPUT_CODEPOINTS=5000;
export const EDITORIAL_TRANSLATION_OUTPUT_LIMITS=Object.freeze({title:12000,summary:4000});
export const EDITORIAL_TRANSLATION_REQUEST_TIMEOUT_MS=12000;

export type EditorialTranslationErrorCode='TRANSLATION_DISABLED'|'TRANSLATION_INVALID_REQUEST'|'TRANSLATION_ORIGIN_REJECTED'
 |'TRANSLATION_SOURCE_UNAVAILABLE'|'TRANSLATION_NO_REVIEWED_GRANT'|'TRANSLATION_RIGHTS_UNAVAILABLE'|'TRANSLATION_RIGHTS_CHANGED'|'TRANSLATION_STORAGE_UNAVAILABLE'
 |'TRANSLATION_RATE_LIMITED'|'TRANSLATION_BUDGET_EXHAUSTED'|'TRANSLATION_PENDING'|'TRANSLATION_PREVIOUS_ATTEMPT'
 |'TRANSLATION_PROVIDER_UNAVAILABLE'|'TRANSLATION_PROVIDER_INVALID'|'TRANSLATION_PROVIDER_TIMEOUT'
 |'TRANSLATION_OUTPUT_REJECTED'|'TRANSLATION_LANGUAGE_UNSUPPORTED'|'TRANSLATION_TIMEOUT';
export class EditorialTranslationError extends Error {
 constructor(readonly code:EditorialTranslationErrorCode){super(code);this.name='EditorialTranslationError';}
}
export const editorialObject=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export const editorialExact=(value:Record<string,unknown>,keys:readonly string[]):boolean=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
export const editorialPlainText=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max&&value.trim().length>0
 &&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Surrogate}<>]/u.test(value);
export function editorialLanguage(value:unknown):value is string {
 if(typeof value!=='string'||value.length>35||!/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,3}$/u.test(value)
  ||['und','mul','zxx'].includes(value.split('-')[0]??''))return false;
 try{return new Intl.Locale(value).toString()===value;}catch{return false;}
}
/** Current targets select a language; Chinese script choices remain distinct. */
export function editorialSameLanguage(source:string,target:Locale):boolean {
 try{
  const locale=new Intl.Locale(source);
  if(target==='zh-Hans'||target==='zh-Hant'){
   if(locale.language!=='zh')return false;
   const script=locale.script??(['TW','HK','MO'].includes(locale.region??'')?'Hant':'Hans');
   return target==='zh-'+script;
  }
  return locale.language===target;
 }catch{return false;}
}
export const editorialHash=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);
export function editorialInstant(value:unknown):number {
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value))return NaN;
 const time=Date.parse(value);return Number.isFinite(time)&&new Date(time).toISOString()===value?time:NaN;
}
export const ARTICLE_TEXT_POLICY='360info-article-text-v1' as const;
export interface EditorialTranslationQuery {
 readonly articlePolicy?:typeof ARTICLE_TEXT_POLICY;
 readonly id:string;
 readonly revision:string;
 readonly cityId:string|null;
 readonly epoch:string|null;
 readonly targetLanguage:Locale;
}
export function validEditorialTranslationQuery(value:unknown):value is EditorialTranslationQuery {
 if(!editorialObject(value)||!editorialExact(value,['id','revision','cityId','epoch','targetLanguage',...(Object.hasOwn(value,'articlePolicy')?['articlePolicy']:[])])
  ||Object.hasOwn(value,'articlePolicy')&&(value.articlePolicy!==ARTICLE_TEXT_POLICY||value.cityId!==null)
  ||typeof value.id!=='string'||!editorialHash(value.revision)||typeof value.targetLanguage!=='string'||localeFromPreference(value.targetLanguage)!==value.targetLanguage
  ||value.epoch!==null&&(typeof value.epoch!=='string'||!/^[1-9]\d{0,15}$/u.test(value.epoch)||!Number.isSafeInteger(Number(value.epoch))))return false;
 if(value.cityId===null)return /^[a-f0-9]{24}$/u.test(value.id);
 return typeof value.cityId==='string'&&/^[1-9]\d{0,11}$/u.test(value.cityId)
  &&new RegExp('^local-news:'+value.cityId+':[a-z0-9-]{1,80}:[a-f0-9]{24}$','u').test(value.id)&&value.id.length<=100;
}
export function parseEditorialTranslationQuery(input:string):EditorialTranslationQuery {
 if(typeof input!=='string'||input.length>768||!input.startsWith('/')||input.startsWith('//')||/[\u0000-\u0020\u007f#]/u.test(input))
  throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
 let url:URL;try{url=new URL(input,'https://translation.invalid');}catch{throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');}
 if(url.pathname!==EDITORIAL_TRANSLATION_ROUTE||url.hash||url.origin!=='https://translation.invalid')throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
 const allowed=['id','revision','city','epoch','target','articlePolicy'],params=url.searchParams;
 if([...params.keys()].some(key=>!allowed.includes(key)||params.getAll(key).length!==1)
  ||!['id','revision','target'].every(key=>params.has(key)))throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
 const query:unknown={id:params.get('id'),revision:params.get('revision'),cityId:params.get('city'),epoch:params.get('epoch'),targetLanguage:params.get('target'),...(params.has('articlePolicy')?{articlePolicy:params.get('articlePolicy')}:{})};
 if(!validEditorialTranslationQuery(query))throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
 return Object.freeze({...query});
}
export function editorialTranslationUrl(query:EditorialTranslationQuery):string {
 if(!validEditorialTranslationQuery(query))throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
 const params=new URLSearchParams({id:query.id,revision:query.revision,target:query.targetLanguage});
 if(query.cityId!==null)params.set('city',query.cityId);if(query.epoch!==null)params.set('epoch',query.epoch);
 if(query.articlePolicy)params.set('articlePolicy',query.articlePolicy);
 return EDITORIAL_TRANSLATION_ROUTE+'?'+params.toString();
}
export interface EditorialTranslationSuccess {
 readonly version:typeof EDITORIAL_TRANSLATION_VERSION;
 readonly status:'translated'|'original'|'reviewed';
 readonly query:EditorialTranslationQuery;
 readonly key:string;
 readonly expiresAt:string;
 readonly provider:typeof EDITORIAL_TRANSLATION_PROVIDER|null;
 readonly fields:Readonly<Partial<Record<TranslationField,string>>>;
 readonly outcomes:Readonly<Partial<Record<TranslationField,TranslationFieldOutcome>>>;
 readonly sourceLanguages:Readonly<Partial<Record<TranslationField,string>>>;
}
export interface EditorialTranslationUnavailable {
 readonly version:typeof EDITORIAL_TRANSLATION_VERSION;
 readonly status:'unavailable'|'pending';
 readonly code:EditorialTranslationErrorCode;
 readonly retryAfter:number|null;
}
export type EditorialTranslationReply=EditorialTranslationSuccess|EditorialTranslationUnavailable;
const errorCodes:readonly EditorialTranslationErrorCode[]=[
 'TRANSLATION_DISABLED','TRANSLATION_INVALID_REQUEST','TRANSLATION_ORIGIN_REJECTED','TRANSLATION_SOURCE_UNAVAILABLE',
 'TRANSLATION_NO_REVIEWED_GRANT','TRANSLATION_RIGHTS_UNAVAILABLE','TRANSLATION_RIGHTS_CHANGED','TRANSLATION_STORAGE_UNAVAILABLE','TRANSLATION_RATE_LIMITED',
 'TRANSLATION_BUDGET_EXHAUSTED','TRANSLATION_PENDING','TRANSLATION_PREVIOUS_ATTEMPT','TRANSLATION_PROVIDER_UNAVAILABLE',
 'TRANSLATION_PROVIDER_INVALID','TRANSLATION_PROVIDER_TIMEOUT','TRANSLATION_OUTPUT_REJECTED','TRANSLATION_LANGUAGE_UNSUPPORTED','TRANSLATION_TIMEOUT',
];
export const editorialErrorCode=(value:unknown):value is EditorialTranslationErrorCode=>errorCodes.some(code=>code===value);
export function sameEditorialQuery(a:EditorialTranslationQuery,b:EditorialTranslationQuery):boolean {
 return a.id===b.id&&a.revision===b.revision&&a.cityId===b.cityId&&a.epoch===b.epoch&&a.targetLanguage===b.targetLanguage&&a.articlePolicy===b.articlePolicy;
}
export function validEditorialTranslationReply(value:unknown,query:EditorialTranslationQuery,now:number):value is EditorialTranslationReply {
 if(!Number.isFinite(now)||!validEditorialTranslationQuery(query)||!editorialObject(value)||value.version!==EDITORIAL_TRANSLATION_VERSION)return false;
 if(value.status==='unavailable'||value.status==='pending')return editorialExact(value,['version','status','code','retryAfter'])
  &&errorCodes.some(code=>code===value.code)&&(value.status==='pending')===(value.code==='TRANSLATION_PENDING')
  &&(value.retryAfter===null||typeof value.retryAfter==='number'&&Number.isSafeInteger(value.retryAfter)&&value.retryAfter>=1&&value.retryAfter<=3600);
 if(!['translated','original','reviewed'].includes(String(value.status))||!editorialExact(value,['version','status','query','key','expiresAt','provider','fields','outcomes','sourceLanguages'])
  ||!validEditorialTranslationQuery(value.query)||!sameEditorialQuery(value.query,query)||!editorialHash(value.key)
  ||editorialInstant(value.expiresAt)<=now||!Number.isFinite(editorialInstant(value.expiresAt))
  ||value.provider!==null&&value.provider!==EDITORIAL_TRANSLATION_PROVIDER
  ||!editorialObject(value.fields)||!editorialObject(value.outcomes)||!editorialObject(value.sourceLanguages))return false;
 const names=Object.keys(value.fields).sort();
 if(names.length===0||names.length>2||names.some(name=>name!=='title'&&name!=='summary')
  ||JSON.stringify(names)!==JSON.stringify(Object.keys(value.outcomes).sort())||JSON.stringify(names)!==JSON.stringify(Object.keys(value.sourceLanguages).sort()))return false;
 let transformed=false,translated=false;
 for(const field of EDITORIAL_TRANSLATION_FIELDS){
  const text=value.fields[field];if(text===undefined)continue;
  const outcome=value.outcomes[field],sourceLanguage=value.sourceLanguages[field];
  if(!editorialPlainText(text,EDITORIAL_TRANSLATION_OUTPUT_LIMITS[field])||!editorialLanguage(sourceLanguage)||!['translated','unchanged','original'].includes(String(outcome)))return false;
  if(outcome==='original'){if(!editorialSameLanguage(sourceLanguage,query.targetLanguage))return false;}
  else{if(editorialSameLanguage(sourceLanguage,query.targetLanguage))return false;transformed=true;if(outcome==='translated')translated=true;}
 }
 return value.status==='original'?!transformed:value.provider===EDITORIAL_TRANSLATION_PROVIDER&&(value.status==='translated'?translated:transformed&&!translated);
}
export function editorialTranslationFailure(code:EditorialTranslationErrorCode):EditorialTranslationUnavailable {
 return Object.freeze({version:EDITORIAL_TRANSLATION_VERSION,status:code==='TRANSLATION_PENDING'?'pending':'unavailable',code,
  retryAfter:code==='TRANSLATION_PENDING'?3:code==='TRANSLATION_RATE_LIMITED'?60:null});
}

/** An exact prepared provider reading is neither an authored brief nor a translation grant.
 * A headline-only receipt is possible only for an original without any summary. */
export interface PreparedTranslationReading {
 readonly contentHash:string;
 readonly reading:EditorialTranslationSuccess;
}
export type EditorialOriginalContentBinding=Readonly<{hash:string}>|Readonly<{localPayload:string}>;
export interface EditorialTranslationReferenceContext {
 readonly query:EditorialTranslationQuery;
 readonly originalFields:Readonly<Partial<Record<TranslationField,string>>>;
 readonly contentBinding?:EditorialOriginalContentBinding;
}
export type PreparedTranslationShape='pair'|'headline';
const canonicalReadingText=(value:string):string=>value.normalize('NFC').trim().replace(/\s+/gu,' ');
export const sameEditorialReadingText=(a:string,b:string):boolean=>canonicalReadingText(a)===canonicalReadingText(b);
/** A transformed headline and excerpt must not collapse into one repeated field.
 * Exact original text and separately authorized single fields retain their existing rights. */
export function collapsedEditorialTranslation(reply:EditorialTranslationSuccess):boolean {
 const {title,summary}=reply.fields;
 return reply.status!=='original'&&typeof title==='string'&&typeof summary==='string'&&sameEditorialReadingText(title,summary);
}
/** Missing summary is distinct from a duplicate or unsupported summary, which
 * must not be quietly turned into a headline-only reading. */
export function preparedTranslationShape(fields:Readonly<Partial<Record<TranslationField,string>>>):PreparedTranslationShape|null {
 const {title,summary}=fields;
 if(!editorialPlainText(title,4000))return null;
 if(summary===undefined)return 'headline';
 return editorialPlainText(summary,1000)&&!sameEditorialReadingText(title,summary)?'pair':null;
}
export function matchesEditorialOriginal(reply:EditorialTranslationSuccess,context:EditorialTranslationReferenceContext):boolean {
 return !collapsedEditorialTranslation(reply)&&EDITORIAL_TRANSLATION_FIELDS.every(field=>{
  const text=reply.fields[field];if(text===undefined)return true;
  const original=context.originalFields[field];if(original===undefined)return false;
  return reply.outcomes[field]==='translated'?!sameEditorialReadingText(text,original):text===original;
 });
}
/** Local article content hashes also require the asynchronous digest check
 * at presentation; a feed document hash alone does not establish a binding. */
export function validPreparedTranslationReading(value:unknown,context:EditorialTranslationReferenceContext,now:number):value is PreparedTranslationReading {
 if(!editorialObject(value)||!editorialExact(value,['contentHash','reading'])||!editorialHash(value.contentHash)
  ||!context.contentBinding||('hash' in context.contentBinding&&value.contentHash!==context.contentBinding.hash)
  ||!validEditorialTranslationReply(value.reading,context.query,now))return false;
 const reading=value.reading;
 if(reading.status!=='translated'&&reading.status!=='original'||reading.status==='original'&&reading.provider!==null)return false;
 const shape=preparedTranslationShape(context.originalFields);
 if(shape===null||typeof reading.fields.title!=='string'||reading.outcomes.title!=='translated'&&reading.outcomes.title!=='original')return false;
 const {title,summary}=reading.fields;
 return (shape==='headline'?summary===undefined:typeof summary==='string'&&!sameEditorialReadingText(title,summary)
  &&(reading.outcomes.summary==='translated'||reading.outcomes.summary==='original'))&&matchesEditorialOriginal(reading,context);
}
