import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';

const root=resolve(process.argv[2]??'');
const HOST='127.0.0.1';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function freePort(){
 const listener=createServer();
 listener.listen(0,HOST);await once(listener,'listening');
 const address=listener.address();
 assert.ok(address&&typeof address!=='string');
 const port=address.port;await new Promise((ok,reject)=>listener.close(e=>e?reject(e):ok()));
 return port;
}

async function main(){
 assert.equal(process.platform,'darwin','native macOS required');
 // Reuse the exact already-reviewed fixture, without running the Chromium
 // launcher or editing tracked candidate files. The temporary module is
 // outside source/ and is removed even on an assertion failure.
 const original=readFileSync(join(root,'scripts','qa-browser.mjs'),'utf8');
 const ending=/\nawait run\(\);\s*$/u;
 assert.ok(ending.test(original));
 assert.equal((original.match(/\nawait run\(\);/gu)??[]).length,1);
 const exports='\nexport {newsFixture,localServer,personalProfileFixture,knowledgeDistributionFixture,audienceChoiceFixture,selectControlledEdition,readerProbe,expectedReader,assertReaderGeometry,assertGlanceControlGeometry,glanceDualUtilityProbe};\n';
 const temporary=join(root,'scripts','.dlkt-safari-'+randomUUID()+'.mjs');
 writeFileSync(temporary,original.replace(ending,exports),{flag:'wx',mode:0o600});
 let server=null,driver=null,session=null,driverUrl=null;
 async function webdriver(method,route,body){
  const res=await fetch(driverUrl+route,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(30000)});
  const result=await res.json();
  if(!res.ok||result?.value?.error)throw Error('DLKT_SAFARI_WEBDRIVER_'+res.status+'_'+String(result?.value?.error??'response').replace(/[^a-zA-Z0-9 _-]/gu,'').slice(0,80));
  assert.ok(Object.hasOwn(result,'value'),'W3C WebDriver response required');
  return result.value;
 }
 try{
  const qa=await import(pathToFileURL(temporary).href);
  const fixture=await qa.newsFixture();
  const personal=await qa.personalProfileFixture(fixture),knowledge=await qa.knowledgeDistributionFixture(),audience=await qa.audienceChoiceFixture();
  server=qa.localServer(fixture,personal,knowledge,audience);
  server.listen(0,HOST);await once(server,'listening');
  const binding=server.address();assert.ok(binding&&typeof binding!=='string');
  const origin='http://'+HOST+':'+binding.port;
  const port=await freePort();driverUrl='http://'+HOST+':'+port;
  driver=spawn('/usr/bin/safaridriver',['-p',String(port)],{stdio:'ignore'});
  let driverError=false;driver.on('error',()=>{driverError=true;});
  let ready=false;
  for(let i=0;i<80;i++){
   if(driverError||driver.exitCode!==null)throw Error('DLKT_NATIVE_SAFARI_DRIVER_EXITED');
   try{
    const response=await fetch(driverUrl+'/status',{redirect:'error',signal:AbortSignal.timeout(1000)});
    if(response.ok&&(await response.json()).value?.ready===true){ready=true;break;}
   }catch{/* bounded driver startup only */}
   await pause(250);
  }
  assert.ok(ready,'native Safari driver ready');
  const opened=await webdriver('POST','/session',{capabilities:{alwaysMatch:{browserName:'safari',pageLoadStrategy:'normal'}}});
  assert.equal(opened.capabilities?.browserName?.toLowerCase(),'safari');
  assert.match(opened.capabilities?.platformName??'',/mac/iu);
  assert.ok(typeof opened.capabilities?.browserVersion==='string'&&opened.capabilities.browserVersion.length>0);
  assert.match(opened.sessionId??'',/^[a-zA-Z0-9-]+$/u);session='/session/'+opened.sessionId;
  await webdriver('POST',session+'/timeouts',{script:15000,pageLoad:25000,implicit:0});
  if(opened.capabilities.setWindowRect===true)await webdriver('POST',session+'/window/rect',{width:1440,height:900,x:0,y:0});
  const evaluate=expression=>webdriver('POST',session+'/execute/sync',{script:'return ('+expression+');',args:[]});
  // The existing fixture helpers use a narrow Runtime.evaluate transport.
  // This adapter executes the same synchronous probes through native WebDriver.
  const call=async(method,params)=>{
   assert.equal(method,'Runtime.evaluate');
   const value=await evaluate(params.expression);
   return {result:{value}};
  };
  await webdriver('POST',session+'/url',{url:origin+'/'});
  await qa.selectControlledEdition(call,fixture);
  const state=()=>evaluate("(()=>{const root=document.querySelector('#discovery-cards');return {href:location.href,hash:location.hash,timeOrigin:performance.timeOrigin,navigation:performance.getEntriesByType('navigation')[0]?.type??null,ready:document.readyState,scroll:window.scrollY,locale:document.documentElement.lang,scope:root?.dataset.sourceScope??null,busy:root?.getAttribute('aria-busy')??null,news:root?.querySelectorAll('article[data-news-stream-key]:not([data-knowledge-id])').length??0,city:document.querySelector('#glance-city-label')?.textContent??null,localIds:[...document.querySelectorAll('#home-local-cards article[data-local-id]')].map(card=>card.dataset.localId),guardPresent:Boolean(document.querySelector('script[src=\"/entry-reload.js\"]')),width:innerWidth};})()");
  const populated=s=>s.ready==='complete'&&s.locale==='ro'&&s.scope==='all'&&s.busy==='false'&&s.news===fixture.storyCount&&s.city===fixture.city.name&&JSON.stringify(s.localIds)===JSON.stringify(fixture.localIds)&&s.guardPresent;
  const waitPopulated=async(previous=null)=>{
   let s;
   for(let i=0;i<100;i++){
    s=await state();
    if(populated(s)&&(previous===null||s.timeOrigin!==previous.timeOrigin))return s;
    await pause(150);
   }
   throw Error('DLKT_NATIVE_SAFARI_POPULATED_TIMEOUT');
  };
  const initial=await waitPopulated();
  assert.ok(initial.width>=768,'real native desktop viewport required');
  assert.equal(initial.hash,'');
  assert.ok(initial.href.startsWith(origin+'/'),'only loopback fixture');
  const measured=await evaluate('('+qa.readerProbe.toString()+')('+JSON.stringify(qa.expectedReader(fixture))+')');
  qa.assertReaderGeometry(measured,{width:initial.width},fixture);
  qa.assertGlanceControlGeometry(measured.controls,initial.width);
  const dual=await evaluate('('+qa.glanceDualUtilityProbe.toString()+')()');
  qa.assertGlanceControlGeometry(dual.controls,initial.width,{requireBoth:true});
  assert.equal(dual.utilityTextFits,true);
  assert.ok(dual.documentWidth<=initial.width+2);
  // Three real reloads from different reading positions. Never reset scroll
  // after the refresh; preserve the original ten-sample acceptance test.
  const cases=[
   {name:'middle',fraction:0.5},
   {name:'bottom',fraction:1},
   {name:'late-middle',fraction:0.75}
  ];
  const results=[];
  for(const item of cases){
   await evaluate('(()=>{window.scrollTo(0,Math.floor((document.documentElement.scrollHeight-innerHeight)*'+item.fraction+'));return true;})()');
   await pause(400);
   const before=await state();
   assert.ok(populated(before)&&before.scroll>100,'genuinely populated and scrolled document: '+item.name);
   await webdriver('POST',session+'/refresh',{});
   const after=await waitPopulated(before);
   console.log('DLKT_NATIVE_SAFARI_RELOAD_OBSERVATION '+JSON.stringify({case:item.name,before,after}));
   assert.equal(after.href,before.href);
   assert.equal(after.navigation,'reload','native refresh navigation');
   assert.ok(after.scroll<=1,'refresh starts at top without test-side reset');
   const observations=[];
   // Use one state snapshot at each observation. Extra diagnostics cannot
   // introduce a second asynchronous observation gap within the snapshot.
   for(let i=0;i<20;i++){
    await pause(150);
    const settled=await state();
    observations.push({sample:i+1,state:settled,populated:populated(settled),sameDocument:settled.timeOrigin===after.timeOrigin,sameURL:settled.href===before.href,top:settled.scroll<=1});
   }
   console.log('DLKT_NATIVE_SAFARI_SETTLEMENT '+JSON.stringify({case:item.name,observations}));
   assert.ok(observations.every(o=>o.populated&&o.sameDocument&&o.sameURL&&o.top),'refresh remains at top after content settles: '+item.name);
   results.push({case:item.name,beforeScroll:before.scroll,afterScroll:after.scroll,settledScroll:observations.at(-1).state.scroll,observations:observations.length,locale:after.locale,city:after.city,sourceScope:after.scope});
  }
  console.log('DLKT_NATIVE_SAFARI_PASS '+JSON.stringify({browser:'safari',version:opened.capabilities.browserVersion,platform:'macOS',scope:'native desktop Safari, loopback controlled data only; not iOS or hosted',width:initial.width,glanceHeight:measured.layout.glance.height,toolbarHeight:measured.layout.toolbar.height,dualUtilitiesFit:true,results}));
 }finally{
  try{if(session!==null)await webdriver('DELETE',session);}catch{/* ephemeral runner cleans up native driver */}
  if(driver&&driver.exitCode===null)driver.kill('SIGTERM');
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  unlinkSync(temporary);
 }
}
await main();
