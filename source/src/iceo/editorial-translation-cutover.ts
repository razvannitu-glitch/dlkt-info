import {createHash,createPublicKey,verify} from 'node:crypto';
import {LOCALES} from '../i18n/locale.js';
import {grantForOriginal,grantListsTarget} from './editorial-article-grant.js';
import {EDITORIAL_TRANSLATION_TRANSLATOR_VERSION,type EditorialTranslationReadyConfiguration} from './editorial-translation-configuration.js';
import {EditorialTranslationError,editorialExact,editorialHash,editorialInstant,editorialObject} from './editorial-translation-contracts.js';
import {editorialInputCodepoints} from './editorial-translation-google.js';
import type {EditorialTranslationRightsSnapshot} from './editorial-translation-registry.js';
import {paidEditorialArticle,prepareEditorialReading,type EditorialPaidArticle,type EditorialTranslationRequest} from './editorial-translation.js';
import type {NewsStorySource} from './news-page-contracts.js';

const digest=(value:string):string=>createHash('sha256').update(value,'utf8').digest('hex');
const deny=():never=>{throw new EditorialTranslationError('TRANSLATION_STORAGE_UNAVAILABLE');};
const objectKeys=['key','owner','codepoints','expiresAt','dispatchBefore','buckets'] as const;
const receiptKeys=['charge','entry'] as const;
export interface EditorialCutoverAudit {
 readonly originals:readonly NewsStorySource[];
 /** Exact private v1 charge and matching v1 cache entry from the signed operational snapshot. */
 readonly receipts:readonly {readonly charge:unknown;readonly entry:unknown}[];
 readonly signature:string;
}
export interface EditorialCutoverCoverage {
 readonly since:number;
 readonly evidenceHash:string;
}
export interface EditorialCutoverLink {
 readonly paid:EditorialPaidArticle;
 readonly legacyKey:string;
 readonly response:unknown|null;
 readonly owner:string;
 readonly codepoints:number;
}
/** Operators sign these exact bytes with Ed25519. Private originals and results
 * enter only the digest; the signed proof and durable coverage contain no text. */
export function editorialCutoverStatement(configuration:EditorialTranslationReadyConfiguration,bookHash:string,cutoverAt:number,
 audit:Pick<EditorialCutoverAudit,'originals'|'receipts'>):string{
 return digest(JSON.stringify(['dlkt-editorial-paid-cutover-v1',configuration.projectId,configuration.budgetId,
  configuration.registrySha256,bookHash,cutoverAt,audit.originals,audit.receipts]));
}
interface Candidate {readonly request:EditorialTranslationRequest;readonly paid:EditorialPaidArticle;readonly authority:Record<string,unknown>}
function previousKey(candidate:Candidate,expiresAt:number):string{
 const {request,authority}=candidate;
 return digest(JSON.stringify(['dlkt-editorial-translation-v3',request.reference,new Date(expiresAt).toISOString(),request.sourceMode,
  request.input.sourceLanguage,request.input.targetLanguage,request.translatorVersion,Object.keys(request.input.fields),
  request.decisionId,authority.evidenceUrl,authority.reviewedAt,authority.expiresAt]));
}
function candidates(originals:readonly NewsStorySource[],rights:EditorialTranslationRightsSnapshot,now:number):Candidate[]{
 if(originals.length===0||originals.length>16)return deny();
 const values:Candidate[]=[];
 for(const original of originals){
  for(const grant of rights.grants){
   if(!editorialObject(grant))continue;
   for(const {code:locale} of LOCALES){
    if(!grantListsTarget(grant,locale))continue;
    const authority=grantForOriginal(grant,original,locale);
    if(!authority)continue;
    const request=prepareEditorialReading(original,authority,locale,EDITORIAL_TRANSLATION_TRANSLATOR_VERSION,now);
    if(!request)continue;
    const paid=paidEditorialArticle(original,request,[editorialInstant(authority.expiresAt),editorialInstant(rights.expiresAt)]);
    if(!paid||values.some(row=>row.paid.key===paid.key))return deny();
    values.push({request,paid,authority});
   }
  }
 }
 return values;
}
function fingerprintCharge(raw:Record<string,unknown>):string {
 return digest(JSON.stringify(objectKeys.map(key=>raw[key])));
}
/** The full current-month spend must equal unique signed charge records on both
 * metrics. Every live v1 debit in the same month must be present, and every
 * historic key must recompute from an exact currently reviewed article and target. */
export function verifyEditorialCutoverAudit(configuration:EditorialTranslationReadyConfiguration,rights:EditorialTranslationRightsSnapshot,
 book:Record<string,unknown>,bookHash:string,cutoverAt:number,now:number,audit:EditorialCutoverAudit,trustedPublicKey:string):
 Readonly<{coverage:EditorialCutoverCoverage;links:EditorialCutoverLink[]}>{
 if(!Array.isArray(audit.originals)||!Array.isArray(audit.receipts)||audit.receipts.length>256||rights.digest!==configuration.registrySha256
  ||!Array.isArray(book.counters)||!Array.isArray(book.charges)||typeof audit.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/u.test(audit.signature))return deny();
 const evidenceHash=editorialCutoverStatement(configuration,bookHash,cutoverAt,audit);
 try{
  const key=createPublicKey(trustedPublicKey);
  if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(evidenceHash,'utf8'),key,Buffer.from(audit.signature,'base64')))return deny();
 }catch{return deny();}
 const month=new Date(now).toISOString().slice(0,7),window='M:'+month,since=Date.parse(month+'-01T00:00:00.000Z')+300000;
 if(new Date(cutoverAt).toISOString().slice(0,7)!==month)return deny();
 const counter=book.counters.filter(editorialObject).find(entry=>entry.key===window);
 const permitted=candidates(audit.originals,rights,now),entries=new Map<string,string>(),links:EditorialCutoverLink[]=[];
 let points=0;
 for(const receipt of audit.receipts){
  if(!editorialObject(receipt)||!editorialExact(receipt,receiptKeys))return deny();
  const charge=receipt.charge,entry=receipt.entry;
  if(!editorialObject(charge)||!editorialExact(charge,objectKeys)||!editorialHash(charge.key)||entries.has(charge.key)
   ||typeof charge.owner!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(charge.owner)
   ||typeof charge.codepoints!=='number'||!Number.isSafeInteger(charge.codepoints)||charge.codepoints<1
   ||typeof charge.expiresAt!=='number'||!Number.isSafeInteger(charge.expiresAt)||!Number.isFinite(new Date(charge.expiresAt).getTime())
   ||typeof charge.dispatchBefore!=='number'||!Number.isSafeInteger(charge.dispatchBefore)||charge.dispatchBefore>charge.expiresAt
   ||!Array.isArray(charge.buckets)||!charge.buckets.includes(window)||!editorialObject(entry)||entry.key!==charge.key
   ||entry.owner!==charge.owner||entry.codepoints!==charge.codepoints||entry.expiresAt!==charge.expiresAt
   ||entry.dispatchBefore!==null&&entry.dispatchBefore!==charge.dispatchBefore
   ||!['reserved','dispatched','complete','failed'].includes(String(entry.state)))return deny();
  const matches=permitted.filter(candidate=>previousKey(candidate,charge.expiresAt as number)===charge.key
   &&editorialInputCodepoints(candidate.request)===charge.codepoints);
  const match=matches[0];
  if(matches.length!==1||!match)return deny();
  let response:unknown=null;
  if(entry.state==='complete'){
   if(typeof entry.response!=='string'||Buffer.byteLength(entry.response,'utf8')>90000||!editorialHash(entry.responseHash)
    ||digest(entry.response)!==entry.responseHash||entry.failure!==null||entry.dispatchBefore===null)return deny();
   try{response=JSON.parse(entry.response) as unknown;}catch{return deny();}
   if(!editorialObject(response)||response.key!==charge.key||response.targetLanguage!==match.request.input.targetLanguage)return deny();
   response={...response,key:match.paid.key};
  }else if(entry.response!==null||entry.responseHash!==null)return deny();
  points+=charge.codepoints;entries.set(charge.key,fingerprintCharge(charge));
  links.push({paid:match.paid,legacyKey:charge.key,owner:charge.owner,codepoints:charge.codepoints,response});
 }
 if((counter?.providers??0)!==entries.size||(counter?.codepoints??0)!==points)return deny();
 for(const charge of book.charges){
  if(!editorialObject(charge)||!Array.isArray(charge.buckets)||!editorialHash(charge.key))return deny();
  if(charge.buckets.includes(window)&&entries.get(charge.key)!==fingerprintCharge(charge))return deny();
 }
 return {coverage:{since,evidenceHash},links};
}
