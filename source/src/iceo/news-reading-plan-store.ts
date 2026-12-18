import {readPersistenceConfiguration} from '../persistence/config.js';
import type {PersistenceFetch} from '../persistence/contracts.js';
import {readDatabaseReadiness,readExpectedInstanceId} from '../provisioning/guards.js';
import {PROVISIONING_INSTANCE_ENVIRONMENT_KEY} from '../provisioning/contracts.js';
import {DATABASE_READINESS_RPC} from '../provisioning/readiness-manifest.js';
import {PREVIOUS_SCHEMA_FINGERPRINT} from '../provisioning/schema-transition.js';
import type {NewsReadFailureReason} from './news-corpus-store.js';
import {NEWS_READING_PLAN_MAX_BYTES,newsReadingPlanDigest,newsReadingPlanScopeDigest,validNewsReadingPlan,validNewsReadingPlanHandle,type NewsReadingPlan,type NewsReadingPlanCommit,type NewsReadingPlanHandle,type NewsReadingPlanStore} from './news-reading-plan.js';

const WRITER=/^[A-Za-z0-9_-]{43,128}$/u,HASH=/^[a-f0-9]{64}$/u;
const RPC='dlkt_info_news_reading_plan',TIMEOUT_MS=4000,MAX_IO_BYTES=NEWS_READING_PLAN_MAX_BYTES+1024;
const LARGE_PLAN_BYTES=512*1024,CONFIRM_TIMEOUT_MS=1500;
const CACHE_ENTRIES=4,CACHE_BYTES=8*1024*1024,CAPABILITY_CACHE_MS=10_000;
export class NewsReadingPlanStoreError extends Error {
 constructor(readonly code:'NEWS_READING_PLAN_INVALID'|'NEWS_READING_PLAN_UNAVAILABLE',readonly reason:NewsReadFailureReason='unknown') {super(code);this.name='NewsReadingPlanStoreError';}
}
const fail=(invalid=false,reason:NewsReadFailureReason='response-validation'):never=>{throw new NewsReadingPlanStoreError(invalid?'NEWS_READING_PLAN_INVALID':'NEWS_READING_PLAN_UNAVAILABLE',reason);};
// Measure only the outbound put. Consumed bytes are decoded stream bytes, not Content-Length.
export interface PlanPutMetrics {
 readonly status:number|null;
 readonly headersAfterMs:number|null;
 readonly elapsedMs:number;
 readonly requestBytes:number;
 readonly receivedBytes:number;
 readonly bodyComplete:boolean;
}
class PutProgress {
 private readonly start=performance.now();
 private status:number|null=null;
 private headersAfterMs:number|null=null;
 receivedBytes=0;
 bodyComplete=false;
 private elapsed():number {return Math.floor(performance.now()-this.start);}
 headers(status:number):void {
  this.status=Number.isInteger(status)&&status>=100&&status<=599?status:null;
  this.headersAfterMs=this.elapsed();
 }
 snapshot(requestBytes:number):PlanPutMetrics {
  return Object.freeze({status:this.status,headersAfterMs:this.headersAfterMs,elapsedMs:this.elapsed(),
   requestBytes,receivedBytes:this.receivedBytes,bodyComplete:this.bodyComplete});
 }
}
// Do not accept arbitrary fields from an exception or keep the originating request alive.
const putFailures=new WeakMap<NewsReadingPlanStoreError,PlanPutMetrics>();
export function planPutMetrics(error:NewsReadingPlanStoreError):PlanPutMetrics|undefined {return putFailures.get(error);}

async function json(response:Response,signal:AbortSignal,maximum=MAX_IO_BYTES,progress?:PutProgress):Promise<unknown> {
 if(!response.ok||!/^application\/json(?:\s*;|$)/iu.test(response.headers.get('content-type')??'')){await response.body?.cancel();return fail(false,response.ok?'response-validation':'http-status');}
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/u.test(length)||Number(length)>maximum)){await response.body?.cancel();return fail();}
 const reader=response.body?.getReader();if(!reader)return fail();
 const chunks:Uint8Array[]=[];let bytes=0;
 const cancel=():void=>{void reader.cancel().catch(()=>undefined);};signal.addEventListener('abort',cancel,{once:true});
 try{
  for(;;){signal.throwIfAborted();const chunk=await reader.read();if(chunk.done)break;
   bytes+=chunk.value.byteLength;
   if(progress)progress.receivedBytes=bytes;
   if(bytes>maximum){await reader.cancel();return fail();}chunks.push(chunk.value);}
  signal.throwIfAborted();
  if(progress)progress.bodyComplete=true;
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))) as unknown;}catch{return fail();}
 }finally{signal.removeEventListener('abort',cancel);reader.releaseLock();}
}
function freeze(value:unknown):void {
 if(value===null||typeof value!=='object'||Object.isFrozen(value))return;
 for(const child of Object.values(value))freeze(child);Object.freeze(value);
}
/** Only this capability can create a compact plan; it never acquires sources or translations.
 * Reads do not mutate retention, and immutable writes are idempotent by exact content digest. */
export function createNewsReadingPlanStore(environment:Readonly<Record<string,string|undefined>>,fetcher:PersistenceFetch=fetch,clock:()=>number=Date.now):NewsReadingPlanStore|null {
 const configuration=readPersistenceConfiguration(environment),writer=environment.DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY;
 if(configuration.state!=='ready'||typeof writer!=='string'||!WRITER.test(writer))return null;
 const publishable=configuration.publishableKey,writerKey=writer,baseUrl=configuration.url;
 type Admission={readonly draftKey:string;readonly handle:NewsReadingPlanHandle};
 const cache=new Map<string,{readonly plan:NewsReadingPlan;readonly bytes:number;readonly admission:Admission|null}>();
 const pendingPuts=new Map<string,Promise<NewsReadingPlanCommit>>(),pending=new Map<string,Promise<NewsReadingPlan|null>>();
 let cacheBytes=0,capabilityValue:{readonly value:'ready'|'previous-schema';readonly until:number}|null=null,capabilityPending:Promise<'ready'|'previous-schema'>|null=null;
 function forget(id:string):void {const old=cache.get(id);if(old){cacheBytes-=old.bytes;cache.delete(id);}}
 function cached(id:string):NewsReadingPlan|null {
  const entry=cache.get(id);if(!entry)return null;
  if(Date.parse(entry.plan.expiresAt)<=clock()){forget(id);return null;}
  cache.delete(id);cache.set(id,entry);return entry.plan;
 }
 function retain(plan:NewsReadingPlan,id:string,admission:Admission|null=null):NewsReadingPlan {
  const bytes=Buffer.byteLength(JSON.stringify(plan),'utf8');freeze(plan);forget(id);
  for(const [key,entry]of cache)if(Date.parse(entry.plan.expiresAt)<=clock())forget(key);
  while(cache.size>=CACHE_ENTRIES||cacheBytes+bytes>CACHE_BYTES){const first=cache.keys().next().value as string|undefined;if(first===undefined)break;forget(first);}
  cache.set(id,{plan,bytes,admission});cacheBytes+=bytes;return plan;
 }
 async function request(name:string,body:string,maximum=MAX_IO_BYTES,mode:'read'|'put'|'confirm'='read'):Promise<unknown>{
  const requestBytes=Buffer.byteLength(body,'utf8');
  if(requestBytes>maximum)return fail(true);
  // Reserve two extra seconds for a large immutable plan, never retry a
  // timed-out write and never emit a cursor without its authenticated receipt.
  const timeoutMs=mode==='confirm'?CONFIRM_TIMEOUT_MS:mode==='put'&&requestBytes>=LARGE_PLAN_BYTES?6000:TIMEOUT_MS;
  const progress=mode==='put'?new PutProgress():undefined;
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,headersReceived=false,timedOut=false;
  const timeoutReason=():NewsReadFailureReason=>headersReceived?'timeout-after-headers':'timeout-before-headers';
  try{
   const timeout=new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>{timedOut=true;controller.abort();reject(new NewsReadingPlanStoreError('NEWS_READING_PLAN_UNAVAILABLE',timeoutReason()));},timeoutMs);});
   const job=(async():Promise<unknown>=>{
    const response=await fetcher(new URL('/rest/v1/rpc/'+name,baseUrl),{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal,
     headers:{apikey:publishable,'x-dlkt-share-write':writerKey,Accept:'application/json','Content-Type':'application/json'},body});
    if(controller.signal.aborted){void response.body?.cancel().catch(()=>undefined);return fail();}
    headersReceived=true;progress?.headers(response.status);
    return json(response,controller.signal,maximum,progress);
   })();return await Promise.race([job,timeout]);
  }catch(error){
   const reason=timedOut?timeoutReason():error instanceof NewsReadingPlanStoreError?error.reason:'transport';
   const failure=new NewsReadingPlanStoreError('NEWS_READING_PLAN_UNAVAILABLE',reason);
   if(progress)putFailures.set(failure,progress.snapshot(requestBytes));
   throw failure;
  }finally{clearTimeout(timer);controller.abort();}
 }
 const rpc=(mode:'put'|'read'|'confirm',id:string,plan:NewsReadingPlan|null):Promise<unknown>=>
  request(RPC,JSON.stringify({p_action:mode==='put'?'put':'read',p_id:id,p_plan:plan}),MAX_IO_BYTES,mode);
 async function commit(snapshot:NewsReadingPlan,draftKey:string):Promise<NewsReadingPlanCommit>{
  const digest=newsReadingPlanDigest(snapshot);
  let result:unknown,timeout:NewsReadingPlanStoreError|undefined;
  try{result=await rpc('put',digest,snapshot);}
  catch(error){
   if(!(error instanceof NewsReadingPlanStoreError)||error.reason!=='timeout-before-headers'
     ||(planPutMetrics(error)?.requestBytes??0)<LARGE_PLAN_BYTES)throw error;
   // The database may have committed before the connection was lost. Ask the
   // authority once, by exact digest, without touching retention or writing again.
   // A different canonical plan in this scope cannot confirm this particular put.
   timeout=error;
   const plan=await rpc('confirm',digest,null).catch(()=>null);
   result={plan,handle:{id:digest,digest,expiresAt:snapshot.expiresAt}};
  }
  if(result===null||typeof result!=='object'||Array.isArray(result)||Object.keys(result).length!==2||!('handle'in result)||!('plan'in result)
   ||!validNewsReadingPlanHandle(result.handle)||!validNewsReadingPlan(result.plan,clock())
   ||newsReadingPlanDigest(result.plan)!==result.handle.id||result.handle.expiresAt!==result.plan.expiresAt
   ||newsReadingPlanScopeDigest(snapshot)!==newsReadingPlanScopeDigest(result.plan)){
   if(timeout)throw timeout;
   return fail();
  }
  const handle=Object.freeze({...result.handle});
  return Object.freeze({handle,plan:retain(result.plan,handle.id,{draftKey,handle})});
 }
 return Object.freeze({
  async capability():Promise<'ready'|'previous-schema'> {
   if(capabilityValue&&capabilityValue.until>clock())return capabilityValue.value;
   if(capabilityPending)return capabilityPending;
   const task=(async():Promise<'ready'|'previous-schema'>=>{
    try{
     const instance=readExpectedInstanceId(environment[PROVISIONING_INSTANCE_ENVIRONMENT_KEY]);if(instance===null)return fail();
     const receipt=readDatabaseReadiness(await request(DATABASE_READINESS_RPC,'{}',16_384),true);
     const activation=createHash('sha256').update(`${receipt.instanceId}:${receipt.schemaFingerprint}:${receipt.schemaRevision}`).digest('hex');
     if(!receipt.ready||receipt.instanceId!==instance||receipt.activationReceipt!==activation)return fail();
     const value=receipt.schemaFingerprint===PREVIOUS_SCHEMA_FINGERPRINT?'previous-schema':'ready';
     capabilityValue={value,until:clock()+CAPABILITY_CACHE_MS};return value;
    }catch(error){return fail(false,error instanceof NewsReadingPlanStoreError?error.reason:'response-validation');}
   })();capabilityPending=task;
   try{return await task;}finally{if(capabilityPending===task)capabilityPending=null;}
  },
  async put(plan:NewsReadingPlan):Promise<NewsReadingPlanCommit>{
   if(!validNewsReadingPlan(plan,clock()))return fail(true);
   // Snapshot caller-owned objects before awaiting I/O. Later mutation cannot alter the accepted receipt.
   const snapshot=JSON.parse(JSON.stringify(plan)) as unknown;
   if(!validNewsReadingPlan(snapshot,clock()))return fail(true);
   // The RPC adopts the first immutable plan in a scope. Match more strictly here:
   // only the two request lease timestamps may differ. All evidence, order, day
   // and context must match a draft the server already accepted in this store.
   const draftKey=createHash('sha256').update(JSON.stringify({...snapshot,startedAt:null,expiresAt:null})).digest('hex');
   const admission=Array.from(cache.values()).find(entry=>entry.admission?.draftKey===draftKey)?.admission;
   if(admission){
    const known=cached(admission.handle.id);
    if(known&&validNewsReadingPlan(known,clock()))return Object.freeze({handle:admission.handle,plan:known});
   }
   const pendingPut=pendingPuts.get(draftKey);
   if(pendingPut){
    const accepted=await pendingPut;
    if(!validNewsReadingPlan(accepted.plan,clock()))return fail();
    return accepted;
   }
   const task=commit(snapshot,draftKey);
   if(pendingPuts.size<CACHE_ENTRIES)pendingPuts.set(draftKey,task);
   try{return await task;}finally{if(pendingPuts.get(draftKey)===task)pendingPuts.delete(draftKey);}
  },
  async read(reference:Pick<NewsReadingPlanHandle,'id'|'digest'>):Promise<NewsReadingPlan|null>{
   if(reference===null||typeof reference!=='object'||Array.isArray(reference)||!Object.hasOwn(reference,'id')||!Object.hasOwn(reference,'digest')
    ||Object.keys(reference).some(key=>!['id','digest','expiresAt'].includes(key))||!HASH.test(reference.id)||reference.id!==reference.digest)return fail(true);
   const id=reference.id,known=cached(id);if(known)return known;
   const inProgress=pending.get(id);if(inProgress)return inProgress;
   const task=(async():Promise<NewsReadingPlan|null>=>{
    const result=await rpc('read',id,null);if(result===null)return null;
    if(!validNewsReadingPlan(result,clock())||newsReadingPlanDigest(result)!==id)return fail();
    return retain(result,id);
   })();if(pending.size<CACHE_ENTRIES)pending.set(id,task);
   try{return await task;}finally{if(pending.get(id)===task)pending.delete(id);}
  },
 });
}
import {createHash} from 'node:crypto';
