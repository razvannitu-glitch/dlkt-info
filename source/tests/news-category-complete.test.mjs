import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCALES} from '../.build/src/i18n/catalog.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {NEWS_SERVER_PAGE_SIZE,validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {NEWS_CATEGORIES} from '../.build/src/iceo/news-taxonomy.js';
import {NOW,CorpusMemoryStore,article,epoch,hash,local} from './fixtures/news-corpus.mjs';

const WRITER_KEY='test-only-complete-category-reader-12345678901234567890';
const categories=[...NEWS_CATEGORIES.map(category=>category.id),'other'];
const education='05000000',science='13000000';
const publicBrowse={cityId:null,filter:'all',language:'en',period:'today',selection:'browse',sourceScope:'all'};
function fromPublisher(card,publisher,sourceUrl,extra={}){
 const record={...card,id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,publisher,...extra,
  attribution:'Source: '+publisher+'. Open the original publication.'};
 record.contentHash=hash(cardContent(record));
 return record;
}
function catalogue(){
 const localEdition=local(3);
 const cards=[],events=new Map(),expected=new Map(categories.map(category=>[category,new Set()]));
 const originalUrlsByEvent=new Map();
 function add(original,category,event=original.id){
  events.set(original.id,event);
  expected.get(category).add(event);
  if(!originalUrlsByEvent.has(event))originalUrlsByEvent.set(event,new Set());
  originalUrlsByEvent.get(event).add(original.sourceUrl??original.url);
 }
 let number=52000;
 // Every top-level category has independent originals. One publication covers
 // more distinct science events than fit on a page, including the final page.
 for(const category of categories){
  const count=category===science?NEWS_SERVER_PAGE_SIZE+5:2;
  for(let i=0;i<count;i++){
   const card=article(number++,{category});
   cards.push(card);add(card,category);
  }
 }
 for(const row of localEdition.snapshot.articles)add(row,'other');
 for(let i=0;i<2;i++){
  const base=article(number++,{category:'other'});
  const card=fromPublisher(base,'HotNews.ro','https://hotnews.ro/buletin-public-'+number,{title:'Offices reopen in Romania: bulletin '+number});
  cards.push(card);add(card,'other');
 }
 // Two publishers carry the same informative headline. The original editions
 // explicitly place their reports in different sections. Both are evidence.
 const sharedTitle='The first results of the Fairbourne project are announced to the public today';
 for(const [section,category,publisher,url] of [
  ['Science',science,'DW','https://www.dw.com/en/fairbourne-report/a-12522301'],
  ['Education',education,'HotNews.ro','https://hotnews.ro/raport-fairbourne-12522302'],
 ]){
  const card=fromPublisher(article(number++),publisher,url,{title:sharedTitle,
   articleSubject:{basis:'publisher-jsonld',articleUrl:url,sections:[section],keywords:[]}});
  cards.push(card);add(card,category,'fairbourne-report');
 }
 const stored=epoch(cards,[localEdition]);
 const reader=new NewsPageService(new CorpusMemoryStore([stored]),WRITER_KEY,()=>NOW+1000);
 return {city:localEdition.city,reader,events,expected,originalUrlsByEvent};
}
async function browse(reader,query,city,now=NOW+1000){
 const items=[],pages=[],cursors=new Set();
 let cursor=null;
 do{
  const page=await reader.read({...publicBrowse,...query,cursor});
  assert.ok(validNewsPage(page,now,city),'public JSON must pass the reader contract');
  assert.equal(page.filter,query.filter);
  if(page.nextCursor!==null){
   assert.ok(!cursors.has(page.nextCursor),'continuation cannot cycle');
   cursors.add(page.nextCursor);
  }
  pages.push(page);items.push(...page.items);cursor=page.nextCursor;
 }while(cursor!==null);
 assert.equal(items.length,pages[0].filteredTotal,'every counted story is reachable');
 return {items,pages};
}
function eventsShown(items,events){
 const shown=items.map(item=>{
  const event=events.get(item.card.id);
  assert.ok(event,'original belongs to the input edition');
  for(const source of item.story?.related??[])assert.equal(events.get(source.card.id),event);
  return event;
 });
 assert.equal(new Set(shown).size,shown.length,'one card per distinct event across all cursor pages');
 return new Set(shown);
}

test('daily category browse reaches every eligible event, including secondary-source categories and same-publisher continuations',async()=>{
 const {reader,city,events,expected}=catalogue();
 const query={cityId:city.id,countryCode:'RO'};
 const all=await browse(reader,{...query,filter:'all',geographicHome:true},city);
 assert.deepEqual(eventsShown(all.items,events),new Set(events.values()));
 const shared=all.items.find(item=>events.get(item.card.id)==='fairbourne-report');
 assert.equal(shared.story.sourceTotal,2);
 const any=all.pages[0];
 assert.equal(any.coverage.local,3);
 assert.ok(any.coverage.national>=2&&any.coverage.international>NEWS_SERVER_PAGE_SIZE);
 for(const category of categories){
  const {items,pages}=await browse(reader,{...query,filter:category},city);
  assert.deepEqual(eventsShown(items,events),expected.get(category),'category '+category);
  assert.equal(any.counts[category],expected.get(category).size,'all-category counter '+category);
  assert.ok(pages.every(page=>page.counts[category]===page.filteredTotal));
  if(category==='other'){
   assert.ok(items.filter(item=>item.kind==='local').length>=2);
   assert.ok(items.filter(item=>item.card.publisher==='HotNews.ro').length>=2);
   assert.ok(items.filter(item=>item.card.publisher==='DW').length>=2);
  }
  if(category===science){
   assert.ok(pages.length>=2);
   assert.ok(items.filter(item=>item.card.publisher==='DW').length>NEWS_SERVER_PAGE_SIZE);
  }
  if(category===science||category===education){
   const match=items.find(item=>events.get(item.card.id)==='fairbourne-report');
   assert.equal(match.story.key,shared.story.key);
   assert.equal(match.story.sourceTotal,2);
  }
 }
});

test('the reader scrolls a named geographic category and starts a fresh selection when the category changes',async()=>{
 const {reader,city,events,expected}=catalogue(),requests=[];
 const model=new NewsContinuation(async url=>{
  const query=parseNewsPageRequest(url);
  requests.push(query);
  return Response.json(await reader.read(query));
 },()=>NOW+1000);
 for(const category of ['other',science]){
  await model.start({...publicBrowse,filter:category,city,cityId:city.id,cityConfirmed:true,geographicHome:true,countryCode:'RO'});
  for(let turn=0;model.view().canContinue&&turn<10;turn++)await model.next(true);
  const result=model.view();
  assert.equal(result.error,null);
  assert.equal(result.newsExhausted,true);
  assert.deepEqual(eventsShown(result.items,events),expected.get(category));
  const full=await browse(reader,{cityId:city.id,countryCode:'RO',geographicHome:true,filter:'all'},city);
  const eligible=expected.get(category);
  assert.deepEqual(result.items.map(item=>item.key),full.items.filter(item=>eligible.has(events.get(item.card.id))).map(item=>item.key));
 }
 assert.ok(requests.every(query=>query.geographicHome&&query.cityId===city.id&&query.period==='today'));
 assert.ok(requests.some(query=>query.filter===science&&query.cursor!==null));
});

test('every reading language reaches each daily all-source category with exactly its events and original URLs',async()=>{
 const {reader,city,events,expected,originalUrlsByEvent}=catalogue();
 assert.equal(LOCALES.length,30);
 const allEvents=new Set(events.values());
 const counts=Object.fromEntries([...expected].map(([category,ids])=>[category,ids.size]));
 for(const {code:language} of LOCALES){
  const query={language,cityId:city.id,countryCode:'RO',geographicHome:true};
  for(const filter of ['all',...categories]){
   const context=language+' / '+filter;
   const {items,pages}=await browse(reader,{...query,filter},city);
   assert.deepEqual(eventsShown(items,events),filter==='all'?allEvents:expected.get(filter),context);
   for(const page of pages){
    assert.equal(page.language,language,context);
    assert.equal(page.total,allEvents.size,context);
    assert.deepEqual(page.counts,counts,context);
   }
   for(const item of items){
    const event=events.get(item.card.id);
    const urls=[item.card.sourceUrl,...(item.story?.related??[]).map(source=>source.card.sourceUrl)];
    assert.deepEqual(urls.sort(),[...originalUrlsByEvent.get(event)].sort(),context+' / '+event);
   }
  }
 }
});

test('the daily category includes its local midnight and excludes the previous instant, independently of rolling 24 hours and the UTC edition',async()=>{
 const now=Date.parse('2026-11-22T23:30:00.000Z');
 const midnight=Date.parse('2026-11-22T22:00:00.000Z'); // Monday 00:00 in Bucharest.
 const city=local(1,{now}).city;
 const records=[midnight-1,midnight,now-1000].map((published,i)=>article(88900+i,{category:science,now,published}));
 const reader=new NewsPageService(new CorpusMemoryStore([epoch(records,[],{now})]),WRITER_KEY,()=>now);
 for(const [context,expectedDate,indices] of [
  [{cityId:city.id},'2026-11-23',[1,2]],[{cityId:null},'2026-11-22',[0,1,2]],
  [{cityId:city.id,period:'recent'},null,[0,1,2]],
 ]){
  const {items,pages}=await browse(reader,{filter:science,...context},context.cityId?city:undefined,now);
  assert.equal(pages[0].day?.date??null,expectedDate);
  assert.deepEqual(new Set(items.map(item=>item.card.id)),new Set(indices.map(i=>records[i].id)));
 }
});
