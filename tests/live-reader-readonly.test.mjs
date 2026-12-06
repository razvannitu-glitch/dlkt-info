
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultContinuationChain,installReadOnlyTranslationBoundary} from '../scripts/qa-live-reader.mjs';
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
