import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeEditorialTranslation,rotateEditorialTranslation} from '../.build/src/iceo/editorial-translation-bootstrap.js';
import {EditorialTranslationStore} from '../.build/src/iceo/editorial-translation-store.js';
import {InMemoryOperationalLedgerStorage} from '../.build/src/operational-ledger/storage.js';
import {NOW,fixture,sha,deferred} from './fixtures/editorial-translation.mjs';

const PROJECT='prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P';
const OPERATION='44444444-4444-4444-8444-444444444444';
function confirm(env,limits){
 return sha(JSON.stringify({
  version:'dlkt-editorial-initialization-1',operationId:env.DLKT_INFO_TRANSLATION_BOOTSTRAP_OPERATION_ID,
  storeId:env.DLKT_INFO_TRANSLATION_STORE_ID,projectId:env.DLKT_INFO_TRANSLATION_PROJECT_ID,
  instanceId:env.DLKT_INFO_TRANSLATION_INSTANCE_ID,budgetId:env.DLKT_INFO_TRANSLATION_BUDGET_ID,
  registrySha256:env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256,limitsSha256:sha(JSON.stringify(limits)),
 }));
}
async function setup(){
 const item=await fixture({envPatch:{
  DLKT_INFO_TRANSLATION_PROJECT_ID:'dlkt-info',DLKT_INFO_TRANSLATION_STORE_ID:'store_translation_fixture',
  VERCEL_OIDC_TOKEN:'synthetic_oidc_not_a_real_credential_123456789',
 }});
 const env={...item.env,VERCEL:'1',VERCEL_ENV:'production',VERCEL_PROJECT_ID:PROJECT,
  DLKT_INFO_TRANSLATION_ENABLED:'0',DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED:'1',
  DLKT_INFO_TRANSLATION_BOOTSTRAP_OPERATION_ID:OPERATION,DLKT_INFO_TRANSLATION_BOOTSTRAP_RIGHTS_JSON:JSON.stringify(item.rights)};
 env.DLKT_INFO_TRANSLATION_BOOTSTRAP_CONFIRM=confirm(env,item.config.limits);
 return {...item,env,initializationPath:item.budgetPath.replace('/ledger.json','/initialization.json')};
}
function tracked(memory,overrides={}){
 const operations=[];
 const storage={
  async read(path){operations.push({method:'read',path});return memory.read(path);},
  async create(path,body){operations.push({method:'create',path});return memory.create(path,body);},
  async compareAndSwap(){assert.fail('Bootstrap must never overwrite or CAS existing objects');},
  ...overrides,
 };
 let factories=0;
 return {operations,storage,createStorage:auth=>{factories++;assert.equal(auth.mode,'oidc');return storage;},factories:()=>factories};
}
async function copyWithout(memory,excluded){
 const result=new InMemoryOperationalLedgerStorage();
 for(const row of memory.list())if(!excluded.includes(row.pathname))await result.create(row.pathname,row.body);
 return result;
}

test('disabled administrative hook has no factory, network or environment side effect',async()=>{
 for(const flag of [undefined,'','0']){
  const env=flag===undefined?{}:{DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED:flag},before={...env};
  assert.equal(await initializeEditorialTranslation(env,()=>assert.fail('No storage construction'),()=>assert.fail('No clock read')),null);
  assert.deepEqual(env,before);
 }
});

test('wrong project, environment, runtime state, OIDC, sealed identity or digest fails before storage',async()=>{
 const item=await setup();
 const cases=[
  {DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED:'true'},
  {VERCEL:'0'},{VERCEL_ENV:'preview'},{VERCEL_PROJECT_ID:'another-project'},
  {DLKT_INFO_TRANSLATION_ENABLED:'1'},{DLKT_INFO_TRANSLATION_ENABLED:undefined},
  {DLKT_INFO_TRANSLATION_PROJECT_ID:'other-project'},
  {VERCEL_OIDC_TOKEN:undefined},
  {DLKT_INFO_TRANSLATION_STORE_ID:'store_other_fixture'},
  {DLKT_INFO_TRANSLATION_BOOTSTRAP_OPERATION_ID:'not-an-operation'},
  {DLKT_INFO_TRANSLATION_BOOTSTRAP_CONFIRM:'0'.repeat(64)},
  {DLKT_INFO_TRANSLATION_BOOTSTRAP_RIGHTS_JSON:'{}'},
  {DLKT_INFO_TRANSLATION_GOOGLE_API_KEY:undefined},
  {DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT:'300000'},
 ];
 for(const patch of cases){
  const env={...item.env,...patch},before={...env};
  await assert.rejects(initializeEditorialTranslation(env,()=>assert.fail('Invalid configuration reached storage'),()=>NOW),
   {code:'TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID'});
  assert.deepEqual(env,before);
 }
});

test('invalid, unapproved and expired rights fail before any Blob operation even with an exact digest',async()=>{
 const item=await setup();
 const candidates=[
  {...item.rights,provider:{...item.rights.provider,billingApproved:false}},
  {...item.rights,provider:{...item.rights.provider,transmissionApproved:false}},
  {...item.rights,provider:{...item.rights.provider,storageApproved:false}},
  {...item.rights,expiresAt:new Date(NOW).toISOString()},
  {...item.rights,unexpected:true},
  {...item.rights,budgetId:'55555555-5555-4555-8555-555555555555'},
 ];
 for(const rights of candidates){
  const body=JSON.stringify(rights),env={...item.env,DLKT_INFO_TRANSLATION_BOOTSTRAP_RIGHTS_JSON:body,DLKT_INFO_TRANSLATION_REGISTRY_SHA256:sha(body)};
  env.DLKT_INFO_TRANSLATION_BOOTSTRAP_CONFIRM=confirm(env,item.config.limits);
  await assert.rejects(initializeEditorialTranslation(env,()=>assert.fail('Invalid authority reached Blob'),()=>NOW),
   {code:'TRANSLATION_BOOTSTRAP_RIGHTS_INVALID'});
 }
});

test('first initialization creates only receipt, ledger and exact rights; read-back is bounded and repeat is idempotent',async()=>{
 const item=await setup(),memory=new InMemoryOperationalLedgerStorage(),spy=tracked(memory),before={...item.env};
 const result=await initializeEditorialTranslation(item.env,spy.createStorage,()=>NOW);
 assert.equal(result.status,'editorial-translation-initialized');
 assert.equal(result.providerCalls,0);assert.equal(result.budgetCreated,true);assert.equal(result.rightsCreated,true);
 assert.deepEqual(spy.operations.filter(row=>row.method==='create').map(row=>row.path),
  [item.initializationPath,item.budgetPath,item.rightsPath]);
 assert.equal(spy.operations.length,9);
 assert.equal((await memory.read(item.rightsPath)).body,item.env.DLKT_INFO_TRANSLATION_BOOTSTRAP_RIGHTS_JSON);
 const snapshot=memory.list();spy.operations.length=0;
 const again=await initializeEditorialTranslation(item.env,spy.createStorage,()=>NOW);
 assert.equal(again.budgetCreated,false);assert.equal(again.rightsCreated,false);
 assert.equal(again.initializationSha256,result.initializationSha256);
 assert.deepEqual(memory.list(),snapshot);assert.ok(spy.operations.every(row=>row.method==='read'));
 assert.deepEqual(item.env,before);assert.equal(item.env.DLKT_INFO_TRANSLATION_ENABLED,'0');
});

test('existing spent budget, reservations and cache records stay byte-for-byte unchanged',async()=>{
 const item=await setup(),store=new EditorialTranslationStore(item.storage,item.config,()=>NOW);
 await store.claim('a'.repeat(64),100,NOW+120000);
 const before=item.storage.list(),spy=tracked(item.storage),result=await initializeEditorialTranslation(item.env,spy.createStorage,()=>NOW);
 assert.equal(result.budgetCreated,false);assert.equal(result.rightsCreated,false);
 assert.deepEqual(item.storage.list().filter(row=>row.pathname!==item.initializationPath),before);
 assert.deepEqual(spy.operations.filter(row=>row.method==='create').map(row=>row.path),[item.initializationPath]);
 const book=JSON.parse((await item.storage.read(item.budgetPath)).body);
 assert.equal(book.charges.length,1);assert.ok(book.counters.every(row=>row.codepoints===100&&row.providers===1));
});

test('existing rights without a ledger and malformed or incompatible state cannot reset paid usage',async()=>{
 const item=await setup();
 for(const kind of ['missing-budget','malformed-budget','wrong-budget','different-rights']){
  const memory=new InMemoryOperationalLedgerStorage();
  if(kind==='missing-budget')await memory.create(item.rightsPath,item.env.DLKT_INFO_TRANSLATION_BOOTSTRAP_RIGHTS_JSON);
  else{
   const stored=await item.storage.read(item.budgetPath),book=JSON.parse(stored.body);
   if(kind==='wrong-budget')book.budgetId='55555555-5555-4555-8555-555555555555';
   await memory.create(item.budgetPath,kind==='malformed-budget'?'{}':JSON.stringify(book));
   if(kind==='different-rights')await memory.create(item.rightsPath,'{}');
  }
  const spy=tracked(memory),before=memory.list();
  await assert.rejects(initializeEditorialTranslation(item.env,spy.createStorage,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_STATE_CONFLICT'});
  assert.deepEqual(memory.list(),before);assert.ok(spy.operations.every(row=>row.method==='read'));
 }
});

test('a durable initialization receipt prevents recreating a deleted ledger even if rights are also missing',async()=>{
 const item=await setup(),memory=new InMemoryOperationalLedgerStorage();
 await initializeEditorialTranslation(item.env,()=>memory,()=>NOW);
 for(const excluded of [[item.budgetPath],[item.budgetPath,item.rightsPath]]){
  const damaged=await copyWithout(memory,excluded),spy=tracked(damaged),before=damaged.list();
  await assert.rejects(initializeEditorialTranslation(item.env,spy.createStorage,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_STATE_CONFLICT'});
  assert.deepEqual(damaged.list(),before);assert.ok(spy.operations.every(row=>row.method==='read'));
 }
});

test('concurrent first initializers have only one receipt owner and one ledger creation',async()=>{
 const item=await setup(),memory=new InMemoryOperationalLedgerStorage(),barrier=deferred();let arrivals=0,ledgerCreates=0;
 const storage={
  async read(path){const value=await memory.read(path);if(path===item.initializationPath&&value===null){arrivals++;if(arrivals===2)barrier.resolve();await barrier.promise;}return value;},
  async create(path,body){if(path===item.budgetPath)ledgerCreates++;return memory.create(path,body);},
  async compareAndSwap(){assert.fail('No overwrites');},
 };
 const results=await Promise.allSettled([
  initializeEditorialTranslation(item.env,()=>storage,()=>NOW),initializeEditorialTranslation(item.env,()=>storage,()=>NOW),
 ]);
 assert.equal(results.filter(row=>row.status==='fulfilled').length,1);
 assert.equal(results.find(row=>row.status==='rejected').reason.code,'TRANSLATION_BOOTSTRAP_STORAGE_UNAVAILABLE');
 assert.equal(ledgerCreates,1);assert.equal(memory.list().length,3);
});

test('ambiguous receipt creation aborts without granting a second empty budget on retry',async()=>{
 const item=await setup(),memory=new InMemoryOperationalLedgerStorage();
 const storage={
  read:path=>memory.read(path),
  async create(path,body){await memory.create(path,body);throw Error('private credential must never escape');},
  async compareAndSwap(){assert.fail('No overwrites');},
 };
 await assert.rejects(initializeEditorialTranslation(item.env,()=>storage,()=>NOW),
  error=>error.code==='TRANSLATION_BOOTSTRAP_STORAGE_UNAVAILABLE'&&!error.message.includes('credential'));
 assert.deepEqual(memory.list().map(row=>row.pathname),[item.initializationPath]);
 await assert.rejects(initializeEditorialTranslation(item.env,()=>memory,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_STATE_CONFLICT'});
 assert.equal(memory.list().length,1);
});

for(const suffix of ['/ledger.json','/rights.json']){
 test('ambiguous '+suffix+' creation is reconciled on the next run without rewriting existing objects',async()=>{
  const item=await setup(),memory=new InMemoryOperationalLedgerStorage();let uncertain=true;
  const storage={
   read:path=>memory.read(path),
   async create(path,body){const value=await memory.create(path,body);if(uncertain&&path.endsWith(suffix)){uncertain=false;throw Error('Connection lost after committed create');}return value;},
   async compareAndSwap(){assert.fail('No overwrites');},
  };
  await assert.rejects(initializeEditorialTranslation(item.env,()=>storage,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_STORAGE_UNAVAILABLE'});
  const budgetBefore=(await memory.read(item.budgetPath)).body,spy=tracked(memory);
  const result=await initializeEditorialTranslation(item.env,spy.createStorage,()=>NOW);
  assert.equal(result.budgetCreated,false);assert.equal((await memory.read(item.budgetPath)).body,budgetBefore);
  assert.ok(spy.operations.filter(row=>row.method==='create').every(row=>row.path===item.rightsPath));
  assert.equal(memory.list().length,3);
 });
}

test('failed or corrupted read-back cannot be reported as initialized',async()=>{
 const item=await setup(),memory=new InMemoryOperationalLedgerStorage();let written=false;
 const storage={
  async read(path){const value=await memory.read(path);return written&&path===item.rightsPath&&value?{...value,body:'{}'}:value;},
  async create(path,body){const value=await memory.create(path,body);if(path===item.rightsPath)written=true;return value;},
  async compareAndSwap(){assert.fail('No overwrites');},
 };
 await assert.rejects(initializeEditorialTranslation(item.env,()=>storage,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_READBACK_INVALID'});
 assert.equal(memory.list().length,3);
});

test('a different confirmed operation cannot adopt or modify an existing initialization receipt',async()=>{
 const item=await setup(),memory=new InMemoryOperationalLedgerStorage();
 await initializeEditorialTranslation(item.env,()=>memory,()=>NOW);
 const env={...item.env,DLKT_INFO_TRANSLATION_BOOTSTRAP_OPERATION_ID:'66666666-6666-4666-8666-666666666666'};
 env.DLKT_INFO_TRANSLATION_BOOTSTRAP_CONFIRM=confirm(env,item.config.limits);
 const before=memory.list(),spy=tracked(memory);
 await assert.rejects(initializeEditorialTranslation(env,spy.createStorage,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_STATE_CONFLICT'});
 assert.deepEqual(memory.list(),before);assert.ok(spy.operations.every(row=>row.method==='read'));
});


const ROTATION='77777777-7777-4777-8777-777777777777';
function rotation(item,patch={}){
 const rights={...item.rights,revision:item.rights.revision+1};
 const env={...item.env,DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED:'0',DLKT_INFO_TRANSLATION_ROTATION_ENABLED:'1',
  DLKT_INFO_TRANSLATION_ROTATION_OPERATION_ID:ROTATION,DLKT_INFO_TRANSLATION_DAILY_CODEPOINT_LIMIT:'10000',
  DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT:'300000',DLKT_INFO_TRANSLATION_ROTATION_RIGHTS_JSON:JSON.stringify(rights),
  DLKT_INFO_TRANSLATION_ROTATION_PREVIOUS_REGISTRY_SHA256:item.config.registrySha256,
  DLKT_INFO_TRANSLATION_ROTATION_PREVIOUS_LIMITS_SHA256:sha(JSON.stringify(item.config.limits)),...patch};
 env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256=sha(env.DLKT_INFO_TRANSLATION_ROTATION_RIGHTS_JSON);
 const limits={...item.config.limits,dailyCodepoints:Number(env.DLKT_INFO_TRANSLATION_DAILY_CODEPOINT_LIMIT),
  monthlyCodepoints:Number(env.DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT)};
 env.DLKT_INFO_TRANSLATION_ROTATION_CONFIRM=sha(JSON.stringify({
  version:'dlkt-editorial-rotation-1',operationId:env.DLKT_INFO_TRANSLATION_ROTATION_OPERATION_ID,
  storeId:env.DLKT_INFO_TRANSLATION_STORE_ID,projectId:env.DLKT_INFO_TRANSLATION_PROJECT_ID,
  instanceId:env.DLKT_INFO_TRANSLATION_INSTANCE_ID,budgetId:env.DLKT_INFO_TRANSLATION_BUDGET_ID,
  previousRegistrySha256:env.DLKT_INFO_TRANSLATION_ROTATION_PREVIOUS_REGISTRY_SHA256,
  previousLimitsSha256:env.DLKT_INFO_TRANSLATION_ROTATION_PREVIOUS_LIMITS_SHA256,
  registrySha256:env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256,limitsSha256:sha(JSON.stringify(limits)),
 }));
 return {env,limits};
}
async function initialized(){
 const item=await setup();
 await initializeEditorialTranslation(item.env,()=>item.storage,()=>NOW);
 return item;
}

test('rotation preserves every stored charge, counter, cache record and identity; same run is read-only',async()=>{
 const item=await initialized(),{env,limits}=rotation(item),store=new EditorialTranslationStore(item.storage,item.config,()=>NOW);
 await store.claim('b'.repeat(64),89,NOW+120000);
 const ledger=JSON.parse((await item.storage.read(item.budgetPath)).body),before=item.storage.list();
 const result=await rotateEditorialTranslation(env,()=>item.storage,()=>NOW);
 assert.equal(result.status,'editorial-translation-rotated');assert.equal(result.providerCalls,0);
 const afterBook=JSON.parse((await item.storage.read(item.budgetPath)).body);
 assert.deepEqual(afterBook,{...ledger,limits});assert.equal(afterBook.charges[0].codepoints,89);
 assert.equal((await item.storage.read(item.rightsPath)).body,env.DLKT_INFO_TRANSLATION_ROTATION_RIGHTS_JSON);
 for(const row of before.filter(x=>x.pathname!==item.rightsPath&&x.pathname!==item.budgetPath))assert.deepEqual(await item.storage.read(row.pathname),row);
 const after=item.storage.list();assert.deepEqual(await rotateEditorialTranslation(env,()=>item.storage,()=>NOW),result);
 assert.deepEqual(item.storage.list(),after);
});

test('rotation requires a single explicit production operation and binds previous and next authority before changes',async()=>{
 const item=await initialized(),prior=item.storage.list();
 assert.equal(await rotateEditorialTranslation(item.env,()=>assert.fail('disabled rotation accessed storage')),null);
 for(const patch of [{DLKT_INFO_TRANSLATION_ROTATION_ENABLED:'true'},{VERCEL_ENV:'preview'},
  {DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED:'1'},{DLKT_INFO_TRANSLATION_ENABLED:'1'},{DLKT_INFO_TRANSLATION_STORE_ID:'other_store'},
  {DLKT_INFO_TRANSLATION_ROTATION_PREVIOUS_LIMITS_SHA256:'e'.repeat(64)},
  {DLKT_INFO_TRANSLATION_ROTATION_PREVIOUS_REGISTRY_SHA256:'c'.repeat(64)},
  {DLKT_INFO_TRANSLATION_ROTATION_RIGHTS_JSON:JSON.stringify({...item.rights,revision:1,reviewedAt:new Date(NOW-3000).toISOString()})}]){
  await assert.rejects(rotateEditorialTranslation(rotation(item,patch).env,()=>item.storage,()=>NOW));
  assert.deepEqual(item.storage.list(),prior);
 }
 const {env}=rotation(item);
 await assert.rejects(rotateEditorialTranslation({...env,DLKT_INFO_TRANSLATION_ROTATION_CONFIRM:'a'.repeat(64)},()=>assert.fail('invalid digest reached storage'),()=>NOW),
  {code:'TRANSLATION_BOOTSTRAP_CONFIGURATION_INVALID'});
 await assert.rejects(rotateEditorialTranslation(env,()=>assert.fail('expired document reached storage'),()=>NOW+600000),
  {code:'TRANSLATION_BOOTSTRAP_RIGHTS_INVALID'});
 const missing=await copyWithout(item.storage,[item.budgetPath]);
 await assert.rejects(rotateEditorialTranslation(env,()=>missing,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_STATE_CONFLICT'});
 assert.equal(await missing.read(item.budgetPath),null);
});

test('concurrent spending survives stale budget CAS; different operators cannot take over a pending rotation',async()=>{
 const item=await initialized(),{env,limits}=rotation(item);
 const runtime=new EditorialTranslationStore(item.storage,item.config,()=>NOW);
 let collide=true;
 const storage={read:path=>item.storage.read(path),create:(path,body)=>item.storage.create(path,body),
  async compareAndSwap(path,body,etag){
   if(path===item.budgetPath&&collide){collide=false;await runtime.claim('1'.repeat(64),47,NOW+120000);}
   return item.storage.compareAndSwap(path,body,etag);
  }};
 await assert.rejects(rotateEditorialTranslation(env,()=>storage,()=>NOW));
 const book=JSON.parse((await item.storage.read(item.budgetPath)).body);
 assert.equal(book.charges[0].codepoints,47);assert.deepEqual(book.limits,item.config.limits);
 const competing=rotation(item,{DLKT_INFO_TRANSLATION_ROTATION_OPERATION_ID:'88888888-8888-4888-8888-888888888888'}).env;
 await assert.rejects(rotateEditorialTranslation(competing,()=>item.storage,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_STATE_CONFLICT'});
 await rotateEditorialTranslation(env,()=>storage,()=>NOW);
 assert.deepEqual(JSON.parse((await item.storage.read(item.budgetPath)).body),{...book,limits});
});

test('ambiguous rights CAS resumes on identical intent, rejects unexpected edits and leaves charged ledger intact',async()=>{
 const item=await initialized(),{env}=rotation(item);
 let uncertain=true;
 const storage={read:path=>item.storage.read(path),create:(path,body)=>item.storage.create(path,body),
  async compareAndSwap(path,body,etag){const value=await item.storage.compareAndSwap(path,body,etag);
   if(path===item.rightsPath&&uncertain){uncertain=false;throw Error('ambiguous write');}return value;}};
 await assert.rejects(rotateEditorialTranslation(env,()=>storage,()=>NOW));
 const charged=await item.storage.read(item.budgetPath),actual=await item.storage.read(item.rightsPath);
 await item.storage.compareAndSwap(item.rightsPath,'{}',actual.etag);
 await assert.rejects(rotateEditorialTranslation(env,()=>storage,()=>NOW),{code:'TRANSLATION_BOOTSTRAP_STATE_CONFLICT'});
 const changed=await item.storage.read(item.rightsPath);
 await item.storage.compareAndSwap(item.rightsPath,actual.body,changed.etag);
 assert.equal((await rotateEditorialTranslation(env,()=>storage,()=>NOW)).providerCalls,0);
 assert.deepEqual(await item.storage.read(item.budgetPath),charged);
});

test('operator storage failures identify the exact phase and bounded class without disclosing provider details',async()=>{
 const item=await initialized(),{env}=rotation(item);
 for(const [path,phase,reason,info] of [
  [item.rightsPath,'read-rights','access-denied',{status:403}],
  [item.budgetPath,'read-budget','rate-limit',{status:429}],
  [item.initializationPath,'read-initialization','timeout',{name:'AbortError'}],
  [item.rightsPath,'read-rights','unknown',{}],
 ]){
  const sensitive=Object.assign(new Error('private_token=never_log_this'),info);
  const storage={read:async target=>{if(target===path)throw sensitive;return item.storage.read(target);}};
  await assert.rejects(rotateEditorialTranslation(env,()=>storage,()=>NOW),error=>
   error.code==='TRANSLATION_BOOTSTRAP_STORAGE_UNAVAILABLE'&&error.phase===phase&&error.reason===reason
   &&!String(error.stack).includes('never_log_this')&&!JSON.stringify(error).includes('never_log_this'));
 }
});
