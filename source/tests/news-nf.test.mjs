import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage,validNewsPageItem,NEWS_MAX_RESPONSE_BYTES} from '../.build/src/iceo/news-page-contracts.js';
import {rankEditorialCards,rankEditorialOriginals} from '../.build/src/iceo/editorial-ranking.js';
import {validNewsOrderEvidence,compareNewsOrderPriority,compareNewsOrderStable} from '../.build/src/iceo/news-order-evidence.js';
import * as browserOrder from '../public/news-order-evidence.js';
import {sourceEditionCountryCode} from '../.build/src/iceo/news-sources.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {newsCategory,NEWS_CATEGORIES} from '../.build/src/iceo/news-taxonomy.js';
import {newsCard} from '../.build/src/local/service.js';
import {validArchiveCard} from '../.build/src/share/archive.js';
import {findCity} from '../.build/src/local/cities.js';
import {parseLocalNews} from '../.build/src/local/news-service.js';
import {CITY_NEWS_FEEDS,newsFeedsFor} from '../.build/src/local/news-policy.js';
import {NOW,iso,hash,article,local,epoch,CorpusMemoryStore,CATEGORIES,syntheticNF} from './fixtures/news-corpus.mjs';

const KEY='nf-order-controlled-cursor-key-'.repeat(3),time=NOW+1000;
const query=(extra={})=>({language:'en',cityId:null,filter:'all',cursor:null,sourceScope:'all',...extra});
function report(id,title,{language='en',...fields}={}){
 const card={...article(id,{language}),title,...fields};
 card.id=hash(card.sourceUrl).slice(0,24);card.identity=card.sourceUrl;card.contentHash=hash(cardContent(card));return card;
}
function reader(records,locals=[]){
 const value=epoch(records,locals),store=new CorpusMemoryStore([value]);return {value,store,service:new NewsPageService(store,KEY,()=>time)};
}
async function allPages(service,extra={}){
 const pages=[],items=[];let cursor=null;
 do{const page=await service.read(query({...extra,cursor}));pages.push(page);items.push(...page.items);cursor=page.nextCursor;assert.ok(pages.length<=250);}while(cursor);
 return {pages,items};
}
function cycles(items){
 const remaining=new Map();for(const item of items){const category=item.category??'other';remaining.set(category,(remaining.get(category)??0)+1);}
 let offset=0;
 while(offset<items.length){
  const active=[...remaining].filter(([,n])=>n>0).map(([id])=>id),round=items.slice(offset,offset+active.length);
  assert.deepEqual(new Set(round.map(item=>item.category??'other')),new Set(active));
  if(offset&&active.length>1)assert.notEqual(items[offset-1].category,round[0].category);
  for(const item of round){const category=item.category??'other';remaining.set(category,remaining.get(category)-1);}offset+=active.length;
 }
}
const original=card=>({kind:'global',key:'article:'+card.id,category:newsCategory(card),card});
function sign(payload){
 const body=Buffer.from(JSON.stringify(payload)).toString('base64url'),key=createHmac('sha256',KEY).update('dlkt-info/news-page/cursor-key/v1').digest();
 return body+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+body).digest('base64url');
}
const decoded=token=>JSON.parse(Buffer.from(token.split('.')[0],'base64url').toString('utf8'));

test('NF opt-in evaluates every unclassified original while negation, speculation and the legacy reader stay bounded',()=>{
 const confirmed=report(1,'A ceasefire comes into effect'),negated=report(2,'A ceasefire does not come into effect'),
  speculative=report(3,'A ceasefire may come into effect'),unknown=report(4,'Unspecified editorial publication about several unrelated subjects'),
  feature=report(5,'Why you should understand the ceasefire agreement');
 const records=[unknown,negated,feature,speculative,confirmed],before=JSON.stringify(records);
 const ranked=rankEditorialOriginals(records,time,{countryCode:null,preferredTopics:[]},{classifyUnclassifiedHeadlines:true}),byId=new Map(ranked.map(view=>[view.card.id,view]));
 assert.equal(ranked[0].card,confirmed);assert.equal(byId.get(confirmed.id).editorial.developmentPriority,3);assert.equal(byId.get(confirmed.id).editorial.globalEssential,true);
 for(const card of [negated,speculative,unknown]){assert.equal(byId.get(card.id).editorial.developmentPriority,1);assert.equal(byId.get(card.id).editorial.globalEssential,false);}
 assert.equal(byId.get(feature.id).editorial.developmentPriority,0);
 const legacy=rankEditorialCards([confirmed],time)[0];assert.equal(legacy.category,undefined);assert.deepEqual(legacy.editorial.headlineSignals,[]);assert.equal(legacy.editorial.globalEssential,false);
 assert.equal(JSON.stringify(records),before);
});
test('a global NF round crosses local, national and international originals and an explicit major development can lead',async()=>{
 const entry=local(4),major=report(11,'A ceasefire comes into effect'),
  national=report(12,'Students receive scholarships for the new school year',{language:'ro',publisher:'HotNews.ro',sourceUrl:'https://hotnews.ro/nf-scholarships-fixture-2412113'}),
  science=report(13,'Astronomy research update for the regional observatory');
 const records=[science,national,major],before=JSON.stringify([records,entry]),{service}=reader(records,[entry]),{items,pages}=await allPages(service,{language:'ro',cityId:entry.city.id});
 assert.equal(items.length,7);assert.equal(items[0].card,major);assert.equal(items[0].nf.essential,true);cycles(items);
 const active=new Set(items.map(item=>item.category??'other')),first=items.slice(0,active.size);
 assert.ok(first.some(item=>item.kind==='local'));assert.ok(first.some(item=>item.card===national));assert.ok(first.some(item=>item.card===science));
 assert.equal(items.filter(item=>item.kind==='local').length,4);assert.deepEqual(pages[0].coverage,{national:1,local:4,international:2});
 for(const page of pages){assert.equal(page.version,'dlkt-news-page-5');assert.equal(validNewsPage(page,time,entry.city),true);}
 assert.equal(JSON.stringify([records,entry]),before);
});
test('publisher country stays provenance instead of becoming event geography or an importance bonus',async()=>{
 const london=findCity('2643743'),national=report(20,'A public institution releases a report about cultural participation',{publisher:'The Guardian',sourceUrl:'https://www.theguardian.com/culture/2026/nov/22/nf-provenance-fixture'}),
  aboutCountry=report(21,'United Kingdom residents discuss cultural participation at an annual forum');
 const {service}=reader([national,aboutCountry]),page=await service.read(query({cityId:london.id}));
 assert.equal(sourceEditionCountryCode(national),'GB');assert.equal(sourceEditionCountryCode(aboutCountry),'DE');assert.equal(page.items[0].card,aboutCountry);
 assert.equal(page.items.find(item=>item.card===national).nf.localReference,false);assert.equal(page.items.find(item=>item.card===national).nf.relevance,0);
 assert.equal(page.items.find(item=>item.card===aboutCountry).nf.relevance,2);assert.deepEqual(page.coverage,{national:1,local:0,international:1});assert.equal(national.context,undefined);
});
test('group priority uses one coherent original instead of combining development and another source frontpage signal',async()=>{
 const strong=report(30,'Regulator investigates CVE-2026-123456 cybersecurity incident',{date:iso(NOW-60000)}),
  promoted=report(31,'CVE-2026-123456 cybersecurity incident receives a publisher briefing',{publisher:'The Guardian',sourceUrl:'https://www.theguardian.com/technology/2026/nov/22/nf-cve-fixture',
   sourceIds:['news-unclassified','editorial-frontpage'],date:iso(NOW-500)}),
  independent=report(32,'Regulator investigates a separate cybersecurity data breach at operator',{date:iso(NOW-1000)});
 const records=[strong,promoted,independent],before=JSON.stringify(records),{service}=reader(records),page=await service.read(query());
 assert.equal(page.total,2);assert.equal(page.articleTotal,3);assert.equal(page.items[0].card,independent);
 const group=page.items.find(item=>item.story);assert.ok(group);assert.equal(group.nf.sourceId,strong.id);assert.equal(group.nf.publishedAt,strong.date);assert.equal(group.nf.frontpage,false);
 assert.equal(group.story.sourceTotal,2);assert.deepEqual(new Set([group.card,...group.story.related.map(source=>source.card)]),new Set([strong,promoted]));assert.equal(JSON.stringify(records),before);
});
test('permutation-stable editions preserve global rounds, page boundaries, exact projections and all originals',async()=>{
 const categories=Object.keys(CATEGORIES),records=Array.from({length:90},(_,i)=>article(100+i,{category:categories[i%categories.length]})),before=JSON.stringify(records);
 const a=reader(records),b=reader([...records].reverse()),left=await allPages(a.service),right=await allPages(b.service);
 assert.deepEqual(left.items.map(item=>item.key),right.items.map(item=>item.key));cycles(left.items);assert.equal(left.pages.length,5);assert.equal(left.items.length,90);
 assert.equal(new Set(left.items.map(item=>item.key)).size,90);assert.notEqual(left.items[19].category,left.items[20].category);
 for(const category of new Set(left.items.map(item=>item.category??'other'))){const filtered=await allPages(a.service,{filter:category});assert.deepEqual(filtered.items,left.items.filter(item=>(item.category??'other')===category));}
 assert.deepEqual(new Set(left.items.map(item=>item.card)),new Set(records));assert.equal(left.pages[0].articleTotal,90);assert.equal(Object.values(left.pages[0].counts).reduce((a,b)=>a+b,0),90);assert.equal(JSON.stringify(records),before);
});
test('the same person or event name with different actions remains separate instead of forcing semantic deduplication',async()=>{
 const records=[report(200,'Alex Morgan opens a new sports academy'),report(201,'Alex Morgan announces retirement from professional football'),
  report(202,'COP31 negotiators discuss a new draft agreement'),report(203,'COP31 protesters hold a demonstration outside the summit')],before=JSON.stringify(records),{service}=reader(records),page=await service.read(query());
 assert.equal(page.total,4);assert.equal(page.articleTotal,4);assert.ok(page.items.every(item=>item.story===undefined));assert.equal(JSON.stringify(records),before);
});
test('Page5 requires strict finite source-bound evidence while independent original lookups remain unranked',async()=>{
 const {service}=reader([report(300,'A ceasefire comes into effect')]),page=await service.read(query()),item=page.items[0],nf=item.nf;
 assert.equal(validNewsOrderEvidence(nf),true);assert.equal(validNewsPage(page,time),true);
 const bare={...item};delete bare.nf;assert.equal(validNewsPageItem(bare,time),true);assert.equal(validNewsPage({...page,items:[bare]},time),false);
 assert.equal(validNewsPage({...page,version:'dlkt-news-page-4'},time),false);
 for(const patch of [{development:NaN},{development:Infinity},{development:-1},{development:4},{development:'3'},{headline:3},{headline:Infinity},{relevance:8},{relevance:-1},
  {essential:false},{localReference:true},{privateField:'secret'},{sourceId:''},{sourceId:'<private>'},{publishedAt:'2026-11-22'}])assert.equal(validNewsOrderEvidence({...nf,...patch}),false,JSON.stringify(patch));
 assert.equal(validNewsOrderEvidence({...nf,version:'unknown'}),false);assert.equal(validNewsOrderEvidence([]),false);
 for(const patch of [{sourceId:'foreign-original'},{publishedAt:iso(NOW-20000)},{frontpage:true}])assert.equal(validNewsPage({...page,items:[{...item,nf:{...nf,...patch}}]},time),false,JSON.stringify(patch));
 assert.equal('nf' in item.card,false);assert.equal(item.nf.sourceId,item.card.id);
});

test('valid original timestamps retain their representation while NF normalizes only the derived ordering date',async()=>{
 const records=[
  report(310,'Controlled publication without fractional seconds',{date:'2026-11-22T11:59:50Z'}),
  report(311,'Controlled publication with positive offset',{date:'2026-11-22T13:59:49+02:00'}),
  report(312,'Controlled publication with negative offset',{date:'2026-11-22T06:59:48-05:00'})
 ],before=JSON.stringify(records),{service}=reader(records),page=await service.read(query());
 assert.equal(page.total,3);assert.equal(page.articleTotal,3);assert.equal(validNewsPage(page,time),true);
 for(const record of records){
  const item=page.items.find(candidate=>candidate.card.id===record.id);
  assert.equal(item.card,record);assert.equal(item.card.date,record.date);assert.equal(item.nf.publishedAt,new Date(record.date).toISOString());
  assert.equal(validNewsPageItem(item,time),true);
  assert.equal(validNewsPageItem({...item,nf:{...item.nf,publishedAt:iso(Date.parse(record.date)+1)}},time),false);
  assert.equal(validNewsPageItem({...item,nf:{...item.nf,sourceId:records.find(other=>other.id!==record.id).id}},time),false);
 }
 assert.equal(JSON.stringify(records),before);
});

test('browser and server use identical priority and stable tie semantics',()=>{
 const base=syntheticNF(original(article(400))).nf,values=[{...base,development:3,essential:true,sourceId:'a'},
  {...base,development:2,headline:2,discovered:true,sourceId:'b'},{...base,localReference:true,sourceId:'local-news:683506:fixture'},
  {...base,relevance:4,sourceId:'d'},{...base,discovered:true,frontpage:true,sourceId:'e'},{...base,sourceId:'f'},{...base,development:0,sourceId:'g'}];
 for(const value of values){assert.equal(validNewsOrderEvidence(value),true);assert.equal(browserOrder.validNewsOrderEvidence(value),true);}
 for(const a of values)for(const b of values){assert.equal(browserOrder.compareNewsOrderPriority(a,b),compareNewsOrderPriority(a,b));assert.equal(browserOrder.compareNewsOrderStable(a,b),compareNewsOrderStable(a,b));}
 assert.deepEqual([...values].reverse().sort((a,b)=>compareNewsOrderPriority(a,b)||compareNewsOrderStable(a,b)),values);
});
test('pre-grouping page and source cursors expire before a corpus read',async()=>{
 const first=reader(Array.from({length:25},(_,i)=>article(500+i))),page=await first.service.read(query()),payload=decoded(page.nextCursor),reads=first.store.reads.length;
 assert.equal(payload.orderVersion,'dlkt-nf-v2-finite-selection-20261216-r30-geo21');assert.equal(payload.version,'news-cursor-12');assert.equal(payload.selection,'browse');
 for(const version of ['news-cursor-8','news-cursor-9'])await assert.rejects(first.service.read(query({cursor:sign({...payload,version})})),/NEWS_EDITION_EXPIRED/);
 assert.equal(first.store.reads.length,reads);
 const previousOrders=['iptc17-local-national-world-publisher-rounds-20261202-r16','dlkt-nf-v1-global-category-rounds-20261202-r17','dlkt-nf-v2-finite-selection-20261202-r18','dlkt-nf-v2-finite-selection-20261203-r19','dlkt-nf-v2-finite-selection-20261203-r20','dlkt-nf-v2-finite-selection-20261203-r21','dlkt-nf-v2-finite-selection-20261206-r22','dlkt-geographic-home-20261206-r23',
  'dlkt-nf-v2-finite-selection-20261206-r24','dlkt-geographic-home-20261206-r25','dlkt-geographic-home-20261207-r26','dlkt-home-diversity-20261207-r28','dlkt-nf-v2-finite-selection-20261216-r30-geo13','dlkt-nf-v2-finite-selection-20261216-r30-geo14','dlkt-nf-v2-finite-selection-20261216-r30-geo15','dlkt-nf-v2-finite-selection-20261216-r30-geo16','dlkt-nf-v2-finite-selection-20261216-r30-geo17','dlkt-nf-v2-finite-selection-20261216-r30-geo18','dlkt-nf-v2-finite-selection-20261216-r30-geo19','dlkt-nf-v2-finite-selection-20261216-r30-geo20'];
 for(const orderVersion of previousOrders){
  await assert.rejects(first.service.read(query({cursor:sign({...payload,orderVersion})})),/NEWS_EDITION_EXPIRED/);assert.equal(first.store.reads.length,reads);
 }
 const second=reader(Array.from({length:6},(_,i)=>report(600+i,'CVE-2026-789012 cybersecurity report from publication '+i))),groupPage=await second.service.read(query()),group=groupPage.items[0];
 assert.ok(group.story.nextSourcesCursor);const sourcePayload=decoded(group.story.nextSourcesCursor),sourceReads=second.store.reads.length;
 assert.equal(sourcePayload.orderVersion,'dlkt-nf-v2-finite-selection-20261216-r30-geo21');assert.equal(sourcePayload.version,'news-cursor-12');assert.equal(sourcePayload.selection,'browse');
 for(const version of ['news-cursor-8','news-cursor-9'])await assert.rejects(second.service.readSources(sign({...sourcePayload,version})),/NEWS_EDITION_EXPIRED/);
 assert.equal(second.store.reads.length,sourceReads);
 for(const orderVersion of previousOrders){
  await assert.rejects(second.service.readSources(sign({...sourcePayload,orderVersion})),/NEWS_EDITION_EXPIRED/);assert.equal(second.store.reads.length,sourceReads);
 }
});
test('a local strongest original remains bound to its grouped source and every source is preserved',async()=>{
 const city=findCity('683506'),feed=newsFeedsFor(city)[0],titles=Array.from({length:20},(_,i)=>'Bucuresti: Consiliul prezinta raportul pentru scolile din comunitate dupa consultarea publica numarul '+i);
 const entries=titles.map((title,i)=>'<item><title>'+title+'</title><link>https://b365.ro/nf-control-'+(523450+i)+'/</link><pubDate>'+new Date(NOW-10000).toUTCString()+'</pubDate></item>').join('');
 const body='<rss version="2.0"><channel><title>'+feed.title+'</title><link>'+feed.home+'</link>'+entries+'</channel></rss>';
 const parsed=parseLocalNews(body,feed.id,city,iso(NOW),NOW,{full:true});assert.equal(parsed.articles.length,20);
 const entry={city,snapshot:{articles:parsed.articles,sources:newsFeedsFor(city).map(source=>({sourceId:source.id,publisher:source.publisher,feedUrl:source.endpoint,termsUrl:source.termsUrl,
  state:'ready',checkedAt:iso(NOW),count:source.id===feed.id?20:0,rejected:0,error:null}))}};
 const records=titles.flatMap((title,i)=>Array.from({length:3},(_,j)=>report(1000+i*3+j,title,{language:'ro',boundary:'日'.repeat(3900),attribution:'文'.repeat(3900)})));
 const before=JSON.stringify([records,entry]),{service}=reader(records,[entry]),page=await service.read(query({language:'ro',cityId:city.id}));
 assert.equal(page.total,20);assert.equal(page.articleTotal,80);assert.equal(page.items.length,20);assert.equal(validNewsPage(page,time,city),true);
 assert.ok(Buffer.byteLength(JSON.stringify(page))<=NEWS_MAX_RESPONSE_BYTES);
 const seen=new Set();
 for(const item of page.items){
  assert.equal(item.kind,'global');assert.equal(item.nf.localReference,true);assert.notEqual(item.nf.sourceId,item.card.id);
  const sources=[{kind:item.kind,card:item.card},...item.story.related],proof=sources.find(source=>source.card.id===item.nf.sourceId);assert.ok(proof);assert.equal(proof.kind,'local');
  assert.equal(proof.card.news.publishedAt,item.nf.publishedAt);
  let cursor=item.story.nextSourcesCursor;while(cursor){const next=await service.readSources(cursor);sources.push(...next.sources);cursor=next.nextCursor;}
  assert.equal(sources.length,4);for(const source of sources){assert.equal(seen.has(source.card.sourceUrl),false);seen.add(source.card.sourceUrl);}
 }
 assert.equal(seen.size,80);assert.equal(JSON.stringify([records,entry]),before);
});


test('the finite 1.5 MiB transport cap accommodates twenty primary and strongest originals plus bounded wrappers',()=>{
 assert.equal(NEWS_MAX_RESPONSE_BYTES,1_572_864);
 // This deliberately overestimates each accepted local field. Isolated UTF-16
 // surrogates cost six JSON bytes per unit, including six full-length anchors
 // that cannot all occur in a real quote. No widened local contract is introduced.
 const hostile=size=>'\ud800'.repeat(size),stamp=iso(NOW);
 for(const feed of CITY_NEWS_FEEDS){
  const titleLength=Math.min(300,feed.quoteLimit),news={
   id:'i'.repeat(100),sourceId:feed.id,title:hostile(titleLength),summary:hostile(Math.max(0,feed.quoteLimit-titleLength-1)),
   publisher:feed.publisher,url:'a'.repeat(2000),publishedAt:stamp,checkedAt:stamp,validUntil:stamp,topic:'environment',cityId:feed.cityId,
   geographyBasis:'article-place-reference',geoAnchors:Array.from({length:6},()=>hostile(feed.quoteLimit)),
   documentHash:'f'.repeat(64),documentUrl:feed.endpoint,attribution:feed.attribution,
   ...(feed.licenseUrl?{byline:hostile(205),licenseUrl:feed.licenseUrl}:{})
  };
  const upper=newsCard(news,{...findCity(feed.cityId),name:hostile(200)});
  assert.ok(Buffer.byteLength(JSON.stringify(upper))+64<=32_768,'local generated original upper bound, including optional fallback text: '+feed.id);
 }
 const token='a'.repeat(2004)+'.'+'a'.repeat(43),nf={version:'dlkt-nf-1',development:3,essential:true,localReference:false,relevance:4,
  discovered:true,headline:2,frontpage:true,publishedAt:stamp,sourceId:'a'.repeat(200)};
 const itemWrapper={kind:'global',key:'local:'+'i'.repeat(100),category:'17000000',card:{},nf,
  story:{key:'story:'+'f'.repeat(64),basis:'matching-headlines',related:[{kind:'global',card:{}}],sourceTotal:5000,nextSourcesCursor:token}};
 assert.ok(Buffer.byteLength(JSON.stringify(itemWrapper))<=4096);
 const envelope={version:'dlkt-news-page-5',epoch:'9'.repeat(16),revision:Number.MAX_SAFE_INTEGER,generatedAt:stamp,startedAt:stamp,expiresAt:stamp,
  language:'a'.repeat(100),cityId:'9'.repeat(12),countryCode:'ZZ',coverage:{national:5000,local:5000,international:5000},
  period:'today',day:{date:'2026-11-22',timeZone:hostile(80),start:stamp,end:stamp},sourceScope:'edition',filter:'17000000',items:[],
  total:5000,articleTotal:5000,filteredTotal:5000,counts:Object.fromEntries(['other',...NEWS_CATEGORIES.map(c=>c.id)].map(id=>[id,5000])),nextCursor:token};
 assert.ok(Buffer.byteLength(JSON.stringify(envelope))<=8192);
 assert.ok(20*(2*32_768+4096)+8192<NEWS_MAX_RESPONSE_BYTES);
});
test('twenty large incidents keep their complete primary, stronger partial, real payload trimming and all eighty originals',async()=>{
 const places=['Bucuresti','Cluj','Brasov','Sibiu','Constanta','Timisoara','Oradea','Arad','Iasi','Braila','Galati','Bacau','Suceava','Deva','Alba','Tulcea','Giurgiu','Ploiesti','Pitesti','Satu Mare'];
 const records=places.flatMap((place,index)=>Array.from({length:4},(_,part)=>{
  const partial=part===1,id=2000+index*4+part,url='https://www.theguardian.com/world/2026/nov/22/nf-hotel-fire-'+id;
  return report(id,'Hotelul '+(partial?'':'Meridian ')+'din '+place+' arde. '+'記'.repeat(1400),{
   sourceUrl:url,publisher:'The Guardian',sourceIds:partial?['news-unclassified','editorial-frontpage']:['news-unclassified'],
   date:iso(NOW-(partial?1000:10000+part*1000)),boundary:'日'.repeat(3900),attribution:'文'.repeat(3900)
  });
 }));
 assert.ok(records.every(validArchiveCard),'all eighty large originals pass the existing archive integrity and source policy');
 assert.ok(records.every(card=>Buffer.byteLength(JSON.stringify(card))<=32_768));
 assert.ok(Buffer.byteLength(JSON.stringify(records))>NEWS_MAX_RESPONSE_BYTES,'the untrimmed twenty groups exceed the new finite cap');
 const before=JSON.stringify(records),{service}=reader(records),page=await service.read(query());
 assert.equal(page.items.length,20);assert.equal(page.total,20);assert.equal(page.articleTotal,80);assert.equal(validNewsPage(page,time),true);
 assert.ok(Buffer.byteLength(JSON.stringify(page))<=NEWS_MAX_RESPONSE_BYTES);
 assert.ok(page.items.some(item=>item.story.related.length<3),'real response trimming removes optional preview originals');
 const seen=new Set();
 for(const item of page.items){
  assert.match(item.card.title,/^Hotelul Meridian din /u);assert.equal(item.nf.frontpage,true);assert.notEqual(item.nf.sourceId,item.card.id);
  const proof=item.story.related.find(source=>source.card.id===item.nf.sourceId);assert.ok(proof);assert.match(proof.card.title,/^Hotelul din /u);
  assert.equal(item.nf.publishedAt,proof.card.date);assert.equal(proof.card.sourceIds.includes('editorial-frontpage'),true);
  const sources=[{kind:item.kind,card:item.card},...item.story.related];let cursor=item.story.nextSourcesCursor;
  while(cursor){const next=await service.readSources(cursor);sources.push(...next.sources);cursor=next.nextCursor;}
  assert.equal(sources.length,4);for(const source of sources){assert.equal(seen.has(source.card.sourceUrl),false);seen.add(source.card.sourceUrl);}
 }
 assert.deepEqual(seen,new Set(records.map(card=>card.sourceUrl)));assert.equal(JSON.stringify(records),before);
});
