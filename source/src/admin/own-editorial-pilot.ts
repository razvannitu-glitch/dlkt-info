import type {IncomingMessage,ServerResponse} from 'node:http';
import {getVercelOidcTokenSync} from '@vercel/oidc';
import {adminIds} from './analytics.js';
import {accountReadiness} from '../account/readiness.js';
import {bodyJson,noQuery,respond,sameOrigin,type Environment} from '../account/http.js';
import {resolveIdentitySession} from '../identity/session.js';
import {readIdentityCookies} from '../identity/cookies.js';
import type {ProvisioningProjection} from '../provisioning/index.js';
import type {OperationalLedgerStorage} from '../operational-ledger/contracts.js';
import {VercelBlobOperationalLedgerStorage} from '../operational-ledger/storage.js';
import {OwnEditorialPilot} from '../iceo/own-editorial-pilot.js';
import {createOwnEditorialGateway,type OwnEditorialGateway} from '../iceo/own-editorial-gateway.js';
import {OWN_PILOT_PROJECT,OWN_PILOT_MAX_BODY_BYTES,OwnEditorialPilotError,pilotExact,type OwnEditorialPilotApproval} from '../iceo/own-editorial-pilot-contracts.js';

export const OWN_EDITORIAL_OPERATOR_MARKER='own-editorial-pilot-v1';
export interface OwnEditorialPilotActivation {
 readonly approval:OwnEditorialPilotApproval;
 /** Existing private store, explicitly bound by the future activation. */
 readonly storeId:string;
}
export interface OwnEditorialPilotOperatorDependencies {
 readonly activation?:OwnEditorialPilotActivation|null;
 readonly environment?:Environment;readonly fetch?:typeof fetch;readonly provisioning?:ProvisioningProjection;
 readonly storage?:OperationalLedgerStorage;readonly gateway?:OwnEditorialGateway;readonly clock?:()=>number;
 readonly resolveOidcToken?:()=>string;
}

/** Dormant operator adapter. No public route, cron, approval or activation is
 * installed by this module. The default path does no authentication, storage
 * or Gateway work. A later reviewed activation must supply an exact decision. */
export async function handleOwnEditorialPilot(req:IncomingMessage,res:ServerResponse,deps:OwnEditorialPilotOperatorDependencies={}):Promise<void>{
 res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
 if(!deps.activation){respond(res,404,{error:'PILOT_DISABLED'});return;}
 const env=deps.environment??process.env,ids=adminIds(env);
 if(ids.size===0){respond(res,404,{error:'PILOT_DISABLED'});return;}
 if(req.method!=='POST'){res.setHeader('Allow','POST');respond(res,405,{error:'PILOT_METHOD_REJECTED'});return;}
 if(!noQuery(req)||!sameOrigin(req,OWN_EDITORIAL_OPERATOR_MARKER,env)){respond(res,403,{error:'PILOT_ORIGIN_REJECTED'});return;}
 const request=deps.fetch??fetch,activation=deps.activation;
 if(env.VERCEL_PROJECT_ID!==OWN_PILOT_PROJECT||env.DLKT_INFO_TRANSLATION_STORE_ID!==activation.storeId
  ||!/^[A-Za-z0-9_-]{8,128}$/u.test(activation.storeId)){respond(res,503,{error:'PILOT_CONFIGURATION_UNAVAILABLE'});return;}
 try{
  const cookies=readIdentityCookies(req.headers.cookie);
  if(!cookies.accessToken&&!cookies.refreshToken){respond(res,401,{error:'PILOT_SIGN_IN_REQUIRED'});return;}
  const ready=await accountReadiness(env,request,deps.provisioning);
  if(!ready.enabled||ready.configuration.state!=='ready'){respond(res,503,{error:'PILOT_ACCOUNT_UNAVAILABLE'});return;}
  const session=await resolveIdentitySession(req,res,ready.configuration,request);
  if(!session){respond(res,401,{error:'PILOT_SIGN_IN_REQUIRED'});return;}
  if(!ids.has(session.user.id.toLowerCase())||session.user.id.toLowerCase()!==activation.approval.operatorId){
   respond(res,403,{error:'PILOT_OPERATOR_FORBIDDEN'});return;
  }
  const body=await bodyJson(req,OWN_PILOT_MAX_BODY_BYTES);
  if(!pilotExact(body,['action','dossier'])||(body.action!=='advance'&&body.action!=='reconcile')){
   respond(res,400,{error:'PILOT_REQUEST_INVALID'});return;
  }
  const resolveOidcToken=deps.resolveOidcToken??getVercelOidcTokenSync;
  // Private Blob and Gateway resolve their identity within this invocation.
  // No generic Blob key, GCP key, caller token or NMT grant is accepted.
  const storage=deps.storage??new VercelBlobOperationalLedgerStorage({mode:'oidc',storeId:activation.storeId,oidcToken:resolveOidcToken()});
  const gateway=deps.gateway??createOwnEditorialGateway({fetch:request,resolveOidcToken});
  const pilot=new OwnEditorialPilot({approval:activation.approval,storage,gateway,...(deps.clock?{clock:deps.clock}:{})});
  respond(res,200,await pilot.perform(body.action,body.dossier,session.user.id.toLowerCase()));
 }catch(error){
  // Never expose provider bodies, session material, OIDC, account balances or
  // raw storage errors. Private attempt receipts retain uncertainty.
  const code=error instanceof OwnEditorialPilotError?error.code:'PILOT_UNAVAILABLE';
  respond(res,503,{error:code});
 }
}
