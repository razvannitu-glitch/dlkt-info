import assert from 'node:assert/strict';
import {before,beforeEach,after,test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {cardContent} from '../../.build/src/iceo/card-validation.js';
import {ICEO_SOURCES} from '../../.build/src/iceo/registry.js';
import {buildNewsCorpus,validNewsCorpus} from '../../.build/src/iceo/news-corpus.js';
import {validNewsCorpusEpoch} from '../../.build/src/iceo/news-corpus-store.js';
import {publicSnapshotDigest} from '../../.build/src/iceo/refresh-ledger.js';
import {validNewsDiagnostics} from '../../.build/src/iceo/news-diagnostics.js';
import {parseLocalNews} from '../../.build/src/local/news-service.js';
import {newsFeed,validLocalNewsArticle} from '../../.build/src/local/news-policy.js';
import {findCity} from '../../.build/src/local/cities.js';
import {article,snapshot,local,iso} from '../fixtures/news-corpus.mjs';
const writer='test-only-news-corpus-writer-key-123456789012345678901234567890';
const b365RightsMigration='20261219123700_dlkt_info_b365_rights_renewal.sql';
let db,b365Before,b365After;
async function b365RightsMetadata(){
 return (await db.query("select jsonb_build_object('metadata',to_jsonb(p)-'prosrc','sha',encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),'comment',obj_description(p.oid,'pg_proc'),'readiness',public.dlkt_info_read_database_readiness()) value from pg_proc p where p.oid='dlkt_info_private.valid_news_local_article(jsonb,jsonb,timestamptz)'::regprocedure")).rows[0].value;
}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function asRole(role,operation){await db.exec('set role '+role);try{return await operation();}finally{await db.exec('reset role');}}
async function headers(value){await db.query("select set_config('request.headers',$1,false)",[JSON.stringify(value)]);}
async function rpc(sql,args=[]){return (await asRole('anon',()=>db.query(sql,args))).rows[0].value;}
async function claim(){return rpc('select public.dlkt_info_claim_public_refresh($1::uuid,$2::jsonb) value',[randomUUID(),JSON.stringify({kind:'manual'})]);}
async function stage(lease,corpus,diagnostics=null){return rpc('select public.dlkt_info_stage_news_corpus($1::uuid,$2::bigint,$3::jsonb,$4,$5::jsonb) value',[lease.leaseToken,lease.fence,JSON.stringify(corpus),publicSnapshotDigest(corpus),diagnostics===null?null:JSON.stringify(diagnostics)]);}
async function publish(lease,value){return rpc('select public.dlkt_info_publish_public_snapshot($1::uuid,$2::bigint,$3::jsonb,$4) value',[lease.leaseToken,lease.fence,JSON.stringify(value),publicSnapshotDigest(value)]);}
async function read(id=null){return rpc('select public.dlkt_info_read_news_corpus($1::bigint) value',[id]);}
async function lookup(record,cityId=null){return rpc('select public.dlkt_info_find_news_corpus_article($1,$2,$3,null) value',[record.id,cityId?record.documentHash:record.contentHash,cityId]);}
function pair(now=Date.now(),locals=[],count=1){
 const value=snapshot(Array.from({length:count},(_,i)=>article(i+1,{now})),now);
 return {snapshot:value,corpus:buildNewsCorpus(value,locals,now)};
}
before(async()=>{
 db=new PGlite();await db.waitReady;
 await db.exec("create role anon noinherit;create role authenticated noinherit;create role service_role noinherit bypassrls;create role untrusted_visitor noinherit;grant usage on schema public to anon,authenticated,service_role,untrusted_visitor;alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb not null default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;");
 for(const file of (await readdir('supabase/migrations')).filter(name=>name.endsWith('.sql')).sort()){
  if(file===b365RightsMigration)b365Before=await b365RightsMetadata();
  await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
  if(file===b365RightsMigration)b365After=await b365RightsMetadata();
 }
 await db.query('insert into dlkt_info_private.share_archive_writer(key_hash) values($1)',[createHash('sha256').update(writer).digest('hex')]);
});
beforeEach(async()=>{
 await db.exec('reset role;truncate dlkt_info_private.news_corpus_epochs,dlkt_info_private.public_refresh_state,dlkt_info_private.public_refresh_runs;insert into dlkt_info_private.public_refresh_state(singleton) values(true)');
 await headers({'x-dlkt-share-write':writer});
});
after(async()=>{await db?.close();});
test('all corpus RPCs require existing server authority and private tables/helpers have no public grants',async()=>{
 for(const supplied of [{},{'x-dlkt-share-write':'bad'},{'x-dlkt-share-write':'x'.repeat(43)}]){
  await headers(supplied);await assert.rejects(read(),{code:'42501'});
  await assert.rejects(rpc('select public.dlkt_info_stage_news_corpus(null,null,null,null,null) value'),{code:'42501'});
  await assert.rejects(rpc('select public.dlkt_info_find_news_corpus_article(null,null,null,null) value'),{code:'42501'});}
 for(const role of ['anon','authenticated','service_role']){
  await assert.rejects(asRole(role,()=>db.exec('select * from dlkt_info_private.news_corpus_epochs')),{code:'42501'});
  await assert.rejects(asRole(role,()=>db.exec('select dlkt_info_private.publish_news_corpus(1,1,now())')),{code:'42501'});}
 await assert.rejects(asRole('untrusted_visitor',()=>db.exec('select public.dlkt_info_read_news_corpus(null)')),{code:'42501'});
});
test('staging is idempotent, immutable and invisible until the same fenced snapshot transaction publishes it',async()=>{
 const lease=await claim(),value=pair();const receipt=await stage(lease,value.corpus);
 assert.deepEqual(receipt,{epoch:String(lease.fence),digest:publicSnapshotDigest(value.corpus)});assert.deepEqual(await stage(lease,value.corpus),receipt);assert.equal(await read(),null);
 const changed=structuredClone(value.corpus);changed.cards[0].title='Changed original';changed.cards[0].contentHash=hash(cardContent(changed.cards[0]));
 await assert.rejects(stage(lease,changed),{code:'55000'});
 const result=await publish(lease,value.snapshot),stored=await read();
 assert.equal(stored.revision,result.revision);assert.equal(stored.epoch,String(lease.fence));assert.deepEqual(stored.corpus,value.corpus);
 assert.equal(stored.digest,receipt.digest);assert.equal(stored.generatedAt,value.snapshot.generatedAt);
 assert.equal(Date.parse(stored.expiresAt),Date.parse(stored.generatedAt)+3600000);
 assert.equal(JSON.stringify(stored).includes(writer),false);assert.equal('diagnostics' in stored,false);assert.equal('lease_token' in stored,false);
 await assert.rejects(stage(lease,value.corpus),{code:'55000'});
});
test('old writer without a stage remains compatible and cannot accidentally publish an unrelated earlier stage',async()=>{
 const first=await claim(),value=pair();await publish(first,value.snapshot);assert.equal(await read(),null);
 await db.exec('update dlkt_info_private.public_refresh_state set successful_slot=-1');
 const staged=await claim(),later=pair(Math.max(Date.now(),Date.parse(value.snapshot.generatedAt)+1));await stage(staged,later.corpus);
 await db.exec("update dlkt_info_private.public_refresh_state set lease_expires_at=clock_timestamp()-interval '1 second'");
 const replacement=await claim();assert.equal(replacement.fence,staged.fence+1);
 await assert.rejects(stage(staged,later.corpus),{code:'55000'});
 const next=pair(Math.max(Date.now(),Date.parse(later.snapshot.generatedAt)+1));await publish(replacement,next.snapshot);assert.equal(await read(),null);
});
test('a corpus/snapshot generation mismatch rolls back the complete publication transaction',async()=>{
 const lease=await claim(),value=pair();await stage(lease,value.corpus);
 const changed={...value.snapshot,generatedAt:iso(Date.parse(value.snapshot.generatedAt)+1000)};
 await assert.rejects(publish(lease,changed),{code:'55000'});
 assert.equal(await read(),null);const state=(await db.query('select revision,lease_token from dlkt_info_private.public_refresh_state')).rows[0];
 assert.equal(Number(state.revision),0);assert.equal(state.lease_token,lease.leaseToken);
 await publish(lease,value.snapshot);assert.ok(await read());
});
test('source metadata, original hashes and private-field allowlists are checked before staging',async()=>{
 const lease=await claim(),value=pair();
 for(const mutation of [
  corpus=>{corpus.cards[0].title='Title with old hash';},corpus=>{corpus.cards[0].writerKey=writer;},
  corpus=>{corpus.sources[0].count=2;},corpus=>{corpus.cards.push(corpus.cards[0]);},corpus=>{corpus.extra='private';},
  corpus=>{corpus.cards[0].sourceUrl='https://attacker.invalid/article';},corpus=>{corpus.orderVersion='unknown';},
 ]){
  const invalid=structuredClone(value.corpus);mutation(invalid);await assert.rejects(stage(lease,invalid),{code:'22023'});assert.equal(await read(),null);}
});
test('full local corpus preserves quote, licence, geography and strict72hour/check boundaries in SQL',async()=>{
 const now=Date.now(),entry=local(25,{now}),value=pair(now,[entry]),lease=await claim();
 await stage(lease,value.corpus);await publish(lease,value.snapshot);assert.equal((await read()).corpus.local[0].snapshot.articles.length,25);
 const article=entry.snapshot.articles[0];
 const valid=async(record,time)=>Boolean((await db.query('select dlkt_info_private.valid_news_local_article($1::jsonb,$2::jsonb,$3::timestamptz) valid',[JSON.stringify(record),JSON.stringify(entry.city),iso(time)])).rows[0].valid);
 assert.equal(await valid(article,now),true);assert.equal(await valid(article,Date.parse(article.validUntil)),false);
 const old={...article,publishedAt:iso(now-72*3600000)};assert.equal(await valid(old,now),true);assert.equal(await valid(old,now+1),false);
 assert.equal(await valid({...article,geoAnchors:['London']},now),false);assert.equal(await valid({...article,sourceId:'unknown'},now),false);
});
test('an exact older local feed revision remains resolvable after a newer epoch publishes',async()=>{
 const now=Date.now(),old=local(1,{now}),first=pair(now,[old]),lease=await claim();await stage(lease,first.corpus);await publish(lease,first.snapshot);
 await db.exec('update dlkt_info_private.public_refresh_state set successful_slot=-1');
 const newerAt=Math.max(Date.now(),now+1),newer=local(2,{now:newerAt}),second=pair(newerAt,[newer]),next=await claim();
 await stage(next,second.corpus);await publish(next,second.snapshot);assert.notEqual(old.snapshot.articles[0].documentHash,newer.snapshot.articles[0].documentHash);
 const found=await lookup(old.snapshot.articles[0],'683506');assert.equal(found.kind,'local');assert.deepEqual(found.article,old.snapshot.articles[0]);
 assert.deepEqual((await read(String(lease.fence))).corpus,first.corpus);
 await db.query("update dlkt_info_private.news_corpus_epochs set generated_at=statement_timestamp()-interval '2 hours',expires_at=statement_timestamp()-interval '1 hour' where fence=$1",[lease.fence]);
 assert.equal(await lookup(old.snapshot.articles[0],'683506'),null);
});
test('diagnostics publish atomically to private state/run and never appear in the public epoch envelope',async()=>{
 const lease=await claim(),value=pair(),zero={freshDiscovered:0,pool:0,scheduled:0,attempted:0,requestAttempts:0,verifiedNow:0,rejected:0,duplicates:0,deferredCapacity:0,deferredBeforeAttempt:0,retained:0};
 const diagnostics={version:'dlkt-news-diagnostics-1',checkedAt:value.snapshot.generatedAt,indexes:[],groups:[],totals:zero,issues:[]};
 assert.ok(validNewsDiagnostics(diagnostics));await stage(lease,value.corpus,diagnostics);
 assert.equal((await db.query('select news_diagnostics from dlkt_info_private.public_refresh_state')).rows[0].news_diagnostics,null);
 await publish(lease,value.snapshot);
 for(const table of ['public_refresh_state','public_refresh_runs'])assert.deepEqual((await db.query('select news_diagnostics from dlkt_info_private.'+table)).rows[0].news_diagnostics,diagnostics);
 const publicValue=await read();assert.equal('diagnostics' in publicValue,false);assert.equal(JSON.stringify(publicValue).includes('freshDiscovered'),false);
});

test('offline corpus revalidation measures unchanged response bytes and preserves full changed editions',async t=>{
 await db.exec(await readFile('scripts/news-corpus-revalidation-lab.sql','utf8'));
 const revalidate=(epoch=null,revision=null,digest=null)=>rpc(
  'select pg_temp.revalidate_news_corpus($1::bigint,$2::bigint,$3::text) value',[epoch,revision,digest]);
 const bytes=value=>Buffer.byteLength(JSON.stringify(value),'utf8');
 const now=Date.now(),value=pair(now,[local(6,{now})],24),lease=await claim();
 await stage(lease,value.corpus);
 assert.equal(await revalidate(),null,'staged information is invisible');
 await publish(lease,value.snapshot);
 const original=await read(),cold=await revalidate();
 assert.deepEqual(cold,original,'a cold reader receives the exact legacy payload');
 const unchanged=await revalidate(original.epoch,original.revision,original.digest);
 const metadata=['epoch','revision','digest','generatedAt','publishedAt','expiresAt'];
 const identity=Object.fromEntries(metadata.map(key=>[key,original[key]]));
 assert.deepEqual(unchanged,{version:'dlkt-news-unchanged-lab-1',...identity});
 assert.ok(bytes(unchanged)<bytes(original));

 // A receipt can corroborate an existing complete, validated edition only.
 const usable=(held,receipt,time)=>validNewsCorpusEpoch(held,time)
  &&receipt!==null&&typeof receipt==='object'&&!Array.isArray(receipt)
  &&Object.keys(receipt).length===metadata.length+1&&Object.hasOwn(receipt,'version')
  &&receipt.version==='dlkt-news-unchanged-lab-1'
  &&metadata.every(key=>Object.hasOwn(receipt,key)&&receipt[key]===held[key]);
 assert.ok(usable(original,unchanged,Date.now()));
 assert.equal(usable(null,unchanged,Date.now()),false);
 assert.equal(usable(original,null,Date.now()),false);
 assert.equal(usable(original,{...unchanged,extra:'unexpected'},Date.now()),false);
 const altered=structuredClone(original);altered.corpus.cards[0].title+=' altered';
 assert.equal(usable(altered,unchanged,Date.now()),false);
 assert.equal(usable(original,{...unchanged,revision:original.revision+1},Date.now()),false);
 assert.equal(usable(original,unchanged,Date.parse(original.expiresAt)),false);

 assert.deepEqual(await revalidate(String(Number(original.epoch)+1),original.revision,original.digest),original);
 assert.deepEqual(await revalidate(original.epoch,original.revision+1,original.digest),original);
 assert.deepEqual(await revalidate(original.epoch,original.revision,'0'.repeat(64)),original);
 for(const supplied of [[original.epoch,null,original.digest],[0,1,original.digest],[1,-1,original.digest],
  [1,1,'not-a-digest'],[1,1,null],[null,null,original.digest]]){
  await assert.rejects(revalidate(...supplied),{code:'22023'});
 }
 await headers({});
 await assert.rejects(revalidate(original.epoch,original.revision,original.digest),{code:'42501'});
 await headers({'x-dlkt-share-write':writer});
 await assert.rejects(asRole('untrusted_visitor',()=>db.exec('select pg_temp.revalidate_news_corpus(null,null,null)')),{code:'42501'});

 await db.exec('update dlkt_info_private.public_refresh_state set successful_slot=-1');
 const nextLease=await claim(),nextAt=Math.max(Date.now(),now+1);
 const next=pair(nextAt,[local(6,{now:nextAt})],25);
 await stage(nextLease,next.corpus);await publish(nextLease,next.snapshot);
 const changed=await revalidate(original.epoch,original.revision,original.digest),latest=await read();
 assert.deepEqual(changed,latest,'rollover returns the authoritative full payload atomically');
 assert.notEqual(changed.digest,original.digest);
 assert.deepEqual(await read(original.epoch),original,'a pinned legacy read still returns its original edition');
 t.diagnostic('NEWS_CORPUS_REVALIDATION_BYTES '+JSON.stringify({
  unit:'UTF-8 bytes of compact JSON response bodies, before compression',
  initialGlobalArticles:cold.corpus.cards.length,initialLocalArticles:cold.corpus.local[0].snapshot.articles.length,
  cold:bytes(cold),legacyUnchanged:bytes(original),conditionalUnchanged:bytes(unchanged),
  legacyChanged:bytes(latest),conditionalChanged:bytes(changed)
 }));

 // Expire every committed row. Authoritative absence invalidates any held copy.
 await db.exec("update dlkt_info_private.news_corpus_epochs set generated_at=statement_timestamp()-interval '2 hours',expires_at=statement_timestamp()-interval '1 hour'");
 assert.equal(await read(),null);
 assert.equal(await revalidate(latest.epoch,latest.revision,latest.digest),null);
 await db.exec('truncate dlkt_info_private.news_corpus_epochs');
 assert.equal(await revalidate(latest.epoch,latest.revision,latest.digest),null);
});

test('private SQL validator accepts publisher terms and exact legacy Buletin articles side by side',async()=>{
 const now=Date.parse('2026-12-06T12:00:00Z'),{city}=local(1,{now}),source=newsFeed('bucharest-buletin');
 const body='<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>'+source.title+'</title><link>'+source.home+
  '</link><item><title>Metrorex anunță restricții în București</title><link>https://buletin.de/bucuresti/restrictii-trafic-test/</link>'+
  '<pubDate>'+new Date(now-60000).toUTCString()+'</pubDate><dc:creator>Autor Exemplu</dc:creator></item></channel></rss>';
 const result=parseLocalNews(body,source.id,city,iso(now),now);assert.equal(result.articles.length,1);
 const row=result.articles[0],attribution='Source: Buletin de București. CC BY 4.0. Publisher headline and optional excerpt selected from the feed; the excerpt may be shortened. Read the original article.',licenseUrl='https://creativecommons.org/licenses/by/4.0/';
 const valid=async article=>(await db.query('select dlkt_info_private.valid_news_local_article($1::jsonb,$2::jsonb,$3::timestamptz) ok',
  [JSON.stringify(article),JSON.stringify(city),iso(now)])).rows[0].ok;
 assert.equal(row.byline,'By Autor Exemplu');assert.equal(row.attribution,'Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/');assert.equal(Object.hasOwn(row,'licenseUrl'),false);
 assert.equal(await valid(row),true);assert.equal(await valid({...row,attribution,licenseUrl}),true);
 for(const change of [{attribution},{licenseUrl},{attribution,licenseUrl:null},{attribution,licenseUrl:source.termsUrl},
  {byline:undefined},{byline:'By '},{sourceId:'bucharest-b365'},{documentUrl:source.termsUrl},{extra:true}])
  assert.equal(await valid({...row,...change}),false,JSON.stringify(change));
});


test('SQL local publisher deadlines renew independently without reopening the legacy licence',async()=>{
 const priorAt=Date.parse('2026-12-18T23:59:59.999Z'),renewedAt=Date.parse('2026-12-19T00:00:00.000Z');
 const finalAt=Date.parse('2027-01-18T23:59:59.999Z'),expiredAt=Date.parse('2027-01-19T00:00:00.000Z');
 const b365=local(1,{now:priorAt,sourceId:'bucharest-b365'}),buletin=local(1,{now:priorAt,sourceId:'bucharest-buletin'});
 const fresh=(article,at)=>({...article,publishedAt:iso(at-1000),checkedAt:iso(at),validUntil:iso(at+300000)});
 const valid=async(article,at)=>(await db.query('select dlkt_info_private.valid_news_local_article($1::jsonb,$2::jsonb,$3::timestamptz) ok',
  [JSON.stringify(fresh(article,at)),JSON.stringify(buletin.city),iso(at)])).rows[0].ok;
 const older=b365.snapshot.articles[0],renewed=buletin.snapshot.articles[0];
 const legacy={...renewed,attribution:'Source: Buletin de București. CC BY 4.0. Publisher headline and optional excerpt selected from the feed; the excerpt may be shortened. Read the original article.',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'};
 assert.equal(await valid(older,priorAt),true);
 assert.equal(await valid(older,renewedAt),true);
 assert.equal(await valid(older,finalAt),true);
 assert.equal(await valid(older,expiredAt),false);
 // Only the review deadline is renewed, never a broader licence, quote,
 // publisher, place, or URL. These records remain rejected on the same day.
 for(const change of [{summary:'x'.repeat(250)},{licenseUrl:'https://creativecommons.org/licenses/by/4.0/'},
  {publisher:'Other'},{cityId:'1853909'},{documentUrl:'https://b365.ro/'},{byline:'By Another Author'}])
  assert.equal(await valid({...older,...change},renewedAt),false,JSON.stringify(change));
 assert.equal(await valid(renewed,priorAt),true);
 assert.equal(await valid(legacy,priorAt),true);
 assert.equal(await valid(renewed,renewedAt),true);
 assert.equal(await valid(legacy,renewedAt),false);
 assert.equal(await valid(renewed,Date.parse('2026-12-19T12:00:00Z')),true);
 assert.equal(await valid(renewed,finalAt),true);
 assert.equal(await valid(renewed,expiredAt),false);
});


test('B365 renewal changes only its existing review cutoff, keeps all function permissions/readiness and rejects replay',async()=>{
 assert.equal(b365Before.sha,'ce2aa9cbddb9bf1dfc949eebc46bf819e90b3a79871c146ec73cc79446c1b622');
 assert.equal(b365After.sha,'dc244aa08a2cd7962946b8f2461a1a86e41eb84c65ee4e88a3a9cd09bd2f137b');
 assert.deepEqual(b365After.metadata,b365Before.metadata);
 assert.equal(b365After.comment,b365Before.comment);
 assert.deepEqual(b365After.readiness,b365Before.readiness);
 await assert.rejects(db.exec(await readFile('supabase/migrations/'+b365RightsMigration,'utf8')),{code:'55000',message:'B365_RIGHTS_BASELINE_MISMATCH'});
 assert.deepEqual(await b365RightsMetadata(),b365After);
});

function reviewedOsaka(now){
 const city=findCity('1853909'),source=newsFeed('osaka-city-press');
 assert.ok(city);assert.ok(source);
 const url='https://www.city.osaka.lg.jp/hodoshiryo/kankyo/0000000001.html';
 // Controlled, publisher-specific headline-only wire record, not a live publication.
 const article={id:'local-news:1853909:osaka-city-press:'+createHash('sha256').update(url).digest('hex').slice(0,24),sourceId:source.id,
  title:'大阪市の市民向け施設に関するお知らせ',publisher:'City of Osaka',url,publishedAt:iso(now-1000),checkedAt:iso(now),validUntil:iso(now+300000),
  topic:'city',cityId:city.id,geographyBasis:'article-place-reference',geoAnchors:['大阪市'],documentHash:'b'.repeat(64),documentUrl:'https://www.city.osaka.lg.jp/hodoshiryo/rss.xml',
  attribution:'Source: City of Osaka (大阪市ホームページ). CC BY 4.0. Original publisher headline; read the linked original for full context.',
  byline:'City of Osaka',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'};
 return {city,snapshot:{articles:[article],sources:[{sourceId:source.id,publisher:'City of Osaka',feedUrl:article.documentUrl,
  termsUrl:'https://www.city.osaka.lg.jp/main/site_policy/0000000148.html',state:'ready',checkedAt:iso(now),count:1,rejected:0,error:null}]}};
}

test('SQL reviewed Osaka source requires the exact source, city, publisher-owned title, credit and independent deadline',async()=>{
 const now=Date.parse('2026-12-19T12:00:00Z'),entry=reviewedOsaka(now),record=entry.snapshot.articles[0];
 const valid=async(article,city=entry.city,at=now)=>(await db.query('select dlkt_info_private.valid_news_local_article($1::jsonb,$2::jsonb,$3::timestamptz) ok',
  [JSON.stringify(article),JSON.stringify(city),iso(at)])).rows[0].ok;
 const check=async(article,city=entry.city,at=now,expected=false)=>{
  assert.equal(validLocalNewsArticle(article,city,at),expected);
  assert.equal(await valid(article,city,at),expected);
 };
 await check(record,entry.city,now,true);
 const fresh=(at)=>({...record,publishedAt:iso(at-1000),checkedAt:iso(at),validUntil:iso(at+300000)});
 const finalAt=Date.parse('2027-01-18T23:59:59.999Z'),expiredAt=Date.parse('2027-01-19T00:00:00.000Z');
 await check(fresh(finalAt),entry.city,finalAt,true);
 await check(fresh(expiredAt),entry.city,expiredAt,false);
 await check(record,entry.city,Date.parse(record.validUntil));
 for(const city of [findCity('683506'),{...entry.city,countryCode:'ZZ'},{...entry.city,timezone:'Europe/Bucharest'}])await check(record,city);
 for(const change of [
  {title:'市民向け施設に関するお知らせ'},{geoAnchors:['大阪市','大阪']},{geoAnchors:['大阪']},{geoAnchors:[]},{topic:'transport'},
  {summary:'A forged excerpt.'},{summary:null},{cityId:'683506'},{sourceId:'bucharest-buletin'},{publisher:'Other publisher'},
  {documentUrl:'https://www.city.osaka.lg.jp/'},{byline:'By City of Osaka'},{byline:null},{licenseUrl:null},{licenseUrl:'https://example.com/license'},
  {attribution:'Source: City of Osaka'},{url:'https://www.city.osaka.lg.jp/main/kankyo/0000000001.html'},
  {url:record.url+'?tracking=1'},{url:'https://attacker.invalid/hodoshiryo/kankyo/0000000001.html'},
  {title:'大阪市'+'a'.repeat(298)}
 ])await check({...record,...change});
 const noLicence={...record};delete noLicence.licenseUrl;await check(noLicence);
 const noCredit={...record};delete noCredit.byline;await check(noCredit);
});

test('multi-city corpus admits exact reviewed records, rejects cross-city health and duplicate entries, and resolves both exact originals',async()=>{
 const now=Date.now(),bucharest=local(1,{now}),osaka=reviewedOsaka(now),value=pair(now,[bucharest,osaka]),lease=await claim();
 const sqlValid=async(value)=>(await db.query('select dlkt_info_private.valid_news_corpus($1::jsonb,$2::timestamptz) ok',[JSON.stringify(value),iso(now)])).rows[0].ok;
 assert.equal(validNewsCorpus(value.corpus,now),true);
 assert.equal(await sqlValid(value.corpus),true);
 for(const entries of [[],[bucharest],[osaka]]){
  const legacy=pair(now,entries).corpus;
  assert.equal(validNewsCorpus(legacy,now),true);assert.equal(await sqlValid(legacy),true);
 }
 for(const mutation of [
  c=>{c.local=[bucharest,bucharest];},c=>{c.local=[osaka,osaka];},c=>{c.local.push(osaka);},
  c=>{c.local[1].city.name='Not Osaka';},c=>{c.local[1].city.lat=0;},c=>{c.local[1].city.id='1850147';},
  c=>{c.local[1].snapshot.sources=bucharest.snapshot.sources;},c=>{c.local[0].snapshot.sources=[osaka.snapshot.sources[0]];},
  c=>{c.local[1].snapshot.sources[0].sourceId='bucharest-buletin';},c=>{c.local[1].snapshot.sources[0].publisher='Other';},
  c=>{c.local[1].snapshot.sources[0].feedUrl='https://www.city.osaka.lg.jp/';},c=>{c.local[1].snapshot.sources[0].termsUrl='https://www.city.osaka.lg.jp/';},
  c=>{c.local[1].snapshot.sources[0].count=0;},c=>{c.local[1].snapshot.sources.push(c.local[1].snapshot.sources[0]);},
  c=>{c.local[1].snapshot.articles=[bucharest.snapshot.articles[0]];},c=>{c.local[1].snapshot.articles[0].id='local-news:1853909:osaka-city-press:'+'a'.repeat(24);}
 ]){
  const invalid=structuredClone(value.corpus);mutation(invalid);
  assert.equal(validNewsCorpus(invalid,now),false);assert.equal(await sqlValid(invalid),false);
  await assert.rejects(stage(lease,invalid),{code:'22023'});
 }
 await stage(lease,value.corpus);assert.equal(await read(),null);
 await publish(lease,value.snapshot);
 assert.deepEqual((await read()).corpus,value.corpus);
 for(const entry of [bucharest,osaka]){
  const original=entry.snapshot.articles[0];
  assert.deepEqual(await lookup(original,entry.city.id),{kind:'local',article:original,city:entry.city});
  assert.equal(await lookup({...original,documentHash:'0'.repeat(64)},entry.city.id),null);
 }
 const original=osaka.snapshot.articles[0];
 await assert.rejects(lookup(original,'683506'),{code:'22023'});await assert.rejects(lookup(bucharest.snapshot.articles[0],'1853909'),{code:'22023'});
 await assert.rejects(lookup(original,'1850147'),{code:'22023'});
 await headers({});await assert.rejects(lookup(original,'1853909'),{code:'42501'});
});

test('reviewed multi-city migration preserves the existing readiness and fails closed on a repeated body replacement',async()=>{
 const before=(await db.query('select public.dlkt_info_read_database_readiness() value')).rows[0].value;
 assert.equal(before.ready,true);assert.equal(before.schemaFingerprint,'77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea');
 assert.equal(before.schemaRevision,'20261214192834_dlkt_info_news_reading_plan');
 await assert.rejects(db.exec(await readFile('supabase/migrations/20261219081120_dlkt_info_reviewed_local_multicity.sql','utf8')),
  {code:'55000',message:'REVIEWED_LOCAL_MULTICITY_BASELINE_MISMATCH'});
 assert.deepEqual((await db.query('select public.dlkt_info_read_database_readiness() value')).rows[0].value,before);
});

test('corpus-stage timeout is function-scoped, preserves the exact writer body and readiness, and refuses replay',async()=>{
 const functions=(await db.query("select proname,proconfig,encode(sha256(convert_to(prosrc,'UTF8')),'hex') as body_hash,prosecdef,provolatile from pg_proc where oid=any(array['public.dlkt_info_stage_news_corpus(uuid,bigint,jsonb,text,jsonb)'::regprocedure,'public.dlkt_info_publish_public_snapshot(uuid,bigint,jsonb,text)'::regprocedure,'public.dlkt_info_read_public_snapshot()'::regprocedure,'public.dlkt_info_claim_public_refresh(uuid,jsonb)'::regprocedure,'public.dlkt_info_fail_public_refresh(uuid,bigint,text)'::regprocedure])")).rows;
 const byName=new Map(functions.map(row=>[row.proname,row]));
 assert.deepEqual(byName.get('dlkt_info_stage_news_corpus'),{proname:'dlkt_info_stage_news_corpus',
  proconfig:['search_path=""','statement_timeout=6s'],body_hash:'d87856e74045901170126efddbcf6763272b8e7527952c1268ba9f4e79ff6c17',prosecdef:true,provolatile:'v'});
 assert.deepEqual(byName.get('dlkt_info_publish_public_snapshot').proconfig,['search_path=""','statement_timeout=12s']);
 for(const name of ['dlkt_info_read_public_snapshot','dlkt_info_claim_public_refresh','dlkt_info_fail_public_refresh'])assert.deepEqual(byName.get(name).proconfig,['search_path=""']);
 const before=(await db.query('select public.dlkt_info_read_database_readiness() value')).rows[0].value;
 assert.equal(before.ready,true);assert.equal(before.schemaFingerprint,'77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea');
 assert.equal(before.schemaRevision,'20261214192834_dlkt_info_news_reading_plan');
 await assert.rejects(db.exec(await readFile('supabase/migrations/20261219092033_dlkt_info_stage_rpc_timeout.sql','utf8')),
  {code:'55000',message:'STAGE_RPC_TIMEOUT_BASELINE_MISMATCH'});
 assert.deepEqual((await db.query('select public.dlkt_info_read_database_readiness() value')).rows[0].value,before);
 // Timeout only changes operational waiting. Missing writer authority, invalid
 // lease and immutable staging/publication checks remain exactly as before.
 const now=Date.now(),value=pair(now),lease=await claim();
 await headers({});await assert.rejects(stage(lease,value.corpus),{code:'42501'});
 await headers({'x-dlkt-share-write':writer});await assert.rejects(stage({...lease,leaseToken:randomUUID()},value.corpus),{code:'55000'});
 await stage(lease,value.corpus);assert.equal(await read(),null);
 await publish(lease,value.snapshot);assert.deepEqual((await read()).corpus,value.corpus);
});
