import {createHash} from 'node:crypto';
import type {OperationalLedgerStorage} from '../operational-ledger/contracts.js';
import type {EditorialTranslationReadyConfiguration} from './editorial-translation-configuration.js';
import {editorialTranslationRoot} from './editorial-translation-configuration.js';
import {EDITORIAL_TRANSLATION_PROVIDER,EditorialTranslationError,editorialExact,editorialInstant,editorialObject} from './editorial-translation-contracts.js';

export const EDITORIAL_TRANSLATION_REGISTRY_VERSION='dlkt-editorial-rights-1' as const;
export interface EditorialTranslationRightsSnapshot {
 readonly revision:number;
 readonly digest:string;
 readonly expiresAt:string;
 readonly grants:readonly unknown[];
 readonly unchangedReviews:readonly unknown[];
}
export interface EditorialTranslationRightsRegistry {
 read(now:number):Promise<EditorialTranslationRightsSnapshot>;
}
const fail=():never=>{throw new EditorialTranslationError('TRANSLATION_RIGHTS_UNAVAILABLE');};
/** Read-only authority. The runtime never creates permissions, reviews or provider/billing approval. */
export function createEditorialTranslationRightsRegistry(storage:OperationalLedgerStorage,configuration:EditorialTranslationReadyConfiguration):EditorialTranslationRightsRegistry {
 const path=editorialTranslationRoot(configuration.instanceId)+'/rights.json';
 return Object.freeze({async read(now:number):Promise<EditorialTranslationRightsSnapshot>{
  if(!Number.isFinite(now))return fail();
  let body:string;
  try{
   const stored=await storage.read(path);
   if(!stored||stored.pathname!==path||typeof stored.body!=='string'||Buffer.byteLength(stored.body,'utf8')>262144)return fail();
   body=stored.body;
  }catch{return fail();}
  if(createHash('sha256').update(body,'utf8').digest('hex')!==configuration.registrySha256)return fail();
  let value:unknown;try{value=JSON.parse(body) as unknown;}catch{return fail();}
  if(!editorialObject(value)||!editorialExact(value,['version','instanceId','budgetId','revision','reviewedAt','expiresAt','provider','grants','unchangedReviews'])
   ||value.version!==EDITORIAL_TRANSLATION_REGISTRY_VERSION||value.instanceId!==configuration.instanceId||value.budgetId!==configuration.budgetId
   ||typeof value.revision!=='number'||!Number.isSafeInteger(value.revision)||value.revision<1
   ||!Array.isArray(value.grants)||value.grants.length>1024||!value.grants.every(editorialObject)
   ||!Array.isArray(value.unchangedReviews)||value.unchangedReviews.length>2048||!value.unchangedReviews.every(editorialObject)
   ||!editorialObject(value.provider)||!editorialExact(value.provider,['id','projectId','decisionId','reviewedAt','expiresAt','transmissionApproved','billingApproved','storageApproved']))return fail();
  const provider=value.provider,reviewed=editorialInstant(value.reviewedAt),expires=editorialInstant(value.expiresAt);
  const providerReviewed=editorialInstant(provider.reviewedAt),providerExpires=editorialInstant(provider.expiresAt);
  if(!Number.isFinite(reviewed)||!Number.isFinite(expires)||!Number.isFinite(providerReviewed)||!Number.isFinite(providerExpires)
   ||reviewed>now||reviewed<providerReviewed||expires<=now||expires<=reviewed||providerReviewed>now||providerExpires<=now||expires>providerExpires
   ||provider.id!==EDITORIAL_TRANSLATION_PROVIDER||provider.projectId!==configuration.projectId||provider.decisionId!==configuration.providerApprovalId
   ||provider.transmissionApproved!==true||provider.billingApproved!==true||provider.storageApproved!==true)return fail();
  return Object.freeze({revision:value.revision,digest:configuration.registrySha256,expiresAt:new Date(expires).toISOString(),
   grants:Object.freeze([...value.grants]),unchangedReviews:Object.freeze([...value.unchangedReviews])});
 }});
}
