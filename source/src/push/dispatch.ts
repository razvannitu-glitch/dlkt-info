import {createHash,timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {respond,type Environment} from '../account/http.js';
import {isRecord,isSha256,isUuid} from '../data/guards.js';
import {readPersistenceConfiguration} from '../persistence/config.js';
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
  if(!isRecord(raw)||!isUuid(raw.revision)||!(raw.profileRevision===null||isUuid(raw.profileRevision))
    ||!isSha256(raw.hash)||typeof raw.updatedAt!=='string'||!Number.isFinite(Date.parse(raw.updatedAt))
    ||!Array.isArray(raw.devices)||raw.devices.length>5||!(raw.timezone===null||validPushZone(raw.timezone)))throw Error('PUSH_SNAPSHOT_INVALID');
  const book=parseReminderBook(raw.book), now=clock(), changedAt=Date.parse(raw.updatedAt);
  for(const dev of raw.devices.map(device)){
    const times=new Set<string>();
    for(const item of book.cases){
      if(item.phone!==true||item.resolved)continue;
      for(const occ of previewReminder(book,item,raw.timezone??dev.timezone,new Date(Math.max(dev.since,changedAt,now-WINDOW_MS)))){
        if(occ.mode!=='profile'&&Date.parse(occ.at)<=now)times.add(occ.at);
      }
    }
    for(const at of [...times].sort()){
      if(clock()-Date.parse(at)>=WINDOW_MS)continue;
      const tag=createHash('sha256').update(config.owner+'|'+dev.id+'|'+at).digest('hex').slice(0,32);
      const identity={id:dev.id,version:dev.version,tag};
      // The database rechecks the current book, profile, consent and device before reserving a unique send.
      const sealed=await call('reserve',{...identity,at,hash:raw.hash,revision:raw.revision,profileRevision:raw.profileRevision});
      if(sealed===null)continue;
      if(typeof sealed!=='string')throw Error('PUSH_SNAPSHOT_INVALID');
      let status:'accepted'|'expired'|'rejected'|'unknown'='unknown';
      try {status=await config.transport.send(openSubscription(sealed,config,dev.id),tag);}
      finally {await call('finish',{...identity,status});}
    }
  }
}
export async function dispatchRequest(req:IncomingMessage,res:ServerResponse,env:Environment,request:typeof fetch):Promise<void> {
  const token=env.CRON_SECRET;
  if(!token||token.length<16||typeof req.headers.authorization!=='string'
    ||!timingSafeEqual(createHash('sha256').update(req.headers.authorization).digest(),createHash('sha256').update('Bearer '+token).digest())){
    respond(res,401,{error:'AUTHENTICATION_REQUIRED'});return;
  }
  if(req.method!=='GET'){respond(res,405,{error:'METHOD_NOT_ALLOWED'});return;}
  const config=readPushConfig(env),db=readPersistenceConfiguration(env);
  if(!config||db.state!=='ready'||!db.foundationReady||!db.authEnabled){respond(res,503,{error:'PUSH_UNAVAILABLE'});return;}
  try {await dispatchReminders(config,createPushCall(db,config,request));respond(res,200,{status:'processed'});}
  catch {respond(res,503,{error:'PUSH_UNAVAILABLE'});}
}
