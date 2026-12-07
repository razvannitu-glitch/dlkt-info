import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createECDH,randomUUID,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {privatePhoneEnvironment,privatePhoneOperatorCredentials} from '../source/src/push/compact.mjs';
import {validPrivatePhoneKeys} from '../lib/production-attestation.mjs';

function fixture(){
  return {VERCEL_ENV:'production',DLKT_INFO_CONNECTIONS_ORIGIN:'https://www.dlkt.info',DLKT_INFO_REAL_DATA_ENABLED:'0',
    DLKT_INFO_DELIVERY_WORKERS_ENABLED:'0',DLKT_INFO_SOURCE_ACQUISITION_ENABLED:'0',DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS:randomUUID(),
    DLKT_INFO_PUSH_PILOT_KEY:randomBytes(32).toString('base64url')};
}
test('single compact production slot deterministically supplies separate purpose-, owner- and scope-bound keys',()=>{
  const env=fixture(),derived=privatePhoneEnvironment(env);
  assert.ok(derived);assert.ok(validPrivatePhoneKeys(derived));assert.deepEqual(derived,privatePhoneEnvironment(env));
  const op=privatePhoneOperatorCredentials(env.DLKT_INFO_PUSH_PILOT_KEY,env.DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS);
  assert.deepEqual(Object.keys(op).sort(),['runSecret','workerDigest']);
  assert.equal(op.workerDigest,createHash('sha256').update(derived.DLKT_INFO_PUSH_WORKER_KEY,'utf8').digest('hex'));
  assert.equal(op.runSecret,derived.DLKT_INFO_PUSH_RUN_SECRET);
  const signer=createECDH('prime256v1');signer.setPrivateKey(Buffer.from(derived.DLKT_INFO_PUSH_VAPID_PRIVATE_KEY,'base64url'));
  assert.equal(signer.getPublicKey().toString('base64url'),derived.DLKT_INFO_PUSH_VAPID_PUBLIC_KEY);
  const secrets=['DLKT_INFO_PUSH_RUN_SECRET','DLKT_INFO_PUSH_WORKER_KEY','DLKT_INFO_PUSH_STORAGE_KEY','DLKT_INFO_PUSH_VAPID_PRIVATE_KEY'];
  assert.equal(new Set([env.DLKT_INFO_PUSH_PILOT_KEY,...secrets.map(x=>derived[x])]).size,5);
  const newOwner=privatePhoneEnvironment({...env,DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS:randomUUID()});
  assert.ok(newOwner);for(const name of secrets)assert.notEqual(newOwner[name],derived[name]);
  assert.equal(privatePhoneEnvironment({...env,DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS:env.DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS.toUpperCase()}).DLKT_INFO_PUSH_VAPID_PUBLIC_KEY,derived.DLKT_INFO_PUSH_VAPID_PUBLIC_KEY);
});
test('mixed, transition, noncanonical, missing-owner and identifier-reuse configurations stay off',()=>{
  const e=fixture(),legacy={DLKT_INFO_PUSH_ENABLED:'1'};
  assert.equal(privatePhoneEnvironment(legacy),legacy);
  for(const changes of [{VERCEL_ENV:'preview'},{DLKT_INFO_CONNECTIONS_ORIGIN:'https://other.invalid'},{DLKT_INFO_REAL_DATA_ENABLED:'1'},
    {DLKT_INFO_DELIVERY_WORKERS_ENABLED:'1'},{DLKT_INFO_SOURCE_ACQUISITION_ENABLED:'1'},
    {DLKT_INFO_SCHEMA_TRANSITION_V10:'1'},{DLKT_INFO_REMINDERS_PREVIEW:'all'},
    {DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS:e.DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS+','+randomUUID()},
    {DLKT_INFO_PUSH_PILOT_KEY:'noncanonical'},{DLKT_INFO_PUSH_PILOT_KEY:'1'.repeat(43)},
    {DLKT_INFO_PUSH_ENABLED:'0'},{DLKT_INFO_PUSH_RUN_SECRET:''},{DLKT_INFO_CONNECTIONS_TOKEN_KEY:e.DLKT_INFO_PUSH_PILOT_KEY},
    {CRON_SECRET:e.DLKT_INFO_PUSH_PILOT_KEY}])assert.equal(privatePhoneEnvironment({...e,...changes}),null);
  const opts={encoding:'utf8',env:{DLKT_INFO_RUN_PRIVATE_PUSH_PILOT:'1',DLKT_INFO_PUSH_RUN_SECRET:'r'.repeat(43),DLKT_INFO_PUSH_PILOT_KEY:e.DLKT_INFO_PUSH_PILOT_KEY}};
  const child=spawnSync(process.execPath,['scripts/reminder-push-pilot.mjs','--run'],opts);
  assert.notEqual(child.status,0);assert.match(child.stderr,/PILOT_EXPLICIT_START_REQUIRED/);assert.ok(!child.stderr.includes(e.DLKT_INFO_PUSH_PILOT_KEY));
});


test('published synthetic derivation vector pins compatibility across future deploys',()=>{
  const env={...fixture(),DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS:'a1111111-2222-4333-8444-555555555555',
    DLKT_INFO_PUSH_PILOT_KEY:Buffer.from(Array.from({length:32},(_,i)=>i)).toString('base64url')};
  const derived=privatePhoneEnvironment(env),op=privatePhoneOperatorCredentials(env.DLKT_INFO_PUSH_PILOT_KEY,env.DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS);
  assert.equal(derived.DLKT_INFO_PUSH_VAPID_PUBLIC_KEY,'BMtdt25xGt-oRDCXIlQB_U5QAK2J_KJfzLiFd1-8xXCQgTy0nkj5nZAjys5huyXPXSzboeFGWi6ypTN8XjXZjDQ');
  assert.equal(op.workerDigest,'314c57e613b4d437588f3737cf86b27cf1240c5e99af17f11946b1a40f509d82');
  assert.equal(createHash('sha256').update(op.runSecret).digest('hex'),'583dc489d575a16b10d4d4c6f59f59f2a00c8d0f08f1b917c1c48b05b2ac2ed0');
});
