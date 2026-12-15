import test from 'node:test';
import assert from 'node:assert/strict';
import {handleNewsPage} from '../.build/api/news-page.js';
import {NewsPageService,NewsPageError} from '../.build/src/iceo/news-page.js';
import {createNewsCorpusStore,NewsCorpusStoreError} from '../.build/src/iceo/news-corpus-store.js';
import {createNewsReadingPlanStore,NewsReadingPlanStoreError} from '../.build/src/iceo/news-reading-plan-store.js';
import {PROVISIONING_INSTANCE_ENVIRONMENT_KEY} from '../.build/src/provisioning/contracts.js';
import {readExpectedInstanceId} from '../.build/src/provisioning/guards.js';
import {NOW,article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const KEY='failure-diagnostics-fixture-key-'.repeat(3);
const WRITER='test-only-corpus-write-key-123456789012345678901234567890';
const PRIVATE='PRIVATE_DIAGNOSTIC_INPUT_DO_NOT_LOG';
const PAGE2='/api/news-page?lang=en&category=all&sourceScope=all&period=recent&selection=browse&lease=page2';
const LEGACY='/api/news-page?lang=en';
const PHASES=new Set(['configuration','reader','capability','corpus','plan-read','plan-put','resolve','validation','enrichment','unknown']);
const REASONS=new Set(['unknown','timeout-before-headers','timeout-after-headers','http-status','response-validation','transport']);
// Synthetic credentials only; every transport test supplies its own fetcher.
const environment={
 DLKT_INFO_SUPABASE_PROJECT_REF:'a'.repeat(20),
 DLKT_INFO_SUPABASE_URL:'https://'+'a'.repeat(20)+'.supabase.co',
 DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(30),
 DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:WRITER,
 [PROVISIONING_INSTANCE_ENVIRONMENT_KEY]:'00000000-0000-4000-8000-000000000001',
};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
function timed(t){
 t.mock.timers.enable({apis:['Date','setTimeout'],now:NOW});
 return async ms=>{t.mock.timers.tick(ms);await flush();};
}
function response(){
 return {statusCode:0,headers:{},body:'',ends:0,
  setHeader(name,value){this.headers[name]=value;},
  end(value=''){this.body=value;this.ends++;}};
}
function startApi(reader,{url=PAGE2,method='GET',headers={},clock=()=>NOW,observer}={}){
 const result=response(),events=[];
 const observe=observer??(event=>events.push(event));
 // The observer is argument seven; optional enrichment dependencies stay at five and six.
 const done=handleNewsPage({url,method,headers},result,reader,clock,undefined,undefined,observe);
 return {result,events,done};
}
function assertUnavailable(result,method='GET'){
 assert.equal(result.statusCode,503);
 assert.equal(result.body,method==='HEAD'?'':JSON.stringify({error:'NEWS_CORPUS_UNAVAILABLE'}));
 assert.equal(result.headers['Content-Type'],'application/json; charset=utf-8');
 assert.equal(result.headers['X-Content-Type-Options'],'nosniff');
 assert.equal(result.headers['Cache-Control'],'no-store');
 assert.equal(result.headers['Retry-After'],'30');
 assert.equal(result.headers.ETag,undefined);
 assert.equal(result.ends,1);
}
function assertEvent(event,expected){
 assert.ok(event&&typeof event==='object');
 assert.deepEqual(Reflect.ownKeys(event).sort(),['event','phase','reason']);
 assert.equal(event.event,'news_page_unavailable');
 assert.ok(PHASES.has(event.phase));
 assert.ok(REASONS.has(event.reason));
 if(expected)assert.deepEqual(event,{event:'news_page_unavailable',...expected});
 const serialized=JSON.stringify(event);
 assert.equal(serialized.includes(PRIVATE),false);
 assert.equal(serialized.includes(WRITER),false);
}
function assertFailure(run,phase,reason,method='GET'){
 assertUnavailable(run.result,method);
 assert.equal(run.events.length,1);
 assertEvent(run.events[0],{phase,reason});
}
function fixture(){
 const cards=Array.from({length:45},(_,index)=>article(index+1,{published:NOW-(index+1)*1000}));
 const store=new CorpusMemoryStore([epoch(cards)]);
 return {store,service:new NewsPageService(store,KEY,()=>NOW)};
}
function corpusService(fetcher,clock=()=>NOW){
 const store=createNewsCorpusStore(environment,fetcher,clock);
 assert.ok(store);
 return new NewsPageService(store,WRITER,clock);
}
function deferred(){
 let resolve,reject;
 const promise=new Promise((accept,deny)=>{resolve=accept;reject=deny;});
 return {promise,resolve,reject};
}
function privateFailure(error){
 error.message=PRIVATE+' upstream message';
 error.cause={url:'https://example.invalid/?cursor='+PRIVATE,authorization:WRITER,body:PRIVATE};
 return error;
}

test('real service capability, corpus and plan-put failures retain distinct stages and the same public503',async t=>{
 const cases=[
  {phase:'capability',reason:'transport',error:()=>new NewsReadingPlanStoreError('NEWS_READING_PLAN_UNAVAILABLE','transport'),reached:['capability']},
  {phase:'corpus',reason:'response-validation',error:()=>new NewsCorpusStoreError('NEWS_CORPUS_UNAVAILABLE','response-validation'),reached:['capability','corpus']},
  {phase:'plan-put',reason:'http-status',error:()=>new NewsReadingPlanStoreError('NEWS_READING_PLAN_UNAVAILABLE','http-status'),reached:['capability','corpus','plan-put']},
 ];
 for(const item of cases)await t.test(item.phase,async()=>{
  const {store,service}=fixture(),reached=[],failure=privateFailure(item.error());
  const capability=store.plans.capability,read=store.read.bind(store),put=store.plans.put;
  store.plans.capability=async()=>{reached.push('capability');if(item.phase==='capability')throw failure;return capability();};
  store.read=async id=>{reached.push('corpus');if(item.phase==='corpus')throw failure;return read(id);};
  store.plans.put=async plan=>{reached.push('plan-put');if(item.phase==='plan-put')throw failure;return put(plan);};
  const run=startApi(service,{headers:{authorization:'Bearer '+PRIVATE,cookie:'session='+PRIVATE}});
  await run.done;
  assertFailure(run,item.phase,item.reason);
  assert.deepEqual(reached,item.reached,'a failed stage cannot initiate downstream work');
  assert.equal(Object.hasOwn(failure,'phase'),false,'classification must not mutate a possibly shared store error');
 });
});

// Keep the fixture's capability and corpus. Only the put goes through the real RPC adapter.
async function startPlanWrite(t){
 const advance=timed(t),{store,service}=fixture(),upstream=deferred(),calls=[];
 t.mock.method(performance,'now',()=>Date.now()-NOW);
 const plans=createNewsReadingPlanStore(environment,async(url,init)=>{
  calls.push({url:String(url),signal:init.signal,action:JSON.parse(init.body).p_action,bytes:Buffer.byteLength(init.body)});
  return upstream.promise;
 },()=>NOW);
 assert.ok(plans);store.plans.put=plans.put;
 const run=startApi(service,{headers:{authorization:'Bearer '+PRIVATE,cookie:PRIVATE}});
 await flush();
 assert.equal(calls.length,1);assert.equal(calls[0].action,'put');
 assert.ok(calls[0].url.endsWith('/dlkt_info_news_reading_plan'));
 assert.ok(calls[0].bytes>0);
 const expectFailure=async(reason,metrics)=>{
  await run.done;
  assertUnavailable(run.result);
  assert.equal(calls[0].signal.aborted,true);
  assert.equal(run.events.length,1);
  const [event]=run.events,expected={...metrics,requestBytes:calls[0].bytes};
  assert.deepEqual(Reflect.ownKeys(event).sort(),['event','phase','reason','rpc']);
  assert.ok(Object.isFrozen(event));assert.ok(Object.isFrozen(event.rpc));
  assert.deepEqual(Reflect.ownKeys(event.rpc).sort(),Object.keys(expected).sort());
  assert.deepEqual(event,{event:'news_page_unavailable',phase:'plan-put',reason,rpc:expected});
  const serialized=JSON.stringify(event);
  assert.ok(!serialized.includes(PRIVATE)&&!serialized.includes(WRITER));
  await advance(30000);
  assert.equal(calls.length,1);assert.equal(run.events.length,1);
 };
 return {advance,run,upstream,expectFailure};
}

test('a stalled plan write has no HTTP status or header timing before headers arrive',async t=>{
 const {advance,run,upstream,expectFailure}=await startPlanWrite(t);
 await advance(3999);assert.equal(run.result.statusCode,0);
 await advance(1);
 await expectFailure('timeout-before-headers',{status:null,headersAfterMs:null,elapsedMs:4000,receivedBytes:0,bodyComplete:false});
 const before=JSON.stringify(run.events);
 upstream.resolve(json({private:PRIVATE}));await flush();
 assert.equal(JSON.stringify(run.events),before,'late headers cannot rewrite the recorded timeout');
});

test('a stalled 200 plan write counts only consumed bytes and keeps the original deadline',async t=>{
 const {advance,run,upstream,expectFailure}=await startPlanWrite(t);
 const chunk=new TextEncoder().encode('€'+PRIVATE);let canceled=0;
 await advance(725);
 upstream.resolve(new Response(new ReadableStream({
  start(controller){controller.enqueue(chunk);},cancel(){canceled++;},
 }),{headers:{'content-type':'application/json','content-length':'8192'}}));
 await flush();await advance(3274);assert.equal(run.result.statusCode,0);
 await advance(1);
 await expectFailure('timeout-after-headers',{status:200,headersAfterMs:725,elapsedMs:4000,receivedBytes:chunk.byteLength,bodyComplete:false});
 assert.equal(canceled,1);
});

test('a plan write rejected with HTTP 429 never reads or logs the upstream error body',async t=>{
 const {advance,upstream,expectFailure}=await startPlanWrite(t);
 await advance(118);
 upstream.resolve(new Response(PRIVATE,{status:429,headers:{'content-type':'application/json','retry-after':'30'}}));
 await expectFailure('http-status',{status:429,headersAfterMs:118,elapsedMs:118,receivedBytes:0,bodyComplete:false});
});

test('a fully received malformed plan response is distinct from an incomplete body',async t=>{
 const {advance,upstream,expectFailure}=await startPlanWrite(t);
 const invalid='€'+PRIVATE;
 await advance(213);
 upstream.resolve(new Response(invalid,{headers:{'content-type':'application/json'}}));
 await expectFailure('response-validation',{status:200,headersAfterMs:213,elapsedMs:213,receivedBytes:Buffer.byteLength(invalid),bodyComplete:true});
});

test('a forged plan-put error cannot supply RPC measurements to the observer',async()=>{
 const error=privateFailure(new NewsPageError('NEWS_CORPUS_UNAVAILABLE','plan-put','http-status'));
 error.rpc=Object.freeze({status:403,headersAfterMs:11,elapsedMs:12,requestBytes:1,receivedBytes:0,bodyComplete:false});
 const run=startApi({async read(){throw error;}});
 await run.done;assertFailure(run,'plan-put','http-status');
});

test('the real reading-plan capability adapter preserves an HTTP failure through its inner catch',async()=>{
 const {store,service}=fixture(),calls=[];
 assert.equal(readExpectedInstanceId(environment[PROVISIONING_INSTANCE_ENVIRONMENT_KEY]),'00000000-0000-4000-8000-000000000001');
 const plans=createNewsReadingPlanStore(environment,async(url,init)=>{
  calls.push({url:String(url),init});
  return new Response(PRIVATE,{status:503,headers:{'content-type':'application/json','retry-after':'30'}});
 },()=>NOW);
 assert.ok(plans);
 store.plans=plans;
 const run=startApi(service);
 await run.done;
 assertFailure(run,'capability','http-status');
 assert.equal(calls.length,1);
 assert.ok(calls[0].url.endsWith('/dlkt_info_read_database_readiness'));
 assert.equal(calls[0].init.method,'POST');
 assert.equal(calls[0].init.credentials,'omit');
 assert.equal(calls[0].init.signal.aborted,true);
 assert.deepEqual(store.reads,[],'an unavailable capability must not read the corpus');
});

test('a valid service continuation reports a typed plan-read failure without exposing its signed cursor',async()=>{
 const {store,service}=fixture(),first=startApi(service);
 await first.done;
 assert.equal(first.result.statusCode,200);assert.deepEqual(first.events,[]);
 const cursor=JSON.parse(first.result.body).nextCursor;
 assert.equal(typeof cursor,'string');assert.ok(cursor.length>0);
 const failure=privateFailure(new NewsReadingPlanStoreError('NEWS_READING_PLAN_UNAVAILABLE','timeout-before-headers'));
 let reads=0;
 store.plans.read=async()=>{reads++;throw failure;};
 const run=startApi(service,{url:PAGE2+'&cursor='+encodeURIComponent(cursor)});
 await run.done;
 assertFailure(run,'plan-read','timeout-before-headers');assert.equal(reads,1);
 assert.equal(JSON.stringify(run.events).includes(cursor),false);
 assert.equal(Object.hasOwn(failure,'phase'),false);
});

test('forged NewsPageError properties and private inputs cannot escape the closed diagnostic fields',async()=>{
 const cases=[
  {phase:PRIVATE,reason:PRIVATE,expected:{phase:'unknown',reason:'unknown'}},
  {phase:{url:PRIVATE},reason:[PRIVATE],expected:{phase:'unknown',reason:'unknown'}},
  {phase:'corpus',reason:{authorization:WRITER},expected:{phase:'corpus',reason:'unknown'}},
  {phase:PRIVATE,reason:'transport',expected:{phase:'unknown',reason:'transport'}},
 ];
 for(const item of cases){
  const failure=privateFailure(new NewsPageError('NEWS_CORPUS_UNAVAILABLE',item.phase,item.reason));
  const run=startApi({async read(){throw failure;}},{headers:{authorization:'Bearer '+PRIVATE,cookie:PRIVATE}});
  await run.done;
  assertUnavailable(run.result);
  assert.equal(run.events.length,1);
  assertEvent(run.events[0],item.expected);
 }
});

test('overlapping calls to one service do not share their in-flight diagnostic stage',async()=>{
 const {store,service}=fixture(),firstCapability=deferred(),secondCorpus=deferred();
 const capabilityFailure=new NewsReadingPlanStoreError('NEWS_READING_PLAN_UNAVAILABLE','http-status');
 const corpusFailure=new NewsCorpusStoreError('NEWS_CORPUS_UNAVAILABLE','transport');
 let capabilities=0,reads=0,puts=0;
 store.plans.capability=()=>++capabilities===1?firstCapability.promise:Promise.resolve('ready');
 store.read=()=>{reads++;return secondCorpus.promise;};
 store.plans.put=async()=>{puts++;throw Error('Unexpected plan write');};
 const first=startApi(service),second=startApi(service);
 await flush();
 assert.equal(capabilities,2);assert.equal(reads,1);
 firstCapability.reject(capabilityFailure);
 await first.done;
 assertFailure(first,'capability','http-status');
 assert.equal(second.result.statusCode,0);assert.deepEqual(second.events,[]);
 secondCorpus.reject(corpusFailure);
 await second.done;
 assertFailure(second,'corpus','transport');
 assertFailure(first,'capability','http-status');
 assert.notEqual(first.events[0],second.events[0]);
 assert.equal(puts,0);
 assert.equal(Object.hasOwn(capabilityFailure,'phase'),false);
 assert.equal(Object.hasOwn(corpusFailure,'phase'),false);
});

test('a throwing observer cannot change503 headers, GET or HEAD bodies, or retry the operation',async()=>{
 for(const method of ['GET','HEAD']){
  const {store,service}=fixture(),observed=[];let reads=0;
  store.read=async()=>{reads++;throw new NewsCorpusStoreError('NEWS_CORPUS_UNAVAILABLE','transport');};
  const run=startApi(service,{method,observer:event=>{
   observed.push(event);throw Error(PRIVATE);
  }});
  await run.done;
  assertUnavailable(run.result,method);
  assert.equal(reads,1);assert.equal(observed.length,1);
  assertEvent(observed[0],{phase:'corpus',reason:'transport'});
 }
});

test('the default warning is one JSON event and never serializes the original error',async t=>{
 const calls=[];t.mock.method(console,'warn',(...args)=>{calls.push(args);});
 const failure=privateFailure(new NewsPageError('NEWS_CORPUS_UNAVAILABLE','corpus','transport'));
 const result=response();
 await handleNewsPage({url:PAGE2,method:'GET',headers:{authorization:'Bearer '+PRIVATE}},result,
  {async read(){throw failure;}},()=>NOW,undefined,undefined);
 assertUnavailable(result);
 assert.equal(calls.length,1);assert.equal(calls[0].length,1);assert.equal(typeof calls[0][0],'string');
 assertEvent(JSON.parse(calls[0][0]),{phase:'corpus',reason:'transport'});
});

test('success,304 and non503 public errors emit no unavailable event',async()=>{
 const valid=fixture(),previous=fixture();previous.store.plans.capability=async()=>'previous-schema';
 const cases=[
  {status:200,reader:valid.service},
  {status:304,reader:valid.service,headers:{'if-none-match':'*'}},
  {status:400,reader:valid.service,url:PAGE2+'&unexpected='+PRIVATE},
  {status:405,reader:valid.service,method:'POST'},
  {status:409,reader:previous.service},
  {status:410,reader:{async read(){throw new NewsPageError('NEWS_EDITION_EXPIRED','corpus','timeout-before-headers');}}},
 ];
 for(const item of cases){
  const run=startApi(item.reader,item);
  await run.done;
  assert.equal(run.result.statusCode,item.status);
  assert.deepEqual(run.events,[],'HTTP'+item.status+' must not emit a503 diagnostic');
  assert.equal(run.result.ends,1);
 }
});

test('the separate readings catalogue keeps its own503 body without emitting a corpus failure event',async()=>{
 const result=response(),events=[],calls=[];let corpusReads=0;
 const fetcher=async(url,init)=>{
  calls.push({url:String(url),init});
  return new Response(PRIVATE,{status:503,headers:{'content-type':'application/json'}});
 };
 await handleNewsPage({url:'/api/news-page?view=readings&lang=en',method:'GET',headers:{}},result,
  {async read(){corpusReads++;throw Error('Catalogue route must not read a corpus');}},()=>NOW,fetcher,undefined,event=>events.push(event));
 assert.equal(result.statusCode,503);
 assert.equal(result.body,JSON.stringify({error:'NEWSROOM_READINGS_UNAVAILABLE'}));
 assert.equal(result.headers['Cache-Control'],'no-store');assert.equal(result.headers['Retry-After'],'30');
 assert.equal(result.headers.ETag,undefined);assert.equal(result.ends,1);
 assert.equal(corpusReads,0);assert.deepEqual(events,[]);assert.equal(calls.length,1);
 assert.ok(calls[0].url.endsWith('/en.json'));
 assert.equal(calls[0].init.method,'GET');assert.equal(calls[0].init.credentials,'omit');assert.equal(calls[0].init.redirect,'error');
});

test('two stalled corpus hops report timeout-before-headers once at the original8s deadline',async t=>{
 const advance=timed(t),calls=[];
 const service=corpusService(async(url,init)=>{
  calls.push({url:String(url),signal:init.signal,at:Date.now()});return new Promise(()=>{});
 },Date.now);
 const run=startApi(service,{url:LEGACY,clock:Date.now});
 await flush();assert.equal(calls.length,1);
 await advance(3999);assert.equal(calls.length,1);assert.equal(run.result.statusCode,0);
 await advance(1);assert.equal(calls.length,2);assert.equal(calls[0].signal.aborted,true);
 assert.deepEqual(calls.map(call=>call.at-NOW),[0,4000]);
 assert.equal(run.result.statusCode,0);assert.deepEqual(run.events,[]);
 await advance(3999);assert.equal(run.result.statusCode,0);assert.equal(calls[1].signal.aborted,false);
 await advance(1);await run.done;
 assert.equal(Date.now()-NOW,8000);assertFailure(run,'corpus','timeout-before-headers');
 assert.ok(calls.every(call=>call.signal.aborted));
 await advance(8000);assert.equal(calls.length,2);assert.equal(run.events.length,1);
});

test('accepted200 headers with a stalled body report timeout-after-headers without a second hop',async t=>{
 const advance=timed(t),calls=[];let canceled=0;
 const service=corpusService(async(_url,init)=>{
  calls.push(init.signal);
  return new Response(new ReadableStream({cancel(){canceled++;}}),{headers:{'content-type':'application/json'}});
 },Date.now);
 const run=startApi(service,{url:LEGACY,clock:Date.now});
 await flush();
 await advance(4000);assert.equal(calls.length,1);assert.equal(calls[0].aborted,false);
 assert.equal(run.result.statusCode,0);assert.deepEqual(run.events,[]);
 await advance(3999);assert.equal(run.result.statusCode,0);
 await advance(1);await run.done;
 assertFailure(run,'corpus','timeout-after-headers');
 assert.equal(Date.now()-NOW,8000);assert.equal(calls.length,1);assert.equal(canceled,1);assert.equal(calls[0].aborted,true);
});

test('late headers from the abandoned first hop cannot relabel a second hop that never receives headers',async t=>{
 const advance=timed(t),calls=[];let releaseFirst,canceledLate=0;
 const service=corpusService(async(_url,init)=>{
  calls.push(init.signal);
  if(calls.length===1)return new Promise(resolve=>{releaseFirst=resolve;});
  return new Promise(()=>{});
 },Date.now);
 const run=startApi(service,{url:LEGACY,clock:Date.now});
 await advance(4000);
 assert.equal(calls.length,2);assert.equal(calls[0].aborted,true);assert.equal(calls[1].aborted,false);
 await advance(500);
 releaseFirst(new Response(new ReadableStream({cancel(){canceledLate++;}}),{headers:{'content-type':'application/json'}}));
 await flush();
 assert.equal(canceledLate,1);assert.equal(run.result.statusCode,0);assert.deepEqual(run.events,[]);
 await advance(3499);assert.equal(run.result.statusCode,0);
 await advance(1);await run.done;
 assertFailure(run,'corpus','timeout-before-headers');
 assert.equal(Date.now()-NOW,8000);assert.equal(calls.length,2);assert.ok(calls.every(signal=>signal.aborted));
});

test('one actual corpus HTTP503 is terminal and reports http-status without retrying Retry-After',async t=>{
 const advance=timed(t),calls=[];
 const service=corpusService(async(_url,init)=>{
  calls.push(init.signal);
  return new Response(PRIVATE,{status:503,headers:{'content-type':'application/json','retry-after':'30'}});
 },Date.now);
 const run=startApi(service,{url:LEGACY,clock:Date.now});
 await run.done;
 assertFailure(run,'corpus','http-status');assert.equal(calls.length,1);assert.equal(calls[0].aborted,true);
 await advance(30000);assert.equal(calls.length,1);assert.equal(run.events.length,1);
});

test('a malformed corpus JSON body reports response-validation and remains one attempt',async t=>{
 const advance=timed(t);let calls=0;
 const service=corpusService(async()=>{
  calls++;return new Response('not-json '+PRIVATE,{headers:{'content-type':'application/json'}});
 },Date.now);
 const run=startApi(service,{url:LEGACY,clock:Date.now});
 await run.done;
 assertFailure(run,'corpus','response-validation');assert.equal(calls,1);
 await advance(8000);assert.equal(calls,1);assert.equal(run.events.length,1);
});

test('two immediately rejected corpus hops report transport without exposing either network error',async t=>{
 const advance=timed(t),calls=[];
 const service=corpusService(async(_url,init)=>{
  calls.push({signal:init.signal,at:Date.now()});throw new TypeError(PRIVATE+' '+WRITER);
 },Date.now);
 const run=startApi(service,{url:LEGACY,clock:Date.now});
 await run.done;
 assertFailure(run,'corpus','transport');assert.equal(calls.length,2);
 assert.deepEqual(calls.map(call=>call.at-NOW),[0,0]);assert.ok(calls.every(call=>call.signal.aborted));
 await advance(8000);assert.equal(calls.length,2);assert.equal(run.events.length,1);
});

test('a corpus read recovered at4s returns200 without emitting the abandoned-hop failure',async t=>{
 const advance=timed(t),value=epoch([article(1)]);let calls=0;
 const service=corpusService(async()=>{
  calls++;if(calls===1)return new Promise(()=>{});return json(value);
 },Date.now);
 const run=startApi(service,{url:LEGACY,clock:Date.now});
 await advance(4000);await run.done;
 assert.equal(calls,2);assert.equal(Date.now()-NOW,4000);
 assert.equal(run.result.statusCode,200);assert.equal(run.result.ends,1);assert.deepEqual(run.events,[]);
});

