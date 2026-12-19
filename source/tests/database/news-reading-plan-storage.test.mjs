import assert from 'node:assert/strict';
import {before,beforeEach,after,test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {publicSnapshotDigest} from '../../.build/src/iceo/refresh-ledger.js';
import {buildNewsCorpus} from '../../.build/src/iceo/news-corpus.js';
import {cardContent} from '../../.build/src/iceo/card-validation.js';
import {NEWS_SOURCES} from '../../.build/src/iceo/news-sources.js';
import {newsReadingPlanDigest,newsReadingPlanScopeDigest,validNewsReadingPlan,NEWS_READING_PLAN_MAX_ROWS,NEWS_READING_PLAN_TOTAL_BYTES} from '../../.build/src/iceo/news-reading-plan.js';
import {createNewsReadingPlanStore} from '../../.build/src/iceo/news-reading-plan-store.js';
import {EXPECTED_SCHEMA_FINGERPRINT} from '../../.build/src/provisioning/readiness-manifest.js';
import {article,snapshot,local,iso,hash,epoch} from '../fixtures/news-corpus.mjs';
import {planFixture} from '../fixtures/news-reading-plan.mjs';

const writer='test-only-reading-plan-writer-123456789012345678901234567890';
const sha=text=>createHash('sha256').update(text).digest('hex');
const roundMigration='20261219105100_dlkt_info_reading_plan_round_integrity.sql';
let db,baseline,latest,beforeRoundRpc,afterRoundRpc,beforeRoundReadiness;
const roundRpcMetadata=()=>scalar("select jsonb_build_object('metadata',to_jsonb(p)-'prosrc','sha',encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),'comment',obj_description(p.oid,'pg_proc')) value from pg_proc p where p.oid='public.dlkt_info_news_reading_plan(text,text,jsonb)'::regprocedure");
const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0].value;
async function asRole(role,fn){await db.exec('set role '+role);try{return await fn();}finally{await db.exec('reset role');}}
const rpc=(sql,args=[])=>asRole('anon',()=>scalar(sql,args));
const put=async plan=>{try{return await rpc('select public.dlkt_info_news_reading_plan($1,$2,$3::jsonb) value',['put',newsReadingPlanDigest(plan),JSON.stringify(plan)]);}catch(error){error.message+=' '+(error.where??'');throw error;}};
const read=id=>rpc('select public.dlkt_info_news_reading_plan($1,$2,null) value',['read',id]);
const count=()=>scalar('select count(*)::integer value from dlkt_info_private.news_reading_plans');
async function stage(cards,locals,now){
 const value=snapshot(cards,now),corpus=buildNewsCorpus(value,locals,now);
 await db.exec('update dlkt_info_private.public_refresh_state set successful_slot=-1');
 const lease=await rpc('select public.dlkt_info_claim_public_refresh($1::uuid,$2::jsonb) value',[randomUUID(),JSON.stringify({kind:'manual'})]);assert.equal(lease.state,'claimed');
 await rpc('select public.dlkt_info_stage_news_corpus($1::uuid,$2::bigint,$3::jsonb,$4,null) value',[lease.leaseToken,lease.fence,JSON.stringify(corpus),publicSnapshotDigest(corpus)]);
 await rpc('select public.dlkt_info_publish_public_snapshot($1::uuid,$2::bigint,$3::jsonb,$4) value',[lease.leaseToken,lease.fence,JSON.stringify(value),publicSnapshotDigest(value)]);
 return rpc('select public.dlkt_info_read_news_corpus($1::bigint) value',[lease.fence]);
}
const fixture=async({cards,locals=[],context}={})=>{
 const now=Date.now(),origin=await stage(cards??[article(100,{now}),article(101,{now})],locals,now);
 return planFixture(origin,{startedAt:now,...(context?{context}:{})});
};
before(async()=>{
 db=new PGlite();await db.waitReady;
 await db.exec("create role anon noinherit;create role authenticated noinherit;create role service_role noinherit bypassrls;create role untrusted_visitor noinherit;grant usage on schema public to anon,authenticated,service_role,untrusted_visitor;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb not null default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;");
 for(const name of (await readdir('supabase/migrations')).filter(name=>name.endsWith('.sql')).sort()){
  if(name==='20261214192834_dlkt_info_news_reading_plan.sql')baseline=await scalar('select public.dlkt_info_read_database_readiness() value');
  if(name===roundMigration){beforeRoundRpc=await roundRpcMetadata();beforeRoundReadiness=await scalar('select public.dlkt_info_read_database_readiness() value');}
  await db.exec(await readFile('supabase/migrations/'+name,'utf8'));
  if(name===roundMigration)afterRoundRpc=await roundRpcMetadata();
 }
 latest=await scalar('select public.dlkt_info_read_database_readiness() value');
 await db.query('insert into dlkt_info_private.share_archive_writer(key_hash) values($1)',[sha(writer)]);
});
beforeEach(async()=>{
 await db.exec('reset role;truncate dlkt_info_private.news_reading_plans,dlkt_info_private.news_corpus_epochs,dlkt_info_private.public_refresh_state,dlkt_info_private.public_refresh_runs;insert into dlkt_info_private.public_refresh_state(singleton) values(true)');
 await db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-dlkt-share-write':writer})]);
});
after(async()=>{await db?.close();});

test('complete migration attests v12, and capability accepts only the exact ready v11/v12 receipt',async()=>{
 assert.equal(baseline.ready,true);assert.equal(baseline.schemaFingerprint,'af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223');
 assert.equal(latest.ready,true);assert.equal(latest.schemaFingerprint,EXPECTED_SCHEMA_FINGERPRINT);
 const env={DLKT_INFO_SUPABASE_PROJECT_REF:'a'.repeat(20),DLKT_INFO_SUPABASE_URL:'https://'+'a'.repeat(20)+'.supabase.co',DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(30),DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:writer,DLKT_INFO_DATABASE_INSTANCE_ID:latest.instanceId};
 let current=baseline,clock=Date.now(),calls=0;
 const store=createNewsReadingPlanStore(env,async(url)=>{assert.ok(String(url).endsWith('/dlkt_info_read_database_readiness'));calls++;return Response.json(current);},()=>clock);
 assert.equal(await store.capability(),'previous-schema');current=latest;assert.equal(await store.capability(),'previous-schema');assert.equal(calls,1);
 clock+=10001;assert.equal(await store.capability(),'ready');assert.equal(calls,2);
 for(const invalid of [{...latest,ready:false,activationReceipt:null},{...latest,schemaFingerprint:'a'.repeat(64)},{...latest,activationReceipt:'a'.repeat(64)},{...latest,instanceId:randomUUID()},{...latest,counts:{...latest.counts,relationsTotal:0}}]){
  const unavailable=createNewsReadingPlanStore(env,async()=>Response.json(invalid),()=>clock);await assert.rejects(unavailable.capability(),{code:'NEWS_READING_PLAN_UNAVAILABLE'});
 }
 const denied=createNewsReadingPlanStore(env,async()=>new Response('missing RPC',{status:404}),()=>clock);await assert.rejects(denied.capability(),{code:'NEWS_READING_PLAN_UNAVAILABLE'});
});

test('all caller roles lack table access and missing writer authority cannot read or create a plan',async()=>{
 for(const role of ['anon','authenticated','service_role','untrusted_visitor']){
  await assert.rejects(asRole(role,()=>db.exec('select * from dlkt_info_private.news_reading_plans')),{code:'42501'});
  await assert.rejects(asRole(role,()=>db.exec('select dlkt_info_private.purge_news_reading_plans()')),{code:'42501'});
 }
 assert.equal(await scalar("select relrowsecurity value from pg_class where oid='dlkt_info_private.news_reading_plans'::regclass"),true);
 await db.query("select set_config('request.headers','{}',false)");await assert.rejects(read('a'.repeat(64)),{code:'42501'});assert.equal(await count(),0);
});

test('exact canonical scope reuses the first start/order while distinct language contexts remain separate',async()=>{
 const plan=await fixture(),accepted=await put(plan);assert.deepEqual(accepted.plan,plan);assert.equal(accepted.handle.id,newsReadingPlanDigest(plan));
 assert.equal(await scalar('select dlkt_info_private.history_digest($1::jsonb) value',[JSON.stringify(plan)]),newsReadingPlanDigest(plan),'numeric IPTC count keys use the same textual lexical order in SQL and TypeScript');
 const next=structuredClone(plan);next.startedAt=iso(Date.parse(plan.startedAt)+1);next.expiresAt=iso(Date.parse(plan.expiresAt)+1);
 assert.notEqual(newsReadingPlanDigest(next),accepted.handle.id);assert.equal(newsReadingPlanScopeDigest(next),newsReadingPlanScopeDigest(plan));
 const reused=await put(next);assert.deepEqual(reused,accepted);assert.equal(await count(),1);
 for(const language of ['zh-Hans','zh-Hant']){const other=structuredClone(next);other.context.language=language;assert.equal(validNewsReadingPlan(other,Date.now()),true);assert.equal((await put(other)).plan.context.language,language);}
 assert.equal(await count(),3);assert.deepEqual(await put(plan),accepted);
});

for(const priorGeneration of ['geo13','geo14','geo15','geo16','geo17','geo18','geo19','geo20'])test('geo21 retains separate immutable scopes from '+priorGeneration+' for the same corpus and reader',async()=>{
 const draft=await fixture();
 const older={...draft,orderVersion:'dlkt-nf-v2-finite-selection-20261216-r30-'+priorGeneration};
 const current={...draft,orderVersion:'dlkt-nf-v2-finite-selection-20261216-r30-geo21'};
 assert.ok(validNewsReadingPlan(older,Date.now())&&validNewsReadingPlan(current,Date.now()));
 assert.notEqual(newsReadingPlanScopeDigest(older),newsReadingPlanScopeDigest(current));
 const prior=await put(older),active=await put(current);
 assert.notEqual(prior.handle.id,active.handle.id);
 assert.deepEqual(await read(prior.handle.id),older);
 assert.deepEqual(await read(active.handle.id),current);
 assert.deepEqual(await put(current),active);
 assert.equal(await count(),2);
});

test('append-only round admission patch preserves exact function metadata, ACL, comment and v12 readiness; rerun fails closed',async()=>{
 assert.equal(beforeRoundRpc.sha,'af0ee8f24425d342f533339759f56676eebf77098ce2b5f85544efdbc6ee2530');
 assert.equal(afterRoundRpc.sha,'567d2d5514e7ff70689351169e19e0ef23bc791c43b7731439132d5783b79234');
 assert.deepEqual(afterRoundRpc.metadata,beforeRoundRpc.metadata);assert.equal(afterRoundRpc.comment,beforeRoundRpc.comment);
 assert.deepEqual(latest,beforeRoundReadiness);
 await assert.rejects(db.exec(await readFile('supabase/migrations/'+roundMigration,'utf8')),{code:'55000',message:'NEWS_READING_PLAN_ROUND_BASELINE_MISMATCH'});
 assert.deepEqual(await roundRpcMetadata(),afterRoundRpc);assert.deepEqual(await scalar('select public.dlkt_info_read_database_readiness() value'),latest);
});

// Real origin cards, individually distinct categories/publishers/topics except
// for the explicitly selected collision. Use the planner's admitted ordering,
// then alter only the package boundaries (no synthetic original or source key).
const geographicContext={language:'en',cityId:null,countryCode:'GB',filter:'all',sourceScope:'all',period:'recent',geographicHome:true};
function geographicCard(id,now,publisher,url,category,topic,title){
 const value=article(id,{now,category});
 const source=NEWS_SOURCES.find(source=>source.topic===topic&&source.id!=='editorial-frontpage');assert.ok(source);
 Object.assign(value,{publisher,sourceUrl:url,identity:url,id:hash(url).slice(0,24),topic,sourceIds:[source.id],attribution:'Source: '+publisher+'. Open the original publication.'},title?{title}:{});
 value.contentHash=hash(cardContent(value));return value;
}
for(const collision of ['category:13000000','publisher:dw','topic:science'])test('geo21 SQL rejects a repeated '+collision+' in one round while retaining genuine and geo19 receipts',async()=>{
 const now=Date.now(),science=geographicCard(140,now,'DW','https://www.dw.com/en/science/a-12514100','13000000','science');
 const other=collision.startsWith('category:')?geographicCard(142,now,'The Guardian','https://www.theguardian.com/technology/2026/dec/19/control-142','13000000','technology','Scientists announce a protein quantum computing laboratory experiment 142'):
  collision.startsWith('publisher:')?geographicCard(143,now,'DW','https://www.dw.com/en/sport/a-12514103','15000000','sport'):
   geographicCard(144,now,'The Guardian','https://www.theguardian.com/sport/2026/dec/19/control-144','15000000','science');
 const genuine=await fixture({cards:[science,other],context:geographicContext});
 genuine.orderVersion='dlkt-home-diversity-20261216-r30-geo21';
 const keys=group=>['category:'+(group.primaryCategory??group.categories[0]??'other'),...group.citationKeys];
 assert.equal(genuine.groups.length,2);assert.deepEqual(keys(genuine.groups[0]).filter(key=>keys(genuine.groups[1]).includes(key)),[collision]);
 assert.deepEqual(genuine.geographicPackages,{local:[],national:[],international:[1,1]});
 assert.ok(validNewsReadingPlan(genuine,Date.now()));
 const malformed=structuredClone(genuine);malformed.geographicPackages.international=[2];
 // The only bad field is the merged round. Recompute the immutable digest via
 // put(), exercising the actual database boundary rather than a JS mock.
 for(const version of ['geo20','geo21','geo100']){
  malformed.orderVersion='dlkt-home-diversity-20261216-r30-'+version;
  await assert.rejects(put(malformed),{code:'22023',message:/NEWS_READING_PLAN_ROUND_CONFLICT/});
  assert.equal(await count(),0);
 }
 const legacy={...malformed,orderVersion:'dlkt-home-diversity-20261215-r30-geo19'};
 const old=await put(legacy);assert.deepEqual(await read(old.handle.id),legacy);assert.deepEqual(await put(legacy),old);
 const accepted=await put(genuine);assert.deepEqual(accepted.plan,genuine);assert.deepEqual(await read(accepted.handle.id),genuine);
 assert.deepEqual(await put(genuine),accepted);assert.equal(await count(),2);
});

test('geo21 SQL admits a genuine multi-group round while retaining the separate geo20 receipt',async()=>{
 const now=Date.now(),science=geographicCard(146,now,'DW','https://www.dw.com/en/science/a-12514106','13000000','science'),
  sport=geographicCard(145,now,'The Guardian','https://www.theguardian.com/sport/2026/dec/19/control-145','15000000','sport');
 const plan=await fixture({cards:[science,sport],context:geographicContext});plan.orderVersion='dlkt-home-diversity-20261216-r30-geo21';
 assert.equal(plan.groups.length,2);assert.deepEqual(plan.geographicPackages,{local:[],national:[],international:[2]});
 assert.equal(validNewsReadingPlan(plan,Date.now()),true);
 const previous={...plan,orderVersion:'dlkt-home-diversity-20261216-r30-geo20'};
 assert.equal(validNewsReadingPlan(previous,Date.now()),true);
 const historical=await put(previous),current=await put(plan);
 assert.notEqual(historical.handle.id,current.handle.id);assert.equal(await count(),2);
 assert.deepEqual(await read(historical.handle.id),previous);assert.deepEqual(await put(previous),historical);
 assert.deepEqual(await read(current.handle.id),plan);assert.deepEqual(await put(plan),current);
});

test('source provenance includes local immutable content and forbidden retained publisher text fails atomically',async()=>{
 const now=Date.now(),entry=local(2,{now});
 const plan=await fixture({cards:[article(102,{now})],locals:[entry],context:{language:'ro',cityId:entry.city.id,countryCode:'RO',filter:'all',sourceScope:'all',period:'recent'}});
 assert.equal(validNewsReadingPlan(plan,Date.now()),true);
 for(const change of [
  value=>{value.groups.flatMap(group=>group.sources).find(source=>source.kind==='local').immutableDigest='a'.repeat(64);},
  value=>{value.groups[0].sources[0].title='Retained publisher wording is prohibited';},
  value=>{value.groups[0].sources[0].url='https://www.dw.com/en/forged-original/a-11223344';},
  value=>{value.groups[0].nf.body='Hidden text is prohibited';},
  value=>{value.articleTotal++;},
 ]){const invalid=structuredClone(plan);change(invalid);await assert.rejects(put(invalid),{code:'22023'});assert.equal(await count(),0);}
 assert.deepEqual((await put(plan)).plan,plan);
});

test('real SQL admission retains600 original references and reports its measured payload and latency',async context=>{
 const now=Date.now(),cards=Array.from({length:600},(_,index)=>article(2000+index,{now}));
 const plan=await fixture({cards});assert.equal(plan.articleTotal,600);assert.equal(plan.groups.length,600);
 const started=performance.now(),accepted=await put(plan),elapsedMs=performance.now()-started;
 assert.deepEqual(accepted.plan,plan);assert.equal(await count(),1);
 const retained=await scalar('select byte_size value from dlkt_info_private.news_reading_plans');assert.ok(retained<=4194304);
 context.diagnostic(JSON.stringify({kind:'controlled-local-PGlite-admission',originals:600,groups:600,requestJsonBytes:Buffer.byteLength(JSON.stringify(plan)),retainedJsonBytes:retained,elapsedMs:Math.round(elapsedMs)}));
});

test('existing admissible URLs above2048 bytes survive source-bound SQL admission',async()=>{
 const now=Date.now(),card=article(103,{now}),url='https://www.dw.com/en/'+('a'.repeat(2455))+'/a-12500103';
 card.sourceUrl=card.identity=url;card.id=hash(url).slice(0,24);card.contentHash=hash(cardContent(card));assert.ok(url.length>2048&&url.length<3000);
 const plan=await fixture({cards:[card]});assert.equal(validNewsReadingPlan(plan,Date.now()),true);assert.equal((await put(plan)).plan.groups[0].sources[0].url,url);
});

test('a process restart reads the exact receipt after physical corpus purge, without writes or freshness restamping',async()=>{
 const plan=await fixture(),accepted=await put(plan),before=await scalar("select jsonb_build_object('created',created_at,'expiry',expires_at,'xmin',xmin::text,'bytes',byte_size) value from dlkt_info_private.news_reading_plans");
 // Controlled physical purge reproduces the existing collector's removal of old epochs.
 await db.exec('delete from dlkt_info_private.news_corpus_epochs');assert.equal(await rpc('select public.dlkt_info_read_news_corpus($1::bigint) value',[plan.epoch]),null);
 assert.deepEqual(await read(accepted.handle.id),plan);assert.deepEqual(await read(accepted.handle.id),plan);
 const after=await scalar("select jsonb_build_object('created',created_at,'expiry',expires_at,'xmin',xmin::text,'bytes',byte_size) value from dlkt_info_private.news_reading_plans");assert.deepEqual(after,before);
 assert.deepEqual(await put(plan),accepted,'identical accepted receipt replay does not require the deleted corpus');
 const latestNow=Date.now();await stage([article(999,{now:latestNow})],[],latestNow);assert.deepEqual(await read(accepted.handle.id),plan,'new absent/revised originals do not overwrite historical references');
});

test('fixed expired receipts are unreadable and existing collector activity purges only expired manifests',async()=>{
 const live=await fixture(),accepted=await put(live),past=Date.now()-7_200_000;
 // A valid historical receipt constructed with the real planner at its original time, inserted as an admin clock fixture.
 const expired=await planFixture(epoch([article(110,{now:past})],[],{now:past,id:'8110'}),{startedAt:past});
 assert.equal(validNewsReadingPlan(expired,past),true);assert.equal(validNewsReadingPlan(expired,Date.now()),false);
 await db.query('insert into dlkt_info_private.news_reading_plans(id,scope_id,plan,expires_at,byte_size) values($1,$2,$3::jsonb,$4::timestamptz,octet_length(($3::jsonb)::text))',[newsReadingPlanDigest(expired),newsReadingPlanScopeDigest(expired),JSON.stringify(expired),expired.expiresAt]);
 assert.equal(await read(newsReadingPlanDigest(expired)),null);assert.equal(await count(),2,'read must not mutate even expired rows');
 const now=Date.now();await stage([article(111,{now})],[],now);assert.equal(await count(),1);assert.deepEqual(await read(accepted.handle.id),live);
});

test('aggregate capacity rejects new admission and preserves every accepted plan; occupied-byte fixtures do not allocate512MiB',async()=>{
 const plan=await fixture(),accepted=await put(plan);
 // Admin-only occupancy fixture. Each inserted row still satisfies canonical digest/scope/byte constraints.
 await db.query(`with raw as (select jsonb_set($1::jsonb,'{orderVersion}',to_jsonb('dlkt-capacity-'||i)) p from generate_series(1,$2::integer) i),
 payload as (select p,dlkt_info_private.history_digest(p) id,dlkt_info_private.history_digest(jsonb_build_object('epoch',p->'epoch','revision',p->'revision','corpusDigest',p->'corpusDigest','context',p->'context','orderVersion',p->'orderVersion')) scope from raw)
 insert into dlkt_info_private.news_reading_plans(id,scope_id,plan,expires_at,byte_size) select id,scope,p,(p->>'expiresAt')::timestamptz,octet_length(p::text) from payload`,[JSON.stringify(plan),NEWS_READING_PLAN_MAX_ROWS-1]);
 assert.equal(await count(),NEWS_READING_PLAN_MAX_ROWS);
 const next=structuredClone(plan);next.context.language='fr';await assert.rejects(put(next),{code:'54000'});assert.equal(await count(),NEWS_READING_PLAN_MAX_ROWS);assert.deepEqual(await read(accepted.handle.id),plan);
 assert.deepEqual(await put(plan),accepted,'existing plan still works at capacity');
 // Exercise the real aggregate admission branch with a controlled occupied-byte counter, avoiding a512MiB test allocation.
 // Production's size equality check is independently asserted before this temporary test-only constraint removal.
 await assert.rejects(db.exec('update dlkt_info_private.news_reading_plans set byte_size=byte_size+1'),{code:'23514'});
 await db.query('delete from dlkt_info_private.news_reading_plans where id<>$1',[accepted.handle.id]);
 const constraint=(await db.query("select conname from pg_constraint where conrelid='dlkt_info_private.news_reading_plans'::regclass and pg_get_constraintdef(oid) like '%byte_size = octet_length%' ")).rows[0].conname;
 await db.exec('alter table dlkt_info_private.news_reading_plans drop constraint '+constraint);
 try{
  const slots=NEWS_READING_PLAN_TOTAL_BYTES/4194304;
  await db.query(`with raw as (select jsonb_set($1::jsonb,'{orderVersion}',to_jsonb('dlkt-byte-capacity-'||i)) p from generate_series(1,$2::integer) i)
   insert into dlkt_info_private.news_reading_plans(id,scope_id,plan,expires_at,byte_size) select dlkt_info_private.history_digest(p),dlkt_info_private.history_digest(jsonb_build_object('epoch',p->'epoch','revision',p->'revision','corpusDigest',p->'corpusDigest','context',p->'context','orderVersion',p->'orderVersion')),p,(p->>'expiresAt')::timestamptz,4194304 from raw`,[JSON.stringify(plan),slots]);
  await assert.rejects(put(next),{code:'54000'});assert.deepEqual(await read(accepted.handle.id),plan);
 }finally{await db.query('delete from dlkt_info_private.news_reading_plans where id<>$1',[accepted.handle.id]);await db.exec('alter table dlkt_info_private.news_reading_plans add constraint '+constraint+' check(byte_size=octet_length(plan::text))');}
});
