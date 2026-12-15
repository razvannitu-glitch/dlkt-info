import type {IncomingMessage,ServerResponse} from 'node:http';
import {getVercelOidcTokenSync} from '@vercel/oidc';
import {createEditorialTranslationService,reportEditorialTranslationFailure,type EditorialTranslationReader,type EditorialTranslationFailureObserver,type EditorialTranslationFailurePhase} from '../src/iceo/editorial-translation-service.js';
import {readEditorialTranslationConfiguration} from '../src/iceo/editorial-translation-configuration.js';
import {
 EDITORIAL_TRANSLATION_MARKER,EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES,EDITORIAL_ORIGINAL_CONTENT_HEADER,EditorialTranslationError,editorialHash,
 editorialTranslationFailure,parseEditorialTranslationQuery,validEditorialTranslationReply,
} from '../src/iceo/editorial-translation-contracts.js';

interface Dependencies {readonly environment?:Readonly<Record<string,string|undefined>>;readonly reader?:EditorialTranslationReader|null;readonly now?:()=>number;readonly observeFailure?:EditorialTranslationFailureObserver;readonly resolveOidcToken?:()=>string|undefined}
/** Resolve platform request context per invocation without refreshing or caching credentials. */
function requestEnvironment(dependencies:Dependencies):Readonly<Record<string,string|undefined>> {
 const environment=dependencies.environment??process.env;
 if(environment.DLKT_INFO_TRANSLATION_ENABLED!=='1'||!environment.DLKT_INFO_TRANSLATION_STORE_ID)return environment;
 let token:string|undefined;
 try{token=(dependencies.resolveOidcToken??getVercelOidcTokenSync)();}catch{/* Missing runtime identity remains blocked by configuration. */}
 return {...environment,VERCEL_OIDC_TOKEN:token};
}
const header=(value:string|string[]|undefined):string|null=>typeof value==='string'&&!/[\u0000-\u001f\u007f,]/u.test(value)?value:null;
function sameOrigin(request:IncomingMessage,origins:readonly string[]):boolean {
 const headers=request.headers??{},origin=header(headers.origin),forwarded=header(headers['x-forwarded-host']);
 if(headers['x-forwarded-host']!==undefined&&forwarded===null)return false;
 const host=forwarded??header(headers.host);
 if(!origin||!origins.includes(origin)||!host||new URL(origin).host!==host)return false;
 return header(headers['x-dlkt-info-request'])===EDITORIAL_TRANSLATION_MARKER&&header(headers['sec-fetch-site'])==='same-origin'
  &&['cors','same-origin'].includes(header(headers['sec-fetch-mode'])??'')&&header(headers['sec-fetch-dest'])==='empty';
}
async function emptyBody(request:IncomingMessage):Promise<void>{
 const length=header(request.headers?.['content-length']);
 if(request.headers?.['transfer-encoding']!==undefined||request.headers?.['content-length']!==undefined&&length!=='0')
  throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
 if(request.readableEnded)return;
 await new Promise<void>((resolve,reject)=>{
  const fail=():void=>{clean();reject(new EditorialTranslationError('TRANSLATION_INVALID_REQUEST'));};
  const done=():void=>{clean();resolve();};
  const data=(chunk:unknown):void=>{if(typeof chunk==='string'?chunk.length>0:chunk instanceof Uint8Array?chunk.byteLength>0:true)fail();};
  const timer=setTimeout(fail,1000);
  const clean=():void=>{clearTimeout(timer);request.removeListener('data',data);request.removeListener('end',done);request.removeListener('error',fail);request.removeListener('aborted',fail);};
  request.on('data',data);request.once('end',done);request.once('error',fail);request.once('aborted',fail);request.resume();
 });
}
/** A public, same-origin POST can select only an existing exact original. It cannot provide translation text or URLs. */
export async function handleNewsTranslate(request:IncomingMessage,response:ServerResponse,dependencies:Dependencies={}):Promise<void>{
 response.setHeader('Content-Type','application/json; charset=utf-8');response.setHeader('Cache-Control','private, no-store');
 response.setHeader('X-Content-Type-Options','nosniff');response.setHeader('X-Robots-Tag','noindex, nofollow');response.setHeader('Referrer-Policy','no-referrer');
 const send=(status:number,value:unknown):void=>{response.statusCode=status;response.end(JSON.stringify(value));};
 if(request.method!=='POST'){response.setHeader('Allow','POST');send(405,editorialTranslationFailure('TRANSLATION_INVALID_REQUEST'));return;}
 const controller=new AbortController(),abort=():void=>{controller.abort();};
 const closed=():void=>{if(!response.writableEnded)controller.abort();};
 request.once('aborted',abort);response.once('close',closed);
 let phase:EditorialTranslationFailurePhase='endpoint-request';
 try{
  const query=parseEditorialTranslationQuery(request.url??'');
  const binding=request.headers[EDITORIAL_ORIGINAL_CONTENT_HEADER];
  if(binding!==undefined&&!editorialHash(binding))throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
  phase='endpoint-configuration';const environment=requestEnvironment(dependencies),configuration=readEditorialTranslationConfiguration(environment);
  if(configuration.state!=='ready'){reportEditorialTranslationFailure(phase,'TRANSLATION_DISABLED',dependencies.observeFailure);send(503,editorialTranslationFailure('TRANSLATION_DISABLED'));return;}
  if(!sameOrigin(request,configuration.origins)){send(403,editorialTranslationFailure('TRANSLATION_ORIGIN_REJECTED'));return;}
  phase='endpoint-body';await emptyBody(request);if(controller.signal.aborted)throw new EditorialTranslationError('TRANSLATION_TIMEOUT');
  phase='endpoint-reader-creation';const reader=dependencies.reader===undefined?createEditorialTranslationService(environment,dependencies.observeFailure?{observeFailure:dependencies.observeFailure}:{}):dependencies.reader;
  if(!reader){reportEditorialTranslationFailure(phase,'TRANSLATION_DISABLED',dependencies.observeFailure);send(503,editorialTranslationFailure('TRANSLATION_DISABLED'));return;}
  phase='endpoint-read';const result=await reader.read(query,controller.signal,typeof binding==='string'?binding:undefined),now=(dependencies.now??Date.now)();
  phase='endpoint-reply';
  if(controller.signal.aborted||response.destroyed)throw new EditorialTranslationError('TRANSLATION_TIMEOUT');
  if(!validEditorialTranslationReply(result,query,now))throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
  const body=JSON.stringify(result);if(Buffer.byteLength(body,'utf8')>EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES)throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
  response.statusCode=200;response.end(body);
 }catch(error){
  if(response.destroyed)return;
  const code=error instanceof EditorialTranslationError?error.code:'TRANSLATION_STORAGE_UNAVAILABLE',failure=editorialTranslationFailure(code);
  const status=code==='TRANSLATION_INVALID_REQUEST'?400:code==='TRANSLATION_NO_REVIEWED_GRANT'?403:code==='TRANSLATION_PENDING'?202
   :code==='TRANSLATION_RATE_LIMITED'||code==='TRANSLATION_BUDGET_EXHAUSTED'?429:503;
  if(status===503)reportEditorialTranslationFailure(phase,code,dependencies.observeFailure);
  if(failure.retryAfter!==null)response.setHeader('Retry-After',String(failure.retryAfter));send(status,failure);
 }finally{request.removeListener('aborted',abort);response.removeListener('close',closed);controller.abort();}
}
export default handleNewsTranslate;
