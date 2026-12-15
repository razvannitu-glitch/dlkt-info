import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AsyncLocalStorage} from 'node:async_hooks';
import {runInNewContext} from 'node:vm';
import {getVercelOidcTokenSync} from '@vercel/oidc';
import {createEditorialTranslationService,scheduledReadingEnabled} from '../.build/src/iceo/editorial-translation-service.js';
import {readEditorialTranslationConfiguration} from '../.build/src/iceo/editorial-translation-configuration.js';
import {environment,NOW} from './fixtures/editorial-translation.mjs';

// Execute the actual production composition, replacing only I/O and the outer
// refresh service. This keeps the private singleton private and catches the
// missing per-invocation identity in the scheduler, not just an API helper.
const compiled=await readFile(new URL('../.build/src/iceo/daily-cache.js',import.meta.url),'utf8');
const start=compiled.indexOf('let shared;'),end=compiled.indexOf('export const publicIceoRead',start);
assert.ok(start>=0&&end>start);assert.equal(compiled.indexOf('function service()'),compiled.lastIndexOf('function service()'));
const composition=compiled.slice(start,end)+'\nservice();';

function fixtureEnvironment(patch={}){
 return Object.freeze(environment({DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1',
  DLKT_INFO_TRANSLATION_STORE_ID:'store_scheduled_fixture',DLKT_INFO_TRANSLATION_BLOB_TOKEN:undefined,
  VERCEL_OIDC_TOKEN:undefined,...patch}));
}
function platformContext(t){
 const context=new AsyncLocalStorage(),key=Symbol.for('@vercel/request-context'),previous=Object.getOwnPropertyDescriptor(globalThis,key);
 let resolutions=0;
 Object.defineProperty(globalThis,key,{configurable:true,value:{get(){resolutions++;return context.getStore();}}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key];});
 return {run:(token,work)=>context.run({headers:{'x-vercel-oidc-token':token}},work),absent:work=>context.run(undefined,work),resolutions:()=>resolutions};
}
function productionPreparation(env){
 const configurations=[],invocations=[];let creations=0,io=0;
 const unexpected=()=>{io++;throw Error('Network and provider activity are forbidden in this fixture');};
 const corpus=Object.freeze({read:unexpected,lookup:unexpected,stage:unexpected});
 const service=runInNewContext(composition,{
  process:{env},Date,CONTINUOUS_REFRESH_DEADLINE_MS:45000,getVercelOidcTokenSync,scheduledReadingEnabled,
  createRefreshLedger:()=>Object.freeze({}),createNewsCorpusStore:()=>corpus,publicEditorialCollection:unexpected,
  VercelDailyCacheStore:class {},
  ContinuousSnapshotService:class {constructor(_ledger,_collect,_cache,_clock,_deadline,_corpus,prepare){assert.equal(_corpus,corpus);this.prepare=prepare;}},
  createEditorialTranslationService(current,dependencies){
   creations++;assert.equal(dependencies.corpus,corpus);
   const configuration=readEditorialTranslationConfiguration(current);configurations.push(configuration);
   // The real factory must accept the request identity before the scheduled
   // entry is substituted. Constructing it performs no registry or provider I/O.
   const reader=createEditorialTranslationService(current,{...dependencies,
    storage:{read:unexpected,create:unexpected,compareAndSwap:unexpected},provider:{translate:unexpected},now:()=>NOW});
   if(!reader)return null;
   return {async prepareCommittedCorpus(...args){invocations.push(args);return 'prepared';}};
  },
 });
 return {prepare:service.prepare,configurations,invocations,creations:()=>creations,io:()=>io};
}

test('scheduled preparation resolves the installed SDK request identity on every invocation, not singleton creation',async t=>{
 const platform=platformContext(t),env=fixtureEnvironment(),globalBefore=process.env.VERCEL_OIDC_TOKEN;
 const item=platform.run('fixture_identity_at_singleton_creation',()=>productionPreparation(env));
 assert.equal(typeof item.prepare,'function');assert.equal(item.creations(),0);assert.equal(platform.resolutions(),0);
 const committed=Object.freeze({fixture:'already committed epoch'}),signal=new AbortController().signal;
 for(const [index,token] of ['fixture_first_platform_request_identity','fixture_second_platform_request_identity'].entries()){
  assert.equal(await platform.run(token,()=>item.prepare(committed,index,NOW+65000,signal)),'prepared');
  const config=item.configurations[index];assert.equal(config.state,'ready');assert.equal(config.auth.mode,'oidc');
  assert.equal(config.auth.oidcToken,token);
  assert.equal(item.invocations[index][0],committed);assert.equal(item.invocations[index][1],index);
  assert.equal(item.invocations[index][2],NOW+65000);assert.equal(item.invocations[index][3],signal);
 }
 assert.equal(platform.resolutions(),2);assert.equal(item.io(),0);assert.equal(item.creations(),2);
 assert.equal(env.VERCEL_OIDC_TOKEN,undefined);assert.equal(process.env.VERCEL_OIDC_TOKEN,globalBefore);
});

test('empty or malformed SDK identity fails closed and never reuses a captured environment identity',async t=>{
 const platform=platformContext(t),env=fixtureEnvironment({VERCEL_OIDC_TOKEN:'fixture_stale_captured_identity'}),item=productionPreparation(env);
 for(const token of ['', 'bad identity']){
  assert.equal(await platform.run(token,()=>item.prepare({},1,NOW+65000,new AbortController().signal)),'disabled');
 }
 assert.equal(item.invocations.length,0);assert.equal(item.io(),0);assert.equal(platform.resolutions(),2);
 assert.equal(env.VERCEL_OIDC_TOKEN,'fixture_stale_captured_identity');
});

test('absent SDK request context and absent SDK environment token fail closed',async t=>{
 const platform=platformContext(t),prior=process.env.VERCEL_OIDC_TOKEN;
 // Only this isolated test worker's environment is adjusted. The SDK's
 // documented explicit environment fallback remains unchanged in production.
 delete process.env.VERCEL_OIDC_TOKEN;
 t.after(()=>{if(prior===undefined)delete process.env.VERCEL_OIDC_TOKEN;else process.env.VERCEL_OIDC_TOKEN=prior;});
 const item=productionPreparation(fixtureEnvironment({VERCEL_OIDC_TOKEN:'fixture_stale_captured_identity'}));
 assert.equal(await platform.absent(()=>item.prepare({},1,NOW+65000,new AbortController().signal)),'disabled');
 assert.equal(item.creations(),1);assert.equal(item.invocations.length,0);assert.equal(item.io(),0);assert.equal(platform.resolutions(),1);
});

test('disabled scheduled or translation flags cause no platform identity resolution or external I/O',async t=>{
 const platform=platformContext(t);
 for(const flag of [undefined,'0','invalid']){
  const item=productionPreparation(fixtureEnvironment({DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:flag}));
  assert.equal(item.prepare,null);assert.equal(item.creations(),0);assert.equal(item.io(),0);
 }
 const disabled=productionPreparation(fixtureEnvironment({DLKT_INFO_TRANSLATION_ENABLED:'0'}));
 assert.equal(await platform.run('fixture_unused_platform_request_identity',()=>disabled.prepare({},1,NOW+65000,new AbortController().signal)),'disabled');
 assert.equal(platform.resolutions(),0);assert.equal(disabled.io(),0);
});

test('the existing explicit Blob credential path needs no OIDC resolution',async t=>{
 const platform=platformContext(t),item=productionPreparation(fixtureEnvironment({DLKT_INFO_TRANSLATION_STORE_ID:undefined,
  DLKT_INFO_TRANSLATION_BLOB_TOKEN:'vercel_blob_rw_fixture_only_not_a_credential_0123456789'}));
 assert.equal(await platform.run('',()=>item.prepare({},1,NOW+65000,new AbortController().signal)),'prepared');
 assert.equal(item.configurations[0].auth.mode,'token');assert.equal(platform.resolutions(),0);assert.equal(item.io(),0);
});
