import type {IncomingMessage,ServerResponse} from 'node:http';
import {bodyJson,respond} from '../account/http.js';
import {isRecord,isUuid} from '../data/guards.js';
import {parsePushSubscription} from './transport.js';
import {endpointHash,sealSubscription,validPushZone,PUSH_VERSION,type PushCall,type PushConfig} from './store.js';

export async function availableDevicePush(call:PushCall):Promise<boolean> {
  try {return typeof await call('status',{})==='boolean';} catch { return false; }
}
export async function devicePush(req:IncomingMessage,res:ServerResponse,config:PushConfig|null,call:PushCall|null):Promise<void> {
  function reply(available:boolean,enabled:boolean,ended=false):void {
    respond(res,200,{version:PUSH_VERSION,available,publicKey:available&&config?config.transport.publicKey:null,enabled,...(ended?{ended:true}:{})});
  }
  if (!config || !call) {
    if(req.method==='GET')reply(false,false);
    else respond(res,503,{error:'PUSH_UNAVAILABLE'});
    return;
  }
  if(req.method==='GET'){
    const id=req.headers['x-dlkt-push-device'];
    if (id!==undefined&&!isUuid(id)) {respond(res,400,{error:'PUSH_DEVICE_INVALID'});return;}
    const enabled=await call('status',id?{id}:{});
    if(enabled==='ended'){reply(false,false,true);return;}
    if(typeof enabled!=='boolean')throw Error('PUSH_STORE_UNAVAILABLE');
    reply(true,enabled);
    return;
  }
  const body=await bodyJson(req,4500);
  if(!isRecord(body)||!isUuid(body.deviceId)){respond(res,400,{error:'PUSH_DEVICE_INVALID'});return;}
  const id=body.deviceId.toLowerCase();
  if(req.method==='DELETE'){
    if(Object.keys(body).length!==1){respond(res,400,{error:'PUSH_DEVICE_INVALID'});return;}
    if(await call('revoke',{id})!==false)throw Error('PUSH_STORE_UNAVAILABLE');
    reply(true,false);
    return;
  }
  if(Object.keys(body).sort().join(',')!=='deviceId,subscription,timezone'||!validPushZone(body.timezone)){
    respond(res,400,{error:'PUSH_DEVICE_INVALID'});return;
  }
  let sub;
  try { sub=parsePushSubscription(body.subscription); } catch {respond(res,400,{error:'PUSH_SUBSCRIPTION_INVALID'});return;}
  if(await call('subscribe',{id,timezone:body.timezone,hash:endpointHash(sub.endpoint),binding:endpointHash(JSON.stringify(sub)),sealed:sealSubscription(sub,config,id)})!==true)throw Error('PUSH_STORE_UNAVAILABLE');
  reply(true,true);
}
