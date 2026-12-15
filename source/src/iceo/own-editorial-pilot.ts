import {randomUUID} from 'node:crypto';
import type {OperationalLedgerStorage,OperationalLedgerRecord} from '../operational-ledger/contracts.js';
import {
 OWN_PILOT_MAX_DISPATCHES,OWN_PILOT_RESERVE_NANO_USD,OWN_PILOT_CEILING_NANO_USD,OWN_PILOT_MODEL,OWN_PILOT_PROVIDER,
 OWN_PILOT_INPUT_MAX,OWN_PILOT_OUTPUT_MAX,OwnEditorialPilotError,pilotFail,pilotExact,pilotRecord,pilotHash,pilotDigest,pilotInteger,
 checkedOwnEditorialApproval,checkedOwnEditorialDossier,ownEditorialDossierHash,ownEditorialDossierExpiry,
 parseOwnEditorialVariants,reviewOwnEditorialVariants,type OwnEditorialPilotApproval,type OwnEditorialDossier,type OwnEditorialDraftReview,
} from './own-editorial-pilot-contracts.js';
import {
 checkedOwnPilotCompletion,checkedOwnPilotUsage,ownPilotRequestBody,validOwnPilotGenerationId,
 type OwnEditorialGateway,type OwnPilotCompletion,type OwnPilotUsage,
} from './own-editorial-gateway.js';

const VERSION='dlkt-own-editorial-pilot-receipt-1';
const MAX_RECEIPT_BYTES=600_000,MIN_SOURCE_WINDOW_MS=60_000;
type AttemptState='reserved'|'received'|'reconciled'|'failed';
interface Attempt {
 readonly sequence:number;readonly owner:string;readonly reservedAt:number;readonly requestSha256:string;readonly pricingSha256:string;
 readonly reservedNanoUsd:typeof OWN_PILOT_RESERVE_NANO_USD;readonly state:AttemptState;
 readonly generationId:string|null;readonly completion:OwnPilotCompletion|null;readonly usage:OwnPilotUsage|null;
 readonly lookupAttempts:number;readonly failure:string|null;
}
interface Receipt {
 readonly version:typeof VERSION;readonly decisionId:string;readonly approvalSha256:string;readonly dossierSha256:string;
 readonly attempts:readonly Attempt[];
}
export interface OwnEditorialPilotResult {
 readonly status:'disabled'|'unknown'|'awaiting-cost'|'cost-unavailable'|'draft-ready'|'review-ready';
 readonly attempts:number;readonly reservedNanoUsd:number;readonly chargedNanoUsd:number|null;
 readonly generationId:string|null;readonly failure:string|null;readonly draft:OwnEditorialDraftReview|null;
 readonly automaticPublication:false;
}
export interface OwnEditorialPilotDependencies {
 /** Server-owned decision only. Never read from request data or public flags. */
 readonly approval?:OwnEditorialPilotApproval|null;
 readonly storage:OperationalLedgerStorage;readonly gateway:OwnEditorialGateway;readonly clock?:()=>number;
}
const pathFor=(approval:OwnEditorialPilotApproval):string=>'dlkt-info/own-editorial-pilot/v1/'+approval.decisionId+'/receipt.json';
const approvalHash=(approval:OwnEditorialPilotApproval):string=>pilotHash(JSON.stringify(approval));
function storedCompletion(value:unknown):OwnPilotCompletion|null {
 if(value===null)return null;
 if(!pilotExact(value,['generationId','readings','promptTokens','completionTokens'])||!validOwnPilotGenerationId(value.generationId)
  ||!pilotInteger(value.promptTokens,OWN_PILOT_INPUT_MAX)||!pilotInteger(value.completionTokens,OWN_PILOT_OUTPUT_MAX))pilotFail('PILOT_STORAGE_INVALID');
 return {generationId:value.generationId,readings:parseOwnEditorialVariants({readings:value.readings}),
  promptTokens:value.promptTokens,completionTokens:value.completionTokens};
}
function storedUsage(value:unknown):OwnPilotUsage|null {
 if(value===null)return null;
 if(!pilotExact(value,['generationId','model','provider','costNanoUsd','promptTokens','completionTokens','reasoningTokens','rawSha256'])
  ||!validOwnPilotGenerationId(value.generationId)||value.model!==OWN_PILOT_MODEL||value.provider!==OWN_PILOT_PROVIDER
  ||!pilotInteger(value.costNanoUsd,OWN_PILOT_RESERVE_NANO_USD)||!pilotInteger(value.promptTokens,OWN_PILOT_INPUT_MAX)
  ||!pilotInteger(value.completionTokens,OWN_PILOT_OUTPUT_MAX)||!pilotInteger(value.reasoningTokens,OWN_PILOT_OUTPUT_MAX)||!pilotDigest(value.rawSha256))
  pilotFail('PILOT_STORAGE_INVALID');
 return {generationId:value.generationId,model:OWN_PILOT_MODEL,provider:OWN_PILOT_PROVIDER,costNanoUsd:value.costNanoUsd,
  promptTokens:value.promptTokens,completionTokens:value.completionTokens,reasoningTokens:value.reasoningTokens,rawSha256:value.rawSha256};
}
function readReceipt(record:OperationalLedgerRecord,approval:OwnEditorialPilotApproval):Receipt {
 if(record.pathname!==pathFor(approval)||typeof record.etag!=='string'||!record.etag||typeof record.body!=='string'
  ||Buffer.byteLength(record.body,'utf8')>MAX_RECEIPT_BYTES)pilotFail('PILOT_STORAGE_INVALID');
 let value:unknown;try{value=JSON.parse(record.body) as unknown;}catch{return pilotFail('PILOT_STORAGE_INVALID');}
 if(!pilotExact(value,['version','decisionId','approvalSha256','dossierSha256','attempts'])||value.version!==VERSION
  ||value.decisionId!==approval.decisionId||value.approvalSha256!==approvalHash(approval)||value.dossierSha256!==approval.dossierSha256
  ||!Array.isArray(value.attempts)||value.attempts.length<1||value.attempts.length>OWN_PILOT_MAX_DISPATCHES)pilotFail('PILOT_STORAGE_INVALID');
 const attempts:Attempt[]=[];
 for(const [index,raw]of value.attempts.entries()){
  if(!pilotExact(raw,['sequence','owner','reservedAt','requestSha256','pricingSha256','reservedNanoUsd','state','generationId','completion','usage','lookupAttempts','failure'])
   ||raw.sequence!==index+1||typeof raw.owner!=='string'||!/^[a-f0-9-]{36}$/u.test(raw.owner)||!pilotInteger(raw.reservedAt)
   ||!pilotDigest(raw.requestSha256)||!pilotDigest(raw.pricingSha256)||raw.reservedNanoUsd!==OWN_PILOT_RESERVE_NANO_USD
   ||!['reserved','received','reconciled','failed'].includes(String(raw.state))||!pilotInteger(raw.lookupAttempts,2)
   ||!(raw.failure===null||(typeof raw.failure==='string'&&/^PILOT_[A-Z0-9_]{1,70}$/u.test(raw.failure)))
   ||!(raw.generationId===null||validOwnPilotGenerationId(raw.generationId)))pilotFail('PILOT_STORAGE_INVALID');
  const completion=storedCompletion(raw.completion),usage=storedUsage(raw.usage),state=raw.state as AttemptState;
  if((completion&&raw.generationId!==completion.generationId)||(usage&&usage.generationId!==raw.generationId)
   ||(usage&&completion&&(usage.promptTokens!==completion.promptTokens||usage.completionTokens!==completion.completionTokens))
   ||(state==='reserved'&&(completion||usage||raw.generationId||raw.failure||raw.lookupAttempts!==0))
   ||(state==='received'&&(!completion||usage||raw.failure))||(state==='reconciled'&&(!completion||!usage||raw.failure))
   ||(state==='failed'&&(!raw.failure||usage))||(index>0&&attempts[index-1]?.state!=='reconciled'))pilotFail('PILOT_STORAGE_INVALID');
  attempts.push({sequence:index+1,owner:raw.owner,reservedAt:raw.reservedAt,requestSha256:raw.requestSha256,pricingSha256:raw.pricingSha256,
   reservedNanoUsd:OWN_PILOT_RESERVE_NANO_USD,state,generationId:raw.generationId,completion,usage,lookupAttempts:raw.lookupAttempts,failure:raw.failure});
 }
 return {version:VERSION,decisionId:approval.decisionId,approvalSha256:approvalHash(approval),dossierSha256:approval.dossierSha256,attempts};
}
function serialize(receipt:Receipt):string {
 const body=JSON.stringify(receipt);if(Buffer.byteLength(body,'utf8')>MAX_RECEIPT_BYTES)pilotFail('PILOT_STORAGE_INVALID');return body;
}
function changed(receipt:Receipt,attempt:Attempt):Receipt {
 return {...receipt,attempts:[...receipt.attempts.slice(0,-1),attempt]};
}
async function boundedOperation<T>(work:()=>Promise<T>,signal:AbortSignal):Promise<T>{
 signal.throwIfAborted();let abort:()=>void=()=>{};
 const cancelled=new Promise<never>((_resolve,reject)=>{abort=()=>reject(new OwnEditorialPilotError('PILOT_TIMEOUT'));
  signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});
 try{return await Promise.race([work(),cancelled]);}finally{signal.removeEventListener('abort',abort);}
}
async function result(receipt:Receipt|null,dossier:OwnEditorialDossier|null):Promise<OwnEditorialPilotResult>{
 const attempts=receipt?.attempts??[],last=attempts.at(-1);
 const status:OwnEditorialPilotResult['status']=!last?'disabled':last.state==='reserved'||last.state==='failed'?'unknown':
  last.state==='received'?(last.lookupAttempts>=2?'cost-unavailable':'awaiting-cost'):attempts.length===2?'review-ready':'draft-ready';
 return {status,attempts:attempts.length,reservedNanoUsd:attempts.length*OWN_PILOT_RESERVE_NANO_USD,
  chargedNanoUsd:attempts.every(attempt=>attempt.usage!==null)?attempts.reduce((sum,attempt)=>sum+(attempt.usage?.costNanoUsd??0),0):null,
  generationId:last?.generationId??null,failure:last?.failure??null,
  draft:last?.state==='reconciled'&&last.completion&&dossier?await reviewOwnEditorialVariants(dossier,last.completion.readings):null,
  automaticPublication:false};
}

/** Each explicit operator action makes at most one generation POST. A response
 * must have a reconciled cost before stage two. No background task, lock expiry,
 * budget refund or automatic recovery can repeat an uncertain generation. */
export class OwnEditorialPilot {
 constructor(private readonly dependencies:OwnEditorialPilotDependencies){}
 async perform(action:'advance'|'reconcile',input:unknown,operatorId:string,signal:AbortSignal=AbortSignal.timeout(60_000)):Promise<OwnEditorialPilotResult>{
  const {storage,gateway}=this.dependencies,rawApproval=this.dependencies.approval,clock=this.dependencies.clock??Date.now;
  if(!rawApproval)return result(null,null);
  const now=clock(),approval=checkedOwnEditorialApproval(rawApproval,action==='advance'?now:Date.parse(rawApproval.approvedAt)+1);
  if(operatorId!==approval.operatorId)pilotFail('PILOT_OPERATOR_FORBIDDEN');
  // Cost reconciliation stays possible after source/approval expiry; it can
  // never dispatch a new generation. Historical validation preserves identity.
  const historical=pilotRecord(input)&&pilotRecord(input.capture)?input.capture.receivedAt:undefined;
  const dossier=await checkedOwnEditorialDossier(input,action==='advance'?now:pilotInteger(historical)?historical:NaN);
  if(ownEditorialDossierHash(dossier)!==approval.dossierSha256)pilotFail('PILOT_DOSSIER_CHANGED');
  signal.throwIfAborted();const path=pathFor(approval);let record=await storage.read(path);
  let receipt:Receipt|null=record?readReceipt(record,approval):null;
  if(action==='reconcile'){
   const last=receipt?.attempts.at(-1);
   if(!record||!receipt||!last||last.state!=='received'||!last.completion||last.lookupAttempts>=2)return result(receipt,dossier);
   const reserved=changed(receipt,{...last,lookupAttempts:last.lookupAttempts+1});
   // Reserve the bounded lookup too. Concurrent reconcilers cannot grant stage two twice.
   record=await storage.compareAndSwap(path,serialize(reserved),record.etag);receipt=readReceipt(record,approval);
   let usage:OwnPilotUsage;
   try{
    const raw=await boundedOperation(()=>gateway.generation(last.completion!.generationId,signal),signal);
    if(raw===null)return result(receipt,dossier);
    usage=checkedOwnPilotUsage(raw,last.completion);
   }catch(error){
    if(error instanceof OwnEditorialPilotError&&error.code==='PILOT_COST_UNVERIFIED'){
     const blocked=changed(receipt,{...last,lookupAttempts:last.lookupAttempts+1,state:'failed',failure:error.code});
     await storage.compareAndSwap(path,serialize(blocked),record.etag);return result(blocked,dossier);
    }
    return result(receipt,dossier);
   }
   const complete=changed(receipt,{...last,lookupAttempts:last.lookupAttempts+1,state:'reconciled',usage});
   await storage.compareAndSwap(path,serialize(complete),record.etag);return result(complete,dossier);
  }
  const prior=receipt?.attempts.at(-1);
  if(prior&&prior.state!=='reconciled'||(receipt?.attempts.length??0)>=OWN_PILOT_MAX_DISPATCHES)return result(receipt,dossier);
  const preflight=await boundedOperation(()=>gateway.preflight(signal),signal);
  // Revalidate after every awaited preflight, before committing paid intent.
  checkedOwnEditorialApproval(approval,clock());await checkedOwnEditorialDossier(dossier,clock());
  if(ownEditorialDossierExpiry(dossier)-clock()<MIN_SOURCE_WINDOW_MS)pilotFail('PILOT_SOURCE_WINDOW');
  const body=ownPilotRequestBody(dossier,prior?.completion?.readings),count=receipt?.attempts.length??0;
  if((count+1)*OWN_PILOT_RESERVE_NANO_USD>OWN_PILOT_CEILING_NANO_USD)pilotFail('PILOT_BUDGET_EXHAUSTED');
  const attempt:Attempt={sequence:count+1,owner:randomUUID(),reservedAt:clock(),requestSha256:pilotHash(body),pricingSha256:preflight.pricingSha256,
   reservedNanoUsd:OWN_PILOT_RESERVE_NANO_USD,state:'reserved',generationId:null,completion:null,usage:null,lookupAttempts:0,failure:null};
  const reserved:Receipt=receipt?{...receipt,attempts:[...receipt.attempts,attempt]}:
   {version:VERSION,decisionId:approval.decisionId,approvalSha256:approvalHash(approval),dossierSha256:approval.dossierSha256,attempts:[attempt]};
  signal.throwIfAborted();
  // A lost acknowledgement leaves reserved intent and blocks any replay. Only
  // an acknowledged create/CAS permits the single corresponding POST below.
  record=record?await storage.compareAndSwap(path,serialize(reserved),record.etag):await storage.create(path,serialize(reserved));
  receipt=readReceipt(record,approval);
  if(receipt.attempts.at(-1)?.owner!==attempt.owner)pilotFail('PILOT_STORAGE_INVALID');
  let completion:OwnPilotCompletion;let generationId:string|null=null;
  try{
   signal.throwIfAborted();checkedOwnEditorialApproval(approval,clock());await checkedOwnEditorialDossier(dossier,clock());
   const raw=await boundedOperation(()=>gateway.generate(body,signal),signal);
   if(pilotRecord(raw)&&validOwnPilotGenerationId(raw.id))generationId=raw.id;
   completion=checkedOwnPilotCompletion(raw);
  }catch(error){
   const failure=error instanceof OwnEditorialPilotError?error.code:signal.aborted?'PILOT_TIMEOUT':'PILOT_GENERATION_UNKNOWN';
   const failed=changed(receipt,{...attempt,state:'failed',generationId,failure});
   await storage.compareAndSwap(path,serialize(failed),record.etag);return result(failed,dossier);
  }
  const received=changed(receipt,{...attempt,state:'received',generationId:completion.generationId,completion});
  await storage.compareAndSwap(path,serialize(received),record.etag);
  return result(received,dossier);
 }
}
