import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {lookup as dnsLookup} from 'node:dns';
import {request as httpsRequest} from 'node:https';
import {isIPv4} from 'node:net';
import {Readable} from 'node:stream';
import {XMLParser, XMLValidator} from 'fast-xml-parser';
import {parseDocument, DomUtils} from 'htmlparser2';
import {readNewsArticleMetadata, readPublisherNewsCandidates} from '../source/.build/src/iceo/news-discovery.js';
import {NEWS_DISCOVERY_INDEXES, publisherForNewsUrl} from '../source/.build/src/iceo/news-sources.js';
import {observeKnowledgeEvidence,assessKnowledgeProbeOutcome} from './knowledge-editorial-evidence.mjs';
import {compareKnowledgeObservations} from './knowledge-editorial-revalidation.mjs';
import {assessKnowledgeClaimEvidence} from './knowledge-claim-evidence.mjs';

// Observational evidence only. Never changes a registry, publishes a card,
// follows a redirect, bypasses a denial or uses credentials.
const PROBE_GROUPS=Object.freeze({
  'knowledge-eurostat-editorial':Object.freeze({id:'dlkt-eurostat-exact-editorial-evidence-1',duration:45_000,limits:Object.freeze({robots:1,feed:0,article:2}),sources:Object.freeze([{id:'dlkt-research-eurostat-ai-education'}])}),
  'knowledge-nsw-admission':Object.freeze({id:'dlkt-nsw-exact-admission-evidence-1',duration:45_000,limits:Object.freeze({robots:1,feed:0,article:2}),sources:Object.freeze([{id:'dlkt-elsewhere-nsw-fuelcheck'}])}),
  'knowledge-editorial':Object.freeze({
    id:'dlkt-knowledge-editorial-evidence-1',duration:75_000,limits:Object.freeze({robots:2,feed:0,article:4}),
    sources:Object.freeze([{id:'dlkt-elsewhere-nsw-fuelcheck'},{id:'dlkt-elsewhere-nz-unit-pricing'}]),
  }),
  'protv-compatibility':Object.freeze({
    id:'dlkt-protv-robots-compatibility-3',duration:65_000,limits:Object.freeze({robots:2,feed:1,article:2}),
    sources:Object.freeze([
      {id:'protv-ro-news',feed:'https://rss.stirileprotv.ro/',format:'rss',
        origin:'https://stirileprotv.ro',articlePath:'/stiri/',robots:'https://stirileprotv.ro/robots.txt',
        feedRobots:'https://rss.stirileprotv.ro/robots.txt',productionRequired:true},
    ]),
  }),
  'ro-admitted':Object.freeze({
    id:'dlkt-ro-admitted-parser-1',duration:70_000,limits:Object.freeze({robots:2,feed:2,article:4}),
    sources:Object.freeze([
      {id:'descopera-ro',feed:'https://www.descopera.ro/feed',format:'rss',
        origin:'https://www.descopera.ro',articlePath:'/',robots:'https://www.descopera.ro/robots.txt',productionRequired:true},
      {id:'spotmedia-ro',feed:'https://spotmedia.ro/feed',format:'rss',
        origin:'https://spotmedia.ro',articlePath:'/stiri/',robots:'https://spotmedia.ro/robots.txt',productionRequired:true},
    ]),
  }),
  'ro-additional':Object.freeze({
    id:'dlkt-ro-additional-metadata-1',duration:40_000,limits:Object.freeze({robots:1,feed:1,article:2}),
    sources:Object.freeze([
      {id:'spotmedia-ro',feed:'https://spotmedia.ro/feed',format:'rss',
        origin:'https://spotmedia.ro',articlePath:'/stiri/',robots:'https://spotmedia.ro/robots.txt',productionRequired:false},
    ]),
  }),
  'ro-specialists':Object.freeze({
    id:'dlkt-ro-specialist-metadata-1',duration:150_000,limits:Object.freeze({robots:4,feed:4,article:8}),
    sources:Object.freeze([
      {id:'edupedu-ro',feed:'https://www.edupedu.ro/feed/',format:'rss',
        origin:'https://www.edupedu.ro',articlePath:'/',robots:'https://www.edupedu.ro/robots.txt',productionRequired:false},
      {id:'descopera-ro',feed:'https://www.descopera.ro/feed',format:'rss',
        origin:'https://www.descopera.ro',articlePath:'/',robots:'https://www.descopera.ro/robots.txt',productionRequired:false},
      {id:'economedia-ro',feed:'https://economedia.ro/feed',format:'rss',
        origin:'https://economedia.ro',articlePath:'/',robots:'https://economedia.ro/robots.txt',productionRequired:false},
      {id:'g4media-ro',feed:'https://www.g4media.ro/feed',format:'rss',
        origin:'https://www.g4media.ro',articlePath:'/',robots:'https://www.g4media.ro/robots.txt',productionRequired:false},
    ]),
  }),
});
const probeGroup=process.env.DLKT_SOURCE_PROBE_GROUP??'protv-compatibility';
if(!Object.hasOwn(PROBE_GROUPS,probeGroup))throw new Error('PROBE_GROUP_NOT_ALLOWLISTED');
const configuration=PROBE_GROUPS[probeGroup],SOURCES=configuration.sources;
const USER_AGENT='DLKT-Info-ICEO/1.0 (+https://www.dlkt.ee)';
const BYTE_LIMIT=1_048_576,DAY=86_400_000;
const startedAt=Date.now(),deadline=startedAt+configuration.duration;
const attempts={robots:0,feed:0,article:0},limits=configuration.limits;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const list=value=>value===undefined?[]:Array.isArray(value)?value:[value];
const plain=value=>typeof value==='string'?value:object(value)&&typeof value['#text']==='string'?value['#text']:null;
const clean=(value,max=500)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/gu,' ').slice(0,max):null;
const digest=text=>createHash('sha256').update(text).digest('hex');
function safeUrl(raw,origin,path='/'){
  if(typeof raw!=='string'||raw.length>3000||/[\u0000-\u0020\u007f<>\\]/u.test(raw))return null;
  try{
    const url=new URL(raw);
    if(url.protocol!=='https:'||url.origin!==origin||url.username||url.password||url.port)return null;
    for(const key of [...url.searchParams.keys()])if(key.toLowerCase().startsWith('utm_')||['fbclid','gclid'].includes(key.toLowerCase()))url.searchParams.delete(key);
    if(url.search||url.hash||url.pathname==='/'||!url.pathname.startsWith(path)||/\/(?:login|signin|account|subscribe|api|wp-admin)(?:\/|$)/iu.test(url.pathname))return null;
    return url.href;
  }catch{return null;}
}
function timestamp(raw){
  const explicit=typeof raw==='string'&&/(?:Z|[+-]\d\d:?\d\d|\bGMT|\bUTC)$/iu.test(raw.trim());
  const ms=explicit?Date.parse(raw):NaN;
  return {raw:clean(raw,100),explicitTimezone:explicit,iso:Number.isFinite(ms)?new Date(ms).toISOString():null};
}

// Exact Eurostat evidence pilot only. DNS validation runs inside the connection
// lookup, not as a preflight followed by a second resolution. A fresh socket,
// original hostname/SNI, normal certificate checks and the selected address
// are retained together. No IPv6 or fallback address family in this pilot.
const EUROSTAT_PROBE_URLS=new Set([
 'https://ec.europa.eu/robots.txt',
 'https://ec.europa.eu/eurostat/web/products-eurostat-news/w/edn-20260210-1',
 'https://ec.europa.eu/eurostat/help/copyright-notice',
]);
function publicProbeIpv4(address){
 if(typeof address!=='string'||isIPv4(address)!==true)return false;
 const [a,b,c]=address.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||
  a===100&&b>=64&&b<=127||a===169&&b===254||a===172&&b>=16&&b<=31||
  a===192&&(b===0&&(c===0||c===2)||b===88&&c===99||b===168)||
  a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
function eurostatSocketLookup(signal,{resolve=dnsLookup,schedule=setTimeout,unschedule=clearTimeout}={}){
 let pinned=null;
 const lookup=(hostname,options,callback)=>{
  let settled=false,timer=null;
  const finish=(error,address)=>{
   if(settled)return;settled=true;
   if(timer!==null)unschedule(timer);
   signal.removeEventListener('abort',abort);
   if(error){callback(error);return;}
   pinned=address;
   if(options?.all)callback(null,[{address,family:4}]);else callback(null,address,4);
  };
  const abort=()=>finish(new Error('PROBE_DNS_ABORTED'));
  if(hostname!=='ec.europa.eu'||options?.family!==4){queueMicrotask(()=>finish(new Error('PROBE_DNS_HOST')));return;}
  if(signal.aborted){queueMicrotask(abort);return;}
  signal.addEventListener('abort',abort,{once:true});
  timer=schedule(()=>finish(new Error('PROBE_DNS_TIMEOUT')),3000);
  try{
   resolve(hostname,{family:4,all:true,verbatim:true},(error,answers)=>{
    if(settled)return;
    if(signal.aborted){abort();return;}
    if(error){finish(new Error('PROBE_DNS_FAILED'));return;}
    if(!Array.isArray(answers)||answers.length<1||answers.length>16||
     answers.some(answer=>!answer||answer.family!==4||!publicProbeIpv4(answer.address))){
     finish(new Error('PROBE_DNS_NONPUBLIC'));return;
    }
    finish(null,answers[0].address);
   });
  }catch{finish(new Error('PROBE_DNS_FAILED'));}
 };
 return Object.freeze({lookup,address:()=>pinned});
}
async function eurostatHttpsResponse(raw,options,{request=httpsRequest,resolve=dnsLookup,schedule=setTimeout,unschedule=clearTimeout}={}){
 if(typeof raw!=='string'||!EUROSTAT_PROBE_URLS.has(raw))throw Error('PROBE_URL_NOT_ALLOWLISTED');
 const url=new URL(raw),signal=options.signal;
 if(signal.aborted)throw Error('PROBE_REQUEST_ABORTED');
 const pin=eurostatSocketLookup(signal,{resolve,schedule,unschedule});
 return await new Promise((accept,reject)=>{
  const req=request(url,{
   method:'GET',agent:false,family:4,autoSelectFamily:false,
   lookup:pin.lookup,servername:url.hostname,rejectUnauthorized:true,maxHeaderSize:16_384,
   signal,headers:{'User-Agent':USER_AGENT,Accept:options.headers.Accept,'Accept-Encoding':'identity'},
  },response=>{
   try{
    if(response.socket?.authorized!==true||response.socket.remoteAddress!==pin.address()||!publicProbeIpv4(pin.address()))throw Error('PROBE_SOCKET_IDENTITY');
    const encoding=response.headers['content-encoding'];
    if(encoding!==undefined&&encoding!=='identity')throw Error('PROBE_CONTENT_ENCODING');
    const status=response.statusCode;
    if(!Number.isInteger(status)||status<200||status>599)throw Error('PROBE_HTTP_STATUS');
    const headers=new Headers();
    for(const [name,value] of Object.entries(response.headers)){
     for(const item of Array.isArray(value)?value:[value])if(typeof item==='string')headers.append(name,item);
    }
    // Redirects and HTTP failures are returned to the existing fail-closed
    // checks without retaining or following their response bodies.
    const body=status===200?Readable.toWeb(response,{strategy:{highWaterMark:65_536,size:chunk=>chunk.byteLength}}):null;
    if(body===null)response.destroy();
    accept(new Response(body,{status,headers}));
   }catch(error){response.destroy();reject(error);}
  });
  req.once('error',reject);
  req.end();
 });
}
async function verifyEurostatTransport(){
 let cases=0;
 const publicAnswer={address:'93.184.216.34',family:4};
 const runLookup=(answers,{error=null,all=false,hostname='ec.europa.eu',family=4}={})=>{
  const controller=new AbortController();let calls=0,parameters=null;
  const pin=eurostatSocketLookup(controller.signal,{resolve:(host,options,done)=>{calls++;parameters={host,options};queueMicrotask(()=>done(error,answers));}});
  return new Promise(resolve=>pin.lookup(hostname,{family,all},(failure,address,returnedFamily)=>resolve({pin,calls,parameters,failure,address,returnedFamily})));
 };
 const blocked=['0.1.2.3','10.0.0.1','100.64.0.1','100.127.255.254','127.0.0.1','169.254.169.254','172.16.0.1','172.31.255.254',
  '192.0.0.9','192.0.2.1','192.88.99.1','192.168.1.1','198.18.0.1','198.19.255.254','198.51.100.1','203.0.113.1','224.0.0.1','239.1.1.1','240.0.0.1','255.255.255.255','127.000.0.1','::1','::ffff:127.0.0.1','not-an-address'];
 for(const address of blocked){
  const result=await runLookup([{address,family:4}]);
  assert.match(result.failure?.message??'',/PROBE_DNS_NONPUBLIC/);assert.equal(result.pin.address(),null);cases++;
 }
 for(const answers of [[],null,[{...publicAnswer,family:6}],[publicAnswer,{address:'10.0.0.1',family:4}],Array(17).fill(publicAnswer)]){
  const result=await runLookup(answers);assert.match(result.failure?.message??'',/PROBE_DNS_NONPUBLIC/);assert.equal(result.pin.address(),null);cases++;
 }
 const valid=await runLookup([publicAnswer,{address:'1.1.1.1',family:4}]);
 assert.equal(valid.failure,null);assert.equal(valid.calls,1);assert.equal(valid.address,publicAnswer.address);assert.equal(valid.returnedFamily,4);assert.equal(valid.pin.address(),valid.address);
 assert.deepEqual(valid.parameters,{host:'ec.europa.eu',options:{family:4,all:true,verbatim:true}});cases++;
 const all=await runLookup([publicAnswer,{address:'1.1.1.1',family:4}],{all:true});
 assert.deepEqual(all.address,[publicAnswer]);assert.equal(all.pin.address(),publicAnswer.address);cases++;
 for(const changed of [{hostname:'127.0.0.1'},{hostname:'example.com'},{family:6}]){
  const result=await runLookup([publicAnswer],changed);assert.match(result.failure?.message??'',/PROBE_DNS_HOST/);assert.equal(result.calls,0);cases++;
 }
 const failed=await runLookup(null,{error:new Error('fixture')});assert.match(failed.failure?.message??'',/PROBE_DNS_FAILED/);cases++;
 for(const cause of ['timeout','abort']){
  const controller=new AbortController();let fire,late,count=0,result;
  const pin=eurostatSocketLookup(controller.signal,{resolve:(_host,_options,done)=>{late=done;},schedule:fn=>{fire=fn;return 1;},unschedule:()=>{}});
  pin.lookup('ec.europa.eu',{family:4},error=>{count++;result=error;});
  if(cause==='timeout')fire();else controller.abort();
  late(null,[publicAnswer]);assert.equal(count,1);assert.match(result.message,cause==='timeout'?/PROBE_DNS_TIMEOUT/:/PROBE_DNS_ABORTED/);assert.equal(pin.address(),null);cases++;
 }
 {
  const controller=new AbortController();controller.abort();let calls=0;
  const pin=eurostatSocketLookup(controller.signal,{resolve:()=>{calls++;}});
  const error=await new Promise(done=>pin.lookup('ec.europa.eu',{family:4},done));
  assert.match(error.message,/PROBE_DNS_ABORTED/);assert.equal(calls,0);cases++;
 }
 // Exercise the actual request adapter and the lookup it hands to Node.
 // This fake request never opens a socket; it invokes that same lookup and
 // gives the response the address returned by the callback.
 const adapter=async({url='https://ec.europa.eu/robots.txt',answers=[publicAnswer],remote=null,authorized=true,encoding,status=200}={})=>{
  let requests=0,resolutions=0,seenOptions=null,seenUrl=null,lookupAddress=null;
  const request=(target,options,onResponse)=>{
   requests++;seenOptions=options;seenUrl=target.href;let onError;
   return {once(name,callback){assert.equal(name,'error');onError=callback;return this;},end(){
    options.lookup(target.hostname,{family:options.family},(error,address)=>{
     if(error){onError(error);return;}
     lookupAddress=address;
     const stream=Readable.from([Buffer.from('User-agent: *\nDisallow: /private\n')]);
     stream.socket={authorized,remoteAddress:remote??address};
     stream.statusCode=status;stream.headers={'content-type':'text/plain',...(encoding?{'content-encoding':encoding}:{})};
     if(status===302)stream.headers.location='https://127.0.0.1/private';
     onResponse(stream);
    });
   }};
  };
  const value=await eurostatHttpsResponse(url,{signal:new AbortController().signal,headers:{Accept:'text/plain'}},{request,resolve:(_host,_options,done)=>{resolutions++;queueMicrotask(()=>done(null,answers));}});
  return {value,requests,resolutions,seenOptions,seenUrl,lookupAddress};
 };
 const connected=await adapter();
 assert.equal(connected.requests,1);assert.equal(connected.resolutions,1);assert.equal(connected.lookupAddress,publicAnswer.address);
 assert.equal(connected.seenOptions.agent,false);assert.equal(connected.seenOptions.family,4);assert.equal(connected.seenOptions.autoSelectFamily,false);
 assert.equal(connected.seenOptions.servername,'ec.europa.eu');assert.equal(connected.seenOptions.rejectUnauthorized,true);
 assert.equal(connected.seenOptions.headers['Accept-Encoding'],'identity');assert.equal(await connected.value.text(),'User-agent: *\nDisallow: /private\n');cases++;
 for(const patch of [{remote:'127.0.0.1'},{remote:'1.1.1.1'},{authorized:false}]){
  await assert.rejects(adapter(patch),/PROBE_SOCKET_IDENTITY/);cases++;
 }
 await assert.rejects(adapter({answers:[{address:'127.0.0.1',family:4}]}),/PROBE_DNS_NONPUBLIC/);cases++;
 await assert.rejects(adapter({encoding:'gzip'}),/PROBE_CONTENT_ENCODING/);cases++;
 const redirect=await adapter({status:302});assert.equal(redirect.requests,1);assert.equal(redirect.value.status,302);assert.equal(redirect.value.headers.get('location'),'https://127.0.0.1/private');assert.equal(redirect.value.body,null);cases++;
 for(const url of ['http://ec.europa.eu/robots.txt','https://ec.europa.eu@127.0.0.1/robots.txt','https://127.0.0.1/robots.txt','https://ec.europa.eu:444/robots.txt','https://ec.europa.eu/robots.txt?x=1','https://ec.europa.eu/unreviewed']){
  let calls=0;
  await assert.rejects(eurostatHttpsResponse(url,{signal:new AbortController().signal,headers:{Accept:'text/plain'}},{request:()=>{calls++;throw Error('UNEXPECTED_REQUEST');}}),/PROBE_URL_NOT_ALLOWLISTED/);
  assert.equal(calls,0);cases++;
 }
 {
  const controller=new AbortController();controller.abort();let calls=0;
  await assert.rejects(eurostatHttpsResponse('https://ec.europa.eu/robots.txt',{signal:controller.signal,headers:{Accept:'text/plain'}},{request:()=>{calls++;throw Error('UNEXPECTED_REQUEST');}}),/PROBE_REQUEST_ABORTED/);
  assert.equal(calls,0);cases++;
 }
 return {state:'passed',cases,networkRequests:0,mode:'exact-url-public-ipv4-pinned-tls'};
}

async function boundedGet(url,kind){
  if(attempts[kind]>=limits[kind]||Date.now()>=deadline)throw new Error('PROBE_RESOURCE_LIMIT');
  attempts[kind]++;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.min(10_000,deadline-Date.now()));
  let reader;
  try{
    const requestOptions={redirect:'manual',credentials:'omit',cache:'no-store',signal:controller.signal,
      headers:{'User-Agent':USER_AGENT,Accept:kind==='article'?'text/html, application/xhtml+xml':kind==='robots'?'text/plain':'application/rss+xml, application/xml, text/xml'}};
    const response=probeGroup==='knowledge-eurostat-editorial'?await eurostatHttpsResponse(url,requestOptions):await fetch(url,requestOptions);
    const type=(response.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
    const base={url,status:response.status,contentType:type};
    if(response.status>=300&&response.status<400){
      const location=response.headers.get('location');
      let redirectLocation=null;
      try{const target=new URL(location??'',url);if(location&&target.protocol==='https:'&&!target.username&&!target.password&&!target.search&&!target.hash)redirectLocation=clean(target.href,1000);}catch{/* Record only an uncredentialed public URL. */}
      await response.body?.cancel();return {...base,ok:false,error:'redirect-not-followed',redirectLocation};
    }
    if(!response.ok){await response.body?.cancel();return {...base,ok:false,error:'http-status'};}
    const accepted=kind==='article'?['text/html','application/xhtml+xml']:kind==='robots'?['text/plain']:['application/rss+xml','application/xml','text/xml'];
    if(kind!=='robots'&&!accepted.includes(type)){await response.body?.cancel();return {...base,ok:false,error:'content-type'};}
    if(!response.body)return {...base,ok:false,error:'empty-body'};
    const max=BYTE_LIMIT,declared=response.headers.get('content-length');
    if(kind!=='article'&&declared&&Number(declared)>max){await response.body.cancel();return {...base,ok:false,error:'body-limit'};}
    reader=response.body.getReader();
    const chunks=[];let bytes=0,partial=false;
    while(true){
      const part=await reader.read();if(part.done)break;
      const remaining=max-bytes;
      if(part.value.byteLength>remaining){
        await reader.cancel();
        if(kind!=='article')return {...base,ok:false,error:'body-limit'};
        chunks.push(part.value.subarray(0,remaining));bytes+=remaining;partial=true;break;
      }
      chunks.push(part.value);bytes+=part.value.byteLength;
      if(kind==='article'&&bytes===max){await reader.cancel();partial=true;break;}
    }
    if(!bytes)return {...base,ok:false,error:'empty-body'};
    const text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks),{stream:partial});
    return {...base,ok:true,bytes,partial,sha256:digest(text),text};
  }catch(error){
    return {url,ok:false,error:controller.signal.aborted?'timeout':'request-failed',errorName:clean(error instanceof Error?error.name:'unknown',80)};
  }finally{if(reader)reader.releaseLock();clearTimeout(timer);controller.abort();}
}
function publicResponse(response){const {text,...metadata}=response;return metadata;}
function robotsBodyEvidence(response){
  if(!response.ok||typeof response.text!=='string')return null;
  const text=response.text.replace(/^\uFEFF/u,''),root=/^\s*(?:<\?xml[^>]*\?>\s*)?<([A-Za-z][A-Za-z0-9:_-]*)\b/u.exec(text)?.[1]?.toLowerCase()??null;
  const kind=root==='rss'?'rss':root==='feed'?'atom':root?'markup':/^\s*<!doctype\s+html/iu.test(text)?'html':'text';
  return {declaredContentType:response.contentType,conformingMediaType:response.contentType==='text/plain',
    completeBody:response.partial===false,bodyKind:kind,rootElement:root,lineCount:text.split(/\r\n|\n|\r/u).length,
    bodyPrefix:clean(text.slice(0,500),500)};
}
function robotsPolicy(response){
  if(response.status===404)return {state:'absent',rules:[],crawlDelay:null};
  if(!response.ok||response.partial)return {state:'unavailable',rules:[],crawlDelay:null};
  const text=response.text.replace(/^\uFEFF/u,''),bodyEvidence=robotsBodyEvidence(response);
  const lines=text.split(/\r\n|\n|\r/u),groups=[];
  let group={agents:[],rules:[],crawlDelay:null},hasRules=false,malformedDirectives=0,recognizedLines=0;
  const directiveEvidence=[];
  const push=()=>{if(group.agents.length)groups.push(group);group={agents:[],rules:[],crawlDelay:null};hasRules=false;};
  // RFC 9309 sections 2.3.1.1 and 2.3.1.5 require every line to be
  // examined and parseable rules to be honored. A wrong MIME is evidence
  // of publisher nonconformance, not grounds to skip a successful body.
  for(let index=0;index<lines.length;index++){
    const line=lines[index].replace(/#.*/u,'').trim(),at=line.indexOf(':');if(at<0)continue;
    const key=line.slice(0,at).trim().toLowerCase(),value=line.slice(at+1).trim();
    if(!['user-agent','allow','disallow','crawl-delay'].includes(key))continue;
    recognizedLines++;
    if(directiveEvidence.length<40)directiveEvidence.push({line:index+1,name:key,value:clean(value,512)});
    if(key==='user-agent'){
      if(!/^(?:[A-Za-z_-]+|\*)$/u.test(value)){malformedDirectives++;continue;}
      if(hasRules)push();group.agents.push(value.toLowerCase());continue;
    }
    if(!group.agents.length)continue;
    if(key==='allow'||key==='disallow'){
      hasRules=true;
      if(!value)continue;
      if(!/^[/*]/u.test(value)||/[\u0000-\u0020\u007f]/u.test(value)){malformedDirectives++;continue;}
      group.rules.push({allow:key==='allow',path:value});continue;
    }
    if(key==='crawl-delay'){
      if(/^\d+(?:\.\d+)?$/u.test(value))group.crawlDelay=Math.max(group.crawlDelay??0,Number(value));
      else malformedDirectives++;
    }
    // Unknown/extension records never terminate a group (RFC 9309 2.2.4).
  }
  push();
  const named=groups.filter(g=>g.agents.some(agent=>agent!=='*'&&'dlkt-info-iceo'.includes(agent)));
  const chosen=named.length?named:groups.filter(g=>g.agents.includes('*'));
  // Identical allow/path pairs cannot change longest-match or allow-on-tie
  // semantics. Preserve every distinct restriction and both sides of a
  // conflict. Keep the existing 200-distinct-rule safety ceiling.
  const applicableRules=chosen.flatMap(g=>g.rules);
  const rules=[...new Map(applicableRules.map(rule=>[JSON.stringify([rule.allow,rule.path]),rule])).values()];
  const parsing={bodyEvidence,recognizedLines,malformedDirectives,groupCount:groups.length,applicableGroupCount:chosen.length,
    totalRuleCount:groups.reduce((count,g)=>count+g.rules.length,0),rawApplicableRuleCount:applicableRules.length,duplicateApplicableRuleCount:applicableRules.length-rules.length,directiveEvidence};
  const denialBody=/^\s*(?:access denied|forbidden|unauthorized|too many requests)\b/iu.test(text)
    ||(/^(?:error)$/iu.test(bodyEvidence?.rootElement??'')&&/<(?:Code|code)>\s*(?:AccessDenied|Forbidden|Unauthorized|TooManyRequests)\s*</u.test(text))
    ||(bodyEvidence?.bodyKind==='html'||bodyEvidence?.rootElement==='html')&&/<title[^>]*>\s*(?:just a moment|access denied|attention required|forbidden|sign in|log in)\b/iu.test(text);
  if(denialBody||malformedDirectives||rules.length>200)return {state:'unavailable',rules,crawlDelay:null,
    reason:denialBody?'denial-body':malformedDirectives?'ambiguous-robots-directive':'robots-rule-limit',...parsing};
  // Only a fully read, decoded and line-parsed body can establish no
  // applicable groups (RFC 9309 2.2.1). XML MIME alone never allows a URL.
  return {state:'observed',rules,crawlDelay:chosen.some(g=>g.crawlDelay!==null)?Math.max(...chosen.map(g=>g.crawlDelay??0)):null,...parsing};
}
function robotsDecision(policy,url){
  if(policy.state==='unavailable')return {allowed:false,reason:'robots-unavailable'};
  if(policy.crawlDelay>0)return {allowed:false,reason:'crawl-delay-requires-separate-review'};
  const target=new URL(url).pathname+new URL(url).search;
  let winner=null;
  for(const rule of policy.rules){
    const end=rule.path.endsWith('$'),body=end?rule.path.slice(0,-1):rule.path;
    if(body.length>2048)return {allowed:false,reason:'robots-pattern-limit'};
    // Greedy wildcard matching avoids executing a publisher-controlled regex.
    const pattern=end?body:body+'*';let p=0,t=0,star=-1,backtrack=0;
    while(t<target.length){
      if(p<pattern.length&&pattern[p]===target[t]){p++;t++;}
      else if(pattern[p]==='*'){star=p++;backtrack=t;}
      else if(star>=0){p=star+1;t=++backtrack;}
      else break;
    }
    while(pattern[p]==='*')p++;
    const matches=t===target.length&&p===pattern.length;
    if(!matches)continue;
    const score=Buffer.byteLength(body.replaceAll('*',''),'utf8');
    if(!winner||score>winner.score||score===winner.score&&rule.allow)winner={...rule,score};
  }
  return {allowed:winner?.allow??true,reason:winner?(winner.allow?'allow-rule':'disallow-rule'):policy.applicableGroupCount===0?'complete-body-no-applicable-robots-group':'no-matching-disallow'};
}
function parseFeed(xml,source,now){
  if(/<!\s*(?:DOCTYPE|ENTITY)/iu.test(xml)||XMLValidator.validate(xml)!==true)throw new Error('PROBE_XML_INVALID');
  const parsed=new XMLParser({ignoreAttributes:false,removeNSPrefix:source.format!=='rss',parseTagValue:false,parseAttributeValue:false,trimValues:true}).parse(xml);
  let entries,identity,rawRows;
  if(source.format==='rss'){
    if(!object(parsed)||!object(parsed.rss)||!object(parsed.rss.channel))throw new Error('PROBE_RSS_SCHEMA');
    const channel=parsed.rss.channel;entries=list(channel.item);
    identity={title:clean(plain(channel.title)),link:clean(plain(channel.link)),language:clean(plain(channel.language),100),lastBuildDate:clean(plain(channel.lastBuildDate),100)};
    rawRows=entries.filter(object).map(row=>({url:plain(row.link),title:plain(row.title),date:plain(row.pubDate),
      categories:list(row.category).slice(0,12).map(value=>clean(plain(value),100)).filter(Boolean)}));
  }else{
    if(!object(parsed)||!object(parsed.urlset))throw new Error('PROBE_SITEMAP_SCHEMA');
    entries=list(parsed.urlset.url);
    identity={publications:[...new Set(entries.filter(object).map(row=>object(row.news)&&object(row.news.publication)?clean(plain(row.news.publication.name)):null).filter(Boolean))].slice(0,10),
      languages:[...new Set(entries.filter(object).map(row=>object(row.news)&&object(row.news.publication)?clean(plain(row.news.publication.language),100):null).filter(Boolean))].slice(0,10)};
    rawRows=entries.filter(object).filter(row=>object(row.news)).map(row=>({url:plain(row.loc),title:plain(row.news.title),date:plain(row.news.publication_date)}));
  }
  if(entries.length>5000)throw new Error('PROBE_FEED_ITEM_LIMIT');
  const rows=rawRows.map(row=>({...row,url:safeUrl(row.url,source.origin,source.articlePath),stamp:timestamp(row.date)}));
  const recent=rows.filter(row=>row.url&&row.title&&row.stamp.iso&&Date.parse(row.stamp.iso)>now-DAY&&Date.parse(row.stamp.iso)<=now+300_000);
  const unique=[...new Map(recent.map(row=>[row.url,row])).values()].sort((a,b)=>b.stamp.iso.localeCompare(a.stamp.iso));
  return {identity,entryCount:entries.length,currentUniqueCandidates:unique.length,timestamps:rows.slice(0,3).map(row=>row.stamp),samples:source.knownOriginals?source.knownOriginals.flatMap(url=>unique.filter(row=>row.url===url)).slice(0,2):unique.slice(0,2)};
}
function metadataEvidence(html){
  const document=parseDocument(html,{decodeEntities:true,withStartIndices:true,withEndIndices:true});
  const complete=(node,script=false)=>node.startIndex!==null&&node.endIndex!==null&&(script?/<\/script\s*>$/iu.test(html.slice(node.startIndex,node.endIndex+1)):html.slice(node.startIndex,node.endIndex+1).endsWith('>'));
  const inHead=node=>node.parent?.type==='tag'&&node.parent.name==='head'&&node.parent.parent?.type==='tag'&&node.parent.parent.name==='html'&&node.parent.parent.parent?.type==='root';
  const fields=[];
  for(const node of DomUtils.getElementsByTagName('meta',document,true).filter(node=>complete(node))){
    const name=(node.attribs.property??node.attribs.name??'').toLowerCase();
    if(['og:title','og:url','article:published_time','article:modified_time','publish-date','date','article:section'].includes(name))fields.push({name,value:clean(node.attribs.content),inHead:inHead(node)});
  }
  const canonicals=DomUtils.getElementsByTagName('link',document,true).filter(node=>complete(node)&&(node.attribs.rel??'').toLowerCase().split(/\s+/u).includes('canonical')).map(node=>clean(node.attribs.href)).slice(0,5);
  const articles=[];let nodes=0;
  const walk=(value,depth=0)=>{
    if(depth>8||++nodes>200||articles.length>=12)return;
    if(Array.isArray(value)){for(const item of value.slice(0,100))walk(item,depth+1);return;}
    if(!object(value))return;
    const types=list(value['@type']);
    if(types.some(type=>typeof type==='string'&&/^(?:NewsArticle|Article|ReportageNewsArticle|AnalysisNewsArticle|BlogPosting|TechArticle|ScholarlyArticle|MedicalScholarlyArticle|LiveBlogPosting)$/u.test(type))){
      const entity=value.mainEntityOfPage;
      articles.push({types:types.map(type=>clean(type,100)),headline:clean(value.headline??value.name),headlineLength:typeof (value.headline??value.name)==='string'?(value.headline??value.name).length:null,
        datePublished:timestamp(value.datePublished),dateModified:timestamp(value.dateModified),url:clean(value.url),id:clean(value['@id']),
        mainEntityOfPage:clean(typeof entity==='string'?entity:object(entity)?entity['@id']??entity.url:null),
        articleSection:list(value.articleSection).slice(0,8).map(section=>clean(section,100))});
    }
    if(value['@graph']!==undefined)walk(value['@graph'],depth+1);
    if(value.mainEntity!==undefined)walk(value.mainEntity,depth+1);
  };
  for(const node of DomUtils.getElementsByTagName('script',document,true).slice(0,150)){
    if((node.attribs.type??'').toLowerCase()!=='application/ld+json'||!complete(node,true))continue;
    const raw=DomUtils.textContent(node);if(raw.length>200_000)continue;
    try{walk(JSON.parse(raw));}catch{/* Report only other complete metadata declarations. */}
  }
  return {canonical:canonicals,meta:fields.slice(0,24),jsonLdArticles:articles};
}
async function inspectSource(source){
  const result={id:source.id,productionRequired:source.productionRequired,status:'incomplete',feedUrl:source.feed,observedAt:new Date().toISOString(),articles:[]};
  const robotResponse=await boundedGet(source.robots,'robots'),policy=robotsPolicy(robotResponse);
  result.robots={...publicResponse(robotResponse),policy:{...policy,rules:policy.rules.slice(0,40),omittedRules:Math.max(0,policy.rules.length-40)}};
  if(policy.state==='unavailable'){result.error='original-robots-unavailable';return result;}
  const sameFeedOrigin=new URL(source.feed).origin===source.origin;
  let feedPolicy=policy;
  if(!sameFeedOrigin){
    if(!source.feedRobots||new URL(source.feedRobots).origin!==new URL(source.feed).origin){result.error='feed-origin-robots-not-declared';return result;}
    const response=await boundedGet(source.feedRobots,'robots');feedPolicy=robotsPolicy(response);
    result.feedRobots={...publicResponse(response),policy:{...feedPolicy,rules:feedPolicy.rules.slice(0,40),omittedRules:Math.max(0,feedPolicy.rules.length-40)}};
  }
  const feedDecision=robotsDecision(feedPolicy,source.feed);
  result.feedRobotsDecision=feedDecision;
  if(!feedDecision.allowed){result.error=feedDecision.reason;return result;}
  const feedResponse=await boundedGet(source.feed,'feed');result.feed=publicResponse(feedResponse);
  if(!feedResponse.ok){result.error='feed-request-failed';return result;}
  const now=Date.now();let feed;
  try{feed=parseFeed(feedResponse.text,source,now);}catch(error){result.error=error instanceof Error?error.message:'feed-parse-failed';return result;}
  result.feedIdentity=feed.identity;result.entryCount=feed.entryCount;result.currentUniqueCandidates=feed.currentUniqueCandidates;result.feedTimestampSamples=feed.timestamps;
  const registered=NEWS_DISCOVERY_INDEXES.find(index=>index.url===source.feed);
  let productionCandidates=[];
  if(registered){
    try{
      productionCandidates=readPublisherNewsCandidates(feedResponse.text,registered,now);
      result.productionFeedParser={state:productionCandidates.length?'accepted':'rejected',candidateCount:productionCandidates.length};
    }catch(error){result.productionFeedParser={state:'rejected',error:clean(error instanceof Error?error.message:'unknown')};}
  }else result.productionFeedParser={state:'not-registered',note:'Probe metadata only; production allowlist remains unchanged.'};
  for(const row of feed.samples){
    const decision=robotsDecision(policy,row.url);
    if(!decision.allowed){result.articles.push({url:row.url,status:'not-requested',robotsDecision:decision});continue;}
    const response=await boundedGet(row.url,'article');
    const observation={url:row.url,candidateTitle:clean(row.title),candidateTitleLength:row.title.length,feedPublished:row.stamp,feedCategories:row.categories??[],request:publicResponse(response),robotsDecision:decision};
    if(response.ok){
      observation.metadata=metadataEvidence(response.text);
      const publisher=publisherForNewsUrl(row.url);
      if(publisher){
        const candidate=productionCandidates.find(entry=>entry.sourceUrl===row.url);
        if(candidate){
          const parsed=readNewsArticleMetadata(response.text,candidate,row.url,now);
          observation.productionArticleParser=parsed?{state:'accepted',sourceUrl:parsed.sourceUrl,title:clean(parsed.title),date:parsed.date,articleSubject:parsed.articleSubject??null}:{state:'rejected'};
        }else observation.productionArticleParser={state:'candidate-not-admitted',note:'No original metadata admission attempted without the production feed candidate.'};
      }else observation.productionArticleParser={state:'publisher-not-registered',note:'Observed declarations do not establish production admission.'};
    }
    result.articles.push(observation);
    if([401,402,403,429].includes(response.status))break;
  }
  result.status='observed';
  if(feed.samples.length!==2)result.error='two-current-reviewed-samples-unavailable';
  return result;
}
function verifyRobotsParsing(){
  const response=text=>({status:200,ok:true,partial:false,contentType:'application/xml',text});
  const decide=(text,url='https://rss.stirileprotv.ro/')=>robotsDecision(robotsPolicy(response(text)),url);
  assert.equal(decide('User-agent: *\nDisallow: /').allowed,false,'XML MIME never discards a disallow');
  assert.equal(decide('<rss>\nUser-agent: *\nDisallow: /\n</rss>').allowed,false,'parseable rules survive mixed malformed content');
  assert.equal(decide('User-agent: DLKT-Info-ICEO\n<not-a-robots-line/>\nUser-agent: *\nDisallow: /').allowed,false,'unknown records do not split a group');
  assert.equal(decide('User-agent: *\rDisallow: /private\rAllow: /private/public','https://rss.stirileprotv.ro/private/a').allowed,false,'CR-only lines are parsed');
  assert.equal(decide('User-agent: *\rDisallow: /private\rAllow: /private/public','https://rss.stirileprotv.ro/private/public/a').allowed,true,'longest matching allow is retained');
  assert.equal(decide('User-agent: DLKT-Info-ICEO\nDisallow: /a\nUser-agent: dlkt-info-iceo\nDisallow: /b','https://rss.stirileprotv.ro/b').allowed,false,'all matching groups are combined');
  assert.equal(decide('User-agent: *\nDisallow: /hidden\nMalformed: ignored\nAllow: /public','https://rss.stirileprotv.ro/hidden').allowed,false,'unknown lines never erase a prior disallow');
  assert.equal(decide('User-agent: *\nDisallow: invalid-path').allowed,false,'ambiguous recognizable directives fail closed');
  const empty=robotsPolicy(response('<?xml version="1.0"?><rss><channel><title>Example</title></channel></rss>'));
  assert.equal(empty.bodyEvidence.bodyKind,'rss');assert.equal(empty.groupCount,0);assert.equal(empty.recognizedLines,0);
  assert.equal(decide('<Error><Code>AccessDenied</Code></Error>').allowed,false,'successful HTTP denial bodies still block');
  for(const status of [401,402,403,429,500,503])assert.equal(robotsDecision(robotsPolicy({status,ok:false}),'https://rss.stirileprotv.ro/').allowed,false,'HTTP denial/server failure remains blocked');
  // The actual Eurostat observation exceeded the rule ceiling by 3. Test
  // identical-rule elimination without widening any applicable permission.
  const repeated='User-agent: *\n'+Array.from({length:203},()=> 'Disallow: /private').join('\n');
  const deduplicated=robotsPolicy(response(repeated));
  assert.equal(deduplicated.state,'observed');assert.equal(deduplicated.rawApplicableRuleCount,203);assert.equal(deduplicated.rules.length,1);assert.equal(deduplicated.duplicateApplicableRuleCount,202);
  assert.equal(robotsDecision(deduplicated,'https://ec.europa.eu/private/a').allowed,false);
  assert.equal(robotsDecision(deduplicated,'https://ec.europa.eu/eurostat/help/copyright-notice').allowed,true);
  const unique='User-agent: *\n'+Array.from({length:201},(_,i)=>'Disallow: /private/'+i).join('\n');
  const tooMany=robotsPolicy(response(unique));
  assert.equal(tooMany.state,'unavailable');assert.equal(tooMany.reason,'robots-rule-limit');assert.equal(tooMany.rules.length,201);assert.equal(robotsDecision(tooMany,'https://ec.europa.eu/other').allowed,false);
  const conflict=robotsPolicy(response('User-agent: *\n'+Array.from({length:202},()=> 'Disallow: /same').join('\n')+'\nAllow: /same\nDisallow: /same/child'));
  assert.equal(conflict.rules.length,3);assert.equal(robotsDecision(conflict,'https://ec.europa.eu/same').allowed,true);assert.equal(robotsDecision(conflict,'https://ec.europa.eu/same/child').allowed,false);
  assert.equal(decide(repeated+'\nCrawl-delay: 5','https://ec.europa.eu/other').allowed,false);
  assert.equal(decide(repeated+'\nDisallow: malformed','https://ec.europa.eu/other').allowed,false);
  return {state:'passed',cases:21};
}
const robotsParserChecks=verifyRobotsParsing();
const transportChecks=probeGroup==='knowledge-eurostat-editorial'?await verifyEurostatTransport():null;
if(probeGroup==='knowledge-editorial'||probeGroup==='knowledge-nsw-admission'||probeGroup==='knowledge-eurostat-editorial'){
  const [{knowledgeRightsCandidates},{validKnowledgeCard,knowledgeRightsForCard,knowledgeEditorialPayload},{knowledgeContentDigest}]=await Promise.all([
    import('../source/tests/fixtures/knowledge-rights-candidates.mjs'),
    import('../source/.build/src/iceo/knowledge.js'),
    import('../source/.build/src/share/knowledge-resolution.js'),
  ]);
  const final=probeGroup==='knowledge-nsw-admission',eurostat=probeGroup==='knowledge-eurostat-editorial';
  const packet=final?JSON.parse(readFileSync(new URL('../docs/evidence/nsw-fuelcheck-admission-candidate-20261126.json',import.meta.url),'utf8')):eurostat?JSON.parse(readFileSync(new URL('../docs/evidence/eurostat-editorial-candidate-20261130.json',import.meta.url),'utf8')):null;
  if(eurostat&&(packet?.kind!=='dlkt-editorial-admission-candidate-not-authorized'||packet.activationAllowed!==false||packet.syntheticReviewDates!==false||packet.card?.id!==SOURCES[0].id||packet.candidateDigest!=='8f9b6f6a5e16a8480b5032dacef03e24119ca6e24a9f96ec10c65d442362c1b8'||packet.review?.wordingStatus!=='eligible'||packet.review.reviewedAt!==packet.card.reviewedAt||packet.review.confirmedAt!=='2026-11-30T15:19:55.000Z'||Date.parse(packet.card.reviewBy)-Date.parse(packet.card.reviewedAt)!==86400000))throw Error('EUROSTAT_REVIEWED_PACKET_INVALID');
  if(final&&(packet.kind!=='dlkt-editorial-admission-candidate-not-authorized'||packet.activationAllowed!==false||packet.card.id!==SOURCES[0].id||packet.candidateDigest!=='d4c1df98ae87865402292c04c46811d60eee7ed3bde9583f1e16cd243611110e'))throw Error('NSW_ADMISSION_PACKET_INVALID');
  const previous=eurostat?null:JSON.parse(readFileSync(new URL('../docs/evidence/knowledge-editorial-observation-20261126.json',import.meta.url),'utf8'));
  if(!eurostat&&(previous.kind!=='observed-evidence-not-approval'||previous.workflowRun!==45888933255||previous.commit!=='bad1a13a88cb2c132aaf72f6bd50d600559b6c53'||previous.activationAllowed!==false||!Array.isArray(previous.reports)||previous.reports.length!==2))throw Error('KNOWLEDGE_BASELINE_PROVENANCE_INVALID');
  const reports=[];
  for(const source of SOURCES){
    try{
      const card=final||eurostat?packet.card:knowledgeRightsCandidates.find(item=>item.id===source.id);
      if(!card||!validKnowledgeCard(card))throw Error('KNOWLEDGE_PROBE_CANDIDATE_INVALID');
      const rights=knowledgeRightsForCard(card);
      if(!rights)throw Error('KNOWLEDGE_PROBE_RIGHTS_BINDING_MISSING');
      const candidateDigest=knowledgeContentDigest(card),identity={id:card.id,revision:card.revision,digest:candidateDigest,payload:knowledgeEditorialPayload(card),sourceUrl:card.source.url,policyUrl:rights.policyUrl,reviewedAt:card.reviewedAt,publishAt:card.publishAt,reviewBy:card.reviewBy};
      if(final&&(candidateDigest!==packet.candidateDigest||card.reviewedAt!==packet.review.reviewedAt||rights.credit!==packet.rights.credit||rights.policyUrl!==packet.rights.policyUrl||rights.licenseUrl!==packet.rights.licenseUrl))throw Error('NSW_FINAL_DIGEST_OR_RIGHTS_MISMATCH');
      if(eurostat&&(candidateDigest!==packet.candidateDigest||rights.credit!==packet.rights.credit||rights.policyUrl!==packet.rights.policyUrl||rights.licenseUrl!==packet.rights.licenseUrl))throw Error('EUROSTAT_REVIEWED_DIGEST_OR_RIGHTS_MISMATCH');
      const observation=await observeKnowledgeEvidence({id:card.id,revision:card.revision,sourceUrl:card.source.url,policyUrl:rights.policyUrl,candidateDigest,get:boundedGet,parseRobots:robotsPolicy,decideRobots:robotsDecision,clock:Date.now});
      const prior=previous?.reports.filter(item=>item.id===card.id)??[];
      if(!eurostat&&prior.length!==1)throw Error('KNOWLEDGE_BASELINE_IDENTITY_INVALID');
      // The committed baseline is evidence only, not the latest trusted history.
      // The pilot cannot read approvals or return reusable authorization.
      const revalidation=compareKnowledgeObservations({identity,observation,baselineObservation:final||eurostat?null:prior[0],now:Date.now()});
      const claimEvidence=assessKnowledgeClaimEvidence(identity,observation);
      // Compare documents across distinct payload digests, never re-label the lab receipt.
      let reviewedDocumentContinuity=null;
      if(eurostat){
        const prior=packet.priorObservation,reviewed=prior?.receipt,stamp=Date.parse(card.reviewedAt),observed=Date.parse(observation.observedAt);
        // Dynamic outer-page tokens may change. Bind the complete normalized
        // editorial containers, exact anchors and robots bytes instead.
        const fingerprints=r=>[r?.robots?.bodySha256,r?.source?.mainSha256,r?.terms?.mainSha256];
        const expected=fingerprints(reviewed),actual=fingerprints(observation);
        const valid=prior?.commit==='f3316f7a2915c3f5a70cabd94e413450f037a1a4'&&prior.workflowRun===46445482472&&prior.workflowJob===141941632545&&
          reviewed?.id===card.id&&reviewed.candidateDigest===packet.priorLabDigest&&packet.priorLabDigest==='f6293c52e1b18382aeabac9427f88dd98da7aed709fb3e5c1288d203d1bf6cc0'&&
          reviewed.activationAllowed===false&&reviewed.claimEvidence?.state==='evidence-ready-for-independent-review'&&
          reviewed.sourceUrl===identity.sourceUrl&&reviewed.policyUrl===identity.policyUrl&&
          Date.parse(reviewed.observedAt)<=stamp&&stamp-Date.parse(reviewed.observedAt)<86400000&&
          observed>=Date.parse(packet.review.confirmedAt)&&Date.now()-observed<86400000&&Date.now()<Date.parse(card.reviewBy)&&
          claimEvidence.state==='evidence-ready-for-independent-review'&&expected.every(h=>typeof h==='string'&&/^[a-f0-9]{64}$/u.test(h))&&
          JSON.stringify(expected)===JSON.stringify(actual);
        reviewedDocumentContinuity={state:valid?'unchanged-reviewed-editorial-containers':'held',reviewedLabDigest:packet.priorLabDigest,finalCandidateDigest:candidateDigest,activationAllowed:false,
          comparisonScope:'complete-normalized-editorial-containers-and-robots-bytes',rawDocumentHashesRetained:true};
      }
      if(final){
        const reviewed=packet.priorObservation.receipt,old=prior[0],stamp=Date.parse(card.reviewedAt),observed=Date.parse(observation.observedAt);
        const fingerprints=r=>[r.robots?.bodySha256,r.source?.bodySha256,r.source?.mainSha256,r.terms?.bodySha256,r.terms?.mainSha256];
        const expected=fingerprints(reviewed),actual=fingerprints(observation);
        const valid=packet.priorObservation.commit==='52ba5fa3af5359eb2a456a6f5bbab1f9e154d43b'&&packet.priorObservation.workflowRun===45891421555&&packet.priorObservation.workflowJob===140154794291&&
          reviewed.id===card.id&&reviewed.candidateDigest===old.candidateDigest&&reviewed.activationAllowed===false&&reviewed.claimEvidence?.state==='evidence-ready-for-independent-review'&&
          reviewed.sourceUrl===identity.sourceUrl&&reviewed.policyUrl===identity.policyUrl&&Date.parse(reviewed.observedAt)<=stamp&&stamp-Date.parse(reviewed.observedAt)<86400000&&
          observed>=stamp&&Date.now()-observed<86400000&&expected.every(h=>typeof h==='string'&&/^[a-f0-9]{64}$/u.test(h))&&
          JSON.stringify(expected)===JSON.stringify(fingerprints(old))&&JSON.stringify(expected)===JSON.stringify(actual);
        reviewedDocumentContinuity={state:valid?'unchanged-from-reviewed-documents':'held',reviewedLabDigest:reviewed.candidateDigest,finalCandidateDigest:candidateDigest,activationAllowed:false};
      }
      reports.push({...observation,revalidation,claimEvidence,reviewedDocumentContinuity});
    }catch(error){reports.push({id:source.id,state:'held',activationAllowed:false,reason:clean(error instanceof Error?error.message:'unknown',100)});}
  }
  const collection=assessKnowledgeProbeOutcome(reports,SOURCES.map(source=>source.id));
  const continuity=eurostat?reports.every(report=>report.reviewedDocumentContinuity?.state==='unchanged-reviewed-editorial-containers'):!final||reports.every(report=>report.reviewedDocumentContinuity?.state==='unchanged-from-reviewed-documents');
  const outcome={...collection,state:collection.complete&&continuity?collection.state:'held',complete:collection.complete&&continuity,...(final||eurostat?{continuityState:continuity?(eurostat?'unchanged-reviewed-editorial-containers':'unchanged-from-reviewed-documents'):'held'}:{})};
  console.log('DLKT_KNOWLEDGE_EVIDENCE '+JSON.stringify({probe:configuration.id,commit:process.env.GITHUB_SHA??null,startedAt:new Date(startedAt).toISOString(),finishedAt:new Date().toISOString(),attempts,limits,robotsParserChecks,...(transportChecks?{transportChecks}:{}),...outcome,reports,boundary:'Read-only evidence and fixed-baseline comparison only; no semantic, translation, licence or publication approval.'}));
  if(!outcome.complete)process.exitCode=1;
}else{
const reports=[];
for(const source of SOURCES){
  try{reports.push(await inspectSource(source));}
  catch(error){reports.push({id:source.id,status:'incomplete',error:clean(error instanceof Error?error.message:'unknown')});}
}
const incomplete=reports.some(report=>report.status!=='observed'||report.error||report.articles.length!==2
  ||report.articles.some(article=>!article.request?.ok)
  ||report.productionRequired&&(report.productionFeedParser?.state!=='accepted'||report.articles.some(article=>article.productionArticleParser?.state!=='accepted')));
console.log(JSON.stringify({probe:configuration.id,probeGroup,commit:process.env.GITHUB_SHA??null,
  startedAt:new Date(startedAt).toISOString(),finishedAt:new Date().toISOString(),attempts,limits,robotsParserChecks,
  outcome:incomplete?'incomplete-evidence':'observations-collected',
  boundary:'Metadata observations only. This script changes no source registry, publishes no content and makes no assertion of publisher reuse rights.',
  reports},null,2));
if(incomplete)process.exitCode=1;

}
