import {timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {projectProvisioningControl,EXPECTED_SCHEMA_FINGERPRINT} from '../src/provisioning/index.js';
import {createHistoryTransport,runHistoryArchive,type HistoryRunResult} from '../src/iceo/news-history-transport.js';

type Environment=Readonly<Record<string,string|undefined>>;
export type HistoryRefreshResult=HistoryRunResult|Readonly<{state:'blocked';reason:'schema'|'configuration'}>;
interface HistoryRefreshDependencies{
 readonly environment?:Environment;
 readonly run?:(environment:Environment)=>Promise<HistoryRefreshResult>;
}
function authorized(header:string|string[]|undefined,secret:string|undefined):boolean{
 if(typeof secret!=='string'||secret.length<32||secret.length>512||/[\s\u0000-\u001f\u007f]/u.test(secret)
  ||typeof header!=='string'||header.length>520)return false;
 const a=Buffer.from(header,'utf8'),b=Buffer.from('Bearer '+secret,'utf8');
 return a.length===b.length&&timingSafeEqual(a,b);
}
/** Exact v10 attestation precedes all archive operations; v9 transition never authorizes history.
 * No acquisition, request-supplied rights, or live collector mutation. */
export async function refreshConfiguredHistory(environment:Environment,request:typeof fetch=fetch):Promise<HistoryRefreshResult>{
 if(environment.DLKT_INFO_NEWS_HISTORY_ENABLED!=='1')return Object.freeze({state:'disabled',reason:'configuration'});
 const transport=createHistoryTransport(environment,request);
 if(!transport)return Object.freeze({state:'blocked',reason:'configuration'});
 const readiness=await projectProvisioningControl({environment,fetch:request});
 if(!readiness.schemaVerified||!readiness.capabilities.foundation||readiness.schemaFingerprint!==EXPECTED_SCHEMA_FINGERPRINT)
  return Object.freeze({state:'blocked',reason:'schema'});
 return runHistoryArchive(transport);
}
let inFlight:Promise<HistoryRefreshResult>|null=null;
function refreshOnce(environment:Environment):Promise<HistoryRefreshResult>{
 if(inFlight)return inFlight;
 const pending=refreshConfiguredHistory(environment);
 inFlight=pending;
 return pending.finally(()=>{if(inFlight===pending)inFlight=null;});
}
/** Machine-only manual pilot entrypoint. Scheduler registration is a separate verified cutover. */
export async function handleNewsHistoryRefresh(request:IncomingMessage,response:ServerResponse,deps:HistoryRefreshDependencies={}):Promise<void>{
 response.setHeader('Content-Type','application/json; charset=utf-8');
 response.setHeader('Cache-Control','private, no-store');
 response.setHeader('X-Content-Type-Options','nosniff');
 const send=(status:number,body:unknown):void=>{response.statusCode=status;response.end(JSON.stringify(body));};
 if(request.method!=='GET'){response.setHeader('Allow','GET');send(405,{error:'METHOD_NOT_ALLOWED'});return;}
 if((request.url??'').includes('?')){send(400,{error:'QUERY_NOT_ALLOWED'});return;}
 const environment=deps.environment??process.env;
 if(!authorized(request.headers.authorization,environment.CRON_SECRET)){send(401,{error:'AUTHENTICATION_REQUIRED'});return;}
 try{
  const result=await (deps.run??refreshOnce)(environment);
  const blocked=result.state==='blocked'||result.state==='completed'&&result.worker.state==='blocked';
  if(blocked)response.setHeader('Retry-After','120');
  send(blocked?503:200,result);
 }catch{response.setHeader('Retry-After','120');send(503,{error:'NEWS_HISTORY_REFRESH_UNAVAILABLE'});}
}
export default handleNewsHistoryRefresh;
