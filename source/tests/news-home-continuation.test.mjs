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
import {pageItemEventTier} from '../.build/src/iceo/news-event-geography.js';
import {sourceEditionCountryCode} from '../.build/src/iceo/news-sources.js';
import {NOW,article,local,hash,epoch,CorpusMemoryStore,CATEGORIES} from './fixtures/news-corpus.mjs';

const KEY='test-only-home-continuation-writer-123456789012345678901234567890';
const browser=readFileSync('.build/src/iceo/browser.js','utf8');
function section(start,end){
 const first=browser.indexOf(start),last=browser.indexOf(end,first);
 assert.ok(first>=0&&last>first,'the regression executes the actual compiled browser block');
 return browser.slice(first,last);
}
const expiryGuard=section('function discardExpiredDegradedRead()','function setDegradedReadDeadline(');
const selection=section('function renderDiscovery()','clearTimeout(discoveryExpiry)').replace(/^function renderDiscovery\(\)\s*\{/u,'');
const startReading=section('void newsContinuation.start({','const server = newsContinuation.view()');
function homeStart(model,{filter='all',language='ro',countryCode='RO',restart=false,selectedCity=null,location='selected',complete=true,period='recent'}={}){
 let work;
 const environment={degradedReadExpiresAt:null,completeNewsEdition:complete,contextualNeighborhood:undefined,newsFilter:filter,newsSourceScope:'all',language,newsPeriod:period,contextualCity:selectedCity,contextualLocation:selectedCity?location:'unknown',
  context:{countryCode},restartNewsEdition:restart,applyPublicUpdate:restart,
  newsContinuation:{start(context,renew){work=model.start(context,renew);}}};
 runInNewContext(expiryGuard+selection+startReading,environment);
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
 const environment={newsContinuation:model,restartNewsEdition:false,applyPublicUpdate:false,contextualCity:null,contextualLocalState:'loaded',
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
 assert.equal(first.page.total,cards.length);assert.ok(first.page.nextCursor);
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
   title:'Parlamentul din Romania aproba proiectul de lege economic: comunicat '+index,attribution:'Source: '+publisher+'. Open the original publication.'};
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
  const card={...article(38000+index,{category}),title:'Earthquake damages coastal town in Romania: bulletin '+index,sourceUrl,identity:sourceUrl,id:hash(sourceUrl).slice(0,24),publisher,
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
  const provenNational=view.items.filter(item=>pageItemEventTier(item,entry.city,'RO')==='national');
  assert.deepEqual(new Set(provenNational.map(item=>item.card.id)),new Set(national.map(card=>card.id)),'all intended national originals establish the national tier independently of the publisher');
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


test('trusted scroll re-arms after explicit page2 renewal and reaches 520 distinct real-service fixture events',async()=>{
 const city=findCity('683506');assert.ok(city);
 const cards=Array.from({length:520},(_,i)=>article(61000+i,{category:Object.keys(CATEGORIES)[i%17]}));
 const initial=epoch(cards),store=new CorpusMemoryStore([initial]),requests=[];
 let revision=1,expireNext=false,rollovers=0;
 const service=new NewsPageService(store,KEY,()=>NOW+1000);
 const model=new NewsContinuation(async(url,init)=>{
  const query=parseNewsPageRequest(url);requests.push({query,url,cache:init.cache});
  if(expireNext&&query.cursor!==null){
   expireNext=false;rollovers++;revision++;
   const renewed=epoch(cards,[],{id:String(revision),revision});store.epochs.set(renewed.epoch,renewed);store.latest=renewed.epoch;
   return Response.json({error:'NEWS_EDITION_EXPIRED'},{status:410});
  }
  return Response.json(await service.read(query));
 },()=>NOW+1000);
 const selected={complete:false,period:'recent',selectedCity:city};
 await homeStart(model,selected);
 const action=section('async function showNewsPage(',"required('#discovery').addEventListener('click'");
 const wiring=section("const sentinel = controls.querySelector('#home-more-button');",'// Edition generation');
 const env={document:{visibilityState:'visible',body:{dataset:{entryView:'start'}}},newsContinuation:model,
  required:()=>({querySelectorAll:()=>[],dataset:{}}),getLocale:()=> 'ro',
  newsSourceScope:'all',newsFilter:'all',newsPeriod:'recent',contextualCity:city,contextualCountry:'RO',
  newsInteractionRevision:0,renderDiscovery(){},announcement:{set textContent(value){throw Error('automatic reading cannot focus');}},tr:key=>key};
 runInNewContext(action+'\nthis.advance=showNewsPage;',env);
 let actions=0,duplicateOnly=0,explicitRenewals=0;const triggered=new Set();
 while(model.view().items.length<520&&actions<40){
  const before=model.view(),prior=before.items.map(item=>item.key),calls=requests.length;
  for(const threshold of [100,260])if(before.items.length>=threshold&&!triggered.has(threshold)){expireNext=true;triggered.add(threshold);}
  const refusedPlan=expireNext;
  let callback=null,work=null;
  runInNewContext(wiring,{controls:{querySelector:()=>({})},server:before,stopNewsObserver:null,target:env.required(),newsInteractionRevision:env.newsInteractionRevision,
    restoreNewsContinuationBoundary(){throw Error('this fixture keeps the real continuation boundary visible');},
    observeNewsStream(_sentinel,next,restoreBoundary){assert.equal(typeof restoreBoundary,'function');callback=next;return()=>{};},showNewsPage(focus){assert.equal(focus,false);work=env.advance(false);}});
  assert.equal(typeof callback,'function','a live cursor must rearm automatic scroll even after duplicate-only scan');
  callback();await work;actions++;
  let after=model.view();
  assert.ok(requests.length>calls&&requests.length-calls<=3,'each fresh reader gesture has the existing three-request budget');
  assert.ok(requests.slice(calls).every(({query})=>query.cursor!==null),'automatic reading cannot request a replacement head');
  assert.deepEqual(after.items.slice(0,prior.length).map(item=>item.key),prior);
  if(refusedPlan){
   assert.equal(after.error,'expired');assert.equal(requests.length-calls,1,'page2 stops at the refused plan instead of replaying its head');
   assert.equal(after.items.length,prior.length);
   const renewalCalls=requests.length;
   // Only this explicit reader action negotiates a fresh plan, retaining all original item objects.
   await homeStart(model,{...selected,restart:true});actions++;explicitRenewals++;
   assert.ok(requests.length>renewalCalls&&requests.length-renewalCalls<=3,'explicit renewal also keeps the three-request bound');
   assert.equal(requests[renewalCalls].query.cursor,null);
   assert.equal(new URL(requests[renewalCalls].url,'https://controlled.invalid').searchParams.get('renew'),'1');
   assert.ok(requests.slice(renewalCalls+1).every(({query})=>query.cursor!==null));
   after=model.view();assert.deepEqual(after.items.slice(0,prior.length).map(item=>item.key),prior);
  }
  assert.equal(after.error,null);
  if(after.items.length===prior.length){assert.equal(after.manualContinuation,true);duplicateOnly++;}
 }
 const final=model.view();
 assert.equal(rollovers,2);assert.equal(explicitRenewals,2);assert.ok(duplicateOnly>0,'the regression must cross the former manual-only stop');
 assert.ok(actions<=40,'520 distinct events remain reachable within the native action limit, including explicit renewals');
 assert.equal(final.items.length,520);assert.equal(new Set(final.items.map(item=>item.key)).size,520);
 assert.deepEqual(new Set(final.items.map(item=>item.card.sourceUrl)),new Set(cards.map(card=>card.sourceUrl)));
 assert.equal(final.page.nextCursor,null);assert.equal(final.newsExhausted,true);
 assert.equal(requests.filter(({query})=>query.cursor===null).length,1+explicitRenewals,'initial load and explicit actions are the only head requests');
 assert.ok(requests.every(({query,url})=>query.positionLease===true&&new URL(url,'https://controlled.invalid').searchParams.get('readingFields')==='4'
  &&query.cityId===city.id&&query.countryCode==='RO'&&query.language==='ro'&&query.period==='recent'&&query.geographicHome===true));
});

test('the existing user refresh action reloads an incompatible empty reader once without starting a second edition',async()=>{
 const {NEWS_GEOGRAPHIC_GENERATION:gen,NEWS_GENERATION_HEADER:header}=await import('../.build/src/iceo/news-page-contracts.js');
 const model=new PublicContinuation(async()=>Response.json({invalid:true},{headers:{[header]:String(gen+1)}}),()=>NOW);
 await homeStart(model);
 assert.equal(model.view().error,'invalid');
 assert.equal(model.needsReaderUpdate,true);
 let navigations=0;
 const env={newsContinuation:model,window:{location:{reload(){navigations++;}}},renderDiscovery(){assert.fail('two paths for one refresh');}};
 const refresh=section('function refreshNewsEdition()','async function showNewsPage(');
 runInNewContext(refresh+'\nrefreshNewsEdition();',env);
 assert.equal(navigations,1);
});
