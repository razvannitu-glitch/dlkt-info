import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {assertSourcePath, copyVerifiedSource, createSourcePin, sha256, verifySource} from '../lib/source-integrity.mjs';
import {attestProduction, verifyDatabaseReadiness, requestDatabaseReadiness, classifyReadinessTransport} from '../lib/production-attestation.mjs';
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'dlkt-packaging-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const source = join(root, 'source'); mkdirSync(join(source, 'supabase/migrations'), {recursive: true});
  const migration = 'supabase/migrations/20261121080311_dlkt_info_continuous_refresh.sql';
  writeFileSync(join(source, migration), 'select 1;\n');
  writeFileSync(join(source, 'package.json'), JSON.stringify({version: '0.9.45'}));
  writeFileSync(join(source, 'RELEASE-0.9.45.json'), JSON.stringify({product: 'dlkt-info', version: '0.9.45', expectedSchemaFingerprint: 'a'.repeat(64), databaseReadinessMigration: '20261121080311_dlkt_info_continuous_refresh', files: {[migration]: sha256('select 1;\n')}}));
  return {root, source, pin: createSourcePin(source)};
}
test('verified copy retains every pinned byte and leaves original unchanged', t => {
  const {root, source, pin} = fixture(t); const target = join(root, 'build');
  copyVerifiedSource(source, target, pin);
  assert.deepEqual(createSourcePin(target), pin); assert.deepEqual(createSourcePin(source), pin);
});
test('changed source is rejected before any copy', t => {
  const {source, pin} = fixture(t); writeFileSync(join(source, 'package.json'), '{}');
  assert.throws(() => verifySource(source, pin), /SOURCE_INTEGRITY/);
});
test('unindexed source files are rejected', t => {
  const {source, pin} = fixture(t); writeFileSync(join(source, 'unexpected.txt'), 'extra');
  assert.throws(() => verifySource(source, pin), /SOURCE_FILE_SET/);
});
test('traversal, secret paths and generated paths cannot enter the pin', () => {
  for (const path of ['../outside', '/absolute', 'src/../../outside', 'src\\outside', 'C:/outside', '.env', 'src/.env.local', 'node_modules/file', '.git/config', 'supabase/.temp/ref']) assert.throws(() => assertSourcePath(path), /SOURCE_PATH/);
});
test('symlinks are refused even when their target matches a hash', t => {
  const {source, pin, root} = fixture(t); const path = join(source, 'package.json');
  const data = readFileSync(path); rmSync(path); writeFileSync(join(root, 'outside.json'), data); symlinkSync(join(root, 'outside.json'), path);
  assert.throws(() => verifySource(source, pin), /SOURCE_SYMLINK/);
});
test('release manifest cannot silently override the complete source index', t => {
  const {source} = fixture(t); const path = join(source, 'RELEASE-0.9.45.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')); manifest.files['outside.txt'] = 'f'.repeat(64); writeFileSync(path, JSON.stringify(manifest));
  assert.throws(() => verifySource(source, createSourcePin(source)), /SOURCE_MANIFEST_FILE/);
});
test('pin tampering is rejected independently of source file content', t => {
  const {source, pin} = fixture(t); pin.files['package.json'] = 'f'.repeat(64);
  assert.throws(() => verifySource(source, pin), /SOURCE_INDEX_INTEGRITY/);
});
test('database readiness requires the exact release and verified receipt', () => {
  const instance = 'fixture-database-instance';
  const manifest = {expectedSchemaFingerprint: 'a'.repeat(64), databaseReadinessMigration: '20261121080311_dlkt_info_continuous_refresh'};
  const value = {ready: true, instanceId: instance, version: 'dlkt-info-database-readiness-2', schemaFingerprint: manifest.expectedSchemaFingerprint, schemaRevision: manifest.databaseReadinessMigration, automaticExecution: false, publicCardsEnabled: false,
    checks: Object.fromEntries(['rls', 'identity', 'policies', 'triggers', 'functions', 'relations', 'searchPath', 'privateSchema', 'privateTables', 'securityDefiner', 'noUnexpectedObjects', 'publicRpcPermissions', 'publicDataPermissions', 'privateFunctionPermissions'].map(key => [key, true])),
    activationReceipt: sha256(`${instance}:${manifest.expectedSchemaFingerprint}:${manifest.databaseReadinessMigration}`)};
  assert.doesNotThrow(() => verifyDatabaseReadiness(value, manifest, instance));
  for (const change of [{schemaFingerprint: 'b'.repeat(64)}, {instanceId: 'foreign-instance'}, {publicCardsEnabled: true}, {checks: {...value.checks, rls: false}}]) assert.throws(() => verifyDatabaseReadiness({...value, ...change}, manifest, instance), /BUILD_DATABASE_ATTESTATION_MISMATCH/);
  assert.throws(() => verifyDatabaseReadiness({...value, activationReceipt: 'f'.repeat(64)}, manifest, instance), /BUILD_DATABASE_RECEIPT/);
});
test('untrusted build identity fails before any database request', async () => {
  let requests = 0;
  await assert.rejects(attestProduction({}, {}, async () => {requests++; throw new Error('unexpected request');}), /BUILD_IDENTITY/);
  assert.equal(requests, 0);
});


test('readiness request retries an abort but never skips production schema checks', async () => {
  const endpoint='https://fixture.supabase.co/rest/v1/rpc/dlkt_info_read_database_readiness';
  let calls=0;const delays=[];
  const response=await requestDatabaseReadiness(async (url,options)=>{
    assert.equal(url,endpoint);
    assert.equal(options.method,'POST');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.apikey,'sb_publishable_fixture');
    assert.ok(options.signal);
    if (++calls===1) throw Object.assign(new Error('transient timeout'),{name:'TimeoutError'});
    return new Response('{"ready":true}',{status:200,headers:{'content-type':'application/json'}});
  },endpoint,'sb_publishable_fixture',async ms=>{delays.push(ms);});
  assert.equal(calls,2);assert.deepEqual(delays,[1_500]);
  assert.equal((await response.json()).ready,true);
});

test('readiness temporary 503 retries but authorization and unsafe endpoints fail closed', async () => {
  const endpoint='https://fixture.supabase.co/rest/v1/rpc/dlkt_info_read_database_readiness';
  let count=0;const delays=[];
  const value=await requestDatabaseReadiness(async()=>{
    count++;return new Response(null,{status:count===1?503:200});
  },endpoint,'sb_publishable_fixture',async ms=>{delays.push(ms);});
  assert.equal(value.status,200);assert.equal(count,2);assert.deepEqual(delays,[1_500]);
  await assert.rejects(requestDatabaseReadiness(async()=>{
    count++;return new Response(null,{status:403});
  },endpoint,'sb_publishable_fixture'),/BUILD_DATABASE_ATTESTATION_HTTP/);
  assert.equal(count,3);
  await assert.rejects(requestDatabaseReadiness(async()=>new Response(null,{status:200}),
    'http://127.0.0.1/rest/v1/rpc/dlkt_info_read_database_readiness','sb_publishable_fixture'),
    /BUILD_DATABASE_ATTESTATION_REQUEST_INVALID/);
});

test('readiness exhausts finite retries instead of declaring an unavailable database ready', async () => {
  const endpoint='https://fixture.supabase.co/rest/v1/rpc/dlkt_info_read_database_readiness';
  let count=0;
  const delays=[];
  await assert.rejects(requestDatabaseReadiness(async()=>{count++;throw Object.assign(new Error('network'),{name:'TimeoutError'});},
    endpoint,'sb_publishable_fixture',async ms=>{delays.push(ms);}),/BUILD_DATABASE_ATTESTATION_UNAVAILABLE/);
  assert.equal(count,4);assert.deepEqual(delays,[1_500,4_000,8_000]);
});


test('transport failure diagnostics are bounded and never expose credentials or private exception bodies',()=>{
  const secret='sb_publishable_SHOULD_NEVER_BE_LOGGED';
  const nested=Object.assign(new Error('URL https://private.example/?key='+secret),{code:'UND_ERR_CONNECT_TIMEOUT'});
  assert.equal(classifyReadinessTransport(new TypeError('fetch failed',{cause:nested})),'UND_ERR_CONNECT_TIMEOUT');
  assert.equal(classifyReadinessTransport(Object.assign(new Error(secret),{name:'TimeoutError'})),'ABORT_TIMEOUT');
  assert.equal(classifyReadinessTransport(new TypeError('fetch failed',{cause:Object.assign(new Error(secret),{code:secret})})),'UNCLASSIFIED_TRANSPORT');
  assert.equal(classifyReadinessTransport(new TypeError('fetch failed',{cause:Object.assign(new Error('dns'),{code:'EAI_AGAIN'})})),'EAI_AGAIN');
  assert.equal(classifyReadinessTransport(new TypeError('fetch failed',{cause:new AggregateError([
    Object.assign(new Error('disconnected'),{code:'ENETUNREACH'}),
  ],'connect failed')})),'ENETUNREACH');
  assert.equal(classifyReadinessTransport(null),'UNCLASSIFIED_TRANSPORT');
});

test('invalid attestation identities and nonretryable HTTP responses do not enter the backoff loop', async () => {
 const endpoint='https://fixture.supabase.co/rest/v1/rpc/dlkt_info_read_database_readiness';
 let count=0,delays=0;
 const fetcher=async()=>{count++;return new Response(null,{status:401});};
 await assert.rejects(requestDatabaseReadiness(fetcher,endpoint,'sb_publishable_fixture',async()=>{delays++;}),/BUILD_DATABASE_ATTESTATION_HTTP/);
 assert.equal(count,1);assert.equal(delays,0);
 await assert.rejects(requestDatabaseReadiness(fetcher,'https://fixture.supabase.co/rest/v1/rpc/other','sb_publishable_fixture',async()=>{delays++;}),/BUILD_DATABASE_ATTESTATION_REQUEST_INVALID/);
 assert.equal(count,1);assert.equal(delays,0);
});

// Vercel validates these root entry points before running bootstrap.mjs.
test('all configured production functions have exact source entry points before build', () => {
  const root = new URL('../', import.meta.url);
  const config = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8'));
  for (const path of Object.keys(config.functions)) {
    assert.match(path, /^api\/[a-z][a-z0-9-]*\.ts$/u);
    const sourcePath = path.replace(/\.ts$/u, '.js');
    assert.equal(readFileSync(new URL(path, root), 'utf8'), `export {default} from '../source/${sourcePath}';\n`, path);
    assert.ok(readFileSync(new URL('source/'+path, root), 'utf8').length > 0);
  }
});


test('production build transition allows only exact v10 predecessor of the v11 release',()=>{
 const instance='fixture-database-instance';
 const manifest={expectedSchemaFingerprint:'af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223',databaseReadinessMigration:'20261207203000_dlkt_info_reminder_push'};
 const prior={ready:true,instanceId:instance,version:'dlkt-info-database-readiness-2',schemaFingerprint:'602faa7fff15ce376eeab49f9fdaf5df23f3c909dd23bd238bf5bbf957fd9c58',schemaRevision:'20261129214232_dlkt_info_news_history_storage',automaticExecution:false,publicCardsEnabled:false,
  counts:Object.fromEntries(Object.entries({relations:37,functions:84,rls:25,policies:29,triggers:34}).flatMap(([name,value])=>['Expected','Present','Total'].map(suffix=>[name+suffix,value]))),
  checks:Object.fromEntries(['rls','identity','policies','triggers','functions','relations','searchPath','privateSchema','privateTables','securityDefiner','noUnexpectedObjects','publicRpcPermissions','publicDataPermissions','privateFunctionPermissions'].map(key=>[key,true]))};
 prior.activationReceipt=sha256(`${instance}:${prior.schemaFingerprint}:${prior.schemaRevision}`);
 assert.throws(()=>verifyDatabaseReadiness(prior,manifest,instance),/BUILD_DATABASE_ATTESTATION_MISMATCH/);
 assert.doesNotThrow(()=>verifyDatabaseReadiness(prior,manifest,instance,true));
 for(const change of [{counts:{...prior.counts,relationsTotal:34}},{schemaRevision:manifest.databaseReadinessMigration},{checks:{...prior.checks,privateTables:false}},{instanceId:'other'},{automaticExecution:true}])assert.throws(()=>verifyDatabaseReadiness({...prior,...change},manifest,instance,true),/BUILD_DATABASE_ATTESTATION_MISMATCH/);
 assert.throws(()=>verifyDatabaseReadiness({...prior,activationReceipt:'a'.repeat(64)},manifest,instance,true),/BUILD_DATABASE_RECEIPT/);
 assert.throws(()=>verifyDatabaseReadiness(prior,{...manifest,expectedSchemaFingerprint:'b'.repeat(64)},instance,true),/BUILD_DATABASE_ATTESTATION_MISMATCH/);
});

test('v11 release requires an exact current physical inventory, checks and activation receipt too',()=>{
  const physical={relations:40,functions:86,rls:28,policies:29,triggers:35};
  const instance='fixture-database-instance',fingerprint='af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223',revision='20261207203000_dlkt_info_reminder_push';
  const mf={expectedSchemaFingerprint:fingerprint,databaseReadinessMigration:revision};
  const current={ready:true,instanceId:instance,version:'dlkt-info-database-readiness-2',schemaFingerprint:fingerprint,schemaRevision:revision,
    automaticExecution:false,publicCardsEnabled:false,activationReceipt:sha256(instance+':'+fingerprint+':'+revision),
    checks:Object.fromEntries(['rls','identity','policies','triggers','functions','relations','searchPath','privateSchema','privateTables','securityDefiner','noUnexpectedObjects','publicRpcPermissions','publicDataPermissions','privateFunctionPermissions'].map(name=>[name,true])),
    counts:Object.fromEntries(Object.entries(physical).flatMap(([name,n])=>['Expected','Present','Total'].map(suffix=>[name+suffix,n])))};
  verifyDatabaseReadiness(current,mf,instance);
  assert.throws(()=>verifyDatabaseReadiness({...current,counts:{...current.counts,triggersTotal:34}},mf,instance),/MISMATCH/);
  assert.throws(()=>verifyDatabaseReadiness({...current,checks:{...current.checks,extra:true}},mf,instance),/MISMATCH/);
});

test('private phone build checks a matched VAPID pair and four distinct purpose-bound keys',async()=>{
  const {createECDH,randomBytes}=await import('node:crypto');
  const {validPrivatePhoneKeys}=await import('../lib/production-attestation.mjs');
  const p=createECDH('prime256v1');p.generateKeys();
  // Node ECDH emits a minimal-width scalar. VAPID uses a fixed-width 32-byte
  // encoding, so a randomly generated leading zero must not make this fixture fail.
  const raw=p.getPrivateKey(),privateKey=Buffer.alloc(32);raw.copy(privateKey,32-raw.length);
  const e={DLKT_INFO_PUSH_WORKER_KEY:randomBytes(32).toString('base64url'),DLKT_INFO_PUSH_STORAGE_KEY:randomBytes(32).toString('base64url'),
    DLKT_INFO_PUSH_RUN_SECRET:randomBytes(32).toString('base64url'),DLKT_INFO_PUSH_VAPID_PRIVATE_KEY:privateKey.toString('base64url'),
    DLKT_INFO_PUSH_VAPID_PUBLIC_KEY:p.getPublicKey().toString('base64url'),DLKT_INFO_PUSH_VAPID_SUBJECT:'https://www.dlkt.info/'};
  assert.equal(validPrivatePhoneKeys(e),true);
  // Public synthetic test scalar; not a deployed key. Preserve the security
  // boundary: only the canonical fixed-width representation is accepted.
  const leading=createECDH('prime256v1'),scalar=Buffer.alloc(32);scalar[31]=1;leading.setPrivateKey(scalar);
  const pair={...e,DLKT_INFO_PUSH_VAPID_PRIVATE_KEY:scalar.toString('base64url'),DLKT_INFO_PUSH_VAPID_PUBLIC_KEY:leading.getPublicKey().toString('base64url')};
  assert.equal(leading.getPrivateKey().length,1);
  assert.equal(validPrivatePhoneKeys(pair),true);
  assert.equal(validPrivatePhoneKeys({...pair,DLKT_INFO_PUSH_VAPID_PRIVATE_KEY:leading.getPrivateKey().toString('base64url')}),false);
  for(const change of [{CRON_SECRET:e.DLKT_INFO_PUSH_RUN_SECRET},{DLKT_INFO_PUSH_WORKER_KEY:e.DLKT_INFO_PUSH_STORAGE_KEY},
    {DLKT_INFO_PUSH_VAPID_PUBLIC_KEY:'invalid'},{DLKT_INFO_PUSH_VAPID_SUBJECT:'https://other.invalid/'}])assert.equal(validPrivatePhoneKeys({...e,...change}),false);
});

const READINESS_CHECKS=['rls','identity','policies','triggers','functions','relations','searchPath','privateSchema','privateTables','securityDefiner','noUnexpectedObjects','publicRpcPermissions','publicDataPermissions','privateFunctionPermissions'];
const SCHEMA11={fingerprint:'af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223',revision:'20261207203000_dlkt_info_reminder_push',counts:{relations:40,functions:86,rls:28,policies:29,triggers:35}};
const SCHEMA12={fingerprint:'77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea',revision:'20261214192834_dlkt_info_news_reading_plan',counts:{relations:41,functions:88,rls:29,policies:29,triggers:36}};
const release12={expectedSchemaFingerprint:SCHEMA12.fingerprint,databaseReadinessMigration:SCHEMA12.revision};
function schemaReadiness(schema,instance='fixture-database-instance'){
 return {ready:true,instanceId:instance,version:'dlkt-info-database-readiness-2',schemaFingerprint:schema.fingerprint,schemaRevision:schema.revision,
  automaticExecution:false,publicCardsEnabled:false,activationReceipt:sha256(instance+':'+schema.fingerprint+':'+schema.revision),
  checks:Object.fromEntries(READINESS_CHECKS.map(name=>[name,true])),
  counts:Object.fromEntries(Object.entries(schema.counts).flatMap(([name,value])=>['Expected','Present','Total'].map(suffix=>[name+suffix,value])))};
}
function rejectIncompleteReadiness(value,manifest,transition){
 const instance=value.instanceId;
 for(const name of Object.keys(value.counts)){
  assert.throws(()=>verifyDatabaseReadiness({...value,counts:{...value.counts,[name]:value.counts[name]-1}},manifest,instance,transition),/MISMATCH/,name);
  const missing={...value.counts};delete missing[name];
  assert.throws(()=>verifyDatabaseReadiness({...value,counts:missing},manifest,instance,transition),/MISMATCH/,name);
 }
 assert.throws(()=>verifyDatabaseReadiness({...value,counts:{...value.counts,extra:1}},manifest,instance,transition),/MISMATCH/);
 for(const name of READINESS_CHECKS){
  assert.throws(()=>verifyDatabaseReadiness({...value,checks:{...value.checks,[name]:false}},manifest,instance,transition),/MISMATCH/,name);
  const missing={...value.checks};delete missing[name];
  assert.throws(()=>verifyDatabaseReadiness({...value,checks:missing},manifest,instance,transition),/MISMATCH/,name);
 }
 assert.throws(()=>verifyDatabaseReadiness({...value,checks:{...value.checks,extra:true}},manifest,instance,transition),/MISMATCH/);
 for(const change of [{instanceId:'other'},{automaticExecution:true},{publicCardsEnabled:true},{ready:false},{version:'other'}])
  assert.throws(()=>verifyDatabaseReadiness({...value,...change},manifest,instance,transition),/MISMATCH/);
 assert.throws(()=>verifyDatabaseReadiness({...value,activationReceipt:'f'.repeat(64)},manifest,instance,transition),/BUILD_DATABASE_RECEIPT/);
}
test('v12 current production readiness requires every exact count, all 14 checks and its own receipt',()=>{
 const current=schemaReadiness(SCHEMA12);
 verifyDatabaseReadiness(current,release12,current.instanceId);
 verifyDatabaseReadiness(current,release12,current.instanceId,'v12');
 rejectIncompleteReadiness(current,release12,false);
 assert.throws(()=>verifyDatabaseReadiness({...current,schemaRevision:SCHEMA11.revision},release12,current.instanceId),/MISMATCH/);
});
test('v12 bridges only its exact v11 predecessor with the dedicated transition, never the v10 boolean bridge',()=>{
 const prior=schemaReadiness(SCHEMA11);
 for(const transition of [undefined,false,true,'1','v10'])assert.throws(()=>verifyDatabaseReadiness(prior,release12,prior.instanceId,transition),/MISMATCH/);
 verifyDatabaseReadiness(prior,release12,prior.instanceId,'v12');
 rejectIncompleteReadiness(prior,release12,'v12');
 assert.throws(()=>verifyDatabaseReadiness({...prior,schemaRevision:SCHEMA12.revision},release12,prior.instanceId,'v12'),/MISMATCH/);
 assert.throws(()=>verifyDatabaseReadiness({...prior,counts:schemaReadiness(SCHEMA12).counts},release12,prior.instanceId,'v12'),/MISMATCH/);
 assert.throws(()=>verifyDatabaseReadiness(prior,{...release12,expectedSchemaFingerprint:'a'.repeat(64)},prior.instanceId,'v12'),/MISMATCH/);
 const old=schemaReadiness({fingerprint:'602faa7fff15ce376eeab49f9fdaf5df23f3c909dd23bd238bf5bbf957fd9c58',revision:'20261129214232_dlkt_info_news_history_storage',counts:{relations:37,functions:84,rls:25,policies:29,triggers:34}});
 assert.throws(()=>verifyDatabaseReadiness(old,release12,old.instanceId,'v12'),/MISMATCH/);
 assert.throws(()=>verifyDatabaseReadiness(old,{expectedSchemaFingerprint:SCHEMA11.fingerprint,databaseReadinessMigration:SCHEMA11.revision},old.instanceId,'v12'),/MISMATCH/);
});

/** Execute the actual production function with synthetic identity pins. Only the
 * two public identity digests and relative module paths change in this temporary
 * copy; schema, configuration, phone derivation and receipt guards are unchanged. */
async function productionFixture(t){
 const root=mkdtempSync(join(tmpdir(),'dlkt-attestation-fixture-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const instance='a1111111-2222-4333-8444-555555555555',project='abcdefghijklmnopqrst';
 let source=readFileSync(new URL('../lib/production-attestation.mjs',import.meta.url),'utf8');
 for(const [name,value] of [['INSTANCE_HASH',instance],['PROJECT_REF_HASH',project]]){
  const pattern=new RegExp("const "+name+" = '[a-f0-9]{64}';",'u');assert.match(source,pattern);
  source=source.replace(pattern,"const "+name+" = '"+sha256(value)+"';");
 }
 for(const [relative,target] of [['./source-integrity.mjs','../lib/source-integrity.mjs'],['../source/src/push/compact.mjs','../source/src/push/compact.mjs']]){
  assert.ok(source.includes("'"+relative+"'"));source=source.replace("'"+relative+"'",JSON.stringify(new URL(target,import.meta.url).href));
 }
 const path=join(root,'production-attestation.mjs');writeFileSync(path,source);
 const module=await import(pathToFileURL(path).href);
 const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_PROJECT_ID:module.PROJECT_ID,VERCEL_OIDC_TOKEN:'synthetic-fixture-oidc',
  DLKT_INFO_DATABASE_INSTANCE_ID:instance,DLKT_INFO_SUPABASE_PROJECT_REF:project,DLKT_INFO_SUPABASE_URL:'https://'+project+'.supabase.co',
  DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',DLKT_INFO_DATA_FOUNDATION_READY:'1',DLKT_INFO_AUTH_ENABLED:'1',
  DLKT_INFO_ACCOUNT_BRIDGE_ENABLED:'1',DLKT_INFO_AUTH_EMAIL_READY:'1',DLKT_INFO_REAL_DATA_ENABLED:'0',DLKT_INFO_SOURCE_ACQUISITION_ENABLED:'0',DLKT_INFO_DELIVERY_WORKERS_ENABLED:'0',
  DLKT_INFO_CONNECTIONS_ORIGIN:'https://www.dlkt.info',DLKT_INFO_CONNECTIONS_TOKEN_KEY:Buffer.alloc(32,77).toString('base64url'),
  DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS:instance,DLKT_INFO_PUSH_PILOT_KEY:Buffer.from(Array.from({length:32},(_,index)=>index)).toString('base64url')};
 const calls=[];
 const run=async(value,changes={},manifest=release12)=>module.attestProduction(manifest,{...env,...changes},async(url,options)=>{
  calls.push({url,options});assert.equal(url,env.DLKT_INFO_SUPABASE_URL+'/rest/v1/rpc/dlkt_info_read_database_readiness');
  assert.equal(options.method,'POST');assert.equal(options.body,'{}');assert.equal(options.cache,'no-store');
  return new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
 });
 return {env,instance,calls,run};
}
test('production attestation preserves the configured private phone pilot on current v12 and the exact v11 transition',async t=>{
 const f=await productionFixture(t),snapshot={...f.env};
 const {privatePhoneEnvironment}=await import('../source/src/push/compact.mjs');
 const keys=privatePhoneEnvironment(f.env),transitionKeys=privatePhoneEnvironment({...f.env,DLKT_INFO_SCHEMA_TRANSITION_V12:'1'});
 assert.ok(keys);assert.ok(transitionKeys);
 for(const name of ['DLKT_INFO_PUSH_WORKER_KEY','DLKT_INFO_PUSH_STORAGE_KEY','DLKT_INFO_PUSH_RUN_SECRET','DLKT_INFO_PUSH_VAPID_PRIVATE_KEY','DLKT_INFO_PUSH_VAPID_PUBLIC_KEY'])assert.equal(transitionKeys[name],keys[name]);
 await f.run(schemaReadiness(SCHEMA12,f.instance));
 await f.run(schemaReadiness(SCHEMA12,f.instance),{DLKT_INFO_SCHEMA_TRANSITION_V12:'1'});
 await f.run(schemaReadiness(SCHEMA11,f.instance),{DLKT_INFO_SCHEMA_TRANSITION_V12:'1'});
 const {DLKT_INFO_PUSH_PILOT_KEY:_master,...legacy}=keys;
 await f.run(schemaReadiness(SCHEMA12,f.instance),{...legacy,DLKT_INFO_PUSH_PILOT_KEY:undefined});
 assert.equal(f.calls.length,4);assert.deepEqual(f.env,snapshot);
});
test('production v12 transition ignores false and legacy flags and keeps identity, receipt and phone-key failures closed',async t=>{
 const f=await productionFixture(t),prior=schemaReadiness(SCHEMA11,f.instance),current=schemaReadiness(SCHEMA12,f.instance);
 for(const flag of [undefined,'0','true','yes'])await assert.rejects(f.run(prior,{DLKT_INFO_SCHEMA_TRANSITION_V12:flag}),/BUILD_DATABASE_ATTESTATION_MISMATCH/);
 await assert.rejects(f.run(prior,{DLKT_INFO_SCHEMA_TRANSITION_V10:'1'}),/BUILD_PUSH_CAPABILITY_MISMATCH/);
 await assert.rejects(f.run({...current,counts:{...current.counts,relationsTotal:40}}),/BUILD_DATABASE_ATTESTATION_MISMATCH/);
 await assert.rejects(f.run({...current,activationReceipt:'f'.repeat(64)}),/BUILD_DATABASE_RECEIPT/);
 const {privatePhoneEnvironment}=await import('../source/src/push/compact.mjs'),keys=privatePhoneEnvironment(f.env);
 await assert.rejects(f.run(current,{...keys,DLKT_INFO_PUSH_PILOT_KEY:undefined,DLKT_INFO_PUSH_VAPID_PUBLIC_KEY:'invalid'}),/BUILD_PUSH_CAPABILITY_MISMATCH/);
 const before=f.calls.length;
 await assert.rejects(f.run(current,{DLKT_INFO_DATABASE_INSTANCE_ID:'foreign'}),/PRODUCTION_IDENTITY_MISMATCH/);
 assert.equal(f.calls.length,before);
});
