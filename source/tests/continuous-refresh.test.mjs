import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {ContinuousSnapshotService,validDailySnapshot,dailySnapshotFailure,CONTINUOUS_PUBLIC_CACHE_MS,safeRefreshFailureCode} from '../.build/src/iceo/daily-cache.js';
import {createRefreshLedger,publicSnapshotDigest,CONTINUOUS_REFRESH_INTERVAL_MS,validRefreshTrigger} from '../.build/src/iceo/refresh-ledger.js';
import {handleIceoRefresh,refreshRequestTrigger} from '../.build/api/iceo-refresh.js';
import {handleIceo} from '../.build/api/iceo.js';
import {cardContent,cardValidationFailure,validCard} from '../.build/src/iceo/card-validation.js';
import {IceoEngine,reconcile} from '../.build/src/iceo/engine.js';
import {discoverNewsWithDiagnostics,NewsVerificationCache} from '../.build/src/iceo/news-discovery.js';
import {NEWS_INDEX_URL,NEWS_PUBLISHERS} from '../.build/src/iceo/news-sources.js';
import {finalizeEditorialCollection,retainedEditorialCards} from '../.build/src/iceo/editorial-engine.js';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {NewsDiagnosticsBuilder,validNewsDiagnostics} from '../.build/src/iceo/news-diagnostics.js';
import {PUBLIC_EDITORIAL_CATEGORIES,EDITORIAL_CATEGORY_TOPICS} from '../.build/src/iceo/editorial-categories.js';
import {article as corpusArticle,snapshot as corpusSnapshot} from './fixtures/news-corpus.mjs';
import {completeCollection,completeCorpusStore} from './fixtures/continuous-collection.mjs';

const START=Date.parse('2026-11-21T12:00:00.000Z');
const iso=value=>new Date(value).toISOString();
const clone=value=>structuredClone(value);
function snapshot(now=START){
  return {...corpusSnapshot([corpusArticle(900000,{now,published:now-3_600_000})],now),productVersion:'0.9.46',state:'ready'};
}
const empty=()=>({version:'iceo-shared-snapshot-1',snapshot:null,digest:null,revision:0,refreshedAt:null,lastAttemptAt:null,lastScheduledAttemptAt:null,lastScheduledSuccessAt:null,status:'empty',retryAt:null});
const manual={kind:'manual'};
const scheduled=(now=START)=>({kind:'scheduled',executionId:'exec_controlled',scheduleName:'iceo-daily-top',scheduledAt:iso(now),namespace:'default',expression:'*/2 * * * *'});

/** Test double models the server contract; SQL fencing is independently tested against PostgreSQL. */
class Ledger{
  writable=true; now=START; envelope=empty(); lease=null; fence=0; completeSlot=null; reads=0; claims=0; publishes=0; failures=[];
  async read(){this.reads++;return clone(this.envelope);}
  async claim(_worker,trigger){
    this.claims++;const slot=Math.floor(this.now/CONTINUOUS_REFRESH_INTERVAL_MS);
    const shape=state=>({version:'iceo-refresh-claim-1',state,slot,fence:this.fence,leaseToken:null,leaseExpiresAt:null,retryAt:this.envelope.retryAt});
    if(this.lease&&Date.parse(this.lease.claim.leaseExpiresAt)>this.now)return shape('busy');
    if(this.completeSlot===slot)return shape('complete');
    if(this.envelope.retryAt&&Date.parse(this.envelope.retryAt)>this.now)return shape('backoff');
    this.fence++;
    const claim={...shape('claimed'),fence:this.fence,leaseToken:`00000000-0000-4000-8000-${String(this.fence).padStart(12,'0')}`,leaseExpiresAt:iso(this.now+90_000)};
    this.lease={claim,trigger};this.envelope.lastAttemptAt=iso(this.now);this.envelope.status='refreshing';
    if(trigger.kind==='scheduled')this.envelope.lastScheduledAttemptAt=iso(this.now);
    return clone(claim);
  }
  async publish(claim,value,digest){
    if(!this.lease||claim.fence!==this.lease.claim.fence||claim.leaseToken!==this.lease.claim.leaseToken||Date.parse(claim.leaseExpiresAt)<=this.now)throw Error('FENCED');
    this.publishes++;this.completeSlot=claim.slot;
    this.envelope={...this.envelope,snapshot:clone(value),digest,revision:this.envelope.revision+1,refreshedAt:iso(this.now),status:'ready',retryAt:null,
      lastScheduledSuccessAt:this.lease.trigger.kind==='scheduled'?iso(this.now):this.envelope.lastScheduledSuccessAt};
    this.lease=null;return clone(this.envelope);
  }
  async fail(claim,error){
    this.failures.push(error);
    if(!this.lease||claim.fence!==this.lease.claim.fence)return {recorded:false,retryAt:this.envelope.retryAt};
    this.lease=null;this.envelope.status='backoff';this.envelope.retryAt=iso(this.now+30_000);return {recorded:true,retryAt:this.envelope.retryAt};
  }
  seed(value=snapshot()){this.envelope={...empty(),snapshot:clone(value),digest:publicSnapshotDigest(value),revision:1,refreshedAt:value.generatedAt,status:'ready'};}
}
class Cache{entries=new Map();async read(key){return clone(this.entries.get(key));}async write(key,value){this.entries.set(key,clone(value));}}
function serviceFixture(ledger,collect,cache=null,clock=()=>ledger.now,deadline=45_000,corpus=completeCorpusStore(ledger,clock),prepare=null){
 return new ContinuousSnapshotService(ledger,collect,cache,clock,deadline,corpus,prepare);
}
const response=()=>({statusCode:0,headers:{},body:'',setHeader(k,v){this.headers[k]=v;},end(body=''){this.body=body;}});

test('public concurrent cold reads use one durable read and never acquire upstream sources',async()=>{
  const ledger=new Ledger();let sourceCalls=0;
  const service=serviceFixture(ledger,async()=>{sourceCalls++;return completeCollection(snapshot());},new Cache(),()=>ledger.now);
  const outcomes=await Promise.allSettled(Array.from({length:30},()=>service.snapshot()));
  assert.ok(outcomes.every(row=>row.status==='rejected'));assert.equal(ledger.reads,1);assert.equal(sourceCalls,0);assert.equal(ledger.claims,0);
  ledger.seed();const rows=await Promise.all(Array.from({length:30},()=>service.snapshot()));
  assert.equal(ledger.reads,2);assert.equal(sourceCalls,0);assert.ok(rows.every(row=>row.generatedAt===iso(START)));
});

test('runtime cache eviction and outage fall back only to durable public read',async()=>{
  const ledger=new Ledger();ledger.seed();let sources=0;
  const cache={async read(){throw Error('offline');},async write(){throw Error('offline');}};
  const service=serviceFixture(ledger,async()=>{sources++;return completeCollection(snapshot());},cache,()=>ledger.now);
  assert.equal((await service.read()).collection.revision,1);ledger.now+=CONTINUOUS_PUBLIC_CACHE_MS+1;
  assert.equal((await service.snapshot()).generatedAt,iso(START));assert.equal(ledger.reads,2);assert.equal(sources,0);
});

test('two workers compete for one durable lease and duplicate slot never recollects',async()=>{
  const ledger=new Ledger();let calls=0,release,start;
  const begun=new Promise(resolve=>{start=resolve;});
  const collector=async()=>{calls++;start();return new Promise(resolve=>{release=resolve;});};
  const first=serviceFixture(ledger,collector,null,()=>ledger.now),second=serviceFixture(ledger,collector,null,()=>ledger.now);
  const pending=first.refresh(scheduled());await begun;
  const busy=await second.refresh(scheduled());assert.equal(busy.state,'busy');assert.equal(busy.persistedReadback,false);assert.equal(calls,1);
  release(completeCollection(snapshot()));const receipt=await pending;assert.equal(receipt.state,'published');assert.equal(receipt.persistedReadback,true);
  assert.equal(receipt.lastScheduledSuccessAt,iso(START));assert.equal(receipt.selectedCount,1);assert.equal(receipt.minimumMet,false);
  assert.equal((await second.refresh(scheduled())).state,'complete');assert.equal(calls,1);assert.equal(ledger.publishes,1);
});

test('rollover collects again and preserves source publication dates',async()=>{
  const ledger=new Ledger();let calls=0;
  const service=serviceFixture(ledger,async()=>{
    calls++;const value=snapshot(ledger.now);value.cards[0].date=iso(START-3_600_000);
    value.cards[0].contentHash=createHash('sha256').update(JSON.stringify(cardContent(value.cards[0]))).digest('hex');
    return completeCollection(value);
  },null,()=>ledger.now);
  await service.refresh(scheduled());ledger.now+=120_000;await service.refresh(scheduled(ledger.now));
  assert.equal(calls,2);assert.equal(ledger.envelope.revision,2);assert.equal(ledger.envelope.snapshot.cards[0].date,iso(START-3_600_000));
  assert.equal(ledger.envelope.snapshot.cards[0].observedAt,iso(ledger.now));
});

test('expired fenced worker cannot replace the later published snapshot',async()=>{
  const ledger=new Ledger();const old=await ledger.claim('controlled',manual);ledger.now+=120_000;
  const current=await ledger.claim('controlled2',manual),value=snapshot(ledger.now);
  await ledger.publish(current,value,publicSnapshotDigest(value));
  await assert.rejects(ledger.publish(old,snapshot(),publicSnapshotDigest(snapshot())),/FENCED/u);
  assert.equal(ledger.envelope.snapshot.generatedAt,iso(ledger.now));
});

test('failed source check retains dated catalog, records backoff and cannot claim a scheduled success',async()=>{
  const ledger=new Ledger();ledger.seed();ledger.now+=120_000;
  const service=serviceFixture(ledger,async()=>{throw Error('source outage');},null,()=>ledger.now);
  await assert.rejects(service.refresh(scheduled(ledger.now)),/source outage/u);
  assert.equal(ledger.envelope.snapshot.generatedAt,iso(START));assert.equal(ledger.envelope.refreshedAt,iso(START));
  assert.equal(ledger.envelope.lastScheduledSuccessAt,null);assert.equal(ledger.envelope.status,'backoff');
  assert.equal((await service.refresh(scheduled(ledger.now))).state,'backoff');assert.equal(ledger.publishes,0);
  assert.equal((await service.read()).collection.status,'backoff');
});

test('no verified current source and private extra fields are rejected before publication',async()=>{
  for(const mutate of [value=>{value.account={id:'private'};},value=>{value.sources[0].token='private';},value=>{value.sources[0].verifiedAt=iso(START-600_000);},value=>{value.state='unavailable';}]){
    const ledger=new Ledger(),value=snapshot(),collection=completeCollection(value);mutate(value);
    await assert.rejects(serviceFixture(ledger,async()=>collection,null,()=>START).refresh(),/CONTINUOUS_SNAPSHOT_INVALID/u);
    assert.equal(ledger.publishes,0);assert.deepEqual(ledger.failures,['invalid-snapshot']);
  }
});

test('durable invalid or expired snapshots never trigger visitor-side repair',async()=>{
  for(const mutate of [ledger=>{ledger.envelope.snapshot.account={private:true};},ledger=>{ledger.envelope.digest='f'.repeat(64);},ledger=>{ledger.now+=3_600_001;},ledger=>{ledger.envelope.writerKey='private';}]){
    const ledger=new Ledger();ledger.seed();mutate(ledger);let calls=0;
    const service=serviceFixture(ledger,async()=>{calls++;return completeCollection(snapshot());},null,()=>ledger.now);
    await assert.rejects(service.snapshot(),/CONTINUOUS_SNAPSHOT_UNAVAILABLE/u);assert.equal(calls,0);
  }
});

test('canonical digest survives JSONB object key order and detects changed values',()=>{
  const value=snapshot(),reordered=Object.fromEntries(Object.entries(value).reverse());
  assert.equal(publicSnapshotDigest(reordered),publicSnapshotDigest(value));reordered.state='partial';assert.notEqual(publicSnapshotDigest(reordered),publicSnapshotDigest(value));
});

test('bounded collection abort reaches fetch work and does not publish a late result',async()=>{
  const ledger=new Ledger();let aborted=false;
  const collector=signal=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));
  const service=serviceFixture(ledger,collector,null,()=>ledger.now,20);
  await assert.rejects(service.refresh(),/CONTINUOUS_REFRESH_TIMEOUT/u);assert.equal(aborted,true);assert.equal(ledger.publishes,0);assert.deepEqual(ledger.failures,['timeout']);
});

test('manual source checks never invent autonomous scheduled timestamps',async()=>{
  const ledger=new Ledger(),service=serviceFixture(ledger,async()=>completeCollection(snapshot(ledger.now)),null,()=>ledger.now);
  const receipt=await service.refresh();assert.equal(receipt.trigger,'manual');assert.equal(receipt.lastScheduledAttemptAt,null);assert.equal(receipt.lastScheduledSuccessAt,null);
});

test('continuous receipts report actual complete and under-target daily coverage without padding',async()=>{
  for(const count of [30,3]){
    const cards=Array.from({length:count},(_,index)=>{
      const category=PUBLIC_EDITORIAL_CATEGORIES[index%PUBLIC_EDITORIAL_CATEGORIES.length],publisher=NEWS_PUBLISHERS[index];
      const url=publisher.origins[0]+'/continuous-test/coverage-'+index;
      const card={...corpusArticle(index+1,{now:START,published:START-3_600_000}),identity:url,sourceUrl:url,
        title:'Controlled daily publication '+index,publisher:publisher.label,attribution:'Source: '+publisher.label+'.',
        topic:EDITORIAL_CATEGORY_TOPICS[category],sourceIds:['news-'+category]};
      card.id=createHash('sha256').update(JSON.stringify(url)).digest('hex').slice(0,24);
      card.contentHash=createHash('sha256').update(JSON.stringify(cardContent(card))).digest('hex');return card;
    });
    const value=corpusSnapshot(cards,START),collection=completeCollection(value),ledger=new Ledger();
    const receipt=await serviceFixture(ledger,async()=>collection).refresh(scheduled());
    assert.equal(receipt.state,'published');assert.equal(receipt.persistedReadback,true);
    assert.equal(receipt.selectedCount,count);assert.equal(receipt.minimumMet,count>=20);
    assert.equal(receipt.minimum,20);assert.equal(receipt.target,30);assert.equal(receipt.maximum,40);
    assert.equal(receipt.categoryCount,Math.min(count,20));assert.equal(receipt.missingCategories.length,Math.max(20-count,0));
    assert.equal(receipt.completeCoverage,count>=20);assert.equal(receipt.sourceCheckedAt,value.generatedAt);
    assert.equal(receipt.snapshotDigest,publicSnapshotDigest(value));
    assert.deepEqual(ledger.envelope.snapshot.cards,cards);
    const corpus=completeCorpusStore(ledger,()=>ledger.now);
    assert.equal(corpus.stages.length,1);assert.deepEqual(corpus.stages[0].corpus.cards,cards);
    assert.deepEqual(corpus.reads,[String(ledger.fence)]);
  }
});

test('publish acknowledgement without matching durable readback cannot create a success receipt',async()=>{
  const ledger=new Ledger(),originalRead=ledger.read.bind(ledger);
  ledger.read=async()=>ledger.publishes?empty():originalRead();
  await assert.rejects(serviceFixture(ledger,async()=>completeCollection(snapshot()),null,()=>START).refresh(),/CONTINUOUS_SNAPSHOT_UNAVAILABLE/u);
  assert.deepEqual(ledger.failures,['publish-unavailable']);
});

test('runtime cache failure cannot turn a successful durable publication into a failed scheduled run',async()=>{
  const ledger=new Ledger(),badCache={async read(){throw Error('offline');},async write(){throw Error('offline');}};
  const receipt=await serviceFixture(ledger,async()=>completeCollection(snapshot()),badCache,()=>START).refresh(scheduled());
  assert.equal(receipt.state,'published');assert.equal(receipt.persistedReadback,true);assert.equal(ledger.publishes,1);
});

test('only authenticated complete bounded CloudEvents tuple marks a scheduled run',async()=>{
  const headers={authorization:'Bearer '+'s'.repeat(40),'ce-type':'com.vercel.schedule.v1beta','ce-id':'exec_controlled','ce-vssschedulename':'iceo-daily-top','ce-vssscheduledat':iso(START),
    'ce-vssnamespace':'default','ce-vssexpression':'*/2 * * * *','user-agent':'vercel-cron/1.0'};
  assert.deepEqual(refreshRequestTrigger(headers,START),scheduled());
  assert.equal(refreshRequestTrigger({...headers,'ce-id':'urn:vercel:schedule/exec-1.0'},START).kind,'scheduled');
  for(const patch of [{'ce-id':['a','b']},{'ce-vssnamespace':'private'},{'ce-vssschedulename':'other'},{'ce-vssscheduledat':iso(START-900_000)},{'ce-vssexpression':'* * * * *'},{'user-agent':'browser'}])
    assert.deepEqual(refreshRequestTrigger({...headers,...patch},START),manual);
  assert.equal(validRefreshTrigger({...scheduled(),accountId:'private'},START),false);
  let received;
  const ok=response();await handleIceoRefresh({method:'GET',url:'/api/iceo-refresh',headers},ok,{environment:{CRON_SECRET:'s'.repeat(40)},now:()=>START,refresh:async value=>{received=value;return {};}});
  assert.deepEqual(received,scheduled());assert.equal(ok.statusCode,200);
  let calls=0;const bad=response();await handleIceoRefresh({method:'GET',url:'/api/iceo-refresh',headers:{...headers,authorization:'wrong'}},bad,{environment:{CRON_SECRET:'s'.repeat(40)},refresh:async()=>{calls++;return {};}});
  assert.equal(bad.statusCode,401);assert.equal(calls,0);
});

test('public API cache is at most ten seconds and retains conditional GET',async()=>{
  const first=response();await handleIceo({method:'GET',url:'/api/iceo',headers:{}},first,async()=>snapshot(),()=>START);
  assert.equal(first.headers['Cache-Control'],'public, max-age=0, s-maxage=10, must-revalidate');assert.equal(first.headers['X-ICEO-Source-Checked-At'],iso(START));
  const next=response();await handleIceo({method:'GET',url:'/api/iceo',headers:{'if-none-match':first.headers.ETag}},next,async()=>snapshot(),()=>START);assert.equal(next.statusCode,304);assert.equal(next.body,'');
});

test('ledger read carries no writer secret and validates exact public envelope',async()=>{
  const environment={DLKT_INFO_SUPABASE_PROJECT_REF:'abcdefghijklmnopqrst',DLKT_INFO_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(30),DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:'s'.repeat(43)};
  const calls=[],ledger=createRefreshLedger(environment,async(url,init)=>{calls.push({url:new URL(url),init});return new Response(JSON.stringify(empty()),{headers:{'content-type':'application/json'}});});
  assert.equal(ledger.writable,true);await ledger.read();
  assert.equal(calls[0].url.pathname,'/rest/v1/rpc/dlkt_info_read_public_snapshot');assert.equal(calls[0].init.headers['x-dlkt-share-write'],undefined);
  assert.equal(calls[0].init.headers.Authorization,undefined);assert.equal(calls[0].init.redirect,'manual');assert.equal(calls[0].init.credentials,'omit');
  const bad=createRefreshLedger(environment,async()=>new Response(JSON.stringify({...empty(),privateToken:'bad'}),{headers:{'content-type':'application/json'}}));
  await assert.rejects(bad.read(),/REFRESH_LEDGER_UNAVAILABLE/u);
  const oversized=createRefreshLedger(environment,async()=>new Response('{}',{headers:{'content-type':'application/json','content-length':'9999999'}}));
  await assert.rejects(oversized.read(),/REFRESH_LEDGER_UNAVAILABLE/u);
});

test('ledger writer calls use only fixed RPCs and reject bad triggers or missing key before any mutation request',async()=>{
  const environment={DLKT_INFO_SUPABASE_PROJECT_REF:'abcdefghijklmnopqrst',DLKT_INFO_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(30),DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:'s'.repeat(43)};
  const calls=[],claim={version:'iceo-refresh-claim-1',state:'claimed',slot:Math.floor(Date.now()/120_000),fence:1,leaseToken:'00000000-0000-4000-8000-000000000001',leaseExpiresAt:iso(Date.now()+90_000),retryAt:null};
  const ledger=createRefreshLedger(environment,async(url,init)=>{calls.push({url:new URL(url),init});return new Response(JSON.stringify(claim),{headers:{'content-type':'application/json'}});});
  await ledger.claim('00000000-0000-4000-8000-000000000002',manual);
  assert.equal(calls[0].url.pathname,'/rest/v1/rpc/dlkt_info_claim_public_refresh');assert.equal(calls[0].init.headers['x-dlkt-share-write'],environment.DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY);
  assert.deepEqual(JSON.parse(calls[0].init.body),{p_worker_id:'00000000-0000-4000-8000-000000000002',p_trigger:manual});
  await assert.rejects(ledger.claim('00000000-0000-4000-8000-000000000002',{...manual,privateAccount:'secret'}),/REFRESH_LEDGER_INVALID/u);assert.equal(calls.length,1);
  let mutations=0;const readOnly=createRefreshLedger({...environment,DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:undefined},async()=>{mutations++;throw Error('must not fetch');});
  assert.equal(readOnly.writable,false);await assert.rejects(readOnly.claim('00000000-0000-4000-8000-000000000002',manual),/REFRESH_LEDGER_UNAVAILABLE/u);assert.equal(mutations,0);
});

const recoveryEnvironment={DLKT_INFO_SUPABASE_PROJECT_REF:'abcdefghijklmnopqrst',DLKT_INFO_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(30),DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:'s'.repeat(43)};
const recoveryWorker='00000000-0000-4000-8000-000000000002';
const recoveryClaim=()=>({version:'iceo-refresh-claim-1',state:'claimed',slot:Math.floor(Date.now()/120_000),fence:17,leaseToken:'00000000-0000-4000-8000-000000000001',leaseExpiresAt:iso(Date.now()+90_000),retryAt:null});
const ledgerJson=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});

test('claim recovers one lost acknowledgement with byte-identical worker, trigger, authority and RPC',async()=>{
  const trigger=scheduled(Date.now()),durable=recoveryClaim(),requests=[];let committed=0;
  const ledger=createRefreshLedger(recoveryEnvironment,async(url,init)=>{
    requests.push({url:String(url),body:init.body,headers:{...init.headers}});
    if(requests.length===1){committed++;throw Error('lost acknowledgement after commit');}
    return ledgerJson(durable);
  });
  assert.deepEqual(await ledger.claim(recoveryWorker,trigger),durable);
  assert.equal(committed,1);assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);
  assert.deepEqual(JSON.parse(requests[0].body),{p_worker_id:recoveryWorker,p_trigger:trigger});
  assert.equal(new URL(requests[0].url).pathname,'/rest/v1/rpc/dlkt_info_claim_public_refresh');
  assert.equal(requests[0].headers['x-dlkt-share-write'],recoveryEnvironment.DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY);
});
test('claim retries at most once after successful invalid acknowledgements or an ambiguous server error',async()=>{
  const durable=recoveryClaim();
  for(const first of [
    ()=>ledgerJson({...durable,unexpected:true}),
    ()=>new Response('{broken',{headers:{'content-type':'application/json'}}),
    ()=>new Response('wrong response type',{headers:{'content-type':'text/plain'}}),
    ()=>ledgerJson({error:'upstream unavailable'},503)
  ]){
    let calls=0;
    const ledger=createRefreshLedger(recoveryEnvironment,async()=>++calls===1?first():ledgerJson(durable));
    assert.deepEqual(await ledger.claim(recoveryWorker,manual),durable);assert.equal(calls,2);
  }
  for(const [failure,reason] of [[()=>{throw Error('network');},'transport'],[()=>ledgerJson({bad:true}),'invalid-response'],[()=>ledgerJson({},502),'server-error']]){
    let calls=0;
    const ledger=createRefreshLedger(recoveryEnvironment,async()=>{calls++;return failure();});
    await assert.rejects(ledger.claim(recoveryWorker,manual),{code:'REFRESH_LEDGER_UNAVAILABLE',reason});assert.equal(calls,2);
  }
});
test('claim timeout aborts the first hop and allows only one reconciliation attempt',async()=>{
  const durable=recoveryClaim(),signals=[];let firstAborted=false;
  const ledger=createRefreshLedger(recoveryEnvironment,async(_url,init)=>{
    signals.push(init.signal);
    if(signals.length===1)return new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>{firstAborted=true;reject(Error('aborted'));},{once:true}));
    return ledgerJson(durable);
  });
  assert.deepEqual(await ledger.claim(recoveryWorker,manual),durable);
  assert.equal(firstAborted,true);assert.equal(signals.length,2);assert.notEqual(signals[0],signals[1]);
});
test('claim never retries definitive HTTP refusals, valid nonclaimed states or local validation failures',async()=>{
  for(const status of [400,401,403,404,429]){
    let calls=0;const ledger=createRefreshLedger(recoveryEnvironment,async()=>{calls++;return ledgerJson({error:'denied'},status);});
    await assert.rejects(ledger.claim(recoveryWorker,manual),{code:'REFRESH_LEDGER_UNAVAILABLE',reason:'rejected'});assert.equal(calls,1);
  }
  for(const status of [301,302,307,308]){
    let calls=0;
    const ledger=createRefreshLedger(recoveryEnvironment,async(url,init)=>{
      calls++;assert.equal(new URL(url).hostname,'abcdefghijklmnopqrst.supabase.co');assert.equal(init.redirect,'manual');
      return new Response(null,{status,headers:{Location:'https://untrusted.invalid/redirect'}});
    });
    await assert.rejects(ledger.claim(recoveryWorker,manual),{code:'REFRESH_LEDGER_UNAVAILABLE',reason:'rejected'});assert.equal(calls,1);
  }
  for(const state of ['busy','complete','backoff']){
    const value={...recoveryClaim(),state,leaseToken:null,leaseExpiresAt:null};let calls=0;
    const ledger=createRefreshLedger(recoveryEnvironment,async()=>{calls++;return ledgerJson(value);});
    assert.deepEqual(await ledger.claim(recoveryWorker,manual),value);assert.equal(calls,1);
  }
  let calls=0;const ledger=createRefreshLedger(recoveryEnvironment,async()=>{calls++;throw Error('unexpected');});
  await assert.rejects(ledger.claim('invalid-worker',manual),{code:'REFRESH_LEDGER_INVALID'});assert.equal(calls,0);
  const readOnly=createRefreshLedger({...recoveryEnvironment,DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:undefined},async()=>{calls++;throw Error('unexpected');});
  await assert.rejects(readOnly.claim(recoveryWorker,manual),{code:'REFRESH_LEDGER_UNAVAILABLE',reason:'rejected'});assert.equal(calls,0);
  await assert.rejects(ledger.read(),{code:'REFRESH_LEDGER_UNAVAILABLE',reason:'transport'});assert.equal(calls,1);
  await assert.rejects(ledger.publish(recoveryClaim(),snapshot(),publicSnapshotDigest(snapshot())),{code:'REFRESH_LEDGER_UNAVAILABLE',reason:'transport'});assert.equal(calls,2);
  await assert.rejects(ledger.fail(recoveryClaim(),'timeout'),{code:'REFRESH_LEDGER_UNAVAILABLE',reason:'transport'});assert.equal(calls,3);
});

test('official source abort stops network work without caching cancellation or canceling another waiter owner',async()=>{
  const source=ICEO_SOURCES.find(row=>row.id==='ecb-news');let fetched=0,finish,networkSignal;
  const xml='<?xml version="1.0"?><rss><channel><title>ECB - European Central Bank</title><item><title>Official statement</title><link>https://www.ecb.europa.eu/press/test.html</link><pubDate>Fri, 20 Nov 2026 08:00:00 +0100</pubDate></item></channel></rss>';
  const engine=new IceoEngine(async(_url,init)=>{fetched++;networkSignal=init.signal;return new Promise(resolve=>{finish=()=>resolve(new Response(xml,{headers:{'content-type':'application/rss+xml'}}));});},()=>START);
  const owner=engine.read(source),waiterAbort=new AbortController(),waiter=engine.read(source,waiterAbort.signal);
  waiterAbort.abort();await assert.rejects(waiter);assert.equal(networkSignal.aborted,false);finish();assert.equal((await owner).health.state,'verified');assert.equal(fetched,1);
  let aborted=false,started=0;const controller=new AbortController();
  const stopped=new IceoEngine(async(_url,init)=>{started++;return new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));},()=>START);
  const pending=stopped.snapshot(controller.signal);controller.abort();await assert.rejects(pending);assert.equal(aborted,true);assert.ok(started<=8);
});

test('controlled snapshot conforms to the complete public boundary',()=>assert.equal(validDailySnapshot(snapshot(),START),true));

test('a claimed refresh passes only a digest-valid unexpired prior catalog to bounded collection',async()=>{
  const ledger=new Ledger();ledger.seed();ledger.now=START+CONTINUOUS_REFRESH_INTERVAL_MS;
  let previous;
  const service=serviceFixture(ledger,async(_signal,prior)=>{previous=prior;return completeCollection(snapshot(ledger.now));},null,()=>ledger.now);
  await service.refresh(manual);assert.deepEqual(previous,snapshot(START));
  assert.equal(previous.cards[0].observedAt,iso(START));assert.equal(previous.cards[0].contentHash,snapshot(START).cards[0].contentHash);
});

function retainedCatalog(count=500){
 const value=snapshot();
 value.cards=Array.from({length:count},(_,index)=>corpusArticle(index+1,{now:START,published:START-3_600_000}));
 value.sources[0].count=count;
 assert.equal(validDailySnapshot(value,START),true);
 return value;
}

test('a transient prior-ledger read cannot publish a cold replacement for500 valid originals; the next slot recovers',async()=>{
 const ledger=new Ledger(),previous=retainedCatalog();ledger.seed(previous);ledger.now+=CONTINUOUS_REFRESH_INTERVAL_MS;
 const read=ledger.read.bind(ledger);let readFailure=true,sourceCalls=0,fullCorpusReads=0;
 ledger.read=async()=>{if(readFailure){readFailure=false;throw Error('CONTROLLED_PRIOR_READ_UNAVAILABLE');}return read();};
 const service=serviceFixture(ledger,async(signal,prior)=>{
  const retained=await retainedEditorialCards(prior,signal,async()=>{fullCorpusReads++;return {generatedAt:previous.generatedAt,corpus:{cards:previous.cards}};});
  sourceCalls++;const value=snapshot(ledger.now);value.cards=[...(retained?.cards??[]),...value.cards];value.sources[0].count=value.cards.length;return completeCollection(value);
 },null,()=>ledger.now);
 await assert.rejects(service.refresh(manual),/CONTROLLED_PRIOR_READ_UNAVAILABLE/u);
 assert.equal(sourceCalls,0);assert.equal(fullCorpusReads,0);assert.equal(ledger.publishes,0);
 assert.deepEqual(ledger.envelope.snapshot,previous);assert.equal(ledger.envelope.revision,1);
 assert.deepEqual(ledger.failures,['collector-unavailable']);
 ledger.now+=CONTINUOUS_REFRESH_INTERVAL_MS;
 const recovered=await service.refresh(manual);
 assert.equal(recovered.state,'published');assert.equal(sourceCalls,1);assert.equal(fullCorpusReads,1);assert.equal(ledger.publishes,1);
 assert.equal(ledger.envelope.snapshot.cards.length,501);assert.deepEqual(ledger.envelope.snapshot.cards.slice(0,500),previous.cards);
});

test('invalid prior envelopes, digests and snapshot fields block cold replacement including expired malformed data',async()=>{
 for(const mode of ['envelope','digest','snapshot','expired-snapshot']){
  const ledger=new Ledger(),previous=retainedCatalog();ledger.seed(previous);ledger.now+=CONTINUOUS_REFRESH_INTERVAL_MS;
  if(mode==='envelope')ledger.envelope.untrusted='extra';
  if(mode==='digest')ledger.envelope.digest='0'.repeat(64);
  if(mode==='snapshot'||mode==='expired-snapshot'){
   ledger.envelope.snapshot.privateAccount={id:'not-a-public-field'};
   ledger.envelope.digest=publicSnapshotDigest(ledger.envelope.snapshot);
  }
  if(mode==='expired-snapshot')ledger.now=START+3_600_001;
  const unchanged=clone(ledger.envelope.snapshot);let sourceCalls=0;
  const service=serviceFixture(ledger,async()=>{sourceCalls++;return completeCollection(snapshot(ledger.now));},null,()=>ledger.now);
  await assert.rejects(service.refresh(manual),/REFRESH_LEDGER_INVALID/u,mode);
  assert.equal(sourceCalls,0,mode);assert.equal(ledger.publishes,0,mode);assert.equal(ledger.envelope.revision,1,mode);
  assert.deepEqual(ledger.envelope.snapshot,unchanged,mode);assert.deepEqual(ledger.failures,['collector-unavailable'],mode);
 }
});

test('only a confirmed empty ledger or a valid expired prior snapshot permits fresh initialization',async()=>{
 for(const mode of ['empty','expired']){
  const ledger=new Ledger();if(mode==='expired'){ledger.seed(retainedCatalog());ledger.now=START+3_600_001;}
  let sourceCalls=0,previous='unset',fullCorpusReads=0;
  const service=serviceFixture(ledger,async(signal,prior)=>{
   previous=prior;
   const retained=await retainedEditorialCards(prior,signal,async()=>{fullCorpusReads++;throw Error('expired corpus must not be reused');});
   assert.equal(retained,undefined);sourceCalls++;return completeCollection(snapshot(ledger.now));
  },null,()=>ledger.now);
  assert.equal((await service.refresh(manual)).state,'published',mode);
  assert.equal(previous,undefined,mode);assert.equal(sourceCalls,1,mode);assert.equal(fullCorpusReads,0,mode);assert.equal(ledger.publishes,1,mode);
 }
});

test('a full-corpus read failure cannot replace unseen originals with the bounded snapshot; retry reads all originals',async()=>{
 const ledger=new Ledger(),complete=retainedCatalog(),bounded={...complete,cards:complete.cards.slice(0,1),sources:complete.sources.map(source=>({...source,count:1}))};
 ledger.seed(bounded);ledger.now+=CONTINUOUS_REFRESH_INTERVAL_MS;
 let unavailable=true,sourceCalls=0,fullCorpusReads=0;
 const service=serviceFixture(ledger,async(signal,prior)=>{
  const retained=await retainedEditorialCards(prior,signal,async()=>{
   fullCorpusReads++;if(unavailable)throw Error('CONTROLLED_FULL_CORPUS_UNAVAILABLE');return {generatedAt:complete.generatedAt,corpus:{cards:complete.cards}};
  });
  sourceCalls++;const value=snapshot(ledger.now);value.cards=[...(retained?.cards??[]),...value.cards];value.sources[0].count=value.cards.length;return completeCollection(value);
 },null,()=>ledger.now);
 await assert.rejects(service.refresh(manual),/CONTROLLED_FULL_CORPUS_UNAVAILABLE/u);
 assert.equal(sourceCalls,0);assert.equal(fullCorpusReads,1);assert.equal(ledger.publishes,0);
 assert.deepEqual(ledger.envelope.snapshot,bounded);assert.equal(ledger.envelope.revision,1);
 unavailable=false;ledger.now+=CONTINUOUS_REFRESH_INTERVAL_MS;
 assert.equal((await service.refresh(manual)).state,'published');
 assert.equal(sourceCalls,1);assert.equal(fullCorpusReads,2);assert.equal(ledger.publishes,1);
 assert.equal(ledger.envelope.snapshot.cards.length,501);assert.deepEqual(ledger.envelope.snapshot.cards.slice(0,500),complete.cards);
});


test('refresh failure code never exposes secrets, URLs or arbitrary upstream errors',()=>{
 const secret='sb_publishable_PRIVATE_XYZ';
 assert.equal(safeRefreshFailureCode(Object.assign(new Error('private '+secret),{code:'NEWS_CORPUS_INVALID'})),'NEWS_CORPUS_INVALID');
 assert.equal(safeRefreshFailureCode(Object.assign(new Error('private '+secret),{code:'REFRESH_LEDGER_UNAVAILABLE'})),'REFRESH_LEDGER_UNAVAILABLE');
 assert.equal(safeRefreshFailureCode(Object.assign(new Error('https://internal.invalid/?token='+secret),{code:'ENOTFOUND'})),'UNCLASSIFIED');
 assert.equal(safeRefreshFailureCode(new Error(secret)),'UNCLASSIFIED');
 assert.equal(safeRefreshFailureCode({code:secret}),'UNCLASSIFIED');
 assert.equal(safeRefreshFailureCode(null),'UNCLASSIFIED');
});

test('corpus-stage failure logs bounded phase only and keeps publication blocked',async()=>{
 const ledger=new Ledger(),raw='sensitive-credential-never-log';
 const records=[],old=console.warn;
 console.warn=(...values)=>{records.push(values);};
 try{
  const corpusStore={
   async stage(){throw Object.assign(new Error('upstream '+raw),{code:'NEWS_CORPUS_INVALID'});},
   async read(){throw Error('must not read');},async lookup(){throw Error('must not lookup');},
  };
  const collector=async()=>({snapshot:snapshot(),corpus:{},diagnostics:undefined});
  const service=serviceFixture(ledger,collector,null,()=>START,45_000,corpusStore);
  await assert.rejects(service.refresh(),/upstream sensitive-credential-never-log/u);
 }finally{console.warn=old;}
 assert.deepEqual(records,[['DLKT_ICEO_REFRESH_PHASE_FAILED','corpus-stage','NEWS_CORPUS_INVALID']]);
 assert.equal(JSON.stringify(records).includes(raw),false);
 assert.equal(ledger.publishes,0);assert.deepEqual(ledger.failures,['publish-unavailable']);
});

test('untrusted collector errors are redacted at the collection phase',async()=>{
 const ledger=new Ledger(),raw='private-user-or-provider-value',records=[],old=console.warn;
 console.warn=(...values)=>{records.push(values);};
 try{
  const service=serviceFixture(ledger,async()=>{throw Error(raw);},null,()=>START);
  await assert.rejects(service.refresh(),/private-user-or-provider-value/u);
 }finally{console.warn=old;}
 assert.deepEqual(records,[['DLKT_ICEO_REFRESH_PHASE_FAILED','collect','UNCLASSIFIED']]);
 assert.equal(JSON.stringify(records).includes(raw),false);
 assert.deepEqual(ledger.failures,['collector-unavailable']);
});

test('60-second durable-read budget shares a verified snapshot across runtimes without source collection',async()=>{
  assert.equal(CONTINUOUS_REFRESH_INTERVAL_MS,120_000);
  assert.equal(CONTINUOUS_PUBLIC_CACHE_MS,60_000);
  const ledger=new Ledger();ledger.seed();let upstreamCalls=0;
  const cache=new Cache(),writes=[];
  const tracedCache={read:key=>cache.read(key),async write(key,value,ttlSeconds){writes.push({key,ttlSeconds});await cache.write(key,value,ttlSeconds);}};
  const first=serviceFixture(ledger,async()=>{upstreamCalls++;return completeCollection(snapshot());},tracedCache,()=>ledger.now);
  const second=serviceFixture(ledger,async()=>{upstreamCalls++;return completeCollection(snapshot());},tracedCache,()=>ledger.now);
  for(let secondOfMinute=0;secondOfMinute<60;secondOfMinute++){
    ledger.now=START+secondOfMinute*1000;
    const service=secondOfMinute%2===0?first:second;
    const row=await service.read();
    assert.equal(row.snapshot.generatedAt,iso(START));
    assert.equal(row.collection.revision,1);
  }
  assert.equal(ledger.reads,1,'sixty successive calls share one Supabase read');
  assert.deepEqual(writes.map(x=>x.ttlSeconds),[60]);
  assert.equal(upstreamCalls,0);
  ledger.now=START+CONTINUOUS_PUBLIC_CACHE_MS;
  ledger.seed(snapshot(ledger.now));ledger.envelope.revision=2;
  const refreshed=await first.read();
  assert.equal(refreshed.snapshot.generatedAt,iso(ledger.now));
  assert.equal(refreshed.collection.revision,2);
  assert.equal(ledger.reads,2,'next minute must revalidate against durable snapshot');
  assert.deepEqual(writes.map(x=>x.ttlSeconds),[60,60]);
  // A worker may retain its own verified copy for 60 seconds from first use.
  ledger.now+=1001;
  assert.equal((await second.read()).collection.revision,2);
  assert.equal(ledger.reads,2,'separate workers reuse verified shared cache');
  assert.equal(upstreamCalls,0,'public reads never trigger publisher fetching');
});

test('cached public data fails closed once source freshness expires',async()=>{
  const ledger=new Ledger();ledger.seed();
  const cache=new Cache();
  const service=serviceFixture(ledger,async()=>{throw Error('source worker must remain disabled');},cache,()=>ledger.now);
  assert.equal((await service.snapshot()).generatedAt,iso(START));
  ledger.now=START+3_600_000;
  await assert.rejects(service.snapshot(),/CONTINUOUS_SNAPSHOT_UNAVAILABLE/);
  assert.equal(ledger.reads,2,'expired data is not resurrected from the runtime cache');
});

test('snapshot diagnostic names the first rejected contract predicate without copying input',()=>{
  const cases=[
    ['snapshot-shape',v=>{v.privatePayload='private-fixture';}],
    ['snapshot-version',v=>{v.version='bad';}],['snapshot-product',v=>{v.product='other';}],
    ['snapshot-product-version',v=>{v.productVersion='x'.repeat(41);}],['snapshot-mode',v=>{v.mode='other';}],
    ['snapshot-generated-at',v=>{v.generatedAt='not-a-date';}],['snapshot-future',v=>{v.generatedAt=iso(START+300_001);}],
    ['snapshot-expired',v=>{v.generatedAt=iso(START-3_600_000);}],['snapshot-state',v=>{v.state='other';}],
    ['snapshot-flags',v=>{v.accountPersistence=true;}],['snapshot-conflict-count',v=>{v.conflictCount=-1;}],
    ['snapshot-duplicate-count',v=>{v.duplicateCount=0.1;}],['sources-shape',v=>{v.sources=[];}],
    ['source-shape',v=>{v.sources[0].privateKey='private-fixture';}],
    ['source-id',v=>{v.sources[0].id='x'.repeat(81);}],['source-label',v=>{v.sources[0].label=null;}],
    ['source-publisher',v=>{v.sources[0].publisher=null;}],['source-topic',v=>{v.sources[0].topic='__invalid_topic__';}],
    ['source-state',v=>{v.sources[0].state='other';}],['source-checked-at',v=>{v.sources[0].checkedAt='bad';}],
    ['source-verified-at',v=>{v.sources[0].verifiedAt='bad';}],['source-count',v=>{v.sources[0].count=-1;}],
    ['source-rejected',v=>{v.sources[0].rejected=-1;}],['source-error',v=>{v.sources[0].error='x'.repeat(301);}],
    ['source-retry-at',v=>{v.sources[0].retryAt='bad';}],['source-scope',v=>{v.sources[0].scope='x'.repeat(4001);}],
    ['source-terms-url',v=>{v.sources[0].termsUrl='javascript:private-fixture';}],['source-windowed',v=>{v.sources[0].windowed=false;}],
    ['cards-shape',v=>{v.cards=null;}],['card-shape',v=>{v.cards[0].privatePayload='private-fixture';}],
    ['card-title',v=>{v.cards[0].title='';}],['coverage',v=>{v.coverage=['science','science'];}],
    ['duplicate-source-id',v=>{v.sources.push(clone(v.sources[0]));}],
    ['duplicate-card-id',v=>{v.cards.push(clone(v.cards[0]));}],
    ['card-source-reference',v=>{v.cards[0].sourceIds=['unknown'];}],
    ['snapshot-bytes',v=>{v.cards=Array.from({length:300},(_,i)=>({...v.cards[0],id:i.toString(16).padStart(24,'0'),title:'x'.repeat(4000)}));}],
    ['snapshot-serialization',v=>{Object.defineProperty(v,'toJSON',{value(){throw Error('private-fixture');}});}],
  ];
  for(const [expected,mutate] of cases){
    const value=snapshot();mutate(value);
    assert.equal(dailySnapshotFailure(value,START),expected,expected);
    assert.equal(validDailySnapshot(value,START),false,expected);
  }
  assert.equal(dailySnapshotFailure(null,START),'snapshot-shape');
  assert.equal(dailySnapshotFailure(snapshot(),NaN),'snapshot-clock');
  assert.equal(dailySnapshotFailure(snapshot(),START),null);
});

test('card predicate diagnostic preserves optional fields, empty-string policy and boolean admission',()=>{
  const mutations=[
    ['credits',c=>{c.byline='Attributed author';}],['id',c=>{c.id='not-an-id';}],
    ['identity',c=>{c.identity=null;}],['title',c=>{c.title='';}],['topic',c=>{c.topic='__invalid_topic__';}],
    ['kind',c=>{c.kind='other';}],['source-url',c=>{c.sourceUrl='javascript:private-fixture';}],
    ['date',c=>{c.date='bad';}],['observed-at',c=>{c.observedAt='bad';}],['date-label',c=>{c.dateLabel='other';}],
    ['publisher',c=>{c.publisher=null;}],['summary',c=>{c.summary='';}],['boundary',c=>{c.boundary=null;}],
    ['attribution',c=>{c.attribution=null;}],['source-ids',c=>{c.sourceIds=[null];}],
    ['context',c=>{c.context={privatePayload:'private-fixture'};}],
    ['article-subject',c=>{c.articleSubject={privatePayload:'private-fixture'};}],
    ['source-state',c=>{c.sourceState='other';}],['content-hash',c=>{c.contentHash='bad';}],
    ['version',c=>{c.version=1;}],['deadline',c=>{c.deadline='bad';}],
  ];
  assert.equal(cardValidationFailure(null),'object');
  for(const [expected,mutate] of mutations){
    const card=snapshot().cards[0];mutate(card);
    assert.equal(cardValidationFailure(card),expected,expected);assert.equal(validCard(card),false,expected);
    const value=snapshot();value.cards[0]=card;assert.equal(dailySnapshotFailure(value,START),'card-'+expected);
  }
  const card=snapshot().cards[0];
  Object.assign(card,{identity:'',publisher:'',boundary:'',attribution:'',sourceIds:[],version:''});
  assert.equal(cardValidationFailure(card),null);assert.equal(validCard(card),true);
  const value=snapshot();value.cards[0]=card;assert.equal(dailySnapshotFailure(value,START),'card-source-reference');
});

test('snapshot structural boundaries and unchanged broad-state admission stay exact',()=>{
  for(const offset of [-3_599_999,300_000]){
    const value=snapshot();value.generatedAt=iso(START+offset);
    assert.equal(dailySnapshotFailure(value,START),null);
  }
  for(const state of ['ready','partial','unavailable']){
    const value=snapshot();value.state=state;
    assert.equal(validDailySnapshot(value,START),true,'outer refresh owns unavailable rejection');
  }
  const value=snapshot();value.coverage=[];value.sources[0].count=99;value.cards=[];
  assert.equal(validDailySnapshot(value,START),true,'diagnostic adds no count or coverage policy');
});

test('rejected refresh uses the completed collection clock, logs only trusted reason, and never stages or publishes',async()=>{
  const completed=START+1000;
  const cases=[
    ['snapshot-shape',v=>{v.privatePayload='private-fixture';}],
    ['unavailable',v=>{v.state='unavailable';}],
    ['generated-before-run',v=>{v.generatedAt=iso(START-5001);}],
    ['generated-in-future',v=>{v.generatedAt=iso(completed+5001);}],
    ['no-fresh-source',v=>{v.sources[0].verifiedAt=iso(START-5001);}],
  ];
  for(const [reason,mutate] of cases){
    const ledger=new Ledger(),value=snapshot(),records=[],old=console.warn;mutate(value);
    let stages=0;
    const corpusStore={async stage(){stages++;throw Error('must not stage');},async read(){throw Error('must not read corpus');}};
    console.warn=(...args)=>{records.push(args);};
    try{
      const service=serviceFixture(ledger,async()=>{ledger.now=completed;return {snapshot:value,corpus:{},diagnostics:undefined};},null,()=>ledger.now,45_000,corpusStore);
      await assert.rejects(service.refresh(),{message:'CONTINUOUS_SNAPSHOT_INVALID'});
    }finally{console.warn=old;}
    assert.equal(ledger.now,completed,reason);assert.equal(stages,0);assert.equal(ledger.publishes,0);
    assert.deepEqual(ledger.failures,['invalid-snapshot']);
    assert.deepEqual(records,[
      ['DLKT_ICEO_REFRESH_PHASE_FAILED','snapshot-validate','CONTINUOUS_SNAPSHOT_INVALID'],
      ['DLKT_ICEO_SNAPSHOT_REJECTED',reason],
    ]);
    assert.equal(JSON.stringify(records).includes('private-fixture'),false);
  }
});

test('refresh accepts exact five-second boundaries without a diagnostic or timestamp rewrite',async()=>{
  for(const [offset,elapsed] of [[-5000,0],[5000,0],[5000,1000]]){
    const ledger=new Ledger(),value=snapshot(),records=[],old=console.warn;
    value.generatedAt=iso(START+elapsed+offset);value.sources[0].verifiedAt=iso(START-5000);
    console.warn=(...args)=>{records.push(args);};
    try{
      const receipt=await serviceFixture(ledger,async()=>{ledger.now+=elapsed;return completeCollection(value);},null,()=>ledger.now).refresh();
      assert.equal(receipt.state,'published');
    }finally{console.warn=old;}
    assert.equal(ledger.publishes,1);assert.deepEqual(ledger.failures,[]);assert.deepEqual(records,[]);
    assert.equal(ledger.envelope.snapshot.generatedAt,value.generatedAt);
    assert.equal(ledger.envelope.snapshot.sources[0].verifiedAt,iso(START-5000));
  }
});

test('upstream spoofed validation code and reason cannot produce a trusted rejection diagnostic',async()=>{
  const ledger=new Ledger(),records=[],old=console.warn;
  const forged=Object.assign(new Error('private-fixture'),{code:'CONTINUOUS_SNAPSHOT_INVALID',reason:'source-scope',rejectedSnapshot:'private-fixture'});
  console.warn=(...args)=>{records.push(args);};
  try{
    await assert.rejects(serviceFixture(ledger,async()=>{throw forged;},null,()=>START).refresh(),error=>error===forged);
  }finally{console.warn=old;}
  assert.deepEqual(records,[['DLKT_ICEO_REFRESH_PHASE_FAILED','collect','CONTINUOUS_SNAPSHOT_INVALID']]);
  assert.deepEqual(ledger.failures,['collector-unavailable']);assert.equal(ledger.publishes,0);
});

test('overridden collection predicates cannot turn rejection into a valid snapshot',()=>{
  for(const [field,reason] of [['sources','source-shape'],['cards','card-shape']]){
    for(const runCallbacks of [false,true]){
      const value=snapshot();
      Object.defineProperty(value[field],'every',{value(callback){
        if(runCallbacks)Array.prototype.every.call(this,callback);
        return false;
      }});
      assert.equal(dailySnapshotFailure(value,START),reason);
      assert.equal(validDailySnapshot(value,START),false);
    }
  }
});


test('durable collection revalidates a retained original through the unchanged freshness gate when official cache is warm',async()=>{
 const ledger=new Ledger(),publishedAt=iso(START-60_000),verificationCache=new NewsVerificationCache();
 const officialSource=ICEO_SOURCES.find(source=>source.id==='ecb-news');assert.ok(officialSource);
 let officialRequests=0,revalidateRetained=false,failOriginals=false,lastCollected;
 const officialEngine=new IceoEngine(async()=>{
  officialRequests++;
  return new Response('<rss><channel><title>ECB - European Central Bank</title><item><title>Controlled official statement</title>'+
   '<link>https://www.ecb.europa.eu/press/controlled-renewal.html</link><pubDate>'+
   new Date(START-60_000).toUTCString()+'</pubDate></item></channel></rss>',{headers:{'content-type':'application/rss+xml'}});
 },()=>ledger.now);
 const rows=[1,2,3].map(index=>({sourceUrl:'https://www.reuters.com/technology/durable-revalidation-'+index,
  title:'New artificial intelligence software launches for laptops',publisher:'Reuters',indexedAt:iso(START),category:'technology'}));
 const originalRequests=[];
 const fetcher=async input=>{
  const url=String(input);
  if(url===NEWS_INDEX_URL)return new Response('<rss><channel><title>GDELT Article List RSS Feed</title><link>'+
   NEWS_INDEX_URL+'</link><lastBuildDate>'+new Date(ledger.now).toUTCString()+'</lastBuildDate>'+
   rows.map(row=>'<item><title>'+row.title+'</title><link>'+row.sourceUrl+'</link></item>').join('')+
   '</channel></rss>',{headers:{'content-type':'application/rss+xml'}});
  const row=rows.find(row=>row.sourceUrl===url);assert.ok(row,'only an approved original may be reverified');
  originalRequests.push(url);
  const html=failOriginals?'<html><head></head></html>':'<html><head><link rel="canonical" href="'+url+
   '"><script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',url,headline:row.title,datePublished:publishedAt})+
   '</script></head></html>';
  return new Response(html,{headers:{'content-type':'text/html'}});
 };
 const collect=async(signal,previous)=>{
  const official=await officialEngine.read(officialSource,signal);
  const news=await discoverNewsWithDiagnostics(fetcher,ledger.now,rows,undefined,
   {publisherIndexes:false,frontpageHighlights:false,maxArticleRequests:60,verificationCache,
    retainedCards:previous?.cards??[],revalidateRetained});
  const collection=finalizeEditorialCollection(reconcile([official,...news.sources]),[],news.diagnostics,ledger.now);
  lastCollected=collection.snapshot;return collection;
 };
 const service=serviceFixture(ledger,collect,null,()=>ledger.now);
 assert.equal((await service.refresh(scheduled(ledger.now))).state,'published');
 assert.equal(ledger.publishes,1);assert.equal(officialRequests,1);assert.equal(originalRequests.length,3);
 const original=clone(ledger.envelope.snapshot),officialBefore=original.sources.find(source=>source.id==='ecb-news');
 originalRequests.length=0;ledger.now+=CONTINUOUS_REFRESH_INTERVAL_MS;
 await assert.rejects(service.refresh(scheduled(ledger.now)),/CONTINUOUS_SNAPSHOT_INVALID/,
  'fully reusable articles plus warm official cache reproduce the real rejection');
 assert.equal(originalRequests.length,0);assert.equal(officialRequests,1);assert.equal(ledger.publishes,1);
 assert.deepEqual(ledger.envelope.snapshot,original);assert.deepEqual(ledger.failures,['invalid-snapshot']);
 revalidateRetained=true;ledger.now+=CONTINUOUS_REFRESH_INTERVAL_MS;
 const receipt=await service.refresh(scheduled(ledger.now));
 assert.equal(receipt.state,'published');assert.equal(receipt.persistedReadback,true);
 assert.equal(ledger.publishes,2);assert.equal(officialRequests,1);assert.equal(originalRequests.length,1);
 assert.equal(receipt.lastScheduledSuccessAt,iso(ledger.now));
 const renewed=ledger.envelope.snapshot,renewedUrl=originalRequests[0];
 assert.deepEqual(renewed.sources.find(source=>source.id==='ecb-news'),officialBefore,
  'cache freshness is not fabricated for official sources');
 for(const prior of original.cards){
  const current=renewed.cards.find(card=>card.id===prior.id);assert.ok(current);
  if(current.sourceUrl===renewedUrl){
   assert.equal(current.observedAt,iso(ledger.now));assert.equal(current.contentHash,prior.contentHash);
   assert.equal(current.date,prior.date);assert.equal(current.title,prior.title);
  }else assert.deepEqual(current,prior,'only the original actually fetched gets a new observation');
 }
 originalRequests.length=0;failOriginals=true;ledger.now+=CONTINUOUS_REFRESH_INTERVAL_MS;
 await assert.rejects(service.refresh(scheduled(ledger.now)),/CONTINUOUS_SNAPSHOT_INVALID/);
 assert.equal(originalRequests.length,1);assert.equal(officialRequests,1);assert.equal(ledger.publishes,2);
 assert.ok(lastCollected.cards.every(card=>card.sourceUrl!==originalRequests[0]),
  'a failed selected original is not resurrected from retained cards');
 assert.ok(lastCollected.sources.every(source=>source.verifiedAt===null||Date.parse(source.verifiedAt)<ledger.now-5_000));
 assert.deepEqual(ledger.envelope.snapshot,renewed,'failure cannot publish or re-date the last good snapshot');
 const requestsBeforeRead=originalRequests.length;await service.read();
 assert.equal(originalRequests.length,requestsBeforeRead,'public reads never perform reserved revalidation');
});


function rejectedAcquisitionFixture(mode='rate-limited'){
 const builder=new NewsDiagnosticsBuilder(START);
 const candidates=[
  {sourceUrl:'https://www.bbc.com/news/articles/controlled-rejected-original'},
  {sourceUrl:'https://www.bbc.com/news/articles/controlled-retained-original'},
 ];
 builder.index(null,true,null);builder.pool(candidates);builder.scheduled(candidates.slice(0,1));
 if(mode!=='deadline')builder.request(candidates[0].sourceUrl);
 builder.failed(candidates[0].sourceUrl,mode==='deadline'?'NEWS_GLOBAL_DEADLINE':'NEWS_HTTP_429');
 builder.retain({...candidates[1],observedAt:iso(START-60_000)});
 return builder.finish();
}

test('rejected acquisition logs distinguish an attempted refusal from a deadline before any original request',async()=>{
 for(const mode of ['rate-limited','deadline']){
  const diagnostics=rejectedAcquisitionFixture(mode),value=snapshot(),records=[],old=console.warn;
  assert.equal(validNewsDiagnostics(diagnostics,START),true);
  value.sources[0].verifiedAt=iso(START-60_000);
  const before=JSON.stringify({value,diagnostics}),ledger=new Ledger();let stages=0;
  console.warn=(...args)=>{records.push(args);};
  try{
   const service=serviceFixture(ledger,async()=>({snapshot:value,corpus:{},diagnostics}),null,()=>START,45_000,
    {async stage(){stages++;throw Error('must not stage');},async read(){throw Error('must not read');}});
   await assert.rejects(service.refresh(),{message:'CONTINUOUS_SNAPSHOT_INVALID'});
  }finally{console.warn=old;}
  const summaries=records.filter(row=>row[0]==='DLKT_ICEO_ACQUISITION_REJECTED');
  assert.equal(summaries.length,1);const summary=JSON.parse(summaries[0][1]);
  assert.equal(summary.version,'iceo-rejected-acquisition-1');
  assert.deepEqual(summary.counts,diagnostics.totals);
  assert.equal(summary.counts.scheduled,1);assert.equal(summary.counts.verifiedNow,0);assert.equal(summary.counts.retained,1);
  assert.equal(summary.counts.requestAttempts,mode==='deadline'?0:1);
  assert.equal(summary.counts.deferredBeforeAttempt,mode==='deadline'?1:0);
  assert.deepEqual(summary.indexes,{attempted:1,verified:1,unavailable:0,deferred:0});
  assert.deepEqual(summary.reasons,[{code:mode,count:1},{code:'request-capacity',count:1}],
   'unscheduled pool capacity stays distinct from a request actually reaching its cap');
  assert.deepEqual(records.slice(1),[
   ['DLKT_ICEO_REFRESH_PHASE_FAILED','snapshot-validate','CONTINUOUS_SNAPSHOT_INVALID'],
   ['DLKT_ICEO_SNAPSHOT_REJECTED','no-fresh-source'],
  ]);
  assert.equal(stages,0);assert.equal(ledger.publishes,0);assert.deepEqual(ledger.failures,['invalid-snapshot']);
  assert.equal(JSON.stringify({value,diagnostics}),before);
  const output=JSON.stringify(records);
  for(const excluded of ['https://','www.bbc.com','controlled-rejected-original','controlled-retained-original','publisherId','indexId','lastVerifiedAt','checkedAt'])
   assert.equal(output.includes(excluded),false,excluded);
 }
});

test('malformed or secret-bearing acquisition diagnostics cannot add output to a rejected snapshot',async()=>{
 const mutations=[
  value=>{value.privateUrl='https://private.invalid/secret-token';},
  value=>{value.totals.requestAttempts='secret-token';},
  value=>{value.issues=['secret-token'];},
  value=>{value.groups[0].reasons[0].code='secret-token';},
 ];
 for(const mutate of mutations){
  const diagnostics=clone(rejectedAcquisitionFixture());mutate(diagnostics);
  assert.equal(validNewsDiagnostics(diagnostics,START),false);
  const value=snapshot(),ledger=new Ledger(),records=[],old=console.warn;value.sources[0].verifiedAt=iso(START-60_000);
  console.warn=(...args)=>{records.push(args);};
  try{
   await assert.rejects(serviceFixture(ledger,async()=>({snapshot:value,corpus:{},diagnostics}),null,()=>START).refresh(),
    {message:'CONTINUOUS_SNAPSHOT_INVALID'});
  }finally{console.warn=old;}
  assert.deepEqual(records,[
   ['DLKT_ICEO_REFRESH_PHASE_FAILED','snapshot-validate','CONTINUOUS_SNAPSHOT_INVALID'],
   ['DLKT_ICEO_SNAPSHOT_REJECTED','no-fresh-source'],
  ]);
  assert.equal(JSON.stringify(records).includes('secret-token'),false);
  assert.equal(ledger.publishes,0);assert.deepEqual(ledger.failures,['invalid-snapshot']);
 }
});
