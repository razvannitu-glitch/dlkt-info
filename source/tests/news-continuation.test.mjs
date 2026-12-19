import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
import {NewsContinuation,continuationItems} from '../.build/src/iceo/news-continuation.js';
import {NEWS_MAX_RESPONSE_BYTES,NEWS_RESOLUTION_VERSION,validNewsPage,validGeographicResolutionDiversity,newsCitationKeys,newsReadingRevision,newsEditionExpiry} from '../.build/src/iceo/news-page-contracts.js';
import {NEWS_CATEGORIES} from '../.build/src/iceo/news-taxonomy.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {findCity} from '../.build/src/local/cities.js';
import {newsDayWindow} from '../.build/src/iceo/news-day.js';
import {LOCALES,t} from '../.build/src/i18n/locale.js';
import {syntheticNF} from './fixtures/news-corpus.mjs';
const now=Date.parse('2026-11-22T20:00:00.000Z'),iso=new Date(now).toISOString();
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const context={language:'en',cityId:null,filter:'all'};
const cursor=n=>'page'+n+'.'+'a'.repeat(43);
function item(index){
 const url='https://www.theguardian.com/business/2026/nov/22/company-'+index;
 const card={identity:url,title:'Company '+index+' reports annual profits',sourceUrl:url,date:new Date(now-60000).toISOString(),dateLabel:'Published',
  publisher:'The Guardian',deadline:null,version:null,id:hash(url).slice(0,24),topic:'business',kind:'publication',sourceIds:['news-business'],
  observedAt:iso,contentHash:'',boundary:'Publisher reporting.',attribution:'Source: The Guardian.',sourceState:'verified'};
 card.contentHash=hash(cardContent(card));
 return syntheticNF({kind:'global',key:'article:'+card.id,category:'04000000',card});
}
function page(offset=0,total=60,overrides={}){
 const counts=Object.fromEntries(['other',...NEWS_CATEGORIES.map(c=>c.id)].map(id=>[id,id==='04000000'?total:0]));
 return {version:'dlkt-news-page-5',epoch:'101',revision:3,generatedAt:iso,startedAt:iso,expiresAt:new Date(now+900000).toISOString(),
  language:'en',cityId:null,countryCode:null,period:'recent',day:null,coverage:{national:0,local:0,international:total},filter:'all',items:Array.from({length:Math.min(20,total-offset)},(_,i)=>item(offset+i)),total,articleTotal:total,filteredTotal:total,counts,
  nextCursor:offset+20<total?cursor(offset+20):null,...overrides};
}
/** The compiled homepage negotiates page2; its controlled response must carry every position receipt. */
function homepagePage(value,offset=0){
 const result={...value,editionExpiresAt:value.expiresAt,positionLease:true,resolution:{
  version:NEWS_RESOLUTION_VERSION,from:offset,to:offset+value.items.length,checkedAt:value.startedAt,
  entries:value.items.map((item,index)=>({position:offset+index,editionPosition:offset+index,key:item.key,
   storyKey:item.story?.key??'story:'+hash(item.key),primaryCategory:item.category??'other',categories:[item.category??'other'],
   scope:'international',citationKeys:newsCitationKeys([item]),sources:[{kind:item.kind,id:item.card.id,revision:newsReadingRevision(item)}],
   sourceReferencesCursor:cursor('reference-'+value.epoch+'-'+(offset+index)),outcome:'delivered',itemKey:item.key})),
 }};
 assert.equal(validNewsPage(result,Date.parse(value.startedAt),value.cityId?findCity(value.cityId):undefined),true,
  'the controlled homepage response satisfies the actual page2 contract');
 return result;
}
test('reading language selects a whole same-story report without changing the reading key or geographic tier',()=>{
 const first=item(17),second=item(18);
 const translatedEdition={...second.card,publisher:'France 24',sourceUrl:'https://www.france24.com/fr/economie/20261122-societe',
  title:'La societe publie ses resultats annuels',summary:'Les ventes annuelles ont progresse.',date:new Date(now-300000).toISOString()};
 const grouped={...first,story:{key:'story:'+hash('same-company-event'),basis:'shared-event',
  related:[{kind:'global',card:translatedEdition}],sourceTotal:2,nextSourcesCursor:null}};
 const originals=JSON.stringify(grouped);
 const [french]=continuationItems([grouped],now,{language:'fr',countryCode:'RO'});
 assert.equal(french.key,first.key);
 assert.equal(french.view.card,translatedEdition);
 assert.equal(french.url,translatedEdition.sourceUrl);
 assert.equal(french.publisher,translatedEdition.publisher);
 assert.equal(french.publishedAt,translatedEdition.date);
 assert.deepEqual(french.view.related.map(card=>card.id),[first.card.id]);
 for(const countryCode of ['GB','FR']){
  const [native]=continuationItems([grouped],now,{language:'fr',countryCode});
  assert.equal(native.key,first.key);assert.equal(native.view.card,translatedEdition);
  const weaker={...grouped,story:{...grouped.story,basis:'matching-headlines'}};
  assert.equal(continuationItems([weaker],now,{language:'fr',countryCode})[0].view.card,first.card);
 }
 for(const [language,countryCode] of [['en','RO'],['it','RO']]){
  const [other]=continuationItems([grouped],now,{language,countryCode});
  assert.equal(other.view.card,first.card);
 }
 assert.equal(JSON.stringify(grouped),originals);
});
const response=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
test('a current geographic page2 rejects repeat category, topic and publisher in the same round',()=>{
 const valid=homepagePage(page(0,2,{sourceScope:'all',geographicPackages:{local:[],national:[],international:[1,1]}}));
 assert.equal(validNewsPage({...valid,geographicPackages:{local:[],national:[],international:[2]}},now),false);
 const packages={local:[1],national:[1],international:[1,1]};
 const left={...valid.resolution.entries[0],scope:'local'};
 const right={...valid.resolution.entries[1],scope:'international',editionPosition:2,primaryCategory:'07000000',
  citationKeys:['publisher:bbc','topic:health']};
 assert.equal(validGeographicResolutionDiversity([left,right],packages),true,'filtered gaps retain original geographic slots');
 for(const conflicting of [
  {...right,primaryCategory:left.primaryCategory},
  {...right,citationKeys:['publisher:bbc','topic:business','topic:health']},
  {...right,citationKeys:['publisher:bbc','publisher:the guardian','topic:health']},
 ]){
  assert.equal(validGeographicResolutionDiversity([left,conflicting],packages),false,'each key is independently reserved across all scopes');
  assert.equal(validGeographicResolutionDiversity([left,{...conflicting,editionPosition:3}],packages),true,'the next declared round releases those keys');
  assert.equal(validGeographicResolutionDiversity([{...left,outcome:'unavailable'},conflicting],packages),false,
   'an unavailable historical position still reserves its declared round keys');
 }
});
test('page2 continuation rejects a diversity violation crossing the page boundary and retains the exact accepted prefix',async()=>{
 const selected={...context,sourceScope:'all',geographicHome:true,pageLease:true,positionLease:true};
 const packages={local:[],national:[],international:[...Array(19).fill(1),2,...Array(19).fill(1)]};
 const first=homepagePage(page(0,40,{sourceScope:'all',geographicPackages:packages}));
 const second=homepagePage(page(20,40,{sourceScope:'all',geographicPackages:packages}),20);
 let calls=0;
 const model=new NewsContinuation(async()=>response(calls++===0?first:second),()=>now);
 await model.start(selected);const prefix=model.view();assert.equal(prefix.error,null);assert.equal(prefix.items.length,20);
 await model.next(true);
 assert.equal(model.view().error,'invalid');
 assert.deepEqual(model.view().items,prefix.items);
 assert.equal(model.view().activeResolvedCount,20);
 assert.equal(model.view().page,prefix.page);
 assert.equal(calls,2);
});
test('all 30 presentation locales retain the original page2 order, citation ledger and transport cursor',async()=>{
 const selected={...context,language:'ro',sourceScope:'all',geographicHome:true,pageLease:true,positionLease:true};
 const packages={local:[],national:[],international:Array.from({length:60},()=>1)},requests=[];
 const model=new NewsContinuation(async url=>{
  const query=new URL(url,'https://www.dlkt.info').searchParams;requests.push(query);
  const offset=query.get('cursor')===cursor(20)?20:query.get('cursor')===cursor(40)?40:0;
  return response(homepagePage(page(offset,60,{language:query.get('lang'),sourceScope:'all',geographicPackages:packages}),offset));
 },()=>now);
 await model.start(selected);await model.next(true);
 const prefix=model.view();assert.equal(prefix.items.length,40);
 assert.equal(LOCALES.length,30);
 for(const {code:language} of LOCALES){
  await model.start({...selected,language});
  const after=model.view();
  assert.equal(after.error,null,language);
  assert.equal(after.readingId,prefix.readingId,language);
  assert.deepEqual(after.items,prefix.items,language);
  assert.equal(after.activeResolvedCount,prefix.activeResolvedCount,language);
  assert.equal(after.page,prefix.page,language);
  assert.equal(requests.length,2,language);
 }
 await model.next(true);
 assert.equal(model.view().error,null);
 assert.equal(model.view().activeResolvedCount,60);
 assert.deepEqual(model.view().items.slice(0,40),prefix.items);
 assert.deepEqual(requests.map(query=>query.get('lang')),['ro','ro','ro']);
 assert.equal(requests[2].get('cursor'),cursor(40));
});
test('receiver-sensitive browser fetch is called without binding the news controller',async()=>{
 const requests=[],receivers=[];
 const fetcher=async function(url,init){
  receivers.push(this);
  if(this!==undefined&&this!==globalThis)throw new TypeError('Illegal invocation');
  requests.push({url,init});return response(page((requests.length-1)*20,40));
 };
 const model=new NewsContinuation(fetcher,()=>now);
 await model.start(context);
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,20);
 const prefix=[...model.view().items];
 await model.next();
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,40);
 assert.deepEqual(model.view().items.slice(0,20),prefix);
 assert.equal(requests.length,2);assert.deepEqual(receivers,[undefined,undefined]);
 assert.equal(new URL(requests[1].url,'https://www.dlkt.info').searchParams.get('cursor'),cursor(20));
 assert.equal(requests.every(request=>request.init.method==='GET'&&request.init.credentials==='omit'),true);
 assert.deepEqual(requests.map(request=>request.init.cache),['default','no-store']);
});
test('three server pages preserve the exact prefix and fetch continuation only on demand',async()=>{
 const requests=[];const model=new NewsContinuation(async(url,init)=>{requests.push({url,init});return response(page((requests.length-1)*20));},()=>now);
 await model.start(context);const first=[...model.view().items];
 assert.equal(first.length,20);assert.equal(requests.length,1);
 await model.start(context);assert.equal(requests.length,1);
 await model.next();assert.deepEqual(model.view().items.slice(0,20),first);
 await model.next();assert.equal(model.view().items.length,60);assert.equal(model.view().error,null);
 assert.deepEqual(continuationItems(model.view().items,now).map(v=>v.key),model.view().items.map(v=>v.key));
 assert.equal(new URL(requests[1].url,'https://www.dlkt.info').searchParams.get('cursor'),cursor(20));
 assert.equal(new URL(requests[1].url,'https://www.dlkt.info').searchParams.get('lang'),'en');
 for(const entry of requests)assert.equal(new URL(entry.url,'https://www.dlkt.info').searchParams.get('readingFields'),'4','initial editions and their continuations negotiate the same wire format');
 assert.equal(requests.every(r=>r.init.credentials==='omit'),true);
 await model.next();assert.equal(requests.length,3);
});
test('all-source RO to EN to RO preserves the exact two-page reading and original continuation during corpus renewal',async()=>{
 const selected={...context,language:'ro',sourceScope:'all',geographicHome:true,pageLease:true};
 const packages={local:[],national:[],international:Array.from({length:60},()=>1)},requests=[];
 const model=new NewsContinuation(async url=>{
  const query=new URL(url,'https://www.dlkt.info').searchParams;requests.push(query);
  const next=query.get('cursor'),offset=next===cursor(20)?20:next===cursor(40)?40:0;
  const renewed=requests.length>1&&next===null;
  return response(page(offset,60,{language:query.get('lang'),sourceScope:'all',geographicPackages:packages,
   ...(renewed?{epoch:'102',revision:4,items:Array.from({length:20},(_,i)=>item(100+i))}:{})}));
 },()=>now);
 await model.start(selected);await model.next(true);
 const before=model.view(),keys=before.items.map(item=>item.key),urls=before.items.map(item=>item.card.sourceUrl);
 assert.equal(before.items.length,40);
 for(const language of ['en','ro']){
  await model.start({...selected,language});
  const after=model.view();
  assert.equal(requests.length,2,'a display-language change cannot request a different first-page corpus');
  assert.equal(after.page,before.page);assert.equal(after.readingId,before.readingId);
  assert.deepEqual(after.items.map(item=>item.key),keys);assert.deepEqual(after.items.map(item=>item.card.sourceUrl),urls);
 }
 await model.start({...selected,language:'en'});await model.next(true);
 assert.equal(requests.length,3);assert.equal(requests[2].get('cursor'),cursor(40));
 assert.deepEqual(requests.map(query=>query.get('lang')),['ro','ro','ro'],'signed source transport keeps its original locale');
 assert.equal(model.view().items.length,60);assert.equal(model.view().error,null);
 assert.deepEqual(model.view().items.slice(0,40).map(item=>item.key),keys);
});
test('a pending all-source page survives a presentation-locale change with its original response binding',async()=>{
 const selected={...context,language:'ro',sourceScope:'all'},requests=[];let release;
 const model=new NewsContinuation((url,options)=>{
  const query=new URL(url,'https://www.dlkt.info').searchParams;requests.push({query,signal:options.signal});
  const result=response(page(query.has('cursor')?20:0,40,{language:query.get('lang'),sourceScope:'all'}));
  return requests.length===2?new Promise(resolve=>{release=()=>resolve(result);}):Promise.resolve(result);
 },()=>now);
 await model.start(selected);const before=model.view(),continuing=model.next();
 const switched=model.start({...selected,language:'en'}),aborted=requests[1].signal.aborted;
 release();await Promise.all([continuing,switched]);
 assert.equal(aborted,false);assert.equal(requests.length,2);
 assert.equal(model.view().items.length,40);assert.equal(model.view().readingId,before.readingId);
 assert.equal(model.view().page.language,'ro');assert.equal(model.view().error,null);
 assert.deepEqual(model.view().items.slice(0,20),before.items);
});
test('a network failure keeps the page and retries the same cursor without duplicates',async()=>{
 const requests=[];const model=new NewsContinuation(async url=>{
  requests.push(url);if(requests.length===2)return new Response('',{status:503});
  return response(page(requests.length===1?0:20,40));
 },()=>now);
 await model.start(context);const prefix=[...model.view().items];await model.next();
 assert.equal(model.view().error,'unavailable');assert.deepEqual(model.view().items,prefix);
 await model.next();assert.equal(model.view().error,null);assert.equal(model.view().items.length,40);
 assert.equal(requests[1],requests[2]);assert.deepEqual(model.view().items.slice(0,20),prefix);
});
test('context changes and explicit restarts cancel old requests and ignore their late responses',async()=>{
 const jobs=[];const model=new NewsContinuation((url,init)=>new Promise(resolve=>jobs.push({url,signal:init.signal,resolve})),()=>now);
 const first=model.start(context);const changed=model.start({language:'ro',cityId:null,filter:'all'});
 assert.equal(jobs[0].signal.aborted,true);
 jobs[1].resolve(response(page(0,0,{language:'ro'})));await changed;
 jobs[0].resolve(response(page()));await first;
 assert.equal(model.view().page.language,'ro');assert.equal(model.view().items.length,0);
 const started=model.start(context);assert.equal(jobs.length,3);
 const restarted=model.start(context,true);assert.equal(jobs[2].signal.aborted,true);assert.equal(jobs.length,4);
 jobs[3].resolve(response(page(0,20,{epoch:'102',revision:4})));await restarted;
 jobs[2].resolve(response(page()));await started;
 assert.equal(model.view().page.epoch,'102');assert.equal(model.view().items.length,20);
});
test('an expired cursor preserves the displayed edition until an explicit restart',async()=>{
 let calls=0;const model=new NewsContinuation(async()=>{calls++;return calls===2?new Response('',{status:410}):response(page(0,calls>=3?20:60));},()=>now);
 await model.start(context);const prefix=[...model.view().items];await model.next();assert.equal(model.view().error,'expired');
 await model.next();assert.equal(calls,2);assert.deepEqual(model.view().items,prefix);
 await model.start(context,true);assert.equal(calls,3);assert.equal(model.view().error,null);assert.deepEqual(model.view().items,prefix);assert.equal(model.view().activeReceivedCount,20);
});
test('a lease expiring between the response checks follows the existing bounded recovery path',async()=>{
 const expiry=now+1000,expiresAt=new Date(expiry).toISOString();
 for(const allowRecovery of [true,false]){
  const requests=[];let boundaryReads=0;
  const renewed={epoch:'102',revision:4,startedAt:new Date(expiry).toISOString()};
  const model=new NewsContinuation(async url=>{
   requests.push(new URL(url,'https://www.dlkt.info'));
   if(requests.length===1)return response(page(0,40,{expiresAt}));
   if(requests.length===2)return response(page(20,40,{expiresAt}));
   return response(page(requests.length===3?0:20,40,renewed));
  },()=>requests.length<2?now:++boundaryReads===1?expiry-1:expiry);
  await model.start(context);
  const prefix=[...model.view().items];assert.equal(prefix.length,20);
  await model.next(allowRecovery);
  assert.deepEqual(model.view().items.slice(0,20),prefix);
  if(!allowRecovery){
   assert.equal(model.view().error,'expired');assert.equal(requests.length,2);
   assert.equal(model.view().items.length,20);continue;
  }
  assert.equal(model.view().error,null);
  assert.equal(model.view().page.epoch,'102');
  assert.equal(requests.length,4,'one bounded three-request continuation');
  assert.equal(requests[1].searchParams.get('cursor'),cursor(20));
  assert.equal(requests[2].searchParams.has('cursor'),false);
  assert.equal(requests[3].searchParams.get('cursor'),cursor(20));
  assert.equal(model.view().items.length,40);
  assert.equal(new Set(model.view().items.map(item=>item.key)).size,40);
 }
});
test('mixed editions, changed context and duplicate pages fail closed without discarding the prefix',async()=>{
 for(const bad of [page(20,60,{epoch:'102'}),page(20,60,{startedAt:new Date(now+1000).toISOString()}),
   page(20,60,{filter:'04000000'}),page(0,60,{nextCursor:cursor(40)})]){
  let calls=0;const model=new NewsContinuation(async()=>response(calls++===0?page():bad),()=>now);
  await model.start(context);const prefix=[...model.view().items];await model.next();
  assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,prefix);
 }
});
test('oversized and private-field responses are rejected before any card is rendered',async()=>{
 const oversized=new Response(JSON.stringify(page()),{headers:{'content-type':'application/json','content-length':String(NEWS_MAX_RESPONSE_BYTES+1)}});
 const body=oversized.body;assert.ok(body);
 let readerCalls=0;const getReader=body.getReader.bind(body);
 body.getReader=(...args)=>{readerCalls++;return getReader(...args);};
 for(const result of [oversized,response({...page(),writerKey:'private'})]){
  const model=new NewsContinuation(async()=>result,()=>now);await model.start(context);
  assert.equal(model.view().error,'invalid');assert.equal(model.view().items.length,0);
 }
 assert.equal(readerCalls,0,'an oversized declared length is rejected before acquiring a body reader');
 assert.equal(oversized.bodyUsed,false);
});

test('a country change starts a new edition and cannot reuse country coverage or a previous cursor',async()=>{
 const london=findCity('2643743'),torino=findCity('3165524');assert.ok(london);assert.ok(torino);
 const requests=[];const model=new NewsContinuation(async url=>{
  requests.push(new URL(url,'https://www.dlkt.info'));
  const city=requests.at(-1).searchParams.get('city');
  return response(page(0,20,{cityId:city,countryCode:city===london.id?'GB':'IT',coverage:{national:city===london.id?20:0,local:0,international:city===london.id?0:20}}));
 },()=>now);
 await model.start({...context,cityId:london.id,city:london});
 assert.equal(model.view().error,null);assert.equal(model.view().page.coverage.national,20);
 await model.start({...context,cityId:torino.id,city:torino});
 assert.equal(model.view().error,null);assert.equal(model.view().page.countryCode,'IT');
 assert.equal(model.view().page.coverage.national,0);assert.equal(requests.length,2);
 assert.equal(requests[1].searchParams.has('cursor'),false);
});
test('country and full-edition coverage are immutable across continuation pages',async()=>{
 const london=findCity('2643743');assert.ok(london);
 const valid=offset=>page(offset,40,{cityId:london.id,countryCode:'GB',coverage:{national:40,local:0,international:0}});
 for(const bad of [
  {...valid(20),countryCode:'US'},
  {...valid(20),coverage:{national:20,local:0,international:20}}
 ]){
  let calls=0;const model=new NewsContinuation(async()=>response(calls++===0?valid(0):bad),()=>now);
  await model.start({...context,cityId:london.id,city:london});const prefix=[...model.view().items];
  assert.equal(model.view().error,null);await model.next();
  assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,prefix);
 }
 const noCity=new NewsContinuation(async()=>response(valid(0)),()=>now);
 await noCity.start({...context,cityId:london.id});assert.equal(noCity.view().error,'invalid');
});

test('Today and Recent are separate contexts; changing period cancels the old request and resets the cursor',async()=>{
 const jobs=[];const model=new NewsContinuation((url,init)=>new Promise(resolve=>jobs.push({url,signal:init.signal,resolve})),()=>now);
 const today={...context,period:'today'},day=newsDayWindow(now);
 const pending=model.start(today);assert.equal(new URL(jobs[0].url,'https://www.dlkt.info').searchParams.get('period'),'today');
 const changed=model.start({...context,period:'recent'});assert.equal(jobs[0].signal.aborted,true);
 assert.equal(new URL(jobs[1].url,'https://www.dlkt.info').searchParams.has('cursor'),false);
 jobs[1].resolve(response(page(0,40)));await changed;
 jobs[0].resolve(response(page(0,20,{period:'today',day})));await pending;
 assert.equal(model.view().page.period,'recent');assert.equal(model.view().items.length,20);
 const next=model.next();assert.equal(new URL(jobs[2].url,'https://www.dlkt.info').searchParams.get('cursor'),cursor(20));
 jobs[2].resolve(response(page(20,40)));await next;assert.equal(model.view().items.length,40);
 const reset=model.start(today);assert.equal(new URL(jobs[3].url,'https://www.dlkt.info').searchParams.has('cursor'),false);
 jobs[3].resolve(response(page(0,20,{period:'today',day})));await reset;
 assert.equal(model.view().error,null);assert.equal(model.view().page.period,'today');assert.equal(model.view().items.length,20);
});
test('a mismatched period response cannot replace or append to the selected Today edition',async()=>{
 const today={...context,period:'today'},day=newsDayWindow(now);
 let calls=0;const model=new NewsContinuation(async()=>response(calls++===0?page(0,40,{period:'today',day}):page(20,40)),()=>now);
 await model.start(today);const prefix=[...model.view().items];assert.equal(model.view().error,null);
 await model.next();assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,prefix);
});

/** Execute the compiled UI bindings and actual controller, not a copy of the refresh action. */
function continuationActions(model,selected,clock=()=>now){
 const reader=readFileSync('.build/src/iceo/browser.js','utf8');
 const actionStart=reader.indexOf('function refreshNewsEdition()'),clickStart=reader.indexOf("required('#discovery').addEventListener('click'",actionStart);
 const filtersStart=reader.indexOf('bindNewsFilters({',clickStart);
 const header=reader.match(/required\('#discovery-refresh'\)\.addEventListener\('click', refreshNewsEdition\);/u)?.[0];
 const start=reader.indexOf('void newsContinuation.start('),end=reader.indexOf('const server =',start);
 const footerStart=reader.indexOf("const streamEnd = document.createElement('div');"),footerEnd=reader.indexOf('controls.replaceChildren(...streamEnd.childNodes);',footerStart);
 assert.ok(actionStart>=0&&clickStart>actionStart&&filtersStart>clickStart&&header);
 assert.ok(start>=0&&end>start&&footerStart>=0&&footerEnd>footerStart);
 const selection=reader.match(/const newsSelection = newsFilter === 'all' && !completeNewsEdition && newsPeriod === 'today' \? 'nf' : 'browse', categoryBrowsing = newsFilter !== 'all';/u)?.[0];assert.ok(selection,'the compiled homepage selects browse and the explicit category intent');
 const beginEdition='(()=>{'+selection+'\n'+reader.slice(start,end)+'})()',footer='(()=>{'+selection+'\n'+reader.slice(footerStart,footerEnd+'controls.replaceChildren(...streamEnd.childNodes);'.length)+'})()';
 const listeners=new Map(),pending=[],accepted=[];let sourceChecks=0,localChecks=0;
 class Element {
  constructor(tag='button'){this.tag=tag;this.dataset={};this.childNodes=[];}
  append(...nodes){this.childNodes.push(...nodes);}
  replaceChildren(...nodes){this.childNodes=[...nodes];}
  closest(selector){return selector==='[data-news-restart]'&&this.dataset.newsRestart?this:selector==='[data-public-more]'&&this.dataset.publicMore?this:null;}
 }
 const controls=new Element('div');
 const environment={completeNewsEdition:true,Element,newsEditionExpiry,language:selected.language,getLocale:()=>selected.language,tr:(key,params)=>t(selected.language,key,params),newsInteractionRevision:0,announcement:{textContent:''},newsSourceScope:selected.sourceScope??'edition',newsFilter:selected.filter,newsPeriod:selected.period??'recent',
  contextualNeighborhood:selected.neighborhood,contextualCity:selected.city??null,contextualLocation:Object.hasOwn(selected,'locationOrigin')?selected.locationOrigin:'estimated',contextualCountry:selected.countryCode??null,context:{countryCode:selected.city?.countryCode??selected.countryCode??null},contextualLocalState:'loaded',restartNewsEdition:false,applyPublicUpdate:false,
  document:{visibilityState:'visible',body:{dataset:{entryView:'start'}},createElement:tag=>new Element(tag)},
  controls,make:(tag,_class,text)=>Object.assign(new Element(tag),{textContent:text}),
  required:selector=>({querySelectorAll:()=>[],addEventListener:(type,callback)=>listeners.set(selector+':'+type,callback),click:()=>{assert.equal(selector,'#refresh-local');localChecks++;}}),
  load:async()=>{sourceChecks++;},
  newsContinuation:{view:()=>model.view(),start:(...args)=>{const job=model.start(...args);pending.push(job);return job;},next:(...args)=>{const job=model.next(...args);pending.push(job);return job;},refreshFiniteEdition:(...args)=>{const job=model.refreshFiniteEdition(...args);pending.push(job);return job;}},
 };
 environment.renderDiscovery=()=>{accepted.push(environment.applyPublicUpdate);runInNewContext(beginEdition,environment);};
 runInNewContext(reader.slice(actionStart,filtersStart)+'\n'+header,environment);
 return {
  clickFooter(){
   environment.now=clock();environment.server=model.view();environment.visible=model.view().items;environment.remainingCount=Math.max(0,(model.view().page?.filteredTotal??0)-model.view().activeReceivedCount);
   runInNewContext(footer,environment);
   const button=controls.childNodes.find(node=>node.tag==='button'&&(node.dataset.newsRestart==='true'||node.dataset.publicMore==='true'));
   assert.ok(button,'the actual terminal/expired UI offers the explicit update action');
   listeners.get('#discovery:click')({target:button});
  },
  clickHeader(){listeners.get('#discovery-refresh:click')();},
  automatic(){return environment.showNewsPage(false);},
  finish(){return Promise.all(pending);},
  checks:()=>({sourceChecks,localChecks,accepted}),
 };
}
test('all-category and category header and footer updates keep the reading prefix while adopting a fresh browse cursor',async()=>{
 const city=findCity('683506');assert.ok(city);
 for(const filter of ['all','04000000'])for(const trigger of ['exhausted footer','expired footer','header']){
  const selected={...context,sourceScope:'all',selection:'browse',geographicHome:true,pageLease:true,positionLease:true,filter,cityId:city.id,city,period:'recent'};
  let time=now,release;
  const requests=[];
  const edition=(offset,total,extra={})=>homepagePage(page(offset,total,{geographicPackages:{local:[],national:[],international:Array.from({length:total},()=>1)},sourceScope:selected.sourceScope,filter:selected.filter,cityId:city.id,countryCode:city.countryCode,...extra}),offset);
  const model=new NewsContinuation(async(url,init)=>{
   requests.push({url,init});
   if(requests.length<=2)return response(edition(requests.length===1?0:20,31));
   const updated={epoch:'102',revision:4,generatedAt:new Date(time).toISOString(),startedAt:new Date(time).toISOString(),expiresAt:new Date(time+900000).toISOString()};
   if(requests.length===3)return new Promise(resolve=>{release=()=>resolve(response(edition(0,40,updated)));});
   return response(edition(20,40,updated));
  },()=>time);
  await model.start(selected);await model.next();
  assert.equal(model.view().items.length,31);assert.equal(model.view().page.nextCursor,null);
  if(trigger==='expired footer'){time+=900001;assert.equal(model.view().error,'expired');}
  const actions=continuationActions(model,selected,()=>time),before=[...model.view().items];
  await actions.automatic();
  assert.deepEqual(model.view().items,before,'automatic continuation cannot restart a completed or expired edition');
  assert.equal(requests.length,2);assert.deepEqual(actions.checks(),{sourceChecks:0,localChecks:0,accepted:[]});
  if(trigger==='header')actions.clickHeader();else actions.clickFooter();
  assert.equal(requests.length,3,trigger);assert.equal(model.view().loading,true);assert.deepEqual(model.view().items,before);
  assert.equal(actions.checks().sourceChecks,1);assert.equal(actions.checks().localChecks,1);
  assert.equal(actions.checks().accepted[0],true,'an expired page2 plan offers the same explicit fresh-edition action as the header');
  const query=new URL(requests[2].url,'https://www.dlkt.info').searchParams;
  assert.equal(query.get('lease'),'page2');assert.equal(query.get('renew'),'1');
  assert.equal(query.has('cursor'),false);assert.equal(query.get('lang'),selected.language);
  assert.equal(query.get('city'),city.id);assert.equal(query.get('category'),selected.filter);assert.equal(query.get('period'),'recent');
  assert.equal(query.get('selection'),null,'browse keeps its legacy-compatible query');assert.equal(query.get('sourceScope'),'all');
  assert.equal(requests[2].init.credentials,'omit');assert.equal(requests[2].init.cache,'no-store');
  release();await actions.finish();
  assert.equal(model.view().page.epoch,'102');assert.equal(model.view().items.length,40);assert.equal(model.view().error,null);
  assert.deepEqual(model.view().items.slice(0,before.length),before);assert.equal(model.view().activeReceivedCount,40);assert.equal(requests.length,4);
 }
});


test('compiled homepage updates and an error-footer retry preserve originals while accepting a fresh browse edition',async()=>{
 const city=findCity('683506');assert.ok(city);
 const selected={...context,sourceScope:'all',selection:'browse',geographicHome:true,pageLease:true,positionLease:true,cityId:city.id,city,period:'recent'};
 for(const trigger of ['header','terminal footer'])for(const result of ['valid','unavailable']){
  let time=now,release;const requests=[];
  const old=item(0),fresh=item(101);
  fresh.card.date=new Date(now+1000).toISOString();fresh.card.observedAt=new Date(now+1000).toISOString();
  fresh.card.contentHash=hash(cardContent(fresh.card));fresh.nf.publishedAt=fresh.card.date;
  const edition=(original,extra={})=>homepagePage(page(0,1,{geographicPackages:{local:[],national:[],international:[1]},selection:'browse',sourceScope:'all',cityId:city.id,countryCode:city.countryCode,items:[original],...extra}));
  const first=edition(old),updated=edition(fresh,{epoch:'102',revision:4,generatedAt:new Date(now+1000).toISOString(),
   startedAt:new Date(now+1000).toISOString(),expiresAt:new Date(now+901000).toISOString()});
  const model=new NewsContinuation(async(url,init)=>{
   requests.push({url,init});
   if(requests.length===1)return response(first);
   const attempt=requests.length;assert.ok(attempt<=(result==='valid'?2:3),'each explicit homepage refresh makes one bounded edition request');
   return new Promise(resolve=>{release=()=>resolve(result==='unavailable'&&attempt===2?new Response('',{status:503}):response(updated));});
  },()=>time);
  await model.start(selected);const before=model.view(),original=JSON.stringify(before.items[0].card);
  assert.equal(before.error,null);assert.equal(before.items.length,1);assert.equal(before.page.selection,'browse');
  const actions=continuationActions(model,selected,()=>time);await actions.automatic();
  assert.equal(requests.length,1);assert.deepEqual(actions.checks(),{sourceChecks:0,localChecks:0,accepted:[]});
  time+=1000;if(trigger==='header')actions.clickHeader();else actions.clickFooter();
  assert.equal(requests.length,2);assert.equal(model.view().loading,true);
  assert.equal(model.view().items,before.items,'the exact old edition stays readable during the staged request');
  assert.equal(model.view().page,before.page);assert.equal(model.view().readingId,before.readingId);
  assert.equal(actions.checks().sourceChecks,1);assert.equal(actions.checks().localChecks,1);assert.equal(actions.checks().accepted[0],true);
  const query=new URL(requests[1].url,'https://www.dlkt.info').searchParams;
  assert.equal(query.get('lease'),'page2');assert.equal(query.get('renew'),'1');
  assert.equal(query.get('selection'),null);assert.equal(query.get('sourceScope'),'all');assert.equal(query.get('category'),'all');
  assert.equal(query.get('lang'),selected.language);assert.equal(query.get('city'),city.id);assert.equal(query.get('period'),'recent');assert.equal(query.has('cursor'),false);
  assert.equal(requests[1].init.method,'GET');assert.equal(requests[1].init.credentials,'omit');assert.equal(requests[1].init.cache,'no-store');
  release();await actions.finish();let after=model.view();assert.equal(after.loading,false);assert.equal(requests.length,2);
  assert.equal(JSON.stringify(before.items[0].card),original,'refresh never changes retained original source data');
  if(result==='unavailable'){
   assert.equal(after.error,'unavailable');assert.equal(after.items,before.items);assert.equal(after.page,before.page);
   assert.equal(after.readingId,before.readingId);assert.equal(after.items[0].card.sourceUrl,old.card.sourceUrl);
   assert.equal(after.canContinue,true,'a failed browse refresh remains retryable despite the exhausted prior page');
   actions.clickFooter();
   assert.equal(requests.length,3,'the actual error footer retries the pending browse edition without another snapshot refresh');
   assert.equal(model.view().loading,true);assert.equal(model.view().items,before.items);assert.equal(model.view().page,before.page);
   assert.equal(model.view().readingId,before.readingId);assert.equal(actions.checks().sourceChecks,1);assert.equal(actions.checks().localChecks,1);
   const retry=new URL(requests[2].url,'https://www.dlkt.info').searchParams;
   assert.equal(retry.get('selection'),null);assert.equal(retry.get('sourceScope'),'all');assert.equal(retry.get('city'),city.id);assert.equal(retry.has('cursor'),false);
   assert.equal(requests[2].init.credentials,'omit');assert.equal(requests[2].init.cache,'no-store');
   release();await actions.finish();after=model.view();assert.equal(after.loading,false);assert.equal(requests.length,3);
  }
  assert.equal(after.error,null);assert.equal(after.page.epoch,'102');assert.equal(after.page.selection,'browse');
  assert.equal(after.items.length,2);assert.strictEqual(after.items[0],before.items[0]);assert.deepEqual(after.items[1].card,fresh.card);assert.notEqual(after.items[1].key,before.items[0].key);
  assert.equal(after.readingId,before.readingId);assert.equal(after.retainedCount,1);assert.equal(after.activeReceivedCount,1);assert.equal(after.canContinue,false);
  assert.equal(after.page.total,1);assert.equal(after.page.counts['04000000'],1);assert.equal(after.page.nextCursor,null);
  assert.equal(JSON.stringify(before.items[0].card),original,'a successful retry leaves the old source original intact');
 }
});

test('source scope changes cancel pending requests and cannot reuse a previous cursor or late page',async()=>{
 const jobs=[],model=new NewsContinuation((url,init)=>new Promise(resolve=>jobs.push({url:new URL(url,'https://www.dlkt.info'),signal:init.signal,resolve})),()=>now);
 const first=model.start({...context,sourceScope:'all'});
 assert.equal(jobs[0].url.searchParams.get('sourceScope'),'all');
 const selected=model.start({...context,sourceScope:'edition'});
 assert.equal(jobs[0].signal.aborted,true);assert.equal(jobs[1].url.searchParams.has('cursor'),false);
 jobs[1].resolve(response(page(0,40,{sourceScope:'edition'})));await selected;
 jobs[0].resolve(response(page(0,60,{sourceScope:'all'})));await first;
 assert.equal(model.view().page.sourceScope,'edition');assert.equal(model.view().page.total,40);
 const again=model.start({...context,sourceScope:'all'});
 assert.equal(jobs[2].url.searchParams.has('cursor'),false);
 jobs[2].resolve(response(page(0,40,{sourceScope:'all'})));await again;
 const prefix=[...model.view().items],next=model.next();
 assert.equal(jobs[3].url.searchParams.get('sourceScope'),'all');assert.equal(jobs[3].url.searchParams.get('cursor'),cursor(20));
 jobs[3].resolve(response(page(20,40,{sourceScope:'all'})));await next;
 assert.deepEqual(model.view().items.slice(0,20),prefix);assert.equal(model.view().items.length,40);
});

test('scope defaults are edition-compatible and explicit all never accepts an edition response',async()=>{
 for(const [sourceScope,returnedScope] of [['all',undefined],['all','edition'],['edition','all']]){
  const changed=returnedScope===undefined?{}:{sourceScope:returnedScope};
  const first=new NewsContinuation(async()=>response(page(0,20,changed)),()=>now);
  await first.start({...context,sourceScope});assert.equal(first.view().error,'invalid');assert.equal(first.view().items.length,0);
  let calls=0;
  const append=new NewsContinuation(async()=>response(calls++===0?page(0,40,{sourceScope}):page(20,40,changed)),()=>now);
  await append.start({...context,sourceScope});const prefix=[...append.view().items];assert.equal(append.view().error,null);
  await append.next();assert.equal(append.view().error,'invalid');assert.deepEqual(append.view().items,prefix);
 }
 const queries=[],legacy=new NewsContinuation(async url=>{queries.push(new URL(url,'https://www.dlkt.info'));return response(page(0,20));},()=>now);
 await legacy.start(context);assert.equal(legacy.view().error,null);assert.equal(queries[0].searchParams.get('sourceScope'),'edition');
 await legacy.start({...context,sourceScope:'edition'});assert.equal(queries.length,1,'missing scope and explicit edition share the compatible context');
});

test('category changes and explicit refresh preserve all scope while resetting their page identity',async()=>{
 const queries=[],model=new NewsContinuation(async url=>{
  const query=new URL(url,'https://www.dlkt.info').searchParams;queries.push(query);
  return response(page(0,20,{sourceScope:query.get('sourceScope'),filter:query.get('category'),epoch:String(100+queries.length)}));
 },()=>now);
 const selected={...context,sourceScope:'all'};
 await model.start(selected);assert.equal(model.view().error,null);assert.equal(model.view().page.epoch,'101');
 await model.start({...selected,filter:'04000000'});assert.equal(model.view().error,null);assert.equal(model.view().page.epoch,'102');
 await model.start({...selected,filter:'04000000'},true);assert.equal(model.view().error,null);assert.equal(model.view().page.epoch,'103');
 assert.equal(queries.length,3);assert.ok(queries.every(query=>query.get('sourceScope')==='all'&&!query.has('cursor')));
 assert.equal(model.view().items.length,20);
});

test('country-only context is sent on every page and the exact country must match the response',async()=>{
 const requests=[],selected={...context,language:'ro',sourceScope:'all',countryCode:'RO'};
 const countryPage=offset=>page(offset,40,{language:'ro',sourceScope:'all',countryCode:'RO'});
 const model=new NewsContinuation(async url=>{requests.push(url);return response(countryPage((requests.length-1)*20));},()=>now);
 await model.start(selected);const prefix=[...model.view().items];await model.next();
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,40);assert.deepEqual(model.view().items.slice(0,20),prefix);
 for(const url of requests){const query=new URL(url,'https://www.dlkt.info').searchParams;assert.equal(query.get('country'),'RO');assert.equal(query.has('city'),false);assert.equal(query.get('lang'),'ro');}
 assert.equal(model.view().page.cityId,null);assert.equal(model.view().page.countryCode,'RO');
 for(const countryCode of [null,'DE','GB']){
  const coverage=countryCode==='GB'?{national:20,local:0,international:0}:{national:0,local:0,international:20};
  const other=new NewsContinuation(async()=>response(page(0,20,{language:'ro',sourceScope:'all',countryCode,coverage})),()=>now);
  await other.start(selected);assert.equal(other.view().error,'invalid');assert.equal(other.view().page,null);assert.equal(other.view().items.length,0);
 }
});

test('a later country or manual city supersedes pending country-only responses without changing the chosen language',async()=>{
 const jobs=[],model=new NewsContinuation((url,init)=>new Promise(resolve=>jobs.push({url,signal:init.signal,resolve})),()=>now);
 const first=model.start({...context,language:'ro',sourceScope:'all',countryCode:'RO'});
 const second=model.start({...context,language:'ro',sourceScope:'all',countryCode:'DE'});
 assert.equal(jobs[0].signal.aborted,true);
 jobs[1].resolve(response(page(0,20,{language:'ro',sourceScope:'all',countryCode:'DE'})));await second;
 jobs[0].resolve(response(page(0,20,{language:'ro',sourceScope:'all',countryCode:'RO'})));await first;
 assert.equal(model.view().page.countryCode,'DE');assert.equal(model.view().page.language,'ro');
 const pending=model.start({...context,language:'ro',sourceScope:'all',countryCode:'RO'}),london=findCity('2643743');
 const manual=model.start({...context,language:'ro',sourceScope:'all',countryCode:'GB',cityId:london.id,city:london});
 assert.equal(jobs[2].signal.aborted,true);
 jobs[3].resolve(response(page(0,20,{language:'ro',sourceScope:'all',cityId:london.id,countryCode:'GB',coverage:{national:20,local:0,international:0}})));await manual;
 jobs[2].resolve(response(page(0,20,{language:'ro',sourceScope:'all',countryCode:'RO'})));await pending;
 assert.equal(model.view().page.cityId,london.id);assert.equal(model.view().page.countryCode,'GB');assert.equal(model.view().page.language,'ro');
 assert.equal(new URL(jobs[3].url,'https://www.dlkt.info').searchParams.get('country'),'GB');
});

test('invalid country and contradictory city context cannot issue requests or discard accepted reading',async()=>{
 let requests=0;const model=new NewsContinuation(async()=>{requests++;return response(page(0,20));},()=>now);
 await model.start(context);const before=model.view().items,london=findCity('2643743');
 for(const bad of [{...context,countryCode:'ZZ'},{...context,countryCode:'ro'},{...context,countryCode:'RO/EN'},
  {...context,countryCode:'RO',cityId:london.id,city:london},{...context,cityId:'683506',city:london}]){
  await assert.rejects(model.start(bad),/NEWS_CONTEXT_INVALID/);assert.equal(requests,1);assert.equal(model.view().items,before);
 }
});

test('changing only city confirmation aborts the old request and rejects late or mismatched responses',async()=>{
 const city=findCity('683506'),selected={...context,language:'ro',sourceScope:'all',cityId:city.id,city,countryCode:'RO'},jobs=[];
 const model=new NewsContinuation((url,init)=>new Promise(resolve=>jobs.push({url,signal:init.signal,resolve})),()=>now);
 const estimated=model.start(selected),confirmed=model.start({...selected,cityConfirmed:true});
 assert.equal(jobs[0].signal.aborted,true);assert.equal(jobs.length,2);
 assert.equal(new URL(jobs[0].url,'https://www.dlkt.info').searchParams.has('cityConfirmed'),false);
 const query=new URL(jobs[1].url,'https://www.dlkt.info').searchParams;assert.equal(query.get('cityConfirmed'),'1');assert.equal(query.has('cursor'),false);
 const accepted=page(0,40,{language:'ro',sourceScope:'all',cityId:city.id,countryCode:'RO',cityConfirmed:true});
 jobs[1].resolve(response(accepted));await confirmed;
 jobs[0].resolve(response({...accepted,cityConfirmed:false}));await estimated;
 assert.equal(model.view().error,null);assert.equal(model.view().page.cityConfirmed,true);assert.equal(model.view().items.length,20);
 await model.start({...selected,cityConfirmed:true});assert.equal(jobs.length,2,'unchanged confirmation does not refetch');
 const prefix=model.view().items,pending=model.next();
 jobs[2].resolve(response(page(20,40,{language:'ro',sourceScope:'all',cityId:city.id,countryCode:'RO'})));await pending;
 assert.equal(model.view().error,'invalid');assert.equal(model.view().items,prefix,'a changed response flag cannot append to an accepted edition');
 const reset=model.start({...selected,cityConfirmed:false});assert.equal(model.view().items.length,0);
 jobs[3].resolve(response(page(0,20,{language:'ro',sourceScope:'all',cityId:city.id,countryCode:'RO'})));await reset;
 await model.start(selected);assert.equal(jobs.length,4,'omission and false are the same estimated context');
 assert.equal(model.view().error,null);assert.equal(model.view().page.cityConfirmed,undefined);
 const wrong=new NewsContinuation(async()=>response(accepted),()=>now);
 await wrong.start(selected);assert.equal(wrong.view().error,'invalid');assert.equal(wrong.view().items.length,0,'a confirmed page cannot enter an estimated reading');
});

test('invalid city confirmation cannot fetch or discard an accepted reading',async()=>{
 let requests=0;const model=new NewsContinuation(async()=>{requests++;return response(page(0,20));},()=>now),city=findCity('683506');
 await model.start(context);const before=model.view().items;
 for(const invalid of [
  {...context,cityConfirmed:true},{...context,cityId:city.id,cityConfirmed:true},
  {...context,cityId:city.id,city,cityConfirmed:'1'},{...context,cityId:city.id,city,cityConfirmed:null},
  {...context,cityId:city.id,city,countryCode:'GB',cityConfirmed:true},
 ]){
  await assert.rejects(model.start(invalid),/NEWS_CONTEXT_INVALID/);assert.equal(requests,1);assert.equal(model.view().items,before);
 }
});

test('compiled homepage sends city confirmation only for an explicitly selected or saved city',async()=>{
 const city=findCity('683506');
 for(const locationOrigin of ['selected','saved','estimated',null]){
  const selected={...context,language:'ro',sourceScope:'all',cityId:city.id,city,locationOrigin},requests=[],confirmed=locationOrigin==='selected'||locationOrigin==='saved';
  const model=new NewsContinuation(async url=>{
   requests.push(new URL(url,'https://www.dlkt.info'));
   return response(homepagePage(page(0,0,{language:'ro',sourceScope:'all',cityId:city.id,countryCode:'RO',geographicPackages:{local:[],national:[],international:[]},...(confirmed?{cityConfirmed:true}:{})})));
  },()=>now);
  const actions=continuationActions(model,selected);actions.clickHeader();await actions.finish();
  assert.equal(requests.length,1);assert.equal(requests[0].searchParams.get('lease'),'page2');
  assert.equal(requests[0].searchParams.get('cityConfirmed'),confirmed?'1':null,locationOrigin);
  assert.equal(model.view().error,null);assert.equal(model.view().page.cityConfirmed===true,confirmed);
 }
});

test('changing page-lease policy starts a new context and fences a late old response',async()=>{
 const jobs=[];const model=new NewsContinuation((url,init)=>new Promise(resolve=>jobs.push({url,signal:init.signal,resolve})),()=>now);
 const old=model.start(context),leased=model.start({...context,pageLease:true});
 assert.equal(jobs.length,2,'lease is an independent session identity dimension');
 assert.equal(jobs[0].signal.aborted,true);
 assert.equal(new URL(jobs[1].url,'https://www.dlkt.info').searchParams.get('lease'),'page');
 jobs[1].resolve(response(page(0,20,{epoch:'102',revision:4,editionExpiresAt:new Date(now+1800000).toISOString()})));await leased;
 jobs[0].resolve(response(page(0,40)));await old;
 assert.equal(model.view().error,null);assert.equal(model.view().page.epoch,'102');assert.equal(model.view().items.length,20);
 await model.start({...context,pageLease:true});assert.equal(jobs.length,2);
});
test('invalid language, filter and transport policy cannot cancel the valid pending reading',async()=>{
 const jobs=[];const model=new NewsContinuation((url,init)=>new Promise(resolve=>jobs.push({url,signal:init.signal,resolve})),()=>now);
 const valid=model.start(context);
 for(const invalid of [{language:'xx'},{language:'zh'},{filter:'unknown'},{period:'yesterday'},{sourceScope:'other'},{selection:'unknown'},{selection:'nf',pageLease:true}]){
  await assert.rejects(model.start({...context,...invalid}),/NEWS_CONTEXT_INVALID/);
  assert.equal(jobs.length,1);assert.equal(jobs[0].signal.aborted,false);
 }
 jobs[0].resolve(response(page(0,20)));await valid;
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,20);
});

test('a wire lease migration preserves the existing reading and fences an in-flight legacy cursor',async()=>{
 const jobs=[];const model=new NewsContinuation((url,init)=>new Promise(resolve=>jobs.push({url,init,resolve})),()=>now);
 const initial=model.start(context);jobs[0].resolve(response(page(0,40)));await initial;
 const old=model.view(),prior=model.next();
 const migrated=model.start({...context,pageLease:true});
 assert.equal(jobs.length,3);assert.equal(jobs[1].init.signal.aborted,true);
 assert.equal(model.view().readingId,old.readingId);assert.equal(model.view().items,old.items);assert.equal(model.view().page,old.page);
 const query=new URL(jobs[2].url,'https://www.dlkt.info').searchParams;
 assert.equal(query.get('lease'),'page');assert.equal(query.has('cursor'),false);assert.equal(jobs[2].init.cache,'no-store');
 jobs[2].resolve(response(page(0,20,{epoch:'102',revision:4,editionExpiresAt:new Date(now+1800000).toISOString()})));await migrated;
 jobs[1].resolve(response(page(20,40)));await prior;
 const after=model.view();assert.equal(after.error,null);assert.equal(after.page.epoch,'102');assert.equal(after.readingId,old.readingId);
 assert.equal(after.items.length,20);for(let index=0;index<old.items.length;index++)assert.equal(after.items[index],old.items[index]);
 assert.equal(after.retainedCount,20);assert.equal(after.activeReceivedCount,20);
});

test('only an empty reader with a newer incompatible geographic generation can request an update',async()=>{
 const {NEWS_GEOGRAPHIC_GENERATION:gen,NEWS_GENERATION_HEADER:header}=await import('../.build/src/iceo/news-page-contracts.js');
 const backend=readFileSync(new URL('../src/iceo/news-page.ts',import.meta.url),'utf8');
 const versions=[...backend.matchAll(/const (\w+_ORDER_VERSION)=`dlkt-[a-z0-9-]+-geo\$\{NEWS_GEOGRAPHIC_GENERATION\}` as const;/gu)];
 assert.deepEqual(versions.map(match=>match[1]).sort(),['LEGACY_HOME_ORDER_VERSION','NEWS_COUNTRY_ORDER_VERSION','NEWS_EXPLORE_ORDER_VERSION','NEWS_HOME_ORDER_VERSION','SINGLE_HOME_ORDER_VERSION']);
 const browser=await import('../public/news-page-contracts.js');
 assert.equal(browser.NEWS_GEOGRAPHIC_GENERATION,gen);assert.equal(browser.NEWS_GENERATION_HEADER,header);
 const reply=(value,h)=>{const r=response(value);if(h!==null)r.headers.set(header,h);return r;};
 for(const h of [null,'','0','14x','00015',String(gen-1),String(gen),String(gen+1)]){
  let requests=0;
  const model=new NewsContinuation(async()=>++requests===1?reply({},h):response(page()),()=>now);
  await model.start(context);
  assert.equal(model.view().error,'invalid');assert.equal(model.needsReaderUpdate,h===String(gen+1));
  assert.equal(requests,1);
  await model.next(true);assert.equal(model.needsReaderUpdate,false);assert.equal(model.view().items.length,20);
 }
 const first=page();
 let n=0;
 const model=new NewsContinuation(async()=>reply(n++?{}:first,String(gen+1)),()=>now);
 await model.start(context);assert.equal(model.needsReaderUpdate,false);
 await model.next();assert.equal(model.view().error,'invalid');assert.equal(model.needsReaderUpdate,false);
 assert.deepEqual(model.view().items,first.items);
 const offline=new NewsContinuation(async()=>{throw new Error('offline');},()=>now);
 await offline.start(context);assert.equal(offline.needsReaderUpdate,false);
});
