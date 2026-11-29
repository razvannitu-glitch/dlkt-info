import assert from 'node:assert/strict';
import test from 'node:test';
import {createHistoryTransport,runHistoryArchive,HistoryTransportError} from '../.build/src/iceo/news-history-transport.js';
import {captureNewsHistory} from '../.build/src/iceo/news-history.js';
import {publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {article,epoch,NOW,iso} from './fixtures/news-corpus.mjs';
const DAY=86400000,project='abcdefghijklmnopqrst',workerKey='A'.repeat(43),collectorKey='B'.repeat(43);
const environment={DLKT_INFO_SUPABASE_PROJECT_REF:project,DLKT_INFO_SUPABASE_URL:'https://'+project+'.supabase.co',
 DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(40),DLKT_INFO_DATA_FOUNDATION_READY:'1',
 DLKT_INFO_NEWS_HISTORY_ENABLED:'1',DLKT_INFO_NEWS_HISTORY_WRITE_KEY:workerKey,DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:collectorKey};
const decision={id:'transport-fixture',revision:1,kind:'global',publisher:'DW',origin:'https://www.dw.com',pathPrefix:'/en/',sourceIds:['news-unclassified'],
 evidenceUrl:'https://example.com/controlled-history-rights',reviewedAt:iso(NOW-DAY),expiresAt:iso(NOW+DAY),retentionApproved:true,commercialHistoricalDisplayApproved:true,fields:'original-title-link-metadata'};
const committed=epoch([article(333)],[],{id:'4',revision:9}),batch=captureNewsHistory(committed,NOW,[decision]);
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json; charset=utf-8'}});
const reference={epoch:committed.epoch,revision:committed.revision,digest:committed.digest,expiresAt:committed.expiresAt};
const ack=value=>({epoch:value.epoch,revision:value.revision,epochDigest:value.epochDigest,batchDigest:publicSnapshotDigest(value),
 considered:value.considered,admitted:value.admitted,omitted:value.omitted,replayed:false});
test('archive transport is disabled unless independent explicit configuration is valid',async()=>{
 const fetcher=()=>assert.fail('disabled configuration must not issue any request');
 for(const patch of [{DLKT_INFO_NEWS_HISTORY_ENABLED:undefined},{DLKT_INFO_NEWS_HISTORY_ENABLED:'0'},{DLKT_INFO_NEWS_HISTORY_ENABLED:'true'},
  {DLKT_INFO_SCHEMA_TRANSITION_V9:'1'},{DLKT_INFO_NEWS_HISTORY_WRITE_KEY:undefined},{DLKT_INFO_NEWS_HISTORY_WRITE_KEY:collectorKey},{CRON_SECRET:workerKey},
  {DLKT_INFO_DATA_FOUNDATION_READY:'0'},{DLKT_INFO_SUPABASE_URL:'https://attacker.invalid'},{DLKT_INFO_NEWS_HISTORY_WRITE_KEY:'bad'}]){
  assert.equal(createHistoryTransport({...environment,...patch},fetcher,()=>NOW),null);
 }
 assert.deepEqual(await runHistoryArchive(null),{state:'disabled',reason:'configuration'});
});
test('only fixed RPCs use the dedicated key; original epoch and receipt are bound end to end',async()=>{
 const calls=[];
 const transport=createHistoryTransport(environment,async(url,init)=>{
  assert.equal(url.origin,'https://'+project+'.supabase.co');assert.equal(url.search,'');assert.equal(url.hash,'');
  assert.equal(init.method,'POST');assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');
  const headers=new Headers(init.headers);
  assert.equal(headers.get('apikey'),environment.DLKT_INFO_SUPABASE_PUBLISHABLE_KEY);
  assert.equal(headers.get('x-dlkt-news-history-write'),workerKey);assert.equal(headers.get('x-dlkt-share-write'),null);
  assert.equal(headers.get('authorization'),null);
  const name=url.pathname.split('/').at(-1),args=JSON.parse(init.body);calls.push({name,args});
  switch(name){
   case 'dlkt_info_history_pending':return json([reference]);
   case 'dlkt_info_history_epoch':return json(committed);
   case 'dlkt_info_history_capture':return json(ack(args.p_batch));
   case 'dlkt_info_history_purge':return json(2);
   default:assert.fail('unexpected RPC');
  }
 },()=>NOW);
 assert.ok(transport);
 const result=await runHistoryArchive(transport,[decision],()=>NOW);
 assert.equal(result.state,'completed');assert.equal(result.purged,2);assert.equal(result.worker.state,'processed');assert.equal(result.worker.admitted,1);
 assert.deepEqual(calls.map(x=>x.name),['dlkt_info_history_purge','dlkt_info_history_pending','dlkt_info_history_epoch','dlkt_info_history_capture']);
 assert.deepEqual(calls[1].args,{p_limit:4});assert.deepEqual(calls[2].args,{p_epoch:4});assert.deepEqual(calls[3].args.p_batch,batch);
 const disabled=await runHistoryArchive(transport,[],()=>NOW);
 assert.deepEqual(disabled,{state:'disabled',reason:'rights'});assert.equal(calls.at(-1).name,'dlkt_info_history_purge');
});
test('malformed epochs, oversized/malformed replies and unexpected redirects fail without exposing upstream text',async()=>{
 for(const value of [null,{...committed,epoch:'5'},{...committed,digest:'f'.repeat(64)}]){
  const transport=createHistoryTransport(environment,async()=>json(value),()=>NOW);
  if(value===null)assert.equal(await transport.read('4',new AbortController().signal),null);
  else await assert.rejects(transport.read('4',new AbortController().signal),{code:'HISTORY_TRANSPORT_INVALID'});
 }
 for(const response of [
  ()=>new Response('private upstream text',{status:403}),
  ()=>new Response('[]',{headers:{'content-type':'text/plain'}}),
  ()=>new Response('[]',{headers:{'content-type':'application/json','content-length':'999999999'}}),
  ()=>new Response(new Uint8Array(17000),{headers:{'content-type':'application/json'}}),
  ()=>new Response(Uint8Array.from([0xff]),{headers:{'content-type':'application/json'}}),
  ()=>new Response('redirect',{status:302,headers:{location:'https://attacker.invalid'}}),
 ]){
  const transport=createHistoryTransport(environment,async()=>response(),()=>NOW);
  await assert.rejects(transport.pending(4,new AbortController().signal),error=>error instanceof HistoryTransportError&&error.message==='HISTORY_TRANSPORT_UNAVAILABLE');
 }
 const guarded=createHistoryTransport(environment,()=>assert.fail('invalid operation must not fetch'),()=>NOW);
 await assert.rejects(guarded.read('4?x=5',new AbortController().signal),{code:'HISTORY_TRANSPORT_INVALID'});
 await assert.rejects(guarded.pending(9,new AbortController().signal),{code:'HISTORY_TRANSPORT_INVALID'});
});
test('parent abort terminates a stuck request without retry or leaking a response',async()=>{
 let calls=0,observed;
 const transport=createHistoryTransport(environment,async(_url,init)=>{calls++;observed=init.signal;return new Promise(()=>{});},()=>NOW);
 const controller=new AbortController(),pending=transport.pending(4,controller.signal);
 controller.abort();
 await assert.rejects(pending,{code:'HISTORY_TRANSPORT_UNAVAILABLE'});
 assert.equal(calls,1);assert.equal(observed.aborted,true);
 await assert.rejects(transport.pending(4,controller.signal),{code:'HISTORY_TRANSPORT_UNAVAILABLE'});assert.equal(calls,1);
});


test('expired or not-yet-active rights run cleanup only and do not consume pending epoch receipts',async()=>{
 const calls=[],transport={
  async purge(){calls.push('purge');return 0;},
  async pending(){assert.fail('inactive rights must not scan the corpus');},
  async read(){assert.fail('inactive rights must not read the corpus');},
  async capture(){assert.fail('inactive rights must not write receipts');},
 };
 for(const rights of [[{...decision,expiresAt:iso(NOW)}],[{...decision,reviewedAt:iso(NOW+1),expiresAt:iso(NOW+DAY)}]]){
  assert.deepEqual(await runHistoryArchive(transport,rights,()=>NOW),{state:'disabled',reason:'rights'});
 }
 assert.deepEqual(calls,['purge','purge']);
});
