import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {findCity} from '../.build/src/local/cities.js';
import {knowledgeCatalogForReading} from '../.build/src/iceo/knowledge.js';
import {GeneralKnowledgeReadingOrder} from '../.build/src/iceo/knowledge-stream.js';
import {NewsContinuation as PublicContinuation} from '../public/news-continuation.js';
import {NewsPageService,parseNewsPageRequest,NewsPageError} from '../.build/src/iceo/news-page.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {sourceEditionCountryCode} from '../.build/src/iceo/news-sources.js';
import {NOW,article,local,hash,epoch,CorpusMemoryStore,CATEGORIES} from './fixtures/news-corpus.mjs';

const KEY='test-only-home-continuation-writer-123456789012345678901234567890';
const browser=readFileSync('.build/src/iceo/browser.js','utf8');
function section(start,end){
 const first=browser.indexOf(start),last=browser.indexOf(end,first);
 assert.ok(first>=0&&last>first,'the regression executes the actual compiled browser block');
 return browser.slice(first,last);
}
const selection=section('function renderDiscovery()','clearTimeout(discoveryExpiry)').replace(/^function renderDiscovery\(\)\s*\{/u,'');
const startReading=section('void newsContinuation.start({','const server = newsContinuation.view()');
function homeStart(model,{filter='all',language='ro',countryCode='RO',restart=false,selectedCity=null,location='selected',complete=true,period='recent'}={}){
 let work;
 const environment={completeNewsEdition:complete,contextualNeighborhood:undefined,newsFilter:filter,newsSourceScope:'all',language,newsPeriod:period,contextualCity:selectedCity,contextualLocation:selectedCity?location:'unknown',
  context:{countryCode},restartNewsEdition:restart,applyPublicUpdate:restart,
  newsContinuation:{start(context,renew){work=model.start(context,renew);}}};
 runInNewContext(selection+startReading,environment);
 assert.ok(work);return work;
}
function reading(cards,Controller=NewsContinuation,locals=[]){
 let revision=1,fail=false;
 const stored=epoch(cards,locals),store=new CorpusMemoryStore([stored]),requests=[];
 const service=new NewsPageService(store,KEY,()=>NOW+1000);
 const model=new Controller(async(url,init)=>{
  const query=parseNewsPageRequest(url);requests.push({query,cache:init.cache});
  if(fail){fail=false;return new Response(JSON.stringify({error:'NEWS_CORPUS_UNAVAILABLE'}),{status:503,headers:{'content-type':'application/json'}});}
  try{return new Response(JSON.stringify(await service.read(query)),{headers:{'content-type':'application/json'}});}
  catch(error){return new Response(JSON.stringify({error:error.code}),{status:error instanceof NewsPageError&&error.code==='NEWS_EDITION_EXPIRED'?410:503,headers:{'content-type':'application/json'}});}
 },()=>NOW+1000);
 return {model,requests,stored,publish(next){revision++;const value=epoch(next,[],{id:String(revision),revision});store.epochs.set(value.epoch,value);store.latest=value.epoch;},
  failNext(){fail=true;}};
}
async function exhaust(model,maxPages=8){
 for(let count=0;model.view().canContinue&&count<maxPages;count++)await model.next(true);
 assert.equal(model.view().error,null);assert.equal(model.view().newsExhausted,true);
 assert.equal(model.view().queuedCount,0);assert.equal(model.view().canContinue,false);
}
function refreshHome(model){
 let work,loads=0;
 const environment={restartNewsEdition:false,applyPublicUpdate:false,contextualCity:null,contextualLocalState:'loaded',
  renderDiscovery(){work=homeStart(model,{restart:environment.restartNewsEdition});environment.restartNewsEdition=false;},
  load(){loads++;}};
 runInNewContext(section('function refreshNewsEdition()','async function showNewsPage(')+'\nrefreshNewsEdition();',environment);
 assert.ok(work,'the real Refresh action starts the paginated reader again');
 assert.equal(loads,1);return work;
}

test('explicit Today opens the finite calendar edition while the complete calendar edition and category browsing remain accessible',async()=>{
 const cards=Array.from({length:4},(_,i)=>article(24000+i,{category:Object.keys(CATEGORIES)[i]}));
 const state=reading(cards);
 await homeStart(state.model,{complete:false,period:'today'});
 assert.equal(state.requests.at(-1).query.selection,'nf');assert.equal(state.requests.at(-1).query.period,'today');
 await homeStart(state.model,{complete:true,period:'today'});
 assert.equal(state.requests.at(-1).query.selection??'browse','browse');assert.equal(state.model.view().page.total,4);
 await homeStart(state.model,{complete:false,filter:Object.keys(CATEGORIES)[0],period:'today'});
 assert.equal(state.requests.at(-1).query.selection??'browse','browse');assert.equal(state.requests.at(-1).query.filter,Object.keys(CATEGORIES)[0]);
});

test('bare homepage reads the complete rolling-day corpus across local midnight without a filter or finite cap',async()=>{
 const initial=section('const entryNewsOptions = new URLSearchParams(location.search);','let homeDayWindow');
 const defaults=runInNewContext(initial+'\n({complete:completeNewsEdition,period:newsPeriod})',{URLSearchParams,location:{search:''}});
 assert.equal(defaults.period,'recent');assert.equal(defaults.complete,false);
 const explicit=runInNewContext(initial+'\n({complete:completeNewsEdition,period:newsPeriod})',{URLSearchParams,location:{search:'?period=today'}});
 assert.equal(explicit.period,'today');
 const cards=Array.from({length:520},(_,i)=>article(49000+i,{category:Object.keys(CATEGORIES)[i%17],published:NOW-(i<9?10000:16*3600000)}));
 const state=reading(cards),selectedCity=findCity('683506');
 assert.ok(selectedCity);
 await homeStart(state.model,{complete:defaults.complete,period:defaults.period,selectedCity});
 const first=state.model.view(),prefix=first.items.map(item=>item.key);
 assert.equal(state.requests[0].query.period,'recent');
 assert.equal(state.requests[0].query.selection??'browse','browse');
 assert.equal(first.page.total,cards.length);assert.equal(first.canExpand,false);assert.ok(first.page.nextCursor);
 await exhaust(state.model,Math.ceil(cards.length/20));
 const result=state.model.view();
 assert.equal(result.items.length,520);assert.equal(new Set(result.items.map(item=>item.key)).size,520);
 assert.deepEqual(result.items.slice(0,prefix.length).map(item=>item.key),prefix);
 assert.deepEqual(new Set(result.items.map(item=>item.card.sourceUrl)),new Set(cards.map(card=>card.sourceUrl)));
 assert.ok(state.requests.every(({query})=>query.period==='recent'&&(query.selection??'browse')==='browse'&&query.sourceScope==='all'&&query.language==='ro'&&query.countryCode==='RO'&&query.cityId===selectedCity.id));
 await homeStart(state.model,{complete:explicit.complete,period:explicit.period,selectedCity});
 assert.equal(state.requests.at(-1).query.period,'today');assert.equal(state.requests.at(-1).query.selection,'nf');
 assert.ok(state.model.view().items.length>0&&state.model.view().items.length<=9);
 assert.ok(state.model.view().items.every(item=>Date.parse(item.card.date)>=Date.parse('2026-11-21T22:00:00.000Z')));
});

test('scrolling beyond the daily opening traverses the same day once and preserves its prefix and source receipts',async()=>{
 const cards=Array.from({length:1009},(_,i)=>article(25000+i,{category:Object.keys(CATEGORIES)[i%17]}));
 const state=reading(cards),home={complete:false,period:'today'};
 await homeStart(state.model,home);
 const first=state.model.view(),prefix=[...first.items],receipt=state.model.editionFor(prefix[0].key);
 assert.ok(prefix.length>0&&prefix.length<20);
 assert.equal(state.requests.length,1);assert.equal(first.canExpand,true);assert.equal(state.requests[0].query.afterDaily,undefined);
 const started=state.model.expandDailyReading();
 await Promise.all([started,state.model.expandDailyReading(),homeStart(state.model,home)]);
 assert.equal(state.requests.length,2,'a single gesture starts just one browse request');
 assert.equal(state.model.view().canExpand,false);
 await homeStart(state.model,home);
 await exhaust(state.model,Math.ceil(cards.length/20));
 const result=state.model.view();
 assert.equal(state.requests.length,1+Math.ceil(cards.length/20));assert.equal(result.readingId,first.readingId);
 assert.deepEqual(result.items.slice(0,prefix.length),prefix);
 assert.strictEqual(state.model.editionFor(prefix[0].key),receipt);
 assert.equal(result.items.length,cards.length);
 assert.deepEqual(new Set(result.items.map(item=>item.card.sourceUrl)),new Set(cards.map(card=>card.sourceUrl)));
 assert.ok(state.requests.slice(1).every(({query})=>query.afterDaily===true&&(query.selection??'browse')==='browse'&&query.period==='today'&&query.sourceScope==='all'&&query.countryCode==='RO'&&query.language==='ro'));
 await state.model.expandDailyReading();assert.equal(state.requests.length,1+Math.ceil(cards.length/20));
 await homeStart(state.model,{...home,filter:'13000000'});
 assert.equal(state.model.view().canExpand,false);
 await homeStart(state.model,home);
 assert.equal(state.model.view().canExpand,true);
 assert.deepEqual(state.model.view().items,prefix);
});

test('the expanded reader verifies the marked daily prefix in both source scopes and retries a corrected response',async()=>{
 const cards=Array.from({length:43},(_,i)=>article(26500+i));
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW+1000);
 for(const Controller of [NewsContinuation,PublicContinuation])for(const sourceScope of ['all','edition']){
  const requests=[];let corruption='unmarked';
  const model=new Controller(async url=>{
   const query=parseNewsPageRequest(url);requests.push(query);
   const page=await service.read(query);
   if(query.selection==='nf'||corruption===null)return Response.json(page);
   assert.equal(query.afterDaily,true);
   if(corruption==='unmarked'){const {afterDaily,...ordinary}=page;return Response.json(ordinary);}
   const items=[...page.items];[items[0],items[1]]=[items[1],items[0]];
   return Response.json({...page,items});
  },()=>NOW+1000);
  const context={cityId:null,countryCode:null,language:'en',filter:'all',sourceScope,selection:'nf',geographicHome:true,period:'today'};
  await model.start(context);
  const opening=model.view();assert.ok(opening.items.length>0);
  await model.expandDailyReading();assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,opening.items);
  corruption='swapped';await model.next(true);assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,opening.items);
  corruption=null;await model.next(true);await exhaust(model);
  assert.equal(model.view().page.afterDaily,true);assert.equal(model.view().items.length,cards.length);
  assert.deepEqual(model.view().items.slice(0,opening.items.length),opening.items);
  assert.ok(requests.slice(1).every(query=>query.afterDaily===true&&query.sourceScope===sourceScope));
  await model.start({...context,selection:'browse'});
  assert.equal(requests.at(-1).afterDaily,undefined);assert.equal(model.view().page.afterDaily,undefined);
 }
});

test('a legacy API explicitly rejecting the new query can continue only with an ordinary unmarked browse walk',async()=>{
 const cards=Array.from({length:43},(_,i)=>article(26600+i));
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW+1000);
 const requests=[];let error='UNRELATED_ERROR',forged=true;
 const model=new NewsContinuation(async url=>{
  const query=parseNewsPageRequest(url);requests.push(query);
  if(query.afterDaily)return Response.json({error},{status:400});
  const page=await service.read(query);
  return Response.json(query.selection!=='nf'&&forged?{...page,afterDaily:true}:page);
 },()=>NOW+1000);
 const context={cityId:null,countryCode:null,language:'en',filter:'all',sourceScope:'all',selection:'nf',geographicHome:true,period:'today'};
 await model.start(context);const opening=model.view().items;
 await model.expandDailyReading();assert.equal(model.view().error,'invalid');assert.equal(requests.length,2);
 error='NEWS_PAGE_QUERY_INVALID';await model.next(true);
 assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,opening);
 forged=false;await model.next(true);await exhaust(model);
 assert.equal(model.view().page.afterDaily,undefined);assert.equal(model.view().items.length,cards.length);
 assert.deepEqual(model.view().items.slice(0,opening.length),opening);
 assert.deepEqual(requests.map(query=>query.afterDaily===true),[false,true,true,false,false,false,false]);
});

test('a failed handoff keeps the daily reading and retries only the full collection',async()=>{
 const cards=Array.from({length:25},(_,i)=>article(26000+i)),state=reading(cards),home={complete:false,period:'today'};
 await homeStart(state.model,home);
 const first=state.model.view();state.failNext();
 await state.model.expandDailyReading();
 assert.equal(state.model.view().error,'unavailable');assert.deepEqual(state.model.view().items,first.items);
 assert.equal(state.model.view().canExpand,false);assert.equal(state.model.view().canContinue,true);
 await homeStart(state.model,home);assert.equal(state.requests.length,2);
 await state.model.next(true);await exhaust(state.model);
 assert.deepEqual(state.model.view().items.slice(0,first.items.length),first.items);
 assert.equal(state.model.view().items.length,25);
 assert.equal(state.requests.filter(({query})=>query.selection==='nf').length,1);
});

test('the explicit complete edition reads all-category international originals through four actual service pages',async()=>{
 for(const Controller of [NewsContinuation,PublicContinuation]){
  const categories=Object.keys(CATEGORIES),languages=['en','ro','de','ar'];
  const cards=Array.from({length:65},(_,index)=>article(20000+index,{category:categories[index%categories.length],language:languages[index%languages.length]}));
  const before=JSON.stringify(cards),state=reading(cards,Controller);
  await homeStart(state.model);const first=state.model.view(),prefix=[...first.items],receipt=state.model.editionFor(prefix[0].key);
  assert.equal(first.error,null);assert.equal(first.page.selection??'browse','browse');assert.equal(first.page.filter,'all');
  assert.equal(first.page.sourceScope,'all');assert.equal(first.page.countryCode,'RO');
  assert.equal(first.page.total,65);assert.equal(first.items.length,20);assert.ok(first.page.nextCursor);
  await state.model.next();assert.equal(state.model.view().items.length,40);
  assert.deepEqual(state.model.view().items.slice(0,20),prefix);
  await exhaust(state.model);const final=state.model.view();
  assert.equal(final.items.length,65);assert.equal(state.requests.length,4);
  assert.deepEqual(final.items.slice(0,20),prefix);assert.strictEqual(state.model.editionFor(prefix[0].key),receipt);
  assert.equal(new Set(final.items.map(item=>item.key)).size,65);
  assert.equal(new Set(final.items.map(item=>item.card.sourceUrl)).size,65);
  assert.deepEqual(new Map(final.items.map(item=>[item.card.id,item.card])),new Map(cards.map(card=>[card.id,card])));
  assert.ok(state.requests.every(({query})=>(query.selection??'browse')==='browse'&&query.sourceScope==='all'&&query.filter==='all'&&query.countryCode==='RO'&&query.language==='ro'));
  assert.ok(state.requests.slice(1).every(({query})=>query.cursor!==null));
  assert.equal(JSON.stringify(cards),before);
 }
});

test('the real homepage Refresh preserves exhausted originals and source receipts while adding unseen stories',async()=>{
 const cards=Array.from({length:6},(_,index)=>article(21000+index,{category:Object.keys(CATEGORIES)[index]}));
 const state=reading(cards);await homeStart(state.model);await exhaust(state.model);
 const prefix=[...state.model.view().items],receipt=state.model.editionFor(prefix[0].key),identity=state.model.view().readingId;
 const fresh=Array.from({length:3},(_,index)=>article(21100+index,{category:Object.keys(CATEGORIES)[index+6]}));
 state.publish([...cards,...fresh]);await refreshHome(state.model);await exhaust(state.model);
 const result=state.model.view();
 assert.equal(result.items.length,9);assert.deepEqual(result.items.slice(0,6),prefix);
 assert.equal(result.readingId,identity);assert.equal(result.retainedCount,6);
 assert.strictEqual(state.model.editionFor(prefix[0].key),receipt);assert.equal(receipt.epoch,'1');
 assert.ok(result.items.slice(6).every(item=>state.model.editionFor(item.key).epoch==='2'));
 assert.equal(state.requests.at(-1).query.selection??'browse','browse');assert.equal(state.requests.at(-1).query.cursor,null);
 assert.equal(state.requests.at(-1).cache,'no-store');
});

test('a failed homepage Refresh uses the actual public-more retry and retains the visible prefix',async()=>{
 const cards=[article(22000)],state=reading(cards);await homeStart(state.model);await exhaust(state.model);
 const prefix=[...state.model.view().items];state.publish([...cards,article(22001)]);state.failNext();await refreshHome(state.model);
 assert.equal(state.model.view().error,'unavailable');assert.deepEqual(state.model.view().items,prefix);
 const nodes=[],environment={server:state.model.view(),remainingCount:1,NEWS_PAGE_SIZE:20,
  tr:key=>key,make:(tag,className,text)=>({tag,className,text,dataset:{}}),
  document:{createElement:()=>({append:node=>nodes.push(node)})},visible:prefix,controls:{replaceChildren(){}}};
 const footer=section("const streamEnd = document.createElement('div');",'controls.replaceChildren(');
 runInNewContext(footer,environment);
 const retry=nodes.find(node=>node.tag==='button');
 assert.ok(retry);assert.equal(retry.dataset.publicMore,'true');assert.equal(retry.dataset.newsRestart,undefined);
 const action={document:{visibilityState:'visible',body:{dataset:{entryView:'start'}}},newsContinuation:state.model,
  newsSourceScope:'all',newsFilter:'all',newsPeriod:'recent',getLocale:()=> 'ro',contextualCity:null,contextualCountry:'RO',
  newsInteractionRevision:0,required:()=>({querySelectorAll:()=>[]}),renderDiscovery(){},announcement:{textContent:''},tr:key=>key};
 runInNewContext(section('async function showNewsPage(',"required('#discovery').addEventListener('click'")+'\nthis.work=showNewsPage(true);',action);
 await action.work;assert.equal(state.model.view().error,null);assert.equal(state.model.view().items.length,2);
 assert.deepEqual(state.model.view().items.slice(0,1),prefix);assert.equal(state.requests.at(-1).cache,'no-store');
});

test('without a public edition the general feed cannot insert stale editorial selections',()=>{
 const original={key:'article:controlled-original'},visible=[original];
 const environment={categoryBrowsing:false,newsSelection:'browse',newsFilter:'all',newsPeriod:'recent',language:'ro',
  contextualCity:null,contextualCountry:'RO',homeDayWindow:null,now:NOW,currentNewsDayWindow:()=>({date:'2026-11-22'}),
  independentKnowledgeContext:'previous-category',independentKnowledgeSelection:[{card:{id:'stale-independent'}}],
  inlineKnowledgeContext:'previous-category',inlineKnowledgeSelection:[{card:{id:'stale-inline'}}],inlineKnowledgeSeen:new Set(),
  knowledgeCatalogForReading,KNOWLEDGE_CARDS:[{id:'controlled-knowledge',category:'13000000'}],server:{page:null,retainedCount:0,rounds:[],newsExhausted:true},visible,
  selectIndependentKnowledge(){throw Error('All-category reading must not select independent Knowledge');},
  selectInlineKnowledge(){throw Error('A missing edition cannot admit an inline selection');},
  appendEligibleKnowledge(){throw Error('All-category reading must not append Knowledge');},
  generalReadingOrder:new GeneralKnowledgeReadingOrder(),
  inlineReadingOrder:{present(){throw Error('The general feed must not use the named category reading order');}}};
 runInNewContext(section('const independentContext =','for (const entry of readingEntries)')+'\nthis.entries=readingEntries;',environment);
 assert.equal(environment.independentKnowledgeSelection.length,0);assert.equal(environment.inlineKnowledgeSelection.length,0);
 assert.equal(environment.entries.length,1);assert.equal(environment.entries[0].kind,'news');assert.strictEqual(environment.entries[0].item,original);
});

test('all and category switches rebuild picker labels even when the transport and totals stay the same',()=>{
 const block=section('const countsKey =',"required('#home-news-selection').textContent");
 const picker={dataset:{},replaceChildren(...options){this.options=options;}};
 const environment={completeNewsEdition:false,completeNewsEditionLabel:()=> 'Ediția completă',language:'ro',newsSourceScope:'all',newsSelection:'browse',categoryBrowsing:false,server:{page:{}},
  stream:{total:9,counts:{other:0,'13000000':9}},filtersOpen:false,newsFilter:'all',picker,NEWS_CATEGORIES:[{id:'13000000'}],
  tr:key=>key,newsCategoryLabel:()=> 'Science',make:(tag,className,text)=>({tag,className,text})};
 runInNewContext('{'+block+'}',environment);const plainKey=picker.dataset.countsKey;
 assert.equal(picker.options[0].text,'allCategories');assert.equal(picker.options[2].text,'Science');
 environment.categoryBrowsing=true;environment.newsFilter='13000000';runInNewContext('{'+block+'}',environment);
 assert.notEqual(picker.dataset.countsKey,plainKey);assert.equal(picker.options[0].text,'allCategories · 9');
 assert.equal(picker.options[2].text,'Science · 9');
 environment.server.page=null;runInNewContext('{'+block+'}',environment);
 assert.equal(picker.options[2].text,'Science','unknown totals cannot be shown as counts');
 environment.server.page={};runInNewContext('{'+block+'}',environment);
 assert.equal(picker.options[2].text,'Science · 9');
 environment.categoryBrowsing=false;environment.newsFilter='all';runInNewContext('{'+block+'}',environment);
 assert.equal(picker.dataset.countsKey,plainKey);assert.equal(picker.options[2].text,'Science');
});

test('estimated and selected city Home preserve the complete city, national-edition and international sequence across page boundaries in both readers',async()=>{
 const entry=local(3),national=Array.from({length:24},(_,index)=>{
  const sourceUrl='https://hotnews.ro/geo-fixture-'+(33010+index),publisher='HotNews.ro';
  const card={...article(33010+index),id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,publisher,
   title:'Parlamentul aproba proiectul economic in Romania '+index,attribution:'Source: '+publisher+'. Open the original publication.'};
  card.contentHash=hash(cardContent(card));return card;
 });
 const international=Array.from({length:21},(_,index)=>article(33500+index,{category:'03000000'}));
 const tier=item=>item.kind==='local'?'city':sourceEditionCountryCode(item.card)==='RO'?'national':'international';
 // All national and international fixtures share the raw topic "other".
 // Only one can enter each round. The three city reports share one publisher,
 // so each is offered before the eligible wider report in a different round.
 const wider=[...Array.from({length:21},()=>['national','international']).flat(),...Array(3).fill('national')];
 const expected=wider.flatMap((scope,round)=>round<3?['city',scope]:[scope]);
 const allUrls=[...entry.snapshot.articles.map(article=>article.url),...[...national,...international].map(card=>card.sourceUrl)].sort();
 for(const Controller of [NewsContinuation,PublicContinuation]){
  for(const location of ['estimated','selected']){
  const state=reading([...international,...national],Controller,[entry]);
  await homeStart(state.model,{selectedCity:entry.city,location});
  const first=state.model.view();assert.equal(first.error,null);assert.equal(first.items.length,20);
  assert.deepEqual(first.items.map(tier),expected.slice(0,20));assert.ok(first.page.nextCursor);
  assert.deepEqual(first.page.coverage,{local:3,national:24,international:21});
  const firstKeys=first.items.map(item=>item.key);await state.model.next();
  const second=state.model.view();assert.equal(second.error,null);assert.ok(second.page.nextCursor);
  assert.deepEqual(second.items.slice(0,20).map(item=>item.key),firstKeys);
  assert.deepEqual(second.items.map(tier),expected.slice(0,40));
  await exhaust(state.model);const all=state.model.view().items;
  assert.deepEqual(all.map(tier),expected);assert.equal(new Set(all.map(item=>item.key)).size,48);
  assert.deepEqual(all.map(item=>item.card.sourceUrl).sort(),allUrls);assert.equal(state.requests.length,3);
  assert.ok(state.requests.every(({query})=>query.geographicHome===true&&(query.cityConfirmed===true)===(location==='selected')&&query.cityId===entry.city.id));
  assert.equal(new Set(state.requests.map(({query})=>query.cursor)).size,3);
  }
  const country=reading([...international,...national],Controller,[entry]);
  await homeStart(country.model,{countryCode:'RO'});await exhaust(country.model);
  assert.deepEqual(country.model.view().items.map(tier),expected.filter(label=>label!=='city'));
  assert.ok(country.requests.every(({query})=>query.geographicHome===true&&query.cityId===null&&query.cityConfirmed===undefined));
  const unknown=reading(international,Controller);
  await homeStart(unknown.model,{countryCode:null,selectedCity:null});await exhaust(unknown.model);
  assert.ok(unknown.requests.every(({query})=>query.geographicHome===true&&query.cityId===null&&query.countryCode==null));
  assert.deepEqual(unknown.model.view().page.coverage,{local:0,national:0,international:21});
  const sparse=reading(international,Controller);
  await homeStart(sparse.model,{selectedCity:entry.city});await exhaust(sparse.model);
  assert.deepEqual(sparse.model.view().page.coverage,{local:0,national:0,international:21});
  assert.deepEqual(sparse.model.view().items.map(item=>item.card.id).sort(),international.map(item=>item.id).sort());
  const finite=reading([...international,...national],Controller,[entry]);
  await finite.model.start({cityId:entry.city.id,cityConfirmed:true,city:entry.city,countryCode:'RO',language:'ro',filter:'all',geographicHome:true,sourceScope:'all',selection:'nf'});
  const nf=finite.model.view();assert.equal(nf.error,null);assert.ok(nf.items.length>=2);
  assert.deepEqual(nf.items.map(item=>item.key),nf.page.items.map(item=>item.key));
  assert.deepEqual(nf.items.map(tier),['city','national','international'].flatMap(label=>nf.items.filter(item=>tier(item)===label).map(tier)));
 }
});

test('a named category keeps national and international stories in geographic order across pages while other categories stay reachable',async()=>{
 const category='03000000',entry=local(2);
 const national=Array.from({length:23},(_,index)=>{
  const sourceUrl='https://hotnews.ro/geo-category-fixture-'+index,publisher='HotNews.ro';
  const card={...article(38000+index,{category}),title:'Earthquake damages coastal town in Romania '+index,sourceUrl,identity:sourceUrl,id:hash(sourceUrl).slice(0,24),publisher,
   attribution:'Source: '+publisher+'. Open the original publication.'};
  card.contentHash=hash(cardContent(card));return card;
 });
 const international=Array.from({length:22},(_,index)=>article(38100+index,{category}));
 const others=Array.from({length:4},(_,index)=>article(38200+index,{category:'05000000'}));
 for(const Controller of [NewsContinuation,PublicContinuation]){
  const state=reading([...international,...others,...national],Controller,[entry]);
  await homeStart(state.model,{selectedCity:entry.city,filter:category});
  await exhaust(state.model);
  const view=state.model.view();
  assert.equal(view.page.filteredTotal,45);
  const all=reading([...international,...others,...national],Controller,[entry]);
  await homeStart(all.model,{selectedCity:entry.city});await exhaust(all.model);
  assert.deepEqual(view.items.map(item=>item.key),all.model.view().items.filter(item=>item.category===category).map(item=>item.key));
  assert.deepEqual(new Set(view.items.map(item=>item.card.sourceUrl)),new Set([...national,...international].map(card=>card.sourceUrl)));
  assert.equal(state.requests.length,3);
  assert.ok(state.requests.every(({query})=>query.geographicHome&&query.filter===category));
  await homeStart(state.model,{selectedCity:entry.city,filter:'05000000'});
  await exhaust(state.model);
  assert.deepEqual(new Set(state.model.view().items.map(item=>item.card.sourceUrl)),new Set(others.map(card=>card.sourceUrl)));
  const service=new NewsPageService(new CorpusMemoryStore([state.stored]),KEY,()=>NOW+1000);
  const reordered=new Controller(async url=>{
   const query=parseNewsPageRequest(url),page=await service.read(query);
   return Response.json(query.cursor?{...page,items:[...page.items].reverse()}:page);
  },()=>NOW+1000);
  await homeStart(reordered,{selectedCity:entry.city,filter:category});
  const prefix=[...reordered.view().items];
  await reordered.next();
  assert.equal(reordered.view().error,'invalid');
  assert.deepEqual(reordered.view().items,prefix);
 }
});

test('language changes replay exactly the expanded daily reading with new locale-bound cursors and receipts',async()=>{
 const cards=Array.from({length:85},(_,index)=>article(41000+index,{category:Object.keys(CATEGORIES)[index%17]}));
 const state=reading(cards);
 const home={cityId:null,countryCode:'RO',language:'ro',sourceScope:'all',selection:'nf',filter:'all',geographicHome:true,period:'today'};
 await state.model.start(home);
 const intro=state.model.view().items.map(item=>item.key);
 await state.model.expandDailyReading();await state.model.next();
 const expanded=state.model.view(),keys=expanded.items.map(item=>item.key);
 assert.ok(keys.length>=40&&keys.length<cards.length);
 const oldCursors=new Set(state.requests.map(({query})=>query.cursor).filter(Boolean));
 for(const language of ['fr','ro']){
  const before=state.requests.length;
  await state.model.start({...home,language});
  const restored=state.model.view(),requests=state.requests.slice(before);
  assert.equal(restored.error,null);assert.equal(restored.readingId,expanded.readingId);
  assert.deepEqual(restored.items.map(item=>item.key),keys);
  assert.deepEqual(requests.map(({query})=>[query.language,query.selection??'browse']),[[language,'nf'],[language,'browse'],[language,'browse']]);
  assert.equal(requests[0].query.cursor,null);assert.equal(requests[1].query.cursor,null);
  if(language==='fr')assert.ok(!oldCursors.has(requests[2].query.cursor));
  for(const key of keys){
   const receipt=state.model.editionFor(key),sources=state.model.currentSourcesFor(key);
   assert.equal(receipt.language,language);
   assert.equal(receipt.selection??'browse',intro.includes(key)?'nf':'browse');
   assert.equal(sources.edition.language,language);assert.equal(sources.edition.epoch,expanded.page.epoch);
  }
 }
 state.failNext();
 await state.model.start({...home,language:'ja'});
 assert.equal(state.model.view().error,'unavailable');
 await state.model.next(true);
 assert.deepEqual(state.model.view().items.map(item=>item.key),keys);
 assert.ok(keys.every(key=>state.model.editionFor(key).language==='ja'));
 // The newer corpus gets its own finite edition even when the location and date match.
 state.publish([article(49000)]);
 const before=state.requests.length;
 await state.model.start({...home,language:'fr'});
 assert.equal(state.requests.length,before+1);
 assert.equal(state.model.view().page.selection,'nf');assert.equal(state.model.view().items.length,1);
 assert.notEqual(state.model.view().readingId,expanded.readingId);
 await state.model.start({...home,countryCode:'JP',language:'ja'});
 assert.equal(state.model.view().page.countryCode,'JP');assert.equal(state.model.view().page.selection,'nf');
});

test('a late language response cannot overwrite a second switch during expanded replay',async()=>{
 const cards=Array.from({length:62},(_,index)=>article(43000+index,{category:Object.keys(CATEGORIES)[index%17]}));
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW+1000);
 let tellStarted,release;const started=new Promise(resolve=>{tellStarted=resolve;}),waiting=new Promise(resolve=>{release=resolve;});
 const model=new NewsContinuation(async url=>{
  const query=parseNewsPageRequest(url);
  if(query.language==='fr'&&query.selection!=='nf'){tellStarted();await waiting;}
  return Response.json(await service.read(query));
 },()=>NOW+1000);
 const context={cityId:null,countryCode:'RO',language:'ro',sourceScope:'all',selection:'nf',filter:'all',geographicHome:true,period:'today'};
 await model.start(context);await model.expandDailyReading();await model.next();
 const original=model.view(),keys=original.items.map(item=>item.key);
 const french=model.start({...context,language:'fr'});await started;
 await model.start({...context,language:'ja'});release();await french;
 const result=model.view();
 assert.equal(result.error,null);assert.equal(result.readingId,original.readingId);
 assert.deepEqual(result.items.map(item=>item.key),keys);
 assert.ok(keys.every(key=>model.editionFor(key).language==='ja'));
});

test('a shorter same-revision collection cannot silently complete a language replay, and a corrected retry restores it',async()=>{
 const cards=Array.from({length:80},(_,i)=>article(13000+i));
 const service=items=>new NewsPageService(new CorpusMemoryStore([epoch(items)]),KEY,()=>NOW+1000);
 const full=service(cards);let translated=full;
 const model=new NewsContinuation(async url=>{
  const query=parseNewsPageRequest(url);
  return Response.json(await (query.language==='ro'?full:translated).read(query));
 },()=>NOW+1000);
 const context={cityId:null,countryCode:'RO',language:'ro',sourceScope:'all',selection:'nf',filter:'all',geographicHome:true,period:'today'};
 await model.start(context);await model.expandDailyReading();await model.next();
 const old=model.view(),keys=old.items.map(item=>item.key);
 const prefix=new Set(old.items.slice(0,20).map(item=>item.card.id));
 translated=service(cards.filter(item=>prefix.has(item.id)));
 await model.start({...context,language:'fr'});
 const failed=model.view();assert.equal(failed.error,'invalid');assert.equal(failed.newsExhausted,false);
 assert.equal(failed.manualContinuation,true);assert.equal(failed.canContinue,true);
 assert.equal(failed.page.selection,'nf');assert.equal(failed.page.language,'fr');assert.notEqual(failed.readingId,old.readingId);
 translated=full;await model.next(true);
 const restored=model.view();assert.equal(restored.error,null);assert.deepEqual(restored.items.map(item=>item.key),keys);
 assert.ok(keys.every(key=>model.editionFor(key).language==='fr'));
});

test('a malformed or wrongly signed daily start receipt never authorizes silent replacement by a fresh edition',async()=>{
 const cards=[article(27701),article(27702)],store=new CorpusMemoryStore([epoch(cards)]);
 const service=new NewsPageService(store,KEY,()=>NOW+1000);
 for(const fault of ['malformed','bad-signature','ignored']){
  store.latest='1';const requests=[];
  const model=new NewsContinuation(async url=>{
   const query=parseNewsPageRequest(url);requests.push(query);
   if(query.selection==='nf'){
    let token;const page=await service.read(query,false,value=>{token=value;});
    assert.ok(token);
    const changed=token.slice(0,-1)+(token.at(-1)==='A'?'B':'A');
    const header=fault==='malformed'?'invalid token':fault==='bad-signature'?changed:token;
    return Response.json(page,{headers:{'X-DLKT-After-Daily-Cursor':header}});
   }
   try{return Response.json(await service.read(fault==='ignored'?{...query,cursor:null}:query));}
   catch(error){assert.equal(error.code,'NEWS_CURSOR_INVALID');return Response.json({error:error.code},{status:400});}
  },()=>NOW+1000);
  await model.start({cityId:null,countryCode:null,language:'en',filter:'all',sourceScope:'all',selection:'nf',geographicHome:true,period:'today'});
  if(fault==='malformed'){assert.equal(model.view().error,'invalid');assert.equal(model.view().page,null);continue;}
  const opening=model.view().items;
  const newer=epoch([...cards,article(27703)],[],{id:'2',revision:2});store.epochs.set('2',newer);store.latest='2';
  await model.expandDailyReading();
  assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,opening);
  assert.equal(model.view().page.epoch,'1');assert.equal(requests.length,2);
 }
});


test('rolling homepage replays the loaded prefix across language changes and starts fresh for a new edition',async()=>{
 const cards=Array.from({length:85},(_,i)=>article(51000+i,{category:Object.keys(CATEGORIES)[i%17]}));
 const city=findCity('683506');
 for(const Controller of [NewsContinuation,PublicContinuation]){
  const state=reading(cards,Controller),home={complete:false,period:'recent',selectedCity:city};
  await homeStart(state.model,home);
  await state.model.next();await state.model.next();
  const original=state.model.view(),keys=original.items.map(item=>item.key);
  assert.equal(original.error,null);assert.ok(keys.length>20&&keys.length<cards.length);
  const links=original.items.map(item=>item.card.sourceUrl);
  const oldCursors=new Set(state.requests.map(({query})=>query.cursor).filter(Boolean));
  for(const language of ['fr','ro']){
   const before=state.requests.length;
   await homeStart(state.model,{...home,language});
   const restored=state.model.view(),requests=state.requests.slice(before);
   assert.equal(restored.error,null);assert.equal(restored.readingId,original.readingId);
   assert.deepEqual(restored.items.map(item=>item.key),keys);
   assert.deepEqual(restored.items.map(item=>item.card.sourceUrl),links);
   assert.ok(requests.length>1&&requests.every(({query})=>query.language===language&&query.cityId===city.id&&query.period==='recent'&&(query.selection??'browse')==='browse'));
   assert.equal(requests[0].query.cursor,null);
   if(language==='fr')assert.ok(requests.slice(1).every(({query})=>!oldCursors.has(query.cursor)));
   assert.ok(keys.every(key=>state.model.editionFor(key).language===language&&state.model.currentSourcesFor(key).edition.language===language));
  }
  state.publish([article(51999)]);
  await homeStart(state.model,{...home,language:'fr'});
  const fresh=state.model.view();
  assert.equal(fresh.error,null);assert.equal(fresh.items.length,1);assert.notEqual(fresh.readingId,original.readingId);
  assert.notEqual(fresh.page.revision,original.page.revision);
  await homeStart(state.model,{...home,selectedCity:findCity('1850147'),countryCode:'JP',language:'ja'});
  assert.equal(state.model.view().page.countryCode,'JP');
  assert.equal(state.model.view().page.language,'ja');
 }
});
