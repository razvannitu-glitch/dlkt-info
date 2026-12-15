import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';

const requireSource=createRequire(new URL('../../source/package.json',import.meta.url));
const {PGlite}=requireSource('@electric-sql/pglite');
const migrations=new URL('../../source/supabase/migrations/',import.meta.url);
const migrationName='20261215121617_history_canonical_scalar_fastpath.sql';
const signature='dlkt_info_private.history_canonical(jsonb)';
const baselineHash='272f02c7b4656bef01f57347fee399d3d22ce3bcdd5ead37027ec0a31146fb0b';
const candidateHash='44ce7de8ae8150c1d04bc09369ff1648bb08c392080c8225183642bceb64a22f';
const fingerprint='77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea';
const revision='20261214192834_dlkt_info_news_reading_plan';
const sha=value=>createHash('sha256').update(value).digest('hex');

test('exact canonical wrappers roundtrip and reject repeated application without state changes',async t=>{
 const db=new PGlite();await db.waitReady;
 const previousFetch=globalThis.fetch;
 globalThis.fetch=async()=>{throw new Error('ISOLATED_CANONICAL_GUARD_LAB_NETWORK_FORBIDDEN');};
 const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0].value;
 const state=async()=>{
  const definition=await scalar(`select to_jsonb(p)||jsonb_build_object('ownerName',pg_get_userbyid(p.proowner)) value
   from pg_proc p where p.oid=$1::regprocedure`,[signature]);
  assert.ok(definition,'the existing function must be present');
  const {prosrc,...metadata}=definition;
  await db.exec('set role anon');
  let readiness;
  try{readiness=await scalar('select public.dlkt_info_read_database_readiness() value');}
  finally{await db.exec('reset role');}
  return {prosrc,hash:sha(prosrc),metadata,readiness};
 };
 try{
  // The existing database fixture bootstrap, replayed only into this in-memory database.
  await db.exec("create role anon noinherit;create role authenticated noinherit;create role service_role noinherit bypassrls;create role untrusted_visitor noinherit;grant usage on schema public to anon,authenticated,service_role,untrusted_visitor;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb not null default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;");
  // Reconstruct the state immediately before this migration, even after later releases.
  const migration=await readFile(new URL(migrationName,migrations),'utf8');
  for(const name of (await readdir(migrations)).filter(name=>name.endsWith('.sql')&&name<migrationName).sort())
   await db.exec(await readFile(new URL(name,migrations),'utf8'));
  // Execute the reviewed files byte-for-byte; never substitute an extracted function body.
  const forward=await readFile(new URL('./news-reading-plan-canonical-forward.sql',import.meta.url),'utf8');
  const rollback=await readFile(new URL('./news-reading-plan-canonical-rollback.sql',import.meta.url),'utf8');
  assert.equal(migration,forward,'deployed migration must match the reviewed forward statement');
  const before=await state();
  assert.equal(before.hash,baselineHash);
  assert.equal(before.metadata.ownerName,'postgres');
  assert.equal(before.readiness.ready,true);
  assert.equal(before.readiness.schemaFingerprint,fingerprint);
  assert.equal(before.readiness.schemaRevision,revision);
  assert.equal(Object.values(before.readiness.checks).every(Boolean),true);

  await db.exec(forward);
  const applied=await state();
  assert.equal(applied.hash,candidateHash);
  assert.notEqual(applied.prosrc,before.prosrc);
  assert.deepEqual(applied.metadata,before.metadata,'OID, owner, ACL and every other pg_proc attribute remain unchanged');
  assert.deepEqual(applied.readiness,before.readiness,'the complete readiness receipt remains unchanged');

  await assert.rejects(db.exec(forward),{code:'55000',message:'HISTORY_CANONICAL_BASELINE_MISMATCH'});
  assert.deepEqual(await state(),applied,'repeated forward cannot alter the accepted candidate');

  await db.exec(rollback);
  assert.deepEqual(await state(),before,'rollback restores the exact original bytes, metadata and readiness');

  await assert.rejects(db.exec(rollback),{code:'55000',message:'HISTORY_CANONICAL_BASELINE_MISMATCH'});
  assert.deepEqual(await state(),before,'repeated rollback cannot alter the restored baseline');
  t.diagnostic(JSON.stringify({kind:'isolated-PGlite-canonical-wrapper-roundtrip',
   forwardSha256:sha(forward),rollbackSha256:sha(rollback),baselineProsrcSha256:baselineHash,
   candidateProsrcSha256:candidateHash,forwardPassed:true,repeatedForwardRejected:'55000',
   rollbackPassed:true,repeatedRollbackRejected:'55000',metadataPreserved:true,readinessPreserved:true,
   benchmarkRepeated:false,externalDatabaseUsed:false}));
 }finally{globalThis.fetch=previousFetch;await db.close();}
});
