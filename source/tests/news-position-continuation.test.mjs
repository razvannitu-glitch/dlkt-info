import test from 'node:test';
import assert from 'node:assert/strict';
import {NewsContinuation,NEWS_REFRESH_MAX_PAGES} from '../.build/src/iceo/news-continuation.js';
import {NewsContinuation as BrowserContinuation} from '../public/news-continuation.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {appendNewsReadingResolution,EMPTY_NEWS_RESOLUTION} from '../.build/src/iceo/news-reading-resolution.js';
import {article,epoch,CorpusMemoryStore,NOW,iso} from './fixtures/news-corpus.mjs';

const KEY='position-continuation-test-key-'.repeat(3);
const CONTEXT={language:'en',cityId:null,countryCode:'US',geographicHome:true,filter:'all',period:'recent',sourceScope:'all',selection:'browse',pageLease:true,positionLease:true};
const reply=(body,status=200,headers={'content-type':'application/json'})=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers});
const originalCards=(count,expiring=()=>false)=>Array.from({length:count},(_,index)=>article(index+1,{
 published:NOW-(index+1)*1000,observed:NOW-(expiring(index)?3_597_000:0),
}));

/** Real service, signed cursors and controller; only committed fixture data, time and transport faults are controlled. */
function reading(Controller,cards){
 let now=NOW,capability='ready',override=null,afterSerialization=null;
 const original=epoch(cards),originalBytes=JSON.stringify(original),store=new CorpusMemoryStore([original]);
 store.plans.capability=async()=>capability;
 const service=new NewsPageService(store,KEY,()=>now),requests=[];
 const model=new Controller(async(url,init)=>{
  const parsed=new URL(url,'https://www.dlkt.info'),record={url,init,lease:parsed.searchParams.get('lease'),cursor:parsed.searchParams.get('cursor'),renew:parsed.searchParams.get('renew'),readingFields:parsed.searchParams.get('readingFields'),page:null,status:null};
  requests.push(record);
  assert.equal(init.method,'GET');assert.equal(init.credentials,'omit');assert.equal(init.body,undefined);
  if(override){const response=await override(record,requests.length-1);if(response){record.status=response.status;return response;}}
  let page;
  try{page=await service.read(parseNewsPageRequest(url));}
  catch(error){
   const status=error.code==='NEWS_POSITION_LEASE_NOT_READY'?409:error.code==='NEWS_EDITION_EXPIRED'?410:error.code==='NEWS_CORPUS_UNAVAILABLE'?503:400;
   record.status=status;return reply({error:error.code??'NEWS_CORPUS_UNAVAILABLE'},status);
  }
  record.page=page;record.status=200;
  assert.equal(validNewsPage(page,now),true,'the real service body is valid before transmission');
  const response=reply(page);
  if(afterSerialization)await afterSerialization(record,requests.length-1);
  return response;
 },()=>now);
 return {model,service,store,requests,original,originalBytes,time(value){now=value;},clock:()=>now,
  capability(value){capability=value;},override(value){override=value;},afterSerialization(value){afterSerialization=value;}};
}
function unchangedPrefix(before,after){
 assert.ok(after.length>=before.length);for(const [index,item] of before.entries())assert.strictEqual(after[index],item);
}
function boundedAction(requests,before){
 const count=requests.length-before;assert.ok(count>=1&&count<=NEWS_REFRESH_MAX_PAGES,'one reader action keeps the existing one-to-three GET budget');return count;
}

for(const [label,Controller] of [['source',NewsContinuation],['browser',BrowserContinuation]]){
 test('P0 '+label+' page2 resolves 600 positions with 50 expired proofs and delivers 550 real fixture cards without a head replay',async()=>{
  const cards=originalCards(600,index=>index>=200&&index<250),reader=reading(Controller,cards);
  await reader.model.start(CONTEXT);
  assert.equal(reader.requests[0].lease,'page2');assert.equal(reader.requests.length,1);
  assert.equal(reader.model.view().error,null);assert.equal(reader.model.view().items.length,20);
  const initialPage=reader.model.view().page,firstItem=reader.model.view().items[0],receipt=reader.model.editionFor(firstItem.key);
  const actions=[];let actionCount=0;
  reader.time(NOW+4000);
  while(!reader.model.view().newsExhausted&&actionCount<40){
   const before=[...reader.model.view().items],start=reader.requests.length;
   await reader.model.next(true);actionCount++;
   actions.push(boundedAction(reader.requests,start));
   const view=reader.model.view();assert.equal(view.error,null);unchangedPrefix(before,view.items);
   assert.strictEqual(reader.model.editionFor(firstItem.key),receipt);
   reader.time(reader.clock()+1000);
  }
  const view=reader.model.view();assert.equal(view.newsExhausted,true);assert.ok(actionCount<=40);
  assert.equal(view.items.length,550);assert.ok(view.items.length>500);
  assert.equal(view.activeReceivedCount,550);assert.equal(view.activeResolvedCount,600);
  assert.equal(view.unavailableCount,50);assert.equal(view.unavailableSourceCount,50);assert.equal(view.queuedCount,0);
  assert.equal(reader.requests.length,30);assert.equal(reader.requests.filter(request=>request.cursor===null).length,1);
  assert.equal(reader.requests.every(request=>request.lease==='page2'&&request.status===200),true);
  assert.equal(reader.requests.every(request=>request.readingFields==='4'),true,'the real browser transport negotiates page2 and readingFields=4 together');
  assert.equal(reader.requests.slice(1).every(request=>request.renew===null),true);
  assert.equal(new Set(view.items.map(item=>item.key)).size,550);
  const expectedDelivered=cards.filter((_,index)=>index<200||index>=250);
  assert.deepEqual(new Set(view.items.map(item=>item.card.sourceUrl)),new Set(expectedDelivered.map(card=>card.sourceUrl)));
  assert.deepEqual(new Set(view.unavailableEntries.flatMap(entry=>entry.sources.map(source=>source.id))),new Set(cards.slice(200,250).map(card=>card.id)));
  let ledger=EMPTY_NEWS_RESOLUTION;
  for(const request of reader.requests){
   const page=request.page;assert.equal(page.epoch,initialPage.epoch);assert.equal(page.startedAt,initialPage.startedAt);
   assert.equal(page.editionExpiresAt,initialPage.editionExpiresAt);assert.deepEqual(page.counts,initialPage.counts);
   assert.deepEqual(page.geographicPackages,initialPage.geographicPackages);
   ledger=appendNewsReadingResolution(ledger,page);
  }
  assert.equal(ledger.entries.length,600);assert.equal(ledger.sourceCount,600);assert.equal(ledger.unavailable.length,50);
  assert.deepEqual(ledger.entries.map(entry=>entry.position),Array.from({length:600},(_,index)=>index));
  for(const [category,count] of Object.entries(initialPage.counts))assert.equal(ledger.counts[category]??0,count);
  for(const [category,count] of Object.entries(initialPage.primaryCounts??initialPage.counts))assert.equal(ledger.primaryCounts[category]??0,count);
  for(const [scope,count] of Object.entries(initialPage.coverage))assert.equal(ledger.coverage[scope]??0,count);
  assert.equal(JSON.stringify(reader.original),reader.originalBytes,'accepted and unavailable source timestamps are never restamped');
 });

 test('P0 '+label+' page2 rejects a body expiring in transit and retries the exact uncommitted interval within three GETs',async()=>{
  const cards=originalCards(60,()=>true),reader=reading(Controller,cards);
  await reader.model.start(CONTEXT);assert.equal(reader.model.view().error,null);assert.equal(reader.requests.length,1);
  const prefix=[...reader.model.view().items],prefixBytes=JSON.stringify(prefix),head=reader.model.view().page,cursor=head.nextCursor;
  assert.equal(prefix.length,20);assert.ok(cursor);assert.equal(head.expiresAt,iso(NOW+3000));
  reader.afterSerialization((_request,index)=>{if(index===1)reader.time(NOW+4000);});
  await reader.model.next(true);
  assert.equal(reader.requests.length,4,'one head plus exactly three requests in the continuation action');
  assert.equal(reader.requests[1].cursor,cursor);assert.equal(reader.requests[2].cursor,cursor);
  assert.equal(reader.requests[1].url,reader.requests[2].url,'the expired body cannot commit or replace its signed interval');
  assert.equal(reader.requests[1].page.items.length,20);assert.equal(reader.requests[1].page.resolution.from,20);
  assert.equal(reader.requests[2].page.items.length,0);assert.equal(reader.requests[2].page.resolution.from,20);assert.equal(reader.requests[2].page.resolution.to,40);
  assert.equal(reader.requests[3].cursor,reader.requests[2].page.nextCursor);assert.equal(reader.requests[3].page.resolution.from,40);
  const view=reader.model.view();assert.equal(view.error,null);assert.equal(view.newsExhausted,true);
  assert.equal(view.items.length,20);unchangedPrefix(prefix,view.items);assert.equal(JSON.stringify(prefix),prefixBytes);
  assert.equal(view.activeReceivedCount,20);assert.equal(view.activeResolvedCount,60);assert.equal(view.unavailableCount,40);assert.equal(view.unavailableSourceCount,40);
  assert.equal(view.page.nextCursor,null);assert.equal(reader.requests.filter(request=>request.cursor===null).length,1);
  assert.equal(reader.requests.every(request=>request.lease==='page2'&&request.status===200),true);
  assert.deepEqual(view.unavailableEntries.map(entry=>entry.position),Array.from({length:40},(_,index)=>index+20));
  assert.equal(reader.requests[1].page.items.some(item=>view.items.some(visible=>visible.key===item.key)),false,'no original from the expired response entered the visible prefix');
  assert.equal(JSON.stringify(reader.original),reader.originalBytes);
 });

 test('P0 '+label+' previous-schema negotiation occurs only once initially and explicit refresh renegotiates page2',async()=>{
  const reader=reading(Controller,originalCards(80));reader.capability('previous-schema');
  await reader.model.start(CONTEXT);assert.equal(reader.model.view().error,null);
  assert.deepEqual(reader.requests.map(request=>[request.lease,request.status,request.cursor===null]),[['page2',409,true],['page',200,true]]);
  assert.equal(reader.requests[1].renew,'1');assert.equal(reader.requests[1].init.cache,'no-store');
  assert.equal(reader.model.view().page.positionLease,undefined);assert.equal(reader.model.view().items.length,20);
  reader.capability('ready');const committedLegacyCursor=reader.model.view().page.nextCursor;
  await reader.model.next(true);assert.equal(reader.model.view().error,null);assert.equal(reader.model.view().items.length,40);
  assert.equal(reader.requests[2].lease,'page');assert.equal(reader.requests[2].cursor,committedLegacyCursor);
  const prefix=[...reader.model.view().items],receipt=reader.model.editionFor(prefix[0].key),before=reader.requests.length;
  await reader.model.start(CONTEXT,true);boundedAction(reader.requests,before);
  assert.equal(reader.requests[before].lease,'page2');assert.equal(reader.requests[before].cursor,null);assert.equal(reader.requests[before].renew,'1');
  assert.equal(reader.requests.slice(before).every(request=>request.lease==='page2'&&request.status===200),true);
  assert.equal(reader.model.view().error,null);assert.equal(reader.model.view().page.positionLease,true);
  unchangedPrefix(prefix,reader.model.view().items);assert.strictEqual(reader.model.editionFor(prefix[0].key),receipt);
  assert.equal(reader.requests.filter(request=>request.status===409).length,1);
 });

 test('P0 '+label+' malformed initial 409 and 503 responses cannot trigger a lease downgrade',async()=>{
  const cases=[
   {status:409,body:{error:'NEWS_POSITION_LEASE_NOT_READY',extra:true},error:'invalid'},
   {status:409,body:{error:'OTHER_CONFLICT'},error:'invalid'},
   // The existing JSON transport maps a parse failure to unavailable; it must
   // still stop after this request, without accepting or downgrading the page.
   {status:409,body:'{',error:'unavailable'},
   {status:503,body:{error:'NEWS_POSITION_LEASE_NOT_READY'},error:'unavailable'},
  ];
  for(const scenario of cases){
   const reader=reading(Controller,originalCards(60));reader.override(()=>reply(scenario.body,scenario.status));
   await reader.model.start(CONTEXT);
   assert.equal(reader.requests.length,1);assert.equal(reader.requests[0].lease,'page2');assert.equal(reader.requests[0].cursor,null);
   assert.equal(reader.model.view().error,scenario.error,JSON.stringify(scenario));assert.equal(reader.model.view().items.length,0);assert.equal(reader.model.view().activeResolvedCount,0);
  }
 });

 test('P0 '+label+' a committed page2 cursor receiving 409 retains its prefix and cannot downgrade or replay a head',async()=>{
  const reader=reading(Controller,originalCards(60));await reader.model.start(CONTEXT);
  const prefix=[...reader.model.view().items],cursor=reader.model.view().page.nextCursor;
  reader.override(record=>record.cursor!==null?reply({error:'NEWS_POSITION_LEASE_NOT_READY'},409):null);
  await reader.model.next(true);
  assert.equal(reader.requests.length,2);assert.equal(reader.requests[1].lease,'page2');assert.equal(reader.requests[1].cursor,cursor);
  assert.equal(reader.model.view().error,'unavailable');assert.equal(reader.model.view().activeResolvedCount,20);assert.equal(reader.model.view().page.nextCursor,cursor);
  unchangedPrefix(prefix,reader.model.view().items);
  reader.override(null);await reader.model.next(true);
  assert.equal(reader.requests.length,3);assert.equal(reader.requests[2].lease,'page2');assert.equal(reader.requests[2].cursor,cursor);
  assert.equal(reader.model.view().error,null);assert.equal(reader.model.view().activeResolvedCount,40);assert.equal(reader.model.view().items.length,40);
  unchangedPrefix(prefix,reader.model.view().items);assert.equal(reader.requests.filter(request=>request.cursor===null).length,1);
 });
}
