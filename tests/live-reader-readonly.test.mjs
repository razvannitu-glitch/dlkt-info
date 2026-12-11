
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {checkDailyHome,defaultPrefixDifference,assertDefaultDiscoveries,checkedOfficialRelease,defaultContinuationChain,installReadOnlyTranslationBoundary,verifyProducerManifest} from '../scripts/qa-live-reader.mjs';
import {defaultReaderVolume,defaultDuplicateOnlyScan,assertReadableHeadline,nativeGestureProgress} from '../scripts/qa-live-reader.mjs';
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
    {urlPattern:URL,requestStage:'Request'},{urlPattern:URL+'\\?*',requestStage:'Request'},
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
  assert.equal(calls.filter(call=>call.method==='Fetch.continueRequest').length,cases.length);
  assert.ok(!calls.some(call=>call.method==='Fetch.fulfillRequest'));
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
 assert.equal(checkDailyHome(state,entry).stories,2);
 assert.throws(()=>checkDailyHome({...state,period:'recent'},entry));
 assert.throws(()=>checkDailyHome({...state,stream:[...state.stream].reverse()},entry),/DAILY_HOME_STORY_ORDER/);
 const collision=structuredClone(entry);collision.page.items[1].selectionIdentity.publisher='also-cited';
 assert.throws(()=>checkDailyHome(state,collision),/DAILY_HOME_REPEATED_publisher/);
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
 // Official 390px run 48880582128, attempt 2, continuation 4:
 // observed geometry, with controlled counters for the regression.
 // The expected cursor returned HTTP 200; the same anchor moved 363px upward
 // while the document offset decreased by 65px as preceding content shrank.
 const before={top:-38.5,scroll:40175,documentY:40136.5};
 const after={top:-401.9375,scroll:40110,documentY:39708.0625};
 const anchor={key:'article:observed',sameNode:true,before};
 const start={scroll:40175,reset:false,trusted:305,positiveScrolls:336,anchor:{...anchor,after:before}};
 const end={scroll:40110,reset:false,near:true,trusted:317,positiveScrolls:348,anchor:{...anchor,after}};
 assert.equal(nativeGestureProgress(start,end,true),'anchor-compensated');
 assert.equal(nativeGestureProgress(start,{...end,scroll:start.scroll+364},false),'document');
 assert.equal(nativeGestureProgress(start,end,false),null,'no proof of the expected request');
 for(const change of [{near:false},{reset:true},{trusted:start.trusted},{positiveScrolls:start.positiveScrolls},
  {anchor:null},{anchor:{...end.anchor,sameNode:false}},{anchor:{...end.anchor,key:'article:replaced'}},
  {anchor:{...end.anchor,before:{...before,scroll:40100}}},
  {anchor:{...end.anchor,after:{top:-20,scroll:40110,documentY:40090}}},
  {anchor:{...end.anchor,after:{...after,documentY:40000}}}]){
  assert.equal(nativeGestureProgress(start,{...end,...change},true),null);
 }
 const noMove={...start,near:true,anchor:{...anchor,after:before}};
 assert.equal(nativeGestureProgress(start,noMove,true),null);
});
