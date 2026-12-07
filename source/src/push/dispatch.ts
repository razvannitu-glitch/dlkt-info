import {createHash,timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {respond,type Environment} from '../account/http.js';
import {isRecord,isSha256,isUuid} from '../data/guards.js';
import {accountReadiness} from '../account/readiness.js';
import type {ProvisioningProjection} from '../provisioning/index.js';
import {parseReminderBook,previewReminder} from '../personal/reminders.js';
import {createPushCall,openSubscription,readPushConfig,validPushZone,type PushCall,type PushConfig} from './store.js';

const WINDOW_MS=90_000;
interface Device {readonly id:string;readonly version:string;readonly since:number;readonly timezone:string}
function device(input:unknown):Device {
  if (!isRecord(input)||!isUuid(input.id)||!isUuid(input.version)||!validPushZone(input.timezone)||typeof input.since!=='string') throw Error('PUSH_SNAPSHOT_INVALID');
  const since=Date.parse(input.since);
  if(!Number.isFinite(since))throw Error('PUSH_SNAPSHOT_INVALID');
  return {id:input.id,version:input.version,since,timezone:input.timezone};
}
export async function dispatchReminders(config:PushConfig,call:PushCall,clock:()=>number=Date.now):Promise<void> {
  const raw=await call('snapshot',{});
  if(raw===null)return;
  if(raw==='awaiting-enrollment')throw Error('PUSH_ENROLLMENT_REQUIRED');
  if(!isRecord(raw)||!isUuid(raw.revision)||!(raw.profileRevision===null||isUuid(raw.profileRevision))
    ||!isSha256(raw.hash)||!isRecord(raw.admissions)||!(raw.zoneSince===null||typeof raw.zoneSince==='string'&&Number.isFinite(Date.parse(raw.zoneSince)))
    ||!Array.isArray(raw.devices)||raw.devices.length>5||!(raw.timezone===null||validPushZone(raw.timezone)))throw Error('PUSH_SNAPSHOT_INVALID');
  const book=parseReminderBook(raw.book), now=clock(), zoneSince=raw.zoneSince===null?0:Date.parse(raw.zoneSince);
  for(const dev of raw.devices.map(device)){
    const times=new Map<string,Record<string,{signature:string;since:string}>>();
    for(const item of book.cases){
      if(item.phone!==true||item.resolved)continue;
      const admission=raw.admissions[item.id];
      if(!isRecord(admission)||!isSha256(admission.signature)||typeof admission.since!=='string'||!Number.isFinite(Date.parse(admission.since)))continue;
      const threshold=Math.max(dev.since,Date.parse(admission.since),zoneSince,now-WINDOW_MS);
      for(const occ of previewReminder(book,item,raw.timezone??dev.timezone,new Date(threshold))){
        if(occ.mode==='profile'||Date.parse(occ.at)>now)continue;
        const usefulUntil=occ.reason==='overlap'&&item.busy?Date.parse(item.busy.startAt):Date.parse(item.dueAt);
        if(Date.parse(occ.at)<usefulUntil && now>=usefulUntil)continue;
        const group=times.get(occ.at)??{};
        group[item.id]={signature:admission.signature,since:admission.since};
        times.set(occ.at,group);
      }
    }
    for(const at of [...times.keys()].sort()){
      if(clock()-Date.parse(at)>=WINDOW_MS)continue;
      const tag=createHash('sha256').update(config.owner+'|'+dev.id+'|'+at).digest('hex').slice(0,32);
      const identity={id:dev.id,version:dev.version,tag};
      // The database rechecks the current book, profile, consent and device before reserving a unique send.
      const sealed=await call('reserve',{...identity,at,timezone:raw.timezone,admissions:times.get(at)});
      if(sealed===null)continue;
      if(typeof sealed!=='string')throw Error('PUSH_SNAPSHOT_INVALID');
      let status:'accepted'|'expired'|'rejected'|'unknown'='unknown';
      try {status=await config.transport.send(openSubscription(sealed,config,dev.id),tag);}
      finally {await call('finish',{...identity,status});}
    }
  }
}
export async function dispatchRequest(req:IncomingMessage,res:ServerResponse,env:Environment,request:typeof fetch,provisioning?:ProvisioningProjection):Promise<void> {
  const authorization=req.headers.authorization;
  if(typeof authorization!=='string'||!/^Bearer [A-Za-z0-9_-]{43}$/u.test(authorization)){respond(res,401,{error:'AUTHENTICATION_REQUIRED'});return;}
  const config=readPushConfig(env),token=config?.runSecret;
  if(!token
    ||!timingSafeEqual(createHash('sha256').update(authorization).digest(),createHash('sha256').update('Bearer '+token).digest())){
    respond(res,401,{error:'AUTHENTICATION_REQUIRED'});return;
  }
  if(req.method!=='GET'){respond(res,405,{error:'METHOD_NOT_ALLOWED'});return;}
  if(!config){respond(res,503,{error:'PUSH_UNAVAILABLE'});return;}
  try {
    const ready=await accountReadiness(env,request,provisioning);
    if(!ready.enabled||ready.configuration.state!=='ready')throw Error('PUSH_UNAVAILABLE');
    await dispatchReminders(config,createPushCall(ready.configuration,config,request));
    respond(res,200,{status:'processed'});
  } catch(error) {
    respond(res,error instanceof Error&&error.message==='PUSH_ENROLLMENT_REQUIRED'?409:503,{error:'PUSH_UNAVAILABLE'});
  }
}
