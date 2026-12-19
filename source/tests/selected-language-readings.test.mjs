import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import {handleNewsPage} from '../.build/api/news-page.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {NewsContinuation,continuationItems} from '../.build/src/iceo/news-continuation.js';
import * as contracts from '../.build/src/iceo/news-page-contracts.js';
import * as native from '../.build/src/iceo/news-original-language.js';
import {newsroomRevisionPayload} from '../.build/src/iceo/newsroom-readings.js';
import {NewsroomEditionReadings,reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {prepareNewsroomCatalog} from '../.build/src/iceo/newsroom-preparation.js';
import {reviewedBriefForCurrentSources} from '../.build/src/iceo/news-story-browser.js';
import {findCity} from '../.build/src/local/cities.js';
import {parseLocalNews} from '../.build/src/local/news-service.js';
import {newsFeedsFor} from '../.build/src/local/news-policy.js';
import {newsCard} from '../.build/src/local/service.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {DAILY_FEEDS} from '../.build/src/iceo/daily-feeds.js';
import {article,epoch,hash,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const networkAttempts=[];
const blocked=name=>(..._args)=>{networkAttempts.push(name);throw Error('UNEXPECTED_TEST_NETWORK:'+name);};
globalThis.fetch=async()=>blocked('fetch')();
http.request=blocked('http.request');http.get=blocked('http.get');https.request=blocked('https.request');https.get=blocked('https.get');
net.connect=blocked('net.connect');net.createConnection=blocked('net.createConnection');tls.connect=blocked('tls.connect');
test.after(()=>assert.deepEqual(networkAttempts,[]));

const NOW=Date.parse('2026-12-14T12:00:00.000Z');
const city=findCity('683506'),key='selected-language-original-test-key-'.repeat(3);
const title='Consiliul local din București a aprobat un nou plan pentru transportul public.';
const summary='Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.';
const englishTitle='The city council approved a new public transport plan after a lengthy debate on Tuesday.';
const englishSummary='Local residents will receive additional public transport services under the new investment programme.';
const context={language:'en',sourceScope:'all',cityId:city.id,city,countryCode:'RO',cityConfirmed:true,geographicHome:true,filter:'all',period:'recent',pageLease:true};
const base='/api/news-page?lang=en&category=all&sourceScope=all&city=683506&country=RO&cityConfirmed=1&geographicHome=3&lease=page';
function localOriginals(rows=[{title,summary}]){
 const source=newsFeedsFor(city).find(value=>value.id==='bucharest-buletin');
 const xml='<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>'+source.title+'</title><link>'+source.home+'</link>'+rows.map((row,index)=>
  '<item><title>'+row.title+'</title><link>https://buletin.de/bucuresti/controlled-transport-reading-'+index+'/</link><pubDate>'+new Date(NOW-60_000).toUTCString()+'</pubDate>'+
  '<dc:creator>Controlled Author</dc:creator>'+(row.summary===undefined?'':'<description>'+row.summary+'</description>')+'</item>').join('')+'</channel></rss>';
 const extracted=parseLocalNews(xml,source.id,city,new Date(NOW).toISOString(),NOW,{full:true});
 assert.equal(extracted.articles.length,rows.length);
 return {city,snapshot:{articles:extracted.articles,sources:newsFeedsFor(city).map(feed=>({sourceId:feed.id,publisher:feed.publisher,feedUrl:feed.endpoint,termsUrl:feed.termsUrl,
  state:'ready',checkedAt:new Date(NOW).toISOString(),count:feed.id===source.id?rows.length:0,rejected:0,error:null}))}};
}
function service(cards=[],locals=[localOriginals()]){
 const store=new CorpusMemoryStore([epoch(cards,locals,{now:NOW})]);
 return {source:new NewsPageService(store,key,()=>NOW),store};
}
function globalOriginal(id,{title:headline=englishTitle,summary:excerpt=englishSummary,...patch}={}){
 const definition=DAILY_FEEDS.find(source=>source.id==='nsf-news'),url='https://www.nsf.gov/news/controlled-native-reading-'+id;
 const card={...article(id,{now:NOW}),id:hash(url).slice(0,24),identity:url,sourceUrl:url,publisher:definition.publisher,
  sourceIds:[definition.id],topic:definition.topic,attribution:definition.attribution,title:headline,
  ...(excerpt===null?{}:{summary:excerpt}),...patch};
 card.contentHash=hash(cardContent(card));return card;
}
function originalWithoutEditionHint(id,headline,excerpt){
 const definition=DAILY_FEEDS.find(source=>source.id==='ec-press'),url='https://ec.europa.eu/commission/presscorner/detail/en/ip_26_'+id;
 const card={...article(id,{now:NOW}),id:hash(url).slice(0,24),identity:url,sourceUrl:url,publisher:definition.publisher,
  sourceIds:[definition.id],topic:definition.topic,attribution:definition.attribution,title:headline,
  byline:definition.publisher,licenseUrl:'https://creativecommons.org/licenses/by/4.0/',...(excerpt===null?{}:{summary:excerpt})};
 card.contentHash=hash(cardContent(card));return card;
}
function catalogueFetcher(rows=[],locale='en',calls=[]){
 return async(url,options)=>{
  calls.push(String(url));assert.equal(url,'https://raw.githubusercontent.com/razvannitu-glitch/dlkt-info/refs/heads/dlkt-newsroom/readings/'+locale+'.json');
  assert.equal(options.method,'GET');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  return new Response(JSON.stringify({version:1,locale,rows}),{headers:{'content-type':'application/json'}});
 };
}
async function call(url,source,fetcher=catalogueFetcher(),preparedReader=null,method='GET'){
 const response={headers:{},statusCode:0,body:'',setHeader(key,value){this.headers[key]=value;},end(body=''){this.body=body;}};
 await handleNewsPage({url,method,headers:{}},response,source,()=>NOW,fetcher,preparedReader);
 return response;
}
async function catalogRow(item,locale='ro'){
 const sources=[item,...(item.story?.related??[])];
 const row={key:item.story?.key??item.key,url:item.card.sourceUrl,evidenceSha256:await reviewedEvidenceDigest(sources),title,summary,
  evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Controlled editorial test evidence.'}))};
 return {...row,revision:locale+'-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)};
}

test('a retained English transport confirms its real Romanian original through EN to RO to EN',async()=>{
 const {source,store}=service(),requests=[],catalogueRequests=[],fetcher=catalogueFetcher([], 'en',catalogueRequests);
 const model=new NewsContinuation(async(url,init)=>{
  requests.push(String(url));assert.equal(init.method,'GET');assert.equal(init.credentials,'omit');
  const result=await call(String(url),source,fetcher);assert.equal(result.statusCode,200,result.body);
  return new Response(result.body,{headers:result.headers});
 },()=>NOW);
 await model.start(context);
 const before=model.view();assert.equal(before.error,null);assert.equal(before.items.length,1);
 const originals=JSON.stringify(before.items.map(item=>item.card)),keys=before.items.map(item=>item.key),readingId=before.readingId,cursor=before.page.nextCursor;
 assert.deepEqual(await native.prepareNativeOriginalFields(before.items[0],'ro'),['title','summary']);
 assert.equal(contracts.confirmedReadingFields(before.items[0],before.items[0],'en'),null);
 await model.start({...context,language:'ro'});
 const after=model.view(),shown=continuationItems(after.items,NOW,{language:'ro',countryCode:'RO',filter:'all'});
 assert.equal(after.page,before.page);assert.equal(after.readingId,readingId);assert.equal(after.page.nextCursor,cursor);
 assert.deepEqual(after.items.map(item=>item.key),keys);assert.equal(JSON.stringify(after.items.map(item=>item.card)),originals);
 assert.equal(shown[0].card,after.items[0].card);assert.equal(requests.length,1);assert.equal(store.reads.length,1);
 assert.equal(contracts.confirmedReadingFields(after.items[0],{kind:'local',card:shown[0].card},'ro'),'both');
 await model.start(context);
 assert.equal(model.view().page,before.page);assert.equal(requests.length,1);assert.equal(catalogueRequests.length,1);
 assert.equal(contracts.confirmedReadingFields(model.view().items[0],model.view().items[0],'en'),null);
});

test('a verified selected-language catalog remains displayable on its retained English edition',async()=>{
 const {source}=service([article(801,{now:NOW})],[]),page=await source.read(parseNewsPageRequest(base)),item=page.items[0];
 assert.equal(contracts.validNewsPage(page,NOW,city),true);
 const original=JSON.stringify(page),catalog=await prepareNewsroomCatalog({version:1,locale:'ro',rows:[await catalogRow(item)]});
 assert.equal(catalog.rows.length,1,'real field verifier accepts the controlled Romanian pair');
 let loads=0;const reader=new NewsroomEditionReadings(async locale=>{loads++;assert.equal(locale,'ro');return catalog;},()=>{});
 for(let attempt=0;attempt<100;attempt++){
  if(reader.sync(page,[item],'ro')==='ready')break;
  await delay(2);
 }
 assert.equal(reader.sync(page,[item],'ro'),'ready');
 const verified=reader.reading(item,'ro',NOW);assert.equal(verified.title,title);assert.equal(verified.summary,summary);
 const shown=reviewedBriefForCurrentSources(item,page,{item,edition:page},'ro',NOW,reader.reading);
 assert.deepEqual(shown,verified,'display must follow the verified selected-locale pair, not the transport locale');
 assert.equal(reviewedBriefForCurrentSources(item,page,{item,edition:{...page,sourceScope:'edition'}},'ro',NOW,reader.reading),null);
 assert.equal(reviewedBriefForCurrentSources(item,page,{item,edition:page},'en',NOW,reader.reading),null);
 assert.equal(reviewedBriefForCurrentSources(item,page,null,'ro',NOW,reader.reading),null);
 assert.equal(reviewedBriefForCurrentSources(item,page,{item:{...item,card:{...item.card,sourceUrl:item.card.sourceUrl+'changed'}},edition:page},'ro',NOW,reader.reading),null);
 const expiredCursor={...page,expiresAt:new Date(NOW+1000).toISOString()};
 assert.equal(reviewedBriefForCurrentSources(item,page,{item,edition:expiredCursor},'ro',NOW+2000,reader.reading),null);
 assert.deepEqual(reviewedBriefForCurrentSources(item,page,{item,edition:expiredCursor},'ro',NOW+2000,reader.reading,verified.revision),verified,
  'an already displayed exact revision retains only its existing source-bound lifetime');
 assert.equal(reviewedBriefForCurrentSources(item,page,{item,edition:page},'ro',Date.parse(item.card.observedAt)+3_600_000,reader.reading,verified.revision),null);
 reader.reset();assert.equal(loads,1);assert.equal(JSON.stringify(page),original);
});

test('readingFields3 and 4 are additive while1and2 retain exact shapes, originals and signed context',async()=>{
 const {source}=service(),fetcher=catalogueFetcher(),bodies=[];
 for(const mode of ['1','2','3','4']){
  assert.deepEqual(parseNewsPageRequest(base+'&readingFields='+mode),parseNewsPageRequest(base));
  const response=await call(base+'&readingFields='+mode,source,fetcher);assert.equal(response.statusCode,200,response.body);
  const page=JSON.parse(response.body);assert.ok(contracts.validNewsPage(page,NOW,city));bodies.push(page);
  assert.ok(Buffer.byteLength(response.body)<=contracts.NEWS_MAX_RESPONSE_BYTES);
  assert.equal(Object.hasOwn(page.items[0],'nativeOriginalReadings'),mode==='3'||mode==='4');
  assert.equal(Object.hasOwn(page.items[0],'editorialReading'),mode!=='1');
 }
 const strip=page=>({...page,items:page.items.map(({nativeOriginalReadings,...item})=>item)});
 assert.deepEqual(strip(bodies[2]),bodies[1]);
 assert.deepEqual(bodies[3],bodies[2]);
 assert.deepEqual(bodies.map(page=>page.items.map(item=>item.card)),Array.from({length:4},()=>bodies[0].items.map(item=>item.card)));
 const replay={read:async()=>bodies[2]};
 for(const suffix of ['', '&readingFields=1','&readingFields=2']){
  const response=await call(base+suffix,replay,fetcher);assert.equal(response.statusCode,200,response.body);
  assert.ok(JSON.parse(response.body).items.every(item=>!Object.hasOwn(item,'nativeOriginalReadings')),'old transports also strip auxiliary evidence on reused input');
 }
 for(const mode of ['0','5','', '3&readingFields=3'])assert.throws(()=>parseNewsPageRequest(base+'&readingFields='+mode),/NEWS_PAGE_QUERY_INVALID/);
});

test('auxiliary proof rejects changed local text under the same feed hash and every mismatched reference',async()=>{
 const {source}=service(),response=await call(base+'&readingFields=3',source),page=JSON.parse(response.body),item=page.items[0],proof=item.nativeOriginalReadings[0];
 assert.equal(proof.payload,contracts.nativeOriginalReadingPayload(item));
 for(const change of [
  {sourceId:item.card.id+'x'},{revision:'f'.repeat(64)},{locale:'fr'},{payload:proof.payload+' '},
  {fields:[]},{fields:['summary','title']},{fields:['title','title']},{fields:['title','summary','extra']},{unexpected:true},
 ]){
  const changed={...item,nativeOriginalReadings:[{...proof,...change}]};
  assert.equal(contracts.validNewsPage({...page,items:[changed]},NOW,city),false,JSON.stringify(change));
  assert.equal(contracts.confirmedReadingFields(changed,changed,'ro'),null,JSON.stringify(change));
 }
 assert.equal(contracts.validNewsPage({...page,items:[{...item,nativeOriginalReadings:[proof,proof]}]},NOW,city),false);
 const changedArticle={...item.card.news,summary:item.card.news.summary+' Programul va începe luna viitoare.'};
 const changed={...item,card:newsCard(changedArticle,city)};
 assert.equal(changed.card.news.documentHash,item.card.news.documentHash);
 const {nativeOriginalReadings,...unproved}=changed;
 assert.ok(contracts.validNewsPage({...page,items:[unproved]},NOW,city),'changed original remains structurally valid independently of its stale proof');
 assert.equal(contracts.validNewsPage({...page,items:[changed]},NOW,city),false);
 assert.equal(contracts.confirmedReadingFields(item,changed,'ro'),null);
 assert.equal(contracts.confirmedReadingFields(changed,changed,'ro'),null);
 const other=newsCard(localOriginals([{title:title+' Altă decizie.',summary}]).snapshot.articles[0],city);
 assert.equal(contracts.confirmedReadingFields(item,{kind:'local',card:other},'ro'),null);
 assert.equal(contracts.validNewsPage(page,Date.parse(page.expiresAt),city),false,'auxiliary evidence cannot renew an expired source or edition');
});

test('a global native proof binds exact content and attribution while a fresh check alone preserves its meaning',async()=>{
 const {source}=service([globalOriginal(901)],[]),request=base.replace('lang=en','lang=ro');
 const response=await call(request+'&readingFields=3',source,catalogueFetcher([],'ro')),page=JSON.parse(response.body),item=page.items[0];
 assert.equal(contracts.confirmedReadingFields(item,item,'en'),'both');
 for(const change of [{title:item.card.title+' Changed'},{summary:item.card.summary+' Updated.'},{publisher:'Changed publisher'},
  {sourceUrl:item.card.sourceUrl+'-changed'},{identity:item.card.identity+'-changed'},{contentHash:'f'.repeat(64)},
  {sourceIds:['nist-news']},{attribution:item.card.attribution+' Changed'}]){
  const changed={...item,card:{...item.card,...change}};
  assert.equal(contracts.confirmedReadingFields(item,changed,'en'),null,JSON.stringify(change));
  assert.equal(contracts.validNewsPage({...page,items:[changed]},NOW,city),false,JSON.stringify(change));
 }
 const renewed={...item,card:{...item.card,observedAt:new Date(NOW+1000).toISOString()}};
 assert.equal(contracts.confirmedReadingFields(renewed,renewed,'en'),'both');
 assert.equal(contracts.validNewsPage({...page,items:[renewed]},NOW+1000,city),true);
});

test('missing, foreign, repeated and partially native fields never become a complete pair',async()=>{
 for(const [headline,excerpt,expected] of [[englishTitle,summary,'title'],[title,englishSummary,'summary'],
  [englishTitle,null,'title'],[englishTitle,englishTitle,'title'],[title,summary,null]]){
  const {source}=service([globalOriginal(902,{title:headline,summary:excerpt})],[]);
  const page=await source.read(parseNewsPageRequest(base.replace('lang=en','lang=ro'))),ready=await native.withPreparedNativeReadings(page,true),item=ready.items[0];
  assert.equal(contracts.confirmedReadingFields(item,item,'en'),expected);
  assert.equal(contracts.validNewsPage(ready,NOW,city),true);
 }
});

test('a grouped card selects one confirmed admitted original without joining partial fields or changing membership',async()=>{
 const climate='COP31 negotiators discuss a new draft agreement: original ';
 const cards=[globalOriginal(910,{title:climate+'910'}),globalOriginal(911,{title:climate+'911',summary:null}),globalOriginal(912,{title:climate+'912'})];
 const {source}=service(cards,[]),page=await source.read(parseNewsPageRequest(base.replace('lang=en','lang=ro')));
 const before=JSON.stringify(page),ready=await native.withPreparedNativeReadings(page,true),item=ready.items[0];
 assert.equal(page.items.length,1);assert.equal(item.story.sourceTotal,3);
 assert.equal(contracts.validNewsPage(ready,NOW,city),true);
 const selected=contracts.eventReadingOriginal(item,'en','RO');
 assert.equal(contracts.confirmedReadingFields(item,selected,'en'),'both');
 assert.ok([item,...item.story.related].some(source=>source.card.id===selected.card.id));
 assert.equal(item.story.key,page.items[0].story.key);assert.equal(item.story.nextSourcesCursor,page.items[0].story.nextSourcesCursor);
 assert.deepEqual([item,...item.story.related].map(source=>source.card),[page.items[0],...page.items[0].story.related].map(source=>source.card));
 assert.equal(JSON.stringify(page),before);
 // Keep the actual admitted membership but confirm separate partial originals.
 const partial=await native.withPreparedNativeOriginalReadings(page,async source=>source.card.id===item.card.id||source.card.summary===undefined?['title']:['summary']);
 const owner=partial.items[0],reading=contracts.eventReadingOriginal(owner,'en','RO');
 assert.equal(reading.card.id,owner.card.id);assert.equal(contracts.confirmedReadingFields(owner,reading,'en'),'title');
 assert.ok(owner.nativeOriginalReadings.every(proof=>proof.fields.length===1));
 const injected={...owner,nativeOriginalReadings:[...owner.nativeOriginalReadings,{...owner.nativeOriginalReadings[0],sourceId:'f'.repeat(24)}]};
 assert.equal(contracts.validNewsPage({...partial,items:[injected]},NOW,city),false);
});

test('candidate locales normalize reviewed regional codes and remain absent for unknown or unsupported hints',async()=>{
 const variants=[['pt-br','pt'],['pt-002','pt'],['fa-ir','fa'],['fa-af','fa'],['zh-hant','zh-Hant'],['am',null],['xx',null]];
 for(const [language,expected] of variants){
  const {source}=service([article(950,{now:NOW,language})],[]),page=await source.read(parseNewsPageRequest(base)),calls=[];
  const result=await native.withPreparedNativeOriginalReadings(page,async(_original,locale)=>{calls.push(locale);return [];});
  assert.deepEqual(calls,expected===null?[]:[expected]);assert.ok(result.items.every(item=>item.nativeOriginalReadings===undefined));
 }
});

test('an original without a reviewed edition hint can retain a complete positively verified reading across locale changes',async()=>{
 for(const [headline,excerpt,transportLocale,readingLocale] of [[englishTitle,englishSummary,'ro','en'],[title,summary,'en','ro']]){
  const {source}=service([originalWithoutEditionHint(960,headline,excerpt)],[]);
  const page=await source.read(parseNewsPageRequest(base.replace('lang=en','lang='+transportLocale))),before=JSON.stringify(page);
  assert.equal(page.items.length,1);assert.equal(contracts.newsOriginalLanguage(page.items[0]),null);
  assert.equal(contracts.confirmedReadingFields(page.items[0],page.items[0],readingLocale),null);
  const result=await native.withPreparedNativeReadings(page,true),item=result.items[0];
  assert.equal(contracts.newsOriginalLanguage(item),null,'field-language proof never changes publisher metadata');
  assert.equal(contracts.confirmedReadingFields(item,item,readingLocale),'both');
  assert.equal(contracts.validNewsPage(result,NOW,city),true);
  assert.equal(item.nativeOriginalReadings.length,1);assert.deepEqual(item.nativeOriginalReadings[0].fields,['title','summary']);
  assert.equal(item.key,page.items[0].key);assert.deepEqual(item.card,page.items[0].card);
  assert.equal(result.nextCursor,page.nextCursor);assert.equal(JSON.stringify(page),before);

  const partial={...item,nativeOriginalReadings:[{...item.nativeOriginalReadings[0],fields:['title']}]};
  assert.equal(contracts.validNewsPage({...result,items:[partial]},NOW,city),false);
  assert.equal(contracts.confirmedReadingFields(partial,partial,readingLocale),null);
  const tampered={...item,card:{...item.card,summary:item.card.summary+' Updated.'}};
  assert.equal(contracts.confirmedReadingFields(item,tampered,readingLocale),null);
  assert.equal(contracts.validNewsPage({...result,items:[tampered]},NOW,city),false);
 }
});

test('unknown publisher edition cannot default to a language, replace a known hint, or certify an incomplete pair',async()=>{
 for(const [headline,excerpt] of [[englishTitle,null],[englishTitle,englishTitle],[englishTitle,summary],['1234',englishSummary]]){
  const {source}=service([originalWithoutEditionHint(961,headline,excerpt)],[]);
  const page=await source.read(parseNewsPageRequest(base.replace('lang=en','lang=ro')));let calls=0;
  const result=await native.withPreparedNativeOriginalReadings(page,async()=>{calls++;return ['title','summary'];});
  assert.equal(calls,0,'incomplete, mixed or duplicate actual originals never start auxiliary preparation');
  assert.equal(result.items[0].nativeOriginalReadings,undefined);
 }
 const {source}=service([originalWithoutEditionHint(962,englishTitle,englishSummary)],[]);
 const page=await source.read(parseNewsPageRequest(base.replace('lang=en','lang=ro')));let calls=0;
 const result=await native.withPreparedNativeOriginalReadings(page,async(_original,locale)=>{calls++;assert.equal(locale,'en');return ['title'];});
 assert.equal(calls,1);assert.equal(result.items[0].nativeOriginalReadings,undefined,'the final independent preparation must prove both fields');
 const hinted=service([globalOriginal(963,{title,summary})],[]),hintedPage=await hinted.source.read(parseNewsPageRequest(base.replace('lang=en','lang=fr')));
 const hintedResult=await native.withPreparedNativeOriginalReadings(hintedPage,async(_original,locale)=>{assert.equal(locale,'en');return [];});
 assert.equal(hintedResult.items[0].nativeOriginalReadings,undefined,'positive text cannot override a reviewed edition hint');
});

test('late inference cannot bind changed text and one page has a finite auxiliary preparation deadline',async()=>{
 const {source}=service(),raw=await source.read(parseNewsPageRequest(base)),page=structuredClone(raw);
 let finish;const pending=native.withPreparedNativeOriginalReadings(page,()=>new Promise(resolve=>{finish=resolve;}));
 while(!finish)await delay(0);
 page.items[0].card.news.summary+=' Modificare.';finish(['title','summary']);
 const changed=await pending;assert.equal(changed.items[0].nativeOriginalReadings,undefined);
 let calls=0,time=0;
 const exhausted=await native.withPreparedNativeOriginalReadings(raw,async()=>{calls++;time+=native.NATIVE_ORIGINAL_PREPARATION_MS;return ['title','summary'];},()=>time);
 assert.equal(calls,1);assert.ok(exhausted.items.every(item=>item.nativeOriginalReadings===undefined));
 const stamps=[0,0,NaN];
 const unknownTime=await native.withPreparedNativeOriginalReadings(raw,async()=>['title','summary'],()=>stamps.shift());
 assert.ok(unknownTime.items.every(item=>item.nativeOriginalReadings===undefined),'a failed completion clock cannot create an unbounded receipt');
 const started=performance.now();
 const timed=await native.withPreparedNativeOriginalReadings(raw,()=>new Promise(()=>{}));
 assert.ok(performance.now()-started>=native.NATIVE_ORIGINAL_PREPARATION_MS-50);
 assert.deepEqual(timed,raw,'a hung optional verifier returns the admitted edition without a delayed proof');
});

test('large admitted previews keep the hard byte ceiling and never lose originals to make room for native evidence',async()=>{
 const places=['Bucuresti','Cluj','Brasov','Sibiu','Constanta','Timisoara','Oradea','Arad','Iasi','Braila','Galati','Bacau','Suceava','Deva','Alba','Tulcea','Giurgiu','Ploiesti','Pitesti','Satu Mare'];
 const cards=places.flatMap((place,index)=>Array.from({length:4},(_,part)=>{
  const card={...article(2000+index*4+part,{now:NOW,language:'ro'}),
   title:'Hotelul Meridian din '+place+' arde. '+'記'.repeat(1400),boundary:'日'.repeat(3900),attribution:'文'.repeat(3900)};
  card.contentHash=hash(cardContent(card));return card;
 }));
 const {source}=service(cards,[]),page=await source.read(parseNewsPageRequest(base)),before=JSON.stringify(page);
 assert.equal(page.items.length,20);assert.equal(page.articleTotal,80);assert.ok(contracts.validNewsPage(page,NOW,city));
 const admitted=page.items.reduce((sum,item)=>sum+1+(item.story?.related.length??0),0);let calls=0;
 // Controlled inference isolates the wire budget from this deliberately oversized mixed-script fixture.
 const ready=await native.withPreparedNativeOriginalReadings(page,async()=>{calls++;return ['title'];},()=>0);
 assert.equal(calls,admitted,'one candidate locale per original, without another source request');
 assert.ok(Buffer.byteLength(JSON.stringify(ready))<=contracts.NEWS_MAX_RESPONSE_BYTES);
 assert.ok(ready.items.reduce((sum,item)=>sum+(item.nativeOriginalReadings?.length??0),0)<admitted,'optional evidence yields when bytes run out');
 assert.ok(contracts.validNewsPage(ready,NOW,city));
 const without=ready.items.map(({nativeOriginalReadings,...item})=>item);
 assert.deepEqual(without,page.items);assert.equal(ready.nextCursor,page.nextCursor);assert.equal(JSON.stringify(page),before);
});
