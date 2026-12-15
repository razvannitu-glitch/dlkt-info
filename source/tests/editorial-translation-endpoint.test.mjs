import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
import {AsyncLocalStorage} from 'node:async_hooks';
import {handleNewsTranslate} from '../.build/api/news-translate.js';
import {editorialTranslationUrl,EDITORIAL_TRANSLATION_MARKER,EDITORIAL_ORIGINAL_CONTENT_HEADER,EditorialTranslationError} from '../.build/src/iceo/editorial-translation-contracts.js';
import {NOW,fixture,success,deferred,until,original,providerReply} from './fixtures/editorial-translation.mjs';
import {createEditorialTranslationService} from '../.build/src/iceo/editorial-translation-service.js';
import {normalizeEditorialTranslationSource} from '../.build/src/iceo/editorial-translation.js';
import {createEditorialTranslationController} from '../.build/src/iceo/editorial-translation-browser.js';
import {editorialTranslationReaderContext} from '../.build/src/iceo/editorial-translation-reader.js';

class ResponseFixture extends EventEmitter {
 statusCode=0;headers={};body=null;writableEnded=false;destroyed=false;ends=0;
 setHeader(key,value){this.headers[key.toLowerCase()]=value;}
 end(body){assert.equal(this.destroyed,false,'Must not write to disconnected client');this.ends++;this.body=body;this.writableEnded=true;this.emit('close');}
}
function request(query,patch={}){
 const incoming=new PassThrough();incoming.method='POST';incoming.url=editorialTranslationUrl(query);
 incoming.headers={origin:'https://reader.example',host:'reader.example','x-dlkt-info-request':EDITORIAL_TRANSLATION_MARKER,
  'sec-fetch-site':'same-origin','sec-fetch-mode':'cors','sec-fetch-dest':'empty','content-length':'0',...patch};
 return incoming;
}
async function run(item,{headers={},method='POST',url,body,env=item.env,reader={async read(query){return success(query);}},observeFailure=()=>{},resolveOidcToken}={}){
 const incoming=request(item.query,headers),response=new ResponseFixture();incoming.method=method;if(url!==undefined)incoming.url=url;
 const pending=handleNewsTranslate(incoming,response,{environment:env,reader,now:()=>NOW,observeFailure,...(resolveOidcToken?{resolveOidcToken}:{})});incoming.end(body);await pending;
 incoming.destroy();return response;
}
test('endpoint accepts only exact same-origin empty POST identities with no-store output',async()=>{
 const item=await fixture();let calls=0;
 const response=await run(item,{reader:{async read(query,signal){calls++;assert.equal(signal.aborted,false);assert.deepEqual(query,item.query);return success(query);}}});
 assert.equal(response.statusCode,200);assert.equal(calls,1);assert.equal(response.headers['cache-control'],'private, no-store');
 assert.equal(response.headers['x-content-type-options'],'nosniff');assert.equal(response.headers['x-robots-tag'],'noindex, nofollow');
 assert.deepEqual(JSON.parse(response.body),success(item.query));assert.equal(response.ends,1);
});

test('disabled, foreign-origin, body-bearing and arbitrary URL/text requests cannot invoke the reader',async()=>{
 const item=await fixture(),reader={async read(){assert.fail('Rejected request cannot invoke reader');}};
 assert.equal((await run(item,{reader,env:{}})).statusCode,503);
 assert.equal((await run(item,{reader,method:'GET'})).statusCode,405);
 for(const headers of [{origin:'https://foreign.example'},{origin:['https://reader.example']},{host:'foreign.example'},
  {'x-dlkt-info-request':'wrong'},{'sec-fetch-site':'cross-site'},{'sec-fetch-mode':'navigate'},{'sec-fetch-dest':'document'},
  {'x-forwarded-host':'reader.example,foreign.example'}]){
  assert.equal((await run(item,{reader,headers})).statusCode,403,JSON.stringify(headers));
 }
 for(const headers of [{'content-length':'4'},{'content-length':'00'},{'transfer-encoding':'chunked'}])
  assert.equal((await run(item,{reader,headers,body:'text'})).statusCode,400);
 assert.equal((await run(item,{reader,headers:{'content-length':undefined},body:'hidden text'})).statusCode,400);
 for(const suffix of ['&text=secret','&url=https%3A%2F%2Fexample.com','&target=fr','#fragment'])
  assert.equal((await run(item,{reader,url:editorialTranslationUrl(item.query)+suffix})).statusCode,400);
});

test('typed failures have fixed safe status and retry metadata; provider details never escape',async()=>{
 const item=await fixture();
 for(const [code,status,retry] of [['TRANSLATION_PENDING',202,'3'],['TRANSLATION_RATE_LIMITED',429,'60'],['TRANSLATION_BUDGET_EXHAUSTED',429,undefined],
  ['TRANSLATION_NO_REVIEWED_GRANT',403,undefined],['TRANSLATION_RIGHTS_UNAVAILABLE',503,undefined],['TRANSLATION_SOURCE_UNAVAILABLE',503,undefined],['TRANSLATION_PROVIDER_TIMEOUT',503,undefined]]){
  const response=await run(item,{reader:{async read(){throw new EditorialTranslationError(code);}}});
  assert.equal(response.statusCode,status);assert.equal(response.headers['retry-after'],retry);assert.equal(JSON.parse(response.body).code,code);
 }
 const response=await run(item,{reader:{async read(){throw Error('private_api_key=must_not_escape');}}});
 assert.equal(response.statusCode,503);assert.equal(response.body.includes('must_not_escape'),false);
 const wrong=await run(item,{reader:{async read(query){return success({...query,revision:'a'.repeat(64)});}}});
 assert.equal(wrong.statusCode,503);assert.equal(JSON.parse(wrong.body).code,'TRANSLATION_OUTPUT_REJECTED');
});

test('response disconnect after POST body cancels before provider work even without request.aborted',async()=>{
 const item=await fixture(),incoming=request(item.query),response=new ResponseFixture();let calls=0;
 const work=handleNewsTranslate(incoming,response,{environment:item.env,now:()=>NOW,reader:{async read(query){calls++;return success(query);}}});
 incoming.end();response.destroyed=true;response.emit('close');await work;incoming.destroy();
 assert.equal(calls,0);assert.equal(response.ends,0);assert.equal(incoming.listenerCount('aborted'),0);assert.equal(response.listenerCount('close'),0);
});

test('response disconnect during work propagates AbortSignal and late output cannot be written',async()=>{
 const item=await fixture(),incoming=request(item.query),response=new ResponseFixture(),hold=deferred();let signal;
 const work=handleNewsTranslate(incoming,response,{environment:item.env,now:()=>NOW,reader:{async read(query,received){signal=received;await hold.promise;return success(query);}}});
 incoming.end();await until(()=>signal!==undefined);assert.equal(signal.aborted,false);
 response.destroyed=true;response.emit('close');assert.equal(signal.aborted,true);
 hold.resolve();await work;incoming.destroy();assert.equal(response.ends,0);assert.equal(response.listenerCount('close'),0);
});

test('an unfinished POST body times out without entering the reader and releases event listeners',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const item=await fixture(),incoming=request(item.query),response=new ResponseFixture();let calls=0;
 const pending=handleNewsTranslate(incoming,response,{environment:item.env,now:()=>NOW,reader:{async read(query){calls++;return success(query);}}});
 t.mock.timers.tick(1000);await pending;incoming.destroy();
 assert.equal(response.statusCode,400);assert.equal(calls,0);
 for(const name of ['data','end','error','aborted'])assert.equal(incoming.listenerCount(name),0,name);
 assert.equal(response.listenerCount('close'),0);
});

test('503 diagnostics distinguish configuration reader initialization read and reply failures without changing public results',async()=>{
 const item=await fixture();
 for(const [patch,phase,code]of [
  [{env:{}},'endpoint-configuration','TRANSLATION_DISABLED'],
  [{reader:null},'endpoint-reader-creation','TRANSLATION_DISABLED'],
  [{reader:{async read(){throw new EditorialTranslationError('TRANSLATION_RIGHTS_UNAVAILABLE');}}},'endpoint-read','TRANSLATION_RIGHTS_UNAVAILABLE'],
  [{reader:{async read(query){return success({...query,revision:'a'.repeat(64)});}}},'endpoint-reply','TRANSLATION_OUTPUT_REJECTED'],
 ]){
  const failures=[],response=await run(item,{...patch,observeFailure:failure=>failures.push(failure)});
  assert.equal(response.statusCode,503);assert.equal(JSON.parse(response.body).code,code);assert.deepEqual(failures,[{phase,code}]);
  const withBrokenSink=await run(item,{...patch,observeFailure(){throw Error('sink unavailable');}});
  assert.equal(withBrokenSink.statusCode,response.statusCode);assert.deepEqual(withBrokenSink.headers,response.headers);assert.equal(withBrokenSink.body,response.body);
 }
 const failures=[];assert.equal((await run(item,{observeFailure:failure=>failures.push(failure)})).statusCode,200);assert.deepEqual(failures,[]);
});
test('raw exception fields and a forged typed error code cannot enter diagnostic serialization',async()=>{
 const item=await fixture(),secret='private_api_key=fixture-secret https://private.example/source original text';let serialized=0;
 const raw=Object.assign(Error(secret),{headers:{authorization:secret},cause:{body:secret},toJSON(){serialized++;throw Error('RAW_ERROR_SERIALIZED');}});
 const forged=new EditorialTranslationError('TRANSLATION_PROVIDER_UNAVAILABLE');forged.code='UNRECOGNIZED_CODE';forged.message=secret;forged.toJSON=raw.toJSON;
 for(const error of [raw,forged]){
  const failures=[],response=await run(item,{reader:{async read(){throw error;}},observeFailure:failure=>failures.push(JSON.stringify(failure))});
  assert.equal(response.statusCode,503);assert.deepEqual(failures,[JSON.stringify({phase:'endpoint-read',code:'TRANSLATION_STORAGE_UNAVAILABLE'})]);
  assert.equal(response.body.includes(secret),false);
 }
 assert.equal(serialized,0);
});
test('the production diagnostic sink emits only a fixed event and normalized structured fields',async t=>{
 const item=await fixture(),incoming=request(item.query),response=new ResponseFixture(),logged=[];
 t.mock.method(console,'warn',(...args)=>logged.push(args));
 const pending=handleNewsTranslate(incoming,response,{environment:item.env,now:()=>NOW,reader:{async read(){throw Error('private_api_key=fixture-secret');}}});
 incoming.end();await pending;incoming.destroy();
 assert.equal(response.statusCode,503);
 assert.deepEqual(logged,[['DLKT_INFO_TRANSLATION_FAILURE',{phase:'endpoint-read',code:'TRANSLATION_STORAGE_UNAVAILABLE'}]]);
});

test('runtime OIDC identity enables a request without a build token and never mutates the shared environment',async()=>{
 const item=await fixture(),env=Object.freeze({...item.env,DLKT_INFO_TRANSLATION_STORE_ID:'store_fixture_runtime',
  DLKT_INFO_TRANSLATION_BLOB_TOKEN:undefined,VERCEL_OIDC_TOKEN:undefined}),before={...env},globalBefore=process.env.VERCEL_OIDC_TOKEN;
 let resolutions=0,reads=0;
 const resolveOidcToken=()=>{resolutions++;return 'runtime_fixture_identity_'+resolutions;};
 const reader={async read(query){reads++;return success(query);}};
 const responses=await Promise.all([run(item,{env,reader,resolveOidcToken}),run(item,{env,reader,resolveOidcToken})]);
 assert.deepEqual(responses.map(response=>response.statusCode),[200,200]);assert.equal(resolutions,2);assert.equal(reads,2);
 assert.deepEqual(env,before);assert.equal(process.env.VERCEL_OIDC_TOKEN,globalBefore);
 const stale=Object.freeze({...env,VERCEL_OIDC_TOKEN:'old'});
 assert.equal((await run(item,{env:stale,reader,resolveOidcToken})).statusCode,200);assert.equal(resolutions,3);
 assert.equal(stale.VERCEL_OIDC_TOKEN,'old');
});

test('missing or malformed runtime identity stays disabled and rejected requests never enter storage or provider work',async()=>{
 const item=await fixture(),env=Object.freeze({...item.env,DLKT_INFO_TRANSLATION_STORE_ID:'store_fixture_runtime',
  DLKT_INFO_TRANSLATION_BLOB_TOKEN:undefined,VERCEL_OIDC_TOKEN:'old_build_identity_must_not_survive'});
 const reader={async read(){assert.fail('Unauthenticated request cannot enter reader storage or provider work');}};
 for(const resolveOidcToken of [()=>undefined,()=>'',()=>'bad identity',()=>{throw Error('private runtime credential must not escape');}]){
  const failures=[],response=await run(item,{env,reader,resolveOidcToken,observeFailure:failure=>failures.push(failure)});
  assert.equal(response.statusCode,503);assert.equal(JSON.parse(response.body).code,'TRANSLATION_DISABLED');
  assert.deepEqual(failures,[{phase:'endpoint-configuration',code:'TRANSLATION_DISABLED'}]);
 }
 let resolutions=0;
 const resolveOidcToken=()=>{resolutions++;return 'runtime_fixture_valid_identity';};
 assert.equal((await run(item,{env:{...env,DLKT_INFO_TRANSLATION_ENABLED:'0'},reader,resolveOidcToken})).statusCode,503);
 assert.equal((await run(item,{env,reader,resolveOidcToken,method:'GET'})).statusCode,405);
 assert.equal(resolutions,0);
 assert.equal((await run(item,{env,reader,resolveOidcToken,headers:{origin:'https://foreign.example'}})).statusCode,403);
 assert.equal((await run(item,{env,reader,resolveOidcToken,headers:{'content-length':'4'},body:'text'})).statusCode,400);
 assert.equal(resolutions,2);
});

test('the installed Vercel helper uses platform request context and does not reuse a prior identity or an HTTP header',async t=>{
 const item=await fixture(),env=Object.freeze({...item.env,DLKT_INFO_TRANSLATION_STORE_ID:'store_fixture_runtime',
  DLKT_INFO_TRANSLATION_BLOB_TOKEN:undefined,VERCEL_OIDC_TOKEN:undefined});
 const context=new AsyncLocalStorage(),key=Symbol.for('@vercel/request-context'),previous=Object.getOwnPropertyDescriptor(globalThis,key);
 const globalBefore=process.env.VERCEL_OIDC_TOKEN;
 Object.defineProperty(globalThis,key,{configurable:true,value:{get:()=>context.getStore()}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key];});
 let reads=0;
 const reader={async read(query){reads++;return success(query);}};
 const accepted=await context.run({headers:{'x-vercel-oidc-token':'platform_context_fixture_identity'}},()=>run(item,{env,reader}));
 assert.equal(accepted.statusCode,200);assert.equal(reads,1);
 const rejected=await context.run({headers:{'x-vercel-oidc-token':''}},()=>run(item,{env,reader,headers:{'x-vercel-oidc-token':'untrusted_http_header_fixture_identity'}}));
 assert.equal(rejected.statusCode,503);assert.equal(JSON.parse(rejected.body).code,'TRANSLATION_DISABLED');assert.equal(reads,1);
 assert.equal(env.VERCEL_OIDC_TOKEN,undefined);assert.equal(process.env.VERCEL_OIDC_TOKEN,globalBefore);
});


test('P0 public reader reuses the authorized cache only for the exact local article content under the same feed revision',async()=>{
 const item=await fixture({kind:'local',originalPatch:{summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'},grantPatch:{fields:['title','summary']}});
 const captured=normalizeEditorialTranslationSource(item.source,NOW);
 const changed=original('local',{summary:'Autoritățile locale au prezentat un program diferit pentru modernizarea serviciilor de transport public.'});
 const modified=normalizeEditorialTranslationSource(changed,NOW);
 assert.ok(captured);assert.ok(modified);assert.equal(captured.revision,modified.revision);assert.notEqual(captured.contentHash,modified.contentHash);
 let providerCalls=0;
 const provider={async translate(request){providerCalls++;return providerReply(request,{
  title:'Bucharest metro operator has announced the schedule for the public transport route.',
  summary:'Local residents will receive additional public transport services under the new investment programme.'});}};
 const service=createEditorialTranslationService(item.env,{corpus:item.corpus,storage:item.storage,now:item.clock,provider,observeFailure:()=>{}});
 assert.ok(service);
 const first=await service.read(item.query);
 const prepared=await service.readPrepared(item.query,undefined,captured.contentHash);assert.ok(prepared);
 const seen=[];
 const controller=createEditorialTranslationController({enabled:true,now:item.clock,fetcher:async(url,options)=>{
  seen.push({url,headers:options.headers});
  assert.equal(Object.hasOwn(options,'body'),false);
  assert.equal(url.includes(item.source.card.news.title),false);
  const response=await run(item,{url,headers:options.headers,reader:service});
  return new Response(response.body,{status:response.statusCode,headers:response.headers});
 }});
 controller.setContext(editorialTranslationReaderContext(item.source,item.query.epoch,item.query.targetLanguage));
 await controller.load();
 assert.equal(controller.state.status,'ready');assert.deepEqual(controller.state.reply,first);
 assert.equal(seen[0].headers[EDITORIAL_ORIGINAL_CONTENT_HEADER],captured.contentHash);
 controller.setContext(editorialTranslationReaderContext(changed,item.query.epoch,item.query.targetLanguage));
 await controller.load();
 assert.equal(controller.state.status,'unavailable');assert.equal(controller.state.reply.code,'TRANSLATION_SOURCE_UNAVAILABLE');
 assert.equal(seen[1].headers[EDITORIAL_ORIGINAL_CONTENT_HEADER],modified.contentHash);
 assert.equal(providerCalls,1);assert.equal((await item.budget()).charges.length,1);assert.equal(seen.length,2);
 controller.dispose();
});

test('P0 content binding accepts only one SHA-256 header; legacy POST remains compatible',async()=>{
 const item=await fixture();let seen=[];
 const reader={async read(query,signal,hash){seen.push(hash);return success(query);}};
 for(const value of ['invalid','a'.repeat(63),['a'.repeat(64)],'a'.repeat(64)+','+'b'.repeat(64)]){
  assert.equal((await run(item,{headers:{[EDITORIAL_ORIGINAL_CONTENT_HEADER]:value},reader})).statusCode,400);
 }
 assert.equal(seen.length,0);
 assert.equal((await run(item,{reader})).statusCode,200);
 assert.equal((await run(item,{headers:{[EDITORIAL_ORIGINAL_CONTENT_HEADER]:item.query.revision},reader})).statusCode,200);
 assert.deepEqual(seen,[undefined,item.query.revision]);
});
