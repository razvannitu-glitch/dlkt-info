import assert from 'node:assert/strict';
import {before,beforeEach,after,test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {captureNewsHistory,selectHistoricalEdition} from '../../.build/src/iceo/news-history.js';
import {HistoryArchiveWorker} from '../../.build/src/iceo/news-history-worker.js';
import {createHistoryTransport,runHistoryArchive} from '../../.build/src/iceo/news-history-transport.js';
import {publicSnapshotDigest} from '../../.build/src/iceo/refresh-ledger.js';
import {buildNewsCorpus} from '../../.build/src/iceo/news-corpus.js';
import {ICEO_SOURCES} from '../../.build/src/iceo/registry.js';
import {CITY_NEWS_FEEDS} from '../../.build/src/local/news-policy.js';
import {article,snapshot,local,iso} from '../fixtures/news-corpus.mjs';

const writer='test-only-news-history-lab-writer-123456789012345678901234567890',D=86400000;
let db,schemaAclBefore;
const sha=text=>createHash('sha256').update(text).digest('hex');
const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0].value;
async function asRole(role,fn){await db.exec('set role '+role);try{return await fn();}finally{await db.exec('reset role');}}
async function rpc(sql,args=[]){return asRole('anon',()=>scalar(sql,args));}
const capture=payload=>scalar('select dlkt_info_private.history_capture_lab($1::jsonb) value',[JSON.stringify(payload)]);
const page=(day,zone='UTC',city=null,limit=50,after=null,key=null)=>scalar('select dlkt_info_private.history_page_lab($1::date,$2,$3,$4::integer,$5::timestamptz,$6) value',[day,zone,city,limit,after,key]);
const count=table=>scalar('select count(*)::integer value from dlkt_info_private.'+table);
const purge=()=>scalar('select dlkt_info_private.history_purge_lab() value');
const dayAt=at=>iso(at).slice(0,10);
const todayStart=now=>Date.parse(dayAt(now)+'T00:00:00.000Z');
function rights(now,patch={}){
 return {id:'controlled-dw-history',revision:1,kind:'global',publisher:'DW',origin:'https://www.dw.com',pathPrefix:'/en/',sourceIds:['news-unclassified'],evidenceUrl:'https://example.com/controlled-history-rights',reviewedAt:iso(now-3*D),expiresAt:iso(now+3*D),retentionApproved:true,commercialHistoricalDisplayApproved:true,fields:'original-title-link-metadata',...patch};
}
async function grant(value){
 const cutoff=Math.min(...value.sourceIds.map(id=>Date.parse((value.kind==='global'?ICEO_SOURCES.find(s=>s.id===id):CITY_NEWS_FEEDS.find(s=>s.id===id)).rightsReviewBy+'T00:00:00.000Z')+D));
 await db.query('insert into dlkt_info_private.news_history_rights_lab(grant_id,decision,source_review_until) values($1,$2::jsonb,$3::timestamptz)',[value.id,JSON.stringify(value),iso(cutoff)]);
}
async function stage(cards,locals,now){
 const value=snapshot(cards,now),corpus=buildNewsCorpus(value,locals,now);
 await db.exec('update dlkt_info_private.public_refresh_state set successful_slot=-1');
 const lease=await rpc('select public.dlkt_info_claim_public_refresh($1::uuid,$2::jsonb) value',[randomUUID(),JSON.stringify({kind:'manual'})]);
 assert.equal(lease.state,'claimed');
 await rpc('select public.dlkt_info_stage_news_corpus($1::uuid,$2::bigint,$3::jsonb,$4,null) value',[lease.leaseToken,lease.fence,JSON.stringify(corpus),publicSnapshotDigest(corpus)]);
 return {lease,value,corpus};
}
async function publish(staged){
 const {lease,value}=staged;
 await rpc('select public.dlkt_info_publish_public_snapshot($1::uuid,$2::bigint,$3::jsonb,$4) value',[lease.leaseToken,lease.fence,JSON.stringify(value),publicSnapshotDigest(value)]);
 return rpc('select public.dlkt_info_read_news_corpus($1::bigint) value',[lease.fence]);
}
function payload(epoch,grants){return captureNewsHistory(epoch,Date.now(),grants);}
function rehash(record,original){const {digest,...fields}=record;const next={...fields,original};return {...next,digest:publicSnapshotDigest(next)};}

before(async()=>{
 db=new PGlite();await db.waitReady;
 await db.exec("create role anon noinherit;create role authenticated noinherit;create role service_role noinherit bypassrls;create role untrusted_visitor noinherit;grant usage on schema public to anon,authenticated,service_role,untrusted_visitor;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb not null default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;");
 for(const file of (await readdir('supabase/migrations')).filter(name=>name.endsWith('.sql')).sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
 // Deliberately separate from migrations and production readiness.
 await db.exec(await readFile('scripts/news-history-storage-lab.sql','utf8'));
 schemaAclBefore=(await db.query("select r.role,has_schema_privilege(r.role,'dlkt_info_private','USAGE') as allowed from unnest(array['anon','authenticated','service_role','untrusted_visitor']) r(role) order by r.role")).rows;
 await db.exec(await readFile('scripts/news-history-transport-lab.sql','utf8'));
 await db.query('insert into dlkt_info_private.share_archive_writer(key_hash) values($1)',[sha(writer)]);
});
beforeEach(async()=>{
 await db.exec('reset role;truncate dlkt_info_private.news_history_worker_key_lab,dlkt_info_private.news_history_latest_lab,dlkt_info_private.news_history_receipts_lab,dlkt_info_private.news_history_rights_lab,dlkt_info_private.news_corpus_epochs,dlkt_info_private.public_refresh_state,dlkt_info_private.public_refresh_runs;insert into dlkt_info_private.public_refresh_state(singleton) values(true)');
 await db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-dlkt-share-write':writer})]);
});
after(async()=>{await db?.close();});

test('private tables have RLS and no caller grants, including service_role and existing writer header',async()=>{
 for(const role of ['anon','authenticated','service_role','untrusted_visitor']){
  for(const name of ['news_history_latest_lab','news_history_receipts_lab','news_history_rights_lab'])
   await assert.rejects(asRole(role,()=>db.exec('select * from dlkt_info_private.'+name)),{code:'42501'});
  await assert.rejects(asRole(role,()=>db.exec("select dlkt_info_private.history_capture_lab('{}'::jsonb)")),{code:'42501'});
  await assert.rejects(asRole(role,()=>db.exec("select dlkt_info_private.history_page_lab(current_date-1,'UTC',null,20)")),{code:'42501'});
  await assert.rejects(asRole(role,()=>db.exec('select dlkt_info_private.history_purge_lab()')),{code:'42501'});
  await assert.rejects(asRole(role,()=>db.exec('select dlkt_info_private.history_pending_epochs_lab(4)')),{code:'42501'});
 }
 const rows=(await db.query("select relname,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='dlkt_info_private' and relname in ('news_history_latest_lab','news_history_receipts_lab','news_history_rights_lab')")).rows;
 assert.equal(rows.length,3);assert.ok(rows.every(r=>r.relrowsecurity));
 assert.equal(await scalar("select count(*)::integer value from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like '%history%lab%' and p.prosecdef"),0,'public lab wrappers are invoker only');
});

test('canonical database hash matches the existing TypeScript digest, including unicode and arrays',async()=>{
 const sample={z:['București','東京','ar العربية','quote " and \\',null,true,42],a:{revision:1,name:'café'}};
 assert.equal(await scalar('select dlkt_info_private.history_digest($1::jsonb) value',[JSON.stringify(sample)]),publicSnapshotDigest(sample));
});

test('staged epoch, forged original and forged rights fail atomically; real committed capture replays exactly',async()=>{
 const now=Date.now(),yesterday=todayStart(now)-1,decision=rights(now);await grant(decision);
 const staged=await stage([article(101,{now,published:yesterday}),article(102,{now,published:yesterday})],[],now);
 // Even a structurally valid synthetic envelope cannot make a staged row committed.
 const fake={version:'dlkt-news-epoch-1',epoch:String(staged.lease.fence),revision:1,generatedAt:iso(now),publishedAt:iso(now),expiresAt:iso(now+3600000),digest:publicSnapshotDigest(staged.corpus),corpus:staged.corpus};
 await assert.rejects(capture(payload(fake,[decision])),{code:'55000'});
 assert.equal(await count('news_history_latest_lab'),0);
 const committed=await publish(staged),batch=payload(committed,[decision]);
 assert.equal(batch.admitted,2);
 const record=batch.records[1];
 const mutated={...batch,records:[batch.records[0],rehash(record,{...record.original,title:'Changed publisher text'})]};
 await assert.rejects(capture(mutated),{code:'22023'});
 assert.equal(await count('news_history_latest_lab'),0,'first record rolled back with second invalid record');
 assert.equal(await count('news_history_receipts_lab'),0);
 await db.exec('update dlkt_info_private.news_history_rights_lab set revoked_at=clock_timestamp()');
 await assert.rejects(capture(batch),{code:'42501'});
 await db.exec('update dlkt_info_private.news_history_rights_lab set revoked_at=null');
 const receipt=await capture(batch);
 assert.deepEqual(receipt,{epoch:committed.epoch,revision:committed.revision,considered:2,admitted:2,omitted:0,epochDigest:batch.epochDigest,batchDigest:publicSnapshotDigest(batch),replayed:false});
 assert.deepEqual(await capture(batch),{...receipt,replayed:true});
 assert.equal(await count('news_history_latest_lab'),2);assert.equal(await count('news_history_receipts_lab'),1);
 await assert.rejects(capture({...batch,capturedAt:iso(Date.parse(batch.capturedAt)-1)}),{code:'55000'});
 const first=await page(dayAt(yesterday),'UTC',null,1);assert.equal(first.length,1);
 const second=await page(dayAt(yesterday),'UTC',null,1,first[0].original.publishedAt,sha(first[0].original.sourceUrl));
 assert.equal(second.length,1);assert.notEqual(first[0].original.sourceUrl,second[0].original.sourceUrl);
 const records=[...first,...second];
 const edition=selectHistoricalEdition(records,dayAt(yesterday),Date.now(),null,[decision]);
 assert.equal(edition.status,'partial');assert.equal(edition.records.length,2);
 assert.ok(edition.records.every(v=>v.publishedAt===iso(yesterday)&&!Object.hasOwn(v,'summary')));
 await assert.rejects(page(dayAt(now)),{code:'22023'});
 await assert.rejects(page(dayAt(yesterday-7*D)),{code:'22023'});
 await assert.rejects(page(dayAt(yesterday),'UTC',null,51),{code:'22023'});
});

test('new committed revision replaces the old calendar day; revocation blocks reads and purge deletes the retained record',async()=>{
 const now=Date.now(),yesterday=todayStart(now)-1,decision=rights(now);await grant(decision);
 const old=await publish(await stage([article(103,{now,published:yesterday})],[],now)),oldBatch=payload(old,[decision]);
 await capture(oldBatch);assert.equal((await page(dayAt(yesterday))).length,1);
 const nextNow=Date.now(),fresh=await publish(await stage([article(103,{now:nextNow,published:nextNow})],[],nextNow));
 await capture(payload(fresh,[decision]));
 assert.equal(await count('news_history_latest_lab'),1);
 assert.equal((await page(dayAt(yesterday))).length,0,'no fallback to an obsolete publication date');
 assert.equal((await capture(oldBatch)).replayed,true,'replay does not restore an older revision');
 assert.equal((await page(dayAt(yesterday))).length,0);
 await db.exec('update dlkt_info_private.news_history_rights_lab set revoked_at=clock_timestamp()');
 assert.equal(await purge(),1);assert.equal(await count('news_history_latest_lab'),0);
 assert.equal((await capture(oldBatch)).replayed,true);
 assert.equal(await count('news_history_latest_lab'),0,'replay cannot restore purged content');
});

test('local originals require their own rights and remain scoped to city; rights change fails closed',async()=>{
 const now=Date.now(),yesterday=todayStart(now)-1,global=rights(now),localRights=rights(now,{id:'controlled-local-history',kind:'local',publisher:'B365',origin:'https://b365.ro',pathPrefix:'/',sourceIds:['bucharest-b365']});
 await grant(global);await grant(localRights);
 const committed=await publish(await stage([article(104,{now,published:yesterday})],[local(2,{now,published:yesterday})],now));
 const batch=payload(committed,[global,localRights]);assert.equal(batch.admitted,3);
 await capture(batch);
 assert.equal((await page(dayAt(yesterday))).length,1);
 // Use the UTC day as a controlled private read window for both scopes.
 assert.equal((await page(dayAt(yesterday),'UTC','683506')).length,3);
 assert.equal((await page(dayAt(yesterday),'UTC','123456')).length,1);
 await db.query("update dlkt_info_private.news_history_rights_lab set decision=jsonb_set(decision,'{revision}','2'::jsonb) where grant_id=$1",[localRights.id]);
 assert.equal((await page(dayAt(yesterday),'UTC','683506')).length,1);
 assert.equal(await purge(),2);
 assert.equal(await count('news_history_latest_lab'),1);
});


test('a later observed but unadmitted original invalidates its old record without deleting unrelated absent news',async()=>{
 const now=Date.now(),yesterday=todayStart(now)-1,decision=rights(now);await grant(decision);
 const first=await publish(await stage([article(105,{now,published:yesterday}),article(106,{now,published:yesterday})],[],now));
 const originalBatch=payload(first,[decision]);await capture(originalBatch);
 assert.equal((await page(dayAt(yesterday))).length,2);
 const later=Date.now(),next=await publish(await stage([article(105,{now:later,published:later})],[],later));
 const omitted=payload(next,[]);assert.equal(omitted.admitted,0);assert.equal(omitted.omitted,1);
 await capture(omitted);
 const remaining=await page(dayAt(yesterday));
 assert.equal(remaining.length,1);assert.equal(remaining[0].original.id,first.corpus.cards[1].id);
 assert.equal((await capture(originalBatch)).replayed,true);
 assert.equal((await page(dayAt(yesterday))).length,1);
});


test('separate archive worker reads only committed epochs, handles ordered backlog and leaves the live publication ledger unchanged',async()=>{
 const now=Date.now(),yesterday=todayStart(now)-1,decision=rights(now);await grant(decision);
 const firstStage=await stage([article(201,{now,published:yesterday})],[],now);
 const pending=limit=>scalar('select dlkt_info_private.history_pending_epochs_lab($1::integer) value',[limit]);
 assert.deepEqual(await pending(4),[],'a staged epoch is not an archive candidate');
 const first=await publish(firstStage),later=Date.now();
 const second=await publish(await stage([article(202,{now:later,published:yesterday})],[],later));
 assert.deepEqual((await pending(4)).map(x=>x.epoch),[first.epoch,second.epoch]);
 await assert.rejects(capture(payload(second,[decision])),{code:'55000'},'cannot skip a retained earlier committed epoch');
 const before=await scalar('select to_jsonb(s) value from dlkt_info_private.public_refresh_state s where singleton');
 const calls=[];
 const store={async pending(limit,signal){assert.ok(!signal.aborted);return pending(limit);},
  async capture(batch,signal){assert.ok(!signal.aborted);calls.push('capture:'+batch.epoch);return capture(batch);}};
 const corpus={async read(id,signal){assert.ok(!signal.aborted);calls.push('read:'+id);return rpc('select public.dlkt_info_read_news_corpus($1::bigint) value',[id]);}};
 const worker=new HistoryArchiveWorker(store,corpus,[decision]);
 const result=await worker.run();
 assert.equal(result.state,'processed');assert.equal(result.processed,2);assert.equal(result.admitted,2);
 assert.deepEqual(calls,['read:'+first.epoch,'capture:'+first.epoch,'read:'+second.epoch,'capture:'+second.epoch]);
 assert.equal((await worker.run()).state,'idle');
 assert.equal((await page(dayAt(yesterday))).length,2);
 assert.deepEqual(await scalar('select to_jsonb(s) value from dlkt_info_private.public_refresh_state s where singleton'),before);
});


const archiveKey='C'.repeat(43);
const archiveHeaders=key=>db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-dlkt-news-history-write':key})]);
const keySetup=()=>db.query('insert into dlkt_info_private.news_history_worker_key_lab(key_hash,enabled,expires_at) values($1,true,clock_timestamp()+interval \'1 hour\')',[sha(archiveKey)]);
test('archive transport RPCs require their own expiring machine key and never grant private schema or table access',async()=>{
 const pending=()=>rpc('select public.dlkt_info_history_pending_lab(4) value');
 await archiveHeaders(archiveKey);
 await assert.rejects(pending(),{code:'42501'},'no key row means no access');
 await keySetup();
 assert.equal(schemaAclBefore.find(entry=>entry.role==='anon').allowed,false,'anon cannot resolve private routines directly');
 for(const wrong of ['',writer,'D'.repeat(43)]){await archiveHeaders(wrong);await assert.rejects(pending(),{code:'42501'});}
 await archiveHeaders(archiveKey);assert.deepEqual(await pending(),[]);
 for(const role of ['anon','authenticated','service_role','untrusted_visitor']){
  assert.equal(await scalar("select has_schema_privilege($1,'dlkt_info_private','USAGE') value",[role]),schemaAclBefore.find(entry=>entry.role===role).allowed,'existing schema permissions must remain unchanged');
  await assert.rejects(asRole(role,()=>db.exec('select * from dlkt_info_private.news_history_worker_key_lab')),{code:'42501'});
  await assert.rejects(asRole(role,()=>db.exec('select dlkt_info_private.history_worker_pending_lab(4)')),{code:'42501'});
  if(role!=='anon')await assert.rejects(asRole(role,()=>db.exec('select public.dlkt_info_history_pending_lab(4)')),{code:'42501'});
 }
 await db.exec('update dlkt_info_private.news_history_worker_key_lab set enabled=false');
 await assert.rejects(pending(),{code:'42501'});
 await db.exec("update dlkt_info_private.news_history_worker_key_lab set enabled=true,expires_at=clock_timestamp()-interval '1 second'");
 await assert.rejects(pending(),{code:'42501'});
});

test('server transport crosses actual isolated PostgreSQL invoker/definer boundary with exact committed epoch and receipt',async()=>{
 const now=Date.now(),yesterday=todayStart(now)-1,decision=rights(now);await grant(decision);await keySetup();
 const staged=await stage([article(301,{now,published:yesterday})],[],now);
 // Set archive-only header; the collection writer is deliberately absent.
 await archiveHeaders(archiveKey);
 assert.equal(await rpc('select public.dlkt_info_history_epoch_lab($1::bigint) value',[staged.lease.fence]),null);
 await assert.rejects(rpc('select public.dlkt_info_read_news_corpus($1::bigint) value',[staged.lease.fence]),{code:'42501'});
 await db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-dlkt-share-write':writer})]);
 const committed=await publish(staged);
 const project='abcdefghijklmnopqrst',calls=[];
 const transport=createHistoryTransport({
  DLKT_INFO_SUPABASE_PROJECT_REF:project,DLKT_INFO_SUPABASE_URL:'https://'+project+'.supabase.co',
  DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(40),DLKT_INFO_DATA_FOUNDATION_READY:'1',
  DLKT_INFO_NEWS_HISTORY_ENABLED:'1',DLKT_INFO_NEWS_HISTORY_WRITE_KEY:archiveKey,
  DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:writer,
 },async(url,init)=>{
  const headers=new Headers(init.headers);assert.equal(headers.get('x-dlkt-news-history-write'),archiveKey);
  assert.equal(headers.get('x-dlkt-share-write'),null);
  await archiveHeaders(headers.get('x-dlkt-news-history-write'));
  const name=url.pathname.split('/').at(-1),args=JSON.parse(init.body);calls.push(name);
  let result;
  switch(name){
   case 'dlkt_info_history_pending_lab':result=await rpc('select public.dlkt_info_history_pending_lab($1::integer) value',[args.p_limit]);break;
   case 'dlkt_info_history_epoch_lab':result=await rpc('select public.dlkt_info_history_epoch_lab($1::bigint) value',[args.p_epoch]);break;
   case 'dlkt_info_history_capture_lab':result=await rpc('select public.dlkt_info_history_capture_lab($1::jsonb) value',[JSON.stringify(args.p_batch)]);break;
   case 'dlkt_info_history_purge_lab':result=await rpc('select public.dlkt_info_history_purge_lab() value');break;
   default:assert.fail('unexpected RPC');
  }
  return new Response(JSON.stringify(result),{headers:{'content-type':'application/json'}});
 });
 assert.ok(transport);
 const result=await runHistoryArchive(transport,[decision]);
 assert.equal(result.state,'completed');assert.equal(result.worker.state,'processed');assert.equal(result.worker.admitted,1);
 assert.deepEqual(calls,['dlkt_info_history_purge_lab','dlkt_info_history_pending_lab','dlkt_info_history_epoch_lab','dlkt_info_history_capture_lab']);
 const records=await page(dayAt(yesterday));
 assert.equal(records.length,1);assert.equal(records[0].epoch,committed.epoch);
 assert.equal(await transport.read(committed.epoch,new AbortController().signal),null,'processed corpus is not an archive-read candidate');
 assert.equal(await count('news_history_receipts_lab'),1);
 await db.exec('update dlkt_info_private.news_history_worker_key_lab set enabled=false');
 await assert.rejects(transport.pending(4,new AbortController().signal),{code:'HISTORY_TRANSPORT_UNAVAILABLE'});
 assert.equal((await page(dayAt(yesterday))).length,1,'key revocation does not rewrite archive records');
});
