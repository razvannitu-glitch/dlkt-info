import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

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
const EXPECTED_CREDIT = "Source: Eurostat, 64% of 16-24-year-olds used AI in 2025, 10 February 2026 (accessed 30 November 2026). © European Union, 2026. Dataset isoc_ai_iaiu. Independent DLKT summary of the statistics and translations of DLKT text, not a translation of the original article. Eurostat is not responsible for this adaptation.";
const AUTH_HEADER = 'x-vercel-trusted-oidc-idp-token';
const ADMISSION_HEADER = 'x-dlkt-research-admissions';
const DIGEST = '8f9b6f6a5e16a8480b5032dacef03e24119ca6e24a9f96ec10c65d442362c1b8';
const EXPECTED = Object.freeze({
  origin: ORIGIN,
  gitCommitSha: '7947246f43d9755f6178b26dab3fe446dd06e13e',
  manifestSha256: 'e8cfde5807759daadf8f03e7aa21ae286a8e8ad6c83905501fefeb06a4c921d5',
  reviewedAt: '2026-11-30T15:18:55.000Z',
  reviewBy: '2026-12-01T15:18:55.000Z'
});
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
async function readReceipt(token) {
  const receipt = await boundedJson(await fetch(ORIGIN+'/release.json', {
    headers:{[AUTH_HEADER]:token}, redirect:'error', cache:'no-store',
    signal:AbortSignal.timeout(10_000)
  }));
  validateReceipt(receipt);
  return {gitCommitSha:receipt.gitCommitSha, manifestSha256:receipt.manifestSha256,
    runtimeVerification:receipt.runtimeVerification};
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
async function hosted() {
  const report = {format:'dlkt-eurostat-hosted-qa-1',status:'HOLD',candidate:EXPECTED,
    receiptBefore:null,receiptAfter:null,visibility:'UNVERIFIED',withdrawal:'UNVERIFIED',
    conditional304:'UNVERIFIED',etagBodyBinding:'UNVERIFIED',responses:[],blocked:{},failure:null};
  let chrome = null, ws = null, profile = null, secret = '';
  const output = join(process.env.RUNNER_TEMP ?? tmpdir(), 'dlkt-hosted-eurostat');
  try {
    validateConfig(EXPECTED, Date.now()); validateEnvironment(process.env);
    const token = await obtainToken(process.env); secret = token.value;
    report.receiptBefore = await readReceipt(token.value);
    const executable = ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync);
    requireThat(executable, 'CHROME_MISSING');
    profile = mkdtempSync(join(tmpdir(), 'dlkt-eurostat-'));
    let chromeFailed = false;
    chrome = spawn(executable, ['--headless=new','--no-sandbox','--disable-dev-shm-usage',
      '--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check',
      '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'], {stdio:'ignore'});
    chrome.on('error', () => { chromeFailed = true; });
    const port = await waitFor(async () => {
      requireThat(!chromeFailed && chrome.exitCode === null, 'CHROME_EXITED');
      const path = join(profile,'DevToolsActivePort');
      if (!existsSync(path)) return null;
      const value = Number(readFileSync(path,'utf8').split('\n')[0]);
      return Number.isInteger(value) && value>0 && value<65536 ? value : null;
    }, 24000);
    const targets = await boundedJson(await fetch('http://127.0.0.1:'+port+'/json/list',
      {signal:AbortSignal.timeout(3000)}));
    const target = Array.isArray(targets) ? targets.find(item => item.type === 'page') : null;
    requireThat(target?.webSocketDebuggerUrl?.startsWith('ws://127.0.0.1:'+port+'/devtools/page/'), 'CDP_TARGET_INVALID');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('CDP_CONNECT_TIMEOUT')), 5000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, {once:true});
      ws.addEventListener('error', () => { clearTimeout(timer); reject(Error('CDP_CONNECT_FAILED')); }, {once:true});
    });
    const cdp = rpcClient(ws), iceoRequests = new Set(), deadline = Date.now()+90_000;
    let requestCount = 0, transportFailure = null;
    ws.addEventListener('message', event => {
      let message; try { message = JSON.parse(String(event.data)); } catch { return; }
      const params = message.params ?? {};
      if (message.method === 'Fetch.requestPaused') {
        const bounded = ++requestCount <= 250 && Date.now()<deadline &&
          Date.now()<token.expiresAt-3000 && Date.now()<Date.parse(EXPECTED.reviewBy);
        const plan = bounded ? requestPlan(params.request,token.value) : {deny:'TRANSPORT_BOUND_EXCEEDED'};
        if (plan.deny) {
          report.blocked[plan.deny] = (report.blocked[plan.deny] ?? 0)+1;
          if (plan.deny !== 'OUTSIDE_ORIGIN') transportFailure = plan.deny;
        }
        const task = plan.deny
          ? cdp('Fetch.failRequest',{requestId:params.requestId,errorReason:'BlockedByClient'})
          : cdp('Fetch.continueRequest',{requestId:params.requestId,headers:plan.headers});
        task.catch(() => { transportFailure = 'CDP_TRANSPORT_FAILED'; });
      }
      if (message.method === 'Network.requestWillBeSent' && params.request?.url === ORIGIN+'/api/iceo')
        iceoRequests.add(params.requestId);
      const response = message.method === 'Network.responseReceived' ? params.response : null;
      if (response?.url === ORIGIN+'/api/iceo') iceoRequests.add(params.requestId);
      if (iceoRequests.has(params.requestId) &&
        (response || message.method === 'Network.responseReceivedExtraInfo') && report.responses.length<40) {
        report.responses.push({status:response?.status ?? params.statusCode,
          headers:publicHeaders(response?.headers ?? params.headers,token.value)});
      }
    });
    await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
    await cdp('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
    await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await cdp('Page.navigate',{url:ORIGIN+'/'});
    await waitFor(() => evaluate(cdp, 'Boolean(document.querySelector(\'#home-news-category option[value="13000000"]\'))'), 30_000);
    await evaluate(cdp, '(() => {const select=document.querySelector("#home-news-category");select.value="13000000";select.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
    const observation = await waitFor(() => evaluate(cdp,
      '('+observeEurostat.toString()+')('+hasCompleteCredit.toString()+','+JSON.stringify(EXPECTED_CREDIT)+')'), 45_000);
    requireThat(!transportFailure, transportFailure ?? 'TRANSPORT_FAILED');
    requireThat(observation.visible && observation.provenanceVisible && observation.disclosuresOpen &&
      observation.category === '13000000' && observation.originalDate && observation.credit &&
      observation.licence && observation.policy &&
      observation.source === 'https://ec.europa.eu/eurostat/web/products-eurostat-news/w/edn-20260210-1',
    'EUROSTAT_VISIBLE_PROVENANCE_FAILED');
    requireThat(report.responses.some(item => [200,304].includes(item.status) &&
      item.headers[ADMISSION_HEADER] === 'v1.'+DIGEST && strongEtag(item.headers.etag)),
    'BROWSER_ADMISSION_ETAG_UNVERIFIED');
    report.observation = observation; report.visibility = 'PASS';
    report.conditional304 = report.responses.some(item => item.status===304 &&
      item.headers[ADMISSION_HEADER] === 'v1.'+DIGEST && strongEtag(item.headers.etag)) ? 'OBSERVED' : 'UNVERIFIED';
    report.receiptAfter = await readReceipt(token.value);
    mkdirSync(output,{recursive:true});
    const screenshot = await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    writeFileSync(join(output,'eurostat.png'),Buffer.from(screenshot.data,'base64'));
    report.note = 'Visibility, acknowledgement and ETag syntax observed. ETag/body binding and real withdrawal remain unverified.';
  } catch (error) {
    report.status = 'FAIL'; report.failure = codeOf(error);
  } finally {
    try { ws?.close(); } catch { report.cleanupFailure = 'CDP_CLOSE_FAILED'; }
    try {
      await terminateChrome(chrome);
      if (profile) rmSync(profile,{recursive:true,force:true});
    } catch (error) {
      report.cleanupFailure = codeOf(error);
    }
    if (report.cleanupFailure) { report.status = 'FAIL'; report.failure ??= report.cleanupFailure; }
    try {
      mkdirSync(output,{recursive:true});
      writeFileSync(join(output,'report.json'),safeReport(report,secret)+'\n');
    } catch {
      report.status = 'FAIL'; report.failure ??= 'REPORT_WRITE_FAILED';
    }
    console.log(safeReport(report,secret));
  }
  process.exitCode = report.status === 'HOLD' ? 2 : 1;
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
    EXPECTED_CREDIT.replace('(accessed 30 November 2026). ',''),
    EXPECTED_CREDIT.replace('and translations of DLKT text, ',''),
    EXPECTED_CREDIT.slice(0,-10), null
  ]) check(() => assert.equal(hasCompleteCredit(credit,EXPECTED_CREDIT),false));
  console.log(JSON.stringify({format:'dlkt-eurostat-transport-self-test-1',status:'PASS',checks,
    network:'NOT_USED',browser:'NOT_USED',hosted:'NOT_RUN',withdrawal:'NOT_RUN'}));
}
const mode = process.argv[2];
if (process.argv.length !== 3 || !['--self-test','--hosted'].includes(mode)) {
  console.error('QA_MODE_REQUIRED'); process.exitCode = 1;
} else {
  try { if (mode === '--self-test') selfTest(); else await hosted(); }
  catch (error) { console.error(codeOf(error)); process.exitCode = 1; }
}
