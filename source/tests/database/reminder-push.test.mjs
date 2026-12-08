import {after,before,beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

const owner=randomUUID(),other=randomUUID(),id=randomUUID(),cap='a'.repeat(43);
const sha=value=>createHash('sha256').update(value).digest('hex');
let db;
async function role(name,uid=null,key=cap) {
  await db.exec('reset role');
  await db.query("select set_config('request.headers',$1,false),set_config('request.jwt.claim.sub',$2,false)",[JSON.stringify({'x-dlkt-reminder-push':key}),uid??'']);
  await db.exec('set role '+name);
}
async function op(name,input={},pilot=owner){
  const r=await db.query('select public.dlkt_info_reminder_push($1,$2,$3::jsonb) as result',[name,pilot,JSON.stringify(input)]);
  return r.rows[0].result;
}
const sub={id,hash:sha('destination'),binding:sha('binding'),sealed:'a'.repeat(130),timezone:'Europe/Bucharest'};
before(async()=>{
  db=new PGlite();await db.waitReady;
  await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create schema dlkt_info_private; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; create table public.dlkt_info_user_memory(owner_id uuid,memory_key text,memory_type text,state jsonb)");
  await db.query('insert into auth.users values ($1),($2)',[owner,other]);
  const schema=await readFile(new URL('../../supabase/migrations/20261207203000_dlkt_info_reminder_push.sql',import.meta.url),'utf8');
  await db.exec(schema.slice(schema.indexOf('-- The pilot is inactive'),schema.indexOf('CREATE OR REPLACE FUNCTION public.dlkt_info_read_database_readiness')));
  await db.query('insert into dlkt_info_private.reminder_push_pilot(owner_id,key_hash,enabled) values ($1,$2,true)',[owner,sha(cap)]);
});
beforeEach(async()=>{await db.exec('reset role;update dlkt_info_private.reminder_push_pilot set tick_count=0,reserved_count=0,armed_at=null,ends_at=null,last_tick=null,first_enrolled_at=null');});
after(async()=>{await db?.close();});
test('push registration and dispatch use separate principals; ciphertext and canonical reminders remain private',async()=>{
  await role('anon');
  await assert.rejects(op('status'),{code:'42501'});
  await assert.rejects(db.query('select * from dlkt_info_private.reminder_push_devices'),{code:'42501'});
  await role('authenticated',other);await assert.rejects(op('subscribe',sub),{code:'42501'});
  await role('authenticated',owner,'b'.repeat(43));await assert.rejects(op('subscribe',sub),{code:'42501'});
  await role('authenticated',owner);await assert.rejects(op('status',{},other),{code:'42501'});
  assert.equal(await op('status',{id}),false);
  assert.equal(await op('subscribe',sub),true);
  assert.equal(await op('subscribe',sub),true);
  assert.equal(await op('status',{id}),true);
  await assert.rejects(op('snapshot'),{code:'42501'});
  await role('anon');assert.equal(await op('snapshot'),null);
});
test('claim is atomic, stale canonical data, edits, revocations and expired devices prevent further sends',async()=>{
  await role('authenticated',owner);await op('subscribe',sub);
  await db.exec('reset role');
  const revision=randomUUID();
  const item={id:randomUUID(),kind:'parking',resolved:false,phone:true,override:{mode:'alert'},dueAt:new Date().toISOString()};
  await db.query('insert into public.dlkt_info_user_memory values($1,$2,$3,$4)',[owner,'wallet-reminders-v1','preference',JSON.stringify({revision,value:{cases:[item]},updatedAt:new Date(Date.now()-5000).toISOString()})]);
  await role('anon');
  const snap=await op('snapshot');assert.equal(snap.devices.length,1);
  const base={id,version:snap.devices[0].version,at:new Date().toISOString(),admissions:snap.admissions,timezone:null,tag:'0'.repeat(32)};
  assert.equal(await op('reserve',{...base,admissions:{}}),null);
  assert.equal(await op('reserve',{...base,timezone:'Europe/Rome'}),null);
  assert.equal(await op('reserve',{...base,at:new Date(Date.now()-120_000).toISOString()}),null);
  assert.equal(await op('reserve',base),sub.sealed);
  assert.equal(await op('reserve',base),null);
  assert.equal(await op('finish',{...base,status:'accepted'}),true);
  assert.equal(await op('finish',{...base,status:'expired'}),false);
  await db.exec('reset role');await db.query("update public.dlkt_info_user_memory set state=jsonb_set(state,'{value,cases}','[1]')");
  await role('anon');assert.equal(await op('reserve',{...base,tag:'1'.repeat(32)}),null);
  await db.exec('reset role');await db.query("update public.dlkt_info_user_memory set state=jsonb_set(state,'{value,cases}',$1)",[JSON.stringify([item])]);
  await role('anon');const newer=await op('snapshot'),alt={...base,at:new Date().toISOString(),admissions:newer.admissions,tag:'2'.repeat(32)};
  assert.equal(await op('reserve',alt),sub.sealed);
  await role('authenticated',owner);await op('revoke',{id});assert.equal(await op('status',{id}),false);
  await role('anon');assert.equal(await op('reserve',{...alt,tag:'3'.repeat(32)}),null);
  assert.equal(await op('snapshot'),'awaiting-enrollment');
});
test('resubscribed endpoint is unique, device count is capped, expiry only removes its own subscription version',async()=>{
  await role('authenticated',owner);await op('subscribe',sub);
  const replacement=randomUUID();await op('subscribe',{...sub,id:replacement});
  assert.equal(await op('status',{id}),false);
  for(let i=0;i<4;i++)await op('subscribe',{...sub,id:randomUUID(),hash:sha('device'+i)});
  await assert.rejects(op('subscribe',{...sub,id:randomUUID(),hash:sha('more')}),{code:'23514'});
  await role('anon');
  const snap=await op('snapshot'),dev=snap.devices.find(d=>d.id===replacement);
  const base={id:dev.id,version:dev.version,at:new Date().toISOString(),admissions:snap.admissions,timezone:null,tag:'4'.repeat(32)};
  assert.equal(await op('reserve',base),sub.sealed);
  await role('authenticated',owner);
  await op('subscribe',{...sub,id:replacement,binding:sha('same endpoint with rotated keys')});
  await role('anon');
  assert.equal(await op('finish',{...base,status:'expired'}),true);
  await role('authenticated',owner);assert.equal(await op('status',{id:replacement}),true);
});

test('actual Wallet and scheduled dispatch use Postgres consent, encrypted device storage and a single delivery for distinct due items',async()=>{
  const {dispatchReminders}=await import('../../.build/src/push/dispatch.js');
  const {createPushCall,readPushConfig}=await import('../../.build/src/push/store.js');
  const {handleWallet}=await import('../../.build/api/wallet.js');
  const {EMPTY_REMINDER_BOOK}=await import('../../.build/src/personal/reminders.js');
  const {createECDH,randomBytes}=await import('node:crypto');
  const {Readable}=await import('node:stream');
  await db.exec('reset role;truncate dlkt_info_private.reminder_push_devices cascade;truncate public.dlkt_info_user_memory');
  const keys=()=>{const k=createECDH('prime256v1');k.generateKeys();return k;};
  const vapid=keys(),k=keys();
  const env={NODE_ENV:'production',DLKT_INFO_ACCOUNT_BRIDGE_ENABLED:'1',DLKT_INFO_AUTH_EMAIL_READY:'1',
    DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS:owner,DLKT_INFO_PUSH_ENABLED:'1',DLKT_INFO_DELIVERY_WORKERS_ENABLED:'0',DLKT_INFO_REAL_DATA_ENABLED:'0',DLKT_INFO_REMINDER_PUSH_CAPABILITY:'phone-pilot-v1',DLKT_INFO_SUPABASE_PROJECT_REF:'abcdefghijklmnopqrst',
    DLKT_INFO_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(30),
    DLKT_INFO_DATA_FOUNDATION_READY:'1',DLKT_INFO_AUTH_ENABLED:'1',DLKT_INFO_PUSH_WORKER_KEY:cap,DLKT_INFO_PUSH_STORAGE_KEY:randomBytes(32).toString('base64url'),
    DLKT_INFO_PUSH_VAPID_PUBLIC_KEY:vapid.getPublicKey().toString('base64url'),DLKT_INFO_PUSH_VAPID_PRIVATE_KEY:Buffer.from(vapid.getPrivateKey('hex').padStart(64,'0'),'hex').toString('base64url'),
    DLKT_INFO_PUSH_VAPID_SUBJECT:'https://www.dlkt.info/',DLKT_INFO_PUSH_RUN_SECRET:'r'.repeat(43)};
  assert.equal(readPushConfig({...env,DLKT_INFO_DELIVERY_WORKERS_ENABLED:'1'}),null);
  const token=[{alg:'HS256',typ:'JWT'},{sub:owner,role:'authenticated'}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).concat('testSignatureOnly00000000').join('.');
  const sub={endpoint:'https://web.push.apple.com/Q-pilot-test-endpoint',keys:{p256dh:k.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
  const json=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
  const readOnlyUrls=[];let expectedCapability=cap;
  const fetcher=async(url,init)=>{
    const path=new URL(url).pathname;readOnlyUrls.push(path);
    if(path==='/auth/v1/user')return json({id:owner,email:'pilot@example.invalid'});
    if(path==='/rest/v1/dlkt_info_user_memory')return json([]);
    assert.equal(path,'/rest/v1/rpc/dlkt_info_reminder_push');
    const body=JSON.parse(init.body);
    assert.equal(init.headers['X-DLKT-Reminder-Push'],expectedCapability);
    const access=init.headers.Authorization;
    if(access!==undefined)assert.equal(access,'Bearer '+token);
    await role(access?'authenticated':'anon',access?owner:null,expectedCapability);
    return json(await op(body.p_op,body.p_input,body.p_owner));
  };
  const deps={environment:env,fetch:fetcher,provisioning:{configured:true,schemaVerified:true,capabilities:{auth:true,persistence:true}}};
  const wallet=async(method,body,headers={})=>{
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=method;req.url='/api/wallet';req.headers={host:'www.dlkt.info',origin:'https://www.dlkt.info','content-type':'application/json','x-dlkt-info-request':'wallet-push-v1',
      'x-dlkt-info-owner':owner,cookie:'__Host-dlkt_info_at='+token,...headers};
    const res={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;},end(v){this.body=JSON.parse(v);}};
    await handleWallet(req,res,deps);return res;
  };
  const otherWorker=await wallet('GET',null,{'x-dlkt-info-request':undefined,authorization:'Bearer '+('x'.repeat(43))});
  assert.equal(otherWorker.statusCode,401);
  const withoutEnrollment=await wallet('GET',null,{'x-dlkt-info-request':undefined,authorization:'Bearer '+env.DLKT_INFO_PUSH_RUN_SECRET});
  assert.equal(withoutEnrollment.statusCode,409);
  const ordinary=await wallet('GET',null,{'x-dlkt-info-request':'wallet-v1'});
  assert.equal(ordinary.statusCode,200);assert.equal(ordinary.headers['X-DLKT-Device-Push'],'1');
  assert.equal((await wallet('GET',null,{cookie:''})).statusCode,401);
  assert.equal((await wallet('GET',null,{'x-dlkt-info-owner':other})).statusCode,409);
  assert.equal((await wallet('PUT',{deviceId:id,timezone:'Europe/Bucharest',subscription:sub})).body.enabled,true);
  assert.equal((await wallet('GET',null,{'x-dlkt-push-device':id})).body.enabled,true);
  await db.exec("reset role;update dlkt_info_private.reminder_push_devices set enabled_at=clock_timestamp()-interval '2 hours'");
  const saved=(await db.query('select sealed,endpoint_hash from dlkt_info_private.reminder_push_devices')).rows[0];
  assert.equal(saved.endpoint_hash,sha(sub.endpoint));assert.equal(saved.sealed.includes(sub.endpoint),false);
  const now=Date.now(),when=new Date(now+800).toISOString(),revision=randomUUID();
  const parking={id:randomUUID(),kind:'parking',title:'secret parking title',dueAt:when,resolved:false,amountCents:null,actionable:true,
    override:{...EMPTY_REMINDER_BOOK.rules.parking,offsetsMinutes:[0],mode:'alert'},allowDuringQuiet:false};
  const state={revision,updatedAt:new Date(now-60_000).toISOString(),value:{...EMPTY_REMINDER_BOOK,cases:[parking]}};
  const store=async(x)=>{await db.exec('reset role');await db.query('delete from public.dlkt_info_user_memory');await db.query('insert into public.dlkt_info_user_memory values($1,$2,$3,$4)',[owner,'wallet-reminders-v1','preference',JSON.stringify(x)]);};
  const targets=[];
  const cfg=readPushConfig(env);assert.ok(cfg);
  const send=async(subscription,tag)=>{assert.deepEqual(subscription,sub);assert.match(tag,/^[a-f0-9]{32}$/);targets.push(tag);return 'accepted';};
  const scoped={...cfg,transport:{publicKey:cfg.transport.publicKey,send}};
  const call=createPushCall({url:env.DLKT_INFO_SUPABASE_URL,publishableKey:env.DLKT_INFO_SUPABASE_PUBLISHABLE_KEY},cfg,fetcher);
  await store(state);await dispatchReminders(scoped,call,()=>now);assert.equal(targets.length,0);
  const enabled={...parking,phone:true};
  await store({...state,value:{...state.value,cases:[enabled,{...enabled,id:randomUUID()}]}});
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,Date.parse(when)-Date.now()+40)));
  await dispatchReminders(scoped,call);await dispatchReminders(scoped,call);assert.equal(targets.length,1);
  await store({...state,value:{...state.value,cases:[{...enabled,resolved:true,dueAt:new Date(now-1000).toISOString()}]}});
  await dispatchReminders(scoped,call,()=>now);assert.equal(targets.length,1);
  assert.equal((await wallet('DELETE',{deviceId:id})).body.enabled,false);
  assert.equal((await wallet('GET',null,{'x-dlkt-push-device':id})).body.enabled,false);
  const {privatePhoneOperatorCredentials}=await import('../../.build/src/push/compact.mjs');
  const master=randomBytes(32).toString('base64url');
  const compactEnv={...env,VERCEL_ENV:'production',DLKT_INFO_CONNECTIONS_ORIGIN:'https://www.dlkt.info',DLKT_INFO_SOURCE_ACQUISITION_ENABLED:'0',DLKT_INFO_PUSH_PILOT_KEY:master};
  for(const name of Object.keys(compactEnv))if(name==='DLKT_INFO_REMINDER_PUSH_CAPABILITY'||name.startsWith('DLKT_INFO_PUSH_')&&name!=='DLKT_INFO_PUSH_PILOT_KEY')delete compactEnv[name];
  deps.environment=compactEnv;
  const compact=readPushConfig(compactEnv);assert.ok(compact);
  expectedCapability=compact.workerKey;
  const operator=privatePhoneOperatorCredentials(master,owner);
  await db.exec('reset role');await db.query('delete from dlkt_info_private.reminder_push_pilot where owner_id=$1',[owner]);
  await db.query('insert into dlkt_info_private.reminder_push_pilot(owner_id,key_hash,enabled) values($1,$2,true)',[owner,operator.workerDigest]);
  const startCalls=readOnlyUrls.length;
  assert.equal((await wallet('GET',null,{'x-dlkt-info-request':undefined,authorization:'Bearer '+master})).statusCode,401);
  assert.equal(readOnlyUrls.length,startCalls,'invalid bearer cannot reach the database');
  assert.equal((await wallet('GET',null,{'x-dlkt-info-request':undefined,authorization:'Bearer '+operator.runSecret})).statusCode,409);
  assert.equal((await wallet('GET',null,{'x-dlkt-info-request':'wallet-v1'})).headers['X-DLKT-Device-Push'],'1');
  const compactStatus=await wallet('GET',null);
  assert.deepEqual(compactStatus.body,{version:'wallet-push-v1',available:true,enabled:false,publicKey:compact.transport.publicKey});
  assert.equal((await wallet('PUT',{deviceId:id,timezone:'Europe/Bucharest',subscription:sub})).body.enabled,true);
  assert.equal((await wallet('DELETE',{deviceId:id})).body.enabled,false);
  assert.ok(readOnlyUrls.includes('/auth/v1/user'));
});
