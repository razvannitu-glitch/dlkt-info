// @ts-check
import {createECDH,createHash,hkdfSync} from 'node:crypto';

const ROOT_KEY='DLKT_INFO_PUSH_PILOT_KEY';
const ORIGIN='https://www.dlkt.info';
const CAPABILITY='phone-pilot-v1';
const LEGACY=['DLKT_INFO_PUSH_ENABLED','DLKT_INFO_REMINDER_PUSH_CAPABILITY','DLKT_INFO_PUSH_WORKER_KEY',
  'DLKT_INFO_PUSH_STORAGE_KEY','DLKT_INFO_PUSH_RUN_SECRET','DLKT_INFO_PUSH_VAPID_PUBLIC_KEY',
  'DLKT_INFO_PUSH_VAPID_PRIVATE_KEY','DLKT_INFO_PUSH_VAPID_SUBJECT'];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const FORMAT=/^[A-Za-z0-9_-]{43}$/u;
/** @typedef {Readonly<Record<string,string|undefined>>} Environment */

/** Dedicated server-side derivation, identical in build, privileged provisioning and runtime.
 * @param {string} master @param {string} owner */
function derive(master,owner) {
  if (!UUID.test(owner)||!FORMAT.test(master)) throw Error('PRIVATE_PHONE_CONFIGURATION_INVALID');
  const seed=Buffer.from(master,'base64url');
  if (seed.length!==32||seed.toString('base64url')!==master) throw Error('PRIVATE_PHONE_CONFIGURATION_INVALID');
  const scope='dlkt.info/private-push/compact-v1|'+ORIGIN+'|'+CAPABILITY+'|'+owner.toLowerCase()+'|';
  /** @param {string} purpose */
  const extract=purpose=>Buffer.from(hkdfSync('sha256',seed,'DLKT private phone key derivation v1',scope+purpose,32));
  const curve=createECDH('prime256v1');
  for (let i=0;i<16;i++) {
    const scalar=extract('vapid-p256/'+i);
    try {curve.setPrivateKey(scalar);} catch {continue;}
    return {
      DLKT_INFO_PUSH_ENABLED:'1',DLKT_INFO_REMINDER_PUSH_CAPABILITY:CAPABILITY,
      DLKT_INFO_PUSH_WORKER_KEY:extract('database-rpc').toString('base64url'),
      DLKT_INFO_PUSH_STORAGE_KEY:extract('subscription-aes-gcm').toString('base64url'),
      DLKT_INFO_PUSH_RUN_SECRET:extract('operator-run').toString('base64url'),
      DLKT_INFO_PUSH_VAPID_PUBLIC_KEY:curve.getPublicKey().toString('base64url'),
      DLKT_INFO_PUSH_VAPID_PRIVATE_KEY:scalar.toString('base64url'),DLKT_INFO_PUSH_VAPID_SUBJECT:ORIGIN+'/'
    };
  }
  throw Error('PRIVATE_PHONE_CONFIGURATION_INVALID');
}

/** For a privileged provisioning process. Only the one-way digest and run-only bearer leave this boundary.
 * @param {string} master @param {string} owner */
export function privatePhoneOperatorCredentials(master,owner) {
  const keys=derive(master,owner);
  return {workerDigest:createHash('sha256').update(keys.DLKT_INFO_PUSH_WORKER_KEY,'utf8').digest('hex'),runSecret:keys.DLKT_INFO_PUSH_RUN_SECRET};
}

/** A configured compact credential cannot silently fall back to another mode or widen enrollment.
 * @param {Environment} env @returns {Environment|null} */
export function privatePhoneEnvironment(env) {
  const master=env[ROOT_KEY];
  if (master===undefined) return env;
  const owner=env.DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS;
  if (!owner||!UUID.test(owner)||env.VERCEL_ENV!=='production'||env.DLKT_INFO_CONNECTIONS_ORIGIN!==ORIGIN
    ||env.DLKT_INFO_SCHEMA_TRANSITION_V10==='1'||env.DLKT_INFO_REAL_DATA_ENABLED!=='0'
    ||env.DLKT_INFO_DELIVERY_WORKERS_ENABLED!=='0'||env.DLKT_INFO_SOURCE_ACQUISITION_ENABLED!=='0'
    ||env.DLKT_INFO_REMINDERS_PREVIEW==='all'||LEGACY.some(name=>env[name]!==undefined)
    ||Object.entries(env).some(([key,value])=>key!==ROOT_KEY&&value===master)) return null;
  try {return {...env,...derive(master,owner)};} catch {return null;}
}
