import {createHash} from 'node:crypto';
import type {OperationalLedgerAuth} from '../operational-ledger/configuration.js';
import type {OperationalLedgerRecord,OperationalLedgerStorage} from '../operational-ledger/contracts.js';
import {
 editorialTranslationBudgetRoot,editorialTranslationRoot,readEditorialTranslationConfiguration,
 type EditorialTranslationReadyConfiguration,
} from './editorial-translation-configuration.js';
import {editorialExact,editorialObject} from './editorial-translation-contracts.js';
import {createEditorialTranslationRightsRegistry} from './editorial-translation-registry.js';
import {editorialTranslationInitialBudget,verifyEditorialTranslationBudget} from './editorial-translation-store.js';

const PROJECT_ID='prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P';
const VERSION='dlkt-editorial-initialization-1';
const MAX_BYTES=262144;
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(value);
const hash=(body:string):string=>createHash('sha256').update(body,'utf8').digest('hex');
type Code='TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID'|'TRANSLATION_BOOTSTRAP_RIGHTS_INVALID'
 |'TRANSLATION_BOOTSTRAP_STATE_CONFLICT'|'TRANSLATION_BOOTSTRAP_STORAGE_UNAVAILABLE'|'TRANSLATION_BOOTSTRAP_READBACK_INVALID';
class BootstrapError extends Error {
 readonly code:Code;
 constructor(code:Code){super(code);this.name='EditorialTranslationBootstrapError';this.code=code;}
}
const fail=(code:Code):never=>{throw new BootstrapError(code);};
function instant(clock:()=>number):number {
 const value=clock();
 if(!Number.isSafeInteger(value)||value<0)return fail('TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID');
 return value;
}
interface Authority {
 readonly version:typeof VERSION;
 readonly operationId:string;
 readonly storeId:string;
 readonly projectId:string;
 readonly instanceId:string;
 readonly budgetId:string;
 readonly registrySha256:string;
 readonly limitsSha256:string;
}
export interface EditorialTranslationBootstrapReceipt {
 readonly status:'editorial-translation-initialized';
 readonly operationId:string;
 readonly storeId:string;
 readonly instanceId:string;
 readonly budgetId:string;
 readonly registrySha256:string;
 readonly initializationSha256:string;
 readonly budgetSha256:string;
 readonly budgetCreated:boolean;
 readonly rightsCreated:boolean;
 readonly providerCalls:0;
}
function record(value:OperationalLedgerRecord|null,path:string):OperationalLedgerRecord {
 if(value===null||value.pathname!==path||typeof value.body!=='string'||Buffer.byteLength(value.body,'utf8')>MAX_BYTES
  ||typeof value.etag!=='string'||value.etag.length===0||value.etag.length>512||/[\u0000-\u001f\u007f]/u.test(value.etag))
  return fail('TRANSLATION_BOOTSTRAP_READBACK_INVALID');
 return value;
}
function verifyInitialization(value:OperationalLedgerRecord,path:string,authority:Authority,now:number):void {
 let parsed:unknown;
 try{parsed=JSON.parse(record(value,path).body) as unknown;}catch{return fail('TRANSLATION_BOOTSTRAP_STATE_CONFLICT');}
 if(!editorialObject(parsed)||!editorialExact(parsed,[...Object.keys(authority),'createdAt'])
  ||Object.entries(authority).some(([key,item])=>parsed[key]!==item)
  ||typeof parsed.createdAt!=='number'||!Number.isSafeInteger(parsed.createdAt)||parsed.createdAt<0||parsed.createdAt>now+5000)
  return fail('TRANSLATION_BOOTSTRAP_STATE_CONFLICT');
}
function verifyBudget(value:OperationalLedgerRecord,path:string,configuration:EditorialTranslationReadyConfiguration,now:number):void {
 try{verifyEditorialTranslationBudget(record(value,path),configuration,now);}
 catch{return fail('TRANSLATION_BOOTSTRAP_STATE_CONFLICT');}
}
async function verifyRights(body:string,path:string,configuration:EditorialTranslationReadyConfiguration,now:number):Promise<void> {
 // Validate the supplied exact document through the runtime authority reader before any external operation.
 const readonlyStorage:OperationalLedgerStorage={
  async read(requested){return requested===path?Object.freeze({pathname:path,body,etag:hash(body)}):null;},
  async create(){return fail('TRANSLATION_BOOTSTRAP_RIGHTS_INVALID');},
  async compareAndSwap(){return fail('TRANSLATION_BOOTSTRAP_RIGHTS_INVALID');},
 };
 try{await createEditorialTranslationRightsRegistry(readonlyStorage,configuration).read(now);}
 catch{return fail('TRANSLATION_BOOTSTRAP_RIGHTS_INVALID');}
}

/**
 * Explicit production administration only. Disabled without its separate opt-in.
 * This path never enables the reader/runtime, issues provider calls, modifies an existing
 * budget or manufactures approvals. The immutable initialization receipt is not a usage ledger.
 */
export async function initializeEditorialTranslation(
 environment:Readonly<Record<string,string|undefined>>,
 createStorage:(auth:OperationalLedgerAuth)=>OperationalLedgerStorage,
 clock:()=>number=Date.now,
):Promise<EditorialTranslationBootstrapReceipt|null> {
 const flag=environment.DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED;
 if(flag===undefined||flag===''||flag==='0')return null;
 if(flag!=='1'||environment.VERCEL!=='1'||environment.VERCEL_ENV!=='production'
  ||environment.VERCEL_PROJECT_ID!==PROJECT_ID||environment.DLKT_INFO_TRANSLATION_ENABLED!=='0')
  return fail('TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID');
 const now=instant(clock);
 // Validation of a candidate configuration is not activation: never mutate the supplied environment.
 const configuration=readEditorialTranslationConfiguration({...environment,DLKT_INFO_TRANSLATION_ENABLED:'1'});
 const operationId=environment.DLKT_INFO_TRANSLATION_BOOTSTRAP_OPERATION_ID;
 const body=environment.DLKT_INFO_TRANSLATION_BOOTSTRAP_RIGHTS_JSON;
 if(configuration.state!=='ready'||configuration.auth.mode!=='oidc'||configuration.projectId!=='dlkt-info'
  ||!uuid(operationId)||typeof body!=='string'||body.length===0||Buffer.byteLength(body,'utf8')>MAX_BYTES
  ||hash(body)!==configuration.registrySha256)return fail('TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID');
 const authority:Authority=Object.freeze({
  version:VERSION,operationId,storeId:configuration.auth.storeId,projectId:configuration.projectId,
  instanceId:configuration.instanceId,budgetId:configuration.budgetId,registrySha256:configuration.registrySha256,
  limitsSha256:hash(JSON.stringify(configuration.limits)),
 });
 if(environment.DLKT_INFO_TRANSLATION_BOOTSTRAP_CONFIRM!==hash(JSON.stringify(authority)))
  return fail('TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID');
 const budgetRoot=editorialTranslationBudgetRoot(configuration.projectId),budgetPath=budgetRoot+'/ledger.json';
 const initializationPath=budgetRoot+'/initialization.json',rightsPath=editorialTranslationRoot(configuration.instanceId)+'/rights.json';
 await verifyRights(body,rightsPath,configuration,now);
 try{
  const storage=createStorage(configuration.auth);
  if(typeof storage.read!=='function'||typeof storage.create!=='function'||typeof storage.compareAndSwap!=='function')
   return fail('TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID');
  // Preflight every existing object before the first write.
  const [initialization,previousBudget,previousRights]=await Promise.all([
   storage.read(initializationPath),storage.read(budgetPath),storage.read(rightsPath),
  ]);
  if(initialization!==null)verifyInitialization(initialization,initializationPath,authority,instant(clock));
  if(previousBudget!==null)verifyBudget(previousBudget,budgetPath,configuration,instant(clock));
  if(previousRights!==null&&record(previousRights,rightsPath).body!==body)
   return fail('TRANSLATION_BOOTSTRAP_STATE_CONFLICT');
  if(previousBudget===null&&(initialization!==null||previousRights!==null))
   return fail('TRANSLATION_BOOTSTRAP_STATE_CONFLICT');
  let initializationRecord=initialization;
  let ownsInitialization=false;
  if(initializationRecord===null){
   const initialBody=JSON.stringify({...authority,createdAt:instant(clock)});
   // Only an acknowledged create can authorize the first empty budget. A timeout/conflict aborts.
   await storage.create(initializationPath,initialBody);
   initializationRecord=record(await storage.read(initializationPath),initializationPath);
   if(initializationRecord.body!==initialBody)return fail('TRANSLATION_BOOTSTRAP_READBACK_INVALID');
   verifyInitialization(initializationRecord,initializationPath,authority,instant(clock));
   ownsInitialization=true;
  }
  let budgetCreated=false;
  if(previousBudget===null){
   if(!ownsInitialization)return fail('TRANSLATION_BOOTSTRAP_STATE_CONFLICT');
   await storage.create(budgetPath,editorialTranslationInitialBudget(configuration,instant(clock)));
   budgetCreated=true;
  }
  const budgetRecord=record(await storage.read(budgetPath),budgetPath);
  verifyBudget(budgetRecord,budgetPath,configuration,instant(clock));
  let rightsCreated=false;
  if(previousRights===null){
   await storage.create(rightsPath,body);
   rightsCreated=true;
  }
  const rightsRecord=record(await storage.read(rightsPath),rightsPath);
  if(rightsRecord.body!==body)return fail('TRANSLATION_BOOTSTRAP_READBACK_INVALID');
  await verifyRights(rightsRecord.body,rightsPath,configuration,instant(clock));
  return Object.freeze({
   status:'editorial-translation-initialized',operationId,storeId:configuration.auth.storeId,
   instanceId:configuration.instanceId,budgetId:configuration.budgetId,registrySha256:configuration.registrySha256,
   initializationSha256:hash(initializationRecord.body),budgetSha256:hash(budgetRecord.body),
   budgetCreated,rightsCreated,providerCalls:0,
  });
 }catch(error){
  if(error instanceof BootstrapError)throw error;
  return fail('TRANSLATION_BOOTSTRAP_STORAGE_UNAVAILABLE');
 }
}
