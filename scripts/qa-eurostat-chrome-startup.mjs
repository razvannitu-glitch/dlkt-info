import {spawn,spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const report={format:'dlkt-eurostat-chrome-startup-1',status:'FAIL',phase:'CONFIG',
  target:'about:blank',oidc:'NOT_REQUESTED',protectedRequests:'NOT_REQUESTED',
  portWithinEightSeconds:false,portOpenedMs:null,targets:'NOT_RUN',websocket:'NOT_RUN',
  evaluation:'NOT_RUN',cleanup:'NOT_RUN',failure:null,stderr:''};
let chrome=null,ws=null,profile=null,stderr='';
function requireThat(value,code){if(!value)throw Error(code);}
function errorCode(error){return error instanceof Error&&/^[A-Z][A-Z0-9_]{2,80}$/.test(error.message)?error.message:'DIAGNOSTIC_UNEXPECTED_FAILURE';}
async function stop(child){
  if(!child)return;
  for(const signal of ['SIGTERM','SIGKILL']){
    if(child.exitCode!==null||child.signalCode!==null)return;
    const closed=await new Promise(resolve=>{
      const finish=value=>{clearTimeout(timer);child.removeListener('close',onClose);resolve(value);};
      const onClose=()=>finish(true),timer=setTimeout(()=>finish(false),1500);
      child.once('close',onClose);try{child.kill(signal);}catch{finish(child.exitCode!==null||child.signalCode!==null);}
    });
    if(closed)return;
  }
  throw Error('CHROME_CLEANUP_TIMEOUT');
}
try{
  requireThat(!process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,'UNEXPECTED_OIDC_PERMISSION');
  const executable=['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync);
  requireThat(executable,'CHROME_MISSING');
  report.executable=executable;report.realExecutable=realpathSync(executable);
  const version=spawnSync(executable,['--version'],{encoding:'utf8',timeout:3000,maxBuffer:4096});
  report.version=String(version.stdout??'').trim().slice(0,200);
  profile=mkdtempSync(join(tmpdir(),'dlkt-eurostat-'));
  report.phase='STARTUP';
  const started=Date.now();
  chrome=spawn(executable,['--headless=new','--no-sandbox','--disable-dev-shm-usage',
    '--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check',
    '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let spawnError=false;
  chrome.on('error',()=>{spawnError=true;});
  chrome.stderr.on('data',chunk=>{if(stderr.length<16384)stderr+=String(chunk).slice(0,16384-stderr.length);});
  let port=null;
  while(Date.now()-started<24000){
    requireThat(!spawnError,'CHROME_SPAWN_FAILED');
    if(chrome.exitCode!==null||chrome.signalCode!==null)break;
    const path=join(profile,'DevToolsActivePort');
    if(existsSync(path)){
      const value=Number(readFileSync(path,'utf8').split('\n')[0]);
      if(Number.isInteger(value)&&value>0&&value<65536){port=value;report.portOpenedMs=Date.now()-started;break;}
    }
    await delay(100);
  }
  report.portWithinEightSeconds=report.portOpenedMs!==null&&report.portOpenedMs<=8000;
  requireThat(port!==null,'CHROME_PORT_NOT_AVAILABLE');
  report.phase='TARGETS';
  const response=await fetch('http://127.0.0.1:'+port+'/json/list',{redirect:'error',signal:AbortSignal.timeout(3000)});
  requireThat(response.ok,'CDP_TARGET_HTTP_REJECTED');
  let body='',size=0;
  for await(const chunk of response.body){size+=chunk.length;requireThat(size<=65536,'CDP_TARGET_BODY_TOO_LARGE');body+=Buffer.from(chunk).toString('utf8');}
  const targets=JSON.parse(body),target=Array.isArray(targets)?targets.find(item=>item.type==='page'&&item.url==='about:blank'):null;
  requireThat(target?.webSocketDebuggerUrl?.startsWith('ws://127.0.0.1:'+port+'/devtools/page/'),'CDP_TARGET_INVALID');
  report.targets='PASS';report.phase='WEBSOCKET';
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('CDP_CONNECT_TIMEOUT')),5000);
    ws.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});
    ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('CDP_CONNECT_FAILED'));},{once:true});
  });
  report.websocket='PASS';report.phase='EVALUATION';
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('CDP_EVALUATION_TIMEOUT')),5000);
    ws.addEventListener('message',event=>{
      let value;try{value=JSON.parse(String(event.data));}catch{return;}
      if(value.id!==1)return;
      clearTimeout(timer);
      if(value.result?.result?.value===2)resolve();else reject(Error('CDP_EVALUATION_FAILED'));
    });
    ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:'1+1',returnByValue:true}}));
  });
  report.evaluation='PASS';report.status='PASS';report.phase='COMPLETE';
}catch(error){report.failure=errorCode(error);}
finally{
  report.processExitCode=chrome?.exitCode??null;report.processSignal=chrome?.signalCode??null;
  try{ws?.close();}catch{}
  try{await stop(chrome);if(profile)rmSync(profile,{recursive:true,force:true});report.cleanup='PASS';}
  catch(error){report.cleanup='FAIL';report.status='FAIL';report.cleanupFailure=errorCode(error);}
  report.stderr=stderr.replaceAll(profile??'UNSET_PROFILE','[PROFILE]')
    .replace(/ws:\/\/127\.0\.0\.1:\d+\/devtools\/[^\s]+/g,'[LOCAL_CDP]').slice(0,8192);
  console.log(JSON.stringify(report,null,2));
}
process.exitCode=report.status==='PASS'?0:1;
