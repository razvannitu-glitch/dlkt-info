import {createHash} from 'node:crypto';
import {localeFromPreference,type Locale} from '../i18n/locale.js';
import {cardContent,validCard} from './card-validation.js';
import type {EvidenceCard} from './contracts.js';

export type TranslationField='title'|'summary';

/** Issued by a trusted server-side rights registry, never by a reader or provider. */
export interface EditorialTranslationGrant {
 readonly decisionId:string;
 readonly cardId:string;
 readonly identity:string;
 readonly contentHash:string;
 readonly sourceUrl:string;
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
 readonly expiresAt:string;
 readonly input:Readonly<{sourceLanguage:string;targetLanguage:Locale;fields:Readonly<Partial<Record<TranslationField,string>>>}>;
}
export interface EditorialTranslationProjection {
 readonly key:string;
 readonly cardId:string;
 readonly contentHash:string;
 readonly sourceLanguage:string;
 readonly targetLanguage:Locale;
 readonly translated:Readonly<Partial<Record<TranslationField,string>>>;
 readonly expiresAt:string;
 readonly decisionId:string;
 readonly translatorVersion:string;
}

const hash=(value:unknown):string=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const identifier=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/u.test(value);
const plain=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max&&value.trim().length>0&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Surrogate}<>]/u.test(value);
function language(value:unknown):value is string {
 if(typeof value!=='string'||value.length>35||!/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,3}$/u.test(value))return false;
 try{const parsed=new Intl.Locale(value);return parsed.language!=='und'&&parsed.toString()===value;}catch{return false;}
}
function evidence(value:unknown):boolean {
 if(typeof value!=='string'||value.length>3000)return false;
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port;}catch{return false;}
}
function instant(value:unknown):number {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(value))return NaN;
 const time=Date.parse(value);return Number.isFinite(time)&&new Date(time).toISOString()===value.replace(/Z$/u,value.includes('.')?'Z':'.000Z')?time:NaN;
}
const fields=Object.freeze(['title','summary'] as const);
const bound=(field:TranslationField):number=>field==='title'?4000:1000;
const record=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);

/**
 * A grant permits only exact reviewed public fields on the exact original revision.
 * No provider is connected here. Callers must resolve both card and grant server-side.
 * Edition provenance alone is not evidence of an individual article's language or rights.
 */
export function prepareEditorialTranslation(card:EvidenceCard,grant:EditorialTranslationGrant|null|undefined,target:unknown,translatorVersion:unknown,now:number):EditorialTranslationRequest|null {
 const locale=localeFromPreference(target);
 if(!locale||!Number.isFinite(now)||!identifier(translatorVersion)||!grant||!validCard(card)||card.kind!=='publication'||card.dateLabel!=='Published'||card.sourceState!=='verified')return null;
 if(!identifier(grant.decisionId)||grant.cardId!==card.id||grant.identity!==card.identity||grant.sourceUrl!==card.sourceUrl||grant.contentHash!==card.contentHash||hash(cardContent(card))!==card.contentHash)return null;
 if(grant.targetLanguage!==locale||grant.translatorVersion!==translatorVersion||!language(grant.sourceLanguage)||grant.sourceLanguage===locale||!evidence(grant.evidenceUrl)||grant.transmissionApproved!==true||grant.publicationApproved!==true)return null;
 const reviewed=instant(grant.reviewedAt),expires=instant(grant.expiresAt);
 if(!Number.isFinite(reviewed)||!Number.isFinite(expires)||reviewed>now||expires<=now||expires<=reviewed)return null;
 if(!Array.isArray(grant.fields)||grant.fields.length===0||grant.fields.length>2||new Set(grant.fields).size!==grant.fields.length||!grant.fields.every(field=>fields.includes(field)))return null;
 const selected=fields.filter(field=>grant.fields.includes(field));
 const input:Partial<Record<TranslationField,string>>={};
 for(const field of selected){const value=card[field];if(!plain(value,bound(field)))return null;input[field]=value;}
 const key=hash(['dlkt-editorial-translation-v1',card.id,card.identity,card.contentHash,card.sourceUrl,grant.sourceLanguage,locale,translatorVersion,selected,grant.decisionId,grant.evidenceUrl,grant.reviewedAt,grant.expiresAt]);
 return Object.freeze({key,expiresAt:grant.expiresAt,input:Object.freeze({sourceLanguage:grant.sourceLanguage,targetLanguage:locale,fields:Object.freeze(input)})});
}

/**
 * Revalidate the current card and current rights before accepting a correlated response.
 * Result is a separate, plain-text projection; never overwrite the original.
 * Linguistic/factual review and durable provider quota remain independent publication gates.
 */
export function acceptEditorialTranslation(card:EvidenceCard,grant:EditorialTranslationGrant|null|undefined,target:unknown,translatorVersion:unknown,now:number,response:unknown):EditorialTranslationProjection|null {
 const request=prepareEditorialTranslation(card,grant,target,translatorVersion,now);
 if(!request||!grant||!record(response)||Object.keys(response).length!==3||response.key!==request.key||response.targetLanguage!==request.input.targetLanguage||!record(response.fields))return null;
 const required=Object.keys(request.input.fields).sort(),provided=Object.keys(response.fields).sort();
 if(JSON.stringify(required)!==JSON.stringify(provided))return null;
 const translated:Partial<Record<TranslationField,string>>={};
 for(const field of fields){
  const original=request.input.fields[field];if(original===undefined)continue;
  const value=response.fields[field];if(!plain(value,bound(field))||value.trim().normalize('NFC')===original.trim().normalize('NFC'))return null;
  translated[field]=value;
 }
 return Object.freeze({key:request.key,cardId:card.id,contentHash:card.contentHash,sourceLanguage:request.input.sourceLanguage,targetLanguage:request.input.targetLanguage,translated:Object.freeze(translated),expiresAt:request.expiresAt,decisionId:grant.decisionId,translatorVersion:grant.translatorVersion});
}
