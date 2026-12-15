import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {geographicReadingTiers,validNewsPage,validNewsStorySourcesPage} from '../.build/src/iceo/news-page-contracts.js';
import {NEWS_SOURCES,sourceEditionCountryCode,sourceLanguage} from '../.build/src/iceo/news-sources.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {editorialRelevance} from '../.build/src/iceo/editorial-relevance.js';
import {contextFromPublisherCategories} from '../.build/src/iceo/context.js';
import {validNewsOrderEvidence} from '../.build/src/iceo/news-order-evidence.js';
import {searchCities,findCity} from '../.build/src/local/cities.js';
import {NOW,iso,hash,article,local,epoch,CorpusMemoryStore,CATEGORIES} from './fixtures/news-corpus.mjs';

const KEY='test-only-news-cursor-writer-123456789012345678901234567890';
const request=(language,cityId=null,filter='all',cursor=null,sourceScope)=>({language,cityId,filter,cursor,...(sourceScope===undefined?{}:{sourceScope})});
const city=(name,country)=>{const found=searchCities(name,country,12).find(row=>row.countryCode===country);assert.ok(found);return found;};
function publication(index,publisher,sourceUrl,title,topic){
 const record={...article(index),id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,publisher,title,attribution:'Source: '+publisher+'. Open the original publication.'};
 if(topic){
  const binding=NEWS_SOURCES.find(source=>source.topic===topic&&source.id!=='editorial-frontpage');
  assert.ok(binding);record.topic=topic;record.sourceIds=[binding.id];
 }
 record.contentHash=hash(cardContent(record));return record;
}
async function allPages(service,language,cityId,filter='all',sourceScope){
 const items=[],pages=[];let cursor=null;
 do{const page=await service.read(request(language,cityId,filter,cursor,sourceScope));items.push(...page.items);pages.push(page);cursor=page.nextCursor;assert.ok(pages.length<=250);}while(cursor);
 return {items,pages};
}
function assertCategoryCycles(items){
 const remaining=new Map();
 for(const item of items){const category=item.category??'other';remaining.set(category,(remaining.get(category)??0)+1);}
 let offset=0;
 while(offset<items.length){
  const active=[...remaining].filter(([,count])=>count>0).map(([category])=>category),cycle=items.slice(offset,offset+active.length);
  assert.deepEqual(new Set(cycle.map(item=>item.category??'other')),new Set(active));
  if(offset&&active.length>1)assert.notEqual(items[offset-1].category??'other',cycle[0].category??'other');
  for(const item of cycle){const category=item.category??'other';remaining.set(category,remaining.get(category)-1);}
  offset+=active.length;
 }
}

test('global category rounds span national and international pages while provenance counts remain intact',async()=>{
 const london=city('London','GB'),categories=Object.keys(CATEGORIES);
 const national=Array.from({length:36},(_,i)=>publication(i+1,'The Guardian','https://www.theguardian.com/news/2026/nov/22/country-fixture-'+i,CATEGORIES[categories[i%categories.length]]+' '+i));
 const international=Array.from({length:36},(_,i)=>article(i+101,{category:categories[i%categories.length]}));
 const before=JSON.stringify([...national,...international]),service=new NewsPageService(new CorpusMemoryStore([epoch([...international,...national])]),KEY,()=>NOW+1000);
 const {items,pages}=await allPages(service,'en',london.id);
 assert.equal(items.length,72);assert.equal(new Set(items.map(item=>item.key)).size,72);
 assertCategoryCycles(items);
 assert.equal(items.filter(item=>sourceEditionCountryCode(item.card)==='GB').length,36);
 assert.equal(items.filter(item=>sourceEditionCountryCode(item.card)!=='GB').length,36);
 assert.equal(pages.length,4);assert.deepEqual(pages.flatMap(page=>page.items),items);
 assert.notEqual(items[19].category,items[20].category,'the page boundary does not reset category eligibility');
 for(const page of pages){assert.equal(page.countryCode,'GB');assert.deepEqual(page.coverage,{national:36,local:0,international:36});assert.ok(validNewsPage(page,NOW+1000,london));}
 for(const category of new Set(items.map(item=>item.category))){
  const inCategory=items.filter(item=>item.category===category);
  assert.deepEqual(new Set(inCategory.map(item=>item.card.publisher)),new Set(['The Guardian','DW']));
  const projected=await allPages(service,'en',london.id,category??'other');assert.deepEqual(projected.items,inCategory);
 }
 assert.deepEqual(new Map(items.map(item=>[item.card.id,item.card])),new Map([...national,...international].map(card=>[card.id,card])));
 assert.equal(JSON.stringify([...national,...international]),before);
});
test('Romanian national provenance and verified Bucharest articles are counted separately',async()=>{
 const national=publication(1,'HotNews.ro','https://hotnews.ro/national-fixture-20261122','Parlamentul adopta noua propunere');
 const international=article(2,{language:'ro'}),entry=local(2),service=new NewsPageService(new CorpusMemoryStore([epoch([international,national],[entry])]),KEY,()=>NOW+1000);
 const bucharest=await service.read(request('ro',entry.city.id));
 assert.equal(bucharest.countryCode,'RO');assert.deepEqual(bucharest.coverage,{national:1,local:2,international:1});
 assert.equal(bucharest.items.filter(item=>item.kind==='local').length,2);assert.equal(bucharest.items[0].kind,'local');
 assertCategoryCycles(bucharest.items);
 assert.equal(bucharest.items.find(item=>item.card===national)?.kind,'global');assert.equal(bucharest.items.find(item=>item.card===international)?.kind,'global');
 assert.ok(validNewsPage(bucharest,NOW+1000,entry.city));
 const cluj=city('Cluj','RO'),elsewhere=await service.read(request('ro',cluj.id));
 assert.equal(elsewhere.countryCode,'RO');assert.deepEqual(elsewhere.coverage,{national:1,local:0,international:1});
 assert.ok(elsewhere.items.every(item=>item.kind==='global'));
});
test('Torino and Rome receive the same verified Italian national edition without invented city coverage',async()=>{
 const turin=city('Torino','IT'),rome=city('Roma','IT'),london=city('London','GB');
 const italian=publication(1,'la Repubblica','https://www.repubblica.it/politica/2026/11/22/news/national-fixture-425742775/','Il governo presenta la proposta al Parlamento');
 const english=article(2),romanian=article(3,{language:'ro'}),records=[english,romanian,italian],before=JSON.stringify(records);
 const service=new NewsPageService(new CorpusMemoryStore([epoch(records)]),KEY,()=>NOW+1000);
 for(const selectedCity of [turin,rome]){
  const page=await service.read(request('it',selectedCity.id));
  assert.equal(page.countryCode,'IT');assert.deepEqual(page.coverage,{national:1,local:0,international:0});
  assert.equal(page.total,1);assert.equal(page.items[0].card,italian);assert.equal(page.items[0].kind,'global');assert.equal(italian.context,undefined);
  assert.equal(sourceLanguage(page.items[0].card),'it');assert.ok(validNewsPage(page,NOW+1000,selectedCity));
  const en=await service.read(request('en',selectedCity.id));assert.equal(en.total,1);assert.equal(en.items[0].card,english);
  assert.deepEqual(en.coverage,{national:0,local:0,international:1});
 }
 const italianAbroad=await service.read(request('it',london.id));
 assert.deepEqual(italianAbroad.coverage,{national:0,local:0,international:1});assert.equal(italianAbroad.items[0].card,italian);
 assert.equal(JSON.stringify(records),before);
});
test('an unavailable national edition is explicit and English remains the original international fallback',async()=>{
 const turin=city('Torino','IT'),bangkok=city('Bangkok','TH'),records=[article(1),article(2,{language:'ro'})];
 const service=new NewsPageService(new CorpusMemoryStore([epoch(records)]),KEY,()=>NOW+1000);
 const absent=await service.read(request('it',turin.id));
 assert.equal(absent.countryCode,'IT');assert.equal(absent.language,'it');assert.equal(absent.total,0);
 assert.deepEqual(absent.coverage,{national:0,local:0,international:0});assert.equal(absent.nextCursor,null);
 for(const selectedCity of [turin,bangkok]){
  const english=await service.read(request('en',selectedCity.id));assert.equal(english.countryCode,selectedCity.countryCode);
  assert.deepEqual(english.coverage,{national:0,local:0,international:1});assert.equal(english.language,'en');
  assert.equal(english.items[0].card,records[0]);assert.equal(sourceLanguage(english.items[0].card),'en');
  assert.equal(english.items[0].kind,'global');assert.ok(validNewsPage(english,NOW+1000,selectedCity));
 }
});
test('country metadata and coverage reject forged context and never label a source country as city evidence',async()=>{
 const london=city('London','GB'),turin=city('Torino','IT');
 const record=publication(1,'The Guardian','https://www.theguardian.com/world/2026/nov/22/italy-fixture','Italy parliament debates proposal');
 const service=new NewsPageService(new CorpusMemoryStore([epoch([record])]),KEY,()=>NOW+1000),page=await service.read(request('en',london.id));
 assert.deepEqual(page.coverage,{national:1,local:0,international:0});assert.equal(record.context,undefined);
 for(const mutate of [
  value=>{value.countryCode='IT';},value=>{value.countryCode=null;},value=>{value.coverage.local++;},
  value=>{value.coverage={national:0,local:1,international:0};},value=>{value.coverage.secret=1;},value=>{delete value.coverage;},
 ]){const bad=structuredClone(page);mutate(bad);assert.equal(validNewsPage(bad,NOW+1000,london),false);}
 assert.equal(validNewsPage(page,NOW+1000,turin),false);
 const unlocated=await service.read(request('en'));assert.equal(unlocated.countryCode,null);assert.deepEqual(unlocated.coverage,{national:0,local:0,international:1});
 assert.equal(validNewsPage({...unlocated,countryCode:'GB'},NOW+1000),false);
 await assert.rejects(service.read(request('en','999999999999')),/NEWS_PAGE_QUERY_INVALID/);
 // Country-only context is now explicit; it does not fabricate a city.
 assert.deepEqual(parseNewsPageRequest('/api/news-page?lang=en&country=IT'),{...request('en'),countryCode:'IT'});
});
test('the signed cursor binds national context and old cursor versions expire without reshuffling',async()=>{
 const london=city('London','GB'),turin=city('Torino','IT'),edition=epoch(Array.from({length:45},(_,i)=>article(i+1)));
 const service=new NewsPageService(new CorpusMemoryStore([edition]),KEY,()=>NOW+1000),page=await service.read(request('en',london.id));
 const [encoded]=page.nextCursor.split('.'),payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
 assert.equal(payload.orderVersion,'dlkt-nf-v2-finite-selection-20261208-r30');
 assert.equal(payload.version,'news-cursor-12');assert.equal(payload.selection,'browse');assert.equal(payload.sourceScope,'edition');assert.equal(payload.countryCode,'GB');assert.equal(payload.kind,'page');assert.equal(payload.storyKey,null);
 const sign=value=>{const body=Buffer.from(JSON.stringify(value)).toString('base64url'),key=createHmac('sha256',KEY).update('dlkt-info/news-page/cursor-key/v1').digest();
  return body+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+body).digest('base64url');};
 const changed=sign({...payload,countryCode:'IT'});
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,orderVersion:'dlkt-nf-v2-finite-selection-20261202-r18'}))),/NEWS_EDITION_EXPIRED/,'pre-incident-classification offsets cannot be reused under the corrected category projection');
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,orderVersion:'dlkt-nf-v2-finite-selection-20261203-r19'}))),/NEWS_EDITION_EXPIRED/,'pre-assertion-correction offsets cannot be reused after incident roles change');
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,orderVersion:'iptc17-source-scope-publisher-rounds-20261124-r6'}))),/NEWS_EDITION_EXPIRED/,'old offsets expire under selection-bound ordering');
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,orderVersion:'iptc17-country-day-local-first-20261123'}))),/NEWS_EDITION_EXPIRED/);
 await assert.rejects(service.read(request('en',london.id,'all',changed)),/NEWS_CONTEXT_MISMATCH/);
 await assert.rejects(service.read(request('en',turin.id,'all',page.nextCursor)),/NEWS_CONTEXT_MISMATCH/);
 const {countryCode,...old}=payload;
 await assert.rejects(service.read(request('en',london.id,'all',sign({...old,version:'news-cursor-1',orderVersion:edition.corpus.orderVersion}))),/NEWS_EDITION_EXPIRED/);
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,version:'news-cursor-2'}))),/NEWS_EDITION_EXPIRED/,'a pre-fix cursor cannot reuse its offset after language provenance changes');
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,version:'news-cursor-3'}))),/NEWS_EDITION_EXPIRED/,'a pre-calendar cursor cannot reuse its offset under the new ordering policy');
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,version:'news-cursor-4'}))),/NEWS_EDITION_EXPIRED/,'an article-offset cursor cannot be reused after whole-edition story grouping');
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,version:'news-cursor-5'}))),/NEWS_EDITION_EXPIRED/,'a pre-diversity cursor cannot reuse its offset in publisher rounds');
 await assert.rejects(service.read(request('en',london.id,'all',sign({...payload,version:'news-cursor-6'}))),/NEWS_EDITION_EXPIRED/,'a cursor without the current selection binding cannot reuse its offset');
 const next=await service.read(request('en',london.id,'all',page.nextCursor));
 assert.deepEqual(next.coverage,page.coverage);assert.equal(next.countryCode,page.countryCode);
 assert.equal(new Set([...page.items,...next.items].map(item=>item.key)).size,40);
});
test('a first page retries planning once if a marginal source expires before the response',async()=>{
 const cards=Array.from({length:45},(_,index)=>article(index+1,{observed:index===0?NOW-3599000:NOW})),edition=epoch(cards);
 let ticks=0;const clock=()=>++ticks<4?NOW:NOW+2000;
 const store=new CorpusMemoryStore([edition]),service=new NewsPageService(store,KEY,clock),page=await service.read(request('en'));
 assert.equal(page.startedAt,iso(NOW+2000));assert.equal(page.generatedAt,iso(NOW));assert.equal(page.total,44);
 assert.equal(page.items.some(item=>item.card.id===cards[0].id),false);assert.equal(page.expiresAt,iso(NOW+3600000));
 assert.ok(validNewsPage(page,NOW+2000));assert.equal(ticks,6,'one bounded replan plus the final payload freshness check');
 assert.deepEqual(store.reads,[null],'the replan reuses the committed corpus without polling persistence');
});

test('existing corpus originals follow their article edition language without rewriting records or hashes',async()=>{
 const turin=city('Torino','IT');
 const english=publication(1,'la Repubblica','https://www.repubblica.it/en/europe/culture/2026/11/22/news/san_gennaro_s_treasures_cross_the_atlantic_for_the_first_time-425738300/',"San Gennaro's treasures cross the Atlantic for the first time");
 const italian=publication(2,'la Repubblica','https://www.repubblica.it/esteri/2026/11/22/news/trump_kim_i_tentativi_del_presidente_usa_di_incontrare_il_leader_nordcoreano-425742784/','Telefonate respinte e una lettera cestinata. Tutti i rifiuti di Kim-Jong a Trump');
 // Dates are controlled fixture times. These canonical URLs reproduce the production language boundary.
 const stored=epoch([english,italian]),before=JSON.stringify(stored);
 const service=new NewsPageService(new CorpusMemoryStore([stored]),KEY,()=>NOW+1000);
 const it=await service.read(request('it',turin.id)),en=await service.read(request('en',turin.id));
 assert.equal(it.epoch,stored.epoch);assert.equal(en.epoch,stored.epoch);
 assert.equal(it.total,1);assert.equal(it.items[0].card,italian);assert.equal(sourceLanguage(it.items[0].card),'it');
 assert.equal(en.total,1);assert.equal(en.items[0].card,english);assert.equal(sourceLanguage(en.items[0].card),'en');
 assert.deepEqual(it.coverage,{national:1,local:0,international:0});assert.deepEqual(en.coverage,{national:1,local:0,international:0});
 assert.ok(validNewsPage(it,NOW+1000,turin));assert.ok(validNewsPage(en,NOW+1000,turin));
 for(const card of [english,italian])assert.equal(card.contentHash,hash(cardContent(card)));
 assert.equal(JSON.stringify(stored),before,'reading reclassifies provenance without restamping or replacing the persisted corpus');
 assert.equal(validNewsPage({...it,items:en.items},NOW+1000,turin),false,'an English original cannot pass the Italian page contract');
});


test('source scope is explicit, bounded and optional requests keep the native edition',()=>{
 assert.deepEqual(parseNewsPageRequest('/api/news-page?lang=ro'),request('ro'));
 assert.deepEqual(parseNewsPageRequest('/api/news-page?lang=ro&sourceScope=all'),request('ro',null,'all',null,'all'));
 assert.deepEqual(parseNewsPageRequest('/api/news-page?lang=ro&sourceScope=edition'),request('ro',null,'all',null,'edition'));
 for(const value of ['','ALL','unknown','null','all&sourceScope=edition']){
  assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=ro&sourceScope='+value),/NEWS_PAGE_QUERY_INVALID/);
 }
});

test('all-source pages retain original languages and signed cursors cannot cross source scope',async()=>{
 const entry=local(1),records=[...Array.from({length:25},(_,i)=>article(i+1,{language:'ro'})),
  ...Array.from({length:25},(_,i)=>article(i+101,{language:'en'}))],stored=epoch(records,[entry]),before=JSON.stringify(stored);
 const service=new NewsPageService(new CorpusMemoryStore([stored]),KEY,()=>NOW+1000);
 const native=await service.read(request('ro',entry.city.id)),all=await allPages(service,'ro',entry.city.id,'all','all');
 assert.equal(native.sourceScope,'edition');assert.equal(native.total,26);
 assert.ok(native.items.filter(item=>item.kind==='global').every(item=>sourceLanguage(item.card)==='ro'));
 assert.equal(all.items.length,51);assertCategoryCycles(all.items);
 assert.equal(all.items[0].kind,'local');assert.equal(all.items.filter(item=>item.kind==='local').length,1);
 assert.deepEqual(new Set(all.items.filter(item=>item.kind==='global').map(item=>sourceLanguage(item.card))),new Set(['ro','en']));
 for(const page of all.pages){assert.equal(page.sourceScope,'all');assert.equal(page.language,'ro');assert.ok(validNewsPage(page,NOW+1000,entry.city));}
 assert.deepEqual(new Map(all.items.filter(item=>item.kind==='global').map(item=>[item.card.id,item.card])),new Map(records.map(card=>[card.id,card])));
 assert.equal(new Set(all.items.map(item=>item.key)).size,51);
 await assert.rejects(service.read(request('ro',entry.city.id,'all',all.pages[0].nextCursor,'edition')),/NEWS_CONTEXT_MISMATCH/);
 await assert.rejects(service.read(request('ro',entry.city.id,'all',native.nextCursor,'all')),/NEWS_CONTEXT_MISMATCH/);
 assert.equal(JSON.stringify(stored),before,'reading all sources changes no original text, dates, hashes or language provenance');
});

test('publisher rounds preserve one confirmed shared-event group and all mixed-language source continuations',async()=>{
 const records=Array.from({length:8},(_,index)=>{
  const record={...article(index+700,{language:index%2?'ro':'en'}),title:'Researchers disclose CVE-2026-43111 in a browser security report '+index};
  record.contentHash=hash(cardContent(record));return record;
 });
 const fillers=Array.from({length:45},(_,index)=>article(index+800,{category:Object.keys(CATEGORIES)[index%18]}));
 const stored=epoch([...records,...fillers]),before=JSON.stringify(stored),service=new NewsPageService(new CorpusMemoryStore([stored]),KEY,()=>NOW+1000);
 const all=await allPages(service,'ro',null,'all','all');
 assert.equal(all.items.length,46);assert.equal(new Set(all.items.map(item=>item.key)).size,46);
 assertCategoryCycles(all.items);
 const grouped=all.items.filter(item=>item.story?.sourceTotal===8);
 assert.equal(grouped.length,1,'a confirmed event is not expanded into duplicate feed cards for publisher balance');
 const group=grouped[0],sources=[{kind:group.kind,card:group.card},...group.story.related];
 let cursor=group.story.nextSourcesCursor,pages=0;
 assert.ok(cursor,'the fixture must exercise source continuation after the preview');
 while(cursor){
  const page=await service.readSources(cursor);pages++;assert.ok(pages<10);
  assert.equal(page.sourceScope,'all');assert.equal(page.storyKey,group.story.key);assert.equal(page.language,'ro');
  sources.push(...page.sources);cursor=page.nextCursor;
 }
 assert.equal(sources.length,8);assert.equal(new Set(sources.map(source=>source.card.sourceUrl)).size,8);
 assert.deepEqual(new Set(sources.map(source=>sourceLanguage(source.card))),new Set(['ro','en']));
 assert.equal(all.pages[0].articleTotal,53);
 assert.equal(JSON.stringify(stored),before);
});

test('country-only editions retain national sources independently of reading language and never borrow city articles',async()=>{
 const national=publication(1201,'HotNews.ro','https://hotnews.ro/national-country-only-20261122','Parlamentul dezbate propunerea legislativa');
 const foreign=article(1202),entry=local(2),stored=epoch([national,foreign],[entry]),before=JSON.stringify(stored);
 const service=new NewsPageService(new CorpusMemoryStore([stored]),KEY,()=>NOW+1000);
 let originalIds;
 for(const language of ['ro','en','ar']){
  const page=await service.read({...request(language,null,'all',null,'all'),countryCode:'RO'});
  assert.equal(page.cityId,null);assert.equal(page.countryCode,'RO');assert.equal(page.language,language);
  assert.deepEqual(page.coverage,{national:1,local:0,international:1});assert.equal(page.items.length,2);
  assert.ok(page.items.every(item=>item.kind==='global'));assert.ok(validNewsPage(page,NOW+1000));
  const ids=page.items.map(item=>item.card.id);if(originalIds)assert.deepEqual(ids,originalIds);else originalIds=ids;
  assert.equal(page.day,null);
 }
 assert.equal(JSON.stringify(stored),before);
});

test('country query admits only canonical countries and canonical cities reject contradictory countries',async()=>{
 for(const value of ['','ZZ','AA','UK','ro','RO/EN','null','RO&country=GB']){
  assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=ro&country='+value),/NEWS_PAGE_QUERY_INVALID/,value);
 }
 const store=new CorpusMemoryStore([epoch([article(1301)])]),service=new NewsPageService(store,KEY,()=>NOW+1000),london=findCity('2643743');
 for(const countryCode of ['AA','ZZ','ro','RO/EN',43,{}])await assert.rejects(service.read({...request('en'),countryCode}),/NEWS_PAGE_QUERY_INVALID/);
 assert.equal(store.reads.length,0,'invalid geography cannot read or acquire a corpus');
 await assert.rejects(service.read({...request('en',london.id),countryCode:'RO'}),/NEWS_PAGE_QUERY_INVALID/);
 assert.equal(store.reads.length,0);
 const explicit=await service.read({...request('en',london.id),countryCode:'GB'}),legacy=await service.read(request('en',london.id));
 assert.deepEqual(explicit,legacy,'the optional country does not alter an existing city edition');
 const unknown=await service.read({...request('en'),countryCode:null});
 assert.equal(unknown.cityId,null);assert.equal(unknown.countryCode,null);
 assert.deepEqual(unknown.coverage,{national:0,local:0,international:1});
});

test('country-only Today uses explicit UTC while a canonical city retains its own timezone',async()=>{
 const service=new NewsPageService(new CorpusMemoryStore([epoch([article(1401)])]),KEY,()=>NOW+1000);
 const base={...request('en',null,'all',null,'all'),countryCode:'RO',period:'today'};
 const country=await service.read(base);assert.equal(country.day.timeZone,'UTC');assert.equal(country.cityId,null);assert.ok(validNewsPage(country,NOW+1000));
 const bucharest=findCity('683506'),cityPage=await service.read({...base,cityId:bucharest.id});
 assert.equal(cityPage.day.timeZone,'Europe/Bucharest');assert.ok(validNewsPage(cityPage,NOW+1000,bucharest));
 assert.equal(validNewsPage({...country,day:cityPage.day},NOW+1000),false,'a country cannot silently borrow a capital timezone');
 assert.equal(validNewsPage({...country,countryCode:'ZZ'},NOW+1000),false);
 assert.equal(validNewsPage({...country,coverage:{national:0,local:1,international:0}},NOW+1000),false);
});

test('country-only page cursors bind the country and preserve legacy unlocated cursor behavior',async()=>{
 const service=new NewsPageService(new CorpusMemoryStore([epoch(Array.from({length:45},(_,i)=>article(i+1501)))]),KEY,()=>NOW+1000);
 const query={...request('ro',null,'all',null,'all'),countryCode:'RO'},first=await service.read(query);
 assert.ok(first.nextCursor);const [encoded]=first.nextCursor.split('.'),payload=JSON.parse(Buffer.from(encoded,'base64url'));
 assert.equal(payload.version,'news-cursor-12');assert.equal(payload.cityId,null);assert.equal(payload.countryCode,'RO');
 const next=await service.read({...query,cursor:first.nextCursor});assert.equal(next.countryCode,'RO');assert.equal(next.language,'ro');
 assert.equal(new Set([...first.items,...next.items].map(item=>item.key)).size,40);
 for(const countryCode of ['GB','DE',null,undefined])await assert.rejects(service.read({...query,countryCode,cursor:first.nextCursor}),/NEWS_CONTEXT_MISMATCH/);
 const legacyQuery=request('en'),legacy=await service.read(legacyQuery),continued=await service.read({...legacyQuery,cursor:legacy.nextCursor});
 assert.equal(continued.countryCode,null);assert.equal(continued.cityId,null);
});

test('country-only signed related sources retain exact country, language and all originals',async()=>{
 const records=Array.from({length:27},(_,index)=>{
  const record={...article(index+1601,{language:index%2?'ro':'en'}),title:'Researchers disclose CVE-2026-43111 in a browser security report '+index};
  record.contentHash=hash(cardContent(record));return record;
 });
 const stored=epoch(records),before=JSON.stringify(stored),service=new NewsPageService(new CorpusMemoryStore([stored]),KEY,()=>NOW+1000);
 const page=await service.read({...request('ar',null,'all',null,'all'),countryCode:'RO'}),item=page.items[0];
 assert.equal(page.items.length,1);assert.equal(item.story.sourceTotal,27);assert.ok(item.story.nextSourcesCursor);
 const [encoded]=item.story.nextSourcesCursor.split('.'),payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
 assert.equal(payload.orderVersion,'dlkt-nf-v2-finite-selection-20261208-r30');
 const staleBody=Buffer.from(JSON.stringify({...payload,orderVersion:'dlkt-nf-v2-finite-selection-20261202-r18'})).toString('base64url');
 const signingKey=createHmac('sha256',KEY).update('dlkt-info/news-page/cursor-key/v1').digest();
 const staleCursor=staleBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+staleBody).digest('base64url');
 await assert.rejects(service.readSources(staleCursor),/NEWS_EDITION_EXPIRED/,'related-source cursors bind the same corrected category projection');
 const originals=[{kind:item.kind,card:item.card},...item.story.related];let cursor=item.story.nextSourcesCursor,requests=0;
 while(cursor){
  const next=await service.readSources(cursor);assert.ok(++requests<=2);
  assert.equal(next.cityId,null);assert.equal(next.countryCode,'RO');assert.equal(next.language,'ar');
  assert.equal(next.sourceScope,'all');assert.equal(next.storyKey,item.story.key);assert.ok(validNewsStorySourcesPage(next,NOW+1000));
  originals.push(...next.sources);cursor=next.nextCursor;
 }
 assert.equal(originals.length,27);assert.equal(new Set(originals.map(value=>value.card.id)).size,27);
 assert.equal(JSON.stringify(stored),before);
});

test('selected Bucharest and Cluj rank their own city mentions without losing any international original or category round',async()=>{
 const bucharest=city('Bucharest','RO'),cluj=city('Cluj','RO');
 const named=(id,title)=>{const card={...article(id),title};card.contentHash=hash(cardContent(card));return card;};
 const inBucharest=named(1801,'Quantum computing research in '+bucharest.name+', Romania examines photon emissions');
 const inCluj=named(1802,'Researchers in '+cluj.name+', Romania publish a compiler performance study');
 const foreignPlace=named(1803,'Public archives in '+bucharest.name+', Canada contain handwritten records');
 const nameOnly=named(1804,bucharest.name+' and Romania are names in a dictionary');
 const cards=[inCluj,...Array.from({length:45},(_,index)=>article(index+1901,{category:Object.keys(CATEGORIES)[index%18]})),foreignPlace,nameOnly,inBucharest];
 const stored=epoch(cards),before=JSON.stringify(stored),service=new NewsPageService(new CorpusMemoryStore([stored]),KEY,()=>NOW+1000);
 const collect=async query=>{
  const items=[],pages=[];let cursor=null;
  do{const page=await service.read({...query,cursor});items.push(...page.items);pages.push(page);cursor=page.nextCursor;assert.ok(pages.length<6);assert.ok(validNewsPage(page,NOW+1000,findCity(query.cityId)));}while(cursor);
  assertCategoryCycles(items);return {items,pages};
 };
 const ids=items=>items.map(item=>item.card.id),expected=cards.map(card=>card.id).sort();
 const base={...request('ro',bucharest.id,'all',null,'all'),countryCode:'RO'};
 const oldBucharest=await collect(base),oldCluj=await collect({...base,cityId:cluj.id}),explicitFalse=await collect({...base,cityConfirmed:false});
 assert.deepEqual(ids(oldBucharest.items),ids(oldCluj.items),'a city alone keeps the previous country-only ranking');
 assert.deepEqual(ids(explicitFalse.items),ids(oldBucharest.items),'false and omission keep the same ranking');
 assert.ok(oldBucharest.pages.every(page=>!Object.hasOwn(page,'cityConfirmed')),'legacy response shape is unchanged');
 for(const language of ['ro','it']){
  const chosenBucharest=await collect({...base,language,cityConfirmed:true}),chosenCluj=await collect({...base,language,cityId:cluj.id,cityConfirmed:true});
  for(const result of [chosenBucharest,chosenCluj]){
   assert.deepEqual(ids(result.items).sort(),expected,'every checked international original remains reachable across pages');
   assert.ok(result.pages.every(page=>page.cityConfirmed===true&&page.language===language));
   assert.ok(result.pages.every(page=>page.coverage.international===cards.length&&page.coverage.local===0),'a headline match never becomes verified local coverage');
  }
  assert.ok(ids(chosenBucharest.items).indexOf(inBucharest.id)<ids(chosenBucharest.items).indexOf(inCluj.id));
  assert.ok(ids(chosenCluj.items).indexOf(inCluj.id)<ids(chosenCluj.items).indexOf(inBucharest.id));
  for(const [result,own,other] of [[chosenBucharest,inBucharest,inCluj],[chosenCluj,inCluj,inBucharest]]){
   assert.equal(result.items.find(item=>item.card.id===own.id).nf.relevance,10);
   assert.equal(result.items.find(item=>item.card.id===other.id).nf.relevance,2);
   assert.equal(result.items.find(item=>item.card.id===foreignPlace.id).nf.relevance,0,'a different country cannot corroborate a same-name city');
   assert.equal(result.items.find(item=>item.card.id===nameOnly.id).nf.relevance,2,'a bare city name cannot establish the existing location wording signal');
   const page=result.pages.find(value=>value.items.some(item=>item.nf.relevance===10));
   assert.equal(validNewsPage({...page,cityConfirmed:false},NOW+1000,findCity(page.cityId)),false,'city evidence cannot pass an unconfirmed page contract');
   assert.equal(validNewsPage(page,NOW+1000),false,'a confirmed response also requires the canonical city');
  }
 }
 assert.deepEqual(ids(oldBucharest.items).sort(),expected);
 assert.equal(JSON.stringify(stored),before,'no original, hash, source metadata or geographic evidence is rewritten');
});

test('ordering evidence admits exactly the existing no-interest country/city relevance outcomes',()=>{
 const selected=city('Bucharest','RO'),context={countryCode:'RO',preferredTopics:[],city:{id:selected.id,name:selected.name,countryCode:'RO',confirmed:true}};
 const ordinary=article(2001),named={...ordinary,title:'Researchers in '+selected.name+', Romania discuss computer models'};
 const country={...ordinary,title:'Romania researchers discuss computer models'},category={...ordinary,sourceIds:['gv-world'],context:contextFromPublisherCategories('gv-world',['Romania'])};
 assert.ok(category.context);
 const cases=[ordinary,country,category,named,{...category,title:'Researchers in '+selected.name+' discuss computer models'}];
 assert.deepEqual(cases.map(card=>editorialRelevance(card,context).priority),[0,2,4,10,12]);
 const evidence={version:'dlkt-nf-1',development:1,essential:false,localReference:false,discovered:false,headline:0,frontpage:false,publishedAt:ordinary.date,sourceId:ordinary.id};
 for(const relevance of [0,2,4,10,12])assert.equal(validNewsOrderEvidence({...evidence,relevance}),true);
 for(const relevance of [1,3,5,8,9,11,13])assert.equal(validNewsOrderEvidence({...evidence,relevance}),false,'no uncorroborated city or implicit personal-interest weight');
});

test('city confirmation is an optional strict query signal and cannot acquire a corpus with invalid geography',async()=>{
 const selected=city('Bucharest','RO'),base='/api/news-page?lang=ro&city='+selected.id;
 assert.deepEqual(parseNewsPageRequest(base+'&cityConfirmed=1'),{...request('ro',selected.id),cityConfirmed:true});
 assert.deepEqual(parseNewsPageRequest(base),request('ro',selected.id));
 for(const value of ['','0','false','true','2','01','1&cityConfirmed=1']){
  assert.throws(()=>parseNewsPageRequest(base+'&cityConfirmed='+value),/NEWS_PAGE_QUERY_INVALID/,value);
 }
 assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=ro&cityConfirmed=1&country=RO'),/NEWS_PAGE_QUERY_INVALID/);
 const store=new CorpusMemoryStore([epoch([article(2101)])]),service=new NewsPageService(store,KEY,()=>NOW+1000);
 for(const invalid of [
  {...request('ro'),cityConfirmed:true},{...request('ro',selected.id),cityConfirmed:'1'},
  {...request('ro',selected.id),cityConfirmed:null},{...request('ro','999999999999'),cityConfirmed:true},
  {...request('ro',selected.id),cityConfirmed:true,countryCode:'GB'},
 ])await assert.rejects(service.read(invalid),/NEWS_PAGE_QUERY_INVALID/);
 assert.equal(store.reads.length,0);
});

test('page and related-source cursors bind selected-city preference and explicitly expire pre-city offsets',async()=>{
 const selected=city('Bucharest','RO'),cards=Array.from({length:45},(_,index)=>article(index+2201));
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW+1000),query={...request('ro',selected.id,'all',null,'all'),cityConfirmed:true};
 const first=await service.read(query),ordinary=await service.read({...query,cityConfirmed:false});
 assert.ok(first.nextCursor);assert.ok(ordinary.nextCursor);
 const payload=JSON.parse(Buffer.from(first.nextCursor.split('.')[0],'base64url'));
 assert.equal(payload.cityConfirmed,true);assert.equal(JSON.parse(Buffer.from(ordinary.nextCursor.split('.')[0],'base64url')).cityConfirmed,false);
 const next=await service.read({...query,cursor:first.nextCursor});assert.equal(next.cityConfirmed,true);
 assert.equal(new Set([...first.items,...next.items].map(item=>item.key)).size,40);
 for(const cityConfirmed of [false,undefined])await assert.rejects(service.read({...query,cityConfirmed,cursor:first.nextCursor}),/NEWS_CONTEXT_MISMATCH/);
 await assert.rejects(service.read({...query,cursor:ordinary.nextCursor}),/NEWS_CONTEXT_MISMATCH/);
 const {cityConfirmed,...old}=payload,body=Buffer.from(JSON.stringify({...old,orderVersion:'dlkt-nf-v2-finite-selection-20261203-r20'})).toString('base64url');
 const key=createHmac('sha256',KEY).update('dlkt-info/news-page/cursor-key/v1').digest();
 await assert.rejects(service.read({...query,cursor:body+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+body).digest('base64url')}),/NEWS_EDITION_EXPIRED/);
 const related=Array.from({length:27},(_,index)=>{
  const card={...article(index+2301),title:'Researchers disclose CVE-2026-43111 in a browser security report '+index};card.contentHash=hash(cardContent(card));return card;
 });
 const sourceService=new NewsPageService(new CorpusMemoryStore([epoch(related)]),KEY,()=>NOW+1000),page=await sourceService.read(query),item=page.items[0];
 assert.equal(item.story.sourceTotal,27);const sources=[{kind:item.kind,card:item.card},...item.story.related];let cursor=item.story.nextSourcesCursor,requests=0;
 while(cursor){
  const payload=JSON.parse(Buffer.from(cursor.split('.')[0],'base64url'));assert.equal(payload.cityConfirmed,true);
  const result=await sourceService.readSources(cursor);assert.ok(++requests<=2);assert.equal(result.cityConfirmed,true);
  assert.equal(result.cityId,selected.id);assert.equal(result.countryCode,'RO');assert.ok(validNewsStorySourcesPage(result,NOW+1000,selected));
  sources.push(...result.sources);cursor=result.nextCursor;
 }
 assert.equal(sources.length,27);assert.equal(new Set(sources.map(source=>source.card.id)).size,27);
});

test('geographic Home opts in independently of location confirmation and binds only its own page offsets',async()=>{
 const selected=city('Bucharest','RO'),base='/api/news-page?lang=ro&sourceScope=all&city='+selected.id+'&country=RO';
 const home=parseNewsPageRequest(base+'&geographicHome=3'),single=parseNewsPageRequest(base+'&geographicHome=2'),legacy=parseNewsPageRequest(base+'&geographicHome=1'),neutral=parseNewsPageRequest(base);
 assert.equal(legacy.geographicHome,'legacy');
 assert.equal(home.cityConfirmed,undefined);assert.equal(home.geographicHome,true);assert.equal(neutral.geographicHome,undefined);
 for(const url of [base+'&geographicHome=0',base+'&geographicHome=4',base+'&geographicHome=1&geographicHome=1',base+'&geographicHome=1&category=invalid','/api/news-page?lang=ro&geographicHome=1']){
  assert.throws(()=>parseNewsPageRequest(url),/NEWS_PAGE_QUERY_INVALID/);
 }
 const cards=Array.from({length:44},(_,i)=>article(48000+i));
 const store=new CorpusMemoryStore([epoch(cards)]),service=new NewsPageService(store,KEY,()=>NOW+1000);
 const geo=await service.read(home),old=await service.read(neutral),priorHome=await service.read(legacy);
 const meta=page=>JSON.parse(Buffer.from(page.nextCursor.split('.')[0],'base64url'));
 assert.equal(meta(geo).orderVersion,'dlkt-home-diversity-20261215-r30-geo10');
 const one=await service.read(single);assert.equal(meta(one).orderVersion,'dlkt-geographic-home-single-20261208-r30');
 await assert.rejects(service.read({...home,cursor:one.nextCursor}),/NEWS_EDITION_EXPIRED/);
 assert.equal((await service.read({...single,cursor:one.nextCursor})).items.length,20);
 assert.equal(meta(old).orderVersion,'dlkt-nf-v2-finite-selection-20261208-r30');
 assert.equal(meta(priorHome).orderVersion,'dlkt-geographic-home-legacy-20261208-r30');
 const initialReads=store.reads.length;
 const staleBody=Buffer.from(JSON.stringify({...meta(geo),orderVersion:'dlkt-home-diversity-20261211-r30-geo5'})).toString('base64url');
 const signingKey=createHmac('sha256',KEY).update('dlkt-info/news-page/cursor-key/v1').digest();
 const staleCursor=staleBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+staleBody).digest('base64url');
 await assert.rejects(service.read({...home,cursor:staleCursor}),/NEWS_EDITION_EXPIRED/,'signed pre-Core 15 geographic offsets cannot be replayed');
 const priorGeoBody=Buffer.from(JSON.stringify({...meta(geo),orderVersion:'dlkt-home-diversity-20261212-r30-geo6'})).toString('base64url');
 const priorGeoCursor=priorGeoBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+priorGeoBody).digest('base64url');
 await assert.rejects(service.read({...home,cursor:priorGeoCursor}),/NEWS_EDITION_EXPIRED/,'the previous geographic order cannot reuse its signed page offset after third-city subject classification changes');
 const weatherGeoBody=Buffer.from(JSON.stringify({...meta(geo),orderVersion:'dlkt-home-diversity-20261212-r30-geo7'})).toString('base64url');
 const weatherGeoCursor=weatherGeoBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+weatherGeoBody).digest('base64url');
 await assert.rejects(service.read({...home,cursor:weatherGeoCursor}),/NEWS_EDITION_EXPIRED/,'pre-weather-correction page offsets cannot replay under the new geographic order');
 const previousPriorityBody=Buffer.from(JSON.stringify({...meta(geo),orderVersion:'dlkt-home-diversity-20261214-r30-geo8'})).toString('base64url');
 const previousPriorityCursor=previousPriorityBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+previousPriorityBody).digest('base64url');
 await assert.rejects(service.read({...home,cursor:previousPriorityCursor}),/NEWS_EDITION_EXPIRED/,'a pre-priority geographic offset cannot replay in the new order');
 const previousEvidenceBody=Buffer.from(JSON.stringify({...meta(geo),orderVersion:'dlkt-home-diversity-20261215-r30-geo9'})).toString('base64url');
 const previousEvidenceCursor=previousEvidenceBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+previousEvidenceBody).digest('base64url');
 await assert.rejects(service.read({...home,cursor:previousEvidenceCursor}),/NEWS_EDITION_EXPIRED/,'pre-lead-evidence cursors cannot resume a differently classified edition');
 const oldVersionBody=Buffer.from(JSON.stringify({...meta(geo),version:'news-cursor-11'})).toString('base64url');
 const oldVersionCursor=oldVersionBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+oldVersionBody).digest('base64url');
 await assert.rejects(service.read({...home,cursor:oldVersionCursor}),/NEWS_EDITION_EXPIRED/,'pre-subject-correction offsets cannot replay under a new classification');
 await assert.rejects(service.read({...home,cursor:priorHome.nextCursor}),/NEWS_EDITION_EXPIRED/);
 await assert.rejects(service.read({...legacy,cursor:geo.nextCursor}),/NEWS_EDITION_EXPIRED/);
 await assert.rejects(service.read({...home,cursor:old.nextCursor}),/NEWS_EDITION_EXPIRED/);
 await assert.rejects(service.read({...neutral,cursor:geo.nextCursor}),/NEWS_EDITION_EXPIRED/);
 assert.equal(store.reads.length,initialReads);
 assert.equal((await service.read({...home,cursor:geo.nextCursor})).items.length,20);
 assert.equal((await service.read({...legacy,cursor:priorHome.nextCursor})).items.length,20);
 assert.equal((await service.read({...neutral,cursor:old.nextCursor})).items.length,20);
});

test('v2 geographic Home retains its single-card rounds and rotates every available tier across pages, uses the strongest eligible category in each tier and exhausts all stories',async()=>{
 const localEdition=local(12),city=localEdition.city;
 const categories=['13000000','04000000','03000000'];
 const national=Array.from({length:26},(_,i)=>publication(70001+i,'HotNews.ro','https://hotnews.ro/stire-'+(123400+i),
  CATEGORIES[categories[i%3]]+' '+(70001+i)));
 const international=Array.from({length:40},(_,i)=>article(71001+i,{category:categories[i%3]}));
 const service=new NewsPageService(new CorpusMemoryStore([epoch([...international,...national],[localEdition])]),KEY,()=>NOW+1000);
 const context={language:'fr',cityId:city.id,countryCode:'RO',filter:'all',sourceScope:'all',period:'recent'};
 const tier=item=>item.kind==='local'?'local':item.card.publisher==='HotNews.ro'?'national':'international';
 const plain=await allPages(service,context.language,city.id,'all','all');
 const pages=[];let cursor=null;
 do{
  const page=await service.read({...context,geographicHome:'single',cursor});
  assert.ok(validNewsPage(page,NOW+1000,city));pages.push(page);cursor=page.nextCursor;
 }while(cursor);
 const items=pages.flatMap(page=>page.items);
 const expected=[...Array.from({length:12},()=>['local','national','international']).flat(),
  ...Array.from({length:14},()=>['national','international']).flat(),...Array(14).fill('international')];
 assert.equal(pages.length,4);assert.deepEqual(items.map(tier),expected);
 assert.deepEqual(pages[1].items.slice(0,3).map(tier),['international','local','national']);
 assert.ok(pages.every(page=>page.total===78&&page.articleTotal===78));
 assert.deepEqual(pages[0].coverage,{local:12,national:26,international:40});
 const available=new Map(['local','national','international'].map(band=>[band,plain.items.filter(item=>tier(item)===band)]));
 let previous=null,avoided=0;
 for(const actual of items){
  const queue=available.get(tier(actual));
  const alternative=queue.findIndex(item=>item.category!==previous);
  const next=Math.max(0,alternative);
  if(next>0)avoided++;
  assert.equal(actual.key,queue.splice(next,1)[0].key,'choose the first ranked eligible category in the scheduled tier');
  previous=actual.category;
 }
 assert.ok(avoided>0,'the fixture exercises adjacent repeats with an alternative in the scheduled tier');
 const legacy=await service.read({...context,geographicHome:'legacy',cursor:null});
 assert.deepEqual(legacy.items.map(tier),[...Array(12).fill('local'),...Array(8).fill('national')]);
});

function unpackRounds(packages){
 const scopes=['neighborhood','local','national','international'];
 return Array.from({length:Math.max(...Object.values(packages).map(visits=>visits.length))},(_,round)=>
  scopes.flatMap(scope=>Array(packages[scope]?.[round]??0).fill(scope)));
}

test('geographic rounds defer publisher, category and topic conflicts across scopes and pages and retain every grouped original',async()=>{
 const cityEdition=local(3),city=cityEdition.city;
 const papers=[['DW','https://www.dw.com/en/science/a-12516001'],['BBC','https://www.bbc.com/news/articles/controlled-16002'],
  ['Reuters','https://www.reuters.com/technology/research-16003/'],['The Guardian','https://www.theguardian.com/science/2026/nov/22/research-16004'],
  ['CNBC','https://www.cnbc.com/2026/11/22/research-16005.html']];
 const group=papers.map(([publisher,url],index)=>publication(16001+index,publisher,url,
  'Researchers disclose CVE-2026-43111 in a browser security report '+index,'technology'));
 const others=[
  publication(16008,'Reuters','https://www.reuters.com/world/health-16008/','Hospitals reopen in Romania','health'),
  publication(16009,'CNBC','https://www.cnbc.com/2026/11/22/romanian-schools.html','Schools reopen in Bucharest','work-education'),
  publication(16010,'RTE','https://www.rte.ie/news/2026/1122/controlled-result/','Quantum computing research in a laboratory','science'),
  publication(16011,'CNN','https://edition.cnn.com/2026/11/22/controlled-match/','Football team wins the European championship','technology'),
  ...Array.from({length:24},(_,index)=>article(16100+index,{category:'04000000'})),
 ];
 const reader=new NewsPageService(new CorpusMemoryStore([epoch([...group,...others],[cityEdition])]),KEY,()=>NOW+1000);
 const query={language:'ro',cityId:city.id,countryCode:'RO',filter:'all',sourceScope:'all',geographicHome:true,cursor:null};
 const pages=[];let cursor=null;
 do{const page=await reader.read({...query,cursor});pages.push(page);cursor=page.nextCursor;}while(cursor);
 const items=pages.flatMap(page=>page.items),rounds=unpackRounds(pages[0].geographicPackages);
 assert.ok(pages.length>1);assert.ok(rounds.some(round=>new Set(round).size>1),'exercise a round containing multiple scopes');
 const urls=[],expectedEnds=[];let offset=0;
 for(const round of rounds){
  const categories=new Set(),publishers=new Set(),topics=new Set();
  for(const item of items.slice(offset,offset+round.length)){
   const category=item.category??item.story?.categories?.[0]??'other';
   assert.ok(!categories.has(category),'category repeated within the same round '+category);categories.add(category);
   const originals=[item,...(item.story?.related??[])];let after=item.story?.nextSourcesCursor;
   while(after){const page=await reader.readSources(after);originals.push(...page.sources);after=page.nextCursor;}
   const eventPublishers=new Set(),eventTopics=new Set();
   for(const original of originals){
    urls.push(original.card.sourceUrl);eventPublishers.add(original.card.publisher);
    eventTopics.add(original.kind==='local'?original.card.news.topic:original.card.topic);
   }
   for(const publisher of eventPublishers){assert.ok(!publishers.has(publisher),'publisher repeated within the same round '+publisher);publishers.add(publisher);}
   for(const topic of eventTopics){assert.ok(!topics.has(topic),'topic repeated within the same round '+topic);topics.add(topic);}
  }
  offset+=round.length;expectedEnds.push(offset);
 }
 assert.equal(items.filter(item=>item.story?.sourceTotal===5).length,1);
 const expected=[...group,...others].map(card=>card.sourceUrl).concat(cityEdition.snapshot.articles.map(card=>card.url));
 assert.equal(urls.length,expected.length);assert.deepEqual(new Set(urls),new Set(expected));
 const model=new NewsContinuation(async url=>new Response(JSON.stringify(await reader.read(parseNewsPageRequest(url))),{headers:{'Content-Type':'application/json'}}),()=>NOW+1000);
 await model.start({...query,city});while(model.view().canContinue&&model.view().error===null)await model.next();
 assert.equal(model.view().error,null);assert.deepEqual(model.view().items.map(item=>item.key),items.map(item=>item.key));
 assert.deepEqual(model.view().rounds.map(round=>round.end),expectedEnds,'reader preserves server round boundaries across page 20');
 assert.ok(model.view().rounds.every(round=>round.complete));
});

test('the ordinary Romanian Home places Oxfordshire after the nearby packages, keeps original URLs and admits a Guardian report about Romania nationally',async()=>{
 const entry=local(4),city=entry.city;
 const ox=publication(60101,'The Guardian','https://www.theguardian.com/uk-news/2026/dec/07/bomb-disposal-team-called-after-suspicious-package-sent-to-oxfordshire-barracks',
  'Counter-terrorism police investigate posting of suspicious package to Oxfordshire barracks');
 const ro=publication(60102,'The Guardian','https://www.theguardian.com/world/2026/dec/07/romanian-scholarships',
  'Schools reopen in Romania','work-education');
 const second=publication(60103,'DW','https://www.dw.com/en/rail/a-12560103','Rail workers strike across Romania','travel');
 const foreign=publication(60104,'HotNews.ro','https://hotnews.ro/chelsea-city-60104','Football team wins championship in London');
 const intl=Array.from({length:24},(_,i)=>article(60900+i));
 const originals=[ox,ro,second,foreign,...intl];
 const service=new NewsPageService(new CorpusMemoryStore([epoch(originals,[entry])]),KEY,()=>NOW+1000);
 const query={language:'ro',cityId:city.id,countryCode:'RO',filter:'all',period:'recent',sourceScope:'all',geographicHome:true,cursor:null};
 const page=await service.read(query);
 assert.ok(validNewsPage(page,NOW+1000,city));
 assert.deepEqual(page.coverage,{local:4,national:2,international:26});
 assert.deepEqual(page.geographicPackages.local,[1,1,1,1],'each Metrorex report is carried into a different round');
 assert.equal(page.items[0].kind,'local');assert.ok(page.geographicPackages.national[0]>=1);
 const all=[...page.items,...(await service.read({...query,cursor:page.nextCursor})).items];
 assert.deepEqual(new Set(all.map(item=>item.card.sourceUrl)),new Set([...originals.map(item=>item.sourceUrl),...entry.snapshot.articles.map(item=>item.url)]));
 const scopes=unpackRounds(page.geographicPackages).flat();
 for(const card of [ro,second])assert.equal(scopes[all.findIndex(item=>item.card.id===card.id)],'national');
 for(const card of [ox,foreign])assert.equal(scopes[all.findIndex(item=>item.card.id===card.id)],'international');
 assert.ok(all.findIndex(item=>item.card.id===ox.id)>1);
 const withoutCity=await service.read({...query,cityId:null});
 assert.ok([ro.id,second.id].includes(withoutCity.items[0].card.id));
 assert.deepEqual(withoutCity.geographicPackages.local,[]);
 const sparse=await new NewsPageService(new CorpusMemoryStore([epoch([ox])]),KEY,()=>NOW+1000).read({...query,cityId:null});
 assert.equal(sparse.items[0].card.id,ox.id);assert.deepEqual(sparse.geographicPackages.international,[1]);
 const fabricated={...page,geographicPackages:{...page.geographicPackages,local:[1,0,0,4]}};
 assert.equal(validNewsPage(fabricated,NOW+1000,city),false);
});

test('a city or country alias cannot become its own neighborhood and numbered sectors keep their identity',async()=>{
 const selected=city('Bucharest','RO');
 const titles=['București: incendiu în București','Incendiu în Sectorul 6, București','Accident în sectorul 3, București'];
 const cards=titles.map((title,index)=>publication(71060+index,'DW','https://www.dw.com/ro/test/a-'+(12571060+index),title));
 const reader=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW+1000);
 const query={language:'ro',sourceScope:'all',geographicHome:true,cityId:selected.id,cityConfirmed:true,countryCode:'RO',filter:'all',cursor:null};
 const plain=await reader.read(query);
 for(const name of ['Bucuresti','București','Bukarest',selected.name,'România','RO']){
  const page=await reader.read({...query,neighborhood:name});
  assert.deepEqual(page,plain,name);assert.equal(Object.hasOwn(page,'neighborhood'),false);
 }
 for(const label of ['Sector 6','Sectorul 6','sectorului 6']){
  const page=await reader.read({...query,neighborhood:label});
  assert.equal(page.neighborhood,label);assert.equal(page.coverage.neighborhood,1);
  assert.equal(page.items[0].card.title,titles[1]);assert.ok(validNewsPage(page,NOW+1000,selected));
  assert.equal(validNewsPage({...page,neighborhood:'București'},NOW+1000,selected),false);
 }
 const third=await reader.read({...query,neighborhood:'Sector 3'});
 assert.equal(third.coverage.neighborhood,1);assert.equal(third.items[0].card.title,titles[2]);
 const other=await reader.read({...query,neighborhood:'Sector 4'});
 assert.equal(other.coverage.neighborhood,0);assert.equal(other.coverage.local,3);
});

test('v3 keeps a deep native report on the shared-event card and follows its signed source order',async()=>{
 const {ICEO_SOURCES}=await import('../.build/src/iceo/registry.js');
 const feed=ICEO_SOURCES.find(source=>source.id==='nist-news'),url='https://www.nist.gov/news-events/news/controlled-security-notice/';
 const records=Array.from({length:9},(_,i)=>{
  const base=article(61000+i,{language:'de'});
  const title='Researchers published report '+i+' on the newly identified issue CVE-2026-60101';
  const card=i===8?{...base,title,sourceUrl:url,identity:url,id:hash(url).slice(0,24),sourceIds:[feed.id],topic:feed.topic,publisher:feed.publisher,
   boundary:feed.feed.boundary,attribution:feed.attribution,summary:'The company released an update for affected devices today.'}:
   {...base,title,date:iso(NOW-(i+1)*1000),articleSubject:{basis:'publisher-jsonld',articleUrl:base.sourceUrl,sections:['Education'],keywords:[]}};
  card.date=iso(NOW-(i+1)*1000);card.contentHash=hash(cardContent(card));return card;
 });
 const reader=new NewsPageService(new CorpusMemoryStore([epoch(records)]),KEY,()=>NOW+1000);
 const query={language:'en',cityId:null,countryCode:'RO',filter:'all',sourceScope:'all',geographicHome:true,cursor:null};
 const world=await reader.read({...query,countryCode:null});
 assert.deepEqual(world.coverage,{local:0,national:0,international:1});assert.ok(validNewsPage(world,NOW+1000));
 assert.deepEqual(world.items[0].story.nativeReading,{locale:'en',sourceId:records[8].id,revision:records[8].contentHash});
 const nextWorld=await reader.readSources(world.items[0].story.nextSourcesCursor);
 assert.equal(nextWorld.countryCode,null);assert.ok(nextWorld.sources.length);
 const page=await reader.read(query),item=page.items[0];
 assert.equal(item.story.basis,'shared-event');assert.equal(item.story.sourceTotal,9);
 assert.notEqual(item.card.id,records[8].id);
 assert.ok(item.story.related.some(source=>source.card.id===records[8].id));
 assert.deepEqual(item.story.nativeReading,{locale:'en',sourceId:records[8].id,revision:records[8].contentHash});
 const forged={...item,story:{...item.story,nativeReading:{...item.story.nativeReading,revision:'0'.repeat(64)}}};
 assert.equal(validNewsPage({...page,items:[forged]},NOW+1000),false);
 const ids=[item.card.id,...item.story.related.map(source=>source.card.id)];let cursor=item.story.nextSourcesCursor;
 const sourceReceipt=JSON.parse(Buffer.from(cursor.split('.')[0],'base64url'));
 assert.equal(sourceReceipt.orderVersion,'dlkt-home-diversity-20261215-r30-geo10');
 const staleBody=Buffer.from(JSON.stringify({...sourceReceipt,orderVersion:'dlkt-home-diversity-20261211-r30-geo5'})).toString('base64url');
 const signingKey=createHmac('sha256',KEY).update('dlkt-info/news-page/cursor-key/v1').digest();
 const staleCursor=staleBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+staleBody).digest('base64url');
 await assert.rejects(reader.readSources(staleCursor),/NEWS_EDITION_EXPIRED/,'signed pre-Core 15 source offsets cannot be replayed');
 const priorGeoBody=Buffer.from(JSON.stringify({...sourceReceipt,orderVersion:'dlkt-home-diversity-20261212-r30-geo6'})).toString('base64url');
 const priorGeoCursor=priorGeoBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+priorGeoBody).digest('base64url');
 await assert.rejects(reader.readSources(priorGeoCursor),/NEWS_EDITION_EXPIRED/,'the previous geographic order cannot reuse its signed source offset');
 const weatherGeoBody=Buffer.from(JSON.stringify({...sourceReceipt,orderVersion:'dlkt-home-diversity-20261212-r30-geo7'})).toString('base64url');
 const weatherGeoCursor=weatherGeoBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+weatherGeoBody).digest('base64url');
 await assert.rejects(reader.readSources(weatherGeoCursor),/NEWS_EDITION_EXPIRED/,'pre-weather-correction source offsets cannot replay under the new geographic order');
 const previousPriorityBody=Buffer.from(JSON.stringify({...sourceReceipt,orderVersion:'dlkt-home-diversity-20261214-r30-geo8'})).toString('base64url');
 const previousPriorityCursor=previousPriorityBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+previousPriorityBody).digest('base64url');
 await assert.rejects(reader.readSources(previousPriorityCursor),/NEWS_EDITION_EXPIRED/,'a pre-priority geographic offset cannot replay in the new order');
 const previousEvidenceBody=Buffer.from(JSON.stringify({...sourceReceipt,orderVersion:'dlkt-home-diversity-20261215-r30-geo9'})).toString('base64url');
 const previousEvidenceCursor=previousEvidenceBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+previousEvidenceBody).digest('base64url');
 await assert.rejects(reader.readSources(previousEvidenceCursor),/NEWS_EDITION_EXPIRED/,'pre-lead-evidence cursors cannot resume a differently classified edition');
 const oldVersionBody=Buffer.from(JSON.stringify({...sourceReceipt,version:'news-cursor-11'})).toString('base64url');
 const oldVersionCursor=oldVersionBody+'.'+createHmac('sha256',signingKey).update('dlkt-info/news-page/cursor/v1:'+oldVersionBody).digest('base64url');
 await assert.rejects(reader.readSources(oldVersionCursor),/NEWS_EDITION_EXPIRED/,'pre-subject-correction source offsets cannot replay');
 while(cursor){
  const next=await reader.readSources(cursor);
  assert.equal(next.offset,ids.length);ids.push(...next.sources.map(source=>source.card.id));cursor=next.nextCursor;
 }
 assert.equal(ids.length,9);assert.deepEqual(new Set(ids),new Set(records.map(card=>card.id)));
});
test('geographic rounds skip absent tiers and reject incorrect coverage counts',()=>{
 assert.deepEqual([...geographicReadingTiers({local:0,national:2,international:3})],['national','international','national','international','international']);
 assert.deepEqual([...geographicReadingTiers({local:0,national:0,international:0})],[]);
 for(const count of [-1,0.5,NaN,Infinity,5000]){
  assert.throws(()=>[...geographicReadingTiers({local:count,national:1,international:0})],/NEWS_COVERAGE_INVALID/);
 }
});

test('an editorial withdrawal excludes the exact paid original from a previously committed corpus before totals and paging',async()=>{
 const paidUrl='https://spotmedia.ro/stiri/sanatate/suplimente-pentru-imunitate-in-sezonul-rece-alege-dupa-nevoi-nu-dupa-numarul-de-produse';
 const title='Suplimente pentru imunitate în sezonul rece';
 const paid=publication(700,'Spotmedia.ro',paidUrl,title),editorial=publication(701,'Spotmedia.ro','https://spotmedia.ro/stiri/sanatate/editorial-de-control',title);
 const digiPaid=publication(724,'Digi24','https://www.digi24.ro/stiri/actualitate/sanatate/tanar-cu-dureri-severe-de-umar-tratat-printr-o-procedura-minim-invaziva-4068325','Tânăr cu dureri severe de umăr');
 const records=[paid,digiPaid,editorial,...Array.from({length:20},(_,i)=>article(702+i,{language:'ro'}))];
 const committed=epoch(records),before=JSON.stringify(committed);
 assert.equal(committed.corpus.cards.length,23);
 const service=new NewsPageService(new CorpusMemoryStore([committed]),KEY,()=>NOW+1000);
 const {pages,items}=await allPages(service,'ro',null);
 assert.equal(pages.length,2);assert.equal(items.length,21);assert.equal(new Set(items.map(item=>item.key)).size,21);
 assert.ok(pages.every(page=>page.total===21&&page.articleTotal===21));
 assert.equal(items.some(item=>item.card.sourceUrl===paidUrl||item.card.sourceUrl===digiPaid.sourceUrl),false);
 assert.ok(items.some(item=>item.card.sourceUrl===editorial.sourceUrl));
 assert.equal(JSON.stringify(committed),before);
});

