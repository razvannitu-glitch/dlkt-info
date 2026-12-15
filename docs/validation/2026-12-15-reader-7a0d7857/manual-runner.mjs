import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,openSync,closeSync,readdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root='/vercel/dlkt-info';
const destination='/tmp/dlkt-manual-reader-proof';
const expectedSha='7a0d7857c2a5ea5ae2044089f86233e870a2eeae';
const expectedManifest='1249d0fd47b5cee875d08a07c4a96b853d70e845d4e44606faebecb8eb366c29';
const expectedSource='0429e290d747ebd8691db70fe8073a8f1db64a802e29cff785e5b84e5c41ff59';
const deadline=Date.now()+20*60*1000;
mkdirSync(destination,{recursive:true,mode:0o700});
const summary={version:'dlkt-manual-public-qa-1',execution:'vercel-sandbox-manual',sessionId:'sbx_dtTWWEqFiQIEAvmD3PeI1aPDTis1',observerSha:expectedSha,expectedManifest,expectedSource,startedAt:new Date().toISOString(),phases:[]};
const save=()=>writeFileSync(join(destination,'execution.json'),JSON.stringify(summary,null,2)+'\n',{mode:0o600});
function git(args){return execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();}
async function phase(name,args){
 const startedAt=new Date().toISOString(),remaining=deadline-Date.now();
 if(remaining<=0){const result={name,args,startedAt,finishedAt:startedAt,exitCode:null,timedOut:true,error:'MANUAL_QA_DEADLINE'};summary.phases.push(result);save();return result;}
 const fd=openSync(join(destination,name+'.log'),'w',0o600);
 const child=spawn(process.execPath,args,{cwd:root,detached:true,env:{...process.env,RUNNER_TEMP:destination,DLKT_CHROME_BIN:'/usr/bin/google-chrome',DLKT_QA_DEPLOYED_SHA:expectedSha},stdio:['ignore',fd,fd]});
 let timedOut=false,killTimer=null;
 const timeout=setTimeout(()=>{timedOut=true;try{process.kill(-child.pid,'SIGTERM');}catch{}killTimer=setTimeout(()=>{try{process.kill(-child.pid,'SIGKILL');}catch{}},3000);},remaining);
 const result=await new Promise(resolve=>{
  child.once('error',error=>resolve({exitCode:null,signal:null,error:error.message}));
  child.once('close',(exitCode,signal)=>resolve({exitCode,signal}));
 });
 clearTimeout(timeout);if(killTimer!==null)clearTimeout(killTimer);closeSync(fd);
 const receipt={name,args,startedAt,finishedAt:new Date().toISOString(),...result,timedOut};
 summary.phases.push(receipt);save();console.log(JSON.stringify({phase:name,...receipt}));return receipt;
}
try{
 assert.equal(git(['rev-parse','HEAD']),expectedSha,'MANUAL_OBSERVER_SHA');
 assert.equal(git(['status','--porcelain','--untracked-files=no']),'','MANUAL_DIRTY_CHECKOUT');
 execFileSync('git',['merge-base','--is-ancestor',expectedSha,'HEAD'],{cwd:root,stdio:'ignore'});
 const pin=JSON.parse(readFileSync(join(root,'SOURCE-PIN.json'),'utf8'));
 assert.equal(pin.sourceSha256,expectedSource,'MANUAL_SOURCE_PIN');
 const {verifySource}=await import(pathToFileURL(join(root,'lib/source-integrity.mjs')).href);
 verifySource(join(root,'source'),pin);
 const {readOfficialRelease,verifyProducerManifest}=await import(pathToFileURL(join(root,'scripts/qa-live-reader.mjs')).href);
 const before=await readOfficialRelease(expectedSha);
 assert.equal(before.manifestSha256,expectedManifest,'MANUAL_MANIFEST');
 verifyProducerManifest(before,readFileSync(join(root,'source/RELEASE-0.9.46.json')));
 summary.releaseBefore=before;summary.node=process.version;
 summary.chrome=execFileSync('/usr/bin/google-chrome',['--version'],{encoding:'utf8'}).trim();
 summary.preflight={pass:true,exactCheckout:true,cleanTrackedFiles:true,pinVerified:true,ancestorVerified:true,publicManifestVerified:true};
 save();
 await phase('public-browser',['scripts/qa-live-reader.mjs']);
 await phase('anonymous-account-fixture',['--test','tests/anonymous-account-live.test.mjs']);
 await phase('anonymous-account-public',['scripts/verify-anonymous-account.mjs']);
 await phase('reading-languages',['scripts/qa-live-reader.mjs','--reading-languages','all','--city','683506']);
 const after=await readOfficialRelease(expectedSha);
 verifyProducerManifest(after,readFileSync(join(root,'source/RELEASE-0.9.46.json')));
 summary.releaseAfter=after;
 summary.pass=summary.phases.length===4&&summary.phases.every(p=>p.exitCode===0&&!p.timedOut);
}catch(error){summary.pass=false;summary.error=error instanceof Error?error.message:String(error);}
finally{
 summary.finishedAt=new Date().toISOString();
 const artifacts=[];
 function walk(dir,prefix=''){for(const file of readdirSync(dir)){const absolute=join(dir,file),relative=prefix+file,info=statSync(absolute);if(info.isDirectory()){if(file!=='dlkt-newsroom-inputs'&&!file.startsWith('dlkt-live-browser-'))walk(absolute,relative+'/');}else if(file!=='execution.json'){const bytes=readFileSync(absolute);artifacts.push({path:relative,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}}}
 walk(destination);summary.artifacts=artifacts;save();console.log('DLKT_MANUAL_PUBLIC_QA '+JSON.stringify(summary));process.exitCode=summary.pass?0:1;
}
