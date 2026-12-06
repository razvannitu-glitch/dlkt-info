import {createHash} from 'node:crypto';
import type {OperationalLedgerAuth} from '../operational-ledger/configuration.js';
import type {OperationalLedgerRecord,OperationalLedgerStorage} from '../operational-ledger/contracts.js';
import {
 editorialTranslationBudgetRoot,editorialTranslationRoot,readEditorialTranslationConfiguration,
 type EditorialTranslationReadyConfiguration,
} from './editorial-translation-configuration.js';
import {editorialExact,editorialHash,editorialObject} from './editorial-translation-contracts.js';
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
async function verifyRights(body:string,path:string,configuration:EditorialTranslationReadyConfiguration,now:number):Promise<number> {
 // Validate the supplied exact document through the runtime authority reader before any external operation.
 const readonlyStorage:OperationalLedgerStorage={
  async read(requested){return requested===path?Object.freeze({pathname:path,body,etag:hash(body)}):null;},
  async create(){return fail('TRANSLATION_BOOTSTRAP_RIGHTS_INVALID');},
  async compareAndSwap(){return fail('TRANSLATION_BOOTSTRAP_RIGHTS_INVALID');},
 };
 try{return (await createEditorialTranslationRightsRegistry(readonlyStorage,configuration).read(now)).revision;}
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


const ROTATION_VERSION='dlkt-editorial-rotation-1' as const;
interface RotationAuthority {
 readonly version:typeof ROTATION_VERSION;
 readonly operationId:string;
 readonly storeId:string;
 readonly projectId:string;
 readonly instanceId:string;
 readonly budgetId:string;
 readonly previousRegistrySha256:string;
 readonly previousLimitsSha256:string;
 readonly registrySha256:string;
 readonly limitsSha256:string;
}
type AdminEnvironment=Readonly<Record<string,string|undefined>>;
const conflict=():never=>fail('TRANSLATION_BOOTSTRAP_STATE_CONFLICT');
function parseRecord(value:OperationalLedgerRecord|null,path:string):Record<string,unknown> {
 if(value===null)return conflict();
 let parsed:unknown;
 try{parsed=JSON.parse(record(value,path).body) as unknown;}catch{return conflict();}
 if(!editorialObject(parsed))return conflict();
 return parsed;
}
function sameIdentity(previous:Record<string,unknown>,next:RotationAuthority):boolean {
 return previous.storeId===next.storeId&&previous.projectId===next.projectId
  &&previous.instanceId===next.instanceId&&previous.budgetId===next.budgetId;
}
function validateOriginalInitialization(previous:Record<string,unknown>,next:RotationAuthority,now:number):void {
 if(!editorialExact(previous,['version','operationId','storeId','projectId','instanceId','budgetId','registrySha256','limitsSha256','createdAt'])
  ||previous.version!==VERSION||!sameIdentity(previous,next)||!uuid(previous.operationId)||!editorialHash(previous.registrySha256)
  ||!editorialHash(previous.limitsSha256)||typeof previous.createdAt!=='number'||!Number.isSafeInteger(previous.createdAt)
  ||previous.createdAt<0||previous.createdAt>now+5000)return conflict();
}
function journalBody(authority:RotationAuthority,phase:'pending'|'complete'):string {
 return JSON.stringify({...authority,phase});
}
function requirePreviousJournal(previous:Record<string,unknown>,next:RotationAuthority):void {
 if(!editorialExact(previous,[...Object.keys(next),'phase'])||previous.version!==ROTATION_VERSION
  ||previous.phase!=='complete'||!sameIdentity(previous,next)||!uuid(previous.operationId)||previous.operationId===next.operationId
  ||!editorialHash(previous.previousRegistrySha256)||!editorialHash(previous.previousLimitsSha256)
  ||previous.registrySha256!==next.previousRegistrySha256||previous.limitsSha256!==next.previousLimitsSha256)return conflict();
}
type RotationPhase='connect'|'read-initialization'|'read-journal'|'read-budget'|'read-rights'|'claim-journal'
 |'check-journal'|'update-budget'|'update-rights'|'verify-budget'|'verify-rights'|'complete-journal'|'verify-journal';
type StorageFailure='access-denied'|'store-unavailable'|'quota'|'rate-limit'|'precondition'|'timeout'|'service-error'|'unknown';
function storageFailure(error:unknown):StorageFailure {
 try{
  if(!(error instanceof Error))return 'unknown';
  const kind=error.name+' '+error.constructor.name;
  const status='status' in error?error.status:'statusCode' in error?error.statusCode:undefined;
  if(status===401||status===403||/AccessError|AccessDenied|InvalidToken|Unauthori[sz]ed|Forbidden/iu.test(kind))return 'access-denied';
  if(status===409||status===412||/Precondition|Conflict|AlreadyExists/iu.test(kind))return 'precondition';
  if(status===429||/RateLimit|TooManyRequests/iu.test(kind))return 'rate-limit';
  if(status===402||/Quota|LimitExceeded|Suspended/iu.test(kind))return 'quota';
  if(status===404||/NotFound|StoreDisabled/iu.test(kind))return 'store-unavailable';
  if(status===408||status===504||/Timeout|Abort/iu.test(kind))return 'timeout';
  if(typeof status==='number'&&status>=500||/ServiceNotAvailable|InternalServer|UnknownError/iu.test(kind))return 'service-error';
 }catch{/* Foreign error properties may throw. Only enumerated values leave this boundary. */}
 return 'unknown';
}
class RotationStorageError extends BootstrapError {
 readonly phase:RotationPhase;
 readonly reason:StorageFailure;
 constructor(phase:RotationPhase,error:unknown){
  super('TRANSLATION_BOOTSTRAP_STORAGE_UNAVAILABLE');
  this.phase=phase;this.reason=storageFailure(error);
  this.message=this.code+' ['+this.phase+'/'+this.reason+']';
 }
}
async function storageStep<T>(phase:RotationPhase,run:()=>Promise<T>):Promise<T> {
 try{return await run();}catch(error){throw new RotationStorageError(phase,error);}
}
interface RotationReceipt {
 readonly status:'editorial-translation-rotated';
 readonly operationId:string;
 readonly registrySha256:string;
 readonly limitsSha256:string;
 readonly budgetSha256:string;
 readonly providerCalls:0;
}

/** Guarded production build operation. Only the stored limits and exact rights document can change.
 * The project ledger, claim namespace, all charges and every counter survive the operation.
 * A single conditional journal serializes operators and permits retry after an ambiguous write.
 */
export async function rotateEditorialTranslation(
 environment:AdminEnvironment,
 createStorage:(auth:OperationalLedgerAuth)=>OperationalLedgerStorage,
 clock:()=>number=Date.now,
):Promise<RotationReceipt|null> {
 const flag=environment.DLKT_INFO_TRANSLATION_ROTATION_ENABLED;
 if(flag===undefined||flag===''||flag==='0')return null;
 const bootstrap=environment.DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED;
 if(flag!=='1'||(bootstrap!==undefined&&bootstrap!==''&&bootstrap!=='0')||environment.VERCEL!=='1'
  ||environment.VERCEL_ENV!=='production'||environment.VERCEL_PROJECT_ID!==PROJECT_ID||environment.DLKT_INFO_TRANSLATION_ENABLED!=='0')
  return fail('TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID');
 const configuration=readEditorialTranslationConfiguration({...environment,DLKT_INFO_TRANSLATION_ENABLED:'1'});
 const operationId=environment.DLKT_INFO_TRANSLATION_ROTATION_OPERATION_ID,body=environment.DLKT_INFO_TRANSLATION_ROTATION_RIGHTS_JSON;
 const previousRegistrySha256=environment.DLKT_INFO_TRANSLATION_ROTATION_PREVIOUS_REGISTRY_SHA256;
 const previousLimitsSha256=environment.DLKT_INFO_TRANSLATION_ROTATION_PREVIOUS_LIMITS_SHA256;
 if(configuration.state!=='ready'||configuration.auth.mode!=='oidc'||configuration.projectId!=='dlkt-info'||!uuid(operationId)
  ||!editorialHash(previousRegistrySha256)||!editorialHash(previousLimitsSha256)||typeof body!=='string'
  ||Buffer.byteLength(body,'utf8')>MAX_BYTES||hash(body)!==configuration.registrySha256)
  return fail('TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID');
 const authority:RotationAuthority={version:ROTATION_VERSION,operationId,storeId:configuration.auth.storeId,projectId:configuration.projectId,
  instanceId:configuration.instanceId,budgetId:configuration.budgetId,previousRegistrySha256,previousLimitsSha256,
  registrySha256:configuration.registrySha256,limitsSha256:hash(JSON.stringify(configuration.limits))};
 if(environment.DLKT_INFO_TRANSLATION_ROTATION_CONFIRM!==hash(JSON.stringify(authority))
  ||(authority.previousRegistrySha256===authority.registrySha256&&authority.previousLimitsSha256===authority.limitsSha256))
  return fail('TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID');
 const budgetRoot=editorialTranslationBudgetRoot(configuration.projectId),budgetPath=budgetRoot+'/ledger.json';
 const initPath=budgetRoot+'/initialization.json',journalPath=budgetRoot+'/rotation.json';
 const rightsPath=editorialTranslationRoot(configuration.instanceId)+'/rights.json';
 const revision=await verifyRights(body,rightsPath,configuration,instant(clock));
 try{
  const storage=createStorage(configuration.auth);
  const read=(phase:RotationPhase,path:string)=>storageStep(phase,()=>storage.read(path));
  const [init,journal,budget,rights]=await Promise.all([
   read('read-initialization',initPath),read('read-journal',journalPath),read('read-budget',budgetPath),read('read-rights',rightsPath),
  ]);
  if(!init||!budget||!rights)return conflict();
  const initialized=parseRecord(init,initPath);
  validateOriginalInitialization(initialized,authority,instant(clock));
  const beforeRights=hash(record(rights,rightsPath).body);
  const book=parseRecord(budget,budgetPath);
  if(!editorialObject(book.limits))return conflict();
  const beforeLimits=hash(JSON.stringify(book.limits));
  const pending=journalBody(authority,'pending'),complete=journalBody(authority,'complete');
  const resuming=!!journal&&record(journal,journalPath).body===pending;
  const completed=!!journal&&journal.body===complete;
  if(!resuming&&!completed){
   if(journal)requirePreviousJournal(parseRecord(journal,journalPath),authority);
   else if(initialized.registrySha256!==previousRegistrySha256||initialized.limitsSha256!==previousLimitsSha256)return conflict();
   if(beforeRights!==previousRegistrySha256||beforeLimits!==previousLimitsSha256)return conflict();
  }else if((beforeRights!==previousRegistrySha256&&beforeRights!==authority.registrySha256)
   ||(beforeLimits!==previousLimitsSha256&&beforeLimits!==authority.limitsSha256)
   ||(beforeRights!==previousRegistrySha256&&beforeLimits!==authority.limitsSha256)
   ||(completed&&(beforeLimits!==authority.limitsSha256||beforeRights!==authority.registrySha256)))return conflict();
  if(beforeRights!==authority.registrySha256){
   const old=parseRecord(rights,rightsPath);
   if(old.instanceId!==authority.instanceId||old.budgetId!==authority.budgetId||typeof old.revision!=='number'
    ||!Number.isSafeInteger(old.revision)||old.revision<1||old.revision>=revision)return conflict();
  }
  // Validate all existing usage under the destination config. Serializing readBook would prune expired rows.
  const nextBook=JSON.stringify({...book,limits:configuration.limits});
  verifyBudget({...budget,body:nextBook},budgetPath,configuration,instant(clock));
  const receipt=(budgetBody:string):RotationReceipt=>Object.freeze({status:'editorial-translation-rotated',operationId,
   registrySha256:authority.registrySha256,limitsSha256:authority.limitsSha256,budgetSha256:hash(budgetBody),providerCalls:0});
  if(completed)return receipt(budget.body);
  if(!resuming){
   await storageStep('claim-journal',()=>journal?storage.compareAndSwap(journalPath,pending,journal.etag):storage.create(journalPath,pending));
  }
  const owned=record(await read('check-journal',journalPath),journalPath);
  if(owned.body!==pending)return conflict();
  await verifyRights(body,rightsPath,configuration,instant(clock));
  if(beforeLimits!==authority.limitsSha256)await storageStep('update-budget',()=>storage.compareAndSwap(budgetPath,nextBook,budget.etag));
  if(beforeRights!==authority.registrySha256)await storageStep('update-rights',()=>storage.compareAndSwap(rightsPath,body,rights.etag));
  const [persistedBudget,persistedRights]=await Promise.all([read('verify-budget',budgetPath),read('verify-rights',rightsPath)]);
  const currentBudget=record(persistedBudget,budgetPath),currentRights=record(persistedRights,rightsPath);
  verifyBudget(currentBudget,budgetPath,configuration,instant(clock));
  if(currentRights.body!==body)return fail('TRANSLATION_BOOTSTRAP_READBACK_INVALID');
  await verifyRights(currentRights.body,rightsPath,configuration,instant(clock));
  await storageStep('complete-journal',()=>storage.compareAndSwap(journalPath,complete,owned.etag));
  if(record(await read('verify-journal',journalPath),journalPath).body!==complete)return fail('TRANSLATION_BOOTSTRAP_READBACK_INVALID');
  return receipt(currentBudget.body);
 }catch(error){
  if(error instanceof BootstrapError)throw error;
  throw new RotationStorageError('connect',error);
 }
}
