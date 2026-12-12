import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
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
