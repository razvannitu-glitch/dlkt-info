import {readPersistenceConfiguration} from '../persistence/config.js';
import type {PersistenceFetch} from '../persistence/contracts.js';
import {NEWS_CORPUS_MAX_BYTES,type NewsCorpusEpoch} from './news-corpus.js';
import {validNewsCorpusEpoch} from './news-corpus-store.js';
import {HistoryArchiveWorker,type HistoryArchivePort,type HistoryEpochReader,type HistoryWorkerReceipt} from './news-history-worker.js';
import {HISTORY_RIGHTS_GRANTS,activeHistoryRights,type HistoryCapture,type HistoryRightsGrant} from './news-history.js';

/** Server-only transport for the exact permanent archive SQL contract. Not a route,
 * schedule or deployed capability. Only server-owned callers
 * may instantiate it. Activation is an explicit independent flag. */
const KEY=/^[A-Za-z0-9_-]{43}$/u;
const EPOCH=/^[1-9]\d{0,15}$/u;
const MAX_REQUEST=16*1024*1024,MAX_EPOCH=NEWS_CORPUS_MAX_BYTES+262144;
const IO_TIMEOUT=6_000;
const RPC=Object.freeze({
 pending:'dlkt_info_history_pending',epoch:'dlkt_info_history_epoch',
 capture:'dlkt_info_history_capture',purge:'dlkt_info_history_purge',
});
type HistoryRpc=keyof typeof RPC;
type Environment=Readonly<Record<string,string|undefined>>;
export interface HistoryTransport extends HistoryArchivePort,HistoryEpochReader{
 purge(signal:AbortSignal):Promise<number>;
}
export class HistoryTransportError extends Error{
 constructor(readonly code:'HISTORY_TRANSPORT_INVALID'|'HISTORY_TRANSPORT_UNAVAILABLE'){super(code);this.name='HistoryTransportError';}
}
const unavailable=():never=>{throw new HistoryTransportError('HISTORY_TRANSPORT_UNAVAILABLE');};
const invalid=():never=>{throw new HistoryTransportError('HISTORY_TRANSPORT_INVALID');};

async function boundedJson(response:Response,limit:number,signal:AbortSignal):Promise<unknown>{
 const length=response.headers.get('content-length');
 if(signal.aborted||!response.ok||!/^application\/json(?:\s*;|$)/iu.test(response.headers.get('content-type')??'')
  ||(length!==null&&(!/^\d+$/u.test(length)||Number(length)>limit))){
  void response.body?.cancel().catch(()=>undefined);return unavailable();
 }
 const reader=response.body?.getReader();if(!reader)return unavailable();
 const chunks:Uint8Array[]=[];let bytes=0;
 const cancel=():void=>{void reader.cancel().catch(()=>undefined);};
 signal.addEventListener('abort',cancel,{once:true});
 try{
  for(;;){
   if(signal.aborted)return unavailable();
   const part=await reader.read();if(part.done)break;
   bytes+=part.value.byteLength;if(bytes>limit){cancel();return unavailable();}
   chunks.push(part.value);
  }
  if(signal.aborted)return unavailable();
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))) as unknown;
 }finally{signal.removeEventListener('abort',cancel);reader.releaseLock();}
}

/** Fixed endpoint, independent purpose-bound key, no browser token or user
 * input. Each operation is single-attempt, bounded, abortable, and fail-closed. */
export function createHistoryTransport(environment:Environment,fetcher:PersistenceFetch=fetch,clock:()=>number=Date.now):HistoryTransport|null{
 const configuration=readPersistenceConfiguration(environment),key=environment.DLKT_INFO_NEWS_HISTORY_WRITE_KEY;
 if(environment.DLKT_INFO_NEWS_HISTORY_ENABLED!=='1'||environment.DLKT_INFO_SCHEMA_TRANSITION_V9==='1'||configuration.state!=='ready'||!configuration.foundationReady
  ||typeof key!=='string'||!KEY.test(key)||key===environment.DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY||key===environment.CRON_SECRET
  ||key===configuration.publishableKey)return null;
 const base=new URL('/rest/v1/rpc/',configuration.url),publishable=configuration.publishableKey,workerKey:string=key;
 async function call(operation:HistoryRpc,args:Readonly<Record<string,unknown>>,limit:number,parent:AbortSignal):Promise<unknown>{
  if(parent.aborted)return unavailable();
  const body=JSON.stringify(args);if(Buffer.byteLength(body,'utf8')>MAX_REQUEST)return invalid();
  const controller=new AbortController();
  const cancel=():void=>controller.abort();
  parent.addEventListener('abort',cancel,{once:true});
  if(parent.aborted)cancel();
  let rejectAbort:()=>void=()=>undefined;
  const stopped=new Promise<never>((_resolve,reject)=>{rejectAbort=()=>reject(new HistoryTransportError('HISTORY_TRANSPORT_UNAVAILABLE'));});
  controller.signal.addEventListener('abort',rejectAbort,{once:true});
  const timer=setTimeout(cancel,IO_TIMEOUT);
  try{
   if(controller.signal.aborted){rejectAbort();}
   const task=async():Promise<unknown>=>{
    if(controller.signal.aborted)return unavailable();
    const response=await fetcher(new URL(RPC[operation],base),{
     method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,
     headers:{apikey:publishable,Accept:'application/json','Content-Type':'application/json','x-dlkt-news-history-write':workerKey},body,
    });
    return boundedJson(response,limit,controller.signal);
   };
   return await Promise.race([task(),stopped]);
  }catch{return unavailable();}
  finally{
   clearTimeout(timer);parent.removeEventListener('abort',cancel);
   controller.signal.removeEventListener('abort',rejectAbort);controller.abort();
  }
 }
 return Object.freeze({
  async pending(limit:number,signal:AbortSignal):Promise<unknown>{
   if(!Number.isSafeInteger(limit)||limit<1||limit>8)return invalid();
   return call('pending',{p_limit:limit},16*1024,signal);
  },
  async read(epoch:string,signal:AbortSignal):Promise<NewsCorpusEpoch|null>{
   if(typeof epoch!=='string'||!EPOCH.test(epoch)||!Number.isSafeInteger(Number(epoch)))return invalid();
   const value=await call('epoch',{p_epoch:Number(epoch)},MAX_EPOCH,signal);
   if(value===null)return null;
   if(!validNewsCorpusEpoch(value,clock())||value.epoch!==epoch)return invalid();
   return value;
  },
  async capture(batch:HistoryCapture,signal:AbortSignal):Promise<unknown>{
   return call('capture',{p_batch:batch},4096,signal);
  },
  async purge(signal:AbortSignal):Promise<number>{
   const value=await call('purge',{},256,signal);
   if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>45000)return invalid();
   return value;
  },
 });
}

export type HistoryRunResult=
 |Readonly<{state:'disabled';reason:'configuration'|'rights'}>
 |Readonly<{state:'blocked';reason:'cleanup'}>
 |Readonly<{state:'completed';purged:number;worker:HistoryWorkerReceipt}>;

/** Invocation boundary for the authenticated worker. No capture calls
 * unless at least one scoped retention approval is currently active.
 * An explicitly configured transport still purges revoked/expired records
 * before refusing capture, even if the last grant has been removed. */
export async function runHistoryArchive(transport:HistoryTransport|null,rights:readonly HistoryRightsGrant[]=HISTORY_RIGHTS_GRANTS,
 clock:()=>number=Date.now):Promise<HistoryRunResult>{
 if(!transport)return Object.freeze({state:'disabled',reason:'configuration'});
 let purged:number;const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),IO_TIMEOUT);
 try{purged=await transport.purge(controller.signal);}
 catch{return Object.freeze({state:'blocked',reason:'cleanup'});}
 finally{clearTimeout(timeout);controller.abort();}
 const active=activeHistoryRights(clock(),rights);
 if(active.length===0)return Object.freeze({state:'disabled',reason:'rights'});
 const worker=await new HistoryArchiveWorker(transport,transport,active,clock).run();
 return Object.freeze({state:'completed',purged,worker});
}
