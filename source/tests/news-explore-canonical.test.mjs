import test from 'node:test';
import assert from 'node:assert/strict';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {validNewsPage,validNewsStorySourcesPage} from '../.build/src/iceo/news-page-contracts.js';
import {NEWS_SOURCES} from '../.build/src/iceo/news-sources.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {eventCityProof} from '../.build/src/local/cities.js';
import {NOW,iso,hash,article,local,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const KEY='test-only-news-cursor-writer-123456789012345678901234567890';
const endpoint='/api/news-page?lang=ro&sourceScope=all';
const query=(context={})=>({language:'ro',cityId:null,countryCode:null,sourceScope:'all',filter:'all',explore:true,cursor:null,...context});
function publication(index,publisher,sourceUrl,title,topic){
 const record={...article(index),id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,publisher,title,attribution:'Source: '+publisher+'. Open the original publication.'};
 if(topic){
  const binding=NEWS_SOURCES.find(source=>source.topic===topic&&source.id!=='editorial-frontpage');
  assert.ok(binding);record.topic=topic;record.sourceIds=[binding.id];
 }
 record.contentHash=hash(cardContent(record));return record;
}
async function pages(service,context){
 const result=[];let cursor=null;
 do{const page=await service.read({...context,cursor});result.push(page);cursor=page.nextCursor;assert.ok(result.length<=250);}while(cursor);
 return result;
}

test('Explore is an explicit canonical browse mode, not a Home alias or a language-only edition',()=>{
 assert.equal(parseNewsPageRequest(endpoint+'&explore=1&selection=browse&readingFields=3').explore,true);
 for(const suffix of ['&explore=0','&explore=2','&explore=1&explore=1','&explore=1&geographicHome=3',
  '&explore=1&selection=nf','&explore=1&lease=page2','&explore=1&neighborhood=Sector%206']){
  assert.throws(()=>parseNewsPageRequest(endpoint+suffix),/NEWS_PAGE_QUERY_INVALID/);
 }
 assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=ro&explore=1'),/NEWS_PAGE_QUERY_INVALID/);
 assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=ro&sourceScope=edition&explore=1'),/NEWS_PAGE_QUERY_INVALID/);
});

test('Explore uses event geography instead of publication country and never fills a sparse city with country or world stories',async()=>{
 const entry=local(4),city=entry.city;
 const national=[
  publication(60102,'The Guardian','https://www.theguardian.com/world/2026/dec/07/romanian-scholarships','Schools reopen in Romania','work-education'),
  publication(60103,'DW','https://www.dw.com/en/rail/a-12560103','Rail workers strike across Romania','travel'),
 ];
 const foreign=publication(60104,'HotNews.ro','https://hotnews.ro/chelsea-city-60104','Football team wins championship in London');
 const international=Array.from({length:24},(_,i)=>article(60900+i));
 const records=[...national,foreign,...international],store=new CorpusMemoryStore([epoch(records,[entry])]);
 const service=new NewsPageService(store,KEY,()=>NOW+1000);
 const cityPage=await service.read(query({cityId:city.id,countryCode:'RO'}));
 assert.equal(cityPage.explore,true);assert.ok(validNewsPage(cityPage,NOW+1000,city));
 assert.deepEqual(cityPage.coverage,{local:4,national:0,international:0});
 assert.deepEqual(new Set(cityPage.items.map(item=>item.card.sourceUrl)),new Set(entry.snapshot.articles.map(item=>item.url)));
 assert.equal(cityPage.articleTotal,4);assert.equal(cityPage.nextCursor,null);
 const countryPage=await service.read(query({countryCode:'RO'}));
 assert.equal(countryPage.explore,true);assert.ok(validNewsPage(countryPage,NOW+1000));
 assert.deepEqual(countryPage.coverage,{local:0,national:6,international:0});
 assert.deepEqual(new Set(countryPage.items.map(item=>item.card.id)),new Set([...national,...entry.snapshot.articles].map(card=>card.id)));
 const localItem=countryPage.items.find(item=>item.kind==='local');
 assert.ok(localItem);assert.deepEqual(localItem.card.originCity,city);
 const forged=structuredClone(countryPage);
 forged.items.find(item=>item.kind==='local').card.originCity.countryCode='FR';
 assert.equal(validNewsPage(forged,NOW+1000),false);
 const missing=structuredClone(countryPage);
 delete missing.items.find(item=>item.kind==='local').card.originCity;
 assert.equal(validNewsPage(missing,NOW+1000),false);
 assert.ok(cityPage.items.every(item=>item.card.originCity===undefined));
 const world=await pages(service,query());
 assert.ok(world.flatMap(page=>page.items).some(item=>item.kind==='local'&&item.card.id===localItem.card.id));
 assert.ok(world.every(page=>validNewsPage(page,NOW+1000)));
 const abroad=await service.read(query({countryCode:'FR'}));
 assert.ok(abroad.items.every(item=>item.kind!=='local'));
 assert.ok(countryPage.items.every(item=>item.card.id!==foreign.id));
 const category=countryPage.items[0].category??'other',filtered=await service.read(query({countryCode:'RO',filter:category}));
 assert.equal(filtered.total,countryPage.total);assert.equal(filtered.filteredTotal,countryPage.counts[category]);assert.ok(filtered.items.some(item=>item.key===countryPage.items[0].key));
 assert.ok(validNewsPage(filtered,NOW+1000));
 assert.equal(validNewsPage({...countryPage,explore:false},NOW+1000),false);
 assert.equal(validNewsPage({...countryPage,geographicPackages:undefined},NOW+1000),false);
 assert.equal(validNewsPage({...cityPage,coverage:{local:0,national:4,international:0}},NOW+1000,city),false);
 const sparse=await new NewsPageService(new CorpusMemoryStore([epoch([foreign])]),KEY,()=>NOW+1000).read(query({cityId:city.id,countryCode:'RO'}));
 assert.equal(sparse.total,0);assert.equal(sparse.filteredTotal,0);assert.equal(sparse.nextCursor,null);
 assert.deepEqual(sparse.coverage,{local:0,national:0,international:0});
 assert.ok(validNewsPage(sparse,NOW+1000,city));
 await assert.rejects(service.read(query({cityId:city.id,countryCode:'GB'})),/NEWS_PAGE_QUERY_INVALID/);
});

test('World Explore retains the immutable corpus identities over all signed pages; Home offsets cannot be replayed',async()=>{
 const records=Array.from({length:44},(_,index)=>article(68100+index));
 const service=new NewsPageService(new CorpusMemoryStore([epoch(records)]),KEY,()=>NOW+1000);
 const world=query(),result=await pages(service,world),items=result.flatMap(page=>page.items),first=result[0];
 assert.equal(items.length,44);assert.equal(new Set(items.map(item=>item.key)).size,44);
 assert.deepEqual(new Set(items.map(item=>item.card.id)),new Set(records.map(card=>card.id)));
 for(const page of result){assert.equal(page.explore,true);assert.equal(page.epoch,first.epoch);assert.equal(page.revision,first.revision);assert.equal(page.total,44);assert.equal(page.articleTotal,44);assert.ok(validNewsPage(page,NOW+1000));assert.deepEqual(page.coverage,{local:0,national:0,international:44});}
 const {explore:_mode,...neutral}=world,home={...neutral,geographicHome:true};
 const homePage=await service.read(home);assert.equal(homePage.explore,undefined);assert.ok(homePage.nextCursor);
 await assert.rejects(service.read({...home,cursor:first.nextCursor}),/NEWS_EDITION_EXPIRED/);
 await assert.rejects(service.read({...world,cursor:homePage.nextCursor}),/NEWS_EDITION_EXPIRED/);
 await assert.rejects(service.read({...world,countryCode:'RO',cursor:first.nextCursor}),/NEWS_CONTEXT_MISMATCH/);
});

test('Explore retains the unqualified original in World without selecting an ambiguous Paris from reader preferences',async()=>{
 const proof=eventCityProof('Paris');assert.ok(proof);assert.deepEqual(new Set(proof.candidates.map(candidate=>candidate[2])),new Set(['FR','US','ZA']));
 const ambiguous=publication(60102,'The Guardian','https://www.theguardian.com/world/2026/nov/22/controlled-paris-debrief','Macron welcomes Zelenskyy in Paris for talks on Ukraine and G20 debrief – Europe live');
 const service=new NewsPageService(new CorpusMemoryStore([epoch([ambiguous])]),KEY,()=>NOW+1000);
 for(const scope of [{cityId:'2988507',countryCode:'FR'},{countryCode:'FR'},{cityId:'4717560',countryCode:'US'},{countryCode:'US'}]){
  const page=await service.read(query(scope));assert.equal(page.total,0);assert.equal(page.articleTotal,0);assert.deepEqual(page.items,[]);assert.deepEqual(page.coverage,{local:0,national:0,international:0});
 }
 const world=await service.read(query());assert.equal(world.total,1);assert.equal(world.articleTotal,1);assert.equal(world.items[0].card.title,ambiguous.title);assert.equal(world.items[0].card.sourceUrl,ambiguous.sourceUrl);assert.deepEqual(world.coverage,{local:0,national:0,international:1});
});

test('Explore preserves the verified event at the chosen city when its story mentions a foreign summit debrief',async()=>{
 const summit=publication(60101,'BBC','https://www.bbc.com/news/articles/cqkgr5yeze9po','Trump closes G20 summit saying Putin wants a deal, but Zelensky does not');
 const paris=publication(60102,'The Guardian','https://www.theguardian.com/world/2026/nov/22/controlled-paris-debrief','Macron welcomes Zelenskyy in Paris, France for talks on Ukraine and G20 debrief – Europe live');
 const country=publication(60103,'The Guardian','https://www.theguardian.com/world/2026/nov/22/controlled-london-debrief','Starmer welcomes Macron in London, United Kingdom for talks and G7 debrief');
 const other=publication(60104,'BBC','https://www.bbc.com/news/articles/cqkgr5yeze9zz','G7 summit leaders reach a new trade agreement');
 const service=new NewsPageService(new CorpusMemoryStore([epoch([summit,paris,country,other])]),KEY,()=>NOW+1000);
 const cityPage=await service.read(query({cityId:'2988507',countryCode:'FR'}));
 assert.deepEqual(cityPage.items.map(item=>item.card.title),[paris.title]);
 assert.deepEqual(cityPage.coverage,{local:1,national:0,international:0});
 assert.equal(cityPage.articleTotal,1);
 const countryPage=await service.read(query({countryCode:'GB'}));
 assert.deepEqual(countryPage.items.map(item=>item.card.title),[country.title]);
 assert.equal(countryPage.articleTotal,1);
 const world=await service.read(query());
 assert.deepEqual(new Set(world.items.map(item=>item.card.title)),new Set([summit,paris,country,other].map(card=>card.title)));
});

test('Explore source continuation preserves all originals and their story identity under the same signed order',async()=>{
 const {ICEO_SOURCES}=await import('../.build/src/iceo/registry.js');
 const feed=ICEO_SOURCES.find(source=>source.id==='nist-news'),url='https://www.nist.gov/news-events/news/controlled-security-notice/';
 const records=Array.from({length:9},(_,i)=>{
  const base=article(61000+i,{language:'de'}),title='Researchers published report '+i+' on the newly identified issue CVE-2026-60101';
  const card=i===8?{...base,title,sourceUrl:url,identity:url,id:hash(url).slice(0,24),sourceIds:[feed.id],topic:feed.topic,publisher:feed.publisher,
   boundary:feed.feed.boundary,attribution:feed.attribution,summary:'The company released an update for affected devices today.'}:
   {...base,title,date:iso(NOW-(i+1)*1000),articleSubject:{basis:'publisher-jsonld',articleUrl:base.sourceUrl,sections:['Education'],keywords:[]}};
  card.date=iso(NOW-(i+1)*1000);card.contentHash=hash(cardContent(card));return card;
 });
 const service=new NewsPageService(new CorpusMemoryStore([epoch(records)]),KEY,()=>NOW+1000);
 const world=await service.read(query()),item=world.items[0];
 assert.equal(item.story.basis,'shared-event');assert.equal(item.story.sourceTotal,records.length);assert.ok(item.story.nextSourcesCursor);
 const ids=[item.card.id,...item.story.related.map(source=>source.card.id)];
 let cursor=item.story.nextSourcesCursor;
 while(cursor){
  const page=await service.readSources(cursor);
  assert.ok(validNewsStorySourcesPage(page,NOW+1000));assert.equal(page.explore,true);assert.equal(page.storyKey,item.story.key);
  assert.equal(page.epoch,world.epoch);assert.equal(page.offset,ids.length);
  ids.push(...page.sources.map(source=>source.card.id));cursor=page.nextCursor;
 }
 assert.equal(ids.length,records.length);assert.deepEqual(new Set(ids),new Set(records.map(card=>card.id)));
});
