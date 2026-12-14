import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {t} from '../.build/src/i18n/locale.js';
import {runInNewContext} from 'node:vm';
import {NewsContinuation,NEWS_READING_MAX_ITEMS,NEWS_REFRESH_MAX_PAGES} from '../.build/src/iceo/news-continuation.js';
import {NewsContinuation as BrowserContinuation} from '../public/news-continuation.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {validNewsPage,newsOriginalLanguage} from '../.build/src/iceo/news-page-contracts.js';
import {createNewsStorySourcesState} from '../.build/src/iceo/news-story-browser.js';
import {cardContent,safeLink} from '../.build/src/iceo/card-validation.js';
import {pressReviewCitation} from '../.build/src/iceo/source-links.js';
import {storyThreadKey} from '../.build/src/iceo/story-grouping.js';
import {NEWS_CATEGORIES} from '../.build/src/iceo/news-taxonomy.js';
import {findCity} from '../.build/src/local/cities.js';
import {KNOWLEDGE_CARDS} from '../.build/src/iceo/knowledge-catalog.js';
import {GeneralKnowledgeReadingOrder,selectInlineKnowledge,isInlineKnowledgeCurrent} from '../.build/src/iceo/knowledge-stream.js';
import {KNOWLEDGE_EXPOSURE_LIMIT} from '../.build/src/iceo/knowledge-exposure.js';
import {article,epoch,CorpusMemoryStore,hash,syntheticNF} from './fixtures/news-corpus.mjs';

const NOW=Date.parse('2026-11-23T22:00:00.000Z'),iso=value=>new Date(value).toISOString();
const context={language:'en',sourceScope:'all',cityId:null,filter:'all',period:'recent'};
const KEY='reading-continuity-test-writer-key-'.repeat(3);
const token=offset=>'controlled'+offset+'.'+'a'.repeat(43);
const reply=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
function entry(id,now=NOW,extra={}){
 const card={...article(id,{now,category:'04000000',published:now-60_000}),...extra};
 card.contentHash=hash(cardContent(card));
 return syntheticNF({kind:'global',key:'article:'+card.id,category:'04000000',card});
}
function page(offset=0,total=60,extra={}){
 const counts=Object.fromEntries(['other',...NEWS_CATEGORIES.map(category=>category.id)].map(id=>[id,id==='04000000'?total:0]));
 return {version:'dlkt-news-page-5',epoch:'1',revision:1,generatedAt:iso(NOW),startedAt:iso(NOW),expiresAt:iso(NOW+900_000),
  ...context,countryCode:null,day:null,coverage:{national:0,local:0,international:total},items:Array.from({length:Math.min(20,total-offset)},(_,index)=>entry(index+offset)),
  total,articleTotal:total,filteredTotal:total,counts,nextCursor:offset+20<total?token(offset+20):null,...extra};
}
const offsetOf=url=>Number(new URL(url,'https://www.dlkt.info').searchParams.get('cursor')?.match(/^controlled(\d+)\./u)?.[1]??0);
const browserSource=()=>readFileSync('.build/src/iceo/browser.js','utf8');

// Only observed headline/canonical metadata is reused; source checks and fixture clocks are controlled.
const observed=[
 {publisher:'Digi24',sourceUrl:'https://www.digi24.ro/stiri/externe/mapamond/o-cantareata-iraniana-si-membrii-trupei-sale-au-primit-74-de-lovituri-de-bici-din-cauza-unui-concert-pe-youtube-4049697',
  title:'O cântăreaţă iraniană şi membrii trupei sale au primit 74 de lovituri de bici din cauza unui concert pe YouTube',date:'2026-11-23T17:01:19.000Z'},
 {publisher:'HotNews.ro',sourceUrl:'https://hotnews.ro/o-cantareata-iraniana-si-membrii-trupei-sale-pedepsiti-cu-74-de-lovituri-de-bici-pentru-un-concert-2412112',
  title:'O cântăreață iraniană și membrii trupei sale, pedepsiți cu 74 de lovituri de bici pentru un concert - HotNews.ro',date:'2026-11-23T20:25:10.000Z'},
 {publisher:'Știrile ProTV',sourceUrl:'https://stirileprotv.ro/stiri/international/o-cantareata-iraniana-a-fost-pedepsita-cu-74-de-lovituri-de-bici-pentru-un-concert-fara-valul-islamic-video.html',
  title:'O cântăreață iraniană a fost pedepsită cu 74 de lovituri de bici pentru un concert fără vălul islamic. VIDEO',date:'2026-11-23T20:17:36.000Z'},
];
function report(index,observedAt=NOW,extra={}){
 const item=observed[index],card={...article(index+500,{now:NOW}),...item,topic:'culture',sourceIds:['news-culture'],observedAt:iso(observedAt),...extra};
 card.id=hash(card.sourceUrl).slice(0,24);card.identity=card.sourceUrl;card.attribution='Source: '+card.publisher+'. Open the original publication.';
 card.contentHash=hash(cardContent(card));return card;
}
function actualReader(cards,{now=NOW,Controller=NewsContinuation}={}){
 let clock=now,revision=1;
 const store=new CorpusMemoryStore([epoch(cards,[],{now,id:'1',revision})]),service=new NewsPageService(store,KEY,()=>clock),requests=[];
 const model=new Controller(async(url,init)=>{
  requests.push({url,init});
  try{return reply(await service.read(parseNewsPageRequest(new URL(url,'https://www.dlkt.info'))));}
  catch(error){return new Response('',{status:/NEWS_EDITION_EXPIRED/u.test(error.message)?410:503});}
 },()=>clock);
 return {model,requests,store,setTime:value=>{clock=value;},publish(next,at=clock){
  clock=at;revision++;const id=String(revision);store.epochs.set(id,epoch(next,[],{now:clock,id,revision}));store.latest=id;
 }};
}

test('refresh retains the exact prefix, uses no-store and validates changed totals against only the new edition',async()=>{
 for(const Controller of [NewsContinuation,BrowserContinuation]){
  let edition=1;const requests=[];
  const model=new Controller(async(url,init)=>{
   requests.push({url,init});
   if(edition===1)return reply(page(0,20));
   const changed=entry(0,NOW+2000,{title:'Inflation report corrects the earlier price changes'});
   return reply(page(0,2,{epoch:'2',revision:2,generatedAt:iso(NOW+2000),startedAt:iso(NOW+2000),expiresAt:iso(NOW+902000),items:[changed,entry(999,NOW+2000)]}));
  },()=>NOW+2000);
  await model.start(context);const prefix=[...model.view().items],original=JSON.stringify(prefix),receipt=model.editionFor(prefix[0].key);
  edition=2;await model.start(context,true);
  assert.equal(model.view().error,null);assert.equal(model.view().items.length,21);
  assert.deepEqual(model.view().items.slice(0,20),prefix);assert.equal(JSON.stringify(prefix),original);
  assert.equal(model.view().activeReceivedCount,2);assert.equal(model.view().page.filteredTotal,2);assert.equal(model.view().retainedCount,20);
  assert.strictEqual(model.editionFor(prefix[0].key),receipt);assert.equal(receipt.epoch,'1');assert.deepEqual(receipt.items,[]);
  assert.equal(model.editionFor(model.view().items[20].key).epoch,'2');
  assert.equal(model.view().items[0].card.observedAt,iso(NOW),'old source checks are never restamped by a changed report');
  assert.equal(model.view().items[0].card.title,prefix[0].card.title,'material wording is retained as the earlier reading, not silently rewritten');
  assert.equal(requests[1].init.cache,'no-store');assert.equal(new URL(requests[1].url,'https://www.dlkt.info').searchParams.has('cursor'),false);
 }
});

test('one original from the same reported event cannot reappear after a different singleton publisher',async()=>{
 for(const Controller of [NewsContinuation,BrowserContinuation]){
  const first=report(0),second=report(2,NOW+2000);assert.equal(storyThreadKey(first),storyThreadKey(second));
  const reading=actualReader([first],{Controller}),selected={...context,language:'ro'};
  await reading.model.start(selected);const prefix=[...reading.model.view().items];assert.equal(prefix.length,1);assert.equal(prefix[0].story,undefined);
  reading.publish([second],NOW+2000);await reading.model.start(selected,true);
  assert.equal(reading.model.view().error,null);assert.deepEqual(reading.model.view().items,prefix);assert.equal(reading.model.view().activeReceivedCount,1);
  const separate=report(2,NOW+4000,{sourceUrl:'https://stirileprotv.ro/stiri/international/controlled-different-penalty.html',title:observed[2].title.replace('74','75')});
  reading.publish([second,separate],NOW+4000);await reading.model.start(selected,true);
  assert.equal(reading.model.view().items.length,2);assert.equal(reading.model.view().items[1].card.title,separate.title,'different explicit penalty stays a distinct event');
 }
});

test('three originals becoming one keep the original expired source context and all previously shown links',async()=>{
 const originals=observed.map((_,index)=>report(index,NOW-3_599_000)),reading=actualReader(originals),selected={...context,language:'ro'};
 await reading.model.start(selected);const first=reading.model.view().items[0],receipt=reading.model.editionFor(first.key);
 assert.equal(reading.model.view().error,null);assert.equal(reading.model.view().items.length,1);assert.equal(first.story.sourceTotal,3);
 assert.equal(receipt.expiresAt,iso(NOW+1000));
 const replacement=originals.find(card=>card.id!==first.card.id);assert.ok(replacement);
 reading.publish([{...replacement,observedAt:iso(NOW+2000)}].map(card=>({...card,contentHash:hash(cardContent(card))})),NOW+2000);
 await reading.model.start(selected,true);assert.equal(reading.model.view().error,null);
 assert.strictEqual(reading.model.view().items[0],first);assert.equal(reading.model.view().items.length,1);
 assert.strictEqual(reading.model.editionFor(first.key),receipt);assert.equal(receipt.epoch,'1');assert.equal(reading.model.view().page.epoch,'2');
 assert.equal(createNewsStorySourcesState(first,receipt,NOW+2000),null,'an old source cursor does not inherit the new expiry');
 const source=browserSource(),start=source.indexOf('function retainedNewsSourcesNode('),end=source.indexOf('function renderDiscovery()',start);assert.ok(start>=0&&end>start);
 class Element{
  constructor(tag){this.tag=tag;this.dataset={};this.children=[];this.attributes={};this.textContent='';}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(name,value){this.attributes[name]=value;}
 }
 const environment={item:first,page:receipt,language:'ro',Intl,Date:class extends Date{static now(){return NOW+2000;}},safeLink,pressReviewCitation,newsOriginalLanguage,presentEditorialSource(){},
  tr:(key,params)=>t('ro',key,params),document:{createElement:tag=>new Element(tag),createTextNode:text=>({tag:'#text',textContent:text})},
  make:(tag,className,text)=>Object.assign(new Element(tag),{className,textContent:text})};
 runInNewContext(source.slice(start,end)+'\nthis.result=retainedNewsSourcesNode(item,page,language);',environment);
 const flatten=node=>[node,...(node.children??[]).flatMap(flatten)],nodes=flatten(environment.result),links=nodes.filter(node=>node.tag==='a'),dates=nodes.filter(node=>node.tag==='time');
 assert.equal(links.length,3);assert.deepEqual(new Set(links.map(link=>link.href)),new Set(originals.map(card=>card.sourceUrl)));
 assert.deepEqual(new Set(links.map(link=>link.textContent)),new Set(originals.map(card=>card.title)));
 assert.deepEqual(new Set(dates.map(date=>date.dateTime)),new Set(originals.map(card=>card.date)));
 assert.equal(nodes.some(node=>node.tag==='button'),false,'reconstructed historical links never fetch an expired cursor');
 assert.ok(nodes.some(node=>node.textContent===t('ro','homeRetainedLinksExpired')));
});

test('refresh scans at most three duplicate pages and continues only from the new edition cursor',async()=>{
 let edition=1;const requests=[];
 const model=new NewsContinuation(async(url,init)=>{requests.push({url,init});return reply(page(offsetOf(url),edition===1?80:100,{epoch:String(edition),revision:edition}));},()=>NOW);
 await model.start(context);for(let index=0;index<3;index++)await model.next();
 const prefix=[...model.view().items];assert.equal(prefix.length,80);const before=requests.length;
 edition=2;await model.start(context,true);
 assert.equal(requests.length-before,NEWS_REFRESH_MAX_PAGES);assert.equal(model.view().activeReceivedCount,60);
 assert.equal(model.view().manualContinuation,true);assert.deepEqual(model.view().items,prefix);assert.equal(model.view().canContinue,true);
 assert.deepEqual(requests.slice(before).map(request=>offsetOf(request.url)),[0,20,40]);
 const paused=requests.length;await model.start(context);assert.equal(requests.length,paused,'rendering does not restart an already initialized context');
 await model.next();assert.equal(requests.length-paused,2);assert.equal(model.view().items.length,100);
 assert.deepEqual(model.view().items.slice(0,80),prefix);assert.equal(model.view().activeReceivedCount,100);assert.equal(model.view().manualContinuation,false);
});

test('natural expiry after a duplicate-only scan remains scrollable, unlike a failed renewal',async()=>{
 let time=NOW,edition=1;const requests=[];
 const model=new NewsContinuation(async(url,init)=>{requests.push({url,init});return reply(page(offsetOf(url),edition===1?80:100,{epoch:String(edition),revision:edition}));},()=>time);
 await model.start(context);for(let i=0;i<3;i++)await model.next();
 const prefix=[...model.view().items];assert.equal(prefix.length,80);
 edition=2;await model.start(context,true);
 assert.equal(model.view().error,null);assert.equal(model.view().manualContinuation,true);assert.equal(model.view().activeReceivedCount,60);
 time=NOW+900001;
 assert.equal(model.view().error,'expired');assert.equal(model.view().manualContinuation,false);
 assert.deepEqual(model.view().items,prefix);
 const source=browserSource(),start=source.indexOf('if (sentinel &&'),end=source.indexOf('const detailParts = [];',start);assert.ok(start>=0&&end>start);
 let observed=0;const before=requests.length;
 runInNewContext(source.slice(start,end),{sentinel:{},server:model.view(),observeNewsStream(){observed++;return()=>{};},showNewsPage(){throw Error('No gesture yet');}});
 assert.equal(observed,1);assert.equal(requests.length,before,'rearming is not a request');
});

test('a failed page after a duplicate-only first page retries its new cursor and preserves old cards',async()=>{
 let edition=1,fail=true;const requests=[];
 const model=new NewsContinuation(async(url,init)=>{
  requests.push({url,init});const offset=offsetOf(url);
  if(edition===2&&offset===20&&fail){fail=false;return new Response('',{status:503});}
  return reply(page(offset,40,{epoch:String(edition),revision:edition}));
 },()=>NOW);
 await model.start(context);const prefix=[...model.view().items];edition=2;await model.start(context,true);
 assert.equal(model.view().error,'unavailable');assert.equal(model.view().activeReceivedCount,20);assert.deepEqual(model.view().items,prefix);
 const failed=requests.at(-1).url;await model.next();
 assert.equal(requests.at(-1).url,failed);assert.equal(model.view().error,null);assert.equal(model.view().items.length,40);assert.deepEqual(model.view().items.slice(0,20),prefix);
});

test('a refresh failure after an exhausted edition remains retryable through the actual browser action',async()=>{
 let fail=false,edition=1;const requests=[];
 const model=new NewsContinuation(async(url,init)=>{
  requests.push({url,init});if(fail){fail=false;return new Response('',{status:503});}
  return reply(page(0,1,{epoch:String(edition),revision:edition,items:[entry(edition)]}));
 },()=>NOW);
 await model.start(context);const prefix=[...model.view().items];edition=2;fail=true;await model.start(context,true);
 assert.equal(model.view().error,'unavailable');assert.equal(model.view().page.nextCursor,null);assert.equal(model.view().activeReceivedCount,0);assert.equal(model.view().canContinue,true);
 const source=browserSource(),start=source.indexOf('async function showNewsPage('),end=source.indexOf("required('#discovery').addEventListener('click'",start);assert.ok(start>=0&&end>start);
 const environment={document:{visibilityState:'visible',body:{dataset:{entryView:'start'}}},newsContinuation:model,newsSourceScope:'all',newsFilter:'all',newsPeriod:'recent',
  getLocale:()=> 'en',tr:(key,params)=>t('en',key,params),contextualCity:null,contextualCountry:null,newsInteractionRevision:0,announcement:{textContent:''},required:()=>({querySelectorAll:()=>[]}),renderDiscovery(){}};
 runInNewContext(source.slice(start,end)+'\nthis.work=showNewsPage(true);',environment);await environment.work;
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,2);assert.deepEqual(model.view().items.slice(0,1),prefix);
 assert.equal(environment.announcement.textContent,t('en','homeMoreReportsAvailable'),'the real focused continuation announces its completed reading in the selected language');
 assert.equal(requests.at(-1).init.cache,'no-store');
});

test('a locally expired cursor recovers once in the same action without requesting the stale cursor',async()=>{
 let time=NOW,edition=1;const requests=[];
 const model=new NewsContinuation(async(url,init)=>{
  requests.push({url,init});
  return reply(page(offsetOf(url),40,{epoch:String(edition),revision:edition,generatedAt:iso(time),startedAt:iso(time),expiresAt:iso(time+(edition===1?1000:900000))}));
 },()=>time);
 await model.start(context);const prefix=[...model.view().items];time+=2000;edition=2;assert.equal(model.view().error,'expired');
 const before=requests.length;await model.next(true);
 assert.equal(requests.length-before,2);assert.deepEqual(requests.slice(before).map(request=>offsetOf(request.url)),[0,20]);
 assert.equal(new URL(requests[before].url,'https://www.dlkt.info').searchParams.has('cursor'),false);
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,40);assert.deepEqual(model.view().items.slice(0,20),prefix);
 assert.ok(requests.slice(before).every(request=>request.init.cache==='no-store'));
});

test('a second expiry stops one recovery and cannot cause an automatic request loop',async()=>{
 let calls=0;
 const model=new NewsContinuation(async()=>{calls++;return calls===1?reply(page()):new Response('',{status:410});},()=>NOW);
 await model.start(context);const prefix=[...model.view().items];await model.next(true);
 assert.equal(calls,3,'one stale continuation and one fresh attempt only');assert.equal(model.view().error,'expired');
 assert.equal(model.view().manualContinuation,true);assert.deepEqual(model.view().items,prefix);
 const source=browserSource(),start=source.indexOf('if (sentinel &&'),end=source.indexOf('const detailParts = [];',start);assert.ok(start>=0&&end>start);
 let observed=0;const environment={sentinel:{},server:model.view(),observeNewsStream(){observed++;return()=>{};},showNewsPage(){throw Error('Unexpected automatic retry');}};
 runInNewContext(source.slice(start,end),environment);assert.equal(observed,0);
 await model.next();assert.equal(calls,3,'ordinary next cannot silently renew an expired cursor');
});

test('a late aborted response cannot append cards or poison the new reading deduplication keys',async()=>{
 const jobs=[];let immediate=true;
 const model=new NewsContinuation((url,init)=>{
  if(immediate){immediate=false;return Promise.resolve(reply(page(0,1)));}
  return new Promise(resolve=>jobs.push({url,init,resolve}));
 },()=>NOW);
 await model.start(context);const prefix=[...model.view().items];
 const older=model.start(context,true),newer=model.start(context,true);assert.equal(jobs[0].init.signal.aborted,true);
 jobs[1].resolve(reply(page(0,1,{epoch:'3',revision:3,items:[entry(2)]})));await newer;
 jobs[0].resolve(reply(page(0,1,{epoch:'2',revision:2,items:[entry(999)]})));await older;
 assert.equal(model.view().page.epoch,'3');assert.equal(model.view().items.length,2);assert.deepEqual(model.view().items.slice(0,1),prefix);
 const fresh=model.start(context,true);jobs[2].resolve(reply(page(0,1,{epoch:'4',revision:4,items:[entry(999)]})));await fresh;
 assert.equal(model.view().items.length,3,'the rejected late item remained unseen');assert.equal(model.view().items[2].card.id,entry(999).card.id);
});

test('Today automatically changes calendar context at local midnight and never retains yesterday',async()=>{
 const city=findCity('683506');assert.ok(city);
 for(const Controller of [NewsContinuation,BrowserContinuation]){
  const before=Date.parse('2026-11-23T21:59:59.000Z'),first=article(800,{now:before,language:'ro',published:before-5000});
  const reading=actualReader([first],{now:before,Controller}),selected={...context,language:'ro',cityId:city.id,city,period:'today'};
  await reading.model.start(selected);const old=reading.model.view().items[0];assert.ok(old);
  const receipt=reading.model.editionFor(old.key);assert.equal(receipt.day.date,'2026-11-23');
  const after=before+2000,newCard=article(801,{now:after,language:'ro',published:after-500}),yesterday=article(800,{now:after,language:'ro',published:before-5000});
  reading.publish([yesterday,newCard],after);
  assert.equal(reading.model.view().items.length,0,'old-day cards are hidden before another fetch');
  assert.equal(reading.model.view().page,null);
  await reading.model.start(selected);
  assert.equal(reading.model.view().error,null);assert.equal(reading.model.view().items.length,1);
  assert.equal(reading.model.view().items[0].card.id,newCard.id);
  assert.equal(reading.model.view().retainedCount,0);assert.equal(reading.model.view().activeReceivedCount,1);
  assert.equal(reading.model.view().page.day.date,'2026-11-24');assert.equal(reading.model.editionFor(old.key),null);
  assert.equal(reading.requests.at(-1).init.cache,'no-store');
  assert.equal(new URL(reading.requests.at(-1).url,'https://www.dlkt.info').searchParams.has('cursor'),false);
  await reading.model.start({...selected,period:'recent'});
  assert.equal(reading.model.view().error,null);
  assert.deepEqual(new Set(reading.model.view().items.map(item=>item.card.id)),new Set([old.card.id,newCard.id]));
 }
});
test('an explicit next action after midnight cannot renew a previous-day cursor or aliases',async()=>{
 const city=findCity('683506');assert.ok(city);
 const before=Date.parse('2026-11-23T21:59:59.000Z'),old=article(810,{now:before,language:'ro',published:before-5000});
 const reading=actualReader([old],{now:before}),selected={...context,language:'ro',cityId:city.id,city,period:'today'};
 await reading.model.start(selected);
 const after=before+2000,fresh=article(811,{now:after,language:'ro',published:after-500});
 reading.publish([article(810,{now:after,language:'ro',published:before-5000}),fresh],after);
 await reading.model.next(true);
 assert.equal(reading.model.view().error,null);assert.equal(reading.model.view().page.day.date,'2026-11-24');
 assert.deepEqual(reading.model.view().items.map(item=>item.card.id),[fresh.id]);
 assert.equal(reading.model.view().retainedCount,0);
 assert.equal(new URL(reading.requests.at(-1).url,'https://www.dlkt.info').searchParams.has('cursor'),false);
});

test('same-day refresh retains the original reading and localizes the retained counts and disclosure',async()=>{
 const city=findCity('683506');assert.ok(city);
 const before=Date.parse('2026-11-24T11:00:00.000Z'),first=article(820,{now:before,language:'ro',published:before-5000});
 const reading=actualReader([first],{now:before}),selected={...context,language:'ro',cityId:city.id,city,period:'today'};
 await reading.model.start(selected);const original=reading.model.view().items[0];
 const after=before+2000;reading.publish([article(821,{now:after,language:'ro',published:after-500})],after);
 await reading.model.start(selected,true);
 assert.equal(reading.model.view().error,null);assert.equal(reading.model.view().retainedCount,1);
 assert.equal(reading.model.view().items.length,2);assert.strictEqual(reading.model.view().items[0],original);
 const source=browserSource(),start=source.indexOf('const progressCopy ='),end=source.indexOf('if (progress.textContent',start);
 const environment={server:reading.model.view(),visible:reading.model.view().items,topCount:1,language:'ro',tr:(key,params)=>t('ro',key,params)};
 runInNewContext(source.slice(start,end)+'\nthis.copy=progressCopy;',environment);
 assert.equal(environment.copy,'2 subiecte în lectură · 1 din 1 încărcate în ediția curentă');
 const retainedStart=source.indexOf('if (server.retainedCount > 0)\n'),retainedEnd=source.indexOf('let newsIndex = 0',retainedStart);
 assert.ok(retainedStart>=0&&retainedEnd>retainedStart);
 const displayed=[],retainedEnv={server:reading.model.view(),host:{append:node=>displayed.push(node)},make:(_tag,_class,text)=>text,tr:(key,params)=>t('ro',key,params)};
 runInNewContext(source.slice(retainedStart,retainedEnd),retainedEnv);
 assert.deepEqual(displayed,[t('ro','homeRetainedReading',{count:1})]);
});

test('calendar eligibility is revalidated after local midnight for both exposed and unexposed facts',()=>{
 const prototype=KNOWLEDGE_CARDS.find(card=>card.format==='on-this-day');assert.ok(prototype);
 const card={...prototype,id:'controlled-calendar-continuity',calendarDay:'11-23',geography:undefined,reviewedAt:'2026-11-22T00:00:00.000Z',reviewBy:'2026-11-25T00:00:00.000Z'};
 const source=browserSource(),start=source.indexOf("if (entry.kind === 'knowledge')"),end=source.indexOf('const item = entry.item',start);assert.ok(start>=0&&end>start);
 const block='for(const entry of entries){'+source.slice(start,end)+'}';
 const draw=(now,seen)=>{
  const shown=[],writes=[],environment={visibleTailCategory:null,entries:[{kind:'knowledge',item:{card,scope:'global'}}],now,inlineKnowledgeSeen:new Set(seen),
   categoryBrowsing:true,knowledgeLocation:{cityId:null,countryCode:null,timeZone:'UTC'},isInlineKnowledgeCurrent,
   document:{body:{dataset:{}}},host:{append:value=>shown.push(value)},knowledgeCardNode:record=>record,writeKnowledgeSeen:value=>writes.push([...value])};
  runInNewContext(block,environment);return {shown,writes};
 };
 const before=draw(Date.parse('2026-11-23T23:59:59Z'),[]);assert.equal(before.shown.length,1);assert.strictEqual(before.shown[0],card);assert.equal(before.writes.length,0,'appending a card cannot write exposure history');
 const unseen=draw(Date.parse('2026-11-24T00:00:01Z'),[]);assert.equal(unseen.shown.length,0);assert.equal(unseen.writes.length,0);
 const retained=draw(Date.parse('2026-11-24T00:00:01Z'),[card.id]);assert.equal(retained.shown.length,0,'exposure history cannot bypass the calendar validity boundary');assert.equal(retained.writes.length,0);
 const expired=draw(Date.parse(card.reviewBy),[card.id]);assert.equal(expired.shown.length,0,'the source review boundary is never extended');
 const general=new GeneralKnowledgeReadingOrder();
 const news=Array.from({length:7},(_,index)=>({key:'story-'+index}));
 const location={cityId:null,countryCode:null,timeZone:'Europe/Bucharest'};
 const at=iso=>general.present('recent',news,selectInlineKnowledge([card],location,Date.parse(iso),'test'))
  .filter(entry=>entry.kind==='knowledge').map(entry=>entry.item.card.id);
 assert.deepEqual(at('2026-11-23T21:59:59Z'),[card.id]);
 assert.deepEqual(at('2026-11-23T22:00:00Z'),[],'a reserved general-feed anniversary expires at the selected city midnight');
});

test('context changes reset seen identities and original source receipts normally',async()=>{
 const model=new NewsContinuation(async url=>{
  const query=new URL(url,'https://www.dlkt.info').searchParams;
  return reply(page(0,1,{language:query.get('lang'),sourceScope:query.get('sourceScope'),filter:query.get('category')}));
 },()=>NOW);
 await model.start(context);const first=model.view().items[0];await model.start(context,true);assert.equal(model.view().items.length,1);assert.equal(model.view().retainedCount,1);
 await model.start({...context,filter:'04000000'});
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,1);assert.equal(model.view().retainedCount,0);
 assert.equal(model.editionFor(first.key).filter,'04000000');
});

test('the bounded reading stops at one corpus limit and only an explicit reset discards its memory',async()=>{
 const requests=[];
 const model=new NewsContinuation(async(url,init)=>{requests.push({url,init});return reply(page(offsetOf(url),NEWS_READING_MAX_ITEMS));},()=>NOW);
 await model.start(context);
 for(let index=1;index<NEWS_READING_MAX_ITEMS/20;index++)await model.next();
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,NEWS_READING_MAX_ITEMS);assert.equal(model.view().limitReached,true);
 const before=requests.length,prefix=model.view().items;
 await model.next(true);await model.start(context,true);assert.equal(requests.length,before);assert.strictEqual(model.view().items,prefix);
 await model.reset();assert.equal(model.view().error,null);assert.equal(model.view().items.length,20);assert.equal(model.view().retainedCount,0);assert.equal(model.view().limitReached,false);
 assert.equal(requests.length,before+1);assert.equal(requests.at(-1).init.cache,'no-store');
});

test('compact context names the country and edition coverage without repeating the separate original-language status',()=>{
 const source=browserSource(),start=source.indexOf("required('#home-location').textContent ="),end=source.indexOf('const discoveryDelay',start);assert.ok(start>=0&&end>start);
 const label={textContent:''},environment={server:{page:{}},contextualNeighborhood:undefined,contextualCity:null,contextualCountry:null,coverage:{national:20},editionCountry:'Romania',nationalLabel:'surse nationale',internationalLabel:'surse internationale',
  newsSourceScope:'all',originalSourcesLabel:'Toate sursele · limbi originale',language:'ro',languageLabel:()=> 'romana',required:()=>label};
 runInNewContext(source.slice(start,end),environment);assert.equal(label.textContent,'Romania');
 environment.contextualCountry='RO';environment.tr=key=>{assert.equal(key,'homeApproximate');return 'aproximativ';};
 runInNewContext(source.slice(start,end),environment);assert.equal(label.textContent,'Romania · aproximativ');
 environment.contextualCity={id:'683506',countryCode:'RO'};runInNewContext(source.slice(start,end),environment);assert.equal(label.textContent,'Romania');
 environment.contextualCity=null;environment.contextualCountry=null;
 environment.newsSourceScope='edition';runInNewContext(source.slice(start,end),environment);assert.equal(label.textContent,'Romania · surse nationale');
 environment.coverage.national=0;runInNewContext(source.slice(start,end),environment);assert.equal(label.textContent,'Romania · surse internationale');
 const sourceStart=source.indexOf("const filtersOpen = required('#home-news-options').open;"),sourceEnd=source.indexOf('const filterActions =',sourceStart);
 assert.ok(sourceStart>=0&&sourceEnd>sourceStart,'the original-language options are rendered inside the new source selector');
 const all={textContent:''},edition={textContent:''},dialog={open:false};
 const picker={value:'edition',dataset:{},querySelector:selector=>selector==='option[value="all"]'?all:selector==='option[value="edition"]'?edition:null};
 const nodes={'#home-news-options':dialog,'#home-news-language-caption':label,'#home-news-source-scope':picker};
 environment.required=selector=>{assert.ok(Object.hasOwn(nodes,selector),selector);return nodes[selector];};
 environment.tr=key=>{const values={homeNewsSourceLanguage:'Limba sursei',sourceLanguage:'Limba sursei: romana',homeAllSourceLanguages:'Toate sursele · limbi originale'};assert.ok(Object.hasOwn(values,key),key);return values[key];};
 const renderOptions=()=>runInNewContext('(()=>{'+source.slice(sourceStart,sourceEnd)+'})()',environment);
 environment.newsSourceScope='all';renderOptions();
 assert.equal(label.textContent,'Limba sursei');assert.equal(all.textContent,'Toate sursele · limbi originale');assert.equal(edition.textContent,'romana');
 assert.equal(picker.value,'all');assert.equal(picker.dataset.sourceScope,'all');
 dialog.open=true;picker.value='edition';renderOptions();
 assert.equal(picker.value,'edition','an open draft is not overwritten by an asynchronous source render');assert.equal(picker.dataset.sourceScope,'all');
 dialog.open=false;environment.newsSourceScope='edition';renderOptions();
 assert.equal(picker.value,'edition');assert.equal(picker.dataset.sourceScope,'edition');assert.equal(environment.language,'ro');
});

test('the public continuation mirror matches the compiled controller exactly',()=>{
 const compiled=readFileSync('.build/src/iceo/news-continuation.js','utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'').replaceAll("'../local/contracts.js'","'./local-contracts.js'").replaceAll("'../local/edition-area.js'","'./local-edition-area.js'");
 assert.equal(readFileSync('public/news-continuation.js','utf8'),compiled);
});

test('a checked BBC article cannot reappear when its alternate publisher host replaces the earlier singleton',async()=>{
 for(const Controller of [NewsContinuation,BrowserContinuation]){
  const make=host=>{
   const sourceUrl='https://'+host+'/news/articles/crgj38le4dz9o';
   const card={...article(1801,{now:NOW}),id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,publisher:'BBC',
    title:'Donegal: Pedestrian in his 40s dies in road crash',date:'2026-11-23T08:50:10.599Z',
    attribution:'Source: BBC. Open the original publication.'};
   card.contentHash=hash(cardContent(card));return card;
  };
  const first=make('www.bbc.com'),alternate=make('www.bbc.co.uk');
  assert.ok(storyThreadKey(first));assert.equal(storyThreadKey(first),storyThreadKey(alternate));
  const reading=actualReader([first],{Controller});
  await reading.model.start(context);const prefix=[...reading.model.view().items],receipt=reading.model.editionFor(prefix[0].key);
  assert.equal(prefix.length,1);assert.equal(prefix[0].story,undefined);
  const refreshed={...alternate,observedAt:iso(NOW+2000)};refreshed.contentHash=hash(cardContent(refreshed));
  reading.publish([refreshed],NOW+2000);await reading.model.start(context,true);
  assert.equal(reading.model.view().error,null);assert.deepEqual(reading.model.view().items,prefix);
  assert.strictEqual(reading.model.editionFor(prefix[0].key),receipt);
  assert.equal(reading.model.view().activeReceivedCount,1);
  reading.publish([first,alternate,article(1802,{now:NOW+4000})],NOW+4000);await reading.model.start(context,true);
  assert.equal(reading.model.view().error,null);assert.equal(reading.model.view().items.length,2);
  assert.deepEqual(reading.model.view().items.slice(0,1),prefix);
  assert.equal(reading.model.view().items.filter(item=>item.card.title===first.title).length,1);
 }
});


test('the compiled exposure callback alone writes bounded, idempotent history for known catalogue IDs',()=>{
 const source=browserSource(),start=source.indexOf('stopKnowledgeObserver = observeKnowledgeExposure('),end=source.indexOf('memoryControls();',start);
 assert.ok(start>=0&&end>start);const body=source.slice(start,end);
 const known=KNOWLEDGE_CARDS.slice(0,2).map(card=>card.id);assert.equal(known.length,2);
 const setup=initial=>{
  const seen=new Set(initial),writes=[],target={},section={},dataset={entryView:'start'};let qualified,options,openDialog=false;
  const environment={target,section,inlineKnowledgeSeen:seen,KNOWLEDGE_CARDS,KNOWLEDGE_EXPOSURE_LIMIT,stopKnowledgeObserver:null,
   document:{body:{dataset},querySelector(selector){assert.equal(selector,'dialog[open]');return openDialog?{}:null;}},
   observeKnowledgeExposure(node,callback,settings){assert.strictEqual(node,section);assert.notStrictEqual(node,target);qualified=callback;options=settings;return ()=>{};},
   writeKnowledgeSeen(value){assert.strictEqual(value,seen);writes.push([...value]);return true;},
  };
  runInNewContext(body,environment);assert.equal(typeof qualified,'function');assert.equal(typeof environment.stopKnowledgeObserver,'function');
  assert.equal(writes.length,0,'binding to already inserted cards does not write history');
  return {seen,writes,qualify:id=>qualified(id),isActive:()=>options.isActive(),dataset,setDialog:value=>{openDialog=value;}};
 };
 const h=setup([]);assert.equal(h.isActive(),true);
 h.dataset.entryView='saved';assert.equal(h.isActive(),false);h.dataset.entryView='start';
 h.dataset.worldExplore='true';assert.equal(h.isActive(),false);delete h.dataset.worldExplore;
 h.setDialog(true);assert.equal(h.isActive(),false);h.setDialog(false);assert.equal(h.isActive(),true);
 h.qualify('unregistered-owned-card');assert.equal(h.seen.size,0);assert.equal(h.writes.length,0);
 h.qualify(known[0]);h.qualify(known[0]);assert.deepEqual([...h.seen],[known[0]]);assert.equal(h.writes.length,1);
 const nearlyFull=setup(Array.from({length:KNOWLEDGE_EXPOSURE_LIMIT-1},(_,index)=>'already-'+index));
 nearlyFull.qualify(known[0]);assert.equal(nearlyFull.seen.size,KNOWLEDGE_EXPOSURE_LIMIT);assert.equal(nearlyFull.writes.length,1);
 nearlyFull.qualify(known[1]);nearlyFull.qualify(known[0]);nearlyFull.qualify('unregistered-owned-card');
 assert.equal(nearlyFull.seen.size,KNOWLEDGE_EXPOSURE_LIMIT);assert.equal(nearlyFull.writes.length,1);
 assert.equal(nearlyFull.seen.has(known[1]),false);assert.equal(nearlyFull.writes[0].length,KNOWLEDGE_EXPOSURE_LIMIT);
});

test('page-scoped order lease preserves visible reading across unrelated original expiry and a necessary renewal',async()=>{
 const cards=Array.from({length:65},(_,i)=>article(i+1,{now:NOW,published:NOW-(i+1)*1000,observed:NOW-(i===64?3597000:0)}));
 for(const Controller of [NewsContinuation,BrowserContinuation]){
  let now=NOW;const store=new CorpusMemoryStore([epoch(cards,[],{now:NOW})]),service=new NewsPageService(store,KEY,()=>now),requests=[];
  const model=new Controller(async url=>{
   const query=parseNewsPageRequest(url);requests.push(query);
   try{return reply(await service.read(query));}
   catch(error){assert.equal(error.code,'NEWS_EDITION_EXPIRED');return new Response('',{status:410});}
  },()=>now);
  await model.start({...context,pageLease:true});assert.equal(model.view().error,null);
  assert.equal(model.view().items.length,20);
  const original=model.view().page,prefix=[...model.view().items];
  now+=4000;
  assert.equal(model.view().error,null);
  await model.next(true);assert.equal(model.view().items.length,40);assert.equal(model.view().page.startedAt,original.startedAt);
  await model.next(true);assert.equal(model.view().items.length,60);assert.equal(model.view().page.startedAt,original.startedAt);
  assert.equal(requests.filter(q=>q.cursor===null).length,1);
  // Only reaching the stale original triggers renewal; previous content is immutable.
  for(let i=0;i<5&&model.view().canContinue;i++)await model.next(true);
  assert.equal(model.view().error,null);assert.equal(model.view().items.length,64);
  assert.deepEqual(model.view().items.slice(0,20),prefix);
  assert.equal(new Set(model.view().items.map(item=>item.key)).size,64);
  assert.equal(model.view().items.some(item=>item.card.id===cards[64].id),false);
  assert.equal(model.view().newsExhausted,true);
  assert.equal(requests.filter(q=>q.cursor===null).length,2);
 }
});

test('P0 a 520-story geographic reading crosses real evidence deadlines without restarting an unchanged order',async()=>{
 const cards=Array.from({length:520},(_,i)=>article(i+1,{now:NOW,published:NOW-(i+1)*1000,observed:NOW-(i>=460?3597000:0)}));
 for(const Controller of [NewsContinuation,BrowserContinuation]){
  let now=NOW;const old=epoch(cards,[],{now}),store=new CorpusMemoryStore([old]),service=new NewsPageService(store,KEY,()=>now),requests=[];
  const model=new Controller(async url=>{
   const query=parseNewsPageRequest(url);requests.push(query);
   try{return reply(await service.read(query));}
   catch(error){assert.equal(error.code,'NEWS_EDITION_EXPIRED');return new Response('',{status:410});}
  },()=>now);
  await model.start({...context,countryCode:'RO',geographicHome:true,pageLease:true});
  for(let i=1;i<23;i++)await model.next(true);
  assert.equal(model.view().error,null);assert.equal(model.view().items.length,460);
  const first=model.view().page,prefix=[...model.view().items];
  now+=4000;
  const newer=epoch(cards.map(card=>({...card,observedAt:iso(now)})),[],{now,id:'2',revision:2});
  store.epochs.set('2',newer);store.latest='2';
  for(let i=0;i<3;i++)await model.next(true);
  const result=model.view();
  assert.equal(result.error,null);assert.equal(result.items.length,520);assert.equal(result.newsExhausted,true);
  assert.deepEqual(result.items.slice(0,460),prefix);
  assert.equal(new Set(result.items.map(item=>item.key)).size,520);
  assert.equal(result.page.epoch,first.epoch);assert.equal(result.page.startedAt,first.startedAt);
  assert.equal(requests.filter(q=>q.cursor===null).length,1);assert.equal(requests.length,26);
  assert.equal(result.items.slice(460).every(item=>item.card.observedAt===iso(now)),true);
 }
});


test('P0 live-shaped 440-card renewal fills a useful distinct tail within the existing three-request action budget',async()=>{
 // Model the observed 390px run: 440 already read, then a 410 on the next
 // page, with only two new reports per early page of the replacement edition.
 // All originals and signed cursors come from the actual page service.
 const cards=Array.from({length:520},(_,i)=>article(20000+i,{now:NOW,published:NOW-(i+1)*1000}));
 const retained=cards.filter((_,i)=>i<480?i%20<18:i<488);
 assert.equal(retained.length,440);
 const expiredTail=Array.from({length:20},(_,i)=>article(30000+i,{now:NOW,published:NOW-600000-i*1000,observed:NOW-3597000}));
 const selected={...context,countryCode:'RO',geographicHome:true,pageLease:true};
 for(const Controller of [NewsContinuation,BrowserContinuation]){
  let now=NOW;
  const old=epoch([...retained,...expiredTail],[],{now}),store=new CorpusMemoryStore([old]),service=new NewsPageService(store,KEY,()=>now),requests=[];
  const model=new Controller(async url=>{
   const query=parseNewsPageRequest(url);requests.push(query);
   try{return reply(await service.read(query));}
   catch(error){assert.equal(error.code,'NEWS_EDITION_EXPIRED');return new Response('',{status:410});}
  },()=>now);
  await model.start(selected);
  for(let i=1;i<22;i++)await model.next(true);
  assert.equal(model.view().error,null);
  assert.equal(model.view().items.length,440);
  const prefix=[...model.view().items],readingId=model.view().readingId;
  assert.deepEqual(new Set(prefix.map(item=>item.card.id)),new Set(retained.map(card=>card.id)));
  now+=4000;
  const newer=epoch(cards.map(card=>({...card,observedAt:iso(now)})),[],{now,id:'2',revision:2});
  store.epochs.set('2',newer);store.latest='2';
  let actions=21;
  while(model.view().items.length<520&&actions<40&&model.view().canContinue){
   const before=model.view().items.length,calls=requests.length;
   await model.next(true);actions++;
   const view=model.view(),added=view.items.length-before;
   assert.equal(view.error,null);
   assert.ok(requests.length-calls>=1&&requests.length-calls<=NEWS_REFRESH_MAX_PAGES);
   assert.equal(view.readingId,readingId);
   assert.deepEqual(view.items.slice(0,440),prefix);
   assert.equal(new Set(view.items.map(item=>item.key)).size,view.items.length);
   if(actions===22){
    assert.equal(requests.length-calls,3,'one expired request plus two fresh signed pages');
    assert.equal(added,4,'a sparse first page must not end the action prematurely');
   }
   if(added>0)assert.equal(view.manualContinuation,false,'visible progress keeps automatic continuation armed');
  }
  const result=model.view();
  assert.equal(result.items.length,520);
  assert.equal(result.newsExhausted,true);
  assert.ok(actions<40,'the same real-service corpus must pass the unchanged forty-action bound');
  assert.equal(requests.filter(q=>q.cursor===null).length,2);
  assert.deepEqual(new Set(result.items.map(item=>item.card.id)),new Set(cards.map(card=>card.id)));
  assert.equal(result.items.some(item=>expiredTail.some(card=>card.id===item.card.id)),false);
 }
});

test('P0 sparse renewal retains accepted pages when a later request fails and retries only the last signed cursor',async()=>{
 const cards=Array.from({length:60},(_,i)=>article(40000+i,{now:NOW,published:NOW-(i+1)*1000}));
 const retained=cards.filter((_,i)=>i<40&&i%20<18);
 const selected={...context,countryCode:'RO',geographicHome:true,pageLease:true};
 for(const Controller of [NewsContinuation,BrowserContinuation]){
  let now=NOW,fail=false;
  // The shared corpus fixture defaults to November 22, whereas this suite
  // deliberately reads November 23. Bind the corpus to the controlled clock.
  const store=new CorpusMemoryStore([epoch(retained,[],{now})]),service=new NewsPageService(store,KEY,()=>now),requests=[];
  const model=new Controller(async url=>{
   const query=parseNewsPageRequest(url);requests.push(query);
   if(fail&&query.cursor!==null){fail=false;return new Response('',{status:503});}
   return reply(await service.read(query));
  },()=>now);
  await model.start(selected);
  assert.equal(model.view().error,null);assert.equal(model.view().items.length,20);
  await model.next(true);
  assert.equal(model.view().error,null);assert.equal(model.view().newsExhausted,true);
  const prefix=[...model.view().items];assert.equal(prefix.length,36);
  now+=1000;const fresh=epoch(cards,[],{now,id:'2',revision:2});
  store.epochs.set('2',fresh);store.latest='2';fail=true;
  const before=requests.length;await model.start(selected,true);
  const partial=model.view();
  assert.equal(requests.length-before,2);assert.equal(partial.error,'unavailable');
  assert.equal(partial.items.length,38);assert.equal(partial.activeReceivedCount,20);
  assert.deepEqual(partial.items.slice(0,36),prefix);
  const rejected=requests.at(-1).cursor;assert.ok(rejected);
  await model.next(true);
  assert.equal(requests[before+2].cursor,rejected);
  assert.equal(model.view().error,null);assert.equal(model.view().items.length,60);
  assert.deepEqual(model.view().items.slice(0,38),partial.items);
  assert.equal(model.view().newsExhausted,true);
 }
});

for(const [name,Controller] of [['source',NewsContinuation],['browser',BrowserContinuation]]){
 for(const added of [0,2]){
  test(`P0 ${name} slow validated renewal yields ${added} new reports and resumes its exact cursor on the next scroll`,async t=>{
   const cards=Array.from({length:40},(_,i)=>article(50000+i,{now:NOW,published:NOW-(i+1)*1000}));
   const retained=added===0?cards.slice(0,20):[...cards.slice(0,18),...cards.slice(20,22)];
   const oldTail=Array.from({length:20},(_,i)=>article(60000+i,{now:NOW,published:NOW-600000-i*1000}));
   let now=NOW,elapsed=0,phase='seed',recoveryCalls=0;
   const store=new CorpusMemoryStore([epoch([...retained,...oldTail],[],{now})]);
   const service=new NewsPageService(store,KEY,()=>now),requests=[];
   const advance=ms=>{elapsed+=ms;t.mock.timers.tick(ms);};
   const model=new Controller(async(url,init)=>{
    const query=parseNewsPageRequest(url);requests.push({query,signal:init.signal});
    if(phase==='recovery'){
     recoveryCalls++;
     if(recoveryCalls===1){assert.ok(query.cursor);advance(8200);return new Response('',{status:410});}
     if(recoveryCalls===2){assert.equal(query.cursor,null);advance(3700);}
     else{
      // The old implementation dispatches with only 100ms remaining and
      // its unchanged shared timer aborts an otherwise valid continuation.
      advance(200);init.signal.throwIfAborted();
     }
    }else if(phase==='resume'){advance(500);init.signal.throwIfAborted();}
    return reply(await service.read(query));
   },()=>now);
   const selected={...context,countryCode:'US',geographicHome:true,pageLease:true};
   await model.start(selected);
   assert.equal(model.view().error,null);assert.equal(model.view().items.length,20);
   const prefix=[...model.view().items],readingId=model.view().readingId,receipt=model.editionFor(prefix[0].key);
   assert.deepEqual(new Set(prefix.map(item=>item.card.id)),new Set(retained.map(card=>card.id)));
   now+=1000;store.epochs.set('2',epoch(cards,[],{now,id:'2',revision:2}));store.latest='2';
   t.mock.method(performance,'now',()=>elapsed);
   t.mock.timers.enable({apis:['setTimeout']});
   phase='recovery';const before=requests.length;
   await model.next(true);
   const checkpoint=model.view();
   assert.equal(checkpoint.error,null,'accepted progress must not become an artificial timeout error');
   assert.equal(requests.length-before,2,'do not dispatch a third request with an exhausted action budget');
   assert.equal(elapsed,11900);assert.equal(checkpoint.loading,false);
   assert.equal(requests.at(-1).signal.aborted,false);
   assert.equal(checkpoint.items.length,20+added);assert.equal(checkpoint.activeReceivedCount,20);
   assert.equal(checkpoint.page.epoch,'2');assert.ok(checkpoint.page.nextCursor);
   assert.equal(checkpoint.manualContinuation,added===0);assert.equal(checkpoint.canContinue,true);
   assert.equal(checkpoint.readingId,readingId);assert.deepEqual(checkpoint.items.slice(0,20),prefix);
   assert.equal(prefix.every((item,index)=>checkpoint.items[index]===item),true);
   assert.strictEqual(model.editionFor(prefix[0].key),receipt);assert.equal(receipt.epoch,'1');
   const source=browserSource(),start=source.indexOf('if (sentinel &&'),end=source.indexOf('const detailParts = [];',start);
   assert.ok(start>=0&&end>start);
   const actionStart=source.indexOf('async function showNewsPage('),actionEnd=source.indexOf("required('#discovery').addEventListener('click'",actionStart);
   assert.ok(actionStart>=0&&actionEnd>actionStart);
   let onScroll,pending,renders=0;
   const environment={
    document:{visibilityState:'visible',body:{dataset:{entryView:'start'}}},newsContinuation:model,
    newsSourceScope:'all',newsFilter:'all',newsPeriod:'recent',getLocale:()=> 'en',
    contextualCity:null,contextualCountry:'US',newsInteractionRevision:0,
    required:()=>({querySelectorAll:()=>[]}),renderDiscovery(){renders++;},
   };
   runInNewContext(source.slice(actionStart,actionEnd)+'\nthis.show=showNewsPage;',environment);
   runInNewContext(source.slice(start,end),{
    sentinel:{},server:checkpoint,
    observeNewsStream(_sentinel,callback){onScroll=callback;return()=>{};},
    showNewsPage(force){assert.equal(force,false);pending=environment.show(force);return pending;},
   });
   assert.equal(typeof onScroll,'function');assert.equal(requests.length,before+2,'rearming the observer does not request another page');
   const acceptedCursor=checkpoint.page.nextCursor,previousSignal=requests.at(-1).signal;
   phase='resume';onScroll();await pending;
   assert.equal(requests.length,before+3);assert.equal(requests.at(-1).query.cursor,acceptedCursor);
   assert.notStrictEqual(requests.at(-1).signal,previousSignal);assert.equal(requests.at(-1).signal.aborted,false);
   assert.equal(previousSignal.aborted,false,'the previous action timer was cleared at the checkpoint');assert.equal(renders,1);
   const result=model.view();
   assert.equal(result.error,null);assert.equal(result.items.length,40);assert.equal(result.newsExhausted,true);
   assert.equal(new Set(result.items.map(item=>item.key)).size,40);assert.deepEqual(result.items.slice(0,20),prefix);
   assert.equal(requests.filter(({query})=>query.cursor===null).length,2,'the next scroll does not restart the accepted edition');
  });
 }
 for(const failure of ['invalid','unavailable','timeout']){
  test(`P0 ${name} slow renewal keeps ${failure} visible without an accepted checkpoint`,async t=>{
   const cards=Array.from({length:40},(_,i)=>article(70000+i,{now:NOW,published:NOW-(i+1)*1000}));
   let elapsed=0,recovering=false,calls=0;
   const service=new NewsPageService(new CorpusMemoryStore([epoch(cards,[],{now:NOW})]),KEY,()=>NOW);
   const advance=ms=>{elapsed+=ms;t.mock.timers.tick(ms);};
   const model=new Controller(async(url,init)=>{
    const query=parseNewsPageRequest(url);calls++;
    if(recovering){
     if(query.cursor!==null){advance(8200);return new Response('',{status:410});}
     advance(failure==='timeout'?3801:3700);
     init.signal.throwIfAborted();
     if(failure==='unavailable')return new Response('',{status:503});
     return reply({...await service.read(query),version:'invalid'});
    }
    return reply(await service.read(query));
   },()=>NOW);
   await model.start({...context,countryCode:'US',geographicHome:true,pageLease:true});
   assert.equal(model.view().error,null);const prefix=[...model.view().items];assert.equal(prefix.length,20);
   t.mock.method(performance,'now',()=>elapsed);t.mock.timers.enable({apis:['setTimeout']});
   recovering=true;const before=calls;await model.next(true);
   const result=model.view();
   assert.equal(result.error,failure==='invalid'?'invalid':'unavailable');
   assert.equal(result.loading,false);assert.equal(result.activeReceivedCount,0);
   assert.equal(calls-before,2);assert.deepEqual(result.items,prefix);
   assert.equal(prefix.every((item,index)=>result.items[index]===item),true);
  });
 }
}
