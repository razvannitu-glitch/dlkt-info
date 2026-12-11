import test from 'node:test';
import assert from 'node:assert/strict';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {NEWS_MAX_RESPONSE_BYTES,validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {continuationItems,NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {createNewsStorySourcesState,appendNewsStorySources} from '../.build/src/iceo/news-story-browser.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {newsCategory} from '../.build/src/iceo/news-taxonomy.js';
import {validArchiveCard} from '../.build/src/share/archive.js';
import {article,CorpusMemoryStore,epoch,hash,iso,NOW} from './fixtures/news-corpus.mjs';

const education='05000000',science='13000000',now=NOW+1000;
const request={language:'en',countryCode:null,cityId:null,sourceScope:'all',filter:'all',cursor:null};
function original(id,title,section,extra={}){
 const card={...article(id),title,...extra};
 card.attribution='Source: '+card.publisher+'. Open the original publication.';
 card.id=hash(card.sourceUrl).slice(0,24);card.identity=card.sourceUrl;
 if(section)card.articleSubject={basis:'publisher-jsonld',articleUrl:card.sourceUrl,sections:[section],keywords:[]};
 card.contentHash=hash(cardContent(card));return card;
}
function service(cards){return new NewsPageService(new CorpusMemoryStore([epoch(cards)]),'verified-category-membership-012345678901234567890123456789',()=>now);}
const story='The full results of the Fairbourne project are announced to the public today';
const mixed=Array.from({length:7},(_,i)=>original(70000+i,story,i===6?'Science':i===5?null:'Education',
 {date:new Date(NOW-i*60000-10000).toISOString()}));
const separate=original(80007,'Independent laboratory publishes its latest observations of the red planet','Science',
 {topic:'science',sourceIds:['news-science'],publisher:'BBC',sourceUrl:'https://www.bbc.com/news/articles/c01801234567'});
test('a named category exposes the same primary with a verifiable matching original, including after the source preview',async()=>{
 const client=service(mixed),all=await client.read(request),base=all.items[0];
 assert.equal(all.total,1);assert.equal(all.articleTotal,7);assert.equal(all.counts.other,0);
 assert.equal(all.counts[education],1);assert.equal(all.counts[science],1);
 assert.equal(base.category,education);assert.deepEqual(base.story.categories,[education,science]);
 assert.ok(base.story.related.every(source=>newsCategory(source.card)!==science));
 assert.equal((await client.read({...request,filter:'other'})).filteredTotal,0);
 for(const filter of [science,education]){
  const page=await client.read({...request,filter}),item=page.items[0];assert.equal(validNewsPage(page,now),true);
  assert.equal(item.key,base.key);assert.equal(item.card.id,base.card.id);assert.equal(item.category,education);
  assert.equal(continuationItems([item],now,{...request,filter})[0].category,filter);
  let state=createNewsStorySourcesState(item,page,now);assert.ok(state);
  const seen=[...state.sources];assert.ok(seen.some(source=>newsCategory(source.card)===filter));
  while(state.nextCursor){
   const next=await client.readSources(state.nextCursor);assert.equal(next.filter,filter);
   state=appendNewsStorySources(state,next,now);assert.ok(state);seen.push(...next.sources);
  }
  assert.equal(seen.length,mixed.length);assert.deepEqual(new Set(seen.map(source=>source.card.sourceUrl)),new Set(mixed.map(card=>card.sourceUrl)));
  const controller=new NewsContinuation(async()=>Response.json(page),()=>now);
  await controller.start({...request,filter});
  assert.equal(controller.view().error,null);assert.deepEqual(controller.view().items.map(item=>item.key),[base.key]);assert.equal(controller.view().newsExhausted,true);
 }
 const wrong={...base,story:{...base.story,categories:[science]}};
 assert.equal(validNewsPage({...all,items:[wrong]},now),false);
});
test('finite selection retains unique primary categories when its selected stories share a secondary category',async()=>{
 const page=await service([...mixed,separate]).read({...request,selection:'nf'});
 assert.equal(page.items.length,2);assert.equal(page.nextCursor,null);
 assert.equal(page.counts[science],2);assert.equal(page.primaryCounts[science],1);
 assert.equal(new Set(page.items.map(item=>item.category)).size,2);assert.equal(validNewsPage(page,now),true);
});
test('a byte-limited category page preserves three distinct witnesses and every source across its signed continuations',async()=>{
 const places=['Bucuresti','Cluj','Brasov','Sibiu','Constanta','Timisoara','Oradea','Arad','Iasi','Braila','Galati','Bacau','Suceava','Deva','Alba','Tulcea','Botosani','Ploiesti','Pitesti','Satu Mare'];
 const records=places.flatMap((place,index)=>Array.from({length:5},(_,part)=>{
  const id=7000+index*5+part,base=article(id,{language:part===3?'ro':'en'}),section=part===2?'Science':'Education';
  if(part===1){
   base.sourceUrl='https://www.theguardian.com/world/2026/nov/22/nf-hotel-fire-'+id;
   base.identity=base.sourceUrl;base.id=hash(base.sourceUrl).slice(0,24);base.publisher='The Guardian';
  }
  const card={...base,title:'Hotelul '+(part===1?'':'Meridian ')+'din '+place+' arde. '+(part===3?'Pompierii au evacuat toate persoanele din clădire și au închis strada pentru a stinge incendiul.':'記'.repeat(1400)),sourceIds:part===1?['news-unclassified','editorial-frontpage']:['news-unclassified'],
  date:iso(NOW-(part===1?1000:10000+part*1000)),boundary:'日'.repeat(3900),attribution:'文'.repeat(3900),
  articleSubject:{basis:'publisher-jsonld',articleUrl:base.sourceUrl,sections:[section],keywords:[]}};
  card.contentHash=hash(cardContent(card));return card;
 }));

 assert.ok(records.every(card=>validArchiveCard(card)));
 const client=service(records),context={...request,language:'ro',filter:science};
 const seenCards=new Set(),seenStories=new Set();let cursor=null;
 do{
  const page=await client.read({...context,cursor});assert.ok(validNewsPage(page,now));
  assert.ok(Buffer.byteLength(JSON.stringify(page))<=NEWS_MAX_RESPONSE_BYTES);
  if(cursor===null){
   assert.ok(page.nextCursor);assert.ok(page.items.length<20);
   assert.equal(validNewsPage({...page,items:page.items.slice(0,1)},now),false);
  }
  for(const item of page.items){
   assert.equal(seenStories.has(item.key),false);seenStories.add(item.key);
   const proof=item.story.related.find(source=>source.card.id===item.nf.sourceId);
   const category=item.story.related.find(source=>newsCategory(source.card)===science);
   const native=item.story.related.find(source=>source.card.title.includes('Pompierii au evacuat'));
   assert.ok(proof,'retain the ranking witness');
   assert.ok(category,'retain the category witness');
   assert.ok(native,'retain the independently confirmed Romanian headline');
   assert.equal(new Set([proof,category,native]).size,3);
   assert.equal(item.story.nativeReading.sourceId,native.card.id);
   assert.equal(item.story.nativeReading.field,'title','the publisher supplies a confirmed Romanian title and no summary');
   assert.equal(continuationItems([item],now,context)[0].url,native.card.sourceUrl);
   let state=createNewsStorySourcesState(item,page,now);assert.ok(state);
   while(state.nextCursor){state=appendNewsStorySources(state,await client.readSources(state.nextCursor),now);assert.ok(state);}
   for(const source of state.sources){assert.equal(seenCards.has(source.card.id),false);seenCards.add(source.card.id);}
  }
  cursor=page.nextCursor;
 }while(cursor);
 assert.equal(seenStories.size,20);assert.deepEqual(seenCards,new Set(records.map(card=>card.id)));
 const controller=new NewsContinuation(async url=>Response.json(await client.read(parseNewsPageRequest(url))),()=>now);
 await controller.start(context);
 for(let i=0;controller.view().canContinue&&i<20;i++)await controller.next(true);
 const state=controller.view();assert.equal(state.error,null);assert.equal(state.newsExhausted,true);
 assert.equal(state.items.length,seenStories.size);assert.deepEqual(new Set(state.items.map(item=>item.key)),seenStories);
});

test('source drawers preserve the exact signed group when an original receives a new independently verified observation',async()=>{
 const cards=mixed.map(card=>({...card,observedAt:iso(NOW-3597000)}));
 let at=NOW;const old=epoch(cards),store=new CorpusMemoryStore([old]);
 const reader=new NewsPageService(store,'verified-category-membership-012345678901234567890123456789',()=>at);
 const first=await reader.read({...request,pageLease:true});assert.equal(first.items.length,1);
 const item=first.items[0];assert.ok(item.story?.nextSourcesCursor);assert.equal(item.story.sourceTotal,7);
 at+=4000;
 const latest=epoch(cards.map(card=>({...card,observedAt:iso(at)})),[],{now:at,id:'2',revision:2});
 store.epochs.set('2',latest);store.latest='2';
 const next=await reader.readSources(item.story.nextSourcesCursor);
 assert.equal(next.epoch,first.epoch);assert.equal(next.storyKey,item.story.key);assert.equal(next.editionExpiresAt,first.editionExpiresAt);
 assert.equal(next.sources.length,7-1-item.story.related.length);assert.equal(next.nextCursor,null);
 assert.ok(next.sources.every(source=>source.card.observedAt===iso(at)));
 assert.equal(new Set([item.card.id,...item.story.related.map(source=>source.card.id),...next.sources.map(source=>source.card.id)]).size,7);
});
