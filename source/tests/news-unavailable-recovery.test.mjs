import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {NewsContinuation,NEWS_REFRESH_MAX_PAGES} from '../.build/src/iceo/news-continuation.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {article,epoch,CorpusMemoryStore,NOW} from './fixtures/news-corpus.mjs';

const KEY='unavailable-recovery-test-key-'.repeat(3);
const CONTEXT={language:'en',cityId:null,countryCode:'US',geographicHome:true,filter:'all',period:'recent',sourceScope:'all',selection:'browse',pageLease:true,positionLease:true};
const reply=(body,status=200,headers={})=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
const unavailable=(after='30',body={error:'NEWS_CORPUS_UNAVAILABLE'})=>reply(body,503,after===null?{}:{'retry-after':after});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const cards=(count,expiresSoon=()=>false)=>Array.from({length:count},(_,index)=>article(60000+index,{published:NOW-(index+1)*1000,observed:NOW-(expiresSoon(index)?3_597_000:0)}));

/** Actual service, immutable plan, signed cursors and validator; only time and transport faults are controlled. */
function reading(t,originals=cards(100),lease='page2'){
 t.mock.timers.enable({apis:['Date','setTimeout'],now:NOW});
 const original=epoch(originals),originalBytes=JSON.stringify(original),store=new CorpusMemoryStore([original]);
 const service=new NewsPageService(store,KEY,()=>Date.now()),requests=[],witnesses=[];let override=null;
 const model=new NewsContinuation(async(url,init)=>{
  const query=new URL(url,'https://www.dlkt.info').searchParams;
  const request={url,init,at:Date.now(),cursor:query.get('cursor'),renew:query.get('renew'),status:null,page:null};requests.push(request);
  assert.equal(init.method,'GET');assert.equal(init.credentials,'omit');assert.equal(init.body,undefined);
  assert.equal(query.get('lease'),lease);assert.equal(query.get('readingFields'),'3');
  if(override){const response=await override(request,requests.length);if(response){request.status=response.status;return response;}}
  try{
   const page=await service.read(parseNewsPageRequest(url));assert.equal(validNewsPage(page,Date.now()),true);
   request.status=200;request.page=page;return reply(page);
  }catch(error){request.status=error.code==='NEWS_EDITION_EXPIRED'?410:503;return reply({error:error.code??'NEWS_CORPUS_UNAVAILABLE'},request.status);}
 },()=>Date.now(),()=>{witnesses.push(model.view().recovery);});
 return {model,service,store,requests,witnesses,original,originalBytes,override(value){override=value;}};
}
function unchangedPrefix(before,after){assert.ok(after.length>=before.length);for(const [index,item]of before.entries())assert.strictEqual(after[index],item);}
async function tick(t,milliseconds){t.mock.timers.tick(milliseconds);await flush();}

test('503 recovery waits exactly Retry-After and retries the same signed cursor with the original prefix',async t=>{
 const reader=reading(t);await reader.model.start(CONTEXT);
 const prefix=reader.model.view().items,head=reader.model.view().page,receipt=reader.model.editionFor(prefix[0].key);
 reader.override((_request,index)=>index===2?unavailable():null);
 const job=reader.model.next(true);await flush();
 assert.equal(reader.model.view().loading,true,'the first 503 remains inside the same pending action');
 assert.equal(reader.requests.length,2);assert.equal(reader.requests[1].status,503);assert.equal(reader.model.view().error,null);
 assert.deepEqual(reader.model.view().recovery,{reason:'unavailable',delayMs:30000,actionStartedAt:NOW,failedAt:NOW,phase:'waiting',requestNumber:1});
 unchangedPrefix(prefix,reader.model.view().items);assert.strictEqual(reader.model.view().page,head);
 await tick(t,29999);assert.equal(reader.requests.length,2);await tick(t,1);await job;
 const view=reader.model.view();assert.equal(view.error,null);assert.equal(view.loading,false);assert.equal(view.items.length,40);
 assert.equal(reader.requests[2].url,reader.requests[1].url);assert.equal(reader.requests[2].init.cache,reader.requests[1].init.cache);
 assert.equal(reader.requests[2].at-reader.requests[1].at,30000);assert.equal(reader.requests[2].cursor,head.nextCursor);assert.equal(reader.requests[2].renew,null);
 assert.equal(reader.requests.length-1,2);assert.ok(reader.requests.length-1<=NEWS_REFRESH_MAX_PAGES);
 assert.equal(view.page.epoch,head.epoch);assert.equal(view.page.startedAt,head.startedAt);assert.deepEqual(view.page.counts,head.counts);
 assert.equal(view.activeResolvedCount,40);assert.equal(view.unavailableCount,0);unchangedPrefix(prefix,view.items);
 assert.strictEqual(reader.model.editionFor(prefix[0].key),receipt);assert.equal(JSON.stringify(reader.original),reader.originalBytes);
 assert.deepEqual(reader.witnesses.filter(Boolean).map(value=>value.phase),['waiting','retrying','recovered']);
 assert.equal(view.recovery.phase,'recovered');assert.deepEqual(Object.keys(view.recovery).sort(),['actionStartedAt','delayMs','failedAt','phase','reason','requestNumber']);
});

test('a second unavailable response terminates the same action after its single automatic retry',async t=>{
 const reader=reading(t);await reader.model.start(CONTEXT);const prefix=reader.model.view().items;
 reader.override(()=>unavailable('0'));const job=reader.model.next(true);await flush();await tick(t,0);await job;
 assert.equal(reader.requests.length,3);assert.equal(reader.requests[1].url,reader.requests[2].url);
 assert.equal(reader.model.view().error,'unavailable');assert.equal(reader.model.view().recovery.phase,'failed');unchangedPrefix(prefix,reader.model.view().items);
 await tick(t,60000);assert.equal(reader.requests.length,3,'no retry loop or timer calling next()');
});

test('an unavailable third GET cannot acquire a fourth request budget',async t=>{
 const reader=reading(t,cards(100,index=>index>=20&&index<60));await reader.model.start(CONTEXT);const prefix=reader.model.view().items;
 await tick(t,4000);reader.override((_request,index)=>index===4?unavailable():null);
 await reader.model.next(true);assert.equal(reader.requests.length,4);assert.deepEqual(reader.requests.slice(1).map(request=>request.status),[200,200,503]);
 assert.equal(reader.model.view().activeResolvedCount,60);assert.equal(reader.model.view().unavailableCount,40);unchangedPrefix(prefix,reader.model.view().items);
 assert.equal(reader.model.view().error,'unavailable');assert.equal(reader.model.view().recovery,null);
 await tick(t,30000);assert.equal(reader.requests.length,4);
});

test('one preceding unavailable-position page plus503 plus recovery still uses only three GETs',async t=>{
 const reader=reading(t,cards(100,index=>index>=20&&index<40));await reader.model.start(CONTEXT);const prefix=reader.model.view().items;
 await tick(t,4000);reader.override((_request,index)=>index===3?unavailable('1'):null);
 const job=reader.model.next(true);await flush();assert.equal(reader.requests.length,3);assert.equal(reader.model.view().recovery.requestNumber,2);
 await tick(t,1000);await job;const view=reader.model.view();assert.equal(reader.requests.length,4);assert.equal(reader.requests[2].url,reader.requests[3].url);
 assert.equal(view.error,null);assert.equal(view.items.length,40);assert.equal(view.activeResolvedCount,60);assert.equal(view.unavailableCount,20);unchangedPrefix(prefix,view.items);
});

test('503 bodies and headers outside the exact API recovery contract are terminal',async t=>{
 const reader=reading(t);
 const failures=[()=>unavailable(null),()=>unavailable('31'),()=>unavailable('030'),()=>unavailable('-1'),()=>unavailable('1.5'),()=>unavailable('Tue, 15 Dec 2026 00:00:00 GMT'),
  ()=>unavailable('1',{error:'OTHER'}),()=>unavailable('1',{error:'NEWS_CORPUS_UNAVAILABLE',extra:true}),()=>unavailable('1','{'),
  ()=>unavailable('1',{error:'NEWS_CORPUS_UNAVAILABLE',padding:'x'.repeat(1024)}),()=>reply('<html>Unavailable</html>',503,{'content-type':'text/html','retry-after':'1'})];
 for(const fault of failures){
  reader.override(()=>fault());const before=reader.requests.length;await reader.model.start(CONTEXT,true);
  assert.equal(reader.requests.length,before+1);assert.ok(reader.model.view().error);assert.equal(reader.model.view().recovery,null);
  await tick(t,30000);assert.equal(reader.requests.length,before+1);
 }
});

test('HTTP400,401,403,409,410 and invalid200 cannot enter unavailable recovery',async t=>{
 const reader=reading(t);await reader.model.start(CONTEXT);const prefix=reader.model.view().items;
 for(const status of [400,401,403,409,410]){
  reader.override(()=>reply({error:'NEWS_CORPUS_UNAVAILABLE'},status,{'retry-after':'1'}));const before=reader.requests.length;
  await reader.model.next(true);assert.equal(reader.requests.length,before+1);assert.ok(reader.model.view().error);assert.equal(reader.model.view().recovery,null);unchangedPrefix(prefix,reader.model.view().items);
 }
 reader.override(()=>reply({error:'NEWS_CORPUS_UNAVAILABLE'},200,{'retry-after':'1'}));const before=reader.requests.length;await reader.model.next(true);
 assert.equal(reader.requests.length,before+1);assert.equal(reader.model.view().error,'invalid');unchangedPrefix(prefix,reader.model.view().items);
});

test('initial own12s header timeout retries once after1s and cancels a late first response',async t=>{
 const reader=reading(t);let release,lateCanceled=0;
 reader.override((_request,index)=>index===1?new Promise(resolve=>{release=resolve;}):null);
 const job=reader.model.start(CONTEXT);await flush();await tick(t,11999);assert.equal(reader.requests.length,1);assert.equal(reader.model.view().recovery,null);
 await tick(t,1);assert.equal(reader.requests[0].init.signal.aborted,true);assert.equal(reader.model.view().recovery.reason,'initial-timeout');assert.equal(reader.model.view().recovery.phase,'waiting');
 assert.equal(reader.model.view().recovery.actionStartedAt,NOW);assert.equal(reader.model.view().recovery.failedAt-reader.model.view().recovery.actionStartedAt,12000);
 await tick(t,999);assert.equal(reader.requests.length,1);await tick(t,1);await job;
 assert.equal(reader.requests.length,2);assert.equal(reader.requests[0].url,reader.requests[1].url);assert.equal(reader.requests[1].at-NOW,13000);
 assert.equal(reader.model.view().error,null);assert.equal(reader.model.view().items.length,20);assert.equal(reader.model.view().recovery.phase,'recovered');
 const accepted=reader.model.view().items;
 release(new Response(new ReadableStream({cancel(){lateCanceled++;}}),{headers:{'content-type':'application/json'}}));await flush();
 assert.equal(lateCanceled,1);assert.strictEqual(reader.model.view().items,accepted);assert.equal(reader.requests.length,2);
});

test('both initial attempts stall within12s plus1s plus12s with no orphan third attempt',async t=>{
 const reader=reading(t);reader.override(()=>new Promise(()=>{}));const job=reader.model.start(CONTEXT);await flush();
 await tick(t,12000);await tick(t,1000);assert.equal(reader.requests.length,2);await tick(t,11999);assert.equal(reader.model.view().loading,true);
 await tick(t,1);await job;assert.equal(Date.now()-NOW,25000);assert.equal(reader.model.view().error,'unavailable');assert.equal(reader.model.view().recovery.phase,'failed');
 assert.equal(reader.requests.every(request=>request.init.signal.aborted),true);await tick(t,60000);assert.equal(reader.requests.length,2);
});

test('a200 header followed by a stalled body is not an initial-header timeout',async t=>{
 const reader=reading(t);let canceled=0;
 reader.override(()=>new Response(new ReadableStream({cancel(){canceled++;}}),{headers:{'content-type':'application/json'}}));
 const job=reader.model.start(CONTEXT);await flush();await tick(t,12000);await job;
 assert.equal(reader.requests.length,1);assert.equal(canceled,1);assert.equal(reader.model.view().error,'unavailable');assert.equal(reader.model.view().recovery,null);
});

test('a second cursorless GET cannot claim the first request full12s header timeout',async t=>{
 const reader=reading(t,cards(40,()=>true));let release;
 reader.override(async(request,index)=>{
  if(index!==1)return new Promise(()=>{});
  const valid=await reader.service.read(parseNewsPageRequest(request.url));
  return new Promise(resolve=>{release=()=>resolve(reply(valid));});
 });
 const job=reader.model.start(CONTEXT);await flush();await tick(t,6000);release();await flush();
 assert.equal(reader.requests.length,2);assert.equal(reader.requests[1].cursor,null);assert.equal(reader.requests[1].renew,'1');
 await tick(t,5999);assert.equal(reader.model.view().loading,true);await tick(t,1);await job;
 assert.equal(reader.model.view().error,'unavailable');assert.equal(reader.model.view().recovery,null);
 assert.equal(reader.requests.length,2);assert.equal(reader.requests[1].init.signal.aborted,true);await tick(t,1000);assert.equal(reader.requests.length,2);
});

test('all-source locale change cancels stale recovery while repeated new-locale renders preserve a new intent',async t=>{
 const reader=reading(t);await reader.model.start(CONTEXT);const prefix=reader.model.view().items;let failures=0;
 reader.override(()=>++failures<=2?unavailable('1'):null);
 const old=reader.model.next(true);await flush();const changed=reader.model.start({...CONTEXT,language:'fr'});await Promise.all([old,changed]);
 assert.equal(reader.model.view().recovery.phase,'canceled');assert.equal(reader.model.view().error,'unavailable');unchangedPrefix(prefix,reader.model.view().items);
 await tick(t,1000);assert.equal(reader.requests.length,2,'locale changes cannot schedule a replacement edition GET');
 const fresh=reader.model.next(true);await flush();assert.equal(reader.model.view().recovery.phase,'waiting');
 const rerender=reader.model.start({...CONTEXT,language:'fr'});await flush();assert.equal(reader.model.view().recovery.phase,'waiting');
 await tick(t,1000);await Promise.all([fresh,rerender]);assert.equal(reader.model.view().error,null);assert.equal(reader.model.view().items.length,40);unchangedPrefix(prefix,reader.model.view().items);
 assert.equal(reader.requests.every(request=>new URL(request.url,'https://www.dlkt.info').searchParams.get('lang')==='en'),true);
});

test('a presentation change before the first failure prevents an old pending request from starting recovery',async t=>{
 const reader=reading(t);await reader.model.start(CONTEXT);let release;
 reader.override(()=>new Promise(resolve=>{release=resolve;}));const job=reader.model.next(true);await flush();
 const changed=reader.model.start({...CONTEXT,language:'fr'});release(unavailable('1'));await Promise.all([job,changed]);
 assert.equal(reader.model.view().error,'unavailable');assert.equal(reader.model.view().recovery,null);await tick(t,1000);assert.equal(reader.requests.length,2);
});

test('selection changes abort recovery and an old owner cannot cancel the new reading',async t=>{
 const reader=reading(t);await reader.model.start(CONTEXT);reader.override((_request,index)=>index===2?unavailable():null);
 const old=reader.model.next(true);await flush();await reader.model.start({...CONTEXT,countryCode:'CA'});await old;
 const view=reader.model.view();assert.equal(view.error,null);assert.equal(view.page.countryCode,'CA');assert.equal(view.items.length,20);assert.equal(view.recovery,null);
 const requests=reader.requests.length;await tick(t,30000);assert.equal(reader.requests.length,requests);assert.equal(reader.model.view().error,null);
});

test('cancellation during the retry aborts its transport and refuses a late valid response',async t=>{
 const reader=reading(t);await reader.model.start(CONTEXT);const prefix=reader.model.view().items;let release;
 reader.override((_request,index)=>index===2?unavailable('0'):index===3?new Promise(resolve=>{release=resolve;}):null);
 const job=reader.model.next(true);await flush();await tick(t,0);assert.equal(reader.requests.length,3);
 reader.model.cancelRecovery();await job;assert.equal(reader.requests[2].init.signal.aborted,true);assert.equal(reader.model.view().recovery.phase,'canceled');unchangedPrefix(prefix,reader.model.view().items);
 const page=await reader.service.read(parseNewsPageRequest(reader.requests[2].url));release(reply(page));await flush();unchangedPrefix(prefix,reader.model.view().items);assert.equal(reader.model.view().items.length,20);
});

test('a source expiring during Retry-After becomes unavailable instead of being restamped or resurrected',async t=>{
 const reader=reading(t,cards(40,index=>index>=20));await reader.model.start(CONTEXT);const prefix=reader.model.view().items;
 reader.override((_request,index)=>index===2?unavailable():null);const job=reader.model.next(true);await flush();await tick(t,30000);await job;
 const view=reader.model.view();assert.equal(view.error,null);assert.equal(view.items.length,20);assert.equal(view.activeResolvedCount,40);assert.equal(view.unavailableCount,20);assert.equal(view.newsExhausted,true);
 unchangedPrefix(prefix,view.items);assert.equal(JSON.stringify(reader.original),reader.originalBytes);
});

test('legacy edition expiry during cooldown preserves its committed frontier without automatic head recovery',async t=>{
 const reader=reading(t,cards(60),'page'),{positionLease:_positionLease,...legacy}=CONTEXT;
 await reader.model.start(legacy);const before=reader.model.view(),head=before.page,prefix=before.items;
 await tick(t,Date.parse(head.editionExpiresAt??head.expiresAt)-Date.now()-10000);
 reader.override(()=>unavailable());const job=reader.model.next(true);await flush();await tick(t,30000);await job;
 const view=reader.model.view();assert.equal(reader.requests.length,2);assert.equal(view.error,'expired');assert.equal(view.manualContinuation,true);
 assert.strictEqual(view.page,head);assert.equal(view.activeReceivedCount,before.activeReceivedCount);assert.equal(view.activeResolvedCount,before.activeResolvedCount);
 assert.equal(view.retainedCount,before.retainedCount);unchangedPrefix(prefix,view.items);assert.equal(view.recovery.phase,'failed');
});

test('compiled visibility/pagehide hooks cancel recovery and the DOM witness keeps only its six safe fields',async t=>{
 const reader=reading(t),compiled=readFileSync('.build/src/iceo/browser.js','utf8');await reader.model.start(CONTEXT);
 const start=compiled.indexOf("document.addEventListener('visibilitychange'"),end=compiled.indexOf("window.addEventListener('pageshow'",start);assert.ok(start>=0&&end>start);
 const documentHandlers=new Map(),windowHandlers=new Map(),document={visibilityState:'hidden',addEventListener:(name,callback)=>documentHandlers.set(name,callback)};
 runInNewContext(compiled.slice(start,end),{document,window:{addEventListener:(name,callback)=>windowHandlers.set(name,callback)},newsContinuation:reader.model,
  editorialTranslations:{reset(){}},clearTimeout(){},discoveryExpiry:0,publicRefreshTimer:0,savedUpdateExpiry:0,stopNewsObserver(){},stopKnowledgeObserver(){},newsMasonry:null});
 for(const event of ['visibilitychange','pagehide']){
  reader.override(()=>unavailable('1'));const job=reader.model.next(true);await flush();const before=reader.requests.length;
  (event==='visibilitychange'?documentHandlers:windowHandlers).get(event)();await job;
  assert.equal(reader.model.view().recovery.phase,'canceled');await tick(t,1000);assert.equal(reader.requests.length,before);
 }
 const witnessStart=compiled.indexOf('const recovery = newsContinuation.view().recovery;'),witnessEnd=compiled.indexOf("target.setAttribute('aria-busy'",witnessStart);assert.ok(witnessStart>=0&&witnessEnd>witnessStart);
 const target={dataset:{}};runInNewContext(compiled.slice(witnessStart,witnessEnd),{target,newsContinuation:reader.model});
 assert.deepEqual(JSON.parse(target.dataset.newsRecovery),reader.model.view().recovery);
 assert.deepEqual(Object.keys(JSON.parse(target.dataset.newsRecovery)).sort(),['actionStartedAt','delayMs','failedAt','phase','reason','requestNumber']);
});
