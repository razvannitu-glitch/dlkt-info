import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {publicSnapshotDigest} from '../../source/.build/src/iceo/refresh-ledger.js';
import {buildNewsCorpus} from '../../source/.build/src/iceo/news-corpus.js';
import {newsReadingPlanDigest,newsReadingPlanScopeDigest,validNewsReadingPlan} from '../../source/.build/src/iceo/news-reading-plan.js';
import {EXPECTED_SCHEMA_FINGERPRINT} from '../../source/.build/src/provisioning/readiness-manifest.js';
import {article,snapshot,iso} from '../../source/tests/fixtures/news-corpus.mjs';
import {planFixture} from '../../source/tests/fixtures/news-reading-plan.mjs';

// Resolve the existing, locked source dependency; this lab has no separate install.
const requireSource=createRequire(new URL('../../source/package.json',import.meta.url));
const {PGlite}=requireSource('@electric-sql/pglite');
const migrations=new URL('../../source/supabase/migrations/',import.meta.url);
const migrationName='20261215121617_history_canonical_scalar_fastpath.sql';
const candidateUrl=new URL('./news-reading-plan-canonical.sql',import.meta.url);
const writer='test-only-canonical-lab-writer-123456789012345678901234567890';
const sha=value=>createHash('sha256').update(value).digest('hex');
const canonicalSignature='dlkt_info_private.history_canonical(jsonb)';
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const canonicalInputs=[
 {name:'SQL NULL',json:null}, {name:'JSON null',json:'null'},
 {name:'booleans',json:'[true,false]'},
 {name:'numeric spellings',json:'[0,-0,1.00,-123.4500,1e30,1e-20,9007199254740993]'},
 {name:'string escapes and unicode',json:JSON.stringify('București 東京 العربية café e\u0301 " \\ \n \t')},
 {name:'empty containers',json:'[{},{"x":[]},[]]'},
 {name:'C key ordering and nesting',json:JSON.stringify({z:[null,true,42,{nested:[[],{},'x']}],
  '10':'ten','2':'two',A:'upper',a:'lower','é':'accent','東京':'unicode','a"\\':'escaped'})},
];

test('isolated canonical differential preserves admission and reports paired600/1012 timings',async t=>{
 const db=new PGlite();await db.waitReady;
 const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0].value;
 const asAnon=async fn=>{await db.exec('set role anon');try{return await fn();}finally{await db.exec('reset role');}};
 const rpc=(sql,args=[])=>asAnon(()=>scalar(sql,args));
 const header=value=>db.query("select set_config('request.headers',$1,false)",[JSON.stringify(value)]);
 const count=()=>scalar('select count(*)::integer value from dlkt_info_private.news_reading_plans');
 const put=plan=>rpc('select public.dlkt_info_news_reading_plan($1,$2,$3::jsonb) value',
  ['put',newsReadingPlanDigest(plan),JSON.stringify(plan)]);
 const readiness=()=>rpc('select public.dlkt_info_read_database_readiness() value');
 const functionMetadata=()=>scalar(`select (to_jsonb(p)-'prosrc')||jsonb_build_object(
  'ownerName',pg_get_userbyid(p.proowner),'languageName',l.lanname) value
  from pg_proc p join pg_language l on l.oid=p.prolang where p.oid=$1::regprocedure`,[canonicalSignature]);
 const canonical=async json=>(await db.query(`select dlkt_info_private.history_canonical($1::jsonb) canonical,
  dlkt_info_private.history_digest($1::jsonb) digest`,[json])).rows[0];
 const previousFetch=globalThis.fetch;
 globalThis.fetch=async()=>{throw new Error('ISOLATED_CANONICAL_LAB_NETWORK_FORBIDDEN');};
 try{
  // Same bootstrap and real migration replay as news-reading-plan-storage.test.mjs.
  await db.exec("create role anon noinherit;create role authenticated noinherit;create role service_role noinherit bypassrls;create role untrusted_visitor noinherit;grant usage on schema public to anon,authenticated,service_role,untrusted_visitor;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb not null default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;");
  // Reconstruct the state immediately before this migration, even after later releases.
  const migration=await readFile(new URL(migrationName,migrations),'utf8');
  for(const name of (await readdir(migrations)).filter(name=>name.endsWith('.sql')&&name<migrationName).sort())
   await db.exec(await readFile(new URL(name,migrations),'utf8'));
  const baselineSql=await scalar('select pg_get_functiondef($1::regprocedure) value',[canonicalSignature]);
  const candidateSql=await readFile(candidateUrl,'utf8');
  assert.notEqual(candidateSql,baselineSql);
  assert.ok(migration.includes(candidateSql),'migration must include the benchmarked definition');
  const bodyHashes={
   baseline:'272f02c7b4656bef01f57347fee399d3d22ce3bcdd5ead37027ec0a31146fb0b',
   candidate:'44ce7de8ae8150c1d04bc09369ff1648bb08c392080c8225183642bceb64a22f',
  };
  const bodyHash=async()=>sha(await scalar('select prosrc as value from pg_proc where oid=$1::regprocedure',[canonicalSignature]));
  assert.equal(await bodyHash(),bodyHashes.baseline,'bootstrap must produce the original function');
  const metadata=await functionMetadata(),receipt=await readiness();
  assert.equal(receipt.ready,true);assert.equal(receipt.schemaFingerprint,EXPECTED_SCHEMA_FINGERPRINT);
  assert.equal(Object.values(receipt.checks).every(Boolean),true);
  const baselineCanonical=await Promise.all(canonicalInputs.map(input=>canonical(input.json)));
  assert.deepEqual(baselineCanonical[0],{canonical:null,digest:null},'SQL NULL remains strict');
  assert.equal(baselineCanonical[1].canonical,'null','JSON null remains a JSON scalar');
  for(let i=1;i<baselineCanonical.length;i++)assert.equal(baselineCanonical[i].digest,sha(baselineCanonical[i].canonical));
  const existingVector={z:['București','東京','ar العربية','quote " and \\',null,true,42],a:{revision:1,name:'café'}};
  assert.equal((await canonical(JSON.stringify(existingVector))).digest,publicSnapshotDigest(existingVector));
  const functions={baseline:baselineSql,candidate:candidateSql};
  const apply=async variant=>{
   await db.exec(functions[variant]);
   assert.equal(await bodyHash(),bodyHashes[variant],variant+' must use the exact expected function body');
   assert.deepEqual(await functionMetadata(),metadata,variant+' preserves OID, owner, ACL and function attributes');
   assert.deepEqual(await readiness(),receipt,variant+' preserves the complete readiness receipt');
  };
  await apply('candidate');
  for(let i=0;i<canonicalInputs.length;i++){
   const actual=await canonical(canonicalInputs[i].json),expected=baselineCanonical[i];
   assert.deepEqual(actual,expected,canonicalInputs[i].name);
   if(expected.canonical!==null)assert.deepEqual(Buffer.from(actual.canonical),Buffer.from(expected.canonical));
  }
  for(const variant of ['baseline','candidate']){
   await apply(variant);
   await assert.rejects(canonical('{"broken":'),{code:'22P02'});
  }
  await db.query('insert into dlkt_info_private.share_archive_writer(key_hash) values($1)',[sha(writer)]);
  await header({'x-dlkt-share-write':writer});

  for(const groups of [600,1012]){
   await apply('baseline');
   await db.exec('truncate dlkt_info_private.news_reading_plans,dlkt_info_private.news_corpus_epochs,dlkt_info_private.public_refresh_state,dlkt_info_private.public_refresh_runs;insert into dlkt_info_private.public_refresh_state(singleton) values(true)');
   const now=Date.now(),cards=Array.from({length:groups},(_,index)=>article(2000+index,{now}));
   const value=snapshot(cards,now),corpus=buildNewsCorpus(value,[],now);
   const lease=await rpc('select public.dlkt_info_claim_public_refresh($1::uuid,$2::jsonb) value',[randomUUID(),JSON.stringify({kind:'manual'})]);
   assert.equal(lease.state,'claimed');
   await rpc('select public.dlkt_info_stage_news_corpus($1::uuid,$2::bigint,$3::jsonb,$4,null) value',
    [lease.leaseToken,lease.fence,JSON.stringify(corpus),publicSnapshotDigest(corpus)]);
   await rpc('select public.dlkt_info_publish_public_snapshot($1::uuid,$2::bigint,$3::jsonb,$4) value',
    [lease.leaseToken,lease.fence,JSON.stringify(value),publicSnapshotDigest(value)]);
   const origin=await rpc('select public.dlkt_info_read_news_corpus($1::bigint) value',[lease.fence]);
   const plan=await planFixture(origin,{startedAt:now,context:{language:'en',cityId:'683506',countryCode:'RO',filter:'all',sourceScope:'all',period:'recent'}});
   assert.equal(validNewsReadingPlan(plan,now),true);
   assert.equal(plan.groups.length,groups);assert.equal(plan.articleTotal,groups);
   assert.equal(plan.groups.reduce((n,group)=>n+group.sources.length,0),groups);
   const serialized=JSON.stringify(plan),baselinePlanCanonical=await canonical(serialized);
   assert.equal(baselinePlanCanonical.digest,newsReadingPlanDigest(plan));
   const next=structuredClone(plan);next.startedAt=iso(Date.parse(plan.startedAt)+1);next.expiresAt=iso(Date.parse(plan.expiresAt)+1);
   assert.equal(validNewsReadingPlan(next,now),true);
   assert.notEqual(newsReadingPlanDigest(next),newsReadingPlanDigest(plan));
   assert.equal(newsReadingPlanScopeDigest(next),newsReadingPlanScopeDigest(plan));
   let expectedReceipt,retainedJsonBytes;
   const samples={baseline:{fresh:[],scopeReuse:[]},candidate:{fresh:[],scopeReuse:[]}};
   // One unmeasured warmup per variant; three paired measured rounds, alternating order.
   // Both fresh admission and changed-ID scope reuse execute the real full validation.
   for(let round=-1;round<3;round++){
    const order=round%2===0?['baseline','candidate']:['candidate','baseline'];
    for(const variant of order){
     await apply(variant);
     assert.deepEqual(await canonical(serialized),baselinePlanCanonical,variant+' full-plan canonical bytes and digest');
     await db.exec('truncate dlkt_info_private.news_reading_plans');
     const started=performance.now(),accepted=await put(plan),freshMs=performance.now()-started;
     assert.deepEqual(accepted.plan,plan);assert.equal(accepted.handle.id,newsReadingPlanDigest(plan));
     expectedReceipt??=accepted;assert.deepEqual(accepted,expectedReceipt);
     const reuseStarted=performance.now(),reused=await put(next),reuseMs=performance.now()-reuseStarted;
     assert.deepEqual(reused,expectedReceipt,'same scope must retain the first canonical plan');
     assert.equal(await count(),1);
     const retained=await scalar('select byte_size value from dlkt_info_private.news_reading_plans');
     retainedJsonBytes??=retained;assert.equal(retained,retainedJsonBytes);
     if(round>=0){samples[variant].fresh.push(freshMs);samples[variant].scopeReuse.push(reuseMs);}
    }
   }
   // A baseline-created row must survive replacement without a write or freshness restamp.
   await apply('baseline');await db.exec('truncate dlkt_info_private.news_reading_plans');
   assert.deepEqual(await put(plan),expectedReceipt);
   const storedRow=()=>scalar(`select jsonb_build_object('id',id,'scope',scope_id,'createdAt',created_at,
    'expiresAt',expires_at,'bytes',byte_size,'xmin',xmin::text) value from dlkt_info_private.news_reading_plans`);
   const beforeReplacement=await storedRow();await apply('candidate');
   assert.deepEqual(await rpc('select public.dlkt_info_news_reading_plan($1,$2,null) value',['read',newsReadingPlanDigest(plan)]),plan);
   assert.deepEqual(await storedRow(),beforeReplacement,'replacement and read cannot rewrite an accepted row');
   // Mutations recompute the envelope ID, so a valid existing scope cannot bypass rejection.
   const invalidCases=[
    ['last source immutable digest',input=>{const sources=input.groups.at(-1).sources;sources.at(-1).immutableDigest='0'.repeat(64);}],
    ['forbidden publisher text',input=>{input.groups[0].sources[0].title='Controlled forbidden retained text';}],
    ['article count',input=>{input.articleTotal++;}],
   ];
   const rejectionCodes={};
   for(const variant of ['baseline','candidate']){
    await apply(variant);rejectionCodes[variant]=[];
    for(const [name,mutate] of invalidCases){
     const invalid=structuredClone(next);mutate(invalid);
     await assert.rejects(put(invalid),error=>{rejectionCodes[variant].push(error.code);assert.equal(error.code,'22023',variant+' '+name);return true;});
     assert.equal(await count(),1,'rejected input cannot insert or replace a plan');
    }
    await header({});
    try{await assert.rejects(put(plan),{code:'42501'});}finally{await header({'x-dlkt-share-write':writer});}
    assert.deepEqual(await rpc('select public.dlkt_info_news_reading_plan($1,$2,null) value',['read',newsReadingPlanDigest(plan)]),plan);
   }
   assert.deepEqual(rejectionCodes.candidate,rejectionCodes.baseline);
   t.diagnostic(JSON.stringify({kind:'isolated-PGlite-canonical-differential',groups,originals:groups,
    requestJsonBytes:Buffer.byteLength(serialized),retainedJsonBytes,planDigest:newsReadingPlanDigest(plan),
    pairedRounds:3,warmupRounds:1,order:'alternating',timingUnit:'milliseconds',timingScope:'in-process RPC including serialization and role switching',
    samples,medians:{baseline:{fresh:median(samples.baseline.fresh),scopeReuse:median(samples.baseline.scopeReuse)},
     candidate:{fresh:median(samples.candidate.fresh),scopeReuse:median(samples.candidate.scopeReuse)}},
    acceptance:'bytes/digests/receipts/rejections/metadata/readiness equal; no timing threshold'}));
  }
  await apply('baseline');
  t.diagnostic(JSON.stringify({kind:'isolated-PGlite-canonical-equivalence',canonicalCases:canonicalInputs.length,
   existingTypeScriptVector:true,malformedJsonRejected:true,negativePlanCasesPerSize:3,missingWriterDenied:true,
   sql:{baselineSha256:sha(baselineSql),candidateSha256:sha(candidateSql)},readinessFingerprint:receipt.schemaFingerprint,
   limitation:'Synthetic in-memory single-connection execution; no production transport, locks or concurrency measured'}));
 }finally{globalThis.fetch=previousFetch;await db.close();}
});
