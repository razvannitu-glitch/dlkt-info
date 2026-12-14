import test from 'node:test';
import assert from 'node:assert/strict';
import {createNewsCorpusStore,validNewsCorpusEpoch} from '../.build/src/iceo/news-corpus-store.js';
import {NOW,iso,article,epoch} from './fixtures/news-corpus.mjs';
const writer='test-only-corpus-write-key-123456789012345678901234567890';
const environment={DLKT_INFO_SUPABASE_PROJECT_REF:'a'.repeat(20),DLKT_INFO_SUPABASE_URL:'https://'+'a'.repeat(20)+'.supabase.co',DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(30),DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:writer};
const claim={version:'iceo-refresh-claim-1',state:'claimed',slot:1,fence:1,leaseToken:'00000000-0000-4000-8000-000000000001',leaseExpiresAt:iso(NOW+90000),retryAt:null};
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const unavailable=error=>error?.message==='NEWS_CORPUS_UNAVAILABLE';
const outcome=promise=>promise.then(value=>({value}),error=>({error}));
function timed(t){t.mock.timers.enable({apis:['Date','setTimeout'],now:NOW});return async ms=>{t.mock.timers.tick(ms);await flush();};}

test('a stalled first corpus transport is aborted at4s and ten waiters share one recovered read inside8s',async t=>{
 const advance=timed(t),value=epoch([article(1)]),calls=[];let releaseFirst,canceledLate=0;
 const store=createNewsCorpusStore(environment,async(url,init)=>{
  calls.push({url:String(url),init,at:Date.now()});
  if(calls.length===1)return new Promise(resolve=>{releaseFirst=resolve;});
  return json(value);
 },Date.now);
 const pending=Array.from({length:10},()=>outcome(store.read()));
 assert.equal(calls.length,1);await advance(3999);assert.equal(calls.length,1);assert.equal(calls[0].init.signal.aborted,false);
 await advance(1);assert.equal(calls.length,2);assert.equal(calls[0].init.signal.aborted,true);
 const results=await Promise.all(pending);assert.ok(results.every(result=>result.value?.epoch==='1'));
 assert.equal(Date.now()-NOW,4000);assert.equal(calls[1].at-NOW,4000);
 for(const call of calls){assert.ok(call.url.endsWith('/dlkt_info_read_news_corpus'));assert.equal(call.init.method,'POST');assert.equal(call.init.credentials,'omit');assert.equal(call.init.redirect,'error');assert.equal(call.init.cache,'no-store');assert.equal(call.init.headers['x-dlkt-share-write'],writer);assert.deepEqual(JSON.parse(call.init.body),{p_epoch:null});assert.equal(call.init.signal.aborted,true);}
 const late=new Response(new ReadableStream({cancel(){canceledLate++;}}),{headers:{'content-type':'application/json'}});
 releaseFirst(late);await flush();assert.equal(canceledLate,1,'late response is canceled without being admitted or cached');
 assert.deepEqual(await store.read('1'),value);assert.equal(calls.length,2);
 await advance(9999);assert.deepEqual(await store.read(),value);assert.equal(calls.length,2,'latest reuse remains10s after successful validation');
 await advance(1);assert.deepEqual(await store.read(),value);assert.equal(calls.length,3,'the10s latest cache lifetime is not extended');
});

test('a rejected first network hop permits exactly one same-reference read retry',async()=>{
 const value=epoch([article(2)],[],{id:'2',revision:2}),calls=[];
 const store=createNewsCorpusStore(environment,async(url,init)=>{calls.push({url:String(url),init});if(calls.length===1)throw new TypeError('private upstream connection detail');return json(value);},()=>NOW);
 assert.deepEqual(await store.read('2'),value);assert.equal(calls.length,2);
 assert.equal(calls[0].url,calls[1].url);assert.equal(calls[0].init.body,calls[1].init.body);assert.deepEqual(JSON.parse(calls[1].init.body),{p_epoch:2});
 assert.equal(calls[0].init.signal.aborted,true);assert.equal(calls[1].init.signal.aborted,true);
});

test('two stalled hops share the original8s deadline and abort both attempts without background work',async t=>{
 const advance=timed(t),calls=[];let active=0,settled=false;
 const store=createNewsCorpusStore(environment,async(_url,init)=>{active++;calls.push({at:Date.now(),signal:init.signal});init.signal.addEventListener('abort',()=>{active--;},{once:true});return new Promise(()=>{});},Date.now);
 const pending=outcome(store.read()).then(result=>{settled=true;return result;});
 await advance(4000);assert.equal(calls.length,2);assert.equal(active,1);
 await advance(3999);assert.equal(settled,false);assert.equal(calls[1].signal.aborted,false);
 await advance(1);const result=await pending;assert.ok(unavailable(result.error));assert.equal(Date.now()-NOW,8000);assert.equal(active,0);assert.ok(calls.every(call=>call.signal.aborted));
 await advance(8000);assert.equal(calls.length,2,'no late or third attempt');
});

test('real200 headers clear the4s phase timer while body completion still shares the8s deadline',async t=>{
 const advance=timed(t),value=epoch([article(3)]);let body,calls=0,signal;
 const store=createNewsCorpusStore(environment,async(_url,init)=>{calls++;signal=init.signal;return new Response(new ReadableStream({start(controller){body=controller;}}),{headers:{'content-type':'application/json'}});},Date.now);
 let settled=false;const pending=outcome(store.read()).then(result=>{settled=true;return result;});await flush();
 await advance(4000);assert.equal(calls,1);assert.equal(signal.aborted,false);assert.equal(settled,false);
 await advance(3999);body.enqueue(new TextEncoder().encode(JSON.stringify(value)));body.close();await flush();
 const result=await pending;assert.deepEqual(result.value,value);assert.equal(Date.now()-NOW,7999);assert.equal(calls,1);assert.equal(signal.aborted,true);
});

test('a body stalled after real200 headers fails at the shared8s deadline with no retry',async t=>{
 const advance=timed(t);let calls=0,canceled=0,signal;
 const store=createNewsCorpusStore(environment,async(_url,init)=>{calls++;signal=init.signal;return new Response(new ReadableStream({cancel(){canceled++;}}),{headers:{'content-type':'application/json'}});},Date.now);
 const pending=outcome(store.read());await flush();await advance(4000);assert.equal(calls,1);assert.equal(signal.aborted,false);
 await advance(4000);assert.ok(unavailable((await pending).error));assert.equal(calls,1);assert.equal(canceled,1);assert.equal(signal.aborted,true);
});

test('HTTP401403429503 and Retry-After are terminal and never cause an automatic retry',async()=>{
 for(const status of [401,403,429,503]){
  let calls=0;const store=createNewsCorpusStore(environment,async()=>{calls++;return new Response('private backend response',{status,headers:{'content-type':'application/json','retry-after':'30'}});},()=>NOW);
  await assert.rejects(store.read(),unavailable);assert.equal(calls,1,'HTTP'+status+' must remain terminal');
 }
});

test('invalid media, byte bounds, JSON, digest and exact-epoch payloads remain terminal',async()=>{
 const value=epoch([article(4)]),invalidDigest={...value,digest:'f'.repeat(64)};
 for(const respond of [()=>new Response('{}',{headers:{'content-type':'text/html'}}),()=>new Response('{}',{headers:{'content-type':'application/json','content-length':String(9*1024*1024)}}),()=>new Response('not json',{headers:{'content-type':'application/json'}}),()=>json(invalidDigest),()=>json({...value,privateToken:'do-not-expose'}),()=>json({...value,epoch:'2'})]){
  let calls=0;const store=createNewsCorpusStore(environment,async()=>{calls++;return respond();},()=>NOW);
  await assert.rejects(store.read('1'),unavailable);assert.equal(calls,1);
 }
});

test('transport recovery never admits original evidence that expires during the4s wait',async t=>{
 const advance=timed(t),old=NOW-3_598_000,value=epoch([article(5,{now:old})],[],{now:old});let calls=0;
 assert.equal(validNewsCorpusEpoch(value,NOW),true);
 const store=createNewsCorpusStore(environment,async()=>{calls++;if(calls===1)return new Promise(()=>{});return json(value);},Date.now);
 const pending=outcome(store.read());await advance(4000);assert.equal(calls,2);assert.ok(unavailable((await pending).error));assert.equal(validNewsCorpusEpoch(value,Date.now()),false);
});

test('an unavailable refresh never falls back to the prior latest corpus after its10s reuse window',async t=>{
 const advance=timed(t),value=epoch([article(6)]);let calls=0;
 const store=createNewsCorpusStore(environment,async()=>{calls++;if(calls===1)return json(value);return new Promise(()=>{});},Date.now);
 assert.deepEqual(await store.read(),value);await advance(10000);
 const pending=outcome(store.read());await advance(4000);assert.equal(calls,3);await advance(4000);assert.ok(unavailable((await pending).error));assert.equal(calls,3);
});

test('stage and exact-article lookup keep their original single8s attempt',async t=>{
 const advance=timed(t),value=epoch([article(7)]),calls=[];
 const store=createNewsCorpusStore(environment,async(url,init)=>{calls.push({url:String(url),signal:init.signal});return new Promise(()=>{});},Date.now);
 const stage=outcome(store.stage(claim,value.corpus)),lookup=outcome(store.lookup({id:value.corpus.cards[0].id,revision:value.corpus.cards[0].contentHash}));
 await advance(4000);assert.equal(calls.length,2);assert.ok(calls.every(call=>!call.signal.aborted));
 await advance(3999);assert.ok(calls.every(call=>!call.signal.aborted));await advance(1);
 assert.ok(unavailable((await stage).error));assert.ok(unavailable((await lookup).error));assert.equal(calls.length,2);assert.ok(calls.every(call=>call.signal.aborted));
 assert.ok(calls[0].url.endsWith('/dlkt_info_stage_news_corpus'));assert.ok(calls[1].url.endsWith('/dlkt_info_find_news_corpus_article'));
});

test('network failure of stage and lookup remains one attempt and all final failures are redacted',async()=>{
 const value=epoch([article(8)]);let calls=0;
 const store=createNewsCorpusStore(environment,async()=>{calls++;throw Error('private '+writer);},()=>NOW);
 await assert.rejects(store.stage(claim,value.corpus),unavailable);assert.equal(calls,1);
 await assert.rejects(store.lookup({id:value.corpus.cards[0].id,revision:value.corpus.cards[0].contentHash}),unavailable);assert.equal(calls,2);
 await assert.rejects(store.read(),error=>unavailable(error)&&!error.message.includes(writer));assert.equal(calls,4,'read recovery has exactly two bounded attempts');
});

test('two failed read hops still surface as503 through the actual page service and API',async t=>{
 const [{NewsPageService},{handleNewsPage}]=await Promise.all([import('../.build/src/iceo/news-page.js'),import('../.build/api/news-page.js')]);
 const advance=timed(t);let calls=0;
 const store=createNewsCorpusStore(environment,async()=>{calls++;return new Promise(()=>{});},Date.now);
 const service=new NewsPageService(store,writer,Date.now);
 const response={statusCode:0,headers:{},body:'',setHeader(key,value){this.headers[key]=value;},end(value=''){this.body=value;}};
 const pending=handleNewsPage({method:'GET',url:'/api/news-page?lang=en',headers:{}},response,service,Date.now,async()=>{throw Error('No optional external reads on failure');});
 await advance(4000);assert.equal(calls,2);assert.equal(response.statusCode,0);
 await advance(4000);await pending;
 assert.equal(calls,2);assert.equal(response.statusCode,503);assert.equal(response.headers['Cache-Control'],'no-store');assert.equal(response.headers['Retry-After'],'30');
 assert.deepEqual(JSON.parse(response.body),{error:'NEWS_CORPUS_UNAVAILABLE'});
});
