import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {selectFiniteNewsEdition} from '../.build/src/iceo/news-edition-order.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {newsSelectionIdentity,validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {createNewsStorySourcesState,appendNewsStorySources} from '../.build/src/iceo/news-story-browser.js';
import {handleNewsPage} from '../.build/api/news-page.js';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {NEWS_SOURCES} from '../.build/src/iceo/news-sources.js';
import {newsCard} from '../.build/src/local/service.js';
import {NOW,hash,article,local,epoch,CorpusMemoryStore,CATEGORIES} from './fixtures/news-corpus.mjs';

const KEY='test-only-finite-news-writer-123456789012345678901234567890';
const lexical=(a,b)=>a<b?-1:a>b?1:0;
const criteria={identity:item=>item.identity,comparePriority:(a,b)=>b.priority-a.priority,compareStable:(a,b)=>lexical(a.id,b.id)};
const row=(id,category,topic,publisher,priority=1,story=id)=>({id,priority,identity:{category,topic,publisher,story}});
const query=(selection='nf',overrides={})=>({language:'ro',sourceScope:'all',cityId:null,filter:'all',cursor:null,selection,...overrides});
function publication(index,publisher,url,title,topic='other'){
 const definition=NEWS_SOURCES.find(source=>source.id==='news-'+topic&&source.topic===topic)??NEWS_SOURCES.find(source=>source.topic===topic&&source.id!=='editorial-frontpage');assert.ok(definition,'the fixture topic has an actual source registry binding');
 const card={...article(index),id:hash(url).slice(0,24),identity:url,sourceUrl:url,publisher,title,topic,sourceIds:[definition.id],attribution:'Source: '+publisher+'. Open the original publication.'};
 card.contentHash=hash(cardContent(card));return card;
}
function unique(items){
 const identities=items.map(item=>newsSelectionIdentity(item,item.story?.key??item.key));
 assert.ok(identities.every(Boolean));
 for(const field of ['category','topic','publisher','story'])assert.equal(new Set(identities.map(item=>item[field])).size,items.length,field+' never repeats');
}
function service(cards,locals=[]){
 const stored=epoch(cards,locals),store=new CorpusMemoryStore([stored]);
 return {stored,store,reader:new NewsPageService(store,KEY,()=>NOW+1000)};
}

test('finite selection reserves category, raw topic, normalized publisher and story without recycling a tail',()=>{
 const input=[row('strong','culture','culture','Publisher A',3),row('category-conflict','culture','science','Publisher B',2),
  row('topic-conflict','sport','culture','Publisher C',2),row('publisher-conflict','health','health',' PUBLISHER A ',2),
  row('story-conflict','justice','regulation','Publisher D',2,'strong'),row('eligible','economy','business','Publisher E',1),
  ...Array.from({length:150},(_,i)=>row('tail-'+i,'culture','culture','Publisher A'))];
 const before=JSON.stringify(input),selected=selectFiniteNewsEdition(input,criteria);
 assert.deepEqual(selected.map(item=>item.id),['strong','eligible']);assert.equal(JSON.stringify(input),before);assert.ok(Object.isFrozen(selected));
});
test('full-corpus priority is considered before any twenty-card projection',()=>{
 const input=[...Array.from({length:45},(_,i)=>row('early-'+i,'science','science','Early publisher',1)),
  row('late-critical','health','health','Late publisher',3)];
 const selected=selectFiniteNewsEdition(input,criteria);
 assert.equal(selected[0].id,'late-critical');assert.equal(selected.length,2);
 for(const variant of [[...input].reverse(),[...input.slice(20),...input.slice(0,20)]])
  assert.deepEqual(selectFiniteNewsEdition(variant,criteria),selected);
});
test('a same-context visible prefix reserves all four identities and strongest-first can honestly reduce coverage',()=>{
 const first=row('first','culture','culture','A',3),other=row('other','sport','sport','B',1);
 const next=[row('new-source-same-category','culture','science','C',3),row('new-category-same-source','health','health','A',3),
  row('new-category-same-topic','justice','culture','D',3),other];
 assert.deepEqual(selectFiniteNewsEdition(next,criteria,[first]),[other]);
 assert.deepEqual(selectFiniteNewsEdition([first,row('sports','sport','sport','A',2),row('cultural-alternate','culture','culture','B',2)],criteria),[first],
  'no weaker replacement is silently substituted to claim maximum category coverage');
});
test('unknown identities are omitted; supplied identities, bounds and finite comparators are validated',()=>{
 assert.deepEqual(selectFiniteNewsEdition([{id:'unknown',priority:3,identity:null},row('known','other','other','Known')],criteria).map(item=>item.id),['known']);
 assert.throws(()=>selectFiniteNewsEdition([row('bad','science','','Known')],criteria),/IDENTITY_INVALID/);
 assert.throws(()=>selectFiniteNewsEdition(Array(5001).fill(row('many','science','science','Known')),criteria),/INPUT_INVALID/);
 assert.throws(()=>selectFiniteNewsEdition([row('a','A','A','A'),row('b','B','B','B')],{...criteria,comparePriority:()=>NaN}),/COMPARISON_INVALID/);
 assert.throws(()=>selectFiniteNewsEdition([],criteria,[row('a','A','A','Same'),row('b','B','B',' same ')]),/PREFIX_INVALID/);
});
test('unmarked finite readers keep raw primary categories unique and bind that ordering to source cursors',async()=>{
 const reports=(publisher,base,title,topic,section,start)=>Array.from({length:9},(_,i)=>{
  const card=publication(start+i,publisher,base+(start+i),title,topic);
  card.date=new Date(NOW-1000-i*60000).toISOString();
  if(i!==0)card.articleSubject={basis:'publisher-jsonld',articleUrl:card.sourceUrl,sections:[section],keywords:[]};
  card.contentHash=hash(cardContent(card));return card;
 });
 const cards=[
  ...reports('DW','https://www.dw.com/en/controlled/a-','The complete results of the Fairbourne project are announced to the public today','science','Science',12591500),
  ...reports('BBC','https://www.bbc.com/news/articles/','The committee publishes the final observations from the Thornden field survey','business','Education',88201000),
 ];
 const {reader}=service(cards),request=query(),current=await reader.read(request);
 assert.equal(current.items.length,2,'all distinct displayed categories remain eligible on the negotiated wire');
 assert.ok(current.items.every(item=>item.category===null&&item.story.categories.length===1),'raw and displayed categories differ for both stories');
 assert.equal(new Set(current.items.map(item=>item.story.categories[0])).size,2);
 const legacy=await reader.read(request,true);
 assert.equal(legacy.items.length,1,'the legacy reader only supports one null raw primary');
 assert.equal(legacy.articleTotal,9);assert.equal(legacy.total,1);assert.equal(legacy.filteredTotal,1);
 assert.equal(validNewsPage(legacy,NOW+1000),true);
 const sourceSet=async item=>{
  let token=item.story.nextSourcesCursor;assert.ok(token);
  const urls=new Set([item.card.sourceUrl,...item.story.related.map(x=>x.card.sourceUrl)]);
  while(token){const page=await reader.readSources(token);for(const source of page.sources)urls.add(source.card.sourceUrl);token=page.nextCursor;}
  assert.equal(urls.size,9);return urls;
 };
 const retained=current.items.find(item=>item.key===legacy.items[0].key);
 assert.notEqual(retained.story.nextSourcesCursor,legacy.items[0].story.nextSourcesCursor,'both signed cursor dialects remain different even for the same event');
 assert.deepEqual(await sourceSet(legacy.items[0]),await sourceSet(retained));
 assert.deepEqual(await reader.read(request),current,'warm legacy cache does not change negotiated edition');
 const cold=service(cards).reader;assert.deepEqual(await cold.read(request,true),legacy);assert.deepEqual(await cold.read(request),current);
 assert.deepEqual(await reader.read(query('browse'),true),await reader.read(query('browse')),'browse uses the same edition for either generation');
});
test('reviewed publisher URL aliases share one identity and unreviewed sources cannot create NF slots',()=>{
 const title='Researchers publish a new telescope study';
 const a=publication(1,'BBC','https://www.bbc.com/news/articles/controlled-1',title,'science');
 const b=publication(2,'BBC','https://bbc.co.uk/news/articles/controlled-2',title,'technology');
 const original=card=>({kind:'global',key:'article:'+card.id,category:'13000000',card});
 assert.equal(newsSelectionIdentity(original(a)).publisher,newsSelectionIdentity(original(b)).publisher);
 assert.equal(newsSelectionIdentity(original({...a,sourceUrl:'https://unknown.invalid/article'})),null);
 assert.equal(newsSelectionIdentity(original({...a,topic:undefined})),null);
 const localRecord=local(1),localCard=newsCard(localRecord.snapshot.articles[0],localRecord.city);
 assert.equal(newsSelectionIdentity({kind:'local',key:'local:'+localCard.id,category:null,card:localCard}).topic,localCard.news.topic);
 assert.equal(newsSelectionIdentity({kind:'local',key:'local:'+localCard.id,category:null,card:{...localCard,sourceUrl:a.sourceUrl}}),null);
});

test('NF reports the true finite count while explicit browsing retains every eligible story and cursor',async()=>{
 const cards=Array.from({length:65},(_,i)=>article(i+100,{category:Object.keys(CATEGORIES)[i%18]}));
 const {reader,stored}=service(cards),before=JSON.stringify(stored),nf=await reader.read(query());
 assert.equal(nf.selection,'nf');assert.equal(nf.total,1,'one raw other topic and one publisher can provide only one NF card');
 assert.equal(nf.items.length,1);assert.equal(nf.nextCursor,null);assert.equal(nf.articleTotal,1);unique(nf.items);
 assert.equal(Object.values(nf.counts).reduce((a,b)=>a+b,0),1);
 const browse=await reader.read(query('browse'));assert.equal(browse.total,65);assert.equal(browse.items.length,20);assert.ok(browse.nextCursor);
 await assert.rejects(reader.read(query('nf',{cursor:browse.nextCursor})),/NEWS_CONTEXT_MISMATCH/);
 const second=await reader.read(query('browse',{cursor:browse.nextCursor}));assert.equal(second.items.length,20);
 assert.equal(new Set([...browse.items,...second.items].map(item=>item.key)).size,40);
 const category=nf.items[0].category??'other',focused=await reader.read(query('browse',{filter:category}));
 assert.ok(focused.total>=focused.filteredTotal);assert.ok(focused.items.every(item=>(item.category??'other')===category));
 assert.equal(JSON.stringify(stored),before);assert.equal(validNewsPage(nf,NOW+1000),true);
});
test('NF selects a late major development before neutral cards and retains exact local and global originals',async()=>{
 const fillers=Array.from({length:48},(_,i)=>article(i+300));
 const major=publication(501,'Reuters','https://www.reuters.com/world/controlled-ceasefire-2026-11-22/',
  'Ceasefire agreement takes effect after negotiations end','world');
 const localRecord=local(2),{reader,stored}=service([...fillers,major],[localRecord]),before=JSON.stringify(stored);
 const page=await reader.read(query('nf',{cityId:localRecord.city.id}));
 assert.equal(page.items[0].card.id,major.id);assert.equal(page.items[0].nf.development,3);
 assert.ok(page.items.some(item=>item.kind==='local'));unique(page.items);
 assert.equal(page.items.filter(item=>item.kind==='local').length,1);assert.equal(page.nextCursor,null);
 assert.equal(validNewsPage(page,NOW+1000,localRecord.city),true);assert.equal(JSON.stringify(stored),before);
});
test('one multi-source event stays one NF card and its signed source continuation binds the selection mode',async()=>{
 const records=Array.from({length:8},(_,index)=>{
  const card=index%2?publication(600+index,'BBC','https://www.bbc.com/news/articles/controlled-cve-'+index,
   'Researchers disclose CVE-2026-43111 in a browser security report '+index,'digital-life')
   :publication(600+index,'DW','https://www.dw.com/en/controlled-cve-'+index+'/a-'+(12500600+index),
    'Researchers disclose CVE-2026-43111 in a browser security report '+index,'digital-life');
  card.contentHash=hash(cardContent(card));return card;
 });
 const culture=publication(699,'The Guardian','https://www.theguardian.com/culture/2026/nov/22/controlled-culture-699','Concert opens a cultural festival','culture');
 const {reader,stored}=service([...records,culture]),before=JSON.stringify(stored),page=await reader.read(query());
 assert.equal(page.total,2);assert.equal(page.items.length,2);const item=page.items.find(value=>value.story?.sourceTotal===8);assert.ok(item);
 assert.equal(item.story.sourceTotal,8);assert.ok(item.story.nextSourcesCursor);
 const continuation=await reader.readSources(item.story.nextSourcesCursor);assert.equal(continuation.selection,'nf');
 const incomplete=structuredClone(page);
 delete incomplete.items.find(row=>row.story).story.citationKeys;
 assert.equal(validNewsPage(incomplete,NOW+1000),false,'a truncated group must attest its paginated publishers and topics');
 const state=createNewsStorySourcesState(item,page,NOW+1000);assert.ok(state);
 assert.equal(createNewsStorySourcesState({...item,card:{...item.card,title:'An unrelated original'}},page,NOW+1000),null,'NF disclosure requires exact membership in its validated complete page');
 assert.equal(createNewsStorySourcesState(item,{...page,items:[item]},NOW+1000),null,'a source panel cannot use a truncated NF response');
 assert.ok(appendNewsStorySources(state,continuation,NOW+1000));
 assert.equal(appendNewsStorySources(state,{...continuation,selection:'browse'},NOW+1000),null);
 assert.equal(JSON.stringify(stored),before);
});
test('selection query is closed and NF cannot silently become a category browsing request',()=>{
 assert.equal(parseNewsPageRequest('/api/news-page?lang=ro&selection=nf').selection,'nf');
 assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=ro&selection=all'),/QUERY_INVALID/);
 assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=ro&selection=nf&selection=browse'),/QUERY_INVALID/);
 assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=ro&selection=nf&category=13000000'),/QUERY_INVALID/);
});

test('a finite home edition reserves the publishers and topics of every cited report across a refresh',async()=>{
 const reports=Array.from({length:8},(_,i)=>publication(1300+i,'BBC','https://www.bbc.com/news/articles/controlled-cve-'+i,
  'Researchers disclose CVE-2026-43111 in a browser security report '+i,'digital-life'));
 const additional=publication(1350,'DW','https://www.dw.com/en/controlled-security/a-12501350',
  'A new browser security report confirms CVE-2026-43111','science');
 const samePublisher=publication(1351,'DW','https://www.dw.com/en/controlled-festival/a-12501351','Concert opens a cultural festival in the city','culture');
 const sameTopic=publication(1352,'Reuters','https://www.reuters.com/world/controlled-health-1352/',
  'New hospital opens after a clinical trial','science');
 const other=publication(1353,'The Guardian','https://www.theguardian.com/sport/2026/nov/22/controlled-sport-1353',
  'Football team wins the championship after the final match','sport');
 const first=epoch([reports[0]],[],{id:'1299'}),store=new CorpusMemoryStore([first]);
 const server=new NewsPageService(store,KEY,()=>NOW+1000);
 const context={language:'ro',cityId:null,countryCode:'RO',geographicHome:true,sourceScope:'all',filter:'all',selection:'nf'};
 const model=new NewsContinuation(async url=>new Response(JSON.stringify(await server.read(parseNewsPageRequest(url))),
  {headers:{'content-type':'application/json'}}),()=>NOW+1000);
 await model.start(context);
 const group=model.view().items[0];assert.equal(group.card.id,reports[0].id);
 const enriched=epoch([...reports,additional],[],{id:'1300'});store.epochs.set(enriched.epoch,enriched);store.latest=enriched.epoch;
 await model.start(context,true);
 assert.equal(model.currentSourcesFor(group.key)?.item.story?.sourceTotal,9);
 const fresh=epoch([samePublisher,sameTopic,other],[],{id:'1301'});store.epochs.set(fresh.epoch,fresh);store.latest=fresh.epoch;
 await model.start(context,true);
 assert.equal(model.view().error,null);
 assert.deepEqual(model.view().items.map(item=>item.card.id),[group.card.id,other.id]);
 const combined=service([...reports,additional,samePublisher,sameTopic,other]).reader;
 for(const {code:language} of LOCALES){
  const page=await combined.read({...context,language,cursor:null});
  const seen=new Set();
  for(const item of page.items){
   const sources=[item,...(item.story?.related??[])];let cursor=item.story?.nextSourcesCursor;
   while(cursor){const next=await combined.readSources(cursor);sources.push(...next.sources);cursor=next.nextCursor;}
   const keys=new Set(sources.flatMap(source=>['publisher:'+source.card.publisher,'topic:'+source.card.topic]));
   for(const key of keys){assert.ok(!seen.has(key),'repeated '+key);seen.add(key);}
  }
 }
});

test('same-context NF refresh preserves its visible prefix and never clears used category topic publisher or story',async()=>{
 const science=publication(701,'DW','https://www.dw.com/en/controlled-science/a-12500701','Quantum computing research result is published','science');
 const health=publication(702,'BBC','https://www.bbc.com/news/articles/controlled-health-702','Vaccines reach hospitals after a new clinical study','health');
 const first=epoch([science,health],[],{id:'701'}),store=new CorpusMemoryStore([first]),server=new NewsPageService(store,KEY,()=>NOW+1000);
 const requested=[];const fetcher=async url=>{
  const parsed=parseNewsPageRequest(url);requested.push(parsed);
  return new Response(JSON.stringify(await server.read(parsed)),{headers:{'content-type':'application/json'}});
 };
 const context={language:'ro',sourceScope:'all',cityId:null,filter:'all',selection:'nf'};
 const model=new NewsContinuation(fetcher,()=>NOW+1000);await model.start(context);
 const prefix=model.view().items;assert.equal(prefix.length,2);unique(prefix);
 const repeatedCategory=publication(703,'Reuters','https://www.reuters.com/technology/controlled-research-703/',
  'Researchers publish a new quantum computing discovery','technology');
 const culture=publication(704,'The Guardian','https://www.theguardian.com/culture/2026/nov/22/controlled-festival-704',
  'Concert opens a cultural festival in the city','culture');
 const next=epoch([science,health,repeatedCategory,culture],[],{id:'702'});store.epochs.set(next.epoch,next);store.latest=next.epoch;
 await model.start(context,true);let view=model.view();
 assert.equal(view.error,null);assert.deepEqual(view.items.slice(0,prefix.length),prefix);unique(view.items);
 assert.ok(view.items.some(item=>item.card.id===culture.id));assert.equal(view.items.some(item=>item.card.id===repeatedCategory.id),false);
 assert.equal(view.rounds.length,1);assert.equal(view.rounds[0].complete,true);assert.equal(view.queuedCount,0);assert.equal(view.canContinue,false);
 const count=view.items.length;await model.start(context,true);view=model.view();assert.equal(view.items.length,count);unique(view.items);
 assert.ok(requested.every(request=>request.selection==='nf'));
});

test('a closer evidenced event wins a finite home slot before the strongest conflicting distant report',async()=>{
 const place=local(1).city;
 const reports=[
  'Floods hit London after a state of emergency is declared',
  'Floods hit Romania',
  'Spitalul se redeschide în București',
  'Incendiu în cartierul Drumul Taberei din București',
 ].map((title,i)=>publication(1400+i,'BBC','https://www.bbc.com/news/articles/controlled-events-'+i,title,'world'));
 const context={cityId:place.id,countryCode:'RO',cityConfirmed:true,geographicHome:true,neighborhood:'Drumul Taberei',period:'today'};
 for(let end=reports.length;end>=1;end--){
  const items=reports.slice(0,end);
  const expected=['international','national','local','neighborhood'][end-1];
  const {reader}=service(items);
  for(const {code:language} of LOCALES){
   const page=await reader.read(query('nf',{...context,language}));
   assert.equal(page.day.timeZone,place.timezone);
   assert.equal(page.total,1);
   assert.equal(page.items[0].card.id,items.at(-1).id,expected);
   assert.equal(page.coverage[expected],1);
  }
 }
});

test('Today drops the retained finite reading precisely at midnight in the chosen city',async()=>{
 const place=local(1).city,boundary=Date.parse('2026-11-22T22:00:00.000Z');
 let now=boundary-1000;
 const old=article(1450,{now,published:now-5000}),first=epoch([old],[],{now,id:'1450'});
 const store=new CorpusMemoryStore([first]),server=new NewsPageService(store,KEY,()=>now);
 const model=new NewsContinuation(async url=>new Response(JSON.stringify(await server.read(parseNewsPageRequest(url))),
  {headers:{'content-type':'application/json'}}),()=>now);
 const context={language:'ro',cityId:place.id,countryCode:'RO',cityConfirmed:true,city:place,period:'today',geographicHome:true,sourceScope:'all',filter:'all',selection:'nf'};
 await model.start(context);
 assert.equal(model.view().page.day.end,new Date(boundary).toISOString());
 assert.deepEqual(model.view().items.map(item=>item.card.id),[old.id]);
 now=boundary;
 assert.deepEqual(model.view().items,[]);
 now+=5000;
 const fresh=article(1451,{now,published:now-1000}),next=epoch([old,fresh],[],{now,id:'1451'});store.epochs.set(next.epoch,next);store.latest=next.epoch;
 await model.start(context,true);
 assert.equal(model.view().error,null);
 assert.equal(model.view().page.day.start,new Date(boundary).toISOString());
 assert.deepEqual(model.view().items.map(item=>item.card.id),[fresh.id]);
});
test('a browsing response cannot be accepted by an NF reader even when its other edition fields agree',async()=>{
 const {reader}=service([article(801)]),browse=await reader.read(query('browse'));
 const model=new NewsContinuation(async()=>new Response(JSON.stringify(browse),{headers:{'content-type':'application/json'}}),()=>NOW+1000);
 await model.start({language:'ro',sourceScope:'all',cityId:null,filter:'all',selection:'nf'});
 assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,[]);
});

test('explicit NF refresh replaces a same-category older story only after a complete valid new edition',async()=>{
 const older=publication(901,'DW','https://www.dw.com/en/controlled-older-health/a-12500901','Vaccines reach hospitals','health');
 const first=epoch([older],[],{id:'901'}),store=new CorpusMemoryStore([first]),server=new NewsPageService(store,KEY,()=>NOW+1000);
 let held=null,hold=false;const caches=[];const fetcher=async(url,options)=>{
  caches.push(options.cache);const page=await server.read(parseNewsPageRequest(url));
  if(hold)return new Promise(resolve=>{held=()=>resolve(new Response(JSON.stringify(page),{headers:{'content-type':'application/json'}}));});
  return new Response(JSON.stringify(page),{headers:{'content-type':'application/json'}});
 };
 const context={language:'ro',sourceScope:'all',cityId:null,filter:'all',selection:'nf'};
 const model=new NewsContinuation(fetcher,()=>NOW+1000);await model.start(context);
 const before=model.view(),newer=publication(902,'BBC','https://www.bbc.com/news/articles/controlled-emergency-902',
  'WHO declares a global health emergency','health');
 const next=epoch([older,newer],[],{id:'902'});store.epochs.set(next.epoch,next);store.latest=next.epoch;hold=true;
 const refreshing=model.refreshFiniteEdition();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(model.view().items,before.items,'old cards remain readable while the fresh edition is pending');
 assert.equal(model.view().loading,true);assert.equal(caches.at(-1),'no-store');assert.ok(held);held();await refreshing;
 const after=model.view();assert.equal(after.error,null);assert.equal(after.items.length,1);assert.equal(after.items[0].card.id,newer.id);
 assert.notEqual(after.readingId,before.readingId);assert.equal(after.retainedCount,0);assert.equal(after.canContinue,false);unique(after.items);
});
test('failed or invalid explicit NF refresh retains the exact prior page cards and reading identity',async()=>{
 const {reader}=service([article(950)]);let fail=false,invalid=false;
 const fetcher=async url=>{
  if(fail)return new Response('unavailable',{status:503,headers:{'content-type':'text/plain'}});
  const page=await reader.read(parseNewsPageRequest(url));
  return new Response(JSON.stringify(invalid?{...page,selection:'browse'}:page),{headers:{'content-type':'application/json'}});
 };
 const model=new NewsContinuation(fetcher,()=>NOW+1000);await model.start({language:'ro',sourceScope:'all',cityId:null,filter:'all',selection:'nf'});
 const before=model.view();fail=true;await model.refreshFiniteEdition();let after=model.view();
 assert.equal(after.error,'unavailable');assert.equal(after.page,before.page);assert.equal(after.items,before.items);assert.equal(after.readingId,before.readingId);
 fail=false;invalid=true;await model.refreshFiniteEdition();after=model.view();
 assert.equal(after.error,'invalid');assert.equal(after.page,before.page);assert.equal(after.items,before.items);assert.equal(after.readingId,before.readingId);
});
test('a language or geography context change aborts and discards a staged NF refresh result',async()=>{
 const {reader}=service([article(980)]);let held=null,signal=null,hold=false;
 const fetcher=async(url,options)=>{
  const page=await reader.read(parseNewsPageRequest(url));
  if(hold){hold=false;signal=options.signal;return new Promise(resolve=>{held=()=>resolve(new Response(JSON.stringify(page),{headers:{'content-type':'application/json'}}));});}
  return new Response(JSON.stringify(page),{headers:{'content-type':'application/json'}});
 };
 const model=new NewsContinuation(fetcher,()=>NOW+1000),context={language:'ro',sourceScope:'all',cityId:null,filter:'all',selection:'nf'};
 await model.start(context);hold=true;const refresh=model.refreshFiniteEdition();await new Promise(resolve=>setImmediate(resolve));
 assert.ok(held);const city=local(1).city;await model.start({...context,language:'ar',cityId:city.id,city});
 assert.equal(signal.aborted,true);const switched=model.view();assert.equal(switched.page.language,'ar');assert.equal(switched.page.cityId,city.id);
 held();await refresh;assert.equal(model.view().page,switched.page);assert.equal(model.view().items,switched.items);unique(model.view().items);
});

test('an NF response truncated below its declared finite count is rejected before initial reading acceptance',async()=>{
 const {reader}=service([article(990)]),page=await reader.read(query()),truncated={...page,items:[]};
 assert.equal(page.total,1);assert.equal(validNewsPage(truncated,NOW+1000),false);
 const model=new NewsContinuation(async()=>new Response(JSON.stringify(truncated),{headers:{'content-type':'application/json'}}),()=>NOW+1000);
 await model.start({language:'ro',sourceScope:'all',cityId:null,filter:'all',selection:'nf'});
 assert.equal(model.view().error,'invalid');assert.deepEqual(model.view().items,[]);
});

test('the first new event after the daily opening changes category, topic and publisher when the collection allows it',async()=>{
 const cards=Array.from({length:51},(_,index)=>index%2
  ?publication(27000+index,'DW','https://www.dw.com/en/controlled-science-'+index+'/a-'+(12527000+index),CATEGORIES['13000000']+' '+index,'science')
  :publication(27000+index,'The Guardian','https://www.theguardian.com/culture/2026/nov/22/controlled-culture-'+index,CATEGORIES['01000000']+' '+index,'culture'));
 const {reader}=service(cards),model=new NewsContinuation(async url=>Response.json(await reader.read(parseNewsPageRequest(url))),()=>NOW+1000);
 const context={cityId:null,countryCode:null,language:'en',filter:'all',sourceScope:'all',selection:'nf',geographicHome:true,period:'today'};
 await model.start(context);
 const opening=model.view().items;assert.equal(opening.length,2);
 const previous=newsSelectionIdentity(opening.at(-1));assert.ok(previous);
 await model.expandDailyReading();
 const expanded=model.view();assert.equal(expanded.error,null);assert.equal(expanded.page.afterDaily,true);
 assert.deepEqual(expanded.items.slice(0,opening.length),opening);
 const next=newsSelectionIdentity(expanded.items[opening.length]);assert.ok(next);
 for(const field of ['category','topic','publisher'])assert.notEqual(next[field],previous[field],field);
 for(let remaining=3;remaining>0&&model.view().canContinue;remaining--){await model.next();assert.equal(model.view().error,null);}
 assert.equal(model.view().newsExhausted,true);assert.equal(model.view().items.length,cards.length);
 assert.equal(new Set(model.view().items.map(item=>item.card.sourceUrl)).size,cards.length);
});


test('a single daily swipe pins a still-live opening across writer rollover and aligns a genuinely expired opening within the fresh geographic round',async()=>{
 const context={cityId:null,countryCode:null,language:'en',filter:'all',sourceScope:'all',selection:'nf',geographicHome:true,period:'today'};
 const report=(kind,id)=>kind==='science'
  ?publication(id,'DW','https://www.dw.com/en/controlled-science-'+id+'/a-'+(12527000+id),CATEGORIES['13000000']+' '+id,'science')
  :publication(id,'The Guardian','https://www.theguardian.com/culture/2026/nov/22/controlled-culture-'+id,CATEGORIES['01000000']+' '+id,'culture');
 const freshCards=Array.from({length:24},(_,i)=>report(i%2?'culture':'science',27500+i));
 const freshEpoch=epoch(freshCards,[],{id:'2',revision:2});
 const freshService=new NewsPageService(new CorpusMemoryStore([freshEpoch]),KEY,()=>NOW+3000);
 const ordinary=await freshService.read({...context,selection:'browse',cursor:null,afterDaily:true});
 const tailTopic=ordinary.items[0].card.topic,otherTopic=tailTopic==='science'?'culture':'science';
 for(const expired of [false,true]){
  const oldCards=Array.from({length:3},(_,i)=>report(tailTopic,27600+i)),oldEpoch=epoch(oldCards);
  const store=new CorpusMemoryStore([{...oldEpoch,expiresAt:new Date(NOW+2000).toISOString()}]);let now=NOW+1000;
  const service=new NewsPageService(store,KEY,()=>now),requests=[];
  const model=new NewsContinuation(async url=>{
   const query=parseNewsPageRequest(url),captured={statusCode:0,headers:{},body:'',
    setHeader(name,value){this.headers[name]=value;},end(body=''){this.body=body;}};
   await handleNewsPage({method:'GET',url,headers:{}},captured,service,()=>now);
   requests.push({query,status:captured.statusCode});
   return new Response(captured.body,{status:captured.statusCode,headers:captured.headers});
  },()=>now);
  await model.start(context);
  const opening=model.view();assert.equal(opening.error,null);assert.equal(opening.items.length,1);assert.equal(opening.page.nextCursor,null);
  store.epochs.set(freshEpoch.epoch,freshEpoch);store.latest=freshEpoch.epoch;
  if(expired){now=NOW+3000;assert.equal(model.view().error,'expired');}
  assert.equal(model.view().canExpand,true);
  await model.expandDailyReading();
  const result=model.view();assert.equal(result.error,null);assert.equal(result.page.afterDaily,true);
  assert.deepEqual(result.items.slice(0,opening.items.length),opening.items);
  assert.equal(result.page.epoch,expired?'2':'1');assert.equal(requests[1].query.afterDaily,true);assert.ok(requests[1].query.cursor);
  if(expired){
   assert.deepEqual(requests.map(entry=>entry.status),[200,410,200]);assert.equal(requests[2].query.cursor,null);
   assert.equal(result.items[1].card.topic,otherTopic,'the same-scope fresh opening has a fully disjoint alternative');
   assert.equal(result.retainedCount,1);
   await model.next();assert.equal(model.view().newsExhausted,true);
   assert.deepEqual(new Set(model.view().items.map(item=>item.card.sourceUrl)),new Set([opening.items[0].card.sourceUrl,...freshCards.map(card=>card.sourceUrl)]));
  }else{
   assert.deepEqual(requests.map(entry=>entry.status),[200,200]);assert.equal(result.items.length,oldCards.length);
   assert.equal(result.page.startedAt,opening.page.startedAt);
  }
 }
});

test('a renewed complete inventory uses the actual previous news at every geographic round boundary',async()=>{
 const publishers=[['DW','https://www.dw.com/en/'],['BBC','https://www.bbc.com/news/articles/'],['The Guardian','https://www.theguardian.com/world/2026/dec/09/'],
  ['Associated Press','https://apnews.com/article/'],['Al Jazeera','https://www.aljazeera.com/news/2026/12/9/'],['France 24','https://www.france24.com/en/']];
 const topics=['science','work-education','business','environment','health','sport'];
 const headlines=['Quantum computing laboratory confirms detector sensitivity','Students receive scholarships for the new school year',
  'Inflation report records price changes across the market','Wildlife conservation project begins in a protected forest',
  'Vaccines reach hospitals under a new public health programme','Football team wins championship after dramatic final'];
 const names=['Alder','Birch','Cedar','Dogwood','Elm','Fir','Ginkgo','Hazel','Iris','Juniper','Kalmia','Larch','Magnolia','Neroli','Oak','Pine','Quince'];
 const profiles=[[4,2,1],[5,5,3],[4,5,5],[1,4,5],[5,5,2],[2,2,0],[1,4,5],[4,5,5],[3,0,1],[1,1,1],[4,3,2],[5,5,5],[0,2,3],[0,4,3],[3,0,2],[4,1,2],[0,0,1]];
 const cards=profiles.map(([category,topic,pub],i)=>{
  const [publisher,url]=publishers[pub],id=91000+i;
  const card=publication(id,publisher,url+'controlled-city-desk-'+id,names[i]+' report '+headlines[category],topics[topic]);
  card.date=new Date(NOW-(i===15?8000:i===16?9000:100000+i*1000)).toISOString();
  card.contentHash=hash(cardContent(card));return card;
 });
 const context={cityId:null,countryCode:'RO',language:'ro',sourceScope:'all',filter:'all',selection:'nf',geographicHome:true,period:'today'};
 const dimensions=['category','topic','publisher'];
 for(const size of [16,17]){
  const old=epoch(cards.slice(0,15));let now=NOW+1000;
  const store=new CorpusMemoryStore([{...old,expiresAt:new Date(NOW+2000).toISOString()}]),service=new NewsPageService(store,KEY,()=>now);
  const model=new NewsContinuation(async url=>{
   let token;try{
    const page=await service.read(parseNewsPageRequest(url),false,value=>{token=value;});
    return Response.json(page,{headers:token?{'X-DLKT-After-Daily-Cursor':token}:{}});
   }catch(error){assert.equal(error.code,'NEWS_EDITION_EXPIRED');return Response.json({error:error.code},{status:410});}
  },()=>now);
  await model.start(context);const opening=model.view().items;
  const fresh=epoch(cards.slice(0,size),[],{id:'2',revision:2});store.epochs.set('2',fresh);store.latest='2';now=NOW+3000;
  await model.expandDailyReading();
  const view=model.view(),identities=view.items.map(item=>newsSelectionIdentity(item));
  assert.equal(view.error,null);assert.equal(view.newsExhausted,true);assert.equal(view.items.length,size);
  assert.deepEqual(view.items.slice(0,opening.length),opening);
  assert.equal(new Set(view.items.map(item=>item.card.sourceUrl)).size,size);
  const cost=(a,b)=>dimensions.filter(key=>a[key]===b[key]).length;
  for(let position=opening.length;position<identities.length;position++){
   const round=view.rounds.find(row=>row.start<=position&&position<row.end);assert.ok(round);
   const reserved=identities.slice(round.start,position),candidates=identities.slice(position)
    .filter(candidate=>reserved.every(prior=>cost(prior,candidate)===0));
   assert.ok(candidates.length);
   const actual=cost(identities[position-1],identities[position]);
   assert.equal(actual,Math.min(...candidates.map(candidate=>cost(identities[position-1],candidate))),'renewed position '+position);
  }
 }
});
