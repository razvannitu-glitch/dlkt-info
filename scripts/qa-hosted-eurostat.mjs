import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const ORIGIN = 'https://dlkt-info-git-codex-generate-research-admi-2b6f60-dlkt-group-ou.vercel.app';
const REPO = 'razvannitu-glitch/dlkt-info';
const REF = 'refs/heads/codex/dlkt-hosted-eurostat-qa-20261130';
const WORKFLOW = 'DLKT INFO protected Eurostat hosted QA';
const WORKFLOW_REF = REPO+'/.github/workflows/dlkt-hosted-eurostat-qa.yml@'+REF;
const AUDIENCE = 'https://github.com/razvannitu-glitch';
const ALLOWED_SUBJECTS = Object.freeze([
  'repo:'+REPO+':ref:'+REF,
  'repo:razvannitu-glitch@258917096/dlkt-info@1466510122:ref:'+REF
]);
const EXPECTED_CREDIT = "Source: Eurostat, 64% of 16-24-year-olds used AI in 2025, 10 February 2026 (accessed 2 December 2026). © European Union, 2026. Dataset isoc_ai_iaiu. Independent DLKT summary of the statistics and translations of DLKT text, not a translation of the original article. Eurostat is not responsible for this adaptation.";
const AUTH_HEADER = 'x-vercel-trusted-oidc-idp-token';
const ADMISSION_HEADER = 'x-dlkt-research-admissions';
const DIGEST = '028e126718616fbf6438345ec7d437baf57dbb7df8e19bce27467fc9cfe2525f';
const EXPECTED_A = Object.freeze({
 origin: ORIGIN,
 gitCommitSha: '16d0b334609a4bd622f18b9fb8c7d7c2f6670b0b',
 manifestSha256: 'efe8a20f1fcfed79f8a2d7cd799a8c8b4a3d523c1ef30da676caf0d272a1997b',
 reviewedAt: '2026-12-02T00:08:54.000Z',
 reviewBy: '2026-12-03T00:08:54.000Z'
});
const EXPECTED_B = Object.freeze({
 origin: ORIGIN,
 gitCommitSha: 'be7c86252968f4e59dbcc73aa8dca843710b772f',
 manifestSha256: '0b8cd8f0d1c1c541ce4423c31efcde5dbd9f36b75bc4daff9dec1cc0c0867aba'
});
const EXPECTED = EXPECTED_A;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const strongEtag = value => typeof value === 'string' && /^"[a-f0-9]{64}"$/.test(value);
function requireThat(value, code) { if (!value) throw Error(code); }
function codeOf(error) {
  return error instanceof Error && /^[A-Z][A-Z0-9_]{2,80}$/.test(error.message)
    ? error.message : 'QA_UNEXPECTED_FAILURE';
}
function safeReport(report, token) {
  const serialized = JSON.stringify(report,null,2);
  return token ? serialized.split(token).join('[REDACTED]') : serialized;
}
function hasCompleteCredit(value, expected) {
  const normalize = text => text.replace(/\s+/gu,' ').trim();
  return typeof value === 'string' && typeof expected === 'string' &&
    expected.length > 0 && normalize(value).includes(normalize(expected));
}
function validateConfig(config, now) {
  requireThat(Object.keys(EXPECTED).every(key => config[key] === EXPECTED[key]), 'CONFIG_IDENTITY_MISMATCH');
  requireThat(Number.isFinite(now) && now >= Date.parse(config.reviewedAt), 'REVIEW_NOT_ACTIVE');
  requireThat(now + 120_000 < Date.parse(config.reviewBy), 'REVIEW_WINDOW_TOO_SHORT');
}
function validateEnvironment(env) {
  requireThat(env.DLKT_PROTECTED_QA_AUTHORIZED === '1', 'HOSTED_ACCESS_NOT_AUTHORIZED');
  requireThat(env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === REPO &&
    env.GITHUB_REPOSITORY_ID === '1466510122' && env.GITHUB_REF === REF &&
    env.GITHUB_WORKFLOW === WORKFLOW && env.GITHUB_WORKFLOW_REF === WORKFLOW_REF &&
    env.GITHUB_EVENT_NAME === 'push' && /^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? ''),
  'HOSTED_WORKLOAD_MISMATCH');
}
function requestPlan(request, token) {
  let url;
  try { url = new URL(request.url); } catch { return {deny:'INVALID_URL'}; }
  if (url.protocol !== 'https:' || url.origin !== ORIGIN || url.username || url.password)
    return {deny:'OUTSIDE_ORIGIN'};
  if (!['GET','HEAD'].includes(request.method)) return {deny:'MUTATING_METHOD'};
  if (!token || request.url.includes(token)) return {deny:'TOKEN_IN_URL'};
  const headers = [];
  for (const [name, rawValue] of Object.entries(request.headers ?? {})) {
    const lower = name.toLowerCase(), value = String(rawValue);
    if (!/^[a-z0-9-]+$/i.test(name) || /[\r\n]/.test(value)) return {deny:'INVALID_HEADER'};
    if (lower === AUTH_HEADER) continue;
    if (['authorization','proxy-authorization','cookie','x-vercel-protection-bypass'].includes(lower))
      return {deny:'UNEXPECTED_CREDENTIAL'};
    if (value.includes(token)) return {deny:'TOKEN_IN_OTHER_HEADER'};
    headers.push({name, value});
  }
  headers.push({name:AUTH_HEADER, value:token});
  return {headers};
}
function publicHeaders(headers, token) {
  const lower = Object.fromEntries(Object.entries(headers ?? {}).map(([key,value]) => [key.toLowerCase(),String(value)]));
  const result = {};
  for (const key of ['etag',ADMISSION_HEADER,'age','cache-control']) {
    const value = lower[key];
    if (typeof value === 'string' && value.length <= 2200 && !/[\r\n]/.test(value) && !value.includes(token))
      result[key] = value;
  }
  return result;
}
function validateReceipt(receipt) {
  requireThat(receipt?.format === 'dlkt-info-public-build-1' && receipt.product === 'dlkt-info' &&
    receipt.gitCommitSha === EXPECTED.gitCommitSha &&
    receipt.manifestSha256 === EXPECTED.manifestSha256 &&
    receipt.runtimeVerification === 'not-attested-by-receipt', 'RELEASE_IDENTITY_MISMATCH');
}
function validateTokenClaims(claims, env, now) {
  const audience = claims.aud === AUDIENCE ||
    (Array.isArray(claims.aud) && claims.aud.length === 1 && claims.aud[0] === AUDIENCE);
  requireThat(claims.iss === 'https://token.actions.githubusercontent.com' && audience &&
    ALLOWED_SUBJECTS.includes(claims.sub) &&
    claims.repository === REPO && claims.repository_id === '1466510122' &&
    claims.repository_owner_id === '258917096' && claims.ref === REF &&
    claims.event_name === 'push' && claims.workflow_ref === WORKFLOW_REF &&
    claims.workflow_sha === env.GITHUB_SHA && claims.sha === env.GITHUB_SHA,
  'OIDC_WORKLOAD_MISMATCH');
  requireThat(Number.isFinite(claims.exp) && claims.exp * 1000 > now + 120_000, 'OIDC_WINDOW_TOO_SHORT');
  return claims.exp * 1000;
}
async function boundedJson(response, limit = 65_536) {
  requireThat(response.ok, 'HTTP_READ_REJECTED');
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    requireThat(size <= limit, 'HTTP_BODY_TOO_LARGE');
    chunks.push(Buffer.from(chunk));
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Error('HTTP_JSON_INVALID'); }
}
async function obtainToken(env) {
  let url;
  try { url = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL); } catch { throw Error('OIDC_URL_MISSING'); }
  requireThat(url.protocol === 'https:' && !url.username && !url.password &&
    /(^|\.)actions\.githubusercontent\.com$/.test(url.hostname) &&
    typeof env.ACTIONS_ID_TOKEN_REQUEST_TOKEN === 'string' &&
    env.ACTIONS_ID_TOKEN_REQUEST_TOKEN.length > 0, 'OIDC_URL_UNSUPPORTED');
  url.searchParams.set('audience', AUDIENCE);
  const data = await boundedJson(await fetch(url, {
    headers:{authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},
    redirect:'error', signal:AbortSignal.timeout(10_000)
  }), 32_768);
  requireThat(typeof data.value === 'string' &&
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(data.value), 'OIDC_TOKEN_INVALID');
  // GitHub consumes this masking command; the token is never saved as an output.
  process.stdout.write('::add-mask::'+data.value+'\n');
  let claims;
  try { claims = JSON.parse(Buffer.from(data.value.split('.')[1], 'base64url').toString('utf8')); }
  catch { throw Error('OIDC_CLAIMS_INVALID'); }
  // This guard is not signature verification. Vercel validates the signed token.
  return {value:data.value, expiresAt:validateTokenClaims(claims, env, Date.now())};
}
function rpcClient(ws) {
  let serial = 0;
  const pending = new Map();
  ws.addEventListener('message', event => {
    let message; try { message = JSON.parse(String(event.data)); } catch { return; }
    const task = pending.get(message.id); if (!task) return;
    pending.delete(message.id); clearTimeout(task.timer);
    if (message.error) task.reject(Error('CDP_COMMAND_FAILED')); else task.resolve(message.result ?? {});
  });
  ws.addEventListener('close', () => {
    for (const task of pending.values()) { clearTimeout(task.timer); task.reject(Error('CDP_CLOSED')); }
    pending.clear();
  });
  return (method, params = {}) => new Promise((resolve,reject) => {
    const id = ++serial;
    const timer = setTimeout(() => { pending.delete(id); reject(Error('CDP_TIMEOUT')); }, 8000);
    pending.set(id, {resolve,reject,timer});
    ws.send(JSON.stringify({id,method,params}));
  });
}
async function evaluate(cdp, expression) {
  const result = await cdp('Runtime.evaluate', {expression,returnByValue:true,awaitPromise:true});
  requireThat(!result.exceptionDetails, 'BROWSER_EVALUATION_FAILED');
  return result.result?.value;
}
async function waitFor(operation, timeout) {
  const until = Date.now()+timeout;
  do { const value = await operation(); if (value) return value; await delay(250); } while (Date.now()<until);
  throw Error('BROWSER_CONDITION_TIMEOUT');
}
async function terminateChrome(child) {
  if (!child) return;
  const exited = () => child.exitCode !== null || child.signalCode !== null;
  for (const signal of ['SIGTERM','SIGKILL']) {
    if (exited()) return;
    const stopped = await new Promise(resolve => {
      const finish = value => { clearTimeout(timer); child.removeListener('close',closed); resolve(value); };
      const closed = () => finish(true);
      const timer = setTimeout(() => finish(false),1500);
      child.once('close',closed);
      try { child.kill(signal); } catch { finish(exited()); }
    });
    if (stopped || exited()) return;
  }
  throw Error('CHROME_CLEANUP_TIMEOUT');
}
function observeEurostat(completeCredit, expectedCredit) {
  const article = document.querySelector('article[data-knowledge-id="dlkt-research-eurostat-ai-education"]');
  if (!article) return null;
  const disclosures = Array.from(article.querySelectorAll('details'));
  for (const detail of disclosures) {
    if (!detail.open) detail.querySelector(':scope > summary')?.click();
  }
  const provenance = article.querySelector('.knowledge-provenance');
  if (!provenance) return null;
  provenance.scrollIntoView({block:'center'});
  const rendered = element => {
    const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
    return rect.width>0 && rect.height>0 && rect.bottom>0 && rect.top<innerHeight &&
      style.display!=='none' && style.visibility!=='hidden' &&
      !Array.from(element.closest('article').querySelectorAll('details:not([open])'))
        .some(detail => detail.contains(element));
  };
  const credit = provenance.textContent ?? '';
  const source = article.querySelector('a.knowledge-source')?.href;
  const links = Array.from(provenance.querySelectorAll('a')).map(link => link.href);
  return {
    visible:rendered(article),
    provenanceVisible:rendered(provenance),
    disclosuresOpen:disclosures.every(detail => detail.open),
    category:article.dataset.newsCategory,
    language:article.lang,
    title:(article.querySelector('h3')?.textContent ?? '').slice(0,300),
    source,
    originalDate:credit.includes('10 February 2026'),
    credit:completeCredit(credit,expectedCredit),
    licence:links.includes('https://creativecommons.org/licenses/by/4.0/'),
    policy:links.includes('https://ec.europa.eu/eurostat/help/copyright-notice')
  };
}
function qaIdentity(env=process.env){
 for(const key of ['GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT'])requireThat(/^[1-9]\d{0,19}$/.test(env[key]??''),'QA_RUN_ID_INVALID');
 requireThat(/^[a-f0-9]{40}$/.test(env.GITHUB_SHA??''),'QA_SHA_INVALID');
 return {runId:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,qaSha:env.GITHUB_SHA};
}
function qaDirectory(identity,rehearsal=false){return join(process.env.RUNNER_TEMP??tmpdir(),rehearsal?'dlkt-eurostat-rehearsal':'dlkt-hosted-eurostat',identity.runId+'-'+identity.attempt);}
function atomicJson(path,value){const pending=path+'.pending';writeFileSync(pending,JSON.stringify(value)+'\n',{encoding:'utf8',mode:0o600,flag:'wx'});renameSync(pending,path);}
function sameReceipt(value,expected){return value?.gitCommitSha===expected.gitCommitSha&&value?.manifestSha256===expected.manifestSha256;}
function validateReady(value,identity,now){
 requireThat(value?.format==='dlkt-eurostat-ready-1'&&value.runId===identity.runId&&value.attempt===identity.attempt&&value.qaSha===identity.qaSha&&sameReceipt(value.a,EXPECTED_A)&&sameReceipt(value.b,EXPECTED_B)&&Number.isSafeInteger(value.expiresAt)&&value.expiresAt>now+20_000,'READY_IDENTITY_OR_WINDOW_INVALID');
}
function qaBudget(duration,limit,onStop=()=>{}){
 requireThat(Number.isInteger(duration)&&duration>0&&duration<=90_000&&Number.isInteger(limit)&&limit>0&&limit<=250,'BUDGET_INVALID');
 const controller=new AbortController();let until=performance.now()+duration,count=0,cause=null,timer;
 const halt=code=>{if(cause)return;cause=code;controller.abort();onStop(code);};
 const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>halt('QA_DEADLINE'),Math.max(1,Math.ceil(until-performance.now())));};
 const check=()=>{if(performance.now()>=until)halt('QA_DEADLINE');requireThat(!cause,cause??'QA_ABORTED');};
 arm();return {signal:controller.signal,check,halt,get count(){return count;},get cause(){return cause;},get deadline(){return until;},
 take(){check();if(count>=limit)halt('REQUEST_LIMIT');check();count++;},
 timeout(cap){check();return Math.ceil(Math.max(1,Math.min(cap,until-performance.now())));},
 shorten(value){requireThat(Number.isFinite(value)&&value<=until,'BUDGET_EXTENSION_FORBIDDEN');until=value;arm();check();},
 dispose(){clearTimeout(timer);controller.abort();}
 };
}
function qaPause(ms,signal){return new Promise((resolve,reject)=>{
 if(signal.aborted){reject(Error('QA_ABORTED'));return;}
 const finish=error=>{clearTimeout(timer);signal.removeEventListener('abort',failed);error?reject(error):resolve();};
 const failed=()=>finish(Error('QA_ABORTED'));
 const timer=setTimeout(()=>finish(),Math.max(1,Math.ceil(ms)));signal.addEventListener('abort',failed,{once:true});
});}
async function qaWait(operation,milliseconds,budget,code){
 const end=Math.min(budget.deadline,performance.now()+milliseconds);
 while(performance.now()<end){budget.check();const result=await operation();budget.check();if(result)return result;await qaPause(Math.min(200,end-performance.now()),budget.signal);}
 throw Error(code);
}
function bodyTag(bytes,ack){return '"'+createHash('sha256').update(bytes).update(ack==='v1'?'':'\n'+ack).digest('hex')+'"';}

function unresolvedApiEvidence(row){
 return !row.failed&&(!row.finished||row.status===null||row.status===undefined||(row.waitExtra&&row.wireStatus===undefined)||((row.wireStatus??row.status)===200&&!row.bytes&&!row.bodyUnavailable));
}
function inspectStrictApiRows(allRows,{ackA,readyAt,priorFailure=null}){
 if(priorFailure)return{failure:priorFailure,pending:0,verified:0};
 const statusOf=row=>row.wireStatus??row.status;
 const headersReady=row=>Number.isInteger(row.status)&&(!row.waitExtra||Number.isInteger(row.wireStatus));
 const verifyBody=row=>{
  requireThat(Buffer.isBuffer(row.bytes)&&row.bytes.length<=1_048_576,'API_BODY_UNAVAILABLE_AFTER_READY');
  let value;try{value=JSON.parse(row.bytes.toString('utf8'));}catch{throw Error('API_BODY_INVALID');}
  requireThat(Array.isArray(value?.cards)&&typeof value.generatedAt==='string'&&Number.isFinite(Date.parse(value.generatedAt)),'API_SNAPSHOT_INVALID');
  requireThat(row.headers.etag===bodyTag(row.bytes,row.headers[ADMISSION_HEADER]),'ETAG_BODY_BINDING_FAILED');
 };
 let pending=0,verified=0;
 try{
  for(const row of allRows.filter(item=>item.strict)){
   requireThat(!row.failed,'API_FAILED_AFTER_READY');
   if(row.status===null||row.status===undefined){pending++;continue;}
   const status=statusOf(row);
   requireThat(status===200||status===304,'API_HTTP_FAILED_AFTER_READY');
   if(!headersReady(row)){pending++;continue;}
   const ack=row.headers[ADMISSION_HEADER];
   requireThat(ack===ackA||ack==='v1','API_ADMISSION_INVALID_AFTER_READY');
   requireThat(strongEtag(row.headers.etag),'API_ETAG_INVALID_AFTER_READY');
   if(ack===ackA)requireThat(/^(?:[0-9]|10)$/.test(row.headers.age??'0'),'API_ADMISSION_AGE_INVALID_AFTER_READY');
   if(!row.finished){pending++;continue;}
   if(status===200){
    requireThat(!row.bodyUnavailable,'API_BODY_UNAVAILABLE_AFTER_READY');
    if(!row.bytes){pending++;continue;}
    verifyBody(row);
   }else{
    requireThat(row.requestTag===row.headers.etag,'CONDITIONAL_TAG_MISMATCH');
    const earlier=allRows.filter(item=>item!==row&&item.started<=row.started&&statusOf(item)===200&&headersReady(item)&&item.headers[ADMISSION_HEADER]===ack&&item.headers.etag===row.headers.etag&&(ack!=='v1'||item.started>=readyAt));
    const proof=earlier.find(item=>item.finished&&!item.failed&&!item.bodyUnavailable&&Buffer.isBuffer(item.bytes));
    if(!proof){
     if(earlier.some(item=>!item.failed&&!item.bodyUnavailable&&(!item.finished||!item.bytes))){pending++;continue;}
     throw Error('API_304_WITHOUT_VERIFIED_200');
    }
    verifyBody(proof);
   }
   verified++;
  }
 }catch(error){return{failure:codeOf(error),pending,verified};}
 return{failure:null,pending,verified};
}

async function awaitReady(){
 validateEnvironment(process.env);const identity=qaIdentity(),dir=qaDirectory(identity),budget=qaBudget(90_000,1);
 try{await qaWait(async()=>{
  requireThat(!existsSync(join(dir,'report.json')),'QA_ALREADY_FINISHED');const path=join(dir,'ready.json');if(!existsSync(path))return false;
  const bytes=readFileSync(path);requireThat(bytes.length<=8192,'READY_TOO_LARGE');let ready;try{ready=JSON.parse(bytes.toString('utf8'));}catch{throw Error('READY_INVALID');}
  validateReady(ready,identity,Date.now());console.log(JSON.stringify(ready));return true;
 },90_000,budget,'READY_TIMEOUT');}finally{budget.dispose();}
}
async function hosted(){
 const identity=qaIdentity(),output=qaDirectory(identity),rows=new Map();
 const report={format:'dlkt-eurostat-hosted-qa-2',status:'HOLD',...identity,candidateA:EXPECTED_A,candidateB:EXPECTED_B,visibility:'UNVERIFIED',withdrawal:'UNVERIFIED',etagBodyBinding:'UNVERIFIED',conditional304:'UNVERIFIED',blocked:{},failure:null};
 let chrome=null,ws=null,profile=null,secret='',budget=null,failure=null,finishing=false;
 const closeIO=code=>{failure??=code;try{ws?.close();}catch{}try{chrome?.kill('SIGTERM');}catch{}};
 const stop=code=>budget?budget.halt(code):closeIO(code),cancel=()=>stop('QA_CANCELLED');
 process.once('SIGTERM',cancel);process.once('SIGINT',cancel);
 const receipt=async()=>{
  budget.take();const value=await boundedJson(await fetch(ORIGIN+'/release.json',{headers:{[AUTH_HEADER]:secret,'cache-control':'no-cache'},redirect:'error',cache:'no-store',signal:AbortSignal.any([budget.signal,AbortSignal.timeout(budget.timeout(10_000))])}));budget.check();
  requireThat(value?.format==='dlkt-info-public-build-1'&&value.product==='dlkt-info'&&value.runtimeVerification==='not-attested-by-receipt','RELEASE_RECEIPT_INVALID');
  return {gitCommitSha:value.gitCommitSha,manifestSha256:value.manifestSha256,runtimeVerification:value.runtimeVerification};
 };
 try{
  validateConfig(EXPECTED_A,Date.now());validateEnvironment(process.env);
  requireThat(EXPECTED_A.origin===ORIGIN&&EXPECTED_B.origin===ORIGIN&&/^[a-f0-9]{40}$/.test(EXPECTED_B.gitCommitSha)&&/^[a-f0-9]{64}$/.test(EXPECTED_B.manifestSha256)&&EXPECTED_A.gitCommitSha!==EXPECTED_B.gitCommitSha&&EXPECTED_A.manifestSha256!==EXPECTED_B.manifestSha256,'WITHDRAWAL_IDENTITY_INVALID');
  mkdirSync(output,{recursive:true,mode:0o700});requireThat(!existsSync(join(output,'ready.json'))&&!existsSync(join(output,'report.json')),'QA_OUTPUT_ALREADY_EXISTS');
  const token=await obtainToken(process.env);secret=token.value;requireThat(!failure,failure??'QA_ABORTED');
  const started=performance.now();budget=qaBudget(90_000,250,closeIO);
  budget.shorten(Math.min(budget.deadline,started+token.expiresAt-Date.now()-3000,started+Date.parse(EXPECTED_A.reviewBy)-Date.now()));
  report.receiptBefore=await receipt();requireThat(sameReceipt(report.receiptBefore,EXPECTED_A),'INITIAL_RELEASE_NOT_A');
  const executable=['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync);requireThat(executable,'CHROME_MISSING');
  profile=mkdtempSync(join(tmpdir(),'dlkt-eurostat-'));let chromeFailed=false;
  chrome=spawn(executable,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',env:{PATH:process.env.PATH??'',LANG:'C.UTF-8'}});
  chrome.on('error',()=>{chromeFailed=true;});
  const port=await qaWait(async()=>{requireThat(!chromeFailed&&chrome.exitCode===null,'CHROME_EXITED');const path=join(profile,'DevToolsActivePort');if(!existsSync(path))return null;const n=Number(readFileSync(path,'utf8').split('\n')[0]);return Number.isInteger(n)&&n>0&&n<65536?n:null;},24_000,budget,'CHROME_START_TIMEOUT');
  const targets=await boundedJson(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.any([budget.signal,AbortSignal.timeout(budget.timeout(3000))])}));
  const target=Array.isArray(targets)?targets.find(t=>t.type==='page'):null;requireThat(target?.webSocketDebuggerUrl?.startsWith('ws://127.0.0.1:'+port+'/devtools/page/'),'CDP_TARGET_INVALID');
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{const done=error=>{clearTimeout(timer);budget.signal.removeEventListener('abort',failed);error?reject(error):resolve();};const failed=()=>done(Error('CDP_CONNECT_FAILED'));const timer=setTimeout(failed,budget.timeout(5000));ws.addEventListener('open',()=>done(),{once:true});ws.addEventListener('error',failed,{once:true});budget.signal.addEventListener('abort',failed,{once:true});});
  budget.check();const cdp=rpcClient(ws);let frame=null,loader=null,armed=false;
  let strictApi=false,readyAt=Infinity,strictFailure=null;
  const ackA='v1.'+DIGEST;
  function validateStrictRows(){
   if(!strictApi||finishing)return{failure:strictFailure,pending:0,verified:0};
   const result=inspectStrictApiRows([...rows.values()],{ackA,readyAt,priorFailure:strictFailure});
   strictFailure??=result.failure;if(strictFailure)stop(strictFailure);return result;
  }
  ws.addEventListener('message',event=>{
   if(finishing)return;let message;try{message=JSON.parse(String(event.data));}catch{return;}const p=message.params??{};
   if(armed&&message.method==='Page.frameNavigated'&&!p.frame?.parentId&&(p.frame?.id!==frame||p.frame?.loaderId!==loader))stop('DOCUMENT_CHANGED');
   if(armed&&message.method==='Page.frameDetached'&&p.frameId===frame)stop('DOCUMENT_DETACHED');
   if(message.method==='Fetch.requestPaused'){
    let plan;try{if(new URL(p.request.url).origin===ORIGIN)budget.take();plan=requestPlan(p.request,secret);}catch(error){plan={deny:codeOf(error)};}
    if(plan.deny){report.blocked[plan.deny]=(report.blocked[plan.deny]??0)+1;if(plan.deny!=='OUTSIDE_ORIGIN')stop(plan.deny);}
    try{const task=plan.deny?cdp('Fetch.failRequest',{requestId:p.requestId,errorReason:'BlockedByClient'}):cdp('Fetch.continueRequest',{requestId:p.requestId,headers:plan.headers});task.catch(()=>{if(!finishing)stop('CDP_TRANSPORT_FAILED');});}catch{stop('CDP_TRANSPORT_FAILED');}
   }
   if(message.method==='Network.requestWillBeSent'&&p.request?.url===ORIGIN+'/api/iceo'){
    if(rows.size>=16||p.redirectResponse){stop('API_OBSERVATION_LIMIT_OR_REDIRECT');return;}
    const conditional=Object.entries(p.request.headers??{}).find(([key])=>key.toLowerCase()==='if-none-match')?.[1];
    rows.set(p.requestId,{started:performance.now(),strict:strictApi,status:null,normal:{},extra:{},headers:{},bytes:null,requestTag:strongEtag(conditional)?conditional:null});
   }
   const row=rows.get(p.requestId);if(!row)return;
   if(strictApi)row.strict=true;
   if(message.method==='Network.requestWillBeSentExtraInfo'){
    const conditional=Object.entries(p.headers??{}).find(([key])=>key.toLowerCase()==='if-none-match')?.[1];
    if(strongEtag(conditional))row.requestTag=conditional;
   }
   if(message.method==='Network.responseReceived'){row.status=p.response.status;row.waitExtra=p.hasExtraInfo===true;row.normal=publicHeaders(p.response.headers,secret);row.headers={...row.normal,...row.extra};}
   if(message.method==='Network.responseReceivedExtraInfo'){row.wireStatus=p.statusCode;row.extra=publicHeaders(p.headers,secret);row.headers={...row.normal,...row.extra};}
   if(message.method==='Network.loadingFailed')row.failed=true;
   if(message.method==='Network.loadingFinished'){row.finished=true;cdp('Network.getResponseBody',{requestId:p.requestId}).then(body=>{if(strictApi)row.strict=true;const bytes=Buffer.from(body.body,body.base64Encoded?'base64':'utf8');if(bytes.length>1_048_576){stop('API_BODY_TOO_LARGE');return;}row.bytes=bytes;validateStrictRows();}).catch(()=>{if(strictApi)row.strict=true;row.bodyUnavailable=true;validateStrictRows();});}
   validateStrictRows();
  });
  await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
  await cdp('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  const navigationStarted=performance.now(),navigation=await cdp('Page.navigate',{url:ORIGIN+'/'});
  frame=navigation.frameId;loader=navigation.loaderId;requireThat(typeof frame==='string'&&typeof loader==='string'&&!navigation.errorText,'INITIAL_NAVIGATION_FAILED');
  await cdp('Page.bringToFront');
  await qaWait(()=>evaluate(cdp,'Boolean(document.querySelector(\'#home-news-category option[value="13000000"]\'))'),25_000,budget,'READER_START_TIMEOUT');
  const watch=await cdp('Runtime.evaluate',{expression:'new Promise(resolve=>{const hidden=()=>{if(document.visibilityState!=="visible")resolve("DOCUMENT_HIDDEN");};document.addEventListener("visibilitychange",hidden);window.addEventListener("pagehide",()=>resolve("DOCUMENT_PAGEHIDE"),{once:true});hidden();})',returnByValue:false,awaitPromise:false});
  const watchId=watch.result?.objectId;requireThat(typeof watchId==='string','VISIBILITY_WATCH_FAILED');armed=true;
  const alive=async()=>{budget.check();const result=await cdp('Runtime.getProperties',{objectId:watchId,ownProperties:true});requireThat(result.internalProperties?.find(x=>x.name==='[[PromiseState]]')?.value?.value==='pending','DOCUMENT_NOT_CONTINUOUSLY_VISIBLE');requireThat(await evaluate(cdp,'document.visibilityState==="visible"&&location.origin==='+JSON.stringify(ORIGIN)),'DOCUMENT_NOT_VISIBLE');budget.check();};
  const key=async(name,code)=>{for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,key:name,code:name,windowsVirtualKeyCode:code});};
  const selectCategory=async value=>{
   await alive();await evaluate(cdp,'(()=>{const p=document.querySelector("#home-news-options");if(!p.open)document.querySelector("#home-news-options-toggle").click();document.querySelector("#home-news-category").scrollIntoView({block:"center"});return true;})()');
   const select=await evaluate(cdp,'(()=>{const n=document.querySelector("#home-news-category"),r=n.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,index:Array.from(n.options).findIndex(o=>o.value==='+JSON.stringify(value)+')};})()');
   requireThat(select.index>=0&&select.index<32,'CATEGORY_OPTION_INVALID');for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x:select.x,y:select.y,button:'left',clickCount:1});
   await key('Home',36);for(let i=0;i<select.index;i++)await key('ArrowDown',40);await key('Enter',13);
   requireThat(await evaluate(cdp,'document.querySelector("#home-news-category").value==='+JSON.stringify(value)),'CATEGORY_SELECTION_FAILED');
  };
  const wireStatus=row=>row.wireStatus??row.status;
  const complete=row=>row.finished&&!row.failed&&(!row.waitExtra||row.wireStatus!==undefined);
  const verifyBody=(row,ack)=>{
   let body;try{body=JSON.parse(row.bytes.toString('utf8'));}catch{throw Error('API_BODY_INVALID');}
   requireThat(Array.isArray(body?.cards)&&typeof body.generatedAt==='string','API_SNAPSHOT_INVALID');requireThat(row.headers.etag===bodyTag(row.bytes,ack),'ETAG_BODY_BINDING_FAILED');
   return {bodySha256:createHash('sha256').update(row.bytes).digest('hex'),bytes:row.bytes.length,generatedAt:body.generatedAt,cards:body.cards.length};
  };
  const packet=(ack,after,bodyAfter=-Infinity)=>{
   const matching=[...rows.values()].filter(r=>r.started>=after&&complete(r)&&r.headers[ADMISSION_HEADER]===ack&&[200,304].includes(wireStatus(r))).reverse();
   for(const row of matching){
    let bodyRow=row;
    if(wireStatus(row)===304){requireThat(row.requestTag===row.headers.etag,'CONDITIONAL_TAG_MISMATCH');bodyRow=[...rows.values()].find(r=>r.started>=bodyAfter&&r.started<=row.started&&complete(r)&&wireStatus(r)===200&&r.bytes&&r.headers[ADMISSION_HEADER]===ack&&r.headers.etag===row.headers.etag);}
    if(!bodyRow?.bytes)continue;const body=verifyBody(bodyRow,ack);
    return {row,bodyRow,summary:{status:wireStatus(row),headers:row.headers,...body,bodyFromEarlier200:bodyRow!==row}};
   }return null;
  };
  await qaWait(async()=>{await alive();return packet(ackA,navigationStarted);},25_000,budget,'ADMISSION_A_UNOBSERVED');
  await selectCategory('13000000');
  const euroSelector='#home-local-extras article[data-knowledge-id="dlkt-research-eurostat-ai-education"]';
  if(!await evaluate(cdp,'Boolean(document.querySelector('+JSON.stringify(euroSelector)+'))')){
   const competing='#home-local-extras article[data-knowledge-id="dlkt-useful-email-second-step"]';
   await qaWait(()=>evaluate(cdp,'Boolean(document.querySelector('+JSON.stringify(competing)+'))'),3000,budget,'EXPECTED_USEFUL_SLOT_UNAVAILABLE');
   await cdp('Page.bringToFront');await evaluate(cdp,'(()=>{document.querySelector('+JSON.stringify(competing)+').scrollIntoView({block:"center"});return true;})()');
   let visibleSince=null;
   await qaWait(async()=>{
    await alive();const qualified=await evaluate(cdp,'(()=>{const n=document.querySelector('+JSON.stringify(competing)+');if(!n||!document.hasFocus())return false;const r=n.getBoundingClientRect(),v=window.visualViewport,l=v?.offsetLeft??0,t=v?.offsetTop??0,w=v?.width??innerWidth,h=v?.height??innerHeight;const possible=Math.min(r.width,w)*Math.min(r.height,h),visible=Math.max(0,Math.min(r.right,l+w)-Math.max(r.left,l))*Math.max(0,Math.min(r.bottom,t+h)-Math.max(r.top,t));return possible>0&&visible>=possible*.5;})()');
    if(!qualified){visibleSince=null;return false;}visibleSince??=performance.now();return performance.now()-visibleSince>=2300;
   },5000,budget,'QUALIFIED_EXPOSURE_UNAVAILABLE');
   await selectCategory('all');await selectCategory('13000000');
   await qaWait(()=>evaluate(cdp,'Boolean(document.querySelector('+JSON.stringify(euroSelector)+'))'),3000,budget,'EUROSTAT_NOT_SELECTED_AFTER_EXPOSURE');
   report.ordinaryExposureFallback='competing-useful-card-then-category-navigation';
  }
  const observe=()=>evaluate(cdp,'('+observeEurostat.toString()+')('+hasCompleteCredit.toString()+','+JSON.stringify(EXPECTED_CREDIT)+')');
  const validObservation=o=>o?.visible&&o.provenanceVisible&&o.disclosuresOpen&&o.category==='13000000'&&o.originalDate&&o.credit&&o.licence&&o.policy&&o.source==='https://ec.europa.eu/eurostat/web/products-eurostat-news/w/edn-20260210-1';
  report.observation=await qaWait(async()=>{await alive();const o=await observe();return validObservation(o)?o:null;},5000,budget,'EUROSTAT_VISIBLE_PROVENANCE_FAILED');
  requireThat(sameReceipt(await receipt(),EXPECTED_A),'A_CHANGED_BEFORE_RENEWAL');
  const clickRefresh=async()=>{
   await qaWait(()=>evaluate(cdp,'Boolean(document.querySelector("#discovery-refresh")&&!document.querySelector("#discovery-refresh").disabled)'),3000,budget,'REFRESH_UNAVAILABLE');
   const beforeClick=performance.now();await evaluate(cdp,'(()=>{document.querySelector("#discovery-refresh").click();return true;})()');return beforeClick;
  };
  const aClick=await clickRefresh();
  const a=await qaWait(async()=>{await alive();return packet(ackA,aClick);},12_000,budget,'RENEWED_ADMISSION_A_UNOBSERVED');
  await qaWait(async()=>{await alive();const o=await observe();return validObservation(o)?o:null;},3000,budget,'EUROSTAT_LOST_BEFORE_READY');
  requireThat(sameReceipt(await receipt(),EXPECTED_A),'A_CHANGED_BEFORE_READY');
  const age=a.row.headers.age??'0';requireThat(/^\d{1,2}$/.test(age)&&Number(age)<=10,'ADMISSION_AGE_INVALID');
  budget.shorten(Math.min(budget.deadline,aClick+60_000-Number(age)*1000-1000));
  report.a=a.summary;report.visibility='PASS';
  const shot=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false}),png=Buffer.from(shot.data,'base64');requireThat(png.length<=8_388_608,'SCREENSHOT_TOO_LARGE');writeFileSync(join(output,'eurostat-a.png'),png,{mode:0o600,flag:'wx'});
  await alive();requireThat(budget.deadline-performance.now()>=30_000,'WITHDRAWAL_WINDOW_TOO_SHORT');
  readyAt=performance.now();strictApi=true;
  for(const row of rows.values())if(unresolvedApiEvidence(row))row.strict=true;
  validateStrictRows();budget.check();
  atomicJson(join(output,'ready.json'),{format:'dlkt-eurostat-ready-1',...identity,a:report.receiptBefore,b:{gitCommitSha:EXPECTED_B.gitCommitSha,manifestSha256:EXPECTED_B.manifestSha256},expiresAt:Math.floor(Date.now()+budget.deadline-performance.now())});
  report.receiptAfter=await qaWait(async()=>{
   await alive();const current=await receipt();if(sameReceipt(current,EXPECTED_B))return current;
   requireThat(sameReceipt(current,EXPECTED_A),'UNEXPECTED_RELEASE_DURING_WAIT');await qaPause(1000,budget.signal);return null;
  },Math.max(1,budget.deadline-performance.now()),budget,'WITHDRAWAL_RELEASE_NOT_OBSERVED');
  await alive();const bClick=await clickRefresh();
  const b=await qaWait(async()=>{
   await alive();const result=packet('v1',bClick,readyAt);if(!result)return null;
   const dom=await evaluate(cdp,"({present:!!document.querySelector('article[data-knowledge-id=\"dlkt-research-eurostat-ai-education\"]'),busy:document.querySelector('#discovery-cards')?.getAttribute('aria-busy'),status:document.querySelector('#status')?.textContent??''})");
   requireThat(!/older source response was ignored|Refresh unavailable|Source check unavailable|No verified snapshot could be loaded/i.test(dom.status),'READER_REFRESH_FAILED');
   return !dom.present&&dom.busy==='false'?result:null;
  },Math.max(1,budget.deadline-performance.now()),budget,'WITHDRAWAL_NOT_RENDERED');
  requireThat(sameReceipt(await receipt(),EXPECTED_B),'B_CHANGED_AFTER_WITHDRAWAL');
  await alive();requireThat(b.summary.headers.etag!==a.summary.headers.etag,'WITHDRAWAL_ETAG_UNCHANGED');
  const validation=validateStrictRows();budget.check();requireThat(!validation.failure&&validation.pending===0,'API_EVIDENCE_INCOMPLETE');
  report.postReadinessApi=validation;
  report.b=b.summary;report.withdrawal='PASS';report.etagBodyBinding='PASS';
  report.sameDocument={frameId:frame,loaderId:loader,continuouslyVisible:true};
  report.conditional304=[a,b].some(item=>item.summary.status===304)?'OBSERVED':'UNVERIFIED';
  report.leaseAnchor='before-normal-A-refresh-click';report.elapsedMs=Math.round(performance.now()-started);budget.check();report.status='PASS';
 }catch(error){report.status='FAIL';report.failure=failure??budget?.cause??codeOf(error);}
 finally{
  finishing=true;budget?.dispose();process.removeListener('SIGTERM',cancel);process.removeListener('SIGINT',cancel);
  try{ws?.close();}catch{report.cleanupFailure='CDP_CLOSE_FAILED';}
  try{await terminateChrome(chrome);if(profile)rmSync(profile,{recursive:true,force:true});}catch(error){report.cleanupFailure=codeOf(error);}
  if(report.cleanupFailure){report.status='FAIL';report.failure??=report.cleanupFailure;}
  report.protectedRequests=budget?.count??0;
  report.responses=[...rows.values()].map(r=>({status:r.wireStatus??r.status,headers:r.headers,requestTag:r.requestTag,failed:r.failed===true,bodySha256:r.bytes?createHash('sha256').update(r.bytes).digest('hex'):null}));
  try{mkdirSync(output,{recursive:true,mode:0o700});writeFileSync(join(output,'report.json'),safeReport(report,secret)+'\n',{encoding:'utf8',mode:0o600,flag:'wx'});}catch{report.status='FAIL';report.failure??='REPORT_WRITE_FAILED';}
  console.log(safeReport(report,secret));
 }
 process.exitCode=report.status==='PASS'?0:1;
}
function requireRehearsal(){
 requireThat(process.env.DLKT_PROTECTED_QA_AUTHORIZED==='0'&&!process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN&&!process.env.ACTIONS_ID_TOKEN_REQUEST_URL,'REHEARSAL_CREDENTIALS_PRESENT');
}
async function rehearsalWorker(){
 requireRehearsal();const identity=qaIdentity(),dir=qaDirectory(identity,true);mkdirSync(dir,{recursive:true,mode:0o700});
 requireThat(!existsSync(join(dir,'ready.json'))&&!existsSync(join(dir,'report.json')),'REHEARSAL_OUTPUT_EXISTS');
 let child=null,success=false,failure=null;
 const budget=qaBudget(10_000,1,()=>{try{child?.kill('SIGTERM');}catch{}});
 try{
  child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',env:{PATH:process.env.PATH??''}});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',()=>reject(Error('REHEARSAL_CHILD_FAILED')));});
  requireThat(child.exitCode===null&&child.signalCode===null,'REHEARSAL_CHILD_EXITED');
  atomicJson(join(dir,'ready.json'),{format:'dlkt-eurostat-rehearsal-ready-1',...identity,expiresAt:Date.now()+8000});
  await qaWait(async()=>{
   requireThat(child.exitCode===null&&child.signalCode===null,'REHEARSAL_CHILD_EXITED');const path=join(dir,'ack.json');if(!existsSync(path))return false;
   const bytes=readFileSync(path);requireThat(bytes.length<=4096,'REHEARSAL_ACK_TOO_LARGE');const ack=JSON.parse(bytes.toString('utf8'));
   requireThat(ack.format==='dlkt-eurostat-rehearsal-ack-1'&&ack.runId===identity.runId&&ack.attempt===identity.attempt&&ack.qaSha===identity.qaSha,'REHEARSAL_ACK_INVALID');return true;
  },9000,budget,'REHEARSAL_HANDSHAKE_TIMEOUT');
  success=true;
 }catch(error){failure=budget.cause??codeOf(error);}
 finally{
  budget.dispose();try{await terminateChrome(child);}catch(error){success=false;failure=codeOf(error);}
  const childStopped=child!==null&&(child.exitCode!==null||child.signalCode!==null);
  const result={format:'dlkt-eurostat-rehearsal-report-1',...identity,status:success&&childStopped?'PASS':'FAIL',childStopped,failure,network:'NOT_USED',oidc:'NOT_REQUESTED',hosted:'NOT_RUN'};
  atomicJson(join(dir,'report.json'),result);console.log(JSON.stringify(result));process.exitCode=result.status==='PASS'?0:1;
 }
}
async function rehearsalReady(){
 requireRehearsal();const identity=qaIdentity(),dir=qaDirectory(identity,true),budget=qaBudget(10_000,1);
 try{await qaWait(async()=>{
  requireThat(!existsSync(join(dir,'report.json')),'REHEARSAL_ALREADY_FINISHED');const path=join(dir,'ready.json');if(!existsSync(path))return false;
  const bytes=readFileSync(path);requireThat(bytes.length<=4096,'REHEARSAL_READY_TOO_LARGE');const value=JSON.parse(bytes.toString('utf8'));
  requireThat(value.format==='dlkt-eurostat-rehearsal-ready-1'&&value.runId===identity.runId&&value.attempt===identity.attempt&&value.qaSha===identity.qaSha&&Number.isSafeInteger(value.expiresAt)&&value.expiresAt>Date.now(),'REHEARSAL_READY_INVALID');
  atomicJson(join(dir,'ack.json'),{format:'dlkt-eurostat-rehearsal-ack-1',...identity});return true;
 },9000,budget,'REHEARSAL_READY_TIMEOUT');}finally{budget.dispose();}
}
async function extendedSelfTest(){
 selfTest();
 const identity={runId:'123',attempt:'1',qaSha:'a'.repeat(40)};
 const ready={format:'dlkt-eurostat-ready-1',...identity,a:EXPECTED_A,b:EXPECTED_B,expiresAt:30_001};
 validateReady(ready,identity,0);
 for(const patch of [{format:'dlkt-eurostat-rehearsal-ready-1'},{attempt:'2'},{qaSha:'b'.repeat(40)},{a:EXPECTED_B},{b:EXPECTED_A},{expiresAt:20_000}])assert.throws(()=>validateReady({...ready,...patch},identity,0),/READY_IDENTITY_OR_WINDOW_INVALID/);
 const counted=qaBudget(1000,2);try{counted.take();counted.take();assert.equal(counted.count,2);assert.throws(()=>counted.take(),/REQUEST_LIMIT/);assert.equal(counted.count,2);}finally{counted.dispose();}
 let expired=false;const bounded=qaBudget(250,1,()=>{expired=true;});
 try{assert.equal(Number.isInteger(bounded.timeout(10_000)),true);assert.throws(()=>bounded.shorten(bounded.deadline+1),/BUDGET_EXTENSION_FORBIDDEN/);await assert.rejects(qaPause(1000,bounded.signal),/QA_ABORTED/);assert.equal(expired,true);assert.equal(bounded.cause,'QA_DEADLINE');}finally{bounded.dispose();}
 const body=Buffer.from('{"cards":[]}'),ack='v1.'+DIGEST;
 assert.equal(bodyTag(body,'v1'),'"'+createHash('sha256').update(body).digest('hex')+'"');
 assert.notEqual(bodyTag(body,ack),bodyTag(body,'v1'));assert.notEqual(bodyTag(Buffer.from('{"cards":[1]}'),ack),bodyTag(body,ack));

 const ackA='v1.'+DIGEST,readyAt=20;
 const bytes=Buffer.from('{"cards":[],"generatedAt":"2026-12-02T00:08:55.000Z"}');
 const row=(ack,status,started,patch={})=>({started,status,wireStatus:status,waitExtra:true,finished:true,failed:false,strict:true,headers:{[ADMISSION_HEADER]:ack,etag:bodyTag(bytes,ack),age:'0'},requestTag:status===304?bodyTag(bytes,ack):null,bytes:status===200?bytes:null,bodyUnavailable:status===304,...patch});
 const inspect=(items,priorFailure=null)=>inspectStrictApiRows(items,{ackA,readyAt,priorFailure});
 const goodB=row('v1',200,40);
 assert.deepEqual(inspect([goodB]),{failure:null,pending:0,verified:1});
 const broken=[
  [row(ackA,200,10,{failed:true}),'API_FAILED_AFTER_READY'],
  [row(ackA,500,30),'API_HTTP_FAILED_AFTER_READY'],
  [row(ackA,200,30,{headers:{etag:bodyTag(bytes,ackA)}}),'API_ADMISSION_INVALID_AFTER_READY'],
  [row(ackA,200,30,{headers:{[ADMISSION_HEADER]:'v1.'+'f'.repeat(64),etag:bodyTag(bytes,ackA)}}),'API_ADMISSION_INVALID_AFTER_READY'],
  [row(ackA,200,30,{headers:{[ADMISSION_HEADER]:ackA,etag:'"abc"'}}),'API_ETAG_INVALID_AFTER_READY'],
  [row(ackA,200,30,{headers:{[ADMISSION_HEADER]:ackA,etag:'"'+'0'.repeat(64)+'"'}}),'ETAG_BODY_BINDING_FAILED'],
  [row(ackA,200,30,{bytes:Buffer.from('{')}),'API_BODY_INVALID'],
  [row(ackA,200,30,{bytes:null,bodyUnavailable:true}),'API_BODY_UNAVAILABLE_AFTER_READY'],
  [row(ackA,200,30,{bytes:Buffer.from('{"cards":[],"generatedAt":"invalid"}')}),'API_SNAPSHOT_INVALID'],
  [row(ackA,200,30,{headers:{[ADMISSION_HEADER]:ackA,etag:bodyTag(bytes,ackA),age:'11'}}),'API_ADMISSION_AGE_INVALID_AFTER_READY'],
 ];
 for(const [bad,code] of broken){
  const failed=inspect([bad]);assert.equal(failed.failure,code);
  const recovered=inspect([goodB],failed.failure);assert.equal(recovered.failure,code,'a later successful B response never clears a failure');
 }
 const a200=row(ackA,200,10,{strict:false}),a304=row(ackA,304,30);
 assert.deepEqual(inspect([a200,a304]),{failure:null,pending:0,verified:1});
 assert.equal(inspect([a304]).failure,'API_304_WITHOUT_VERIFIED_200');
 assert.equal(inspect([a200,{...a304,requestTag:null}]).failure,'CONDITIONAL_TAG_MISMATCH');
 const b200=row('v1',200,25,{strict:false}),b304=row('v1',304,35);
 assert.deepEqual(inspect([b200,b304]),{failure:null,pending:0,verified:1});
 assert.equal(inspect([{...b200,started:10},b304]).failure,'API_304_WITHOUT_VERIFIED_200','B body proof before readiness cannot attest withdrawal');
 assert.equal(inspect([a200,b304]).failure,'API_304_WITHOUT_VERIFIED_200','A body cannot authorize B304');
 const unfinished=row(ackA,200,5,{finished:false,bytes:null,bodyUnavailable:false});
 const waiting=inspect([unfinished]);assert.deepEqual(waiting,{failure:null,pending:1,verified:0});
 assert.throws(()=>requireThat(waiting.pending===0,'API_EVIDENCE_INCOMPLETE'),/API_EVIDENCE_INCOMPLETE/);
 assert.equal(inspect([{...unfinished,failed:true}]).failure,'API_FAILED_AFTER_READY','a request started before readiness still fails the strict interval');
 const pendingProof={...a200,bytes:null,bodyUnavailable:false};
 assert.deepEqual(inspect([pendingProof,a304]),{failure:null,pending:1,verified:0});
 assert.deepEqual(inspect([{...pendingProof,bytes},a304]),{failure:null,pending:0,verified:1});
 assert.equal(unresolvedApiEvidence(unfinished),true);assert.equal(unresolvedApiEvidence(pendingProof),true);
 assert.equal(unresolvedApiEvidence(a200),false);assert.equal(unresolvedApiEvidence({...unfinished,failed:true}),false);

 console.log(JSON.stringify({format:'dlkt-eurostat-orchestration-self-test-1',status:'PASS',network:'NOT_USED',oidc:'NOT_REQUESTED',hosted:'NOT_RUN'}));
}
function selfTest() {
  const token = 'fixture.header.signature', request = {url:ORIGIN+'/api/iceo',method:'GET',headers:{accept:'application/json'}};
  let checks = 0;
  const check = fn => { fn(); checks++; };
  check(() => assert.deepEqual(requestPlan(request,token).headers.at(-1),{name:AUTH_HEADER,value:token}));
  check(() => assert.ok(requestPlan({...request,method:'HEAD'},token).headers));
  for (const url of ['http://'+new URL(ORIGIN).hostname,ORIGIN+'.evil.invalid/',ORIGIN.replace('https://','https://user:pass@'),
    ORIGIN.replace('.vercel.app','.vercel.app:444'),'https://example.org/redirect','not a URL']) {
    check(() => assert.ok(requestPlan({...request,url},token).deny));
  }
  for (const method of ['POST','PUT','PATCH','DELETE','CONNECT'])
    check(() => assert.equal(requestPlan({...request,method},token).deny,'MUTATING_METHOD'));
  check(() => assert.equal(requestPlan({...request,url:'https://example.org/',redirectedRequestId:'old'},token).deny,'OUTSIDE_ORIGIN'));
  check(() => assert.equal(requestPlan({...request,url:ORIGIN+'/?token='+token},token).deny,'TOKEN_IN_URL'));
  check(() => assert.equal(requestPlan({...request,headers:{cookie:'session=fixture'}},token).deny,'UNEXPECTED_CREDENTIAL'));
  check(() => assert.equal(requestPlan({...request,headers:{accept:token}},token).deny,'TOKEN_IN_OTHER_HEADER'));
  check(() => assert.equal(requestPlan({...request,headers:{accept:'a\r\nb'}},token).deny,'INVALID_HEADER'));
  check(() => assert.equal(requestPlan({...request,headers:{[AUTH_HEADER]:'old'}},token).headers.filter(h => h.name===AUTH_HEADER).length,1));
  check(() => assert.deepEqual(publicHeaders({'set-cookie':'secret',authorization:'secret',etag:token},token),{}));
  check(() => assert.deepEqual(publicHeaders({ETag:'"abc"',[ADMISSION_HEADER]:'v1.'+DIGEST},token),
    {etag:'"abc"',[ADMISSION_HEADER]:'v1.'+DIGEST}));
  check(() => assert.equal(JSON.parse(safeReport({nested:{value:token}},token)).nested.value,'[REDACTED]'));
  check(() => assert.equal(strongEtag('"'+DIGEST+'"'),true));
  for (const etag of [DIGEST,'"abc"','W/"'+DIGEST+'"','"'+DIGEST.toUpperCase()+'"',null])
    check(() => assert.equal(strongEtag(etag),false));
  const now = Date.parse(EXPECTED.reviewedAt)+1000;
  check(() => validateConfig(EXPECTED,now));
  check(() => assert.throws(() => validateConfig({...EXPECTED,origin:'https://example.org'},now),/CONFIG_IDENTITY_MISMATCH/));
  check(() => assert.throws(() => validateConfig(EXPECTED,Date.parse(EXPECTED.reviewBy)),/REVIEW_WINDOW_TOO_SHORT/));
  const receipt = {format:'dlkt-info-public-build-1',product:'dlkt-info',...EXPECTED,runtimeVerification:'not-attested-by-receipt'};
  check(() => validateReceipt(receipt));
  check(() => assert.throws(() => validateReceipt({...receipt,gitCommitSha:'d66db1662b5858ffb7fdd4504d81a1dc1cacb181'}),/RELEASE_IDENTITY_MISMATCH/));
  check(() => assert.throws(() => validateEnvironment({}),/HOSTED_ACCESS_NOT_AUTHORIZED/));
  const env = {DLKT_PROTECTED_QA_AUTHORIZED:'1',GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:REPO,
    GITHUB_REPOSITORY_ID:'1466510122',GITHUB_REF:REF,GITHUB_WORKFLOW:WORKFLOW,
    GITHUB_WORKFLOW_REF:WORKFLOW_REF,GITHUB_EVENT_NAME:'push',GITHUB_SHA:'a'.repeat(40)};
  check(() => validateEnvironment(env));
  for (const patch of [{GITHUB_REPOSITORY:'attacker/repo'},{GITHUB_REPOSITORY_ID:'1'},
    {GITHUB_REF:'refs/heads/main'},{GITHUB_WORKFLOW:'other'},{GITHUB_WORKFLOW_REF:'other'},
    {GITHUB_EVENT_NAME:'pull_request'},{GITHUB_SHA:'invalid'}])
    check(() => assert.throws(() => validateEnvironment({...env,...patch}),/HOSTED_WORKLOAD_MISMATCH/));
  const claims = {iss:'https://token.actions.githubusercontent.com',aud:AUDIENCE,sub:ALLOWED_SUBJECTS[0],repository:REPO,
    repository_id:'1466510122',repository_owner_id:'258917096',ref:REF,event_name:'push',
    workflow_ref:WORKFLOW_REF,workflow_sha:env.GITHUB_SHA,sha:env.GITHUB_SHA,exp:(now+180_000)/1000};
  check(() => assert.equal(validateTokenClaims(claims,env,now),(now+180_000)));
  check(() => assert.equal(validateTokenClaims({...claims,sub:ALLOWED_SUBJECTS[1]},env,now),(now+180_000)));
  for (const patch of [{sub:undefined},{sub:'repo:attacker/repo:ref:'+REF},{sub:'custom-subject'},
    {sub:ALLOWED_SUBJECTS[0]+':extra'},{sub:ALLOWED_SUBJECTS[0].replace(REF,'refs/heads/main')},
    {sha:'b'.repeat(40)},{workflow_sha:'b'.repeat(40)},{ref:'refs/heads/main'},
    {aud:'https://example.org'},{aud:[AUDIENCE,'https://example.org']},{repository_id:'1'}])
    check(() => assert.throws(() => validateTokenClaims({...claims,...patch},env,now),/OIDC_WORKLOAD_MISMATCH/));
  for (const exp of [now/1000,(now+60_000)/1000,NaN])
    check(() => assert.throws(() => validateTokenClaims({...claims,exp},env,now),/OIDC_WINDOW_TOO_SHORT/));
  check(() => assert.equal(hasCompleteCredit(EXPECTED_CREDIT,EXPECTED_CREDIT),true));
  check(() => assert.equal(hasCompleteCredit('Publisher · '+EXPECTED_CREDIT.replaceAll(' ','\n  ')+' · CC BY 4.0',EXPECTED_CREDIT),true));
  for (const credit of [
    'Source: Eurostat, Dataset isoc_ai_iaiu. Eurostat is not responsible for this adaptation.',
    EXPECTED_CREDIT.replace('© European Union, 2026. ',''),
    EXPECTED_CREDIT.replace('64% of 16-24-year-olds used AI in 2025, ',''),
    EXPECTED_CREDIT.replace('10 February 2026 ',''),
    EXPECTED_CREDIT.replace('(accessed 2 December 2026). ',''),
    EXPECTED_CREDIT.replace('and translations of DLKT text, ',''),
    EXPECTED_CREDIT.slice(0,-10), null
  ]) check(() => assert.equal(hasCompleteCredit(credit,EXPECTED_CREDIT),false));
  console.log(JSON.stringify({format:'dlkt-eurostat-transport-self-test-1',status:'PASS',checks,
    network:'NOT_USED',browser:'NOT_USED',hosted:'NOT_RUN',withdrawal:'NOT_RUN'}));
}
const mode=process.argv[2];
if(process.argv.length!==3||!['--self-test','--hosted','--await-ready','--rehearsal-worker','--rehearsal-ready'].includes(mode)){console.error('QA_MODE_REQUIRED');process.exitCode=1;}
else{try{if(mode==='--self-test')await extendedSelfTest();else if(mode==='--hosted')await hosted();else if(mode==='--await-ready')await awaitReady();else if(mode==='--rehearsal-worker')await rehearsalWorker();else await rehearsalReady();}catch(error){console.error(codeOf(error));process.exitCode=1;}}
