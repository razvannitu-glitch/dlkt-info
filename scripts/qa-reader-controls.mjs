import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LOCALES,MESSAGES} from '../source/public/i18n-catalog.js';

// Real production markup, styles and translation strings. Isolated layout
// exercise only: no API/provider calls, no user account or production data.
const publicDir=fileURLToPath(new URL('../source/public/',import.meta.url));
const documentHtml=readFileSync(join(publicDir,'iceo.html'),'utf8')
 .replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu,'')
 .replace(/<link rel="stylesheet" href="\/([a-z0-9._-]+\.css)">/giu,(_,file)=>'<style>'+readFileSync(join(publicDir,file),'utf8')+'</style>')
 .replace(/<link\b[^>]*>/giu,'');
const browser=process.env.DLKT_CHROME_BIN;
assert.ok(browser,'DLKT_CHROME_BIN must point to an installed browser');
assert.equal(LOCALES.length,30);
const profile=mkdtempSync(join(process.env.RUNNER_TEMP??tmpdir(),'dlkt-control-layout-'));
const server=createServer((req,res)=>{
 if(req.url!=='/'){res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"}).end(documentHtml);
});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let processChrome,socket,chromeError='';
function client(ws){
 let seq=0;const jobs=new Map();
 ws.addEventListener('message',event=>{
  const msg=JSON.parse(String(event.data)),job=jobs.get(msg.id);
  if(!job)return;jobs.delete(msg.id);clearTimeout(job.timer);
  if(msg.error)job.reject(Error('CDP '+msg.error.message));else job.resolve(msg.result??{});
 });
 ws.addEventListener('close',()=>{for(const {reject,timer} of jobs.values()){clearTimeout(timer);reject(Error('CDP closed'));}jobs.clear();});
 return(method,params={})=>new Promise((resolve,reject)=>{
  const id=++seq,timer=setTimeout(()=>{jobs.delete(id);reject(Error('CDP timeout '+method));},6000);
  jobs.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
 });
}
async function run(){
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const url='http://127.0.0.1:'+server.address().port+'/';
 processChrome=spawn(browser,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--remote-allow-origins=*','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
 processChrome.stderr.on('data',bytes=>{chromeError=(chromeError+bytes.toString()).slice(-1800);});
 processChrome.on('error',error=>{chromeError=error.message;});
 let port;
 for(let i=0;i<300;i++){if(processChrome.exitCode!==null)break;try{port=Number(readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);if(Number.isSafeInteger(port)&&port>0)break;}catch{}await pause(100);}
 assert.ok(port,'Chrome did not start (exit '+processChrome.exitCode+'): '+chromeError);
 const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(2000)})).json()).find(x=>x.type==='page');
 assert.ok(target?.webSocketDebuggerUrl);
 socket=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('CDP connection timeout')),5000);socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(Error('CDP connection error'));},{once:true});});
 const call=client(socket);
 const evaluate=async(expression)=>{
  const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;
 };
 await call('Page.enable');await call('Page.navigate',{url});
 for(let i=0;i<60;i++){if(await evaluate('document.readyState==="complete" && Boolean(document.getElementById("reader-primary-nav"))'))break;if(i===59)throw Error('Reader fixture did not load');await pause(100);}
 await evaluate(`(()=>{
  document.body.dataset.worldExplore='active';
  document.querySelector('#world-explore').hidden=false;
  document.querySelector('#header-menu').hidden=false;
  document.querySelector('#header-navigation').hidden=true;
  document.querySelector('#entry-today').removeAttribute('aria-current');
  document.querySelector('#world-nav').setAttribute('aria-current','page');
  document.querySelector('#world-nav').setAttribute('aria-expanded','true');
  return true;
 })()`);
 const results=[];
 for(const width of [320,360,390,430,520,768,1024,1440]){
  const mobile=width<=760;
  await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile});
  await call('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:mobile?5:1});
  for(const {code,direction} of LOCALES){
   const strings=Object.fromEntries(['navHome','navExplore','navSaved','navProfile','aroundWorld','menu'].map(key=>{
    const value=MESSAGES[code][key];assert.ok(value,code+':'+key);return[key,value];
   }));
   await evaluate(`(({code,direction,strings})=>{
    document.documentElement.lang=code;document.documentElement.dir=direction;
    for(const node of document.querySelectorAll('#reader-primary-nav [data-i18n],#world-everywhere'))node.textContent=strings[node.dataset.i18n];
    document.querySelector('#header-menu [data-menu-label]').textContent=strings.menu;
    return true;
   })(${JSON.stringify({code,direction,strings})})`);
   for(const theme of ['prism','night']){
    const measured=await evaluate(`(theme=>{
     document.documentElement.dataset.readerTheme=theme;
     const measure=selector=>[...document.querySelectorAll(selector)].filter(n=>n.getBoundingClientRect().width>0).map(n=>{
      const r=n.getBoundingClientRect(),css=getComputedStyle(n),label=n.querySelector('[data-i18n]')??n;
      const range=document.createRange();range.selectNodeContents(label);const t=range.getBoundingClientRect();
      return {width:r.width,height:r.height,left:r.left,right:r.right,background:css.backgroundColor,
       textFits:t.left>=r.left-1&&t.right<=r.right+1&&t.top>=r.top-1&&t.bottom<=r.bottom+1,
       text:n.textContent.trim()};
     });
     return {nav:measure('#reader-primary-nav .text-button'),dest:measure('.world-destinations button'),
      selected:measure('#world-nav,#world-everywhere'),viewport:innerWidth,barHeight:document.querySelector('#reader-primary-nav').getBoundingClientRect().height,
      bodyBottom:parseFloat(getComputedStyle(document.body).paddingBottom)};
    })(${JSON.stringify(theme)})`);
    const context=width+'px '+code+' '+direction+' '+theme;
    assert.equal(measured.viewport,width,context);
    for(const [name,controls,count] of [['navigation',measured.nav,4],['destinations',measured.dest,5]]){
     assert.equal(controls.length,count,context+' '+name);
     for(const axis of ['width','height'])assert.ok(Math.max(...controls.map(c=>c[axis]))-Math.min(...controls.map(c=>c[axis]))<=1,context+' unequal '+name+' '+axis+': '+JSON.stringify(controls));
     assert.ok(controls.every(c=>c.width>=43.5&&c.height>=43.5&&c.left>=-1&&c.right<=width+1&&c.textFits),context+' small or clipped '+name+': '+JSON.stringify(controls));
    }
    const selected=theme==='prism'?'rgb(255, 222, 33)':'rgb(246, 96, 97)';
    assert.equal(measured.selected.length,2,context+' active controls');
    assert.ok(measured.selected.every(c=>c.background===selected),context+' active color: '+JSON.stringify(measured.selected));
    if(mobile)assert.ok(measured.bodyBottom>=measured.barHeight-1,context+' nav hides reading end');
    results.push({width,code,direction,theme});
   }
  }
 }
 console.log(JSON.stringify({status:'passed',layouts:results.length,languages:LOCALES.length,widths:8,themes:2,scope:'offline real reader markup and CSS'}));
}
try{await run();}
finally{
 socket?.close();processChrome?.kill('SIGTERM');
 if(processChrome)await Promise.race([new Promise(resolve=>processChrome.once('exit',resolve)),pause(1500)]);
 server.close();rmSync(profile,{recursive:true,force:true});
}
