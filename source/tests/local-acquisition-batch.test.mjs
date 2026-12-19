import assert from 'node:assert/strict';
import test from 'node:test';
import {runLocalNewsBatch,LocalNewsService} from '../.build/src/local/news-service.js';
import {CITY_NEWS_FEEDS,newsFeedsFor} from '../.build/src/local/news-policy.js';
import {findCity} from '../.build/src/local/cities.js';
import {collectCorpusLocalNews} from '../.build/src/iceo/news-corpus.js';

const city=findCity('683506'),uncovered=findCity('2643743');
assert.ok(city&&uncovered);
const now=Date.parse('2026-12-17T12:00:00Z');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const currentFeeds=newsFeedsFor(city);
const waitForAbort=signal=>new Promise((_,reject)=>{
 if(signal.aborted){reject(signal.reason);return;}
 signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
});
const robots=()=>new Response('User-agent: *\nAllow: /\n',{headers:{'content-type':'text/plain'}});
const sourceFor=url=>currentFeeds.find(feed=>new URL(feed.endpoint).origin===new URL(url).origin);
const feedResponse=source=>{
 const article=source.id==='bucharest-b365'?'https://b365.ro/trafic-bucuresti-123456/':'https://buletin.de/bucuresti/trafic-bucuresti-control/';
 const body=`<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${source.title}</title><link>${source.home}</link><item><title>București: Metrorex publică programul</title><link>${article}</link><pubDate>${new Date(now-3600000).toUTCString()}</pubDate><description><![CDATA[Metrorex publică detaliile programului în articol.]]></description><dc:creator>Autor Exemplu</dc:creator></item></channel></rss>`;
 return new Response(body,{headers:{'content-type':'application/rss+xml'}});
};

test('one bounded worker pool finishes more than four source jobs in stable input order',async()=>{
 const jobs=Array.from({length:11},(_,i)=>i),started=[],release=new Map();let active=0,peak=0;
 const result=runLocalNewsBatch(jobs,async id=>{
  started.push(id);active++;peak=Math.max(peak,active);
  await new Promise(resolve=>release.set(id,resolve));active--;return{id};
 });
 assert.deepEqual(started,[0,1,2,3]);
 // Complete in a different order than admission; every release exposes only
 // one next source opportunity. No fifth job is launched prematurely.
 for(const id of [3,0,4,1,5,6,2,7,8,10,9]){
  assert.ok(release.has(id),String(id));release.get(id)();await flush();
  assert.ok(active<=4);
 }
 assert.equal(peak,4);assert.deepEqual(started,jobs);assert.deepEqual(await result,jobs.map(id=>({id})));
});

test('batch cancellation reaches active source jobs and never starts pending jobs',async()=>{
 const controller=new AbortController(),started=[];
 const task=runLocalNewsBatch(Array.from({length:11},(_,i)=>i),(id,signal)=>{
  started.push(id);assert.equal(signal,controller.signal);return waitForAbort(signal);
 },controller.signal);
 assert.deepEqual(started,[0,1,2,3]);
 const rejected=assert.rejects(task,/collector stopped/);
 controller.abort(Error('collector stopped'));await rejected;await flush();
 assert.deepEqual(started,[0,1,2,3]);
 await assert.rejects(runLocalNewsBatch([1],()=>{assert.fail('aborted batch dispatched');},controller.signal),/collector stopped/);
});

test('multi-city collection preserves per-city health, registered source order and existing single-city cache',async()=>{
 const requests=[],service=new LocalNewsService(async url=>{
  const value=String(url),source=sourceFor(value);assert.ok(source);requests.push(value);
  return value.endsWith('/robots.txt')?robots():feedResponse(source);
 },()=>now);
 // This includes more than four source jobs; duplicate reads reuse the exact
 // same documents, while uncovered cities acquire nothing.
 const cities=[uncovered,city,city,city,uncovered,city];
 const batch=await service.snapshotMany(cities,{full:true});
 assert.deepEqual(batch.map(row=>row.city),cities);
 assert.deepEqual(batch[0].snapshot,{articles:[],sources:[]});
 for(const row of batch.filter(row=>row.city.id===city.id)){
  assert.equal(row.snapshot.articles.length,currentFeeds.length);
  assert.deepEqual(row.snapshot.sources.map(source=>source.sourceId),currentFeeds.map(source=>source.id));
  assert.ok(row.snapshot.sources.every(source=>source.state==='ready'&&source.error===null));
  assert.ok(row.snapshot.articles.every(article=>article.checkedAt===new Date(now).toISOString()));
 }
 assert.equal(requests.length,2*currentFeeds.length);
 assert.deepEqual(await service.snapshot(city),batch[1].snapshot);
 assert.equal(requests.length,2*currentFeeds.length);
});

test('cancelling active real-feed acquisitions aborts network signals, launches nothing later and permits a fresh attempt',async()=>{
 const controller=new AbortController(),calls=[],activeFeeds=[];let pause=true,started;
 const allStarted=new Promise(resolve=>{started=resolve;});
 const service=new LocalNewsService(async(url,init)=>{
  const value=String(url),source=sourceFor(value);assert.ok(source);assert.ok(init.signal);calls.push(value);
  if(value.endsWith('/robots.txt'))return robots();
  if(!pause)return feedResponse(source);
  activeFeeds.push(init.signal);if(activeFeeds.length===currentFeeds.length)started();
  return waitForAbort(init.signal);
 },()=>now);
 const task=service.snapshotMany([city,city,city,city],{signal:controller.signal,full:true});
 const rejected=assert.rejects(task,/collector stopped/);await allStarted;
 controller.abort(Error('collector stopped'));await rejected;await flush();
 assert.ok(activeFeeds.every(signal=>signal.aborted));
 assert.equal(calls.length,currentFeeds.length*2,'cancel does not launch subsequent jobs');
 pause=false;
 const retry=await service.snapshot(city);
 assert.equal(retry.articles.length,currentFeeds.length);
 assert.ok(retry.sources.every(source=>source.state==='ready'&&source.error===null),'caller abort is not publisher backoff');
 assert.equal(calls.length,currentFeeds.length*3,'robots-cache evidence is retained, cancelled feeds are not');
});

test('aborting one reader leaves the shared acquisition alive for another',async()=>{
 const controller=new AbortController(),pending=[],signals=[];let started;
 const allStarted=new Promise(resolve=>{started=resolve;});
 const service=new LocalNewsService(async(url,init)=>{
  const value=String(url),source=sourceFor(value);assert.ok(source);
  if(!value.endsWith('/robots.txt'))return feedResponse(source);
  signals.push(init.signal);
  const response=new Promise(resolve=>pending.push(resolve));
  if(signals.length===currentFeeds.length)started();
  return response;
 },()=>now);
 const first=service.snapshot(city,{signal:controller.signal});
 const second=service.snapshot(city);
 const rejected=assert.rejects(first,/reader stopped/);await allStarted;
 controller.abort(Error('reader stopped'));await rejected;
 assert.ok(signals.every(signal=>!signal.aborted));
 pending.forEach(resolve=>resolve(robots()));
 assert.equal((await second).articles.length,currentFeeds.length);
});

test('a late fetch response or stalled body that ignores abort cannot retain a document slot or overwrite a fresh check', {timeout:3000}, async()=>{
 for(const stall of ['fetch','body']){
  const controller=new AbortController(),late=[],calls=[];let paused=true,time=now,started;
  const allStarted=new Promise(resolve=>{started=resolve;});
  const service=new LocalNewsService(async(url,init)=>{
   const value=String(url),source=sourceFor(value);assert.ok(source);calls.push(value);
   if(value.endsWith('/robots.txt'))return robots();
   if(!paused)return feedResponse(source);
   assert.ok(init.signal);
   if(stall==='fetch')return new Promise(resolve=>{
    late.push(()=>resolve(feedResponse(source)));if(late.length===currentFeeds.length)started();
   });
   const body=new ReadableStream({start(stream){
    late.push(()=>{stream.enqueue(new TextEncoder().encode('<rss/>'));stream.close();});
    if(late.length===currentFeeds.length)started();
   }});
   return new Response(body,{headers:{'content-type':'application/rss+xml'}});
  },()=>time);
  const task=service.snapshot(city,{signal:controller.signal});
  const rejected=assert.rejects(task,/collector stopped/);await allStarted;
  controller.abort(Error('collector stopped'));await rejected;
  paused=false;time+=1000;
  const retry=await service.snapshot(city);
  assert.equal(retry.articles.length,currentFeeds.length);
  assert.ok(retry.articles.every(article=>article.checkedAt===new Date(time).toISOString()));
  time+=1000;late.forEach(complete=>complete());await flush();
  assert.deepEqual(await service.snapshot(city),retry,'late work never overwrites newer evidence');
  assert.equal(calls.length,currentFeeds.length*3);
 }
});

test('all expired rights remain explicit without contacting publishers, and an aborted collector rejects before work',async()=>{
 const expired=Date.parse(CITY_NEWS_FEEDS.map(source=>source.rightsReviewBy).sort().at(-1)+'T00:00:00Z')+86400000;
 const service=new LocalNewsService(async()=>{assert.fail('expired source request');},()=>expired);
 const batch=await service.snapshotMany([city,uncovered]);
 assert.deepEqual(batch[0].snapshot.articles,[]);
 assert.equal(batch[0].snapshot.sources.length,currentFeeds.length);
 assert.ok(batch[0].snapshot.sources.every(source=>source.state==='unavailable'&&source.error==='NEWS_RIGHTS_EXPIRED'&&source.checkedAt===null&&source.count===0));
 assert.deepEqual(batch[1].snapshot,{articles:[],sources:[]});
 const controller=new AbortController();controller.abort();
 await assert.rejects(collectCorpusLocalNews(controller.signal),/NEWS_CORPUS_ABORTED/);
});
