import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {privatePhoneEnvironment} from './compact.mjs';
import {boundedJson,type Environment} from '../account/http.js';
import {isRecord,isUuid} from '../data/guards.js';
import type {ReadyPersistenceConfiguration} from '../persistence/contracts.js';
import {createPushTransport,parsePushSubscription,type PushSubscriptionRecord,type PushTransport} from './transport.js';

export const PUSH_VERSION = 'wallet-push-v1';
export interface PushConfig {
  readonly owner: string;
  readonly workerKey: string;
  readonly runSecret: string;
  readonly storageKey: Buffer;
  readonly transport: PushTransport;
}
export function readPushConfig(input: Environment): PushConfig|null {
  const env=privatePhoneEnvironment(input);
  if(!env)return null;
  // Only the independently attested single-owner v11 pilot may run. All unrelated workers remain disabled.
  if (env.DLKT_INFO_PUSH_ENABLED!=='1'||env.DLKT_INFO_REMINDER_PUSH_CAPABILITY!=='phone-pilot-v1'
      ||env.DLKT_INFO_SCHEMA_TRANSITION_V10==='1'||env.DLKT_INFO_DELIVERY_WORKERS_ENABLED!=='0'
      ||env.DLKT_INFO_REAL_DATA_ENABLED!=='0'||env.DLKT_INFO_REMINDERS_PREVIEW==='all') return null;
  const owner=env.DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS, workerKey=env.DLKT_INFO_PUSH_WORKER_KEY, key=env.DLKT_INFO_PUSH_STORAGE_KEY;
  if (!isUuid(owner) || !workerKey || !/^[\w-]{43}$/u.test(workerKey) || !key || !/^[\w-]{43}$/u.test(key)
    || !env.DLKT_INFO_PUSH_RUN_SECRET || !/^[A-Za-z0-9_-]{43}$/u.test(env.DLKT_INFO_PUSH_RUN_SECRET)
    || new Set([key,workerKey,env.DLKT_INFO_PUSH_RUN_SECRET]).size!==3 || env.DLKT_INFO_PUSH_RUN_SECRET===env.CRON_SECRET) return null;
  const storageKey=Buffer.from(key,'base64url'),transport=createPushTransport(env);
  if (!transport || storageKey.length !== 32 || storageKey.toString('base64url')!==key) return null;
  return {owner:owner.toLowerCase(),workerKey,runSecret:env.DLKT_INFO_PUSH_RUN_SECRET,storageKey,transport};
}

function aad(owner:string,id:string):Buffer {
  return Buffer.from(PUSH_VERSION+'|'+owner.toLowerCase()+'|'+id.toLowerCase());
}
export function sealSubscription(sub:PushSubscriptionRecord,config:PushConfig,id:string):string {
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',config.storageKey,iv);
  cipher.setAAD(aad(config.owner,id));
  const body=Buffer.concat([cipher.update(JSON.stringify(sub),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64url');
}
export function openSubscription(sealed:string,config:PushConfig,id:string):PushSubscriptionRecord {
  if (!/^[\w-]{60,6000}$/u.test(sealed)) throw Error('PUSH_SEAL_INVALID');
  const bytes=Buffer.from(sealed,'base64url'), decipher=createDecipheriv('aes-256-gcm',config.storageKey,bytes.subarray(0,12));
  decipher.setAAD(aad(config.owner,id));
  decipher.setAuthTag(bytes.subarray(12,28));
  return parsePushSubscription(JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8')) as unknown);
}
export function validPushZone(value:unknown): value is string {
  if (typeof value!=='string'||value.length>100||!value) return false;
  try { new Intl.DateTimeFormat('en',{timeZone:value}); return true; } catch { return false; }
}
export type PushCall=(operation:'status'|'subscribe'|'revoke'|'snapshot'|'reserve'|'finish',input:Readonly<Record<string,unknown>>)=>Promise<unknown>;
export function createPushCall(db:ReadyPersistenceConfiguration,config:PushConfig,request:typeof fetch,accessToken?:string):PushCall {
  return async(op,input)=>{
    const response=await request(new URL('/rest/v1/rpc/dlkt_info_reminder_push',db.url),{method:'POST',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(5000),headers:{apikey:db.publishableKey,'Content-Type':'application/json','X-DLKT-Reminder-Push':config.workerKey,
        ...(accessToken?{Authorization:'Bearer '+accessToken}:{})},
      body:JSON.stringify({p_op:op,p_owner:config.owner,p_input:input})});
    if (!response.ok) {
      if (response.status===400 && op==='subscribe') {
        const error:unknown=await boundedJson(response,2048);
        if (isRecord(error)&&error.code==='23514'&&error.message==='PUSH_DEVICE_LIMIT') throw Error('PUSH_DEVICE_LIMIT');
      } else await response.body?.cancel();
      throw Error('PUSH_STORE_UNAVAILABLE');
    }
    return boundedJson(response,48_000);
  };
}
export const endpointHash=(value:string):string=>createHash('sha256').update(value).digest('hex');
