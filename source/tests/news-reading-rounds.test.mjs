import test from 'node:test';
import assert from 'node:assert/strict';
import {NewsContinuation,NEWS_READING_MAX_ITEMS,NEWS_REFRESH_MAX_PAGES} from '../.build/src/iceo/news-continuation.js';
import {NewsContinuation as PublicContinuation} from '../public/news-continuation.js';
import {NEWS_CATEGORIES} from '../.build/src/iceo/news-taxonomy.js';
import {article,syntheticNF} from './fixtures/news-corpus.mjs';

const NOW=Date.parse('2026-11-23T22:00:00.000Z'),iso=value=>new Date(value).toISOString();
const A='04000000',B='13000000',C='05000000';
const context={language:'en',sourceScope:'all',cityId:null,filter:'all',period:'recent'};
const token=offset=>'nf'+offset+'.'+'a'.repeat(43);
const offsetOf=url=>Number(new URL(url,'https://www.dlkt.info').searchParams.get('cursor')?.match(/^nf(\d+)\./u)?.[1]??0);
const reply=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
function item(id,category,development=1,now=NOW){
 const card=article(id,{now,category,published:now-60000});
 const base=syntheticNF({kind:'global',key:'article:'+card.id,category,card});
 return {...base,nf:{...base.nf,development,essential:development===3}};
}
function page(items,offset=0,{revision=1,now=NOW,expires=now+900000,filter='all',allItems=items}={}){
 const counts=Object.fromEntries(['other',...NEWS_CATEGORIES.map(value=>value.id)].map(id=>[id,0]));
 for(const entry of allItems)counts[entry.category??'other']++;
 return {version:'dlkt-news-page-5',epoch:String(revision),revision,generatedAt:iso(now),startedAt:iso(now),expiresAt:iso(expires),
  ...context,filter,countryCode:null,day:null,coverage:{national:0,local:0,international:allItems.length},
  items:items.slice(offset,offset+20),total:allItems.length,articleTotal:allItems.length,filteredTotal:items.length,counts,
  nextCursor:offset+20<items.length?token(offset+20):null};
}
function reader(Controller,first){
 let edition=1,at=NOW,items=first,expires=NOW+900000,fail=false;const requests=[];
 const model=new Controller(async(url,init)=>{
  requests.push({url,init,edition});const offset=offsetOf(url);
  if(fail){fail=false;const bad=structuredClone(page(items,offset,{revision:edition,now:at,expires}));delete bad.items[0].nf;return reply(bad);}
  return reply(page(items,offset,{revision:edition,now:at,expires}));
 },()=>at);
 return {model,requests,publish(next,{now=at,validUntil=now+900000}={}){edition++;at=now;items=next;expires=validUntil;},
  time(value){at=value;},expireAt(value){expires=value;},failNext(){fail=true;}};
}
function assertRounds(state){
 let end=0;
 for(const round of state.rounds){
  assert.equal(round.start,end);assert.equal(new Set(round.categories).size,round.categories.length);
  assert.deepEqual(round.categories,state.items.slice(round.start,round.end).map(entry=>entry.category??'other'));
  end=round.end;
 }
 assert.equal(end,state.items.length);
}

test('Page 20 and Page 40 continue the same incomplete category round without moving originals',async()=>{
 for(const Controller of [NewsContinuation,PublicContinuation]){
  const source=Array.from({length:15},(_,index)=>[item(index,A),item(index+100,B),item(index+200,C)]).flat();
  const reading=reader(Controller,source);await reading.model.start(context);
  const first=reading.model.view();assert.equal(first.error,null);assert.equal(first.items.length,20);
  assert.equal(first.rounds.at(-1).complete,false);assert.deepEqual(first.rounds.at(-1).categories,[A,B]);assertRounds(first);
  await reading.model.next();const second=reading.model.view();assert.equal(second.items.length,40);
  assert.deepEqual(second.items.slice(0,20),first.items);assert.deepEqual(second.rounds.at(-1).categories,[A]);assertRounds(second);
  await reading.model.next();const last=reading.model.view();assert.deepEqual(last.items,source);
  assert.equal(last.newsExhausted,true);assert.equal(last.queuedCount,0);assertRounds(last);assert.equal(reading.requests.length,3);
 }
});

test('a category-filtered page does not wait for the other categories counted in the full corpus',async()=>{
 const selected=Array.from({length:20},(_,index)=>item(index,A)),other=Array.from({length:20},(_,index)=>item(index+100,B));
 const model=new NewsContinuation(async()=>reply(page(selected,0,{filter:A,allItems:[...selected,...other]})),()=>NOW);
 await model.start({...context,filter:A});const state=model.view();
 assert.equal(state.error,null);assert.deepEqual(state.items,selected);assert.equal(state.newsExhausted,true);
 assert.equal(state.queuedCount,0);assert.ok(state.rounds.every(round=>round.complete&&round.categories.length===1));assertRounds(state);
});

test('rollover waits for a new category head beyond three pages without repeating buffered categories',async()=>{
 for(const Controller of [NewsContinuation,PublicContinuation]){
  const known=Array.from({length:40},(_,index)=>item(index+1000,B)),fresh=Array.from({length:41},(_,index)=>item(index+2000,A));
  const laterB=item(3000,B),next=fresh.flatMap((entry,index)=>[entry,known[index]??laterB]);
  const reading=reader(Controller,known);await reading.model.start(context);await reading.model.next();
  const prefix=reading.model.view().items,receipt=reading.model.editionFor(prefix[0].key),before=reading.requests.length;
  reading.publish(next);await reading.model.start(context,true);
  let state=reading.model.view();assert.equal(state.error,null);assert.deepEqual(state.items,prefix);
  assert.equal(reading.requests.length-before,NEWS_REFRESH_MAX_PAGES);assert.equal(state.activeReceivedCount,60);
  assert.equal(state.queuedCount,30);assert.equal(state.manualContinuation,true);assert.equal(state.canContinue,true);assert.equal(state.newsExhausted,false);
  const paused=reading.requests.length;await reading.model.start(context);assert.equal(reading.requests.length,paused);
  reading.failNext();await reading.model.next();assert.equal(reading.model.view().error,'invalid');
  assert.deepEqual(reading.model.view().items,prefix);assert.equal(reading.model.view().queuedCount,30);assert.equal(reading.model.view().activeReceivedCount,60);
  const retry=reading.requests.length;await reading.model.next();state=reading.model.view();assert.equal(state.error,null);assert.equal(reading.requests.length-retry,2);
  assert.equal(reading.requests[retry].url,reading.requests[retry-1].url,'invalid recovery retries the same cursor without partial queue changes');
  assert.deepEqual(state.items.slice(0,prefix.length),prefix);assert.strictEqual(reading.model.editionFor(prefix[0].key),receipt);
  assert.deepEqual(state.items.slice(prefix.length,prefix.length+2).map(entry=>entry.category),[A,B]);
  assert.equal(state.items.length,82);assert.equal(new Set(state.items.map(entry=>entry.key)).size,82);
  assert.equal(state.queuedCount,0);assert.equal(state.activeReceivedCount,82);assert.equal(state.newsExhausted,true);assertRounds(state);
 }
});

test('rollover uses shared priority after deduplication and avoids the preceding mixed-feed category',async()=>{
 for(const Controller of [NewsContinuation,PublicContinuation]){
  const oldA=item(4000,A,3),oldC=item(4001,C),strongA=item(4002,A,2),weakB=item(4003,B);
  const reading=reader(Controller,[oldA,oldC]);await reading.model.start(context);const prefix=reading.model.view().items;
  reading.publish([oldA,weakB,strongA]);await reading.model.start(context,true);
  assert.deepEqual(reading.model.view().items.slice(prefix.length).map(entry=>entry.key),[strongA.key,weakB.key],
   'the higher ranked unseen A follows its retained representative even though B arrived earlier on the wire');
  const boundary=reader(Controller,[item(4100,A)]);await boundary.model.start(context);boundary.model.setVisibleTailCategory(B);
  const strongB=item(4101,B,3),weakC=item(4102,C);
  boundary.publish([strongB,weakC]);await boundary.model.start(context,true);
  assert.deepEqual(boundary.model.view().items.slice(1).map(entry=>entry.category),[C,B],
   'knowledge B was the actual previous visible card; an eligible C prevents an immediate repeat');
  boundary.model.setVisibleTailCategory(B);const onlyB=item(4103,B,3);
  boundary.publish([onlyB]);await boundary.model.start(context,true);
  assert.equal(boundary.model.view().items.at(-1).key,onlyB.key,'one remaining category is never falsely exhausted or withheld');
 }
});

test('an expired edition completes its partial round before a stronger repeated category',async()=>{
 const initial=Array.from({length:7},(_,index)=>[item(5000+index,A),item(5100+index,B),item(5200+index,C)]).flat();
 const reading=reader(NewsContinuation,initial);reading.expireAt(NOW+1000);await reading.model.start(context);
 const prefix=reading.model.view().items;assert.deepEqual(reading.model.view().rounds.at(-1).categories,[A,B]);
 const at=NOW+2000,next=[item(5300,B,3,at),item(5301,A,2,at),item(5302,C,1,at)];
 reading.publish(next,{now:at});assert.equal(reading.model.view().error,'expired');await reading.model.next(true);
 const state=reading.model.view();assert.equal(state.error,null);assert.deepEqual(state.items.slice(0,20),prefix);
 assert.deepEqual(state.items.slice(20).map(entry=>entry.category),[C,B,A]);assert.equal(state.retainedCount,20);assertRounds(state);
});

test('a buffered unseen original can reappear in a fresh checked edition after its old buffer is discarded',async()=>{
 const known=Array.from({length:40},(_,index)=>item(6000+index,B)),fresh=Array.from({length:41},(_,index)=>item(7000+index,A));
 const reading=reader(NewsContinuation,known);await reading.model.start(context);await reading.model.next();
 reading.publish(fresh.flatMap((entry,index)=>[entry,known[index]??item(8000,B)]));await reading.model.start(context,true);
 assert.equal(reading.model.view().queuedCount,30);const prefix=reading.model.view().items;
 reading.publish([fresh[0]]);await reading.model.start(context,true);
 const state=reading.model.view();assert.equal(state.error,null);assert.equal(state.queuedCount,0);
 assert.deepEqual(state.items.slice(0,40),prefix);assert.equal(state.items.length,41);assert.equal(state.items[40].key,fresh[0].key);
 assert.equal(reading.model.editionFor(fresh[0].key).epoch,'3','buffering never teaches persistent reading aliases before display');
});

test('the real 5000-record reading bound also bounds a long duplicate-blocked tail',async()=>{
 const half=NEWS_READING_MAX_ITEMS/2;
 const known=Array.from({length:half},(_,index)=>item(10000+index,B)),fresh=Array.from({length:half},(_,index)=>item(20000+index,A));
 const reading=reader(NewsContinuation,known);await reading.model.start(context);
 while(reading.model.view().canContinue)await reading.model.next();
 const prefix=reading.model.view().items;assert.equal(prefix.length,half);
 reading.publish(fresh.flatMap((entry,index)=>[entry,known[index]]));
 let before=reading.requests.length;await reading.model.start(context,true);
 let maximumQueue=reading.model.view().queuedCount;assert.ok(reading.requests.length-before<=NEWS_REFRESH_MAX_PAGES);
 for(let action=0;reading.model.view().canContinue&&action<100;action++){
  before=reading.requests.length;await reading.model.next();const state=reading.model.view();
  assert.equal(state.error,null);assert.ok(reading.requests.length-before<=NEWS_REFRESH_MAX_PAGES);
  assert.ok(state.items.length+state.queuedCount<=NEWS_READING_MAX_ITEMS);maximumQueue=Math.max(maximumQueue,state.queuedCount);
 }
 const state=reading.model.view();assert.equal(state.items.length,NEWS_READING_MAX_ITEMS);assert.equal(state.queuedCount,0);
 assert.ok(maximumQueue>=2400,'exercise a genuinely large held tail, not only a small happy path');
 assert.deepEqual(state.items.slice(0,half),prefix);assert.equal(new Set(state.items.map(entry=>entry.key)).size,NEWS_READING_MAX_ITEMS);
 assert.equal(state.limitReached,true);assert.equal(state.canContinue,false);assert.equal(state.newsExhausted,true);assertRounds(state);
});
