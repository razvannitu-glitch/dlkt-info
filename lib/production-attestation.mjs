import {sha256} from './source-integrity.mjs';
import {createECDH} from 'node:crypto';

export const PROJECT_ID = 'prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P';
const INSTANCE_HASH = 'dde1fa6adb698002cf3b41d27af1c9f7cac7739cdfeae658b5c249d747facecc';
const PROJECT_REF_HASH = 'c4360dddeb055473b133dcf35896346c765f9e459a5b20e5fd691507eea54059';
const SCHEMA_V10=Object.freeze({fingerprint:'602faa7fff15ce376eeab49f9fdaf5df23f3c909dd23bd238bf5bbf957fd9c58',revision:'20261129214232_dlkt_info_news_history_storage',counts:Object.freeze({relations:37,functions:84,rls:25,policies:29,triggers:34})});
const SCHEMA_V11=Object.freeze({fingerprint:'af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223',revision:'20261207203000_dlkt_info_reminder_push',counts:Object.freeze({relations:40,functions:86,rls:28,policies:29,triggers:35})});
const SCHEMA_V12=Object.freeze({fingerprint:'77d013fb91719594df00825de43db5a82126cd37342d4ad0d3f6c5387e183bea',revision:'20261214192834_dlkt_info_news_reading_plan',counts:Object.freeze({relations:41,functions:88,rls:29,policies:29,triggers:36})});
const matchesSchema=(value,schema)=>value?.schemaFingerprint===schema.fingerprint&&value?.schemaRevision===schema.revision;
const matchesRelease=(manifest,schema)=>manifest.expectedSchemaFingerprint===schema.fingerprint&&manifest.databaseReadinessMigration===schema.revision;

/**
 * The production readiness RPC is read-only and idempotent. Retry only
 * transient connectivity failures or temporary HTTP responses. Security,
 * identity, permission, schema and receipt failures are never retried or waived.
 */
const TRANSPORT_CODES = new Set([
  'UND_ERR_CONNECT_TIMEOUT','ETIMEDOUT','ESOCKETTIMEDOUT','ECONNREFUSED',
  'ECONNRESET','ENETUNREACH','EHOSTUNREACH','EAI_AGAIN','ENOTFOUND',
  'CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);
/**
 * Safe bounded diagnosis for deployment logs. Never prints URL, credential,
 * original exception text, hostname, connection address or nested cause body.
 */
export function classifyReadinessTransport(error) {
  if (error?.name==='TimeoutError'||error?.name==='AbortError') return 'ABORT_TIMEOUT';
  const pending=[error],visited=new Set();
  for (let inspected=0; pending.length&&inspected<8; inspected++) {
    const entry=pending.shift();
    if (!entry||typeof entry!=='object'||visited.has(entry))continue;
    visited.add(entry);
    const code=typeof entry.code==='string'&&TRANSPORT_CODES.has(entry.code)?entry.code:null;
    if (code)return code;
    if (entry.cause&&typeof entry.cause==='object')pending.push(entry.cause);
    if (entry instanceof AggregateError)pending.push(...entry.errors.slice(0,4));
  }
  return 'UNCLASSIFIED_TRANSPORT';
}

// A transient gateway outage must not silently turn into an unverified release.
// Bounded spaced retries avoid bursts while keeping a hard final failure.
const READINESS_TIMEOUTS_MS = Object.freeze([15_000,20_000,30_000,35_000]);
const RETRY_DELAYS_MS = Object.freeze([0,1_500,4_000,8_000]);
const RETRYABLE_STATUS = new Set([408,429,500,502,503,504]);
const ENDPOINT = /^https:\/\/[a-z0-9-]+\.supabase\.co\/rest\/v1\/rpc\/dlkt_info_read_database_readiness$/u;
export async function requestDatabaseReadiness(request,url,publishableKey,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))) {
  if (typeof request !== 'function' || typeof url !== 'string' || !ENDPOINT.test(url) ||
      typeof publishableKey !== 'string' || !publishableKey.startsWith('sb_publishable_') || typeof sleep !== 'function') {
    throw new Error('BUILD_DATABASE_ATTESTATION_REQUEST_INVALID');
  }
  for (let i=0; i<READINESS_TIMEOUTS_MS.length; i++) {
    if (RETRY_DELAYS_MS[i]>0) await sleep(RETRY_DELAYS_MS[i]);
    let response;
    try {
      response=await request(url,{
        method:'POST',
        headers:{apikey:publishableKey,'Content-Type':'application/json'},
        body:'{}',
        signal:AbortSignal.timeout(READINESS_TIMEOUTS_MS[i]),
        redirect:'error',
        cache:'no-store',
      });
    } catch(error) {
      if (!(error instanceof TypeError) && error?.name!=='TimeoutError' && error?.name!=='AbortError') {
        throw new Error('BUILD_DATABASE_ATTESTATION_TRANSPORT');
      }
      if (i===READINESS_TIMEOUTS_MS.length-1) {
        console.warn('DLKT_DATABASE_READINESS_BLOCKED','TRANSPORT',classifyReadinessTransport(error));
        throw new Error('BUILD_DATABASE_ATTESTATION_UNAVAILABLE');
      }
      console.warn('DLKT_DATABASE_READINESS_RETRY',i+1,'TRANSPORT',classifyReadinessTransport(error));
      continue;
    }
    if (response.ok) return response;
    await response.body?.cancel();
    if (!RETRYABLE_STATUS.has(response.status)) throw new Error('BUILD_DATABASE_ATTESTATION_HTTP');
    if (i===READINESS_TIMEOUTS_MS.length-1) throw new Error('BUILD_DATABASE_ATTESTATION_UNAVAILABLE');
    console.warn('DLKT_DATABASE_READINESS_RETRY',i+1,'TEMPORARY_HTTP');
  }
  throw new Error('BUILD_DATABASE_ATTESTATION_UNAVAILABLE');
}

export function validPrivatePhoneKeys(env) {
  const keys=[env.DLKT_INFO_PUSH_WORKER_KEY,env.DLKT_INFO_PUSH_STORAGE_KEY,env.DLKT_INFO_PUSH_RUN_SECRET,env.DLKT_INFO_PUSH_VAPID_PRIVATE_KEY];
  if (keys.some(key=>typeof key!=='string'||!/^[A-Za-z0-9_-]{43}$/u.test(key)||Buffer.from(key,'base64url').toString('base64url')!==key)
      ||new Set(keys).size!==4||keys.includes(env.CRON_SECRET)) return false;
  const subject=env.DLKT_INFO_PUSH_VAPID_SUBJECT;
  if (typeof subject!=='string'||subject.length>254||!(subject==='https://www.dlkt.info/'||/^mailto:[^\s@?#<>]+@[^\s@?#<>]+\.[^\s@?#<>]+$/iu.test(subject))) return false;
  try {
    const signer=createECDH('prime256v1');
    signer.setPrivateKey(Buffer.from(keys[3],'base64url'));
    return signer.getPublicKey().toString('base64url')===env.DLKT_INFO_PUSH_VAPID_PUBLIC_KEY;
  } catch {return false;}
}
export async function attestProduction(manifest, env = process.env, request = fetch) {
  if (env.VERCEL !== '1' || env.VERCEL_PROJECT_ID !== PROJECT_ID || env.VERCEL_ENV !== 'production' || !env.VERCEL_OIDC_TOKEN) throw new Error('BUILD_IDENTITY');
  const instanceId = env.DLKT_INFO_DATABASE_INSTANCE_ID ?? '';
  const projectRef = env.DLKT_INFO_SUPABASE_PROJECT_REF ?? '';
  if (sha256(instanceId) !== INSTANCE_HASH || sha256(projectRef) !== PROJECT_REF_HASH) throw new Error('PRODUCTION_IDENTITY_MISMATCH');
  const expected = {
    DLKT_INFO_SUPABASE_URL: `https://${projectRef}.supabase.co`,
    DLKT_INFO_DATA_FOUNDATION_READY: '1', DLKT_INFO_AUTH_ENABLED: '1',
    DLKT_INFO_ACCOUNT_BRIDGE_ENABLED: '1', DLKT_INFO_AUTH_EMAIL_READY: '1',
    DLKT_INFO_REAL_DATA_ENABLED: '0', DLKT_INFO_SOURCE_ACQUISITION_ENABLED: '0', DLKT_INFO_DELIVERY_WORKERS_ENABLED: '0',
  };
  if (Object.entries(expected).some(([key, value]) => env[key] !== value) || !env.DLKT_INFO_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) throw new Error('PRODUCTION_CONFIG_MISMATCH');
  if (env.DLKT_INFO_CONNECTIONS_ORIGIN !== 'https://www.dlkt.info' || !/^[A-Za-z0-9_-]{43}$/u.test(env.DLKT_INFO_CONNECTIONS_TOKEN_KEY ?? '')) throw new Error('CONNECTION_CONFIG');
  for (const provider of ['GMAIL', 'OUTLOOK', 'INSTAGRAM', 'FACEBOOK_PAGES']) {
    if (env[`DLKT_INFO_${provider}_ENABLED`] === '1' || env[`DLKT_INFO_${provider}_PUBLIC_READY`] === '1') throw new Error('EXTERNAL_PROVIDER_NOT_YET_VERIFIED');
  }
  const response = await requestDatabaseReadiness(request,`${expected.DLKT_INFO_SUPABASE_URL}/rest/v1/rpc/dlkt_info_read_database_readiness`,env.DLKT_INFO_SUPABASE_PUBLISHABLE_KEY);
  let value;
  try { value = await response.json(); } catch { throw new Error('BUILD_DATABASE_ATTESTATION_RESPONSE'); }
  // bootstrap verifies the source pin before this module is loaded.
  const {privatePhoneEnvironment}=await import('../source/src/push/compact.mjs');
  const selected=privatePhoneEnvironment(env);
  if(!selected)throw new Error('BUILD_PUSH_CAPABILITY_MISMATCH');
  env=selected;
  const transition=env.DLKT_INFO_SCHEMA_TRANSITION_V10==='1';
  const readingPlanTransition=env.DLKT_INFO_SCHEMA_TRANSITION_V12==='1';
  if(transition&&(env.DLKT_INFO_PUSH_ENABLED==='1'||env.DLKT_INFO_PUSH_WORKER_KEY))throw new Error('BUILD_PUSH_TRANSITION_CONFLICT');
  if (env.DLKT_INFO_PUSH_ENABLED==='1' && (env.DLKT_INFO_REMINDER_PUSH_CAPABILITY!=='phone-pilot-v1'||transition
    || ![SCHEMA_V11,SCHEMA_V12].some(schema=>matchesSchema(value,schema))||env.DLKT_INFO_REMINDERS_PREVIEW==='all'
    || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(env.DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS??'')
    || !validPrivatePhoneKeys(env))) throw new Error('BUILD_PUSH_CAPABILITY_MISMATCH');
  verifyDatabaseReadiness(value, manifest, instanceId,readingPlanTransition?'v12':transition);
}
export function verifyDatabaseReadiness(value, manifest, instanceId, allowPrevious=false) {
  const checks = ['rls', 'identity', 'policies', 'triggers', 'functions', 'relations', 'searchPath', 'privateSchema', 'privateTables', 'securityDefiner', 'noUnexpectedObjects', 'publicRpcPermissions', 'publicDataPermissions', 'privateFunctionPermissions'];
  // The legacy boolean belongs only to the v11 -> v10 release bridge. The
  // additive v12 -> v11 bridge needs its own explicitly selected environment flag.
  const current=value?.schemaFingerprint===manifest.expectedSchemaFingerprint&&value?.schemaRevision===manifest.databaseReadinessMigration;
  const previous=allowPrevious===true&&matchesRelease(manifest,SCHEMA_V11)&&matchesSchema(value,SCHEMA_V10)
    ||allowPrevious==='v12'&&matchesRelease(manifest,SCHEMA_V12)&&matchesSchema(value,SCHEMA_V11);
  const schema=[SCHEMA_V10,SCHEMA_V11,SCHEMA_V12].find(entry=>entry.fingerprint===value?.schemaFingerprint);
  if((current||previous)&&schema){
    if(!matchesSchema(value,schema)||!value.counts||Object.keys(value.counts).length!==15||Object.entries(schema.counts).some(([name,count])=>['Expected','Present','Total'].some(suffix=>value.counts[name+suffix]!==count))
      ||!value.checks||Object.keys(value.checks).length!==checks.length)throw new Error('BUILD_DATABASE_ATTESTATION_MISMATCH');
  }
  if (value?.ready !== true || value.instanceId !== instanceId || value.version !== 'dlkt-info-database-readiness-2' ||
      (!current&&!previous) ||
      value.automaticExecution !== false || value.publicCardsEnabled !== false || checks.some(key => value.checks?.[key] !== true)) throw new Error('BUILD_DATABASE_ATTESTATION_MISMATCH');
  if (value.activationReceipt !== sha256(`${instanceId}:${value.schemaFingerprint}:${value.schemaRevision}`)) throw new Error('BUILD_DATABASE_RECEIPT');
}
