import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const ORIGIN = 'https://www.dlkt.info';
const HOST = '127.0.0.1';
const MAX_WAIT_MS = 18_000;
const VIEWPORTS = Object.freeze([
  {label:'mobile-small',width:320,height:750,mobile:true},
  {label:'mobile',width:390,height:844,mobile:true},
  {label:'tablet',width:768,height:1024,mobile:false},
  {label:'desktop',width:1440,height:900,mobile:false},
]);
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));

function rpcClient(ws) {
  let serial=0;
  const pending=new Map();
  ws.addEventListener('message',event=>{
    let payload;try{payload=JSON.parse(String(event.data));}catch{return;}
    const task=pending.get(payload.id);if(!task)return;
    pending.delete(payload.id);clearTimeout(task.timer);
    if(payload.error)task.reject(Error('LIVE_CDP_COMMAND_FAILED'));
    else task.resolve(payload.result??{});
  });
  ws.addEventListener('close',()=>{
    for(const task of pending.values()){clearTimeout(task.timer);task.reject(Error('LIVE_CDP_DISCONNECTED'));}
    pending.clear();
  });
  return (method,params={})=>new Promise((resolve,reject)=>{
    const id=++serial;
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('LIVE_CDP_TIMEOUT'));},10_000);
    pending.set(id,{resolve,reject,timer});
    ws.send(JSON.stringify({id,method,params}));
  });
}

async function connectChrome(port) {
  let targets;
  for(let i=0;i<45;i++){
    try {
      const res=await fetch('http://'+HOST+':'+port+'/json/list',{signal:AbortSignal.timeout(1000)});
      if(res.ok){targets=await res.json();break;}
    }catch{/* Chrome may still be starting. */}
    await pause(150);
  }
  const page=Array.isArray(targets)?targets.find(x=>x.type==='page'&&typeof x.webSocketDebuggerUrl==='string'):null;
  if(!page)throw Error('LIVE_BROWSER_TARGET_MISSING');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await Promise.race([
    new Promise((resolve,reject)=>{
      ws.addEventListener('open',resolve,{once:true});
      ws.addEventListener('error',()=>reject(Error('LIVE_BROWSER_SOCKET_FAILED')),{once:true});
    }),
    pause(6000).then(()=>{throw Error('LIVE_BROWSER_SOCKET_TIMEOUT');}),
  ]);
  return ws;
}
async function evaluate(call,expression) {
  const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails) {
    const firstLine=String(result.exceptionDetails.exception?.description??result.exceptionDetails.text??'unknown')
      .split('\\n')[0].slice(0,160);
    throw Error('LIVE_BROWSER_EVALUATION_FAILED: '+firstLine);
  }
  if(!result.result||!Object.hasOwn(result.result,'value'))
    throw Error('LIVE_BROWSER_EVALUATION_NO_VALUE: '+String(result.result?.type??'missing'));
  return result.result.value;
}

function browserProbe() {
  const get=id=>document.getElementById(id);
  const visible=n=>Boolean(n)&&!n.hidden&&getComputedStyle(n).display!=='none'
    &&n.getBoundingClientRect().width>0;
  const cards=[...document.querySelectorAll('#discovery-cards article')];
  const anchors=cards.flatMap(node=>[...node.querySelectorAll('a.source-link[href]')]);
  const sourceLinks=anchors.filter(anchor=>{
    try {
      const url=new URL(anchor.href);
      return url.protocol==='https:'&&url.hostname!==location.hostname;
    }catch{return false;}
  });
  const brand=document.querySelector('.brand-header');
  const menu=get('header-menu');
  return {
    ready:document.readyState,
    main:document.querySelectorAll('main').length,
    header:visible(document.querySelector('.site-header')),
    brand:visible(brand),
    brandRight:Math.ceil(brand?.getBoundingClientRect().right??0),
    menu:visible(menu),
    scrollWidth:Math.ceil(document.documentElement?.scrollWidth??0),
    innerWidth,
    cards:cards.length,
    sourceLinks:sourceLinks.length,
    editionState:get('discovery-cards')?.dataset.editionState??null,
    busy:get('discovery-cards')?.getAttribute('aria-busy')??null,
    loadingState:get('discovery')?.dataset.loading??null,
    skipTarget:Boolean(get('briefing')),
    title:document.title==='DLKT INFO — Daily Life. Key Things.',
  };
}
const PROBE='('+browserProbe.toString()+')()';
async function waitForEdition(call){
  const deadline=Date.now()+MAX_WAIT_MS;
  let last;
  while(Date.now()<deadline){
    last=await evaluate(call,PROBE);
    if(last.ready==='complete'&&last.cards>0&&last.sourceLinks>0&&last.busy==='false')break;
    await pause(300);
  }
  return last;
}

/** One anonymous read of the delivered finite edition; never follows article/source URLs. */
async function inspectPublicFiniteEdition(countryCode=null){
  assert.ok(countryCode===null||typeof countryCode==='string'&&/^[A-Z]{2}$/u.test(countryCode));
  const url=ORIGIN+'/api/news-page?lang=ro&category=all&period=recent&sourceScope=all&selection=nf'+(countryCode===null?'':'&country='+countryCode);
  const limit=1_572_864,checkedAt=new Date().toISOString();
  let requests=0,httpStatus=null,responseBytes=0,stage='transport',response=null;
  const check=(condition,code)=>{if(!condition)throw Error(code);};
  try{
    requests++;
    response=await fetch(url,{
      method:'GET',credentials:'omit',cache:'no-store',redirect:'error',
      headers:{Accept:'application/json'},signal:AbortSignal.timeout(12_000),
    });
    httpStatus=response.status;
    if(response.status!==200){
      await response.body?.cancel();
      throw Error('LIVE_NF_HTTP_STATUS');
    }
    stage='response';
    check(/^application\/json(?:\s*;|$)/iu.test(response.headers.get('content-type')??''),'LIVE_NF_CONTENT_TYPE');
    const declared=response.headers.get('content-length');
    check(declared===null||/^\d+$/u.test(declared)&&Number(declared)<=limit,'LIVE_NF_RESPONSE_LIMIT');
    const reader=response.body?.getReader();check(reader!==undefined,'LIVE_NF_RESPONSE_MISSING');
    const chunks=[];
    try{
      for(;;){
        const part=await reader.read();if(part.done)break;
        responseBytes+=part.value.byteLength;
        check(responseBytes<=limit,'LIVE_NF_RESPONSE_LIMIT');chunks.push(part.value);
      }
    }catch(error){
      try{await reader.cancel();}catch{/* Preserve the bounded-read failure. */}
      throw error;
    }finally{reader.releaseLock();}
    const originalBytes=Buffer.concat(chunks,responseBytes);
    const page=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(originalBytes));
    stage='contract';
    // These are the committed generated pure browser contracts from the exact tested checkout.
    // No browser profile, environment credential, remote module or package install is consulted.
    const {validNewsPage,newsSelectionIdentity,NEWS_MAX_RESPONSE_BYTES}=await import('../source/public/news-page-contracts.js');
    check(typeof validNewsPage==='function'&&typeof newsSelectionIdentity==='function'&&NEWS_MAX_RESPONSE_BYTES===limit,'LIVE_NF_CONTRACT_UNAVAILABLE');
    stage='validation';
    check(page!==null&&typeof page==='object'&&page.selection==='nf','LIVE_NF_SELECTION_NOT_DEPLOYED');
    check(page.language==='ro'&&page.sourceScope==='all'&&page.cityId===null&&page.countryCode===countryCode
      &&page.filter==='all'&&page.period==='recent'&&page.day===null,'LIVE_NF_CONTEXT_MISMATCH');
    const serialized=JSON.stringify(page);
    check(validNewsPage(page,Date.now()),'LIVE_NF_PAGE_INVALID');
    check(page.total>0&&page.items.length===page.total&&page.filteredTotal===page.total&&page.nextCursor===null,'LIVE_NF_INCOMPLETE_EDITION');
    const used={category:new Set(),topic:new Set(),publisher:new Set(),story:new Set()};
    const identities=page.items.map(item=>{
      const identity=newsSelectionIdentity(item,item.story?.key??item.key);
      check(identity!==null,'LIVE_NF_IDENTITY_MISSING');
      for(const field of ['category','topic','publisher','story']){
        check(!used[field].has(identity[field]),'LIVE_NF_REPEATED_'+field.toUpperCase());
        used[field].add(identity[field]);
      }
      // Public provenance stays attached to its original; no title, excerpt or source URL is rewritten.
      return {id:item.card.id,story:identity.story,category:identity.category,topic:identity.topic,
        publisher:identity.publisher,originalPublisher:item.card.publisher,originalUrl:item.card.sourceUrl,
        originalRevision:item.kind==='global'?item.card.contentHash:item.card.news.documentHash,
        originalPublishedAt:item.kind==='global'?item.card.date:item.card.news.publishedAt,
        originalSources:item.story?.sourceTotal??1};
    });
    check(JSON.stringify(page)===serialized,'LIVE_NF_ORIGINAL_MUTATION');
    check(Object.values(page.counts).reduce((sum,count)=>sum+count,0)===page.total,'LIVE_NF_COUNT_MISMATCH');
    return {version:'dlkt-info-live-nf-1',status:'LIVE_NF_PASS',checkedAt,request:{url,method:'GET',credentials:'omit',redirect:'error',requests},
      httpStatus,responseBytes,selection:page.selection,epoch:page.epoch,revision:page.revision,
      generatedAt:page.generatedAt,startedAt:page.startedAt,expiresAt:page.expiresAt,
      selectedStories:page.total,originalSources:page.articleTotal,counts:page.counts,coverage:page.coverage,
      distinct:{categories:used.category.size,topics:used.topic.size,publishers:used.publisher.size,stories:used.story.size},
      responseUnchangedByValidation:true,identities};
  }catch(error){
    try{await response?.body?.cancel();}catch{/* The body may already be consumed or cancelled. */}
    const reason=error instanceof Error&&/^LIVE_NF_[A-Z_]+$/u.test(error.message)?error.message
      :stage==='contract'?'LIVE_NF_CONTRACT_UNAVAILABLE':stage==='transport'?'LIVE_NF_TRANSPORT_FAILED':'LIVE_NF_RESPONSE_INVALID';
    return {version:'dlkt-info-live-nf-1',status:'LIVE_NF_BLOCKED',checkedAt,
      request:{url,method:'GET',credentials:'omit',redirect:'error',requests},httpStatus,responseBytes,reason};
  }
}


/** At most one cookie-free IP hint and two finite-edition reads. No raw IP, cookie or private identity is recorded. */
async function inspectPublicCountryContext(){
 const checkedAt=new Date().toISOString(),hintUrl=ORIGIN+'/api/places?hint=1';
 let hint={status:'unavailable',countryCode:null,cityId:null},response=null;
 try{
  response=await fetch(hintUrl,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{Accept:'application/json'},signal:AbortSignal.timeout(12_000)});
  assert.equal(response.status,200,'LIVE_COUNTRY_HINT_HTTP_STATUS');
  assert.match(response.headers.get('content-type')??'',/^application\/json(?:\s*;|$)/iu);
  const reader=response.body?.getReader();assert.ok(reader,'LIVE_COUNTRY_HINT_BODY_MISSING');
  const chunks=[];let bytes=0;
  try{
   for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;assert.ok(bytes<=16384,'LIVE_COUNTRY_HINT_TOO_LARGE');chunks.push(part.value);}
  }catch(error){try{await reader.cancel();}catch{}throw error;}finally{reader.releaseLock();}
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,bytes)));
  const {validCity}=await import('../source/public/local-contracts.js');
  assert.ok(value!==null&&typeof value==='object'&&value.estimated===true
   &&(value.countryCode===null||typeof value.countryCode==='string'&&/^[A-Z]{2}$/u.test(value.countryCode))
   &&(value.city===null||validCity(value.city)),'LIVE_COUNTRY_HINT_INVALID');
  if(value.city!==null)assert.equal(value.city.countryCode,value.countryCode,'LIVE_COUNTRY_HINT_CONFLICT');
  hint={status:value.countryCode===null?'unresolved':'observed',countryCode:value.countryCode,cityId:value.city?.id??null,
   scope:'Approximate connection hint observed for this GitHub runner, not the end user location.'};
 }catch{
  try{await response?.body?.cancel();}catch{}
  return {version:'dlkt-info-live-country-1',status:'LIVE_COUNTRY_CONTEXT_BLOCKED',checkedAt,hint,reason:'LIVE_COUNTRY_HINT_UNAVAILABLE'};
 }
 const explicit=await inspectPublicFiniteEdition('RO');
 const observed=hint.countryCode!==null&&hint.countryCode!=='RO'?await inspectPublicFiniteEdition(hint.countryCode):null;
 const reports=[explicit,...(observed?[observed]:[])];
 const passed=reports.every(result=>result.status==='LIVE_NF_PASS'&&result.coverage.local===0);
 return {version:'dlkt-info-live-country-1',status:passed?'LIVE_COUNTRY_CONTEXT_PASS':'LIVE_COUNTRY_CONTEXT_BLOCKED',
  checkedAt,hint,explicitCountry:explicit,observedCountry:observed,
  scope:'Anonymous delivered country-only news contexts, retaining original NF identity. No synthetic city, precise IP accuracy or worldwide local source coverage is claimed.'};
}

async function main(){
  assert.equal(typeof WebSocket,'function','Node 22 WebSocket required');
  const bin=process.env.DLKT_CHROME_BIN??'/usr/bin/google-chrome';
  if(!existsSync(bin))throw Error('LIVE_BROWSER_CHROME_MISSING');
  const profile=mkdtempSync(join(process.env.RUNNER_TEMP??tmpdir(),'dlkt-live-browser-'));
  const destination=join(process.env.RUNNER_TEMP??profile,'dlkt-live-reader');
  mkdirSync(destination,{recursive:true});
  let chrome=null,ws=null;
  const results=[];
  try{
    const finiteEdition=await inspectPublicFiniteEdition();
    const countryContext=await inspectPublicCountryContext();
    writeFileSync(join(destination,'finite-edition.json'),JSON.stringify(finiteEdition,null,2)+'\n',{mode:0o600});
    chrome=spawn(bin,[
      '--headless=new','--no-sandbox','--disable-dev-shm-usage',
      '--disable-background-networking','--disable-sync',
      '--no-first-run','--no-default-browser-check','--remote-debugging-port=0',
      '--remote-allow-origins=*','--user-data-dir='+profile,'about:blank',
    ],{stdio:'ignore'});
    let port=null;
    for(let i=0;i<240;i++){
      if(chrome.exitCode!==null)throw Error('LIVE_BROWSER_EXITED');
      const f=join(profile,'DevToolsActivePort');
      if(existsSync(f)){
        const value=Number(readFileSync(f,'utf8').split('\n')[0]);
        if(Number.isSafeInteger(value)&&value>0){port=value;break;}
      }
      await pause(100);
    }
    if(port===null)throw Error('LIVE_BROWSER_PORT_TIMEOUT');
    ws=await connectChrome(port);
    const cdp=rpcClient(ws);
    await cdp('Page.enable');await cdp('Runtime.enable');
    let mutatingFirstPartyRequests=0;
    ws.addEventListener('message',event=>{
      let eventData;try{eventData=JSON.parse(String(event.data));}catch{return;}
      const request=eventData.method==='Network.requestWillBeSent'?eventData.params?.request:null;
      if(request&&typeof request.url==='string'&&request.url.startsWith(ORIGIN+'/api/')
        &&['POST','PUT','PATCH','DELETE'].includes(request.method))mutatingFirstPartyRequests++;
    });
    await cdp('Network.enable');
    for(const view of VIEWPORTS){
      const failures=[];
      await cdp('Emulation.setDeviceMetricsOverride',{
        width:view.width,height:view.height,deviceScaleFactor:1,mobile:view.mobile,scale:1,
      });
      await cdp('Page.navigate',{url:ORIGIN+'/'});
      const state=await waitForEdition(cdp);
      if(state.main!==1)failures.push('missing-main');
      if(!state.header||!state.brand||!state.title)failures.push('brand-or-header');
      if(!state.skipTarget)failures.push('skip-target');
      if(state.scrollWidth>view.width+2)failures.push('horizontal-overflow');
      if(state.brandRight>view.width+2)failures.push('brand-overflow');
      if(state.cards===0||state.sourceLinks===0||state.busy!=='false')
        failures.push('published-cards-unavailable');
      if(view.mobile){
        if(!state.menu)failures.push('mobile-menu-hidden');
        else{
          await cdp('Runtime.evaluate',{expression:"document.getElementById('header-menu').click()",returnByValue:true});
          if(await evaluate(cdp,"document.getElementById('header-menu').getAttribute('aria-expanded')")!=='true')
            failures.push('mobile-menu-open');
          await cdp('Runtime.evaluate',{expression:"document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))",returnByValue:true});
          if(await evaluate(cdp,"document.getElementById('header-menu').getAttribute('aria-expanded')")!=='false')
            failures.push('mobile-menu-escape');
        }
      }
      const image=await cdp('Page.captureScreenshot',{
        format:'png',fromSurface:true,captureBeyondViewport:false,
      });
      const name='live-'+view.label+'-'+view.width+'.png';
      if(typeof image.data!=='string'||image.data.length<1000)failures.push('screenshot-missing');
      else writeFileSync(join(destination,name),Buffer.from(image.data,'base64'),{mode:0o600});
      results.push({
        viewport:view.width,documentWidth:state.scrollWidth,cards:state.cards,
        sourceLinks:state.sourceLinks,editionState:state.editionState,
        loadingState:state.loadingState,menuTested:view.mobile,
        screenshot:name,failures,
      });
    }
    const status=results.every(item=>item.failures.length===0)&&mutatingFirstPartyRequests===0&&finiteEdition.status==='LIVE_NF_PASS'&&countryContext.status==='LIVE_COUNTRY_CONTEXT_PASS'
      ?'LIVE_READER_PASS':'LIVE_READER_BLOCKED';
    const report={
      version:'dlkt-info-live-browser-smoke-1',status,origin:ORIGIN,
      anonymous:true,mutatingFirstPartyRequests,finiteEdition,countryContext,viewports:results,
      limitations:[
        'Anonymous public homepage only; no OTP, wallet, payments, precise geolocation or third-party article accuracy checked.',
        'Country probes use one real approximate connection hint for this GitHub runner and at most two cookie-free country-only edition requests. They do not establish the end user location or worldwide local source coverage.',
        'The additional NF API probe makes exactly one cookie-free public request. It checks the complete delivered selection and its original provenance; it does not fetch original articles or independently recompute full-corpus ranking or translation accuracy.',
        'Screenshots and browser DOM checks do not replace human visual review.',
      ],
    };
    writeFileSync(join(destination,'report.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
    console.log('DLKT_LIVE_BROWSER_QA '+JSON.stringify(report));
    if(status!=='LIVE_READER_PASS')process.exitCode=1;
  }finally{
    try{ws?.close();}catch{}
    if(chrome&&chrome.exitCode===null){
      try{chrome.kill('SIGTERM');await pause(400);if(chrome.exitCode===null)chrome.kill('SIGKILL');}catch{}
    }
    try{rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
    catch(error){if(!['ENOTEMPTY','EBUSY'].includes(error?.code))throw error;}
  }
}
await main();
