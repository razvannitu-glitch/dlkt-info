import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomUUID,randomBytes,createECDH} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {verifyDatabaseReadiness} from '../../../lib/production-attestation.mjs';
import {readDatabaseReadiness} from '../../.build/src/provisioning/guards.js';
import {projectProvisioningControl} from '../../.build/src/provisioning/projection.js';
import {EXPECTED_SCHEMA_FINGERPRINT,DATABASE_READINESS_MIGRATION,serializeSchemaManifest} from '../../.build/src/provisioning/readiness-manifest.js';
import {EMPTY_REMINDER_BOOK} from '../../.build/src/personal/reminders.js';
import {dispatchReminders} from '../../.build/src/push/dispatch.js';
import {sealSubscription} from '../../.build/src/push/store.js';
const previousFingerprint='af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223';
const previousRevision='20261207203000_dlkt_info_reminder_push';
const readinessChecks=['rls','identity','policies','triggers','functions','relations','searchPath','privateSchema','privateTables','securityDefiner','noUnexpectedObjects','publicRpcPermissions','publicDataPermissions','privateFunctionPermissions'];
const owner=randomUUID(),dev=randomUUID(),cap='a'.repeat(43),hash=s=>createHash('sha256').update(s).digest('hex');
let db,pre,post,identity;
const fingerprint=EXPECTED_SCHEMA_FINGERPRINT,revision=DATABASE_READINESS_MIGRATION;
const read=async()=> (await db.query('select public.dlkt_info_read_database_readiness() r')).rows[0].r;
async function role(n,uid=''){
 await db.exec('reset role');
 await db.query("select set_config('request.headers',$1,false),set_config('request.jwt.claim.sub',$2,false)",[JSON.stringify({'x-dlkt-reminder-push':cap}),uid]);await db.exec('set role '+n);
}
async function call(op,x={}){const r=await db.query('select public.dlkt_info_reminder_push($1,$2,$3::jsonb) r',[op,owner,JSON.stringify(x)]);return r.rows[0].r;}
before(async()=>{
 db=new PGlite();await db.waitReady;
 await db.exec("create role anon noinherit;create role authenticated noinherit;create role service_role noinherit bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb not null default '{}');create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role()returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$");
 for(const n of (await readdir('supabase/migrations')).filter(n=>n.endsWith('.sql')).sort()){
   if(n===revision+'.sql')pre=await read();
   await db.exec(await readFile('supabase/migrations/'+n,'utf8'));
 }
 post=await read();
 identity=(await db.query('select public.dlkt_info_read_system_identity() r')).rows[0].r;
});
after(async()=>{await db?.close();});
test('physical intact v11/v12 databases produce independently verified build and runtime receipts for a staged cutover',async()=>{
 assert.equal(pre.ready,true);assert.equal(pre.schemaFingerprint,previousFingerprint);assert.equal(pre.schemaRevision,previousRevision);
 assert.equal(post.ready,true);assert.equal(post.schemaFingerprint,fingerprint);assert.equal(hash(serializeSchemaManifest()),fingerprint);
 assert.equal(post.schemaRevision,revision);
 for(const [value,expected] of [[pre,{relations:40,functions:86,rls:28,policies:29,triggers:35}],[post,{relations:41,functions:88,rls:29,policies:29,triggers:36}]]){
  assert.deepEqual(value.counts,Object.fromEntries(Object.entries(expected).flatMap(([name,count])=>['Expected','Present','Total'].map(suffix=>[name+suffix,count]))));
  assert.deepEqual(value.checks,Object.fromEntries(readinessChecks.map(name=>[name,true])));
  assert.equal(value.activationReceipt,hash(value.instanceId+':'+value.schemaFingerprint+':'+value.schemaRevision));
 }
 const mf={expectedSchemaFingerprint:fingerprint,databaseReadinessMigration:revision};
 verifyDatabaseReadiness(pre,mf,pre.instanceId,'v12');
 for(const bridge of [false,true])assert.throws(()=>verifyDatabaseReadiness(pre,mf,pre.instanceId,bridge),/BUILD_DATABASE_ATTESTATION_MISMATCH/);
 verifyDatabaseReadiness(post,mf,post.instanceId);readDatabaseReadiness(pre,true);readDatabaseReadiness(post,false);
 assert.throws(()=>readDatabaseReadiness(pre,false));assert.throws(()=>readDatabaseReadiness({...post,schemaFingerprint:'a'.repeat(64)},true));
 const runtime=(value,flags={})=>projectProvisioningControl({environment:{
  DLKT_INFO_SUPABASE_PROJECT_REF:'abcdefghijklmnopqrst',DLKT_INFO_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',
  DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'a'.repeat(32),DLKT_INFO_DATABASE_INSTANCE_ID:identity.instanceId,
  DLKT_INFO_DATA_FOUNDATION_READY:'1',DLKT_INFO_AUTH_ENABLED:'1',DLKT_INFO_REAL_DATA_ENABLED:'0',DLKT_INFO_SOURCE_ACQUISITION_ENABLED:'0',DLKT_INFO_DELIVERY_WORKERS_ENABLED:'0',...flags,
 },fetch:async url=>{
  if(String(url).endsWith('/dlkt_info_read_system_identity'))return Response.json(identity);
  assert.ok(String(url).endsWith('/dlkt_info_read_database_readiness'));return Response.json(value);
 }});
 assert.equal((await runtime(pre)).schemaVerified,false);
 assert.equal((await runtime(pre,{DLKT_INFO_SCHEMA_TRANSITION_V10:'1'})).schemaVerified,false);
 for(const [value,bridge] of [[pre,'v12'],[post,false]]){
  const flags=bridge==='v12'?{DLKT_INFO_SCHEMA_TRANSITION_V12:'1'}:{};
  const projected=await runtime(value,flags);
  assert.equal(projected.schemaVerified,true);assert.equal(projected.activationReceipt,value.activationReceipt);assert.equal(projected.capabilities.auth,true);
  for(const name of Object.keys(value.counts)){
   const tampered={...value,counts:{...value.counts,[name]:value.counts[name]+1}};
   assert.throws(()=>verifyDatabaseReadiness(tampered,mf,value.instanceId,bridge),/BUILD_DATABASE_ATTESTATION_MISMATCH/);
   assert.throws(()=>readDatabaseReadiness(tampered,true));
  }
  for(const name of readinessChecks){
   const tampered={...value,checks:{...value.checks,[name]:false}};
   assert.throws(()=>verifyDatabaseReadiness(tampered,mf,value.instanceId,bridge),/BUILD_DATABASE_ATTESTATION_MISMATCH/);
   assert.throws(()=>readDatabaseReadiness(tampered,true));
  }
  const tampered={...value,activationReceipt:'a'.repeat(64)};
  assert.throws(()=>verifyDatabaseReadiness(tampered,mf,value.instanceId,bridge),/BUILD_DATABASE_RECEIPT/);
  const rejected=await runtime(tampered,flags);
  assert.equal(rejected.schemaVerified,false);assert.equal(rejected.blocker,'DLKT_INFO_DATABASE_ACTIVATION_RECEIPT_INVALID');
 }
});
test('v12 preserves the private pilot allowlists against extended grants and a disabled admission trigger',async()=>{
 for(const [sql,check] of [
   ['grant select on dlkt_info_private.reminder_push_devices to service_role','privateTables'],
   ['grant execute on function public.dlkt_info_reminder_push(text,uuid,jsonb) to public','publicRpcPermissions'],
   ['alter table public.dlkt_info_user_memory disable trigger dlkt_info_reminder_push_changes','triggers']
 ]){
  await db.exec('begin');try{await db.exec(sql);const v=await read();assert.equal(v.ready,false);assert.equal(v.checks[check],false);assert.equal(v.activationReceipt,null);}finally{await db.exec('rollback');}
 }
});
test('private pilot has no owner until separately provisioned; enrollment never spends an operator check',async()=>{
 assert.equal((await db.query('select * from dlkt_info_private.reminder_push_pilot')).rows.length,0);
 await db.query('insert into auth.users(id) values($1)',[owner]);
 await db.query('insert into dlkt_info_private.reminder_push_pilot(owner_id,key_hash,enabled) values($1,$2,true)',[owner,hash(cap)]);
 await role('authenticated',owner);assert.equal(await call('status',{id:dev}),false);
 await role('anon');assert.equal(await call('snapshot'),'awaiting-enrollment');
 await db.exec('reset role');const row=(await db.query('select armed_at,ends_at,tick_count from dlkt_info_private.reminder_push_pilot')).rows[0];assert.deepEqual(row,{armed_at:null,ends_at:null,tick_count:0});
 await role('authenticated',owner);assert.equal(await call('status',{id:dev}),false);
});

test('an unrelated edit after parking is due preserves its phone alert; resolving, fresh opt-in, digest and stale scheduler remain correct',async()=>{
  await db.exec('reset role');
  const ecdh=createECDH('prime256v1');ecdh.generateKeys();const sent=[];
  const sub={endpoint:'https://web.push.apple.com/unit-test',keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
  const cfg={owner,workerKey:cap,storageKey:randomBytes(32),transport:{publicKey:'unused-in-dispatch',async send(_sub,tag){sent.push(tag);return 'accepted';}}};
  await role('authenticated',owner);
  await call('subscribe',{id:dev,hash:hash(sub.endpoint),binding:hash(JSON.stringify(sub)),sealed:sealSubscription(sub,cfg,dev),timezone:'Europe/Bucharest'});
  let book={...EMPTY_REMINDER_BOOK,cases:[]};
  const save=async b=>{
    await role('authenticated',owner);
    await db.query("insert into public.dlkt_info_user_memory(owner_id,memory_key,memory_type,state) values($1,'wallet-reminders-v1','preference',$2) on conflict(owner_id,memory_key)do update set state=excluded.state",
      [owner,JSON.stringify({version:'wallet-reminders-v1',revision:randomUUID(),updatedAt:new Date().toISOString(),value:b})]);book=b;
  };
  const rpc=async(op,params)=>{await role('anon');return call(op,params);};
  const firstDue=Date.now()+500;
  const parking={id:randomUUID(),kind:'parking',title:'parking',dueAt:new Date(firstDue).toISOString(),resolved:false,amountCents:null,actionable:true,
    override:{...EMPTY_REMINDER_BOOK.rules.parking,offsetsMinutes:[0],mode:'alert'},allowDuringQuiet:false,phone:true};
  const refund={...parking,id:randomUUID(),kind:'refund',title:'before',dueAt:new Date(firstDue+24*3600000).toISOString()};
  await save({...book,cases:[parking,refund]});
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,firstDue-Date.now()+40)));
  await save({...book,cases:[parking,{...refund,title:'unrelated change',amountCents:250}]});
  await dispatchReminders(cfg,rpc);
  assert.equal(sent.length,1,'unchanged due parking survives unrelated refund save');
  await dispatchReminders(cfg,rpc);assert.equal(sent.length,1,'no duplicate');

  // Re-arm genuinely in the future, resolve between calculation and reservation.
  const nextDue=Date.now()+350;
  const second={...parking,id:randomUUID(),dueAt:new Date(nextDue).toISOString()};
  await save({...book,cases:[second]});
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,nextDue-Date.now()+40)));
  await dispatchReminders(cfg,async(op,input)=>{
    if(op==='reserve')await save({...book,cases:[{...second,resolved:true}]});
    return rpc(op,input);
  });
  assert.equal(sent.length,1,'resolution before send wins');

  const old={...parking,id:randomUUID(),dueAt:new Date(Date.now()-5000).toISOString()};
  await save({...book,cases:[old]});await dispatchReminders(cfg,rpc);
  assert.equal(sent.length,1,'new consent never backfills');
  await db.exec('reset role');await db.exec("update dlkt_info_private.reminder_push_pilot set last_tick=clock_timestamp()-interval '4 minutes'");
  await role('authenticated',owner);await assert.rejects(call('status',{id:dev}),{code:'55000'});
  assert.equal(await call('revoke',{id:dev}),false,'revocation stays available during scheduler outage');
});

test('private PostgreSQL enforces fresh consent for a new pilot, six scans, five claims, expiry and durable cleanup',async()=>{
  const deviceInput={id:dev,hash:hash('local-test-device'),binding:hash('local-binding'),sealed:'A'.repeat(130),timezone:'Europe/Bucharest'};
  const resetPilot=async()=>{
    await db.exec('reset role');
    await db.query('delete from dlkt_info_private.reminder_push_pilot where owner_id=$1',[owner]);
    assert.equal((await db.query('select count(*)::int n from dlkt_info_private.reminder_push_devices')).rows[0].n,0);
    assert.equal((await db.query('select count(*)::int n from dlkt_info_private.reminder_push_receipts')).rows[0].n,0);
    await db.query('insert into dlkt_info_private.reminder_push_pilot(owner_id,key_hash,enabled) values($1,$2,true)',[owner,hash(cap)]);
  };
  const row=async()=>{await db.exec('reset role');return (await db.query('select * from dlkt_info_private.reminder_push_pilot')).rows[0];};
  await resetPilot();
  await role('authenticated',owner);assert.equal(await call('status',{id:dev}),false);
  await role('anon');assert.equal(await call('snapshot'),'awaiting-enrollment');
  assert.equal((await row()).tick_count,0);
  await role('authenticated',owner);assert.equal(await call('subscribe',deviceInput),true);
  const waiting=await row();
  assert.ok(waiting.first_enrolled_at);assert.equal(waiting.armed_at,null);assert.equal(waiting.ends_at,null);
  await db.exec("update public.dlkt_info_user_memory set state=jsonb_set(state,'{value,cases,0,title}',to_jsonb('renamed'::text)) where memory_key='wallet-reminders-v1'");
  assert.deepEqual((await row()).admissions,{},'old consent cannot be imported into a new run by a label edit');
  for(const value of ['false','true'])await db.query("update public.dlkt_info_user_memory set state=jsonb_set(state,'{value,cases,0,phone}',$1::jsonb) where memory_key='wallet-reminders-v1'",[value]);
  const admitted=await row();assert.equal(Object.keys(admitted.admissions).length,1);
  await role('anon');const snap=await call('snapshot');
  const active=await row();assert.equal(active.tick_count,1);assert.equal(Date.parse(active.ends_at)-Date.parse(active.armed_at),300_000);
  const at=(await db.query('select clock_timestamp()::text at')).rows[0].at;
  await role('anon');
  for(let i=1;i<=6;i++){
    const result=await call('reserve',{id:dev,version:snap.devices[0].version,admissions:snap.admissions,timezone:null,at,tag:i.toString(16).padStart(32,'0')});
    assert.equal(result,i<=5?deviceInput.sealed:null);
  }
  assert.equal((await row()).reserved_count,5);
  await role('authenticated',owner);assert.equal(await call('status',{id:dev}),'ended');
  await assert.rejects(call('subscribe',deviceInput),{code:'55000'});
  await resetPilot();
  await role('authenticated',owner);await call('subscribe',deviceInput);
  await db.exec('reset role');
  for(const value of ['false','true'])await db.query("update public.dlkt_info_user_memory set state=jsonb_set(state,'{value,cases,0,phone}',$1::jsonb) where memory_key='wallet-reminders-v1'",[value]);
  await role('anon');let finalScan;
  for(let i=0;i<6;i++)finalScan=await call('snapshot');
  assert.equal(Object.keys(finalScan.admissions).length,1);
  await role('authenticated',owner);
  await db.query("update public.dlkt_info_user_memory set state=jsonb_set(state,'{value,cases,0,resolved}','true') where memory_key='wallet-reminders-v1'");
  await role('anon');
  const lastInstant=(await db.query('select clock_timestamp()::text at')).rows[0].at;
  assert.equal(await call('reserve',{id:dev,version:finalScan.devices[0].version,admissions:finalScan.admissions,timezone:null,at:lastInstant,tag:'e'.repeat(32)}),null,'resolution on the sixth and final scan must win');
  assert.equal(await call('snapshot'),null);assert.equal((await row()).tick_count,6);
  await role('authenticated',owner);assert.equal(await call('status',{id:dev}),'ended');
  await db.exec('reset role;update dlkt_info_private.reminder_push_pilot set enabled=false');
  await role('authenticated',owner);assert.equal(await call('revoke',{id:dev}),false);
  await resetPilot();
  await role('authenticated',owner);await call('subscribe',deviceInput);
  await role('anon');await call('snapshot');await db.exec("reset role;update dlkt_info_private.reminder_push_pilot set started_at=started_at-interval '10 minutes',first_enrolled_at=first_enrolled_at-interval '10 minutes',armed_at=armed_at-interval '10 minutes',ends_at=ends_at-interval '10 minutes'");
  await role('anon');assert.equal(await call('snapshot'),null);
  await role('authenticated',owner);assert.equal(await call('status',{id:dev}),'ended');assert.equal(await call('revoke',{id:dev}),false);
  await resetPilot();await db.exec("update dlkt_info_private.reminder_push_pilot set started_at=started_at-interval '8 days'");
  await role('authenticated',owner);assert.equal(await call('status',{id:dev}),'ended');await assert.rejects(call('subscribe',deviceInput),{code:'55000'});
});
