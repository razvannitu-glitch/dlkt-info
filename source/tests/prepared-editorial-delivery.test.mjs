import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {handleNewsPage} from '../.build/api/news-page.js';
import {NewsPageError,NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {validNewsPage,NEWS_MAX_RESPONSE_BYTES} from '../.build/src/iceo/news-page-contracts.js';
import {newsroomRevisionPayload} from '../.build/src/iceo/newsroom-readings.js';
import {NewsroomEditionReadings,reviewedEvidenceDigest,verifyPreparedEditorialReading} from '../.build/src/iceo/reviewed-event-briefs.js';
import {withPreparedEditorialReadings} from '../.build/src/iceo/newsroom-preparation.js';
import {NOW,article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const KEY='prepared-editorial-delivery-test-key-'.repeat(3);
const BASE='/api/news-page?lang=ro&category=all&sourceScope=all';
const catalogue=rows=>({version:1,locale:'ro',rows});
const roTitle='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
const roSummary='Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.';
const enSummary='Local residents will receive additional public transport services under the new investment programme.';
function resign(row,locale='ro'){
 return {...row,revision:locale+'-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)};
}
async function rowFor(item,patch={}){
 const sources=[item,...(item.story?.related??[])];
 return resign({key:item.story?.key??item.key,url:item.card.sourceUrl,
  evidenceSha256:await reviewedEvidenceDigest(sources),title:roTitle,summary:roSummary,
  evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Controlled editorial test evidence.'})),...patch});
}
function service(){
 const categories=['03000000','05000000','13000000','11000000'];
 const cards=Array.from({length:24},(_,i)=>article(801+i,{category:categories[i%4],language:'en'}));
 return new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW);
}
async function call(url,source,fetcher,clock=()=>NOW,preparedReader,method='GET'){
 const response={headers:{},statusCode:0,body:'',setHeader(key,value){this.headers[key]=value;},end(body=''){this.body=body;}};
 await handleNewsPage({url,method,headers:{}},response,source,clock,fetcher,preparedReader);
 return response;
}
async function settle(reader,page,items=page.items){
 for(let attempt=0;attempt<100;attempt++){
  const result=reader.sync(page,items);if(result!=='pending')return result;
  await delay(2);
 }
 assert.fail('prepared editorial receipt verification did not settle');
}

test('negotiated actual endpoint prepares the selected editorial pair, retains signed pages and shares a bounded catalogue read',async()=>{
 const source=service(),request=parseNewsPageRequest(BASE),raw=await source.read(request);
 assert.equal(raw.items.length,20);assert.ok(raw.nextCursor);
 assert.deepEqual(parseNewsPageRequest(BASE+'&readingFields=2'),request);
 const nextUrl=BASE+'&cursor='+encodeURIComponent(raw.nextCursor),next=await source.read(parseNewsPageRequest(nextUrl));
 const good=await rowFor(raw.items[0]),foreign=await rowFor(raw.items[1],{summary:enSummary}),stale=await rowFor(raw.items[2],{evidenceSha256:'0'.repeat(64)}),later=await rowFor(next.items[0]);
 let upstream=catalogue([good,foreign,stale,later]),reads=0;
 const fetcher=async(url,options)=>{
  reads++;assert.equal(url,'https://raw.githubusercontent.com/razvannitu-glitch/dlkt-info/refs/heads/dlkt-newsroom/readings/ro.json');
  assert.equal(options.method,'GET');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  return new Response(JSON.stringify(upstream),{headers:{'content-type':'application/json'}});
 };
 const [legacy,modern,auxiliary]=await Promise.all([call(BASE+'&readingFields=1',source,fetcher),call(BASE+'&readingFields=2',source,fetcher),call(BASE+'&readingFields=3',source,fetcher)]);
 assert.equal(legacy.statusCode,200);assert.equal(modern.statusCode,200);assert.equal(auxiliary.statusCode,200);
 assert.equal(reads,1);
 const first=JSON.parse(modern.body),old=JSON.parse(legacy.body);
 assert.ok(validNewsPage(first,NOW));assert.ok(Buffer.byteLength(modern.body)<=NEWS_MAX_RESPONSE_BYTES);
 assert.ok(old.items.every(item=>!Object.hasOwn(item,'editorialReading')));
 assert.deepEqual(first.items.map(item=>item.key),raw.items.map(item=>item.key));
 assert.deepEqual(first.items.map(item=>item.card),raw.items.map(item=>item.card));
 assert.deepEqual(first.coverage,raw.coverage);assert.equal(first.total,raw.total);assert.equal(first.nextCursor,raw.nextCursor);
 assert.deepEqual(first.items[0].editorialReading,{locale:'ro',row:good});
 assert.ok(first.items.slice(1).every(item=>item.editorialReading===null));
 const third=JSON.parse(auxiliary.body);
 assert.ok(validNewsPage(third,NOW));assert.deepEqual(third.items.map(item=>item.editorialReading),first.items.map(item=>item.editorialReading));
 assert.deepEqual(third.items.map(item=>item.card),first.items.map(item=>item.card));assert.equal(third.nextCursor,first.nextCursor);
 assert.notEqual(modern.headers.ETag,legacy.headers.ETag);
 const continued=await call(nextUrl+'&readingFields=2',source,fetcher);
 assert.equal(continued.statusCode,200);assert.equal(reads,1,'continuation reuses the same recent catalogue');
 const second=JSON.parse(continued.body);
 assert.deepEqual(second.items.map(item=>item.key),next.items.map(item=>item.key));
 assert.deepEqual(second.items[0].editorialReading,{locale:'ro',row:later});
 assert.equal(second.nextCursor,next.nextCursor);
 const reader=new NewsroomEditionReadings(()=>{assert.fail('attached pages must not request the separate catalogue');},()=>{});
 assert.equal(await settle(reader,first),'ready');
 assert.equal(reader.reading(first.items[0],'ro',NOW)?.title,roTitle);
 assert.equal(reader.reading(first.items[0],'ro',NOW)?.summary,roSummary);
 assert.equal(reader.reading(first.items[1],'ro',NOW),null);
 assert.equal(reader.reading(first.items[0],'en',NOW),null);
 assert.equal(await settle(reader,first,[...first.items,...second.items]),'ready');
 assert.equal(reader.reading(second.items[0],'ro',NOW)?.title,roTitle);
 reader.reset();
 // Explicit catalogue reload observes a withdrawal and invalidates the recent
 // snapshot without changing the existing legacy endpoint's refresh semantics.
 upstream=catalogue([]);
 const withdrawn=await call('/api/news-page?view=readings&lang=ro&prepared=1',source,fetcher);
 assert.equal(withdrawn.statusCode,200);assert.equal(reads,2);
 const fresh=await call(BASE+'&readingFields=2',source,fetcher);
 assert.equal(fresh.statusCode,200);assert.equal(reads,2);
 assert.ok(JSON.parse(fresh.body).items.every(item=>item.editorialReading===null));
});

test('a degraded modern continuation recovers approved copy without replacing the verified prefix or treating valid empty as failure',async()=>{
 const source=service(),request=parseNewsPageRequest(BASE),raw=await source.read(request);
 const nextUrl=BASE+'&cursor='+encodeURIComponent(raw.nextCursor),next=await source.read(parseNewsPageRequest(nextUrl));
 const firstRow=await rowFor(raw.items[0]),later=await rowFor(next.items[0]),snapshot=catalogue([firstRow,later]);
 const available=async()=>new Response(JSON.stringify(snapshot),{headers:{'content-type':'application/json'}});
 const modern=await call(BASE+'&readingFields=2',source,available);
 assert.equal(modern.statusCode,200);const first=JSON.parse(modern.body);
 assert.deepEqual(first.items[0].editorialReading,{locale:'ro',row:firstRow});
 let attempts=0,release;
 const gate=new Promise(resolve=>{release=resolve;});
 const intermittent=async()=>{
  if(++attempts===1)return new Response('unavailable',{status:503});
  await gate;
  return available();
 };
 const degraded=await call(nextUrl+'&readingFields=2',source,intermittent);
 assert.equal(degraded.statusCode,200);const second=JSON.parse(degraded.body);
 assert.ok(validNewsPage(second,NOW));
 assert.ok(second.items.every(item=>!Object.hasOwn(item,'editorialReading')));
 assert.deepEqual(second.items.map(item=>item.card),next.items.map(item=>item.card));
 assert.deepEqual(second.items.map(item=>item.key),next.items.map(item=>item.key));
 assert.equal(second.nextCursor,next.nextCursor);
 let loads=0;
 const reader=new NewsroomEditionReadings(async(locale,signal)=>{
  loads++;assert.equal(locale,'ro');assert.equal(signal.aborted,false);
  const recovered=await call('/api/news-page?view=readings&lang=ro&prepared=1',source,intermittent);
  assert.equal(recovered.statusCode,200);
  return JSON.parse(recovered.body);
 },()=>{});
 assert.equal(await settle(reader,first),'ready');assert.equal(loads,0);
 const prefix=reader.reading(first.items[0],'ro',NOW);assert.equal(prefix?.title,roTitle);
 const combined=[...first.items,...second.items];
 assert.equal(reader.sync(first,combined),'pending');
 assert.equal(reader.reading(first.items[0],'ro',NOW),prefix,'the valid attached prefix survives mixed delivery');
 assert.equal(reader.reading(second.items[0],'ro',NOW),null);
 assert.equal(reader.sync(second,combined),'pending');assert.equal(loads,1);
 release();
 assert.equal(await settle(reader,second,combined),'ready');
 assert.equal(reader.reading(first.items[0],'ro',NOW),prefix);
 assert.equal(reader.reading(second.items[0],'ro',NOW)?.summary,roSummary);
 assert.equal(loads,1);assert.equal(attempts,2);
 reader.reset();
 const empty=await call(BASE+'&readingFields=3',source,async()=>new Response(JSON.stringify(catalogue([])),{headers:{'content-type':'application/json'}}));
 const absent=JSON.parse(empty.body);assert.ok(absent.items.every(item=>item.editorialReading===null));
 const emptyReader=new NewsroomEditionReadings(()=>{assert.fail('explicit null is not a transport failure');},()=>{});
 assert.equal(await settle(emptyReader,absent),'ready');emptyReader.reset();
});

test('wrong original, changed editorial revision, incomplete evidence and expired source cannot be presented',async()=>{
 const source=service(),raw=await source.read(parseNewsPageRequest(BASE)),item=raw.items[0],good=await rowFor(item);
 const page=await withPreparedEditorialReadings(raw,catalogue([good]),()=>NOW);
 const attached=page.items[0],receipt=attached.editorialReading;assert.ok(receipt);
 assert.ok(await verifyPreparedEditorialReading(attached,'ro',receipt));
 assert.equal(await verifyPreparedEditorialReading(attached,'en',receipt),undefined);
 assert.equal(await verifyPreparedEditorialReading(attached,'ro',{...receipt,row:{...good,title:roTitle+' Nou'}}),undefined);
 const changed={...attached,card:{...attached.card,title:attached.card.title+' changed'}};
 assert.equal(await verifyPreparedEditorialReading(changed,'ro',receipt),undefined);
 const wrongKey={...receipt,row:resign({...good,key:raw.items[1].key})};
 assert.equal(validNewsPage({...page,items:[{...attached,editorialReading:wrongKey},...page.items.slice(1)]},NOW),false);
 const wrongLocale={locale:'en',row:resign(good,'en')};
 assert.equal(validNewsPage({...page,items:[{...attached,editorialReading:wrongLocale},...page.items.slice(1)]},NOW),false);
 const missing=await withPreparedEditorialReadings(raw,null,()=>NOW);
 assert.ok(missing.items.every(value=>value.editorialReading===null));
 const expired=await withPreparedEditorialReadings(raw,catalogue([good]),()=>Date.parse(raw.expiresAt));
 assert.ok(expired.items.every(value=>value.editorialReading===null));
 const reader=new NewsroomEditionReadings(()=>{assert.fail('missing receipt cannot trigger a fallback fetch');},()=>{});
 assert.equal(await settle(reader,missing),'ready');assert.equal(reader.reading(missing.items[0],'ro',NOW),null);
 reader.reset();
});

test('ICEO 2 attaches the exact existing cached pair without another provider dispatch, legacy changes or original mutation',async()=>{
 const {fixture,providerReply,NOW:time}=await import('./fixtures/editorial-translation.mjs');
 const {createEditorialTranslationService}=await import('../.build/src/iceo/editorial-translation-service.js');
 const item=await fixture({originalPatch:{title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',
  summary:enSummary},grantPatch:{fields:['title','summary']}});
 let paid=0;
 const actual=createEditorialTranslationService(item.env,{corpus:item.corpus,storage:item.storage,now:item.clock,
  provider:{async translate(request){paid++;return providerReply(request,{title:roTitle,summary:roSummary});}},observeFailure:()=>{}});
 const source=new NewsPageService(new CorpusMemoryStore([epoch([item.source.card],[],{now:time})]),KEY,item.clock);
 const fetcher=async()=>new Response(JSON.stringify(catalogue([])),{headers:{'content-type':'application/json'}});
 const before=await source.read(parseNewsPageRequest(BASE)),immutable=JSON.stringify(before);
 for(const mode of ['2','3']){
  const miss=await call(BASE+'&readingFields='+mode,source,fetcher,item.clock,actual);
  assert.equal(miss.statusCode,200);assert.equal(JSON.parse(miss.body).items[0].preparedTranslation,undefined);assert.equal(paid,0);
 }
 await actual.read(item.query);
 const prepared=await call(BASE+'&readingFields=2',source,fetcher,item.clock,actual);
 assert.equal(prepared.statusCode,200);
 const page=JSON.parse(prepared.body),receipt=page.items[0].preparedTranslation;
 assert.ok(receipt);assert.equal(receipt.contentHash,item.source.card.contentHash);
 assert.deepEqual(receipt.reading.fields,{title:roTitle,summary:roSummary});assert.equal(receipt.reading.provider,'google-basic-v2-nmt');
 assert.equal(paid,1);assert.equal((await item.budget()).charges.length,1);
 assert.ok(validNewsPage(page,time));
 assert.deepEqual(page.items[0].card,before.items[0].card);assert.equal(page.nextCursor,before.nextCursor);
 assert.equal(JSON.stringify(before),immutable);
 const inherited=await call(BASE+'&readingFields=3',source,fetcher,item.clock,actual);
 assert.equal(inherited.statusCode,200);const third=JSON.parse(inherited.body);
 assert.ok(validNewsPage(third,time));assert.deepEqual(third.items[0].preparedTranslation,receipt);
 assert.deepEqual(third.items[0].card,before.items[0].card);assert.equal(paid,1);assert.equal((await item.budget()).charges.length,1);
 let headReads=0;
 const head=await call(BASE+'&readingFields=3',source,fetcher,item.clock,{readPrepared:async()=>{headReads++;return null;}},'HEAD');
 assert.equal(head.statusCode,200);assert.equal(head.body,'');assert.equal(headReads,0,'HEAD cannot consume translation-cache reads');
 const legacy=await call(BASE+'&readingFields=1',source,fetcher,item.clock,actual);
 assert.equal(legacy.statusCode,200);assert.equal(JSON.parse(legacy.body).items[0].preparedTranslation,undefined);
 const wrong={...receipt,contentHash:'a'.repeat(64)};
 assert.equal(validNewsPage({...page,items:[{...page.items[0],preparedTranslation:wrong}]},time),false);
 const forged={...receipt,reading:{...receipt.reading,query:{...receipt.reading.query,targetLanguage:'fr'}}};
 assert.equal(validNewsPage({...page,items:[{...page.items[0],preparedTranslation:forged}]},time),false);
 item.setSource(null);
 const withdrawn=await call(BASE+'&readingFields=2',source,fetcher,item.clock,actual);
 assert.equal(withdrawn.statusCode,200);assert.equal(JSON.parse(withdrawn.body).items[0].preparedTranslation,undefined);assert.equal(paid,1);
});

test('exact cached headline-only originals are delivered with title evidence, never a manufactured summary or partial pair',async()=>{
 const {fixture,providerReply,NOW:time}=await import('./fixtures/editorial-translation.mjs');
 const {createEditorialTranslationService}=await import('../.build/src/iceo/editorial-translation-service.js');
 const item=await fixture({originalPatch:{title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',summary:undefined}});
 let paid=0;
 const actual=createEditorialTranslationService(item.env,{corpus:item.corpus,storage:item.storage,now:item.clock,
  provider:{async translate(request){paid++;return providerReply(request,{title:roTitle});}},observeFailure:()=>{}});
 const source=new NewsPageService(new CorpusMemoryStore([epoch([item.source.card],[],{now:time})]),KEY,item.clock);
 const fetcher=async()=>new Response(JSON.stringify(catalogue([])),{headers:{'content-type':'application/json'}});
 const before=await source.read(parseNewsPageRequest(BASE)),immutable=JSON.stringify(before);
 const miss=await call(BASE+'&readingFields=4',source,fetcher,item.clock,actual);
 assert.equal(miss.statusCode,200);assert.equal(JSON.parse(miss.body).items[0].preparedTranslation,undefined);assert.equal(paid,0);
 await actual.read(item.query);
 {
  const response=await call(BASE+'&readingFields=4',source,fetcher,item.clock,actual);assert.equal(response.statusCode,200);
  const page=JSON.parse(response.body),receipt=page.items[0].preparedTranslation;
  assert.ok(receipt);assert.deepEqual(receipt.reading.fields,{title:roTitle});assert.equal(receipt.contentHash,item.source.card.contentHash);
  assert.deepEqual(receipt.reading.outcomes,{title:'translated'});assert.equal(Object.hasOwn(page.items[0].card,'summary'),false);
  assert.ok(validNewsPage(page,time));assert.equal(JSON.stringify(before),immutable);assert.equal(paid,1);
  const fabricated={...receipt,reading:{...receipt.reading,fields:{title:roTitle,summary:roSummary},outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}}};
  assert.equal(validNewsPage({...page,items:[{...page.items[0],preparedTranslation:fabricated}]},time),false);
  const replay={read:async()=>page};
  const budget=await item.budget();
  for(const mode of ['1','2','3']){
   const legacy=await call(BASE+'&readingFields='+mode,source,fetcher,item.clock,actual);
   assert.equal(legacy.statusCode,200);assert.equal(JSON.parse(legacy.body).items[0].preparedTranslation,undefined);
   const reused=await call(BASE+'&readingFields='+mode,replay,fetcher,item.clock,actual);
   assert.equal(reused.statusCode,200);assert.equal(JSON.parse(reused.body).items[0].preparedTranslation,undefined);
  }
  assert.deepEqual(await item.budget(),budget,'old clients do not consume headline-only cache admissions');
 }
 item.setSource(null);const withheld=await call(BASE+'&readingFields=4',source,fetcher,item.clock,actual);
 assert.equal(JSON.parse(withheld.body).items[0].preparedTranslation,undefined);assert.equal(paid,1);
});

test('Osaka verified title-only local original schedules through the stable fence and only v4 exposes its exact bound title',async()=>{
 const {fixture,providerReply,registry,configuration,sha,iso}=await import('./fixtures/editorial-translation.mjs');
 const {createEditorialTranslationService}=await import('../.build/src/iceo/editorial-translation-service.js');
 const {enableEditorialArticleDedupe}=await import('../.build/src/iceo/editorial-translation-store.js');
 const {findCity}=await import('../.build/src/local/cities.js');
 const {newsFeed}=await import('../.build/src/local/news-policy.js');
 const {parseLocalNews}=await import('../.build/src/local/news-service.js');
 const {newsCard}=await import('../.build/src/local/service.js');
 // Observe the exact publisher timestamp inside the new rolling 24-hour reader window.
 const city=findCity('1853909'),feed=newsFeed('osaka-city-press'),time=Date.parse('2026-12-19T04:15:00Z');
 const title='大阪市立住まいのミュージアム「大阪くらしの今昔館」が1月6日から再オープンします',url='https://www.city.osaka.lg.jp/hodoshiryo/toshiseibi/0000691623.html';
 const body=`<rss version="2.0"><channel><title>${feed.title}</title><link>${feed.home}</link><item><title>${title}</title><link>${url}</link><pubDate>Fri, 18 Dec 2026 14:00:00 +0900</pubDate></item></channel></rss>`;
 const parsed=parseLocalNews(body,feed.id,city,iso(time),time,{full:true});assert.equal(parsed.articles.length,1);
 const original=parsed.articles[0];assert.equal(original.summary,undefined);assert.equal(original.documentHash,sha(body));
 const snapshot={articles:parsed.articles,sources:[{sourceId:feed.id,publisher:feed.publisher,feedUrl:feed.endpoint,termsUrl:feed.termsUrl,state:'ready',checkedAt:iso(time),count:1,rejected:0,error:null}]};
 const ends=iso(time+3600000),item=await fixture({kind:'local',now:time,sourceOverride:{kind:'local',card:newsCard(original,city)},
  grantPatch:{sourceLanguage:'ja',targetLanguage:'ro',fields:['title'],expiresAt:ends},envPatch:{DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1'},
  registryPatch:{expiresAt:ends,provider:{...registry(configuration(),[],{now:time}).provider,expiresAt:ends}}});
 const priorTime=Date.parse(original.publishedAt)-3600000,stored=await item.storage.read(item.budgetPath),prior=JSON.stringify({...JSON.parse(stored.body),updatedAt:priorTime});
 await item.storage.compareAndSwap(item.budgetPath,prior,stored.etag);
 await enableEditorialArticleDedupe(item.storage,item.config,sha(prior),priorTime+360000,()=>priorTime);
 const committed=epoch([],[{city,snapshot}],{now:time}),source=new NewsPageService(new CorpusMemoryStore([committed]),KEY,item.clock);
 const translated='Muzeul vieții și locuințelor din Osaka se va redeschide la 6 ianuarie.';
 let paid=0;
 const actual=createEditorialTranslationService(item.env,{corpus:item.corpus,storage:item.storage,now:item.clock,provider:{async translate(request){
  paid++;assert.deepEqual(request.input.fields,{title});assert.equal(request.reference.cityId,city.id);assert.equal(request.reference.revision,original.documentHash);return providerReply(request,{title:translated});
 }},observeFailure:()=>{}});
 assert.equal(await actual.prepareCommittedCorpus(committed,1,time+65000,new AbortController().signal),'prepared-title');
 const budget=await item.budget();
 await assert.rejects(actual.readPrepared({...item.query,cityId:'1850147'},undefined,item.request.reference.contentHash,'headline'),{code:'TRANSLATION_INVALID_REQUEST'});
 await assert.rejects(actual.readPrepared({...item.query,id:item.query.id.replace(':1853909:',':1850147:'),cityId:'1850147'},undefined,item.request.reference.contentHash,'headline'),{code:'TRANSLATION_NO_REVIEWED_GRANT'});
 assert.deepEqual(await item.budget(),budget);assert.equal(paid,1);
 const endpoint=BASE+'&city='+city.id+'&country=JP&cityConfirmed=1',fetcher=async()=>new Response(JSON.stringify(catalogue([])),{headers:{'content-type':'application/json'}});
 const legacy=await call(endpoint+'&readingFields=3',source,fetcher,item.clock,actual);assert.equal(legacy.statusCode,200);assert.equal(JSON.parse(legacy.body).items[0].preparedTranslation,undefined);
 assert.deepEqual(await item.budget(),budget);
 const modern=await call(endpoint+'&readingFields=4',source,fetcher,item.clock,actual);assert.equal(modern.statusCode,200);
 const page=JSON.parse(modern.body),receipt=page.items[0].preparedTranslation;
 assert.ok(validNewsPage(page,time,city));assert.deepEqual(receipt.reading.fields,{title:translated});assert.equal(receipt.contentHash,item.request.reference.contentHash);
 assert.equal(receipt.reading.query.cityId,city.id);assert.equal(receipt.reading.query.revision,original.documentHash);
 assert.equal(page.items[0].card.news.summary,undefined);assert.equal(page.items[0].card.sourceUrl,url);assert.equal(paid,1);
 assert.equal((await item.budget()).counters.find(entry=>entry.key.startsWith('M:')).providers,1);
});

test('a slow authenticated first page keeps the signed edition without waiting for a cold catalogue, but still uses verified warm copy',async t=>{
 const url=BASE+'&period=recent&lease=page2&readingFields=3',raw=await service().read(parseNewsPageRequest(url));
 const good=await rowFor(raw.items[0]),snapshot=catalogue([good]);
 let elapsed=0,loads=0;
 t.mock.method(performance,'now',()=>elapsed);
 const slow={async read(){elapsed+=10_500;return raw;}};
 const fetcher=async()=>{loads++;return Response.json(snapshot);};
 const result=await call(url,slow,fetcher);
 assert.equal(result.statusCode,200);assert.equal(loads,0);
 const page=JSON.parse(result.body);
 assert.ok(validNewsPage(page,NOW));assert.equal(page.nextCursor,raw.nextCursor);
 assert.ok(page.items.every(item=>!Object.hasOwn(item,'editorialReading')));
 const explicit=await call('/api/news-page?view=readings&lang=ro&prepared=1',slow,fetcher);
 assert.equal(explicit.statusCode,200);assert.equal(loads,1);
 const warm=await call(url,slow,fetcher);
 assert.deepEqual(JSON.parse(warm.body).items[0].editorialReading,{locale:'ro',row:good});assert.equal(loads,1);
});

test('one stalled catalogue does not withhold an authenticated first page past its remaining optional work budget',async t=>{
 const url=BASE+'&period=recent&lease=page2&readingFields=2',raw=await service().read(parseNewsPageRequest(url));
 let elapsed=0,release,loads=0,finished=false;
 t.mock.method(performance,'now',()=>elapsed);t.mock.timers.enable({apis:['setTimeout']});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const slow={async read(){elapsed+=9250;return raw;}};
 const delayed=async()=>{loads++;await new Promise(resolve=>{release=resolve;});return Response.json(catalogue([]));};
 const pending=call(url,slow,delayed).then(r=>{finished=true;return r;});
 await flush();assert.equal(loads,1);
 const direct=call('/api/news-page?view=readings&lang=ro',slow,delayed);
 elapsed+=749;t.mock.timers.tick(749);await flush();assert.equal(finished,false);
 elapsed++;t.mock.timers.tick(1);await flush();
 const bounded=finished;release();
 const result=await pending;
 assert.equal(bounded,true);assert.equal(result.statusCode,200);assert.equal(loads,1);
 assert.deepEqual(JSON.parse((await direct).body),catalogue([]));
 const page=JSON.parse(result.body);
 assert.ok(validNewsPage(page,NOW));assert.equal(page.nextCursor,raw.nextCursor);
 assert.ok(page.items.every(item=>!Object.hasOwn(item,'editorialReading')));
});

test('no catalogue or translation lookup precedes a valid, committed positional page',async()=>{
 const url=BASE+'&period=recent&lease=page2&readingFields=3';
 const raw=await service().read(parseNewsPageRequest(url));
 let lookups=0;
 const unexpected=async()=>{lookups++;throw Error('unexpected lookup');};
 const failed=code=>({async read(){throw new NewsPageError(code);}});
 for(const [path,source,status] of [
  [url+'&lang=ro',service(),400],[url,failed('NEWS_POSITION_LEASE_NOT_READY'),409],
  [url,failed('NEWS_EDITION_EXPIRED'),410],[url,failed('NEWS_CORPUS_UNAVAILABLE'),503],
  [url,{async read(){return {...raw,resolution:undefined};}},503],
 ]){
  const result=await call(path,source,unexpected,()=>NOW,{readPrepared:unexpected});
  assert.equal(result.statusCode,status);assert.equal(lookups,0);
 }
});

test('prepared delivery reaches an authorized pair after four ungranted originals without more provider work or changing the geographic order',async()=>{
 const {fixture,original,hash,providerReply,NOW:time}=await import('./fixtures/editorial-translation.mjs');
 const {createEditorialTranslationService}=await import('../.build/src/iceo/editorial-translation-service.js');
 const titles=['Research team announces computing technology','Students receive new scholarships in local schools','Parliament debates budget proposal for regional services','Earthquake damages the coastal village and a bridge','Football club wins its opening match of the season','Inflation report records surprising price changes','Wildlife conservation project begins restoration efforts','Weather forecast predicts snow in nearby mountains'];
 const cards=titles.map((title,i)=>{
  const url='https://www.ecb.europa.eu/press/pr/date/2026/html/editorial-runtime-fixture-'+i+'.en.html';
  return original('global',{id:hash(url).slice(0,24),identity:url,sourceUrl:url,title,
   summary:'A distinct publisher excerpt about this specific report and its consequences for the local community.'}).card;
 });
 const source=new NewsPageService(new CorpusMemoryStore([epoch(cards,[],{now:time})]),KEY,()=>time);
 const before=await source.read(parseNewsPageRequest(BASE)),immutable=JSON.stringify(before);
 assert.equal(before.items.length,8);
 const granted=before.items[6];
 const item=await fixture({sourceOverride:{kind:'global',card:granted.card},grantPatch:{fields:['title','summary']}});
 let paid=0,registryReads=0;
 const storage={read(...args){if(args[0]===item.rightsPath)registryReads++;return item.storage.read(...args);},
  create:(...args)=>item.storage.create(...args),compareAndSwap:(...args)=>item.storage.compareAndSwap(...args)};
 const actual=createEditorialTranslationService(item.env,{corpus:item.corpus,storage,now:item.clock,
  provider:{async translate(request){paid++;return providerReply(request,{title:roTitle,summary:roSummary});}},observeFailure:()=>{}});
 await actual.read(item.query);assert.equal(paid,1);registryReads=0;item.lookups.length=0;
 const budget=await item.budget();
 const fetcher=async()=>new Response(JSON.stringify(catalogue([])),{headers:{'content-type':'application/json'}});
 const response=await call(BASE+'&readingFields=4',source,fetcher,item.clock,actual);
 assert.equal(response.statusCode,200);const page=JSON.parse(response.body);assert.ok(validNewsPage(page,time));
 assert.ok(page.items[6].preparedTranslation,'an early ungranted card must not hide an already prepared, authorized later pair');
 assert.deepEqual(page.items[6].preparedTranslation.reading.fields,{title:roTitle,summary:roSummary});
 assert.equal(page.items.filter(value=>value.preparedTranslation).length,1);
 assert.deepEqual(page.items.map(value=>value.card),before.items.map(value=>value.card));
 assert.equal(page.nextCursor,before.nextCursor);assert.equal(JSON.stringify(before),immutable);
 assert.equal(paid,1);assert.deepEqual((await item.budget()).charges,budget.charges);
 assert.equal(registryReads,2,'one page rights inspection plus one successful fresh revalidation');
 assert.equal(item.lookups.length,2,'only the authorized candidate reaches the corpus resolver');
 let screened=0,reads=0;
 const bounded={readPrepared(){assert.fail('the cache plan must own each actual read');},async planPreparedReads(candidates,signal){
  screened=candidates.length;assert.equal(signal.aborted,false);
  return {indexes:candidates.map((_,index)=>index),async read(index){assert.equal(index,reads++);return null;}};
 }};
 const unchanged=await call(BASE+'&readingFields=4',source,fetcher,item.clock,bounded);
 assert.equal(unchanged.statusCode,200);assert.equal(screened,8);assert.equal(reads,4,'screening cannot raise the four admitted cache-read ceiling');
 assert.deepEqual(JSON.parse(unchanged.body).items.map(value=>value.card),before.items.map(value=>value.card));
});
