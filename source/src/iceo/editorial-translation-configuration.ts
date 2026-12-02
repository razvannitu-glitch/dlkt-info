import type {OperationalLedgerAuth} from '../operational-ledger/configuration.js';
import {editorialHash} from './editorial-translation-contracts.js';

export const EDITORIAL_TRANSLATION_TRANSLATOR_VERSION='google-basic-v2-nmt-plain-20261202' as const;
export const EDITORIAL_TRANSLATION_ROOT='dlkt-info/editorial-translation/v1' as const;
export interface EditorialTranslationLimits {
 readonly dailyCodepoints:number;
 readonly monthlyCodepoints:number;
 readonly minuteCodepoints:number;
 readonly minuteProviderRequests:number;
 readonly minuteReads:number;
 readonly monthlyReads:number;
}
export interface EditorialTranslationReadyConfiguration {
 readonly state:'ready';
 readonly instanceId:string;
 readonly budgetId:string;
 readonly projectId:string;
 readonly registrySha256:string;
 readonly providerApprovalId:string;
 readonly apiKey:string;
 readonly auth:OperationalLedgerAuth;
 readonly origins:readonly string[];
 readonly limits:EditorialTranslationLimits;
}
export type EditorialTranslationConfiguration=EditorialTranslationReadyConfiguration
 |Readonly<{state:'disabled'|'blocked';code:'TRANSLATION_DISABLED'}>;
const disabled=Object.freeze({state:'disabled',code:'TRANSLATION_DISABLED'} as const);
const blocked=Object.freeze({state:'blocked',code:'TRANSLATION_DISABLED'} as const);
const identifier=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(value);
const secret=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length>=20&&value.length<=max&&value.trim()===value&&!/[\u0000-\u0020\u007f]/u.test(value);
function limit(value:string|undefined,max:number):number|null {
 if(typeof value!=='string'||!/^[1-9]\d{0,8}$/u.test(value))return null;
 const number=Number(value);return Number.isSafeInteger(number)&&number<=max?number:null;
}
export function readEditorialTranslationConfiguration(environment:Readonly<Record<string,string|undefined>>):EditorialTranslationConfiguration {
 const flag=environment.DLKT_INFO_TRANSLATION_ENABLED;
 if(flag===undefined||flag===''||flag==='0')return disabled;
 if(flag!=='1')return blocked;
 const budgetId=environment.DLKT_INFO_TRANSLATION_BUDGET_ID;
 const instanceId=environment.DLKT_INFO_TRANSLATION_INSTANCE_ID,projectId=environment.DLKT_INFO_TRANSLATION_PROJECT_ID;
 const registrySha256=environment.DLKT_INFO_TRANSLATION_REGISTRY_SHA256,providerApprovalId=environment.DLKT_INFO_TRANSLATION_PROVIDER_APPROVAL_ID;
 const apiKey=environment.DLKT_INFO_TRANSLATION_GOOGLE_API_KEY;
 if(typeof instanceId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(instanceId)
  ||typeof budgetId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(budgetId)
  ||typeof projectId!=='string'||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/u.test(projectId)
  ||!editorialHash(registrySha256)||!identifier(providerApprovalId)||!secret(apiKey,256)||!/^[A-Za-z0-9_-]+$/u.test(apiKey))return blocked;
 const dailyCodepoints=limit(environment.DLKT_INFO_TRANSLATION_DAILY_CODEPOINT_LIMIT,10_000_000);
 const monthlyCodepoints=limit(environment.DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT,100_000_000);
 const minuteCodepoints=limit(environment.DLKT_INFO_TRANSLATION_MINUTE_CODEPOINT_LIMIT,100_000);
 const minuteProviderRequests=limit(environment.DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT,100);
 const monthlyReads=limit(environment.DLKT_INFO_TRANSLATION_MONTHLY_READ_LIMIT,1000000);
 const minuteReads=limit(environment.DLKT_INFO_TRANSLATION_MINUTE_READ_LIMIT,1000);
 if(dailyCodepoints===null||monthlyCodepoints===null||minuteCodepoints===null||minuteProviderRequests===null||minuteReads===null||monthlyReads===null
  ||monthlyCodepoints<dailyCodepoints||dailyCodepoints<minuteCodepoints||minuteReads<minuteProviderRequests||monthlyReads<minuteReads)return blocked;
 let rawOrigins:unknown;
 try{rawOrigins=JSON.parse(environment.DLKT_INFO_TRANSLATION_ALLOWED_ORIGINS??'');}catch{return blocked;}
 if(!Array.isArray(rawOrigins)||rawOrigins.length===0||rawOrigins.length>4)return blocked;
 const origins:string[]=[];
 for(const raw of rawOrigins){
  if(typeof raw!=='string'||raw.length>300)return blocked;
  try{const url=new URL(raw);if(url.protocol!=='https:'||url.origin!==raw||url.username||url.password||url.port||!url.hostname.includes('.')||origins.includes(raw))return blocked;}
  catch{return blocked;}origins.push(raw);
 }
 let auth:OperationalLedgerAuth;
 const storeId=environment.DLKT_INFO_TRANSLATION_STORE_ID,oidcToken=environment.VERCEL_OIDC_TOKEN,token=environment.DLKT_INFO_TRANSLATION_BLOB_TOKEN;
 if(typeof storeId==='string'&&/^[A-Za-z0-9_-]{8,128}$/u.test(storeId)&&secret(oidcToken,16384))auth=Object.freeze({mode:'oidc',storeId,oidcToken});
 else if(typeof token==='string'&&/^vercel_blob_rw_[A-Za-z0-9_=-]{20,4096}$/u.test(token))auth=Object.freeze({mode:'token',token});
 else return blocked;
 return Object.freeze({state:'ready',instanceId,budgetId,projectId,registrySha256,providerApprovalId,apiKey,auth,origins:Object.freeze(origins),
  limits:Object.freeze({dailyCodepoints,monthlyCodepoints,minuteCodepoints,minuteProviderRequests,minuteReads,monthlyReads})});
}
export function editorialTranslationRoot(instanceId:string):string {
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(instanceId))throw Error('TRANSLATION_CONFIGURATION_INVALID');
 return EDITORIAL_TRANSLATION_ROOT+'/'+instanceId;
}

/** A provider project shares one budget and claim namespace across application instance IDs. */
export function editorialTranslationBudgetRoot(projectId:string):string {
 if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/u.test(projectId))throw Error('TRANSLATION_CONFIGURATION_INVALID');
 return 'dlkt-info/editorial-translation-budget/v1/'+projectId;
}
