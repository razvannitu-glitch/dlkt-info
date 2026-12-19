import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {NewsContinuation as PublicContinuation} from '../public/news-continuation.js';
import {selectNewsStream,newsStreamPage,NEWS_PAGE_SIZE} from '../.build/src/iceo/news-stream.js';
import {NEWS_CATEGORIES,newsCategory} from '../.build/src/iceo/news-taxonomy.js';
import {selectContextualToday} from '../.build/src/iceo/contextual-today.js';
import {selectNewsLanguage} from '../.build/src/iceo/news-sources.js';
import {consistentCards} from '../.build/src/iceo/evidence-consistency.js';
import {readingCard} from '../.build/src/iceo/reader.js';
import {selectHomeLanguage} from '../.build/src/iceo/home-local.js';
import {parseLocalNews} from '../.build/src/local/news-service.js';
import {newsCard} from '../.build/src/local/service.js';
import {newsFeedsFor} from '../.build/src/local/news-policy.js';
import {findCity} from '../.build/src/local/cities.js';
import {newsDayWindow,newsPublishedInDay} from '../.build/src/iceo/news-day.js';
import {newsFilterControls} from './news-filter-controls-fixture.mjs';
const now=Date.parse('2026-11-22T12:00:00.000Z'),checkedAt=new Date(now).toISOString(),city=findCity('683506');
const global=(id,language='en')=>Object.freeze({id:id.toString(16).padStart(24,'0'),identity:'controlled:'+id,title:'Scientists publish research result '+id,topic:'science',kind:'publication',
 sourceUrl:'https://www.dw.com/'+language+'/controlled-research-'+id+'/a-'+(12340000+id),publisher:id%2?'DW':'DW controlled second publisher',sourceIds:['news-science'],
 date:new Date(now-id*1000).toISOString(),dateLabel:'Published',observedAt:checkedAt,contentHash:id.toString(16).padStart(64,'0'),
 boundary:'Controlled test record, not live reporting.',deadline:null,version:null,attribution:'Controlled publisher',sourceState:'verified'});
const view=card=>Object.freeze({...readingCard(card,now),reason:'Controlled current selection.',localMatch:false,grouping:'single'});
function localSnapshot(count=18){
 const source=newsFeedsFor(city).find(value=>value.id==='bucharest-b365');
 const entries=Array.from({length:count},(_,i)=>'<item><title>Bucuresti: Metrorex publica programul liniei '+(i+1)+'</title><link>https://b365.ro/control-'+(123450+i)+'/</link><pubDate>Sun, 22 Nov 2026 10:00:00 +0000</pubDate><description>Consultati articolul pentru detalii.</description></item>').join('');
 const body='<rss version="2.0"><channel><title>'+source.title+'</title><link>'+source.home+'</link>'+entries+'</channel></rss>';
 const parsed=parseLocalNews(body,source.id,city,checkedAt,now);assert.equal(parsed.articles.length,count);assert.equal(parsed.rejected,0);
 const cards=parsed.articles.map(article=>newsCard(article,city));
 return {version:'dlkt-local-1',city,checkedAt,state:'partial',weatherState:'unavailable',transportState:'not-covered',cards,
 newsSources:newsFeedsFor(city).map(feed=>({sourceId:feed.id,publisher:feed.publisher,feedUrl:feed.endpoint,termsUrl:feed.termsUrl,state:'ready',checkedAt,count:feed.id===source.id?count:0,rejected:0,error:null}))};
}

const subjectTitles=Object.freeze({
 '01000000':'Concert opens a cultural festival',
 '02000000':'Court rules in criminal trial',
 '03000000':'Earthquake damages coastal town',
 '04000000':'Inflation report records price changes',
 '05000000':'Students receive scholarships',
 '06000000':'Wildlife conservation project begins',
 '07000000':'Vaccines reach hospitals',
 '08000000':'Hollywood celebrity announces wedding',
 '09000000':'Workers strike over employment contract',
 '10000000':'Gardening guide for a new season',
 '11000000':'Parliament debates proposal',
 '12000000':'Pope begins pilgrimage',
 '13000000':'Quantum computing research result',
 '14000000':'Human rights monitor releases report',
 '15000000':'Football team wins championship',
 '16000000':'Ceasefire negotiations resume',
 '17000000':'Weather forecast predicts temperatures',
 other:'A publication about an unspecified subject',
});
function subjectRecord(id,category){
 const title=subjectTitles[category];assert.ok(title,'controlled category fixture must be explicit');
 const card=Object.freeze({...global(id),title:title+' '+id,topic:'other',sourceIds:['news-unclassified']});
 assert.equal(newsCategory(card)??'other',category,'fixture must actually represent the intended category');return card;
}
const itemCategory=item=>item.category??'other';
function assertCompleteCycles(items){
 const remaining=new Map();
 for(const item of items){const category=itemCategory(item);remaining.set(category,(remaining.get(category)??0)+1);}
 let offset=0;
 while(offset<items.length){
  const active=[...remaining].filter(([,count])=>count>0).map(([category])=>category);
  const cycle=items.slice(offset,offset+active.length);
  assert.equal(cycle.length,active.length,'each cycle must include all still-available categories');
  assert.deepEqual(new Set(cycle.map(itemCategory)),new Set(active),'no category may repeat before the other active categories appear');
  if(offset>0&&active.length>1)assert.notEqual(itemCategory(items[offset-1]),itemCategory(cycle[0]),'a cycle boundary must use another category when possible');
  for(const item of cycle){const category=itemCategory(item);remaining.set(category,remaining.get(category)-1);}
  offset+=active.length;
 }
 assert.ok([...remaining.values()].every(count=>count===0));
}

test('all original global and local articles survive publisher, category and page boundaries',()=>{
 const records=Array.from({length:95},(_,index)=>global(index+1)),local=selectHomeLanguage(localSnapshot(),city,now,'ro');
 assert.equal(local.cards.length,18);assert.equal(local.supporting.length,0);
 const before=JSON.stringify([records,local.cards]),editorial=[...records.slice(0,6)].reverse().concat(records.slice(6,30)),today={first:editorial.map(view),more:records.slice(30).map(view)};
 const selection=selectNewsStream(today,local.cards,now);assert.equal(selection.total,113);assert.equal(selection.filtered.length,113);
 assert.equal(new Set(selection.items.map(item=>item.url)).size,113);
 assert.equal(selection.highlighted,0);assert.deepEqual(selection.items.filter(item=>item.kind==='global').map(item=>item.view.card),editorial.concat(records.slice(30)));
 assert.ok(selection.items.slice(6).some(item=>item.kind==='global'));assert.ok(selection.items.slice(6).some(item=>item.kind==='local'));
 assert.ok(selection.items.slice(0,20).some(item=>item.kind==='local'));assert.ok(selection.items.slice(0,20).some(item=>item.kind==='global'));
 assert.equal(selection.items.filter(item=>item.kind==='local').length,18);
 let previous=[];for(const count of [20,40,60,80,100,120]){
  const page=newsStreamPage(selection,count);assert.deepEqual(page.slice(0,previous.length),previous);assert.equal(new Set(page.map(item=>item.key)).size,page.length);previous=page;
 }
 assert.equal(previous.length,113);assert.equal(NEWS_PAGE_SIZE,20);
 assert.equal(JSON.stringify([records,local.cards]),before);
 for(const item of selection.items)assert.strictEqual(item.kind==='global'?item.view.card:item.card,item.kind==='global'?records.find(card=>card.id===item.view.card.id):local.cards.find(card=>card.id===item.card.id));
});
test('related reports become individual original articles and only exact article identities are deduplicated',()=>{
 const a=global(201),b=global(202),c=global(203),before=JSON.stringify([a,b,c]);
 const grouped={...view(a),related:[b],grouping:'shared-event',storyKey:'controlled-event'};
 const selection=selectNewsStream({first:[grouped],more:[view(a),view(c)]},[],now);
 assert.equal(selection.total,3);assert.deepEqual(new Set(selection.items.map(item=>item.view.card)),new Set([a,b,c]));
 assert.ok(selection.items.every(item=>item.view.related.length===0&&item.view.grouping==='single'));
 assert.equal(JSON.stringify([a,b,c]),before);
 const local=selectHomeLanguage(localSnapshot(1),city,now,'ro').cards;
 const duplicate={...global(204),sourceUrl:local[0].sourceUrl,identity:local[0].sourceUrl};
 const merged=selectNewsStream({first:[view(duplicate)],more:[]},local,now);assert.equal(merged.total,1);assert.equal(merged.highlighted,0);assert.strictEqual(merged.items[0].view.card,duplicate);
});
test('IPTC category counts cover the whole corpus and filtering never changes source records or available totals',()=>{
 const records=[global(301),global(302),{...global(303),topic:'sport',sourceIds:['news-sport'],title:'Football team wins championship 303'},
 {...global(304),topic:'other',sourceIds:['news-unclassified'],title:'A publication about an unspecified subject'}];
 const today={first:records.map(view),more:[]},all=selectNewsStream(today,[],now);
 assert.equal(NEWS_CATEGORIES.length,17);assert.equal(Object.values(all.counts).reduce((a,b)=>a+b,0),all.total);
 for(const category of [...NEWS_CATEGORIES.map(value=>value.id),'other']){
  const selected=selectNewsStream(today,[],now,category);assert.equal(selected.total,all.total);assert.equal(selected.highlighted,0);
  assert.deepEqual(selected.items.map(item=>item.key),all.items.map(item=>item.key));
  assert.equal(selected.filtered.length,all.counts[category]);assert.ok(selected.filtered.every(item=>(item.category??'other')===category));
 }
 assert.throws(()=>selectNewsStream(today,[],now,'invented-category'),/NEWS_STREAM_CONTEXT_INVALID/u);
 assert.throws(()=>newsStreamPage(all,0),/NEWS_STREAM_PAGE_INVALID/u);
});
test('all-source reading retains original languages while explicit edition scope and freshness remain enforced',()=>{
 const records=[global(401,'ro'),global(402,'en'),{...global(403,'ro'),date:new Date(now-86_400_000).toISOString()},
 {...global(404,'en'),sourceState:'stale'},{...global(405,'ro'),date:new Date(now+1).toISOString()}];
 const local=localSnapshot(2),context={countryCode:'RO',preferredTopics:[]},before=JSON.stringify([records,local]);
 for(const language of ['ro','en']){
  const today=selectContextualToday(records,context,now),originals=selectHomeLanguage(local,city,now,language);
  const selection=selectNewsStream(today,originals.cards,now);assert.equal(selection.total,4);
  assert.deepEqual(new Set(selection.items.filter(item=>item.kind==='global').map(item=>item.view.card)),new Set(records.slice(0,2)));
  assert.equal(selection.items.filter(item=>item.kind==='local').length,2);
  for(const item of selection.items)assert.strictEqual(item.kind==='global'?item.view.card:item.card,item.kind==='global'?records.find(card=>card.id===item.view.card.id):local.cards.find(card=>card.id===item.card.id));
 }
 for(const [language,expectedGlobal,expectedLocal] of [['ro',records[0],2],['en',records[1],0]]){
  const today=selectContextualToday(selectNewsLanguage(records,language),context,now),native=selectHomeLanguage(local,city,now,language,null,'edition');
  const selection=selectNewsStream(today,native.cards,now);assert.equal(selection.total,1+expectedLocal);
  assert.strictEqual(selection.items.find(item=>item.kind==='global').view.card,expectedGlobal);
  assert.equal(selection.items.filter(item=>item.kind==='local').length,expectedLocal);
 }
 assert.equal(JSON.stringify([records,local]),before,'scope selection cannot rewrite original reports or evidence');
 assert.equal(selectHomeLanguage(local,city,now+300000,'ro').cards.length,0);
 const expired=selectContextualToday(records,context,now+3_600_000);
 assert.equal(selectNewsStream(expired,[],now+3_600_000).total,0);
});
test('manual page projection remains available independently of scroll observation',()=>{
 const selection=selectNewsStream({first:Array.from({length:45},(_,i)=>view(global(500+i))),more:[]},[],now);
 assert.equal(newsStreamPage(selection).length,20);assert.equal(newsStreamPage(selection,40).length,40);assert.equal(newsStreamPage(selection,60).length,45);
});

test('the compiled category binding commits only on Apply, restores its trigger and rejects invalid drafts',()=>{
 const fixture=newsFilterControls(),{elements,document}=fixture;
 elements.trigger.click();elements.category.focus();elements.category.value=NEWS_CATEGORIES[0].id;
 elements.category.dispatchEvent(new Event('change'));
 assert.equal(fixture.commits.length,0);assert.equal(fixture.read().category,'all');assert.strictEqual(document.activeElement,elements.category);
 fixture.submit();assert.equal(fixture.commits.length,1);assert.equal(fixture.read().category,NEWS_CATEGORIES[0].id);
 assert.strictEqual(document.activeElement,elements.trigger);assert.equal(elements.trigger.focusOptions.preventScroll,true);
 const unrelated={id:'source-action'};document.activeElement=unrelated;elements.category.value='other';elements.category.dispatchEvent(new Event('change'));
 assert.equal(fixture.commits.length,1);assert.equal(fixture.read().category,NEWS_CATEGORIES[0].id);
 assert.strictEqual(document.activeElement,unrelated,'a change on a closed draft does not steal unrelated focus');
 elements.trigger.click();assert.equal(elements.category.value,NEWS_CATEGORIES[0].id,'reopening restores the actual applied category');
 elements.category.value='unknown-category';fixture.submit();
 assert.equal(elements.dialog.open,true);assert.equal(fixture.commits.length,1);assert.equal(fixture.read().category,NEWS_CATEGORIES[0].id);
 elements.dialog.dispatchEvent(new Event('cancel',{cancelable:true}));
 assert.equal(elements.dialog.open,false);assert.strictEqual(document.activeElement,elements.trigger);
});

test('editorial queue relevance and exact deduplication survive without a highlighted prefix',()=>{
 const records=Array.from({length:10},(_,index)=>global(700+index)),first=[view(records[4]),view(records[4]),view(records[2]),view(records[8]),view(records[1]),view(records[9]),view(records[0]),view(records[5])];
 const selection=selectNewsStream({first,more:records.map(view)},[],now);
 assert.equal(selection.total,10);assert.equal(selection.highlighted,0);
 assert.deepEqual(selection.items.map(item=>item.view.card),[records[4],records[2],records[8],records[1],records[9],records[0],records[5],records[3],records[6],records[7]]);
 assert.deepEqual(new Set(selection.items.map(item=>item.view.card)),new Set(records));
 const short=selectNewsStream({first:[{...view(records[0]),related:records.slice(1)}],more:[]},[],now);
 assert.equal(short.highlighted,0);assert.equal(short.total,10);assert.strictEqual(short.items[0].view.card,records[0]);
 const local=selectHomeLanguage(localSnapshot(2),city,now,'ro').cards;
 const noGlobal=selectNewsStream({first:[],more:[]},local,now);assert.equal(noGlobal.highlighted,0);assert.equal(noGlobal.total,2);
});
test('home global selection uses explicit source scope and calendar day without city or topic bias',()=>{
 const source=readFileSync('.build/src/iceo/browser.js','utf8');
 const declaration=source.match(/const language = getLocale\(\), globalContext = \{ countryCode: null, preferredTopics: \[\] \};/u)?.[0];
 const candidate=source.split('\n').find(line=>line.trimStart().startsWith('const candidate = snapshot ? selectContextualToday('));
 assert.ok(declaration);assert.ok(candidate);assert.match(candidate,/newsPublishedInDay\(card.date, homeDayWindow\)/u);
 const ro=global(801,'ro'),en=global(802,'en'),older={...global(803,'ro'),date:new Date(now-86400000).toISOString()};
 const snapshot={cards:[ro,en,older]},ranking={first:[],more:[]},day=newsDayWindow(now,city.timezone);
 for(const newsSourceScope of ['all','edition'])for(const homeDayWindow of [day,null]){
  const calls=[],context={getLocale:()=> 'ro',newsSourceScope,snapshot,now,homeDayWindow,newsPublishedInDay,selectNewsLanguage,consistentCards,selectContextualToday:(cards,rankContext,time)=>{calls.push({cards,rankContext,time});return ranking;}};
  runInNewContext(declaration+'\n'+candidate+'\nthis.result = candidate;',context);
  assert.strictEqual(context.result,ranking);
  const expected=(newsSourceScope==='all'?[ro,en,older]:[ro,older]).filter(card=>homeDayWindow===null||card!==older);
  assert.deepEqual(Array.from(calls[0].cards),expected);assert.equal(calls[0].time,now);
  assert.equal(calls[0].rankContext.countryCode,null);assert.equal(calls[0].rankContext.preferredTopics.length,0);assert.equal('city' in calls[0].rankContext,false);
 }
 assert.match(source,/const contextKey = JSON.stringify\(\[language, newsSourceScope, context.countryCode, city\?\.id \?\? null, contextualNeighborhood \?\? null, contextualLocation === 'selected' \|\| contextualLocation === 'saved', newsPeriod, homeDayWindow\?\.date \?\? null, \[\.\.\.interests\]\.sort\(\)\]\);/u);
 assert.doesNotMatch(source,/Selectia globala/u);assert.doesNotMatch(source,/Global selection/u);
});

test('all 17 categories and Other cycle from the first article without a six-report exemption or a page reset',()=>{
 const categories=[...NEWS_CATEGORIES.map(category=>category.id),'other'];
 const records=categories.flatMap((category,index)=>Array.from({length:4},(_,position)=>subjectRecord(1000+index*4+position,category)));
 const today={first:records.slice(0,6).map(view),more:records.slice(6).map(view)};
 const selection=selectNewsStream(today,[],now,'all','edition:all-subjects:ro');
 assert.equal(selection.total,72);assert.equal(selection.highlighted,0);assertCompleteCycles(selection.items);
 assert.deepEqual(new Set(selection.items.map(item=>item.view.card)),new Set(records));
 assert.equal(new Set(selection.items.slice(0,6).map(itemCategory)).size,6,'the formerly highlighted first six must also obey the cycles');
 assert.equal(new Set(selection.items.slice(0,18).map(itemCategory)).size,18);
 const cycleOrders=Array.from({length:4},(_,index)=>selection.items.slice(index*18,(index+1)*18).map(itemCategory).join(','));
 assert.ok(new Set(cycleOrders).size>1,'later complete cycles receive their own seeded shuffle');
 let previous=[];
 for(const visible of [20,40,60,80]){
  const page=newsStreamPage(selection,visible);
  assert.deepEqual(page.slice(0,previous.length),previous,'append retains every already-visible position');
  assert.deepEqual(page,selection.items.slice(0,visible),'pagination cannot restart or reshuffle a category cycle');
  previous=page;
 }
 assert.equal(previous.length,72);
 assert.equal(new Set(newsStreamPage(selection,40).slice(18,36).map(itemCategory)).size,18,'the second cycle continues across the first 20-item page boundary');
 for(const category of categories){
  assert.equal(selection.counts[category],4);
  assert.deepEqual(selection.items.filter(item=>itemCategory(item)===category).map(item=>item.view.card),records.filter(card=>(newsCategory(card)??'other')===category));
 }
});
test('uneven and exhausted categories keep every article and preserve editorial relevance through the one-category tail',()=>{
 const science=Array.from({length:45},(_,index)=>subjectRecord(2000+index,'13000000')).reverse();
 const sport=Array.from({length:4},(_,index)=>subjectRecord(2100+index,'15000000'));
 const weather=Array.from({length:2},(_,index)=>subjectRecord(2200+index,'17000000'));
 const other=Array.from({length:3},(_,index)=>subjectRecord(2300+index,'other'));
 const records=[...science,...sport,...weather,...other],today={first:science.slice(0,6).map(view),more:records.slice(6).map(view)};
 const before=JSON.stringify(records);
 for(const seed of ['edition:uneven:a','edition:uneven:b','edition:uneven:c']){
  const selection=selectNewsStream(today,[],now,'all',seed);
  assert.equal(selection.total,54);assertCompleteCycles(selection.items);
  assert.deepEqual(new Set(selection.items.map(item=>item.view.card)),new Set(records));
  assert.deepEqual(selection.items.filter(item=>item.category==='13000000').map(item=>item.view.card),science,'editorial relevance outranks recency or publisher rotation within a category');
  assert.equal(selection.items.slice(-41).filter(item=>item.category==='13000000').length,41,'the only remaining category must not be discarded to avoid an unavoidable repeat');
  const filtered=selectNewsStream(today,[],now,'13000000',seed);
  assert.deepEqual(filtered.items.map(item=>item.key),selection.items.map(item=>item.key));
  assert.deepEqual(filtered.filtered.map(item=>item.view.card),science);
  assert.equal(newsStreamPage(filtered,20).length,20);assert.equal(newsStreamPage(filtered,40).length,40);assert.equal(newsStreamPage(filtered,60).length,45);
 }
 assert.equal(JSON.stringify(records),before);
});
test('a fixed edition seed is independent of render time and filtering while another seed changes only category order',()=>{
 const categories=['02000000','05000000','13000000','15000000','17000000','other'];
 const records=categories.flatMap((category,index)=>Array.from({length:5},(_,position)=>subjectRecord(3000+index*5+position,category)));
 const today={first:records.slice(0,6).map(view),more:records.slice(6).map(view)},seed='edition:fixed-digest:ro';
 const original=selectNewsStream(today,[],now,'all',seed),keys=original.items.map(item=>item.key);
 const expectedRecords=new Set(records),orders=new Set();
 for(let index=0;index<12;index++){
  const rerendered=selectNewsStream(today,[],now+index*1000,'all',seed);
  assert.deepEqual(rerendered.items.map(item=>item.key),keys);
  assert.deepEqual(newsStreamPage(rerendered,40).slice(0,20).map(item=>item.key),newsStreamPage(original,20).map(item=>item.key));
  const changed=selectNewsStream(today,[],now,'all','edition:alternate:'+index);
  assertCompleteCycles(changed.items);assert.deepEqual(new Set(changed.items.map(item=>item.view.card)),expectedRecords);
  orders.add(changed.items.map(itemCategory).join(','));
  for(const category of categories)assert.deepEqual(changed.items.filter(item=>itemCategory(item)===category).map(item=>item.key),original.items.filter(item=>itemCategory(item)===category).map(item=>item.key));
 }
 assert.ok(orders.size>1,'the supplied seed must affect category order');
 for(const filter of categories){
  const selected=selectNewsStream(today,[],now,filter,seed);
  assert.deepEqual(selected.items.map(item=>item.key),keys);
  assert.deepEqual(selected.filtered.map(item=>item.key),original.items.filter(item=>itemCategory(item)===filter).map(item=>item.key));
 }
 const defaultSeed=selectNewsStream(today,[],now);
 assert.deepEqual(defaultSeed.items.map(item=>item.key),selectNewsStream(today,[],now+1000).items.map(item=>item.key));
 for(const invalid of ['', '   ', 'x'.repeat(1025),null,42])assert.throws(()=>selectNewsStream(today,[],now,'all',invalid),/NEWS_STREAM_CONTEXT_INVALID/u);
 assert.throws(()=>selectNewsStream(today,[],Number.NaN,'all',seed),/NEWS_STREAM_CONTEXT_INVALID/u);
});
test('empty editions, single categories and exact duplicates stay complete without artificial category slots',()=>{
 const empty=selectNewsStream({first:[],more:[]},[],now,'all','edition:empty');
 assert.equal(empty.total,0);assert.deepEqual(empty.items,[]);assert.deepEqual(newsStreamPage(empty),[]);assert.equal(Object.values(empty.counts).reduce((a,b)=>a+b,0),0);
 const records=Array.from({length:47},(_,index)=>subjectRecord(4000+index,'other')).reverse();
 const duplicateId={...subjectRecord(4100,'other'),id:records[0].id},duplicateIdentity={...subjectRecord(4101,'other'),identity:records[1].identity},duplicateUrl={...subjectRecord(4102,'other'),sourceUrl:records[2].sourceUrl};
 const today={first:records.slice(0,6).map(view),more:[...records.slice(6),duplicateId,duplicateIdentity,duplicateUrl].map(view)};
 const selection=selectNewsStream(today,[],now,'all','edition:one-category');
 assert.equal(selection.total,47);assert.equal(selection.counts.other,47);assertCompleteCycles(selection.items);
 assert.deepEqual(selection.items.map(item=>item.view.card),records);
 assert.deepEqual(newsStreamPage(selection,60).map(item=>item.view.card),records);
 assert.deepEqual(selectNewsStream(today,[],now,'other','edition:another-seed').filtered.map(item=>item.view.card),records);
});


// Progressive continuation intent: execute actual typed and public implementations.
const implementations=[['typed',readFileSync('.build/src/iceo/news-stream.js','utf8')],['public',readFileSync('public/news-stream.js','utf8')]];
const browser=readFileSync('.build/src/iceo/browser.js','utf8');
class Element {
 constructor(tag='body',attributes={},parent=null){this.tag=tag;this.attributes=attributes;this.parent=parent;this.isConnected=true;}
 closest(selectors){
  const matches=selector=>{
   const attribute=/^\[([^=\]]+)(?:="([^"]*)")?\]$/u.exec(selector);
   if(attribute)return Object.hasOwn(this.attributes,attribute[1])&&(attribute[2]===undefined||this.attributes[attribute[1]]===attribute[2]);
   if(selector==='a[href]')return this.tag==='a'&&Object.hasOwn(this.attributes,'href');
   return selector===this.tag;
  };
  return selectors.split(',').some(matches)?this:this.parent?.closest(selectors)??null;
 }
}
function events(){
 const listeners=new Map();
 return {
  addEventListener(type,listener){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(listener);},
  removeEventListener(type,listener){listeners.get(type)?.delete(listener);},
  emit(type,properties={}){const event={isTrusted:true,defaultPrevented:false,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,repeat:false,deltaX:0,deltaY:120,key:'PageDown',target:new Element(),touches:[],...properties};for(const listener of [...listeners.get(type)??[]])listener(event);},
  listenerCount(){return [...listeners.values()].reduce((sum,set)=>sum+set.size,0);},
 };
}
function harness(source,{missing=false,broken=false}={}){
 let now=1000,pages=0;const observers=[],win={...events(),performance:{now:()=>now},scrollY:80721},doc={...events(),defaultView:win,visibilityState:'visible'};
 class Observer {
  constructor(callback,options){if(broken)throw Error('observation unavailable');this.callback=callback;this.options=options;this.disconnected=false;observers.push(this);}
  observe(target){this.target=target;}
  disconnect(){this.disconnected=true;}
  fire(isIntersecting=true,target=this.target){this.callback([{target,isIntersecting}]);}
 }
 const start=source.indexOf('export function observeNewsStream(');assert.ok(start>=0,'actual shipped observer function exists');
 const observe=runInNewContext('('+source.slice(start).replace(/^export /u,'').replace(/^\/\/# sourceMappingURL=.*$/gmu,'')+')',{IntersectionObserver:missing?undefined:Observer,Element});
 const mount=(next=()=>pages++,restoreBoundary)=>{
  const sentinel=new Element('button',{'data-public-more':'true'});sentinel.ownerDocument=doc;
  const stop=observe(sentinel,next,restoreBoundary);return {sentinel,stop,observer:observers.at(-1)};
 };
 return {win,doc,mount,advanceTime:ms=>{now+=ms;},pages:()=>pages,observers};
}

for(const [name,source] of implementations){
 test(name+': a far duplicate boundary can be restored only by fresh downward intent and still needs actual intersection',()=>{
  const h=harness(source);let restores=0,pages=0;
  const current=h.mount(()=>pages++,()=>{restores++;h.win.scrollY=100;return true;});current.observer.fire(false);
  h.win.scrollY+=100;h.win.emit('scroll');current.observer.fire(false);
  h.win.emit('wheel',{isTrusted:false});h.win.emit('wheel',{deltaY:-100});h.win.emit('keydown',{key:'Enter'});
  h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});assert.equal(restores,0);assert.equal(pages,0);
  h.win.emit('touchmove',{touches:[{clientX:100,clientY:180}]});assert.equal(restores,1);assert.equal(pages,0);
  current.observer.fire(true);assert.equal(pages,1);current.observer.fire(true);h.win.emit('wheel');assert.equal(pages,1);
 });
 test(name+': restored intent survives later moves of the same swipe until the real observer responds',()=>{
  const h=harness(source);let restores=0,pages=0;
  const current=h.mount(()=>pages++,()=>{restores++;if(restores===1){h.win.scrollY=100;return true;}return false;});current.observer.fire(false);
  h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});h.win.emit('touchmove',{touches:[{clientX:100,clientY:180}]});
  h.win.scrollY+=20;h.win.emit('touchmove',{touches:[{clientX:100,clientY:160}]});h.win.emit('touchend',{touches:[]});
  assert.equal(pages,0);current.observer.fire(true);assert.equal(pages,1);assert.equal(h.win.listenerCount()+h.doc.listenerCount(),0);
 });
 test(name+': a refused, failed or canceled boundary restoration cannot manufacture continuation',()=>{
  for(const restore of [()=>false,()=>{throw Error('recovery unavailable');}]){
   const h=harness(source);let pages=0;const current=h.mount(()=>pages++,restore);current.observer.fire(false);
   h.win.emit('wheel');current.observer.fire(true);assert.equal(pages,0);current.stop();
  }
  const h=harness(source);let pages=0;const current=h.mount(()=>pages++,()=>{h.win.scrollY=100;return true;});current.observer.fire(false);
  h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});h.win.emit('touchmove',{touches:[{clientX:100,clientY:180}]});h.win.emit('touchcancel');
  current.observer.fire(true);assert.equal(pages,0);current.stop();
 });
 test(name+': continuation captures the active native touch before disconnecting its observer',()=>{
  const h=harness(source),inputs=[],current=h.mount(input=>inputs.push(input));current.observer.fire();
  h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});
  h.win.emit('touchmove',{touches:[{clientX:102,clientY:180}]});
  assert.equal(inputs.length,1);assert.equal(inputs[0].touch.x,102);assert.equal(inputs[0].touch.y,180);
  assert.equal(h.win.listenerCount()+h.doc.listenerCount(),0);
  h.win.emit('touchmove',{touches:[{clientX:102,clientY:100}]});assert.equal(inputs.length,1);
 });
 test(name+': continuation reached by released-touch inertia does not claim a held finger',()=>{
  const h=harness(source),inputs=[],current=h.mount(input=>inputs.push(input));current.observer.fire(false);
  h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});
  h.win.emit('touchmove',{touches:[{clientX:100,clientY:170}]});h.win.emit('touchend',{touches:[]});
  h.win.scrollY+=100;current.observer.fire();assert.equal(inputs.length,1);assert.equal(inputs[0].touch,null);
  assert.equal(h.win.listenerCount()+h.doc.listenerCount(),0);
 });
 test(name+': reload, programmatic scrolling and repeated intersecting renders cannot load a page without input',()=>{
  const h=harness(source);let previous;
  for(let index=0;index<8;index++){
   previous?.stop();previous=h.mount();previous.observer.fire();
   h.win.scrollY+=2000;h.win.emit('scroll');previous.observer.fire();h.advanceTime(100);
   assert.equal(h.pages(),0,'restored footer remains visible without authorizing another page');
  }
  previous.stop();assert.equal(h.win.listenerCount()+h.doc.listenerCount(),0);
 });
 test(name+': a fresh downward wheel can load once and the replacement observer starts unarmed',()=>{
  const h=harness(source);let current,pages=0;
  const render=()=>{current?.stop();if(pages>=5)return;current=h.mount(()=>{pages++;render();current.observer.fire();});current.observer.fire();};
  render();assert.equal(pages,0);h.win.emit('wheel');assert.equal(pages,1);
  for(let index=0;index<5;index++){current.observer.fire();h.win.scrollY+=500;h.win.emit('scroll');}
  assert.equal(pages,1);h.win.emit('wheel');assert.equal(pages,2);current.stop();
 });
 test(name+': scroll intent before intersection needs actual downward movement and expires',()=>{
  const h=harness(source),first=h.mount();first.observer.fire(false);h.win.emit('wheel');first.observer.fire();assert.equal(h.pages(),0);
  h.win.scrollY+=200;first.observer.fire();assert.equal(h.pages(),1);
  const next=h.mount();next.observer.fire(false);h.win.emit('wheel');h.win.scrollY+=200;h.advanceTime(1001);next.observer.fire();assert.equal(h.pages(),1);
  h.win.emit('wheel');assert.equal(h.pages(),2);next.stop();
 });
 test(name+': upward, horizontal, zoom and synthetic wheel input cannot authorize continuation',()=>{
  const h=harness(source),current=h.mount();current.observer.fire();
  for(const properties of [{deltaY:-100},{deltaY:0},{deltaY:4,deltaX:100},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isTrusted:false},{defaultPrevented:true}])h.win.emit('wheel',properties);
  current.observer.fire();assert.equal(h.pages(),0);h.win.emit('wheel');assert.equal(h.pages(),1);
 });
 test(name+': keyboard scrolling works outside controls without treating activation or repeat as scrolling',()=>{
  for(const key of ['ArrowDown','PageDown','End',' ']){const h=harness(source),current=h.mount();current.observer.fire();h.win.emit('keydown',{key});assert.equal(h.pages(),1,key);}
  const h=harness(source),current=h.mount();current.observer.fire();
  for(const properties of [{key:'Enter'},{key:'ArrowUp'},{key:'PageUp'},{key:'Home'},{key:' ',shiftKey:true},{key:'PageDown',repeat:true},{key:'PageDown',isTrusted:false}])h.win.emit('keydown',properties);
  assert.equal(h.pages(),0);current.stop();
 });
 test(name+': controls, editable regions and dialogs do not trigger background page loading',()=>{
  const h=harness(source),current=h.mount();current.observer.fire();
  const controls=[new Element('input'),new Element('textarea'),new Element('select'),new Element('button'),new Element('a',{href:'/'}),new Element('summary'),new Element('div',{contenteditable:'true'}),new Element('div',{role:'button'}),new Element('div',{role:'listbox'})];
  for(const target of controls)for(const key of [' ','Enter','PageDown'])h.win.emit('keydown',{target,key});
  for(const target of [controls[0],controls[1],controls[2],controls[6],controls[8]])h.win.emit('wheel',{target});
  for(const modal of [new Element('dialog'),new Element('div',{role:'dialog'}),new Element('div',{role:'alertdialog'})]){
   const target=new Element('p',{},modal);h.win.emit('wheel',{target});h.win.emit('keydown',{target});
   h.win.emit('touchstart',{target,touches:[{clientX:100,clientY:200}]});h.win.emit('touchmove',{target,touches:[{clientX:100,clientY:100}]});
  }
  assert.equal(h.pages(),0);current.stop();
 });
 test(name+': a later rejected trusted input cancels pending intent before delayed intersection',()=>{
  for(const [type,properties] of [
   ['wheel',{ctrlKey:true}],['wheel',{defaultPrevented:true}],['wheel',{target:new Element('input')}],
   ['wheel',{target:new Element('p',{},new Element('dialog'))}],
   ['keydown',{target:new Element('button'),key:' '}],['keydown',{target:new Element('select')}],
   ['keydown',{ctrlKey:true}],['keydown',{defaultPrevented:true}],
  ]){
   const h=harness(source),current=h.mount();current.observer.fire(false);h.win.emit('wheel');h.win.scrollY+=100;
   h.win.emit(type,properties);current.observer.fire();assert.equal(h.pages(),0,type);current.stop();
  }
 });
 test(name+': opening a dialog cancels pending intent even before another input event',()=>{
  const h=harness(source),current=h.mount();current.observer.fire(false);h.win.emit('wheel');h.win.scrollY+=100;
  h.doc.activeElement=new Element('button',{},new Element('dialog'));current.observer.fire();assert.equal(h.pages(),0);
  h.doc.activeElement=new Element();current.observer.fire();assert.equal(h.pages(),0);h.win.emit('wheel');assert.equal(h.pages(),1);
 });
 test(name+': a new single-finger upward swipe authorizes only one page',()=>{
  const h=harness(source),current=h.mount();current.observer.fire();h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});
  h.win.emit('touchmove',{touches:[{clientX:102,clientY:190}]});assert.equal(h.pages(),1);current.observer.fire();assert.equal(h.pages(),1);
  const next=h.mount();next.observer.fire();h.win.emit('touchmove',{touches:[{clientX:102,clientY:150}]});assert.equal(h.pages(),1,'the old gesture cannot arm a new observer');
  h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});h.win.emit('touchmove',{touches:[{clientX:100,clientY:180}]});assert.equal(h.pages(),2);
 });
 test(name+': momentum after a trusted swipe can reach the sentinel once within the existing intent deadline',()=>{
  for(const [elapsed,expected] of [[250,1],[1001,0]]){
   const h=harness(source),current=h.mount();current.observer.fire(false);
   h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});
   h.win.emit('touchmove',{touches:[{clientX:100,clientY:170}]});
   h.win.emit('touchend',{touches:[]});current.observer.fire();
   assert.equal(h.pages(),0,'intersection before actual downward movement does not trigger a page');
   h.advanceTime(elapsed);h.win.scrollY+=100;h.win.emit('scroll');
   assert.equal(h.pages(),expected);current.observer.fire();h.win.emit('scroll');assert.equal(h.pages(),expected);
   current.stop();
  }
 });
 test(name+': pinch, horizontal swipes, upward page movement and cancelled touch are not continuation',()=>{
  for(const [start,move] of [
   [[{clientX:100,clientY:200}],[{clientX:300,clientY:190}]],
   [[{clientX:100,clientY:200}],[{clientX:100,clientY:220}]],
   [[{clientX:100,clientY:200}],[{clientX:100,clientY:196}]],
   [[{clientX:100,clientY:200},{clientX:200,clientY:200}],[{clientX:100,clientY:100},{clientX:250,clientY:100}]],
  ]){
   const h=harness(source),current=h.mount();current.observer.fire();h.win.emit('touchstart',{touches:start});h.win.emit('touchmove',{touches:move});assert.equal(h.pages(),0);current.stop();
  }
  const h=harness(source),current=h.mount();current.observer.fire(false);h.win.emit('touchstart',{touches:[{clientX:100,clientY:200}]});h.win.emit('touchmove',{touches:[{clientX:100,clientY:180}]});h.win.emit('touchcancel');h.win.scrollY+=50;current.observer.fire();assert.equal(h.pages(),0);current.stop();
 });
 test(name+': hidden documents, focus loss and disconnected sentinels do not use queued intent',()=>{
  const h=harness(source),current=h.mount();current.observer.fire(false);h.win.emit('wheel');h.doc.visibilityState='hidden';h.doc.emit('visibilitychange');h.win.scrollY+=200;current.observer.fire();h.win.emit('wheel');assert.equal(h.pages(),0);
  h.doc.visibilityState='visible';h.doc.emit('visibilitychange');current.observer.fire();assert.equal(h.pages(),0);
  current.observer.fire(false);h.win.emit('wheel');h.win.emit('blur');h.win.scrollY+=200;current.observer.fire();assert.equal(h.pages(),0);
  current.sentinel.isConnected=false;h.win.emit('wheel');assert.equal(h.pages(),0);current.stop();
 });
 test(name+': cleanup removes all listeners and queued observer callbacks stay inert',()=>{
  const h=harness(source),current=h.mount();current.observer.fire(false);h.win.emit('wheel');current.stop();current.stop();h.win.scrollY+=200;current.observer.fire();h.win.emit('wheel');
  assert.equal(h.pages(),0);assert.equal(current.observer.disconnected,true);assert.equal(h.win.listenerCount()+h.doc.listenerCount(),0);
  for(const options of [{missing:true},{broken:true}]){const unavailable=harness(source,options),watch=unavailable.mount();watch.stop();assert.equal(unavailable.pages(),0);assert.equal(unavailable.win.listenerCount()+unavailable.doc.listenerCount(),0);}
 });
 test(name+': the actual manual click handler remains independent of automatic intent',()=>{
  const h=harness(source),current=h.mount();current.observer.fire();let click,manual=0;
  const registration=browser.match(/required\s*\('#discovery'\)\.addEventListener\('click',\s*event\s*=>\s*\{[\s\S]*?\n\}\);/u)?.[0];assert.ok(registration,'actual browser click registration');
  const newsContinuation=name==='typed'?new NewsContinuation():new PublicContinuation();
  runInNewContext(registration,{Element,newsContinuation,required:()=>({addEventListener(type,handler){assert.equal(type,'click');click=handler;}}),showNewsPage:focus=>{assert.equal(focus,true);manual++;}});
  h.win.emit('keydown',{key:' ',target:current.sentinel});click({target:current.sentinel});current.observer.fire();
  assert.equal(manual,1);assert.equal(h.pages(),0,'button activation cannot also arm automatic continuation');current.stop();
 });
}
