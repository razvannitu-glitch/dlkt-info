import type {NewsCorpusEpoch} from './news-corpus.js';
import {validNewsCorpusEpoch} from './news-corpus-store.js';
import {captureNewsHistory,HISTORY_RIGHTS_GRANTS,type HistoryCapture,type HistoryRightsGrant} from './news-history.js';
import {publicSnapshotDigest} from './refresh-ledger.js';

/** Trusted server ports only. No public request input and no source acquisition. */
export interface HistoryArchivePort{
 pending(limit:number,signal:AbortSignal):Promise<unknown>;
 capture(batch:HistoryCapture,signal:AbortSignal):Promise<unknown>;
}
export interface HistoryEpochReader{
 read(epoch:string,signal:AbortSignal):Promise<NewsCorpusEpoch|null>;
}
interface PendingEpoch{
 readonly epoch:string;readonly revision:number;readonly digest:string;readonly expiresAt:string;
}
type BlockReason='deadline'|'pending-unavailable'|'pending-invalid'|'corpus-unavailable'|'corpus-invalid'|'projection-invalid'|'capture-unavailable'|'receipt-invalid';
export interface HistoryWorkerReceipt{
 readonly version:'dlkt-history-worker-1';
 readonly state:'idle'|'processed'|'blocked';
 readonly reason:BlockReason|null;
 readonly selected:number;
 readonly processed:number;
 readonly considered:number;
 readonly admitted:number;
 readonly omitted:number;
 readonly replayed:number;
}
export const HISTORY_WORKER_BATCH=4;
export const HISTORY_WORKER_DEADLINE_MS=12_000;
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value:Record<string,unknown>,keys:readonly string[]):boolean=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const stamp=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
const digest=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);
function pendingEpoch(value:unknown,now:number):value is PendingEpoch{
 return object(value)&&exact(value,['epoch','revision','digest','expiresAt'])&&typeof value.epoch==='string'
  &&/^[1-9]\d{0,15}$/u.test(value.epoch)&&Number.isSafeInteger(Number(value.epoch))
  &&typeof value.revision==='number'&&Number.isSafeInteger(value.revision)&&value.revision>0
  &&digest(value.digest)&&stamp(value.expiresAt)&&Date.parse(value.expiresAt)>now&&Date.parse(value.expiresAt)<=now+3_605_000;
}
function validPending(value:unknown,now:number,limit:number):value is readonly PendingEpoch[]{
 if(!Array.isArray(value)||value.length>limit)return false;
 const seen=new Set<string>();let lastRevision=0;
 for(const entry of value as readonly unknown[]){
  if(!pendingEpoch(entry,now)||entry.revision<=lastRevision||seen.has(entry.epoch))return false;
  lastRevision=entry.revision;seen.add(entry.epoch);
 }
 return true;
}
function receiptMatches(value:unknown,batch:HistoryCapture,hash:string):value is {readonly replayed:boolean}{
 return object(value)&&exact(value,['epoch','revision','considered','admitted','omitted','epochDigest','batchDigest','replayed'])
  &&value.epoch===batch.epoch&&value.revision===batch.revision&&value.considered===batch.considered
  &&value.admitted===batch.admitted&&value.omitted===batch.omitted&&value.epochDigest===batch.epochDigest
  &&value.batchDigest===hash&&typeof value.replayed==='boolean';
}

/** Separate from the live refresh path. The eventual adapter must honor cancellation,
 * use private authenticated storage and single-flight durable worker scheduling.
 * An uncertain write is never replayed in the same run; the next pending query
 * reconciles committed receipts. Nothing here activates a cron or a public route. */
export class HistoryArchiveWorker{
 constructor(private readonly store:HistoryArchivePort,private readonly corpus:HistoryEpochReader,
  private readonly rights:readonly HistoryRightsGrant[]=HISTORY_RIGHTS_GRANTS,private readonly clock:()=>number=Date.now){}

 async run(limit=HISTORY_WORKER_BATCH,deadlineMs=HISTORY_WORKER_DEADLINE_MS):Promise<HistoryWorkerReceipt>{
  if(!Number.isSafeInteger(limit)||limit<1||limit>8||!Number.isSafeInteger(deadlineMs)||deadlineMs<1||deadlineMs>15_000
   ||!Number.isSafeInteger(this.clock()))throw Error('NEWS_HISTORY_WORKER_CONFIG_INVALID');
  const controller=new AbortController();
  let selected=0,processed=0,considered=0,admitted=0,omitted=0,replayed=0,phase:BlockReason='pending-unavailable';
  const finish=(state:HistoryWorkerReceipt['state'],reason:BlockReason|null):HistoryWorkerReceipt=>
   Object.freeze({version:'dlkt-history-worker-1',state,reason,selected,processed,considered,admitted,omitted,replayed});
  let timer:ReturnType<typeof setTimeout>|undefined;
  const timeout=new Promise<never>((_resolve,reject)=>{
   timer=setTimeout(()=>{controller.abort();reject(Error('NEWS_HISTORY_WORKER_DEADLINE'));},deadlineMs);
  });
  const operation=async<T>(fn:()=>Promise<T>):Promise<T>=>{
   controller.signal.throwIfAborted();
   const result=await Promise.race([Promise.resolve().then(()=>{controller.signal.throwIfAborted();return fn();}),timeout]);
   controller.signal.throwIfAborted();return result;
  };
  try{
   const pending=await operation(()=>this.store.pending(limit,controller.signal));
   phase='pending-invalid';
   if(!validPending(pending,this.clock(),limit))return finish('blocked',phase);
   selected=pending.length;
   if(!selected)return finish('idle',null);
   for(const reference of pending){
    phase='corpus-unavailable';
    const epoch=await operation(()=>this.corpus.read(reference.epoch,controller.signal)),now=this.clock();
    phase='corpus-invalid';
    if(!validNewsCorpusEpoch(epoch,now)||epoch.epoch!==reference.epoch||epoch.revision!==reference.revision
     ||epoch.digest!==reference.digest||epoch.expiresAt!==reference.expiresAt||Date.parse(epoch.publishedAt)>now)return finish('blocked',phase);
    phase='projection-invalid';
    const batch=captureNewsHistory(epoch,now,this.rights),hash=publicSnapshotDigest(batch);
    if(Buffer.byteLength(JSON.stringify(batch),'utf8')>16*1024*1024)return finish('blocked',phase);
    phase='capture-unavailable';
    const acknowledgement=await operation(()=>this.store.capture(batch,controller.signal));
    phase='receipt-invalid';
    if(!receiptMatches(acknowledgement,batch,hash))return finish('blocked',phase);
    processed++;considered+=batch.considered;admitted+=batch.admitted;omitted+=batch.omitted;
    if(acknowledgement.replayed)replayed++;
   }
   return finish('processed',null);
  }catch{return finish('blocked',controller.signal.aborted?'deadline':phase);}
  finally{clearTimeout(timer);controller.abort();}
 }
}
