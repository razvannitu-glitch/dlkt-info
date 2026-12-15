import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as contract from '../source/public/news-page-contracts.js';
import {NEWS_CATEGORIES} from '../source/public/news-taxonomy.js';

const moduleUrl=new URL(process.env.DLKT_RECOVERY_QA_MODULE??'../scripts/qa-live-reader.mjs',import.meta.url);
const qa=await import(moduleUrl.href),source=readFileSync(moduleUrl,'utf8');
const origin='https://www.dlkt.info',start=100_000;
const context={language:'en',cityId:null,countryCode:'US',filter:'all',sourceScope:'all',period:'recent',day:null};
const query={lang:'en',country:'US',category:'all',sourceScope:'all',period:'recent',lease:'page2',readingFields:'3'};
const iso=n=>new Date(n).toISOString();
function page(from,to){
 const entries=Array.from({length:to-from},(_,i)=>({position:from+i,editionPosition:from+i,key:'article:'+(from+i),
  outcome:'delivered',itemKey:'article:'+(from+i)}));
 return {epoch:'12',revision:8,startedAt:iso(start),expiresAt:iso(start+3_600_000),context,
  positionLease:true,pageScopedLease:true,total:60,articleTotal:60,nextCursor:to===60?null:'cursor-'+to,
  items:entries.map(row=>({key:row.key})),resolution:{version:'dlkt-news-resolution-1',from,to,checkedAt:iso(start+40_000),entries}};
}
function response(cursor,value,at=start){
 const q={...query,...(cursor===null?{}:{cursor})};
 return {kind:'news',method:'GET',uniqueQuery:true,query:q,requestUrl:origin+'/api/news-page?'+new URLSearchParams(q),
  status:200,canceled:false,error:null,dispatchedAt:at,observedAt:at+1,responseAt:at+100,completedAt:at+101,failedAt:null,page:value};
}
function pair({cursor='cursor-20',delay=30,reason='unavailable'}={}){
 const failed=response(cursor,null),head=cursor===null;
 Object.assign(failed,{status:503,responseAt:start+8000,completedAt:start+8001,
  transientFailure:'NEWS_CORPUS_UNAVAILABLE',responseMetadata:{retryAfterSeconds:delay,vercelRequestId:'pdx1::fra1::request-542'}});
 const witness={reason,delayMs:delay*1000,failedAt:start+8002,phase:'recovered',requestNumber:1,actionStartedAt:start};
 if(reason==='initial-timeout'){
  Object.assign(failed,{status:null,responseAt:null,completedAt:null,failedAt:start+12_001,canceled:true,error:'canceled',transientFailure:undefined,responseMetadata:null});
  Object.assign(witness,{delayMs:1000,failedAt:start+12_000});
 }
 const success=response(cursor,page(head?0:20,head?20:40),witness.failedAt+witness.delayMs);
 return {failed,success,witness,previous:page(0,20)};
}
function socket(){
 const listeners=new Set();
 return {addEventListener(_type,listener){listeners.add(listener);},removeEventListener(_type,listener){listeners.delete(listener);},
  emit(method,params){for(const listener of listeners)listener({data:JSON.stringify({method,params})});}};
}
async function observed503(body,{status=503,mime='application/json',headers={}}={}){
 const ws=socket(),calls=[];
 const traffic=qa.observeBrowseTraffic(ws,async(method,params)=>{
  calls.push({method,params});assert.equal(method,'Network.getResponseBody');return {body,base64Encoded:false};
 },contract,()=>false);
 const batch=traffic.next(),requestId='failure',url=origin+'/api/news-page?'+new URLSearchParams({...query,cursor:'private-signed-cursor'});
 ws.emit('Network.requestWillBeSent',{requestId,wallTime:start/1000,timestamp:10,request:{url,method:'GET'}});
 ws.emit('Network.responseReceived',{requestId,timestamp:18,response:{status,mimeType:mime,headers:{'retry-after':'30','x-vercel-id':'pdx1::fra1::failure',...headers}}});
 ws.emit('Network.loadingFinished',{requestId,timestamp:18.001,encodedDataLength:body.length});
 await traffic.settle();const entry=traffic.entries(batch)[0];traffic.close();return {entry,calls};
}

test('the actual traffic observer independently validates only the bounded 503 error and retains no response text',async()=>{
 const {entry,calls}=await observed503('{"error":"NEWS_CORPUS_UNAVAILABLE"}',{headers:{'set-cookie':'private-session',authorization:'private-token'}});
 assert.equal(calls.length,1);assert.equal(entry.transientFailure,'NEWS_CORPUS_UNAVAILABLE');
 assert.equal(entry.method,'GET');assert.equal(entry.uniqueQuery,true);assert.equal(entry.error,null);assert.equal(entry.page,null);
 const safe=qa.browseRequestEvidence(entry);assert.equal(safe.responseErrorCode,'NEWS_CORPUS_UNAVAILABLE');
 assert.ok(!JSON.stringify(safe).includes('private-'));assert.equal(safe.completedAt,start+8001);
});

test('HTML, oversized, ambiguous and other 503 bodies do not establish transient recovery',async()=>{
 for(const [body,options]of [
  ['<html>unavailable</html>',{mime:'text/html'}],['{"error":"OTHER"}',{}],
  ['{"error":"NEWS_CORPUS_UNAVAILABLE","private":"not-reportable"}',{}],
  ['["NEWS_CORPUS_UNAVAILABLE"]',{}],['x'.repeat(1025),{}],['not-json',{}],
 ]){
  const {entry}=await observed503(body,options);assert.equal(entry.transientFailure,undefined);assert.ok(entry.error);
  assert.ok(!JSON.stringify(qa.browseRequestEvidence(entry)).includes('not-reportable'));
 }
 for(const status of [400,401,403,409,410,429,500])assert.equal((await observed503('{"error":"NEWS_CORPUS_UNAVAILABLE"}',{status})).calls.length,0);
});

test('the runtime witness has the exact six-field shape and cannot carry a cursor, URL or invented timeout',()=>{
 const {witness}=pair();assert.deepEqual(qa.readDefaultRecoveryWitness(JSON.stringify(witness)),witness);
 for(const changed of [null,'{',JSON.stringify({...witness,url:'private'}),{...witness,requestNumber:3},
  {...witness,delayMs:30001},{...witness,delayMs:1500},{...witness,phase:'success'},
  {...witness,reason:'initial-timeout',delayMs:1000,requestNumber:2},
  {...witness,reason:'initial-timeout',delayMs:0},{...witness,actionStartedAt:witness.failedAt+1},'x'.repeat(513)])assert.equal(qa.readDefaultRecoveryWitness(changed),null);
});

test('one 503 followed after Retry-After by a fully validated same-cursor page recovers the existing position chain',()=>{
 const {failed,success,witness,previous}=pair();
 const chain=qa.defaultContinuationChain([failed,success],previous,context,witness);
 assert.equal(chain.page,success.page);assert.equal(chain.recovery,null);assert.equal(chain.transientRecovery.failed,failed);
 assert.equal(chain.transientRecovery.accepted,success);assert.equal(chain.page.resolution.from,20);
 const evidence=qa.defaultRecoveryEvidence(chain.transientRecovery);
 assert.equal(evidence.reason,'unavailable');assert.equal(evidence.delayMs,30000);
 assert.deepEqual(evidence.requests.map(entry=>entry.status),[503,200]);
 assert.deepEqual(evidence.requests.map(entry=>entry.hasCursor),[true,true]);
 assert.equal(evidence.requests[0].responseMetadata.vercelRequestId,'pdx1::fra1::request-542');
 assert.ok(!JSON.stringify(evidence).includes('cursor-20'));assert.ok(!JSON.stringify(evidence).includes('/api/news-page'));
 assert.equal(qa.defaultReaderVolume(990,40).status,'SCROLL_UNVERIFIED');
});

test('a second scanned request can recover within the unchanged total of three GETs',()=>{
 const first=response('cursor-20',page(20,40)),{failed,success,witness,previous}=pair({cursor:'cursor-40',delay:1});
 failed.dispatchedAt=start+3000;success.page=page(40,60);witness.requestNumber=2;
 const chain=qa.defaultContinuationChain([first,failed,success],previous,context,witness);
 assert.equal(chain.page.resolution.to,60);assert.equal(chain.transientRecovery.requests.length,2);
 assert.throws(()=>qa.defaultContinuationChain([first,failed,success,response('cursor-60',page(60,80))],previous,context,witness),/REQUEST_BUDGET/);
});

test('source expiry in transit may consume the third GET without turning its rejected body into an accepted page',()=>{
 const {failed,success,witness,previous}=pair({delay:1}),expired={...success,page:null,error:'LIVE_BROWSE_PAGE_INVALID',
  query:{...success.query},validationFailure:{positionLease:true,expiredAtBodyCompletion:true,validImmediatelyBeforeDeliveryExpiry:true,deliveryExpiresAt:success.completedAt}};
 const final={...success,dispatchedAt:success.completedAt+1,responseAt:success.completedAt+10,completedAt:success.completedAt+11};
 const chain=qa.defaultContinuationChain([failed,expired,final],previous,context,witness);
 assert.equal(chain.page,final.page);assert.deepEqual(chain.retried,[expired]);
 assert.deepEqual(qa.defaultRecoveryEvidence(chain.transientRecovery).requests.map(entry=>entry.status),[503,200,200]);
 assert.equal(qa.defaultRecoveryEvidence(chain.transientRecovery).requests[1].page,null);
});

test('wrong requests, early dispatch, false witness, another 503 and invalid 200 remain failing actions',()=>{
 const mutations=[
  f=>{f.witness=null;},f=>{f.witness.phase='waiting';},f=>{f.witness.phase='failed';},f=>{f.witness.phase='canceled';},
  f=>{f.failed.transientFailure=undefined;},f=>{f.failed.responseMetadata.retryAfterSeconds=31;},
  f=>{f.failed.responseMetadata.retryAfterSeconds=null;},f=>{f.failed.status=500;},f=>{f.failed.canceled=true;f.failed.error='canceled';},
  f=>{f.success.method='POST';},f=>{f.success.uniqueQuery=false;},f=>{f.success.requestUrl+='&renew=1';},
  f=>{f.success.query.cursor='other';},f=>{f.success.query.lang='ro';},
  f=>{f.success.dispatchedAt-=2;},f=>{f.success.completedAt=start+54_002;},
  f=>{f.success.status=503;f.success.page=null;},f=>{f.success.error='LIVE_BROWSE_PAGE_INVALID';f.success.page=null;},
  f=>{f.success.page.startedAt=iso(start+1);},f=>{f.success.page.resolution.from=21;},
 ];
 for(const mutate of mutations){const fixture=pair();mutate(fixture);assert.throws(()=>qa.defaultContinuationChain([fixture.failed,fixture.success],fixture.previous,context,fixture.witness),/LIVE_DEFAULT_/);}
 const f=pair();assert.throws(()=>qa.defaultContinuationChain([f.failed],f.previous,context,f.witness),/LIVE_DEFAULT_/);
});

test('the final HTTP gate exempts only a specifically matched recovered failure',()=>{
 const {failed,success,witness,previous}=pair();
 assert.throws(()=>qa.assertDefaultRequestResult(failed),/UNPROVED_TRANSIENT/);
 assert.throws(()=>qa.assertDefaultRequestResult({...failed,canceled:true,error:'canceled'}),/UNPROVED_TRANSIENT/);
 const accepted=qa.defaultContinuationChain([failed,success],previous,context,witness).transientRecovery;
 assert.doesNotThrow(()=>qa.assertDefaultRequestResult(failed,new Set(),new Set([accepted.failed])));
 assert.throws(()=>qa.assertDefaultRequestResult({...failed}),/UNPROVED_TRANSIENT/);
});

test('initial 503 and own first-request header timeout require exact matched recovery evidence',()=>{
 for(const reason of ['unavailable','initial-timeout']){
  const {failed,success,witness}=pair({cursor:null,reason});
  const matched=qa.matchedDefaultRecovery([failed,success],witness,true);assert.equal(matched.accepted,success);
  assert.equal(qa.matchedDefaultRecovery([failed,success],null,true),null);
  assert.equal(qa.matchedDefaultRecovery([failed,success],{...witness,phase:'canceled'},true),null);
  if(reason==='initial-timeout'){
   assert.equal(qa.matchedDefaultRecovery([failed,success],witness,false),null);
   for(const change of [{failedAt:start+6000},{responseAt:start+100},{status:200},{error:'LIVE_BROWSE_TRANSPORT_FAILED'}])
    assert.equal(qa.matchedDefaultRecovery([{...failed,...change},success],witness,true),null);
   assert.equal(qa.matchedDefaultRecovery([failed,success],{...witness,requestNumber:2},true),null);
  }
 }
});

test('one witnessed extension has a fixed 54s action limit and the existing 6s render allowance',()=>{
 const {failed,witness}=pair();const base={at:start+18000,recovery:null};
 const extended=qa.defaultRecoveryDeadline(base,[failed],{...witness,phase:'waiting'});
 assert.equal(extended.at,start+60000);assert.equal(extended.recovery.clientActionLimitMs,54000);assert.equal(extended.recovery.renderAllowanceMs,6000);
 assert.equal(qa.defaultRecoveryDeadline(extended,[failed],{...witness,failedAt:start+9000}),extended);
 assert.equal(qa.defaultRecoveryDeadline(base,[failed],null),base);
 assert.equal(qa.defaultRecoveryDeadline(base,[{...failed,transientFailure:undefined}],witness),base);
 assert.equal(qa.defaultRecoveryDeadline(base,[failed],{...witness,phase:'failed'}),base);
 const timeout=pair({cursor:null,reason:'initial-timeout'});
 assert.equal(qa.defaultRecoveryDeadline(base,[timeout.failed],{...timeout.witness,phase:'waiting'},true).at,start+60000);
});

test('an own initial deadline is measured from the action start, preserving real pre-dispatch work',()=>{
 const f=pair({cursor:null,reason:'initial-timeout'});
 f.failed.dispatchedAt+=250;f.failed.observedAt=f.failed.dispatchedAt+1;
 const proof=qa.matchedDefaultRecovery([f.failed,f.success],f.witness,true);
 assert.ok(proof);assert.equal(proof.failed.failedAt-proof.failed.dispatchedAt,11751);
 assert.equal(proof.witness.failedAt-proof.witness.actionStartedAt,12000);
 assert.equal(qa.defaultRecoveryEvidence(proof).requests[0].dispatchedAt,start+250);
 assert.equal(qa.matchedDefaultRecovery([f.failed,f.success],{...f.witness,actionStartedAt:start+1000},true),null);
 assert.equal(qa.matchedDefaultRecovery([f.failed,f.success],{...f.witness,requestNumber:2},true),null);
});

test('initial recovery cannot hide earlier GETs from the same action or an unknown request clock',()=>{
 for(const reason of ['unavailable','initial-timeout']){
  const f=pair({cursor:null,reason}),base={at:start+18000,recovery:null};
  const earlier=[response(null,page(0,20),start),response(null,page(0,20),start+1000)];
  assert.equal(qa.matchedDefaultRecovery([...earlier,f.failed,f.success],f.witness,true),null);
  assert.equal(qa.defaultRecoveryDeadline(base,[...earlier,f.failed],{...f.witness,phase:'waiting'},true),base);
  const old=earlier.map((entry,index)=>({...entry,dispatchedAt:start-5000+index*1000}));
  assert.equal(qa.matchedDefaultRecovery([...old,f.failed,f.success],f.witness,true).accepted,f.success);
  assert.equal(qa.matchedDefaultRecovery([{...old[0],dispatchedAt:null},f.failed,f.success],f.witness,true),null);
 }
});

test('the actual initial-page wait survives a proved cooldown and keeps ordinary failures at the original deadline',async()=>{
 const from=source.indexOf('async function waitForEdition('),to=source.indexOf('/** Scroll offsets',from);
 assert.ok(from>0&&to>from);
 for(const recovered of [true,false]){
  const f=pair({cursor:null});let now=start;
  const state=()=>({ready:'complete',cards:recovered&&now>=start+58000?20:0,sourceLinks:recovered&&now>=start+58000?20:0,
   busy:now>=start+58000?'false':'true',recovery:recovered&&now>=f.witness.failedAt?{...f.witness,phase:now>=start+58000?'recovered':'waiting'}:null});
  const env={Date:{now:()=>now},MAX_WAIT_MS:18000,PROBE:'fixture',evaluate:async()=>state(),pause:async ms=>{now+=ms;},
   defaultRecoveryDeadline:qa.defaultRecoveryDeadline};
  runInNewContext(source.slice(from,to)+'\nthis.wait=waitForEdition;',env);
  const traffic={settle:async()=>{},entries:()=>now>=f.failed.completedAt?[f.failed]:[]};
  const result=await env.wait(null,traffic,1);
  assert.equal(result.cards,recovered?20:0);assert.ok(now<=start+(recovered?60000:18000));
 }
});

test('the actual successful 200 still needs the public page validator at browser body completion',async()=>{
 const ws=socket(),base=start,counts=Object.fromEntries(['other',...NEWS_CATEGORIES.map(c=>c.id)].map(key=>[key,0]));
 const valid={version:contract.NEWS_PAGE_VERSION,epoch:'1',revision:1,generatedAt:iso(base),startedAt:iso(base),expiresAt:iso(base+60000),
  language:'en',cityId:null,countryCode:null,coverage:{national:0,local:0,international:0},period:'recent',day:null,filter:'all',items:[],total:0,articleTotal:0,filteredTotal:0,counts,nextCursor:null};
 let body=valid;
 const traffic=qa.observeBrowseTraffic(ws,async()=>({body:JSON.stringify(body),base64Encoded:false}),contract,()=>false);
 for(const [id,mutation]of [['valid',{}],['invalid',{total:1}],['expired',{expiresAt:iso(base+20)}]]){
  body={...valid,...mutation};const batch=traffic.next();
  ws.emit('Network.requestWillBeSent',{requestId:id,wallTime:base/1000,timestamp:10,request:{url:origin+'/api/news-page?lang=en',method:'GET'}});
  ws.emit('Network.responseReceived',{requestId:id,timestamp:10.05,response:{status:200,mimeType:'application/json'}});
  ws.emit('Network.loadingFinished',{requestId:id,timestamp:10.1,encodedDataLength:1000});await traffic.settle();
  assert.equal(Boolean(traffic.entries(batch)[0].page),id==='valid');
 }
 traffic.close();
});
