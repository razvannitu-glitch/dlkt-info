
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {checkDailyHome,defaultPrefixDifference,assertDefaultDiscoveries,checkedOfficialRelease,defaultContinuationChain,installReadOnlyTranslationBoundary,verifyProducerManifest} from '../scripts/qa-live-reader.mjs';
import {defaultReaderVolume,defaultDuplicateOnlyScan,assertReadableHeadline,nativeGestureProgress,observeBrowseTraffic,defaultVolumeCheckpoint,defaultScrollStride,defaultScrollGeometry,defaultReadingAnchor,defaultMobileTailReachable,defaultReadingDateEvidence,assertDefaultUpdateEvidence,observedStoryProjection,observedStoryMatch} from '../scripts/qa-live-reader.mjs';
import * as browseContract from '../source/public/news-page-contracts.js';
import {browseRequestEvidence,browseContinuationEvidence} from '../scripts/qa-live-reader.mjs';
import {NEWS_CATEGORIES} from '../source/public/news-taxonomy.js';
import {LOCALES} from '../source/public/i18n-locale.js';
import {editorialTranslationMessages} from '../source/public/i18n-editorial-translation-messages.js';
import {editorialTranslationFailure} from '../source/public/editorial-translation-contracts.js';

const ORIGIN='https://www.dlkt.info';
const URL=ORIGIN+'/api/news-translate';
function socket(){
  const listeners=new Set();
  return{
    addEventListener(type,listener){assert.equal(type,'message');listeners.add(listener);},
    removeEventListener(type,listener){assert.equal(type,'message');listeners.delete(listener);},
    emit(method,params){for(const listener of listeners)listener({data:JSON.stringify({method,params})});},
    listeners,
  };
}
function network(ws,id,url=URL,method='POST'){
  ws.emit('Network.requestWillBeSent',{requestId:id,request:{url,method}});
}
function paused(ws,id,networkId,url=URL,method='POST',extra={}){
  ws.emit('Fetch.requestPaused',{requestId:id,networkId,request:{url,method},...extra});
}
async function harness(effect=async()=>{}){
  const ws=socket(),calls=[];
  const cdp=async(method,params)=>{calls.push({method,params});return effect(method,params);};
  const boundary=await installReadOnlyTranslationBoundary(ws,cdp);
  return{ws,calls,boundary};
}

test('live reader QA installs a request-stage boundary before first navigation and remains inert on import',()=>{
  const source=readFileSync(new globalThis.URL('../scripts/qa-live-reader.mjs',import.meta.url),'utf8');
  const main=source.slice(source.indexOf('async function main(){'));
  assert.ok(main.indexOf('await installReadOnlyTranslationBoundary(ws,cdp)')<main.indexOf("cdp('Page.navigate'"));
  assert.match(main,/mutatingFirstPartyRequests===0&&translationBlockingErrors===0/);
  assert.match(main,/blockedTranslationRequests,translationBlockingErrors/);
  assert.match(main,/does not verify real translation, provider or storage behavior/);
});

test('exact translation POST is fulfilled as disabled without delivery and counted separately',async()=>{
  const {ws,calls,boundary}=await harness();
  assert.deepEqual(calls[0],{method:'Fetch.enable',params:{patterns:[
    {urlPattern:ORIGIN+'/api/*',requestStage:'Request'},
  ]}});
  network(ws,'n1');paused(ws,'f1','n1');
  assert.deepEqual(await boundary.flush(),{mutatingFirstPartyRequests:0,blockedTranslationRequests:1,translationBlockingErrors:0});
  const fulfilled=calls.find(call=>call.method==='Fetch.fulfillRequest');
  assert.equal(fulfilled.params.responseCode,503);
  assert.deepEqual(JSON.parse(Buffer.from(fulfilled.params.body,'base64').toString('utf8')),editorialTranslationFailure('TRANSLATION_DISABLED'));
  assert.ok(!calls.some(call=>call.method==='Fetch.continueRequest'));
  boundary.close();assert.equal(ws.listeners.size,0);
});

test('event order and query strings do not remove an unrelated mutation sharing the network id',async()=>{
  const {ws,calls,boundary}=await harness();
  paused(ws,'f1','n1',URL+'?locale=ro');
  network(ws,'n1',ORIGIN+'/api/something-else');
  network(ws,'n1',URL+'?locale=ro');
  assert.deepEqual(await boundary.flush(),{mutatingFirstPartyRequests:1,blockedTranslationRequests:1,translationBlockingErrors:0});
  assert.equal(calls.filter(call=>call.method==='Fetch.fulfillRequest').length,1);
});

test('only confirmed interceptions are deducted, including redirected requests with repeated network id',async()=>{
  const {ws,boundary}=await harness();
  network(ws,'n1');network(ws,'n1');paused(ws,'f1','n1');
  network(ws,'unintercepted');
  network(ws,'unmatched');paused(ws,'f2',undefined);
  assert.deepEqual(await boundary.flush(),{mutatingFirstPartyRequests:3,blockedTranslationRequests:2,translationBlockingErrors:0});
});

test('other paths, origins and methods are not presented as blocked translations',async()=>{
  const {ws,calls,boundary}=await harness();
  const cases=[
    [ORIGIN+'/api/news-translate-more','POST'],[URL,'PUT'],[URL,'DELETE'],[URL,'PATCH'],
    [URL,'GET'],['https://other.example/api/news-translate','POST'],
  ];
  cases.forEach(([url,method],i)=>{network(ws,'n'+i,url,method);paused(ws,'f'+i,'n'+i,url,method);});
  assert.deepEqual(await boundary.flush(),{mutatingFirstPartyRequests:4,blockedTranslationRequests:0,translationBlockingErrors:0});
  assert.equal(calls.filter(call=>call.method==='Fetch.continueRequest').length,2);
  assert.equal(calls.filter(call=>call.method==='Fetch.failRequest').length,4);
  assert.ok(!calls.some(call=>call.method==='Fetch.fulfillRequest'));
});

test('unsafe API pauses are fail-closed even without a Network event; safe methods remain readable',async()=>{
  const {ws,calls,boundary}=await harness();
  paused(ws,'f1','n1',ORIGIN+'/api/example','POST');
  network(ws,'n2',ORIGIN+'/api/example','TRACE');
  paused(ws,'f2','n2',ORIGIN+'/api/example','TRACE');
  for(const [i,method] of ['GET','HEAD','OPTIONS'].entries()){
    network(ws,'safe'+i,ORIGIN+'/api/news-page',method);
    paused(ws,'safe'+i,'safe'+i,ORIGIN+'/api/news-page',method);
  }
  assert.deepEqual(await boundary.flush(),{mutatingFirstPartyRequests:2,blockedTranslationRequests:0,translationBlockingErrors:0});
  assert.equal(calls.filter(call=>call.method==='Fetch.failRequest').length,2);
  assert.equal(calls.filter(call=>call.method==='Fetch.continueRequest').length,3);
});

test('unexpected API mutation block failure or late interception never resumes that request',async()=>{
  for(const responseStage of [false,true]){
    const {ws,calls,boundary}=await harness(async method=>{
      if(!responseStage&&method==='Fetch.failRequest')throw Error('mock failure');
    });
    const url=ORIGIN+'/api/example';
    network(ws,'n1',url,'POST');
    paused(ws,'f1','n1',url,'POST',responseStage?{responseStatusCode:200}:{});
    assert.deepEqual(await boundary.flush(),{mutatingFirstPartyRequests:1,blockedTranslationRequests:0,translationBlockingErrors:1});
    assert.ok(calls.some(call=>call.method==='Fetch.failRequest'));
    assert.ok(!calls.some(call=>call.method==='Fetch.continueRequest'));
  }
});

test('fulfilment failure and response-stage interception stay failures and never continue translation',async()=>{
  for(const responseStage of [false,true]){
    const {ws,calls,boundary}=await harness(async method=>{
      if(!responseStage&&method==='Fetch.fulfillRequest')throw Error('mock failure');
    });
    network(ws,'n1');paused(ws,'f1','n1',URL,'POST',responseStage?{responseStatusCode:200}:{});
    assert.deepEqual(await boundary.flush(),{mutatingFirstPartyRequests:1,blockedTranslationRequests:0,translationBlockingErrors:1});
    assert.ok(calls.some(call=>call.method==='Fetch.failRequest'&&call.params.errorReason==='BlockedByClient'));
    assert.ok(!calls.some(call=>call.method==='Fetch.continueRequest'));
  }
});

test('report waits for the blocking acknowledgement and enable failure aborts before navigation',async()=>{
  let release;
  const acknowledged=new Promise(resolve=>{release=resolve;});
  const {ws,boundary}=await harness(async method=>{if(method==='Fetch.fulfillRequest')await acknowledged;});
  network(ws,'n1');paused(ws,'f1','n1');
  let finished=false;const report=boundary.flush().then(value=>{finished=true;return value;});
  await Promise.resolve();assert.equal(finished,false);release();
  assert.deepEqual(await report,{mutatingFirstPartyRequests:0,blockedTranslationRequests:1,translationBlockingErrors:0});
  const failedSocket=socket();
  await assert.rejects(installReadOnlyTranslationBoundary(failedSocket,async()=>{throw Error('disabled CDP');}),/LIVE_TRANSLATION_BOUNDARY_UNAVAILABLE/);
  assert.equal(failedSocket.listeners.size,0);
});

test('live pagination verifies a fresh lease for the same immutable epoch and an exact 410 cursor recovery',()=>{
 const context={language:'ro',cityId:null,countryCode:'RO',filter:'all',sourceScope:'all',period:'recent',day:null};
 const base={lang:'ro',country:'RO',category:'all',sourceScope:'all',period:'recent'};
 const original={epoch:'12',revision:8,startedAt:new Date(1000).toISOString(),expiresAt:new Date(3000).toISOString(),context,nextCursor:'old'};
 const renewed={...original,startedAt:new Date(3500).toISOString(),expiresAt:new Date(7000).toISOString(),nextCursor:'fresh'};
 const successful=(query,page,at)=>({query,status:200,canceled:false,error:null,dispatchedAt:at,observedAt:at+5,page});
 const success=successful(base,renewed,3500),continuation=successful({...base,cursor:'fresh'},{...renewed,nextCursor:null},4000);
 assert.equal(defaultContinuationChain([success,continuation],original,context).page.nextCursor,null);
 const expired={query:{...base,cursor:'old'},status:410,canceled:true,error:'canceled',dispatchedAt:2800,observedAt:2805};
 const changed={...renewed,epoch:'13',revision:9,startedAt:new Date(2900).toISOString()};
 const serverRestart=successful(base,changed,2900);
 assert.equal(defaultContinuationChain([expired,serverRestart],original,context).page.epoch,'13');
 assert.throws(()=>defaultContinuationChain([serverRestart],original,context),/UNPROVED_RESTART/);
 assert.throws(()=>defaultContinuationChain([{...expired,query:{...base,cursor:'different'}},serverRestart],original,context),/ACTION_RESPONSE/);
 assert.throws(()=>defaultContinuationChain([expired],original,context),/MISSING_RESTART/);
 assert.throws(()=>defaultContinuationChain([successful(base,original,3500)],original,context),/REUSED_LEASE/);
 assert.throws(()=>defaultContinuationChain([success,{...continuation,query:{...base,cursor:'old'}}],original,context),/CURSOR_CHAIN/);
});


test('public browse QA requires distinct sourced discoveries at the occupied cadence positions without counting them as news',()=>{
  const eligible=['recipe','useful','did-you-know'].map((format,index)=>({
    id:'test-card-'+index,language:'fr',title:'Titre '+index,explanation:'Explication '+index,format,source:'https://example.com/'+index,
  }));
  const discoveries=eligible.map((card,index)=>({...card,afterNews:[7,16,27][index],visible:true,label:card.format,part:'knowledge'}));
  function snapshot(news,shown){
    return {stream:Array.from({length:news}),cards:news+shown.length,discoveries:shown,extraDiscoveries:0};
  }
  assert.doesNotThrow(()=>assertDefaultDiscoveries(snapshot(40,discoveries),eligible,false));
  assert.doesNotThrow(()=>assertDefaultDiscoveries(snapshot(40,discoveries.slice(0,1)),eligible.slice(0,1),false));
  assert.doesNotThrow(()=>assertDefaultDiscoveries(snapshot(6,[]),eligible,false));
  assert.doesNotThrow(()=>assertDefaultDiscoveries(snapshot(40,[]),[],false));
  assert.doesNotThrow(()=>assertDefaultDiscoveries(snapshot(40,[]),eligible,true));
  assert.throws(()=>assertDefaultDiscoveries(snapshot(40,[]),eligible,false),/CADENCE/);
  assert.throws(()=>assertDefaultDiscoveries(snapshot(40,[...discoveries.slice(0,2),{...discoveries[2],afterNews:26}]),eligible,false),/CADENCE/);
  assert.throws(()=>assertDefaultDiscoveries(snapshot(40,[discoveries[0],{...discoveries[0],afterNews:16},discoveries[2]]),eligible,false),/REPEATED/);
  for(const [change,error] of [[{visible:false},/PRESENTATION/],[{part:'stream'},/PRESENTATION/],
    [{source:'https://invalid.example/'},/SOURCE/],[{title:'Different title'},/TITLE/],
    [{language:'en'},/LANGUAGE/],[{explanation:'English text'},/EXPLANATION/]]){
    assert.throws(()=>assertDefaultDiscoveries(snapshot(7,[{...discoveries[0],...change}]),eligible,false),error);
  }
  assert.throws(()=>assertDefaultDiscoveries({...snapshot(7,[discoveries[0]]),cards:7},eligible,false),/ARTICLE_COUNT/);
  assert.throws(()=>assertDefaultDiscoveries({...snapshot(7,[]),extraDiscoveries:1},eligible,false),/EDITORIAL_TAIL/);
});


test('official QA binds its producer to a full commit and the matching manifest across the browser session',()=>{
 const bytes=Buffer.from('release fixtures'),sha='a'.repeat(40);
 const receipt={format:'dlkt-info-public-build-1',product:'dlkt-info',version:'0.9.46',gitCommitSha:sha,
  manifestSha256:createHash('sha256').update(bytes).digest('hex')};
 assert.equal(checkedOfficialRelease(receipt,sha),receipt);
 assert.doesNotThrow(()=>verifyProducerManifest(receipt,bytes));
 for(const invalid of [null,{...receipt,product:'other'},{...receipt,gitCommitSha:'ab1'},{...receipt,gitCommitSha:'main'},
   {...receipt,gitCommitSha:'-'+sha},{...receipt,version:'../../other'},{...receipt,manifestSha256:null}])
  assert.throws(()=>checkedOfficialRelease(invalid),/LIVE_RELEASE_RECEIPT_INVALID/u);
 assert.throws(()=>checkedOfficialRelease(receipt,'b'.repeat(40)),/LIVE_RELEASE_CHANGED/u);
 assert.throws(()=>verifyProducerManifest(receipt,Buffer.from('different source')),/LIVE_PRODUCER_MANIFEST_MISMATCH/u);
});

test('the recovery prefix tracks every original field while reporting the exact difference',()=>{
 const first={key:'a',id:'id1',domStory:'one',category:'science',title:'Reviewed heading',dates:['2026-12-08'],urls:['https://example.org/story']};
 const second={...first,key:'b'};
 assert.equal(defaultPrefixDifference([first],[{...first},second]),null);
 for(const [key,next] of Object.entries({id:'id2',domStory:'two',category:'sport',title:'Original heading',dates:[],urls:[]})){
  const diff=defaultPrefixDifference([first],[{...first,[key]:next}]);
  assert.deepEqual(diff.fields,[key]);assert.deepEqual(diff.before[key],first[key]);assert.deepEqual(diff.after[key],next);
 }
 assert.equal(defaultPrefixDifference([first,second],[second,first]).index,0);
 assert.equal(defaultPrefixDifference([first,second],[first]).afterKey,null);
});

test('the daily homepage is tied to the local day, DOM order and all cited publisher and topic identities',()=>{
 const entry={status:200,error:null,query:{selection:'nf',period:'today',readingFields:'1'},page:{selection:'nf',nextCursor:null,total:2,
  context:{sourceScope:'all',period:'today',day:{date:'2026-12-08',timeZone:'Europe/Bucharest'},language:'ro',cityId:'683506',countryCode:'RO'},
  items:[{key:'a',urls:['https://one.example/a'],selectionIdentity:{category:'sport',topic:'sport',publisher:'one',story:'a',citationKeys:['publisher:also-cited']}},
   {key:'b',urls:['https://two.example/b'],selectionIdentity:{category:'culture',topic:'arts',publisher:'two',story:'b'}}]}};
 const state={locale:'ro',selection:'nf',period:'today',busy:'false',stream:entry.page.items.map(item=>({key:item.key,urls:item.urls,category:item.selectionIdentity.category}))};
 for(const readingFields of ['1','2','3','4'])assert.equal(checkDailyHome(state,{...entry,query:{...entry.query,readingFields}}).stories,2);
 assert.throws(()=>checkDailyHome(state,{...entry,query:{...entry.query,readingFields:'5'}}),/DAILY_HOME_FIELD_CONTRACT/);
 assert.throws(()=>checkDailyHome({...state,period:'recent'},entry));
 assert.throws(()=>checkDailyHome({...state,stream:[...state.stream].reverse()},entry),/DAILY_HOME_STORY_ORDER/);
 const collision=structuredClone(entry);collision.page.items[1].selectionIdentity.publisher='also-cited';
 assert.throws(()=>checkDailyHome(state,collision),/DAILY_HOME_REPEATED_publisher/);
});


test('a browse response must finish within its lease even when QA reads the completed body later',async()=>{
 const ws=socket(),wallTime=Date.parse('2024-01-01T12:00:00Z')/1000,iso=offset=>new Date(wallTime*1000+offset).toISOString();
 const page={version:browseContract.NEWS_PAGE_VERSION,epoch:'1',revision:1,generatedAt:iso(0),startedAt:iso(0),expiresAt:iso(625),
  language:'en',cityId:null,countryCode:null,coverage:{national:0,local:0,international:0},period:'recent',day:null,filter:'all',
  items:[],total:0,articleTotal:0,filteredTotal:0,counts:Object.fromEntries(['other',...NEWS_CATEGORIES.map(c=>c.id)].map(k=>[k,0])),nextCursor:null};
 let deliveredPage=page;
 const traffic=observeBrowseTraffic(ws,async method=>{
  assert.equal(method,'Network.getResponseBody');return {body:JSON.stringify(deliveredPage),base64Encoded:false};
 },browseContract,()=>false);
 try{
  for(const [id,finish,error] of [['timely',10.62475,null],['at-expiry',10.625,'LIVE_BROWSE_PAGE_INVALID'],
    ['late',10.75,'LIVE_BROWSE_PAGE_INVALID'],['invalid-before-expiry',10.25,'LIVE_BROWSE_PAGE_INVALID'],
    ['invalid-after-expiry',10.75,'LIVE_BROWSE_PAGE_INVALID'],['reversed',9,'LIVE_BROWSE_COMPLETION_TIME_INVALID'],
    ['unknown',undefined,'LIVE_BROWSE_COMPLETION_TIME_INVALID']]){
   deliveredPage=id.startsWith('invalid-')?{...page,unexpected:'do not record this raw field'}:page;
   const batch=traffic.next(),request={requestId:id};
   ws.emit('Network.requestWillBeSent',{...request,wallTime,timestamp:10,request:{url:ORIGIN+'/api/news-page',method:'GET'}});
   ws.emit('Network.responseReceived',{...request,timestamp:10.25,response:{status:200,mimeType:'application/json'}});
   ws.emit('Network.loadingFinished',{...request,timestamp:finish,encodedDataLength:800});
   await traffic.settle();
   const [entry]=traffic.entries(batch);
   assert.equal(entry.error,error,id);
   assert.equal(entry.completedAt,finish>=10?Math.floor(wallTime*1000+(finish-10)*1000):null,id);
   assert.equal(Boolean(entry.page),error===null,id);
   if(error==='LIVE_BROWSE_PAGE_INVALID'){
    const evidence=entry.validationFailure;
    assert.equal(evidence.deliveryExpiresAt,wallTime*1000+625,id);
    assert.equal(evidence.expiredAtBodyCompletion,id!=='invalid-before-expiry',id);
    assert.equal(evidence.validImmediatelyBeforeDeliveryExpiry,id==='invalid-before-expiry'?null:id==='invalid-after-expiry'?false:true,id);
    assert.deepEqual(evidence.rejectedItemIndexes,[],id);
    assert.ok(!JSON.stringify(evidence).includes('do not record this raw field'));
   }else assert.equal(entry.validationFailure,undefined,id);
  }
 }finally{traffic.close();}
});


test('browse failure and response times use each browser request clock, never delayed QA observation',()=>{
 const ws=socket(),wall=Date.parse('2024-01-01T12:00:00Z');
 const traffic=observeBrowseTraffic(ws,()=>{throw Error('No response body may be read');},browseContract,()=>false);
 try{
  const batch=traffic.next();
  for(const [id,wallTime,timestamp]of [['expired',wall/1000,10],['stalled',wall/1000+5,50]])
   ws.emit('Network.requestWillBeSent',{requestId:id,wallTime,timestamp,request:{url:ORIGIN+'/api/news-page',method:'GET'}});
  ws.emit('Network.responseReceived',{requestId:'expired',timestamp:10.25,response:{status:410,mimeType:'application/json'}});
  ws.emit('Network.loadingFailed',{requestId:'stalled',timestamp:62,canceled:true});
  ws.emit('Network.loadingFailed',{requestId:'expired',timestamp:10.5,canceled:true});
  const [expired,stalled]=traffic.entries(batch);
  assert.equal(expired.responseAt,wall+250);assert.equal(expired.failedAt,wall+500);
  assert.equal(stalled.responseAt,null);assert.equal(stalled.failedAt,wall+17_000);
  assert.equal(expired.status,410);assert.equal(stalled.status,null);
  for(const entry of [expired,stalled]){
   assert.equal(entry.completedAt,null);assert.equal(entry.canceled,true);assert.equal(entry.error,'canceled');
   const evidence=JSON.parse(JSON.stringify(browseRequestEvidence(entry)));
   assert.equal(evidence.failedAt,entry.failedAt);assert.equal(evidence.responseAt,entry.responseAt);assert.equal(evidence.page,null);
   assert.notEqual(entry.observedAt,entry.failedAt);
  }
 }finally{traffic.close();}
});

test('a failed browse response retains only bounded server correlation and numeric retry guidance',()=>{
 const ws=socket(),traffic=observeBrowseTraffic(ws,()=>{throw Error('No failed response body may be read');},browseContract,()=>false);
 try{
  const batch=traffic.next(),requestId='failed-page';
  ws.emit('Network.requestWillBeSent',{requestId,wallTime:100,timestamp:10,request:{url:ORIGIN+'/api/news-page',method:'GET'}});
  ws.emit('Network.responseReceived',{requestId,timestamp:18,response:{status:503,mimeType:'application/json',headers:{
   'X-Vercel-Id':'sfo1::fra1::22lgq-1797287094466-35754bc7b184','Retry-After':'30',
   'Set-Cookie':'secret-session=not-evidence',Authorization:'Bearer secret',Location:'https://private.invalid/secret',
  }}});
  ws.emit('Network.loadingFailed',{requestId,timestamp:18.2,canceled:true});
  const [entry]=traffic.entries(batch),evidence=browseRequestEvidence(entry);
  assert.deepEqual(evidence.responseMetadata,{vercelRequestId:'sfo1::fra1::22lgq-1797287094466-35754bc7b184',retryAfterSeconds:30});
  assert.equal(entry.status,503);assert.equal(entry.canceled,true);assert.equal(entry.page,null);
  assert.equal(evidence.completedAt,null);assert.ok(!JSON.stringify(evidence).includes('secret'));
 }finally{traffic.close();}
});

for(const headers of [null,{'x-vercel-id':'x'.repeat(257),'retry-after':'90000'},
 {'x-vercel-id':'id\nsecret','retry-after':'30\nsecret'},
 {'x-vercel-id':'idK','retry-after':null},{'x-vercel-id':'idſ','retry-after':null},
 {'x-vercel-id':'first','X-Vercel-Id':'second','retry-after':'30','Retry-After':'31'},
 {'x-vercel-id':{},'retry-after':['30']}])
test('browse correlation rejects absent, oversized, ambiguous and malformed header values '+JSON.stringify(headers),()=>{
 const ws=socket(),traffic=observeBrowseTraffic(ws,()=>{throw Error('No response body may be read');},browseContract,()=>false);
 try{
  const batch=traffic.next(),requestId='failed-page';
  ws.emit('Network.requestWillBeSent',{requestId,wallTime:100,timestamp:10,request:{url:ORIGIN+'/api/news-page',method:'GET'}});
  ws.emit('Network.responseReceived',{requestId,timestamp:18,response:{status:503,mimeType:'application/json',headers}});
  const [entry]=traffic.entries(batch);
  assert.deepEqual(browseRequestEvidence(entry).responseMetadata,{vercelRequestId:null,retryAfterSeconds:null});
  assert.equal(entry.status,503);assert.equal(entry.page,null);
 }finally{traffic.close();}
});

for(const [label,requestClock,eventClock]of [
 ['absent event',[100,10],undefined],['reversed event',[100,10],9],['string event',[100,10],'11'],
 ['absent wall',[undefined,10],11],['absent anchor',[100,undefined],11],['null event',[100,10],null],
])test('browse diagnostics retain unknown '+label+' timing without accepting the transport failure',()=>{
 const ws=socket(),traffic=observeBrowseTraffic(ws,()=>{throw Error('Unexpected body read');},browseContract,()=>false);
 try{
  const batch=traffic.next();
  ws.emit('Network.requestWillBeSent',{requestId:'x',wallTime:requestClock[0],timestamp:requestClock[1],request:{url:ORIGIN+'/api/news-page',method:'GET'}});
  ws.emit('Network.responseReceived',{requestId:'x',timestamp:eventClock,response:{status:503,mimeType:'application/json'}});
  ws.emit('Network.loadingFailed',{requestId:'x',timestamp:eventClock,canceled:false});
  const [entry]=traffic.entries(batch);
  assert.equal(entry.responseAt,null);assert.equal(entry.failedAt,null);assert.equal(entry.completedAt,null);
  assert.equal(entry.status,503);assert.equal(entry.canceled,false);assert.equal(entry.error,'LIVE_BROWSE_TRANSPORT_FAILED');
 }finally{traffic.close();}
});

for(const separate of [true,false])test('accepted '+(separate?'page-scoped':'legacy')+' delivery expiry survives real report and checkpoint projections',async()=>{
 const ws=socket(),wall=Date.parse('2024-01-01T12:00:00Z'),iso=offset=>new Date(wall+offset).toISOString();
 const page={version:browseContract.NEWS_PAGE_VERSION,epoch:'1',revision:1,generatedAt:iso(0),startedAt:iso(0),expiresAt:iso(1000),
  ...(separate?{editionExpiresAt:iso(3_600_000)}:{}),language:'en',cityId:null,countryCode:null,coverage:{national:0,local:0,international:0},
  period:'recent',day:null,filter:'all',items:[],total:0,articleTotal:0,filteredTotal:0,counts:Object.fromEntries(['other',...NEWS_CATEGORIES.map(c=>c.id)].map(k=>[k,0])),nextCursor:null};
 const traffic=observeBrowseTraffic(ws,async method=>{assert.equal(method,'Network.getResponseBody');return {body:JSON.stringify(page),base64Encoded:false};},browseContract,()=>false);
 try{
  const batch=traffic.next(),request={requestId:'lease'};
  ws.emit('Network.requestWillBeSent',{...request,wallTime:wall/1000,timestamp:10,request:{url:ORIGIN+'/api/news-page?cursor=secret-cursor',method:'GET'}});
  ws.emit('Network.responseReceived',{...request,timestamp:10.25,response:{status:200,mimeType:'application/json'}});
  ws.emit('Network.loadingFinished',{...request,timestamp:10.5,encodedDataLength:800});
  await traffic.settle();
  const [entry]=traffic.entries(batch);assert.equal(entry.error,null);assert.ok(entry.page);
  const requestEvidence=browseRequestEvidence(entry),chain=browseContinuationEvidence(entry);
  const checkpoint=defaultVolumeCheckpoint({gitCommitSha:'a'.repeat(40),manifestSha256:'b'.repeat(64)},{width:390,height:844,mobile:true},entry.page.context,910,20,[{stories:20,chain:[chain]}]);
  const serialized=JSON.stringify({requestEvidence,checkpoint}),output=JSON.parse(serialized);
  for(const evidence of [output.requestEvidence.page,output.checkpoint.observations[0].chain[0]]){
   assert.equal(evidence.deliveryExpiresAt,iso(1000));assert.equal(evidence.pageScopedLease,separate);
   assert.equal(evidence.expiresAt,iso(separate?3_600_000:1000));
  }
  assert.equal(output.requestEvidence.responseAt,wall+250);assert.equal(output.requestEvidence.completedAt,wall+500);
  assert.equal(output.checkpoint.status,'NEVERIFICAT');assert.ok(!serialized.includes('secret-cursor'));
 }finally{traffic.close();}
});

test('read-only GET resumption diagnostics observe acknowledgement or failure without issuing extra commands',async()=>{
 for(const fail of [false,true]){
  let release,reject;
  const wait=new Promise((resolve,rejecter)=>{release=resolve;reject=rejecter;});
  const {ws,calls,boundary}=await harness(async method=>{if(method==='Fetch.continueRequest')await wait;});
  network(ws,'get',ORIGIN+'/api/news-page','GET');paused(ws,'fget','get',ORIGIN+'/api/news-page','GET');
  const pending=boundary.readResumption('get');assert.equal(pending.length,1);
  assert.equal(pending[0].qaContinueAcknowledgedAt,null);assert.equal(pending[0].qaContinueFailedAt,null);
  if(fail)reject(Error('CDP failure'));else release();
  const counts=await boundary.flush(),[done]=boundary.readResumption('get');
  assert.equal(counts.translationBlockingErrors,fail?1:0);assert.equal(counts.mutatingFirstPartyRequests,0);
  assert.ok(Number.isFinite(done.qaContinueElapsedMs)&&done.qaContinueElapsedMs>=0);
  assert.ok(done.qaContinueSentAt>=done.qaPausedObservedAt);
  assert.ok((fail?done.qaContinueFailedAt:done.qaContinueAcknowledgedAt)>=done.qaContinueSentAt);
  assert.equal(fail?done.qaContinueAcknowledgedAt:done.qaContinueFailedAt,null);
  assert.equal(calls.filter(call=>call.method==='Fetch.continueRequest').length,1);
  assert.equal(pending[0].qaContinueAcknowledgedAt,null);assert.equal(pending[0].qaContinueFailedAt,null);
  assert.deepEqual(boundary.readResumption('unknown'),[]);boundary.close();
 }
});

test('resumption diagnostics join by network id across event order and repeated pauses, not URL or cursor',async()=>{
 const {ws,calls,boundary}=await harness();
 const traffic=observeBrowseTraffic(ws,()=>{throw Error('No body read');},browseContract,()=>false,false,48,boundary.readResumption);
 try{
  const batch=traffic.next(),url=ORIGIN+'/api/news-page?cursor=secret';
  paused(ws,'f1','same',url,'GET');await boundary.flush();
  network(ws,'same',url,'GET');paused(ws,'f2','same',url,'GET');
  network(ws,'other',url,'GET');paused(ws,'unmatched',undefined,url,'GET');
  network(ws,'translation');paused(ws,'translated','translation');
  const totals=await boundary.flush(),entries=traffic.entries(batch);
  assert.equal(entries.length,2);assert.equal(entries[0].resumptions.length,2);assert.deepEqual(entries[1].resumptions,[]);
  assert.ok(entries[0].resumptions.every(row=>Number.isFinite(row.qaContinueAcknowledgedAt)));
  assert.deepEqual(boundary.readResumption('translation'),[]);
  assert.equal(totals.blockedTranslationRequests,1);assert.equal(totals.translationBlockingErrors,0);
  assert.equal(calls.filter(call=>call.method==='Fetch.continueRequest').length,3);
  const output=JSON.stringify(browseRequestEvidence(entries[0]));assert.ok(!output.includes('secret'));
 }finally{traffic.close();boundary.close();}
});

test('bounded resumption evidence does not cap or retry the existing GET handling',async()=>{
 const {ws,calls,boundary}=await harness();
 try{
  for(let index=0;index<145;index++)paused(ws,'f'+index,'n'+index,ORIGIN+'/api/news-page','GET');
  const totals=await boundary.flush();
  assert.equal(boundary.readResumption('n143').length,1);assert.deepEqual(boundary.readResumption('n144'),[]);
  assert.equal(calls.filter(call=>call.method==='Fetch.continueRequest').length,145);assert.equal(totals.translationBlockingErrors,0);
 }finally{boundary.close();}
});

test('mobile volume interruption preserves verified action evidence without granting acceptance',()=>{
 const receipt={gitCommitSha:'a'.repeat(40),manifestSha256:'b'.repeat(64)},view={width:390,height:844,mobile:true};
 const context={language:'ro',cityId:'683506',countryCode:'RO',period:'recent'},observations=[{stories:20},{stories:40}];
 const partial=defaultVolumeCheckpoint(receipt,view,context,909,40,observations);
 assert.equal(partial.status,'NEVERIFICAT');assert.equal(partial.gitCommitSha,receipt.gitCommitSha);
 assert.equal(partial.manifestSha256,receipt.manifestSha256);assert.deepEqual(partial.context,context);
 assert.equal(partial.actionsObserved,1);assert.deepEqual(partial.observations,observations);
 assert.equal(partial.volume.thresholdObserved,false);
 const threshold=defaultVolumeCheckpoint(receipt,view,context,909,500,[...observations,{stories:500}]);
 assert.equal(threshold.volume.thresholdObserved,true);assert.equal(threshold.status,'NEVERIFICAT');
 for(const height of [750,844]){
  const stride=defaultScrollStride(height,true),start=Math.round(height*.75);
  assert.ok(stride>Math.floor(height*.45)&&stride<=height*.6&&start-stride>=24);
  assert.ok(height-stride>=height*.4);
 }
 assert.equal(defaultScrollStride(900,false),405);
});

test('500-card acceptance distinguishes insufficient inventory from actual distinct visible reading',()=>{
 assert.equal(defaultReaderVolume(9,9).status,'INVENTORY_INSUFFICIENT');
 assert.equal(defaultReaderVolume(499,499).status,'INVENTORY_INSUFFICIENT');
 assert.equal(defaultReaderVolume(1200,20).status,'SCROLL_UNVERIFIED');
 assert.equal(defaultReaderVolume(1200,499).status,'SCROLL_UNVERIFIED');
 assert.deepEqual(defaultReaderVolume(520,500),{minimum:500,inventoryAtStart:520,distinctNewsObserved:500,status:'PASS'});
 assert.throws(()=>defaultReaderVolume(-1,500),/LIVE_DEFAULT_VOLUME_COUNT_INVALID/);
 assert.throws(()=>defaultReaderVolume(520,NaN),/LIVE_DEFAULT_VOLUME_COUNT_INVALID/);
});

test('bounded duplicate-only scans are transport progress, never visible volume acceptance',()=>{
 const card={key:'article:a',id:'a',domStory:'article:a',category:'other',title:'Original',dates:['2026-12-11'],urls:['https://example.org/a']};
 const prior={stream:[card]},current={stream:[{...card}],more:true,restart:false,busy:'false'};
 const previous={nextCursor:'old'},next={nextCursor:'new'};
 const entries=[{page:{items:[{key:card.key}]}}];
 assert.equal(defaultDuplicateOnlyScan(prior,current,entries,true,previous,next),true);
 assert.equal(defaultReaderVolume(1000,current.stream.length).status,'SCROLL_UNVERIFIED');
 assert.equal(defaultDuplicateOnlyScan(prior,current,entries,false,previous,next),false);
 assert.equal(defaultDuplicateOnlyScan(prior,current,entries,true,previous,previous),false);
 assert.equal(defaultDuplicateOnlyScan(prior,current,entries,true,previous,{nextCursor:null}),false);
 assert.equal(defaultDuplicateOnlyScan(prior,{...current,busy:'true'},entries,true,previous,next),false);
 assert.equal(defaultDuplicateOnlyScan(prior,{...current,more:false},entries,true,previous,next),false);
 assert.equal(defaultDuplicateOnlyScan(prior,{...current,stream:[{...card,title:'Changed'}]},entries,true,previous,next),false);
 assert.equal(defaultDuplicateOnlyScan(prior,current,[{page:{items:[{key:'article:unseen'}]}}],true,previous,next),false);
 assert.equal(defaultDuplicateOnlyScan(prior,current,[],true,previous,next),false);
});

test('scroll diagnostic distinguishes a knowledge-only viewport from a replaced news anchor and preserves document coordinates',()=>{
 const node=(key,kind,top,bottom,isConnected=true)=>({dataset:kind==='news'?{newsStreamKey:key}:{knowledgeId:key},isConnected,getBoundingClientRect:()=>({top,bottom})});
 const news=[node('old','news',-2100,-1700),node('last','news',-600,-10)];
 const knowledge=[node('current','knowledge',10,500),node('detached','knowledge',20,200,false)];
 const control={id:'home-more-controls',dataset:{},isConnected:true,getBoundingClientRect:()=>({top:518,bottom:562})};
 const doc={querySelectorAll:selector=>selector.includes(':not(')?news:knowledge,getElementById:id=>id==='home-more-controls'?control:null};
 const first=defaultScrollGeometry(doc,82917,844);
 assert.equal(first.visibleNews,null);
 assert.deepEqual(first.visibleKnowledge.map(item=>item.key),['current']);
 assert.equal(first.tailNews.at(-1).documentBottom,82907);
 assert.equal(first.controls.documentTop,83435);
 assert.equal(first.sentinel,null);
 news.push(node('new','news',0,320));
 const second=defaultScrollGeometry(doc,95263,844);
 assert.equal(second.visibleNews.key,'new');assert.equal(second.visibleNews.documentTop,95263);
 assert.equal(second.newsCount,3);assert.equal(second.knowledgeCount,2);
});

test('verified update dates are distinct from the original prefix, with fail-closed observed source receipts',()=>{
 const published='2026-12-11T17:48:55.000Z',checked='2026-12-11T18:36:25.919Z';
 const url='https://example.org/update',original='https://example.org/original',key='article:owner';
 const row={dataset:{updateSourceId:'source1',updateEpoch:'12238'},querySelector:()=>({href:url})};
 const time=(dateTime,owner=null,isCheck=false)=>({dateTime,closest:()=>owner,hasAttribute:name=>name==='data-update-checked'&&isCheck});
 const node=(rows,times)=>({querySelectorAll:selector=>selector==='time'?times:rows});
 const baseline=defaultReadingDateEvidence(node([],[]));
 const after=defaultReadingDateEvidence(node([row],[time(published,row),time(checked,row,true)]));
 assert.deepEqual(baseline.dates,[]);assert.deepEqual(after.dates,baseline.dates);
 assert.deepEqual(after.updates,[{id:'source1',epoch:'12238',url,published:[published],checked:[checked]}]);
 const card={key,id:'owner',domStory:key,category:'science',title:'Original',urls:[original],dates:baseline.dates};
 assert.equal(defaultPrefixDifference([card],[{...card,dates:after.dates}]),null);
 const state={stream:[card],updates:after.updates.map(update=>({...update,key}))};
 const receipt={id:'source1',epoch:'12238',url,published,checked};
 const known=[{key,urls:[original,url],sourceReceipts:[receipt]}];
 assert.doesNotThrow(()=>assertDefaultUpdateEvidence(state,known));
 assert.throws(()=>assertDefaultUpdateEvidence(state,[]),/LIVE_DEFAULT_UPDATE_RECEIPT_UNVERIFIED/);
 assert.throws(()=>assertDefaultUpdateEvidence(state,[{...known[0],key:'unrelated',urls:[url]}]),/LIVE_DEFAULT_UPDATE_RECEIPT_UNVERIFIED/);
 for(const replacement of [{epoch:'12239'},{url:'https://example.org/other'},{published:[checked]},{checked:[published]}]){
  assert.throws(()=>assertDefaultUpdateEvidence({...state,updates:[{...state.updates[0],...replacement}]},known),/LIVE_DEFAULT_UPDATE_RECEIPT_UNVERIFIED/);
 }
 assert.throws(()=>assertDefaultUpdateEvidence({...state,updates:[{...state.updates[0],checked:[]}]},known),/LIVE_DEFAULT_UPDATE_FIELDS_INVALID/);
 const changed=defaultReadingDateEvidence(node([row],[time(published,row),time(checked,row,true),time(checked)]));
 assert.deepEqual(defaultPrefixDifference([card],[{...card,dates:changed.dates}]).fields,['dates']);
 assert.deepEqual(defaultReadingDateEvidence(node([],[time(published,row)])).dates,[published]);
});

test('the actual visible headline cannot be a translation status in any supported locale',()=>{
 for(const {code} of LOCALES){
  const messages=editorialTranslationMessages(code);
  for(const status of [messages.unavailable,messages.loading,messages.pending])
   assert.throws(()=>assertReadableHeadline(status),/LIVE_DEFAULT_HEADLINE_UNREADABLE/);
 }
 for(const missing of [undefined,null,'','  '])assert.throws(()=>assertReadableHeadline(missing),/LIVE_DEFAULT_HEADLINE_UNREADABLE/);
 assert.doesNotThrow(()=>assertReadableHeadline('The council published its transport plan'));
 assert.doesNotThrow(()=>assertReadableHeadline('Consiliul a publicat planul de transport.'));
});

test('live mobile native gesture accepts only proved forward reading under anchor compensation',()=>{
 // Official run48880582128 geometry; counters and visible rectangle bottom
 // are controlled witnesses. The native stroke is bounded by the real viewport.
 const before={top:-38.5,bottom:400,scroll:40175,documentY:40136.5};
 const after={top:-401.9375,bottom:36.5625,scroll:40110,documentY:39708.0625};
 const anchor={key:'article:observed',scope:'visible',sameNode:true,before};
 const start={scroll:40175,height:844,width:390,visible:true,reset:false,trusted:305,positiveScrolls:336,anchor:{...anchor,after:before}};
 const end={scroll:40110,height:844,width:390,visible:true,reset:false,near:true,trusted:317,positiveScrolls:348,anchor:{...anchor,after}};
 assert.equal(nativeGestureProgress(start,end,true,506),'anchor-compensated');
 assert.equal(nativeGestureProgress(start,{...end,scroll:start.scroll+364},false,506),'document');
 assert.equal(nativeGestureProgress(start,{...end,near:false},false,506),'anchor-compensated','the action must still independently reach its sentinel and request');
 for(const change of [{reset:true},{trusted:start.trusted},{positiveScrolls:start.positiveScrolls},
  {anchor:null},{anchor:{...end.anchor,sameNode:false}},{anchor:{...end.anchor,key:'article:replaced'}},
  {anchor:{...end.anchor,before:{...before,scroll:40100}}},
  {anchor:{...end.anchor,after:{top:-20,bottom:400,scroll:40110,documentY:40090}}},
  {anchor:{...end.anchor,after:{...after,documentY:40000}}}]){
  assert.equal(nativeGestureProgress(start,{...end,...change},true,506),null);
 }
 const noMove={...start,near:true,anchor:{...anchor,after:before}};
 assert.equal(nativeGestureProgress(start,noMove,true,506),null);
});


test('mobile renewal preserves actual original identity at a bounded continuation boundary and rejects a skipped new tail',()=>{
 const node=(key,top,bottom,isConnected=true)=>({dataset:{newsStreamKey:key},isConnected,getBoundingClientRect:()=>({top,bottom})});
 // Actual public run 48913606301, job 150511635844, action 30 at 390px.
 const original=node('article:6accfca10e00d7ef8d8cfc29',-1300,-900);
 const tail=node('article:05f3201c496899b8485f2a09',-753.375,-242.765625);
 const sentinel=node('control',-213.765625,-169.765625),visible=node('article:visible',20,400);
 assert.equal(defaultReadingAnchor([original,tail],844,sentinel).node,tail);
 assert.equal(defaultReadingAnchor([original,tail],844,sentinel).scope,'continuation-boundary');
 assert.equal(defaultReadingAnchor([tail,visible],844,sentinel).node,visible);
 assert.equal(defaultReadingAnchor([original],844,sentinel),null);
 assert.equal(defaultReadingAnchor([tail],844,node('control',-800,-750)),null);
 assert.equal(defaultReadingAnchor([tail,node('later',900,1300)],844,sentinel),null);
 assert.equal(defaultReadingAnchor([node('detached',-700,-100,false)],844,sentinel),null);
 assert.equal(defaultReadingAnchor([tail],844,null),null);
 assert.equal(defaultMobileTailReachable({tailNews:[{key:'article:new',top:-1297.765625,bottom:-734.46875}]}),false);
 assert.equal(defaultMobileTailReachable({tailNews:[{key:'article:new',top:20,bottom:400}]}),true);
 assert.equal(defaultMobileTailReachable({tailNews:[{key:'article:new',top:950,bottom:1450}]}),true);
 assert.equal(defaultMobileTailReachable({tailNews:[]}),false);
 assert.equal(defaultMobileTailReachable({tailNews:[{key:'article:new',top:20,bottom:NaN}]}),false);
});


test('live browse observer binds the actually selected native original while retaining ranked identity and all original citations',()=>{
 const ranked={id:'a'.repeat(24),identity:'https://www.dw.com/de/bericht/a-1234567',sourceUrl:'https://www.dw.com/de/bericht/a-1234567',publisher:'DW',topic:'culture',contentHash:'a'.repeat(64),date:'2026-12-12T10:00:00.000Z',observedAt:'2026-12-12T11:00:00.000Z'};
 const native={...ranked,id:'b'.repeat(24),identity:'https://www.bbc.com/news/articles/fixture',sourceUrl:'https://www.bbc.com/news/articles/fixture',publisher:'BBC',contentHash:'b'.repeat(64)};
 const story={key:'story:'+'c'.repeat(64),basis:'shared-event',related:[{kind:'global',card:native}],sourceTotal:2,nextSourcesCursor:null,categories:['08000000'],nativeReading:{locale:'en',sourceId:native.id,revision:native.contentHash}};
 const item={kind:'global',key:story.key,category:null,card:ranked,story},page={language:'en',countryCode:'RO',filter:'all',epoch:'7'};
 const before=JSON.stringify(item);
 const projected=observedStoryProjection(item,page,browseContract);
 assert.equal(projected.key,item.key);assert.equal(projected.rankedId,ranked.id);
 assert.equal(projected.id,native.id);assert.equal(projected.apiStory,story.key);
 assert.equal(projected.domStory,story.key);assert.equal(projected.category,'08000000');
 assert.equal(projected.selectionIdentity.publisher,'dw');
 assert.deepEqual(projected.urls,[ranked.sourceUrl,native.sourceUrl]);
 assert.deepEqual(projected.sourceReceipts.map(source=>[source.id,source.epoch]),[[ranked.id,'7'],[native.id,'7']]);
 assert.equal(JSON.stringify(item),before);
 const displayed={key:item.key,id:native.id,domStory:story.key,category:'08000000',urls:[native.sourceUrl,ranked.sourceUrl]};
 assert.strictEqual(observedStoryMatch(displayed,[projected]).item,projected);
 for(const wrong of [
  {...displayed,id:ranked.id},{...displayed,id:'d'.repeat(24)},{...displayed,category:'other'},
  {...displayed,domStory:'story:'+'d'.repeat(64)},{...displayed,urls:[native.sourceUrl]},
  {...displayed,urls:[native.sourceUrl,'https://www.bbc.com/news/articles/other']},
 ]){
  assert.equal(observedStoryMatch(wrong,[projected]).item,null);
  assert.equal(observedStoryMatch(wrong,[projected],true).item,null);
 }
 assert.equal(observedStoryMatch({...displayed,key:'absent'},[projected]).code,'LIVE_DEFAULT_UNKNOWN_STORY');
 assert.equal(observedStoryMatch({...displayed,urls:[]},[projected]).code,'LIVE_DEFAULT_ORIGINAL_LINKS');
 // A new epoch may choose the former ranked report; the old visible projection
 // must still match its original evidence, not the latest source selection.
 const later=observedStoryProjection({...item,story:{...story,nativeReading:null}},{...page,epoch:'8'},browseContract);
 assert.equal(later.id,ranked.id);
 assert.strictEqual(observedStoryMatch(displayed,[later,projected],true).item,projected);
 assert.equal(observedStoryMatch(displayed,[later]).item,null);
 const mixed={...displayed,id:ranked.id,urls:[native.sourceUrl]};
 assert.equal(observedStoryMatch(mixed,[later,projected],true).item,null);
 const evidence=observedStoryMatch({...displayed,id:'d'.repeat(24)},[projected],true).mismatch;
 assert.equal(evidence.candidates[0].idMatches,false);assert.equal(evidence.candidates[0].linksMatch,true);
 assert.equal(JSON.stringify(evidence).includes('https://'),false);
 const singleton=observedStoryProjection({kind:'global',key:'article:'+ranked.id,category:null,card:ranked},page,browseContract);
 const singleMismatch=observedStoryMatch({key:singleton.key,id:singleton.id,domStory:'article:https://example.com/incorrect',category:singleton.category,urls:singleton.urls},[singleton]).mismatch;
 assert.equal(singleMismatch.displayedStoryKind,'original');assert.equal(singleMismatch.candidates[0].storyMatches,false);
 assert.equal(JSON.stringify(singleMismatch).includes('https://'),false);
});
