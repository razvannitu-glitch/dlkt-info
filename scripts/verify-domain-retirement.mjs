import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Resolver} from 'node:dns/promises';

const RETIRED=['www.dlkt.ee','info.dlkt.ee'];
const PATHS=['/','/account','/api/account-session','/api/auth','/api/connections','/mat','/__dlkt-retired-probe__'];
const report={version:'dlkt-domain-retirement-readback-2',observedAt:new Date().toISOString(),commit:process.env.GITHUB_SHA??null,requests:[],dns:[],limits:{timeoutMs:10000,bodyBytes:32768,retries:0},limitations:['DNS records do not prove mailbox provisioning or message delivery.','No credentials, sign-in, email, provider request or account mutation is sent.','This readback does not verify translation or hosted Supabase configuration.']};
async function inspect(host,path,method='GET'){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),10000);
 try{
  const response=await fetch('https://'+host+path,{method,redirect:'manual',cache:'no-store',credentials:'omit',headers:{'Cache-Control':'no-cache','Accept':'text/html,application/json'},signal:controller.signal});
  let bytes=0,text='';const decoder=new TextDecoder();const reader=response.body?.getReader();
  if(reader){try{while(bytes<32768){const part=await reader.read();if(part.done)break;const remaining=32768-bytes;const chunk=part.value.subarray(0,remaining);bytes+=chunk.length;text+=decoder.decode(chunk,{stream:true});}}finally{await reader.cancel();}text+=decoder.decode();}
  const receipt={host,path,method,status:response.status,location:response.headers.get('location'),cacheControl:response.headers.get('cache-control'),robots:response.headers.get('x-robots-tag'),applicationMarkup:/id=["'](?:reader|daily|wallet|news-list)|class=["'][^"']*\bbrand-header\b|<title>[^<]*DLKT INFO/iu.test(text),sampleBytes:bytes,sampleSha256:createHash('sha256').update(text).digest('hex')};
  report.requests.push(receipt);return receipt;
 }catch(error){const receipt={host,path,method,error:error instanceof Error?error.name:'UNKNOWN'};report.requests.push(receipt);return receipt;}
 finally{clearTimeout(timer);}
}
const resolver=new Resolver({timeout:3000,tries:1});
async function dns(host,kind){
 try{const values=kind==='MX'?await resolver.resolveMx(host):await resolver.resolveTxt(host);report.dns.push({host,kind,status:'ANSWER',values:kind==='MX'?values:values.map(parts=>parts.join('')).filter(value=>/^v=(?:spf1|DMARC1)\b/iu.test(value))});}
 catch(error){report.dns.push({host,kind,status:error&&typeof error==='object'&&'code'in error?String(error.code):'UNKNOWN'});}
}
try{
 await inspect('www.dlkt.info','/?lang=ro');
 for(const host of RETIRED)for(const path of PATHS)for(const method of ['GET','POST'])await inspect(host,path,method);
 await inspect('dlkt.ee','/');await inspect('dlkt.info','/');
 await Promise.all([dns('dlkt.info','MX'),dns('dlkt.ee','MX'),dns('dlkt.info','TXT'),dns('_dmarc.dlkt.info','TXT')]);
 const canonical=report.requests[0];assert.equal(canonical.status,200,'canonical homepage must stay reachable');
 for(const item of report.requests.filter(item=>RETIRED.includes(item.host))){
  assert.equal(item.error,undefined,item.host+item.path+' '+item.method);assert.equal(item.status,403,item.host+item.path+' '+item.method);assert.equal(item.location,null,'retired host must not redirect');assert.equal(item.applicationMarkup,false,'retired host must not serve app markup');
 }
 const apex=report.requests.find(item=>item.host==='dlkt.ee');
 assert.ok(apex.status===403||(apex.status===308&&apex.location==='https://www.dlkt.ee/'),'old apex must terminate or lead only to the independently verified retired host');
 const canonicalApex=report.requests.find(item=>item.host==='dlkt.info');
 assert.equal(canonicalApex.status,308);assert.equal(canonicalApex.location,'https://www.dlkt.info/');
 report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error instanceof Error?error.message:'UNKNOWN';process.exitCode=1;}
process.stdout.write('DLKT_DOMAIN_RETIREMENT_READBACK '+JSON.stringify(report)+'\n');
