import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {ContinuousSnapshotService,DAILY_CACHE_NAMESPACE} from '../.build/src/iceo/daily-cache.js';
import {CONTINUOUS_REFRESH_INTERVAL_MS,publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {handleIceoRefresh} from '../.build/api/iceo-refresh.js';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {NOW,iso,article,snapshot} from './fixtures/news-corpus.mjs';

const response=()=>({headers:{},statusCode:0,body:'',setHeader(name,value){this.headers[name]=value;},end(body=''){this.body=body;}});
const request=(authorization,patch={})=>({method:'GET',url:'/api/iceo-refresh',headers:authorization===undefined?{}:{authorization},...patch});

function durableReadFixture(){
 const original=snapshot([article(1)]),checkedAt=iso(NOW);
 const envelope={version:'iceo-shared-snapshot-1',snapshot:original,digest:publicSnapshotDigest(original),revision:7,
  refreshedAt:checkedAt,lastAttemptAt:checkedAt,lastScheduledAttemptAt:checkedAt,lastScheduledSuccessAt:checkedAt,status:'ready',retryAt:null};
 const calls={reads:0,claims:0,publishes:0,failures:0};
 const ledger={
  writable:true,
  async read(){calls.reads++;return structuredClone(envelope);},
  async claim(){calls.claims++;assert.fail('a public read must not claim a refresh lease');},
  async publish(){calls.publishes++;assert.fail('a public read must not publish');},
  async fail(){calls.failures++;assert.fail('a public read must not change refresh state');},
 };
 return {original,envelope,calls,ledger};
}

test('cache namespace isolates this public catalog by project and registry revision',()=>{
 assert.match(DAILY_CACHE_NAMESPACE,/^prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P:iceo-daily-v1:[a-f0-9]{16}$/u);
 const previousRegistryOnlyHash=createHash('sha256').update(JSON.stringify(ICEO_SOURCES)).digest('hex').slice(0,16);
 assert.notEqual(DAILY_CACHE_NAMESPACE,`prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P:iceo-daily-v1:${previousRegistryOnlyHash}`);
});

for(const operation of ['read','write'])test(`a stalled runtime cache ${operation} releases the durable public result within one second without collection`,{timeout:6000},async context=>{
 context.mock.timers.enable({apis:['setTimeout']});
 const fixture=durableReadFixture(),cacheCalls={reads:0,writes:0};let sourceCalls=0,beginStall;
 const stalled=new Promise(resolve=>{beginStall=resolve;});
 const block=()=>{beginStall();return new Promise(()=>{});};
 const cache={
  read(){cacheCalls.reads++;return operation==='read'?block():Promise.resolve(null);},
  write(){cacheCalls.writes++;return operation==='write'?block():Promise.resolve();},
 };
 const service=new ContinuousSnapshotService(fixture.ledger,async()=>{sourceCalls++;assert.fail('a cache outage cannot acquire upstream sources');},cache,()=>NOW);
 const pending=service.read();await stalled;context.mock.timers.tick(1000);
 const actual=await pending;
 assert.deepEqual(actual.snapshot,fixture.original);
 assert.equal(actual.collection.revision,7);assert.equal(actual.collection.status,'ready');
 assert.equal(actual.snapshot.generatedAt,fixture.original.generatedAt);
 assert.deepEqual(actual.snapshot.cards.map(card=>[card.date,card.observedAt]),fixture.original.cards.map(card=>[card.date,card.observedAt]));
 assert.deepEqual(fixture.calls,{reads:1,claims:0,publishes:0,failures:0});
 assert.deepEqual(cacheCalls,{reads:1,writes:1});assert.equal(sourceCalls,0);
 assert.deepEqual(await service.read(),actual,'the verified durable result remains available after the cache operation expires');
 assert.equal(fixture.calls.reads,1);assert.equal(sourceCalls,0);
});

test('cron endpoint rejects absent, malformed and wrong secrets before any acquisition',async()=>{
 for(const [secret,header] of [[undefined,undefined],['short','Bearer short'],['a'.repeat(32),undefined],['a'.repeat(32),'Bearer '+'b'.repeat(32)],['a'.repeat(32),['Bearer '+'a'.repeat(32)]],['a'.repeat(31)+' ','Bearer '+'a'.repeat(31)+' ']]){
  let calls=0;const res=response();
  await handleIceoRefresh(request(header),res,{environment:{CRON_SECRET:secret},refresh:async()=>{calls++;assert.fail('unauthenticated refresh');}});
  assert.equal(res.statusCode,401);assert.equal(calls,0);
  assert.equal(res.headers['Cache-Control'],'private, no-store');
  assert.deepEqual(JSON.parse(res.body),{error:'AUTHENTICATION_REQUIRED'});
 }
});

test('cron endpoint accepts only a query-free GET and never accepts user-specific payloads',async()=>{
 const secret='x'.repeat(40);let calls=0;
 for(const [patch,expected] of [[{method:'POST'},405],[{method:'HEAD'},405],[{url:'/api/iceo-refresh?user=private'},400]]){
  const res=response();
  await handleIceoRefresh(request('Bearer '+secret,patch),res,{environment:{CRON_SECRET:secret},refresh:async()=>{calls++;assert.fail('unsupported refresh request');}});
  assert.equal(res.statusCode,expected);
 }
 assert.equal(calls,0);
});

test('authenticated cron returns the actual continuous receipt and uses generic errors without exposing internals',async()=>{
 const fixture=durableReadFixture(),secret='z'.repeat(40);let sourceCalls=0;
 fixture.ledger.claim=async(_worker,trigger)=>{
  fixture.calls.claims++;assert.deepEqual(trigger,{kind:'manual'});
  return {version:'iceo-refresh-claim-1',state:'complete',slot:Math.floor(NOW/CONTINUOUS_REFRESH_INTERVAL_MS),fence:7,
   leaseToken:null,leaseExpiresAt:null,retryAt:null};
 };
 const service=new ContinuousSnapshotService(fixture.ledger,async()=>{sourceCalls++;assert.fail('a completed slot cannot recollect');},null,()=>NOW);
 const receipt=await service.refresh();
 assert.equal(receipt.version,'iceo-continuous-refresh-1');assert.equal(receipt.state,'complete');
 assert.equal(receipt.persistedReadback,false);assert.equal(receipt.revision,7);
 const ok=response();
 await handleIceoRefresh(request('Bearer '+secret),ok,{environment:{CRON_SECRET:secret},now:()=>NOW,refresh:trigger=>service.refresh(trigger)});
 assert.equal(ok.statusCode,200);assert.deepEqual(JSON.parse(ok.body),receipt);
 assert.equal(sourceCalls,0);assert.deepEqual(fixture.calls,{reads:2,claims:2,publishes:0,failures:0});
 const failed=response();
 await handleIceoRefresh(request('Bearer '+secret),failed,{environment:{CRON_SECRET:secret},refresh:async()=>{throw new Error('private cache credential');}});
 assert.equal(failed.statusCode,503);assert.equal(failed.headers['Retry-After'],'60');
 assert.deepEqual(JSON.parse(failed.body),{error:'DAILY_REFRESH_UNAVAILABLE'});
});
