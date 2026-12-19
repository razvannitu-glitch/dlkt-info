import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {existsSync,mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {readStableRegularFile} from '../lib/stable-local-read.mjs';
import {tmpdir} from 'node:os';
import {extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {personalProfileFixture,verifyPersonalProfileFlow,verifyAccountPreferencesFlow} from './qa-personal-profile.mjs';
import {syntheticEmailFixture,verifyAuthenticationEmailPreview} from './qa-auth-email.mjs';
import {knowledgeDistributionFixture,verifyKnowledgeDistribution} from './qa-knowledge-distribution.mjs';
import {audienceChoiceFixture,verifyAudienceChoice} from './qa-audience-choice.mjs';
import {editorialTranslationFixture,verifyEditorialTranslation} from './qa-editorial-translation.mjs';
import {verifyReviewedEventBrief} from './qa-reviewed-event-brief.mjs';
import {readVisibleNews} from './qa-reading-language.mjs';
import {verifyCardMotion} from './qa-card-motion.mjs';
import {countryHintFixture,verifyCountryContext} from './qa-country-context.mjs';
import {localCancellationFixture,verifyLocalRequestCancellation} from './qa-local-request-cancellation.mjs';
import {locationBoundaryFixture,verifyLocationBoundary} from './qa-location-boundary.mjs';
import {verifyMobileTailReplay,verifyMobileAppendAnchoringReplay} from './qa-mobile-tail-replay.mjs';
import {readDefaultRecoveryWitness} from './qa-live-reader.mjs';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const publicDir=join(root,'.dlkt-local-build','public-launch');
const HOST='127.0.0.1';
const completeEditionPath='/?selection=browse&period=recent';
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
 '.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8',
 '.webmanifest':'application/manifest+json; charset=utf-8','.svg':'image/svg+xml',
 '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp',
 '.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'};
const formats=[
 {width:320,height:750,label:'small-mobile',mobile:true},
 {width:360,height:800,label:'mobile-360',mobile:true},
 {width:390,height:844,label:'mobile',mobile:true},
 {width:430,height:932,label:'mobile-430',mobile:true},
 {width:440,height:956,label:'mobile-440-dpr3',mobile:true,dpr:3},
 {width:768,height:1024,label:'tablet',mobile:false},
 {width:1440,height:900,label:'desktop',mobile:false},
];
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));

// Real raster bytes for loopback layout acceptance only, never publisher/source evidence.
function localPhotoRaster(){
 const chunk=(type,data)=>{const payload=Buffer.concat([Buffer.from(type),data]);let crc=0xffffffff;
  for(const byte of payload){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  const length=Buffer.alloc(4),end=Buffer.alloc(4);length.writeUInt32BE(data.length);end.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([length,payload,end]);};
 const width=640,height=360,ihdr=Buffer.alloc(13),rows=Buffer.alloc((width*3+1)*height);
 ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const at=y*(width*3+1)+1+x*3;rows[at]=32+Math.floor(x/4);rows[at+1]=64+Math.floor(y/3);rows[at+2]=124;}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
const localPhotoPixels=localPhotoRaster();

function localServer(fixture,personal,knowledge,audience,translation,localCancellation,locationBoundary){
 if(!existsSync(join(publicDir,'index.html')))throw Error('DLKT_UI_BUILD_MISSING');
 const config=JSON.parse(readFileSync(join(root,'vercel.json'),'utf8'));
 const csp=(config.headers??[]).flatMap(x=>x.headers??[]).find(x=>x.key==='Content-Security-Policy')?.value;
 if(!csp?.includes("default-src 'none'"))throw Error('DLKT_UI_CSP_MISSING');
 const routes=new Map((config.rewrites??[]).filter(x=>typeof x.source==='string'&&!x.source.includes(':')&&typeof x.destination==='string')
  .map(x=>[x.source,x.destination]));
 return createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',csp);
  res.setHeader('Cache-Control','no-store');
  let url;try{url=new URL(req.url??'', 'http://'+HOST);}catch{res.writeHead(400).end();return;}
  // Private mutations exist only during the explicitly activated loopback QA phase.
  if(personal.handle(req,res,url))return;
  if(knowledge.handle(req,res,url))return;
  if(audience.handle(req,res,url))return;
  if(translation.handle(req,res,url))return;
  if(localCancellation.handle(req,res,url))return;
  if(locationBoundary.handle(req,res,url))return;
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
  const email=syntheticEmailFixture(url);
  if(email){res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");res.setHeader('Content-Type','text/html; charset=utf-8');res.writeHead(email.status).end(req.method==='HEAD'?undefined:email.html);return;}
  if(url.pathname==='/api/article-photo'){
   const photo=fixture.photo(url);
   res.setHeader('Content-Type',photo?'image/png':'application/json; charset=utf-8');
   res.writeHead(photo?200:404).end(req.method==='HEAD'?undefined:photo??JSON.stringify({error:'CONTROLLED_PHOTO_UNAVAILABLE'}));return;
  }
  if(url.pathname.startsWith('/api/')){
   res.setHeader('Content-Type','application/json; charset=utf-8');
   void fixture.response(url).then(({status,value,retryAfterSeconds})=>{
    if(retryAfterSeconds!==undefined){assert.equal(retryAfterSeconds,1);res.setHeader('Retry-After',String(retryAfterSeconds));}
    res.writeHead(status).end(JSON.stringify(value));
   }).catch(()=>res.writeHead(500).end(JSON.stringify({error:'DLKT_QA_FIXTURE_FAILED'})));return;
  }
  const candidate=routes.get(url.pathname)??(url.pathname==='/'?'/index.html':url.pathname);
  if(!candidate.startsWith('/')||candidate.includes('..')||candidate.includes('\\')||candidate.includes('\0')){
   res.writeHead(400).end();return;
  }
  const file=resolve(publicDir,'.'+candidate);
  if(!file.startsWith(publicDir+sep)){res.writeHead(403).end();return;}
  try{
   // Only the explicitly activated loopback exposure fixture replaces the catalogue;
   // all production modules, policy, reader and renderer stay byte-for-byte unchanged.
   const controlled=candidate==='/knowledge-catalog.js'?fixture.owned.catalogueModule:null;
   const bytes=controlled===null?readStableRegularFile(file,{maxBytes:16*1024*1024}):Buffer.from(controlled,'utf8');
   res.setHeader('Content-Type',MIME[extname(file).toLowerCase()]??'application/octet-stream');
   res.writeHead(200).end(req.method==='HEAD'?undefined:bytes);
  }catch{res.writeHead(404).end('not found');}
 });
}
function rpcClient(socket){
 let serial=0;
 const pending=new Map();
 socket.addEventListener('message',event=>{
  let data;try{data=JSON.parse(String(event.data));}catch{return;}
  if(typeof data.id!=='number')return;
  const task=pending.get(data.id);if(!task)return;
  pending.delete(data.id);clearTimeout(task.timer);
  if(data.error)task.reject(Error('DLKT_UI_CDP_'+data.error.message));else task.resolve(data.result??{});
 });
 socket.addEventListener('close',()=>{
  for(const task of pending.values()){clearTimeout(task.timer);task.reject(Error('DLKT_UI_CDP_DISCONNECTED'));}
  pending.clear();
 });
 return (method,params={})=>new Promise((resolve,reject)=>{
  const seq=++serial;
  const timer=setTimeout(()=>{pending.delete(seq);reject(Error('DLKT_UI_CDP_TIMEOUT_'+method));},6000);
  pending.set(seq,{resolve,reject,timer});
  socket.send(JSON.stringify({id:seq,method,params}));
 });
}
async function connectChrome(port,targetId=null){
 let targets=null;
 for(let i=0;i<40;i++){
  try{
   const response=await fetch('http://'+HOST+':'+port+'/json/list',{signal:AbortSignal.timeout(1000)});
   if(response.ok){targets=await response.json();if(targetId===null||Array.isArray(targets)&&targets.some(target=>target.id===targetId&&typeof target.webSocketDebuggerUrl==='string'))break;}
  }catch{/* browser booting */}
  await pause(100);
 }
 const page=Array.isArray(targets)?targets.find(x=>x.type==='page'&&(targetId===null||x.id===targetId)&&typeof x.webSocketDebuggerUrl==='string'):null;
 if(!page)throw Error('DLKT_UI_CHROME_PAGE_MISSING');
 const ws=new WebSocket(page.webSocketDebuggerUrl);
 await Promise.race([
  new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',()=>reject(Error('DLKT_UI_CHROME_WS_ERROR')),{once:true});}),
  new Promise((_,reject)=>setTimeout(()=>reject(Error('DLKT_UI_CHROME_WS_TIMEOUT')),5000)),
 ]);
 return ws;
}
/** Separate cookies and IndexedDB inside the same ephemeral Chromium process. */
async function openIsolatedChrome(port){
 const response=await fetch('http://'+HOST+':'+port+'/json/version',{signal:AbortSignal.timeout(2000)});
 if(!response.ok)throw Error('DLKT_UI_BROWSER_ENDPOINT_MISSING');
 const version=await response.json();
 if(typeof version.webSocketDebuggerUrl!=='string')throw Error('DLKT_UI_BROWSER_SOCKET_MISSING');
 const browserSocket=new WebSocket(version.webSocketDebuggerUrl);
 let timer;
 await Promise.race([
  new Promise((resolve,reject)=>{browserSocket.addEventListener('open',resolve,{once:true});browserSocket.addEventListener('error',()=>reject(Error('DLKT_UI_BROWSER_SOCKET_ERROR')),{once:true});}),
  new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('DLKT_UI_BROWSER_SOCKET_TIMEOUT')),5000);}),
 ]).finally(()=>clearTimeout(timer));
 const browserCall=rpcClient(browserSocket);
 let contextId=null,pageSocket=null;
 try{
  const context=await browserCall('Target.createBrowserContext',{disposeOnDetach:true});
  if(typeof context.browserContextId!=='string')throw Error('DLKT_UI_ISOLATED_CONTEXT_MISSING');
  contextId=context.browserContextId;
  const target=await browserCall('Target.createTarget',{url:'about:blank',browserContextId:contextId});
  if(typeof target.targetId!=='string')throw Error('DLKT_UI_ISOLATED_TARGET_MISSING');
  pageSocket=await connectChrome(port,target.targetId);
  const call=rpcClient(pageSocket);
  await call('Page.enable');await call('Runtime.enable');
  let closed=false;
  return {call,async close(){
   if(closed)return;closed=true;
   try{await browserCall('Target.disposeBrowserContext',{browserContextId:contextId});}
   finally{pageSocket?.close();browserSocket.close();}
  }};
 }catch(error){
  try{if(contextId!==null)await browserCall('Target.disposeBrowserContext',{browserContextId:contextId});}catch{/* Preserve the original browser error. */}
  pageSocket?.close();browserSocket.close();throw error;
 }
}
async function evaluate(call,expression){
 const output=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
 if(output.exceptionDetails||!output.result||!Object.hasOwn(output.result,'value'))throw Error('DLKT_UI_EVAL_FAILED');
 return output.result.value;
}
const probe=[
 '(()=>{',
 "const visible=n=>Boolean(n)&&!n.hidden&&getComputedStyle(n).display!=='none'&&n.getBoundingClientRect().width>0;",
 "const brand=document.querySelector('.brand-header'),menu=document.getElementById('header-menu');",
 "const header=document.querySelector('.site-header');",
 'return {',
 'width:innerWidth,scroll:document.documentElement.scrollWidth,main:document.querySelectorAll("main").length,',
 'brand:visible(brand),brandRight:Math.round(brand?.getBoundingClientRect().right??0),',
 'menu:visible(menu),menuExpanded:menu?.getAttribute("aria-expanded"),',
 'header:visible(header),skipTarget:visible(document.querySelector(document.querySelector("a.skip")?.getAttribute("href")??"main")),',
 'cardTemplate:Boolean(document.getElementById("card-template")),',
 'navReady:Boolean(header?.hasAttribute("data-navigation-ready"))',
 '};',
 '})()',
].join('');
async function reloadDocument(call){
 const prior=await evaluate(call,'({timeOrigin:performance.timeOrigin,href:location.href})');
 await call('Page.reload',{ignoreCache:true});
 let current=null;
 for(let attempt=0;attempt<120;attempt++){
  try{current=await evaluate(call,'({timeOrigin:performance.timeOrigin,href:location.href,ready:document.readyState,navigation:performance.getEntriesByType("navigation")[0]?.type??null})');}
  catch(error){
   if(!/^DLKT_UI_(?:CDP_|EVAL_FAILED)/u.test(String(error?.message??'')))throw error;
   current=null;
  }
  if(current&&current.timeOrigin!==prior.timeOrigin&&current.ready==='complete'){
   assert.equal(current.navigation,'reload','observe the actual new reload document');
   assert.equal(current.href,prior.href,'reload keeps the selected-locale URL');
   // The shipped reload guard owns the first two post-pageshow frames.
   await evaluate(call,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
   return;
  }
  await pause(100);
 }
 throw Error('DLKT_UI_RELOAD_DOCUMENT_TIMEOUT_'+JSON.stringify(current));
}

async function loaded(call){
 for(let i=0;i<40;i++){if(await evaluate(call,'document.readyState==="complete"'))return;await pause(100);}
 throw Error('DLKT_UI_DOCUMENT_TIMEOUT');
}


// The owned-card fixture requests Today. Keep all synthetic timestamps in
// its local day, including the first seconds after midnight. Never change
// real originals, the service clock or the reader's calendar boundaries.
function ownedPublicationTimes(checked,start,count){
 const firstAge=10,oldestAge=firstAge+count-1;
 const step=Math.min(1000,Math.floor((checked-start)/oldestAge));
 return Array.from({length:count},(_,index)=>checked-(firstAge+index)*step);
}

/** Controlled evidence exercises the real page service; it is never a claim of a live source check. */
async function newsFixture(){
 const [{NewsPageService,NewsPageError,parseNewsPageRequest,parseNewsSourcesRequest},{article,local:localNewsFixture,epoch,CorpusMemoryStore,snapshot,hash},{cardContent},{findCity},{SPECIALIST_ROWS},{pressReviewCitation},{currentLocalSnapshot},{selectHomeLocal},{localReading}]=await Promise.all([
  import('../source/.build/src/iceo/news-page.js'),import('../source/tests/fixtures/news-corpus.mjs'),
  import('../source/.build/src/iceo/card-validation.js'),import('../source/.build/src/local/cities.js'),
  import('../source/tests/fixtures/romanian-specialists.mjs'),import('../source/.build/src/iceo/source-links.js'),
  import('../source/.build/src/local/contracts.js'),import('../source/.build/src/iceo/home-local.js'),import('../source/.build/src/local/presentation.js'),
 ]);
 const {finiteNfLayoutCards,assertFiniteNfLayout}=await import('./qa-finite-news-layout.mjs');
 const {NEWS_SOURCES}=await import('../source/.build/src/iceo/news-sources.js');
 const {newsSelectionIdentity}=await import('../source/.build/src/iceo/news-page-contracts.js');
 const {newsCategory}=await import('../source/.build/src/iceo/news-taxonomy.js');
 const {parseArticlePhotoReference}=await import('../source/.build/src/media/article-photo-reference.js');
 const {newsDayWindow,newsPublishedInDay}=await import('../source/.build/src/iceo/news-day.js');
 const {validateKnowledgeCatalog}=await import('../source/.build/src/iceo/knowledge.js');
 const now=Date.now(),city=findCity('683506');assert.ok(city,'controlled Bucharest city is registered');
 // Reproduce the observed 00:00:15 failure using the real city calendar.
 const midnight=Date.parse('2026-12-12T22:00:00.000Z');
 for(const elapsed of [0,1,15000,29000,60000]){
  const checked=midnight+elapsed,day=newsDayWindow(checked,city.timezone);
  assert.equal(Date.parse(day.start),midnight);
  const times=ownedPublicationTimes(checked,Date.parse(day.start),20);
  assert.equal(times.length,20);
  assert.ok(times.every(at=>at<=checked&&newsPublishedInDay(new Date(at).toISOString(),day)));
  assert.equal(newsPublishedInDay(new Date(midnight-1).toISOString(),day),false);
  if(elapsed>=15000)assert.equal(new Set(times).size,20);
  if(elapsed>=29000)assert.deepEqual(times,Array.from({length:20},(_,i)=>checked-10000-i*1000));
 }
 const countryHint=countryHintFixture(city);
 const cmtebUrl='https://www.cmteb.ro/functionare_sistem_termoficare.php';
 const weatherUrl='https://api.met.no/weatherapi/locationforecast/2.0/compact?lat='+city.lat.toFixed(4)+'&lon='+city.lon.toFixed(4);
 const localIds=['bucharest:cmteb:sector-1','weather:'+city.id];
 let localRequests=0;
 function localSnapshot(clock){
  const checkedAt=new Date(clock).toISOString(),hour=Math.floor(clock/3600000)*3600000;
  const forecast={id:localIds[1],kind:'forecast',title:'Controlled city-centre forecast',
   text:'Hourly forecast temperatures -4.8–-3.8 °C. Total precipitation 0.8 mm over the six hourly periods. Highest hourly wind-speed forecast 12.6 km/h (not gusts).',
   publisher:'MET Norway',sourceUrl:weatherUrl,sourceUpdatedAt:new Date(clock-60000).toISOString(),checkedAt,
   validFrom:new Date(hour).toISOString(),validTo:new Date(hour+6*3600000).toISOString(),
   weatherSymbols:Array.from({length:6},(_,index)=>({at:new Date(hour+index*3600000).toISOString(),symbol:'cloudy'})),
   facts:['Controlled browser QA forecast, not a live MET Norway source check.'],
   boundary:'Controlled forecast fixture for the selected city centre; not observed conditions or an official warning.'};
  const utility={id:localIds[0],kind:'utility-notice',title:'Controlled CMTEB sector 1 notice',
   text:'Controlled operator notice for sector 1. Check the official operator document for affected streets and estimated times.',
   publisher:'Termoenergetica Bucuresti (CMTEB)',sourceUrl:cmtebUrl,sourceUpdatedAt:null,checkedAt,
   validFrom:checkedAt,validTo:new Date(clock+300000).toISOString(),
   facts:['Controlled browser QA operator notice, not a live service advisory.'],
   boundary:'Controlled operator fixture. It does not establish that a reader building is affected.',
   context:{section:'essential',place:city.name+' · sector 1',when:'Controlled operator check; exact streets and estimated times remain at the source.',
    why:'The checked fixture contains a service notice for the selected city.',action:'Check the official operator list for your street and building.',
    sourceDate:checkedAt.slice(0,10),startsAt:null,status:'operator-notice',
    documentHash:hash('DLKT controlled browser QA CMTEB fixture'),documentUrl:cmtebUrl}};
  const events=localIds.slice(2).map((id,index)=>({id,kind:'event',title:'Controlled ARCUB agenda event '+(index+1),
   text:'Original controlled agenda listing with source access.',publisher:'ARCUB',photoRevision:hash('DLKT controlled event photo revision '+id),
   sourceUrl:'https://arcub.ro/eveniment/controlled-agenda-'+(index+1),sourceUpdatedAt:null,checkedAt,
   validFrom:checkedAt,validTo:new Date(clock+300000).toISOString(),facts:['Controlled agenda fixture; not a live event verification.'],
   boundary:'Confirm the programme and availability with the organiser.',
   context:{section:'discover',place:'Bucharest venue '+(index+1),when:'Undated controlled agenda listing',
    why:'The publisher lists this event for the selected city.',action:'Check the original organiser listing.',
    sourceDate:checkedAt.slice(0,10),startsAt:null,status:'scheduled',
    documentHash:hash('DLKT controlled ARCUB agenda fixture'),documentUrl:'https://arcub.ro/agenda'}}));
  const value={version:'dlkt-local-1',city,checkedAt,state:'partial',weatherState:'ready',transportState:'not-covered',
   cards:[forecast,utility,...events],coverage:[{domain:'utilities',state:'partial',checkedAt,sourceUrl:cmtebUrl,
    note:'Controlled CMTEB browser fixture; not a complete or live city service check.'},
    ...(events.length?[{domain:'events',state:'partial',checkedAt,sourceUrl:'https://arcub.ro/agenda',note:'Controlled ARCUB agenda, not live event verification.'}]:[])]};
  assert.equal(currentLocalSnapshot(value,city,clock),true,'local browser fixture passes the actual source identity and freshness contract');
  assert.deepEqual(selectHomeLocal(value,city,clock).cards.map(card=>card.id),localIds,'the real homepage selector retains every expected local fixture record');
  return value;
 }
 let servedLocal=localSnapshot(now);
 const localExpected=()=>selectHomeLocal(servedLocal,city,Date.parse(servedLocal.checkedAt)).cards.map(card=>({
  id:card.id,publisher:card.publisher,sourceUrl:card.sourceUrl,reading:localReading(card,city,Date.parse(servedLocal.checkedAt),'ro'),
  documentHash:card.context?.documentHash??null,facts:card.facts,
 }));
 const observed=[
  {title:'O cântăreață iraniană și membrii trupei sale, pedepsiți cu 74 de lovituri de bici pentru un concert - HotNews.ro',publisher:'HotNews.ro',
   sourceUrl:'https://hotnews.ro/o-cantareata-iraniana-si-membrii-trupei-sale-pedepsiti-cu-74-de-lovituri-de-bici-pentru-un-concert-2412112'},
  {title:'O cântăreață iraniană a fost pedepsită cu 74 de lovituri de bici pentru un concert fără vălul islamic. VIDEO',publisher:'Știrile ProTV',
   sourceUrl:'https://stirileprotv.ro/stiri/international/o-cantareata-iraniana-a-fost-pedepsita-cu-74-de-lovituri-de-bici-pentru-un-concert-fara-valul-islamic-video.html'},
  {title:'O cântăreaţă iraniană şi membrii trupei sale au primit 74 de lovituri de bici din cauza unui concert pe YouTube',publisher:'Digi24',
   sourceUrl:'https://www.digi24.ro/stiri/externe/mapamond/o-cantareata-iraniana-si-membrii-trupei-sale-au-primit-74-de-lovituri-de-bici-din-cauza-unui-concert-pe-youtube-4049697'},
 ];
 const reports=observed.map((entry,index)=>{
  const card={...article(900+index,{now,language:'ro',category:'01000000',published:now-10_000-index*1000}),...entry,
   identity:entry.sourceUrl,id:hash(entry.sourceUrl).slice(0,24),boundary:'Controlled browser QA evidence; source-check and publication dates are fixtures.',
   attribution:'Controlled QA fixture from observed publisher headline and URL.'};
  card.contentHash=hash(cardContent(card));return card;
 });
 const distinct={...article(950,{now,language:'ro',category:'01000000'}),
  title:'O cântăreață iraniană a primit 75 de lovituri de bici pentru un concert in Teheran',
  boundary:'Synthetic negative-control event for browser QA; not live reporting.'};
 distinct.contentHash=hash(cardContent(distinct));
 const specialists=SPECIALIST_ROWS.map((row,index)=>{
  const card={...article(1000+index,{now,language:'ro',published:now-20_000-index*1000}),
   title:row.title,publisher:row.publisher,sourceUrl:row.url,identity:row.url,id:hash(row.url).slice(0,24),
   articleSubject:{basis:'publisher-jsonld',sections:row.sections,keywords:[],articleUrl:row.url},
   boundary:'Controlled browser QA evidence; source-check and publication dates are fixtures.',
   attribution:'Controlled QA fixture from observed publisher headline and URL.'};
  card.contentHash=hash(cardContent(card));return card;
 });
 const sourceOnly=specialists.map(card=>{
  const citation=pressReviewCitation(card.sourceUrl);assert.ok(citation,'reviewed source citation is available');
  return {id:card.id,title:card.title,sourceUrl:card.sourceUrl,...citation};
 });
 const english=article(960,{now,language:'en',category:'13000000'}),cards=[...reports,distinct,english,...specialists];
 const stored=epoch(cards,[],{now}),before=JSON.stringify(stored),memory=new CorpusMemoryStore([stored]),
  service=new NewsPageService(memory,'test-only-browser-qa-cursor-key-123456789012345678901234567890');
 let activeCards=cards,activeNow=now,activeStoryCount=1,updateRevision=1,lastNewsEpoch=null,layoutActive=false,activeNf=null,activeBrowse=null;
 const nfIdentities=page=>page.items.map(item=>{
  const identity=newsSelectionIdentity(item,item.story?.key??item.key);assert.ok(identity,'selected record keeps a verified original selection identity');
  return {key:item.key,...identity};
 });
 const updates={
  async publish(stage){
   assert.ok(Number.isInteger(stage)&&stage>=0&&stage<=3,'controlled update stage is explicit');
   const checked=Date.now(),stamp=new Date(checked).toISOString();
   const corrected=reports[0].title.replace('pedepsiți','condamnați');
   assert.notEqual(corrected,reports[0].title,'the controlled publisher wording actually changes');
   const current=reports.slice(0,stage===0?2:3).map((original,index)=>{
    const card={...original,observedAt:stamp,...(stage>=2&&index===0?{title:corrected}:{}),
     ...(stage===3?{date:new Date(checked-2000-(2-index)*1000).toISOString()}: {})};
    card.contentHash=hash(cardContent(card));return card;
   });
   activeCards=[...(stage===3?[...current].reverse():current),distinct,english,...specialists];activeNow=checked;activeStoryCount=2;layoutActive=false;
   const revision=++updateRevision,storedUpdate=epoch(activeCards,[],{now:checked,id:String(revision),revision});
   memory.epochs.set(storedUpdate.epoch,storedUpdate);memory.latest=storedUpdate.epoch;
   const completeUpdate=await service.read({language:'ro',cityId:city.id,filter:'all',cursor:null,period:'today',sourceScope:'all',selection:'browse'});
   const classifiedGroup=completeUpdate.items.find(item=>item.card.id===reports[0].id||item.story?.related.some(source=>source.card.id===reports[0].id));
   assert.ok(classifiedGroup?.story,'the real service classifies and groups the unchanged original reports');
   const category=classifiedGroup.category??'other';
   const selectedUpdate=await service.read({language:'ro',cityId:city.id,filter:category,cursor:null,period:'today',sourceScope:'all',selection:'browse'});
   const group=selectedUpdate.items.find(item=>item.card.id===reports[0].id||item.story?.related.some(source=>source.card.id===reports[0].id));
   assert.ok(group?.story,'the actual page service groups the controlled original reports');
   assert.equal(group.story.sourceTotal,stage===0?2:3);assert.equal(selectedUpdate.filteredTotal,2,'explicit browsing in the actual event category retains both distinct events');
   assert.equal(selectedUpdate.items.length,2,'both distinct events are present in this complete category page');
   assert.equal(selectedUpdate.total,completeUpdate.total,'category browsing preserves the full edition total outside the selected category');
   assert.ok(selectedUpdate.items.some(item=>item.card.id===distinct.id),'the different explicit penalty remains a distinct event');
   return {epoch:storedUpdate.epoch,category,primaryId:group.card.id,primaryTitle:group.card.title,storyKey:group.story.key,
    originalUrls:reports.slice(0,2).map(card=>card.sourceUrl),negativeId:distinct.id,
    added:{id:reports[2].id,url:reports[2].sourceUrl,title:reports[2].title,checkedAt:stamp},
    corrected:{id:reports[0].id,url:reports[0].sourceUrl,title:corrected,checkedAt:stamp}};
  },
  reset(){memory.latest=stored.epoch;activeCards=cards;activeNow=now;activeStoryCount=selected.items.length;lastNewsEpoch=null;layoutActive=false;activeNf=observedNf;activeBrowse=selected;},
  get lastNewsEpoch(){return lastNewsEpoch;}
 };
 const selected=await service.read({language:'ro',cityId:city.id,filter:'all',cursor:null,period:'today',sourceScope:'all'});
 assert.equal(selected.articleTotal,9,'all nine originals are eligible before testing layout');
 assert.equal(selected.total,7,'three reports share one event; six distinct reports remain separate');
 const groups=selected.items.filter(item=>item.story?.sourceTotal===3);assert.equal(groups.length,1);
 const grouped=groups[0],groupOriginals=[{kind:grouped.kind,card:grouped.card},...grouped.story.related];
 assert.deepEqual(new Set(groupOriginals.map(item=>item.card.sourceUrl)),new Set(reports.map(card=>card.sourceUrl)));
 assert.equal(selected.items.some(item=>item.card.id===distinct.id),true,'the different penalty cannot be silently merged');
 assert.equal(selected.items.some(item=>item.card.id===english.id),true,'all-source scope must include the English original');
 for(const card of [...reports,distinct])assert.equal(newsCategory(card),'02000000','the actual classifier recognizes the reported penalty while preserving the original title and raw topic');
 assert.equal(grouped.category,'02000000','the actual page service assigns the grouped penalty to Justice');
 assert.equal(JSON.stringify(stored),before,'the reader cannot restamp the stored evidence');
 const observedNf=await service.read({language:'ro',cityId:city.id,filter:'all',cursor:null,period:'today',sourceScope:'all',selection:'nf'});
 assert.equal(observedNf.total,1,'unchanged observed raw topics allow only one finite NF story');
 assert.equal(observedNf.items.length,1);assert.equal(observedNf.nextCursor,null);activeNf=observedNf;activeBrowse=selected;activeStoryCount=selected.items.length;
 const {newsroomRevisionPayload,parseNewsroomReadings}=await import('../source/.build/src/iceo/newsroom-readings.js');
 const {reviewedEvidenceDigest}=await import('../source/.build/src/iceo/reviewed-event-briefs.js');
 const {prepareNewsroomCatalog,withPreparedEditorialReadings}=await import('../source/.build/src/iceo/newsroom-preparation.js');
 let newsroomRows=[],releaseNewsroom,heldNewsroomLocale=null,newsroomMode='attached',catalogueRequests=0,newsroomPageRequests=0;
 const newsroom={
  get catalogueRequests(){return catalogueRequests;},
  get pageRequests(){return newsroomPageRequests;},
  async activate(mode='legacy'){
   assert.ok(['legacy','attached'].includes(mode));newsroomMode=mode;catalogueRequests=0;newsroomPageRequests=0;
   const targets=[selected.items.find(item=>item.card.id===english.id),grouped];
   assert.equal(grouped.story.basis,'matching-headlines','similar headlines alone cannot authorize a shared editorial reading');
   newsroomRows=await Promise.all(targets.map(async(item,index)=>{
    const sources=[item,...(item.story?.related??[])];
    const row={key:item.story?.key??item.key,url:item.card.sourceUrl,evidenceSha256:await reviewedEvidenceDigest(sources),
     title:index?'Trei surse descriu același eveniment în scenariul de test':'Cercetătorii au prezentat rezultatele unui nou studiu despre calculul cuantic',
     summary:index?'Acest rezumat controlat verifică textul afișat pe card și păstrează accesul la publicațiile originale.':'Articolul de test prezintă un rezultat al cercetării în domeniul calculului cuantic și trimite cititorii la publicația originală.',
     evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Controlled loopback fixture.'}))};
    return {...row,revision:'ro-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)};
   }));
   if(mode==='legacy')this.hold('ro');
   else this.release();
   const checked=await prepareNewsroomCatalog({version:1,locale:'ro',rows:newsroomRows});
   assert.deepEqual(checked.rows.map(row=>row.revision),newsroomRows.map(row=>row.revision),'both controlled rows must pass actual language preparation before testing evidence admission');
   return targets.map((item,index)=>({...newsroomRows[index],cardKey:item.key,applicable:!item.story,
    sources:[...new Set([item,...(item.story?.related??[])].map(source=>source.card.sourceUrl))].sort()}));
  },
  renew(){
   const revision=++updateRevision,renewed=epoch(cards,[],{now,id:String(revision),revision});
   memory.epochs.set(renewed.epoch,renewed);memory.latest=renewed.epoch;
  },
  hold(locale){this.release();heldNewsroomLocale=locale;this.pending=new Promise(resolve=>{releaseNewsroom=resolve;});},
  release(){releaseNewsroom?.();heldNewsroomLocale=null;this.pending=null;},
  reset(){this.release();newsroomRows=[];newsroomMode='attached';catalogueRequests=0;memory.latest=stored.epoch;},
  async response(url){
   catalogueRequests++;
   const locale=url.searchParams.get('lang'),prepared=url.searchParams.has('prepared'),keys=[...url.searchParams.keys()];
   const valid=keys.length===(prepared?3:2)&&new Set(keys).size===keys.length&&keys.every(key=>['view','lang','prepared'].includes(key))
    &&url.searchParams.get('view')==='readings'&&(!prepared||url.searchParams.get('prepared')==='1');
   const value=valid?parseNewsroomReadings({version:1,locale,rows:locale==='ro'?newsroomRows:[]},locale):null;
   if(!value)return {status:400,value:{error:'NEWSROOM_INVALID'}};
   if(locale===heldNewsroomLocale)await this.pending;
   return {status:200,value:prepared?await prepareNewsroomCatalog(value):value};
  },
  async prepare(page,url){
   // Explicit legacy-transport compatibility scenario only. Ordinary reader
   // fixtures exercise the negotiated preparation code, not fabricated receipts.
   if(newsroomMode==='legacy'||!['2','3','4'].includes(url.searchParams.get('readingFields')))return page;
   const value=parseNewsroomReadings({version:1,locale:page.language,rows:page.language==='ro'?newsroomRows:[]},page.language);
   assert.ok(value);
   return withPreparedEditorialReadings(page,value);
  },
 };
 const observedBrowse={
  activateGeography(){
   updates.reset();
   const located=(index,title)=>{
    const card={...article(index,{now,language:'en',category:'03000000'}),title,
     boundary:'Synthetic event-location evidence for offline browser QA.'};
    card.contentHash=hash(cardContent(card));return card;
   };
   const cityReport=located(961,'Incendiu în cartierul Drumul Taberei din București');
   const countryReport=located(962,'Floods in Romania close roads in several counties');
   const geographicCards=finiteNfLayoutCards({reports,article,hash,cardContent,newsSources:NEWS_SOURCES,now});
   activeCards=[...geographicCards,cityReport,countryReport];
   const revision=++updateRevision,edition=epoch(activeCards,[],{now,id:String(revision),revision});
   memory.epochs.set(edition.epoch,edition);memory.latest=edition.epoch;
   return {cityId:cityReport.id,nationalId:countryReport.id};
  },
  async activate(category='all'){
   updates.reset();
   const page=await service.read({language:'ro',cityId:city.id,filter:category,cursor:null,period:'today',sourceScope:'all',selection:'browse'});
   activeStoryCount=page.items.length;if(category==='all')activeBrowse=page;return {category,count:page.items.length};
  },
  get sourceOnly(){return sourceOnly.map(source=>{
   const item=selected.items.find(value=>value.card.id===source.id);assert.ok(item,'observed source is independently represented in the original browse corpus');
   return {...source,category:item.category??'other'};
  });},
 };
 const layout={
  async activate(){
   const checked=Date.now(),records=finiteNfLayoutCards({reports,article,hash,cardContent,newsSources:NEWS_SOURCES,now:checked});
   const revision=++updateRevision,value=epoch(records,[],{now:checked,id:String(revision),revision});
   memory.epochs.set(value.epoch,value);memory.latest=value.epoch;activeCards=records;activeNow=checked;lastNewsEpoch=null;
   const page=await service.read({language:'ro',cityId:city.id,filter:'all',cursor:null,period:'today',sourceScope:'all',selection:'nf'});
   const group=assertFiniteNfLayout(page,reports,newsSelectionIdentity);assert.equal(group.story.key,grouped.story.key);
   const browse=await service.read({language:'ro',cityId:city.id,filter:'all',cursor:null,period:'today',sourceScope:'all',selection:'browse'});
    assert.equal(browse.total,7);assert.equal(browse.articleTotal,9);assert.equal(browse.nextCursor,null);
    activeStoryCount=browse.total;activeNf=page;activeBrowse=browse;layoutActive=true;return {epoch:value.epoch,storyCount:browse.total};
  },
  reset(){layoutActive=false;updates.reset();},
 };
 let ownedCatalogue=null,ownedEligible=[],ownedExcluded=[],ownedMode='all';
 const owned={
  get catalogueModule(){
   if(ownedCatalogue===null)return null;
   const records=ownedMode==='negative'?ownedCatalogue.filter(card=>ownedExcluded.includes(card.id)):ownedCatalogue;
   return "import {validateKnowledgeCatalog} from './knowledge.js';\nexport const KNOWLEDGE_CARDS=Object.freeze(validateKnowledgeCatalog("+JSON.stringify(records)+"));\n";
  },
  get eligibleIds(){return [...ownedEligible];},
  get excludedIds(){return [...ownedExcluded];},
  setMode(mode){assert.ok(['negative','all'].includes(mode));ownedMode=mode;},
  async activate(newsCount=20,{motion=false}={}){
   assert.ok(Number.isInteger(newsCount)&&newsCount>=0&&newsCount<=20,'owned fixture news count is bounded');
   const checked=Date.now(),day=newsDayWindow(checked,city.timezone),start=Date.parse(day.start);
   const fixtureCopy=(language,index)=>({title:'Controlled '+language+' editorial fixture '+index,explanation:'Synthetic loopback QA text, not live editorial evidence.',connection:'Only for calendar eligibility and exposure testing.'});
   const fixtureCard=(index,publishAt,reviewedAt)=>({
    kind:'knowledge',id:'qa-calendar-editorial-'+index,revision:1,category:'13000000',format:'did-you-know',
    topic:{en:'QA fixture',ro:'QA fixture',it:'QA fixture'},source:{publisher:'Controlled QA fixture',url:'https://science.nasa.gov/qa-calendar-fixture-'+index},
    copy:Object.fromEntries(['en','ro','it'].map(language=>[language,fixtureCopy(language,index)])),
    // The keyboard retry returns a successful Arabic edition. Supply an eligible Arabic interlude.
    readingEditions:{ar:{topic:'اختبار',title:'بطاقة اختبار رقم '+index,explanation:'نص تجريبي للتحقق من ترتيب البطاقات.',connection:'هذه البطاقة مخصّصة لاختبار التقويم والعرض.'}},
    reviewedAt:new Date(reviewedAt).toISOString(),reviewBy:new Date(start+7*86400000).toISOString(),
    ...(publishAt===null?{}:{publishAt:new Date(publishAt).toISOString()}),
   });
   const records=[...Array.from({length:4},(_,i)=>fixtureCard(i+1,start,start-2*86400000)),fixtureCard(5,start-1,start-2*86400000),fixtureCard(6,null,start),fixtureCard(7,null,start-2*86400000)];
   ownedCatalogue=validateKnowledgeCatalog(records);
   assert.equal(ownedCatalogue.length,records.length,'loopback-only records pass the actual structural contract');
   ownedEligible=records.slice(0,4).map(card=>card.id);ownedExcluded=records.slice(4).map(card=>card.id);ownedMode='all';
   const titles=motion?[
    'Controlled science fixture: Astronomers measure a comet spectrum at Harbour observatory',
    'Controlled science fixture: Physicists detect a superconducting signal in a quartz laboratory',
    'Controlled science fixture: Biologists map a deep ocean microorganism in the amber expedition',
    'Controlled science fixture: Chemists identify a copper catalyst reaction in a sealed chamber',
    'Controlled science fixture: Geologists date a granite crystal formation in the northern canyon',
    'Controlled science fixture: Researchers sequence a cedar genome in a controlled forest study',
    'Controlled science fixture: Astronomers photograph the silver nebula with a new telescope',
    'Controlled science fixture: Physicists characterize a violet photon detector at low temperature',
    'Controlled science fixture: Biologists record a willow insect migration in the river laboratory',
    'Controlled science fixture: Chemists synthesize a pearl polymer with a measured molecular chain',
    'Controlled science fixture: Geologists analyze the basalt layers beneath the coral island',
    'Controlled science fixture: Researchers identify a hazel protein structure using spectroscopy',
    'Controlled science fixture: Astronomers calculate the orbit of a distant emerald moon',
    'Controlled science fixture: Physicists measure a sapphire magnetic transition in a vacuum',
    'Controlled science fixture: Biologists compare the birch cell response to a laboratory stimulus',
    'Controlled science fixture: Chemists observe a zinc electrolyte diffusion in a glass vessel',
    'Controlled science fixture: Geologists reconstruct the limestone history of the western ridge',
    'Controlled science fixture: Researchers document a maple fossil specimen in the sandstone archive',
    'Controlled science fixture: Astronomers estimate the mass of the falcon stellar cluster',
    'Controlled science fixture: Physicists demonstrate a tungsten particle sensor in a controlled experiment',
   ]:[
    'Controlled fixture: Harbour observatory records a distant blue comet',
    'Controlled fixture: Cedar library opens its restored manuscript collection',
    'Controlled fixture: Amber town starts a riverbank wetland project',
    'Controlled fixture: Quartz laboratory demonstrates a superconducting sensor',
    'Controlled fixture: Willow school awards its robotics scholarship',
    'Controlled fixture: Copper museum presents prehistoric pottery fragments',
    'Controlled fixture: Juniper theatre announces an original chamber opera',
    'Controlled fixture: Maple hospital publishes its neonatal equipment report',
    'Controlled fixture: Silver tram operator restores the eastern route',
    'Controlled fixture: Oak cooperative develops a drought-tolerant grain',
    'Controlled fixture: Violet university maps a newly identified marine species',
    'Controlled fixture: Granite archive releases historic postal maps',
    'Controlled fixture: Birch council approves an accessible swimming pool',
    'Controlled fixture: Pearl festival publishes its documentary programme',
    'Controlled fixture: Falcon astronomers measure a remote stellar orbit',
    'Controlled fixture: Linden conservatory repairs its concert organ',
    'Controlled fixture: Moss institute catalogs freshwater insect habitats',
    'Controlled fixture: Coral engineers present an electric ferry prototype',
    'Controlled fixture: Hazel foundation translates a medieval poetry volume',
    'Controlled fixture: Slate researchers measure glacier sediment layers',
   ];
   const published=ownedPublicationTimes(checked,start,newsCount);
   activeCards=titles.slice(0,newsCount).map((title,index)=>{
    const original=article(2000+index,{now:checked,language:'en',published:published[index]});
    const science=motion?NEWS_SOURCES.find(source=>source.id==='news-science'&&source.topic==='science'):null;
    if(motion)assert.ok(science,'motion fixtures use the actual registered science/topic binding');
    const card={...original,title,...(science?{topic:science.topic,sourceIds:[science.id]}:{}),boundary:'Synthetic distinct event for controlled browser acceptance; not a real article or live source check.'};
    card.contentHash=hash(cardContent(card));return card;
   });
   activeNow=checked;layoutActive=false;
   const revision=++updateRevision,ownedEpoch=epoch(activeCards,[],{now:checked,id:String(revision),revision});
   memory.epochs.set(ownedEpoch.epoch,ownedEpoch);memory.latest=ownedEpoch.epoch;
   const selectedOwned=await service.read({language:'ro',cityId:city.id,filter:'all',cursor:null,period:'today',sourceScope:'all'});
   assert.equal(selectedOwned.articleTotal,newsCount,'owned-card mode contains the requested number of controlled original articles');
   assert.equal(selectedOwned.total,newsCount,'the real service keeps every synthetic event distinct');
   assert.equal(selectedOwned.items.length,newsCount,'one real page provides every controlled story');
   assert.equal(new Set(selectedOwned.items.map(item=>item.key)).size,newsCount,'every controlled page identity is distinct');
   if(motion)assert.ok(selectedOwned.items.every(item=>item.category==='13000000'),'every explicitly synthetic motion record belongs to Science under the actual classifier');
   const finiteOwned=await service.read({language:'ro',cityId:city.id,filter:'all',cursor:null,period:'today',sourceScope:'all',selection:'nf'});
   assert.equal(finiteOwned.total,newsCount>0?1:0,'repeated raw topic and primary publisher yield at most one NF story');
   activeStoryCount=selectedOwned.items.length;activeNf=finiteOwned;activeBrowse=selectedOwned;
   return {epoch:ownedEpoch.epoch,storyCount:activeStoryCount,originals:selectedOwned.articleTotal};
  },
  async browse(category,period='recent'){
   const page=await service.read({language:'ro',cityId:city.id,filter:category,cursor:null,period,sourceScope:'all',selection:'browse'});
   activeStoryCount=page.items.length;if(category==='all')activeBrowse=page;return {category,count:page.items.length};
  },
  reset(){ownedCatalogue=null;ownedEligible=[];ownedExcluded=[];ownedMode='all';updates.reset();},
 };
 // A bounded real-service corpus, isolated from the observed originals and Knowledge catalog.
 const continuation={
  active:false,receipts:[],expected:[],currentEpoch:null,initialCards:[],firstPage:null,
  async publish(cardsToPublish,{purgePrevious=false}={}){
   const checked=Date.now(),previous=this.currentEpoch,revision=++updateRevision;
   const value=epoch(cardsToPublish,[],{now:checked,id:String(revision),revision});
   memory.epochs.set(value.epoch,value);memory.latest=value.epoch;
   if(purgePrevious&&previous!==null)memory.epochs.delete(previous);
   activeCards=cardsToPublish;activeNow=checked;layoutActive=true;lastNewsEpoch=null;this.currentEpoch=value.epoch;
   const request={language:'ro',cityId:city.id,countryCode:city.countryCode,geographicHome:true,filter:'all',cursor:null,period:'recent',sourceScope:'all',selection:'browse',pageLease:true,positionLease:true};
   const pages=[];let page=await service.read(request);this.firstPage=page;activeBrowse=page;activeStoryCount=page.items.length;
   for(let round=0;round<4;round++){
    pages.push(page);if(page.nextCursor===null)break;
    page=await service.read({...request,cursor:page.nextCursor});
   }
   assert.equal(pages.at(-1).nextCursor,null,'the controlled corpus fits the explicit four-page service budget');
   this.expected=pages.flatMap(page=>page.items).map(item=>({key:item.key,id:item.card.id,apiStory:item.story?.key??item.key,
    domStory:item.story?.key??(item.kind==='global'?'article:'+item.card.identity:item.key),
    category:item.category??'other',urls:[...new Set([item.card,...(item.story?.related??[]).map(source=>source.card)].map(card=>card.sourceUrl))]}));
   assert.equal(this.expected.length,this.firstPage.total,'actual signed cursors expose every controlled story');
   assert.equal(new Set(this.expected.map(item=>item.apiStory)).size,this.expected.length,'the actual grouping engine keeps every controlled API event distinct');
   assert.equal(new Set(this.expected.map(item=>item.domStory)).size,this.expected.length,'the actual reader keeps every controlled DOM story distinct');
   return {epoch:value.epoch,total:this.expected.length,originals:this.firstPage.articleTotal,pageSize:this.firstPage.items.length,pageSizes:pages.map(page=>page.items.length)};
  },
  async activate(){
   await owned.activate(20);owned.setMode('all');
   const checked=Date.now(),categories=['13000000','05000000','04000000','06000000','07000000','15000000'];
   const synthetic=Array.from({length:44},(_,index)=>article(6000+index,{now:checked,language:'en',category:categories[index%categories.length],
    published:checked-30_000-index*1000,boundary:'Synthetic isolated continuation acceptance record; not a real article or live source check.'}));
   this.initialCards=[...reports,...synthetic];this.receipts=[];this.active=true;
   const result=await this.publish(this.initialCards);
   assert.equal(result.total,45);assert.equal(result.originals,47);assert.equal(result.pageSizes.length,3);
   return result;
  },
  async advance({purgePrevious=false}={}){
   const checked=Date.now(),fresh=article(6900,{now:checked,language:'en',category:'13000000',published:checked-1000,
    boundary:'Synthetic newly published continuation acceptance record; not a real article or live source check.'});
   const result=await this.publish([...this.initialCards,fresh],{purgePrevious});
   assert.equal(result.total,46);assert.equal(result.originals,48);return {...result,newId:fresh.id};
  },
  record(url,status,page,requestedAt=Date.now(),retryAfterSeconds=null){
   if(!this.active)return;
   assert.ok(this.receipts.length<32,'continuation acceptance has an explicit per-session request budget');
   this.receipts.push({query:Object.fromEntries(url.searchParams),requestUrl:url.pathname+url.search,requestedAt,respondedAt:Date.now(),retryAfterSeconds,status,error:page.error??null,
    selection:page.selection??'browse',epoch:page.epoch??null,revision:page.revision??null,startedAt:page.startedAt??null,positionLease:page.positionLease===true,language:page.language??null,
    cityId:page.cityId??null,countryCode:page.countryCode??null,filter:page.filter??null,sourceScope:page.sourceScope??null,
    period:page.period??null,day:page.day??null,keys:page.items?.map(item=>item.key)??[],nextCursor:page.nextCursor??null});
  },
  reset(){this.active=false;this.receipts=[];this.expected=[];this.currentEpoch=null;this.firstPage=null;this.initialCards=[];loadingTransport.unavailableOnce=false;owned.reset();},
 };
 // Explicit loopback-only transport states for loading acceptance.
 const loadingTransport={
  mode:'ready',waiting:[],requests:0,cursorRequests:0,unavailableOnce:false,
  recoverNextCursor(){assert.equal(this.unavailableOnce,false);this.unavailableOnce=true;},
  set(mode){
   assert.ok(['ready','pending','error'].includes(mode));
   this.mode=mode;
   if(mode!=='pending')for(const resolve of this.waiting.splice(0))resolve(mode);
  },
  async gate(url){
   this.requests++;
   if(url.pathname==='/api/news-page'&&url.searchParams.has('cursor'))this.cursorRequests++;
   return this.mode==='pending'?new Promise(resolve=>this.waiting.push(resolve)):this.mode;
  },
 };
 return {city,estimatedCity:true,groupKey:grouped.story.key,urls:reports.map(card=>card.sourceUrl),titles:reports.map(card=>card.title),get storyCount(){return activeStoryCount;},articleTotal:selected.articleTotal,
  get sourceOnly(){return layoutActive?[]:sourceOnly;},get finiteIdentities(){return activeNf?nfIdentities(activeNf):[];},get browseIdentities(){return activeBrowse?nfIdentities(activeBrowse):[];},layout,observedBrowse,observedNfStoryCount:observedNf.total,observedBrowseStoryCount:selected.total,
  localIds,updates,owned,continuation,countryHint,newsroom,loading:loadingTransport,get localExpected(){return localExpected();},get localRequests(){return localRequests;},
  async activateLocalHeadline(){
   const {parseLocalNews}=await import('../source/.build/src/local/news-service.js');
   const checked=Date.now(),stamp=new Date(checked).toISOString();
   const record=localNewsFixture(1,{now:checked,published:checked});
   const source=record.snapshot.sources.find(value=>value.count===1);
   assert.ok(source,'the existing local fixture supplies its registered source');
   const title='București: în această dimineață, călătorii care merg către școală sau către locul de muncă vor putea folosi autobuzele care circulă în ambele sensuri, iar stațiile de lângă piața centrală vor fi deschise până la sfârșitul zilei';
   const sourceUrl='https://b365.ro/program-control-123450/';
   const body='<rss version="2.0"><channel><title>B365</title><link>https://b365.ro/</link>'
    +'<item><title>'+title+'</title><link>'+sourceUrl+'</link><pubDate>'
    +new Date(checked).toUTCString()+'</pubDate></item></channel></rss>';
   const parsed=parseLocalNews(body,source.sourceId,record.city,stamp,checked,{full:true});
   assert.equal(parsed.articles.length,1,'the real parser accepts one controlled local publication');
   assert.equal(parsed.articles[0].title,title,'the parser retains the complete controlled headline');
   record.snapshot.articles=parsed.articles;
   const revision=++updateRevision;
   const localEpoch=epoch([],[record],{now:checked,id:String(revision),revision});
   memory.epochs.set(localEpoch.epoch,localEpoch);memory.latest=localEpoch.epoch;
   activeCards=[];activeNow=checked;activeStoryCount=1;lastNewsEpoch=null;layoutActive=false;
   const selectedLocal=await service.read({language:'ro',cityId:city.id,filter:'all',cursor:null,period:'today',sourceScope:'all',selection:'nf'});activeNf=selectedLocal;
   assert.equal(selectedLocal.total,1,'the actual page service exposes the controlled local story');
   assert.equal(selectedLocal.items[0].nativeReading?.locale,'ro','the actual native-language check certifies this long Romanian headline');
   return {title,sourceUrl};
  },
  setLocalExpansion(enabled){
   assert.equal(typeof enabled,'boolean');
   localIds.splice(2,localIds.length-2,...(enabled?Array.from({length:8},(_,index)=>'bucharest:arcub:'+hash('https://arcub.ro/eveniment/controlled-agenda-'+(index+1)).slice(0,24)):[]));
   servedLocal=localSnapshot(Date.now());
  },
  photo(url){
   const reference=parseArticlePhotoReference(url.pathname+url.search),card=servedLocal.cards.find(value=>value.id===reference?.id);
   return reference&&card&&reference.cityId===city.id&&card.id===localIds[2]&&card.kind==='event'
    &&card.photoRevision===reference.revision&&card.photoRevision!==card.context?.documentHash?localPhotoPixels:null;
  },
  async response(url){
   const requestedAt=Date.now();
   if(url.pathname==='/api/news-page'&&url.searchParams.get('view')==='readings'){
    const reply=await newsroom.response(url);countryHint.recordCatalog(reply);return reply;
   }
   const countryAttempt=url.pathname==='/api/news-page'?countryHint.attempt(url):null;
   if(['/api/iceo','/api/news-page'].includes(url.pathname)&&await loadingTransport.gate(url)==='error'){
    const value={error:'DLKT_CONTROLLED_LOADING_FAILURE'};
    if(url.pathname==='/api/news-page')continuation.record(url,503,value,requestedAt);
    return {status:503,value};
   }
   if(url.pathname==='/api/news-page'&&url.searchParams.has('cursor')&&loadingTransport.unavailableOnce){
    assert.equal(continuation.active,true,'the temporary 503 exists only inside controlled continuation acceptance');
    loadingTransport.unavailableOnce=false;
    const value={error:'NEWS_CORPUS_UNAVAILABLE'};
    continuation.record(url,503,value,requestedAt,1);return {status:503,value,retryAfterSeconds:1};
   }
   if(url.pathname==='/api/places'&&url.searchParams.get('hint')==='1')return {status:200,value:countryHint.active?await countryHint.hint():{city,countryCode:city.countryCode,estimated:true}};
   if(url.pathname==='/api/places'){const candidates=countryHint.candidates(url);if(candidates)return {status:200,value:candidates};}
   if(url.pathname==='/api/places'&&url.searchParams.get('id')===city.id)return {status:200,value:{cities:[city],cityAliases:[]}};
   if(url.pathname==='/api/local'){
    if(url.searchParams.get('city')!==city.id)return {status:400,value:{error:'DLKT_QA_LOCAL_CITY_INVALID'}};
    servedLocal=localSnapshot(Date.now());localRequests++;return {status:200,value:servedLocal};
   }
   if(url.pathname==='/api/iceo')return {status:200,value:snapshot(activeCards,activeNow)};
   if(url.pathname==='/api/news-page'){
    newsroomPageRequests++;
    try{
     const cursor=parseNewsSourcesRequest(url);
     const original=cursor===null?await service.read(parseNewsPageRequest(url)):await service.readSources(cursor);
     const value=cursor===null?await newsroom.prepare(original,url):original;
     if(cursor===null){
      lastNewsEpoch=value.epoch;if(value.selection==='nf'&&value.filter==='all')activeNf=value;
      if((value.selection??'browse')==='browse'&&value.filter==='all')activeBrowse=value;
      countryHint.record(url,value,countryAttempt);continuation.record(url,200,value,requestedAt);
     }
     return {status:200,value};
    }catch(error){
     if(!(error instanceof NewsPageError))throw error;
     const status=error.code==='NEWS_EDITION_EXPIRED'?410:error.code==='NEWS_CORPUS_UNAVAILABLE'?503:400;
     const value={error:error.code};continuation.record(url,status,value,requestedAt);return {status,value};
    }
   }
   return {status:503,value:{error:'DLKT_OFFLINE_UI_QA_ONLY'}};
  }};
}


async function selectControlledEdition(call,fixture,category='complete',language='ro',period='today'){
 const {t}=await import('../source/.build/src/i18n/locale.js');
 const expectedCity=fixture.city.id==='683506'&&fixture.city.countryCode==='RO'?t(language,'bucharestName'):fixture.city.name;
 for(let attempt=0;attempt<60;attempt++){
  if(await evaluate(call,"Boolean(document.querySelector('#reader-language option[value=\"ro\"]')&&document.querySelector('#home-news-source-scope'))"))break;
  if(attempt===59)throw Error('DLKT_UI_READER_CONTROLS_TIMEOUT');await pause(100);
 }
 await focusSelector(call,'#reader-language');
 await evaluate(call,'(()=>{const picker=document.querySelector("#reader-language");picker.value='+JSON.stringify(language)+';picker.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
 await keyboard(call,'Escape');
 await focusSelector(call,'#home-news-period');
 await evaluate(call,'(()=>{const period=document.querySelector("#home-news-period"),category=document.querySelector("#home-news-category");period.value='+JSON.stringify(period)+';period.dispatchEvent(new Event("change",{bubbles:true}));category.value='+JSON.stringify(category)+';category.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
 await focusSelector(call,'#home-news-apply');await keyboard(call,'Enter');
 for(let attempt=0;attempt<80;attempt++){
  const current=await evaluate(call,'(()=>{const root=document.querySelector("#discovery-cards");return {period:document.querySelector("#home-news-period")?.value,category:document.querySelector("#home-news-category")?.value,scope:root?.dataset.sourceScope,busy:root?.getAttribute("aria-busy"),count:root?.querySelectorAll("article[data-news-stream-key]:not([data-knowledge-id])").length,city:document.querySelector("#glance-city-label")?.textContent,localIds:[...document.querySelectorAll("#home-local-cards article[data-local-id]")].map(card=>card.dataset.localId)};})()');
  if(current.period===period&&current.category===category&&current.scope==='all'&&current.busy==='false'&&current.count===fixture.storyCount&&current.city===expectedCity&&JSON.stringify(current.localIds)===JSON.stringify(fixture.localIds))return;
  if(attempt===79)throw Error('DLKT_UI_NEWS_FIXTURE_TIMEOUT_'+JSON.stringify(current));await pause(100);
 }
}

async function verifyNewsroomEdition(call,origin,fixture){
 const expected=await fixture.newsroom.activate();
 const read=()=>evaluate(call,'('+readVisibleNews.toString()+')()');
 async function waitFor(locale,reader){
  const deadline=Date.now()+12_000;
  do{
   const snapshot=await read();
   if(snapshot.locale===locale&&snapshot.newsroom===reader
    &&(reader==='pending'||snapshot.busy==='false'&&expected.every(row=>snapshot.cards.some(card=>card.key===row.cardKey))))return snapshot;
   await pause(50);
  }while(Date.now()<deadline);
  throw Error('DLKT_QA_NEWSROOM_'+locale+'_'+reader+'_TIMEOUT');
 }
 const switchLanguage=locale=>evaluate(call,'(()=>{const picker=document.querySelector("#reader-language");picker.value='
  +JSON.stringify(locale)+';picker.dispatchEvent(new Event("change",{bubbles:true}));return picker.value;})()');
 try{
  await call('Page.navigate',{url:origin+completeEditionPath+'&lang=ro'});
  const initial=await waitFor('ro','pending');
  assert.equal(initial.cards.length,0,'first paint waits for the selected language catalog');
  assert.equal(initial.busy,'true');
  fixture.newsroom.release();
  const first=await waitFor('ro','ready');
  const identities=first.cards.map(card=>[card.key,card.sources]);
  const key=expected.find(row=>row.applicable).cardKey;
  const sourceSelector='article[data-news-stream-key="'+key+'"] > details.evidence > summary';
  const open=await evaluate(call,'(()=>{const summary=document.querySelector('+JSON.stringify(sourceSelector)+');summary.focus();summary.click();window.__qaSourceDisclosure=summary;return summary.parentNode.open&&document.activeElement===summary;})()');
  assert.ok(open,'the reviewed card retains access to its original');
  fixture.newsroom.hold('ro');fixture.newsroom.renew();
  await evaluate(call,"document.querySelector('#discovery-refresh').click();true");
  const refreshing=await waitFor('ro','pending');
  assert.deepEqual(refreshing.cards.map(card=>[card.key,card.sources]),identities,'already presented cards remain available during revalidation');
  assert.ok(await evaluate(call,'window.__qaSourceDisclosure.isConnected && window.__qaSourceDisclosure.parentNode.open && document.activeElement===window.__qaSourceDisclosure'));
  fixture.newsroom.release();
  await waitFor('ro','ready');
  assert.ok(await evaluate(call,'window.__qaSourceDisclosure.isConnected && window.__qaSourceDisclosure.parentNode.open && document.activeElement===window.__qaSourceDisclosure'),
   'a fresh receipt with the same reviewed copy preserves the article, its open original and focus');
  const pageRequestsBeforeLanguages=fixture.newsroom.pageRequests;
  for(const [index,locale] of ['ro','fr','ro'].entries()){
   if(index>0){
    fixture.newsroom.hold(locale);
    await switchLanguage(locale);
    const pending=await waitFor(locale,'pending');
    assert.deepEqual(pending.cards.map(card=>[card.key,card.sources]),identities,'a language-only wait keeps the current events and original links available');
    assert.equal(pending.busy,'true');
    fixture.newsroom.release();
   }
   const state=await waitFor(locale,'ready');
   assert.deepEqual(state.cards.map(card=>[card.key,card.sources]),identities);
   assert.equal(fixture.newsroom.pageRequests,pageRequestsBeforeLanguages,'a language change must not request a replacement news edition');
   for(const row of expected){
    const card=state.cards.find(card=>card.key===row.cardKey);
    if(locale==='fr'||!row.applicable){assert.notEqual(card.reviewed,row.revision);continue;}
    assert.deepEqual([card.title.text,card.titleLang,card.summary?.text,card.summary?.lang,card.reviewed],
     [row.title,locale,row.summary,locale,row.revision]);
    assert.ok(card.credit.includes('DLKT'));assert.deepEqual(card.sources,row.sources);
   }
  }
  return {locales:['ro','fr','ro'],drawnReviewedCards:expected.filter(row=>row.applicable).length,
   matchingHeadlinesExcluded:true,firstPaintChecked:true,sourceDisclosurePreserved:true,sameOrderAndOriginals:true};
 }finally{fixture.newsroom.reset();}
}
/** Exercise the real compiled preparation and presentation paths with modern
 * page-bound evidence. Keep the legacy pending/disclosure regression separate. */
async function verifyAttachedNewsroomEdition(call,origin,fixture){
 const expected=await fixture.newsroom.activate('attached');
 const read=()=>evaluate(call,'('+readVisibleNews.toString()+')()');
 const wait=async(locale)=>{
  const deadline=Date.now()+12_000;
  do{
   const state=await read();
   if(state.locale===locale&&state.newsroom==='ready'&&state.busy==='false'
     &&expected.every(row=>state.cards.some(card=>card.key===row.cardKey)))return state;
   await pause(50);
  }while(Date.now()<deadline);
  throw Error('DLKT_QA_ATTACHED_NEWSROOM_TIMEOUT_'+locale);
 };
 try{
  await call('Page.navigate',{url:origin+completeEditionPath+'&lang=ro'});
  let identities,pageRequests;
  for(const [index,locale] of ['ro','fr','ro'].entries()){
   if(index>0){
    await focusSelector(call,'#reader-language');
    await evaluate(call,'(()=>{const picker=document.querySelector("#reader-language");picker.value='+JSON.stringify(locale)+';picker.dispatchEvent(new Event("change",{bubbles:true}));return picker.value;})()');
    await keyboard(call,'Escape');
   }
   const state=await wait(locale),actual=state.cards.map(card=>[card.key,card.sources]);
   if(index===0){identities=actual;pageRequests=fixture.newsroom.pageRequests;}
   else assert.deepEqual(actual,identities,'prepared reading does not reorder originals');
   assert.equal(fixture.newsroom.pageRequests,pageRequests,'prepared-language changes keep the same transport edition');
   for(const row of expected){
    const card=state.cards.find(card=>card.key===row.cardKey);
    if(locale!=='ro'||!row.applicable){assert.notEqual(card.reviewed,row.revision);continue;}
    assert.deepEqual([card.title?.text,card.titleLang,card.summary?.text,card.summary?.lang,card.reviewed],
      [row.title,locale,row.summary,locale,row.revision]);
    assert.deepEqual(card.sources,row.sources);assert.ok(card.credit.includes('DLKT'));
   }
   assert.equal(fixture.newsroom.catalogueRequests,index===0?0:1,'only the locale absent from this unchanged page requests its matching catalogue');
  }
  return {locales:['ro','fr','ro'],preparedPairs:expected.filter(row=>row.applicable).length,matchingHeadlinesExcluded:true,independentCatalogueRequests:1,sameOrderAndOriginals:true,sameTransportEdition:true};
 }finally{fixture.newsroom.reset();}
}
/** Run inside Chrome: actual layout and computed styles, without replacing production DOM. */
function readerPresentationProbe(){
 const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
 const visible=node=>Boolean(node)&&!node.hidden&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden'&&getComputedStyle(node).display!=='none';
 const ink=(node,owner)=>{
  const range=document.createRange();range.selectNodeContents(node);
  const parts=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0),r=range.getBoundingClientRect(),b=owner.getBoundingClientRect();
  return {text:node.textContent,fits:parts.length>0&&r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1,
   oneLine:parts.length>0&&Math.max(...parts.map(r=>r.top))<Math.min(...parts.map(r=>r.bottom)),...rect(node)};
 };
 const atoms=selector=>[...document.querySelectorAll(selector)].filter(visible).map(node=>ink(node,node.closest('button')));
 const refresh=document.getElementById('discovery-refresh'),filter=document.getElementById('home-news-options-toggle'),toolbar=document.getElementById('home-news-toolbar');
 const heading=document.querySelector('#discovery .discovery-heading'),title=document.getElementById('entry-title'),selection=document.getElementById('home-news-selection'),progress=document.getElementById('home-news-progress');
 const bar=rect(toolbar),style=getComputedStyle(toolbar),topBorder=parseFloat(style.borderTopWidth),bottomBorder=parseFloat(style.borderBottomWidth);
 const controls=[refresh,filter].map(node=>{
  const iconOnly=node===refresh&&getComputedStyle(node).fontSize==='0px',icon=getComputedStyle(node,'::before');
  const iconPainted=iconOnly&&parseFloat(icon.width)>=18&&parseFloat(icon.height)>=18&&(String(icon.maskImage).includes('url(')||String(icon.webkitMaskImage).includes('url('));
  const accessibleLabel=node.getAttribute('aria-label')??node.textContent?.trim()??'';
  return {id:node.id,...ink(node,node),iconOnly,iconPainted,accessibleLabel,badge:node.dataset.updateCount??null,
   labelFits:iconOnly?iconPainted&&Boolean(accessibleLabel)&&accessibleLabel===node.textContent:ink(node===filter?document.getElementById('home-news-options-label'):node,node).fits,
   scrollFits:node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1};
 });
 const direction=document.documentElement.dir||'ltr';
 const calendar=document.getElementById('glance-date'),locale=document.documentElement.lang||'ro';
 const weekday=/^\d{4}-\d\d-\d\d$/u.test(calendar.dateTime)?new Intl.DateTimeFormat(locale,{timeZone:'UTC',weekday:'long'}).format(new Date(calendar.dateTime+'T12:00:00Z')).replace(/^\p{L}/u,letter=>letter.toLocaleUpperCase(locale)):null;
 return {scope:'actual rendered header geometry; read-only',language:locale,direction,documentWidth:document.documentElement.scrollWidth,controls,topBorder,bottomBorder,
  heading:rect(heading),title:ink(title,title),date:{text:calendar.textContent,day:calendar.dateTime,weekday},
  actionGap:direction==='rtl'?controls[0].left-controls[1].right:controls[1].left-controls[0].right,
  titleGap:direction==='rtl'?rect(title).left-Math.max(...controls.map(control=>control.right)):Math.min(...controls.map(control=>control.left))-rect(title).right,
  clearance:{refreshToRule:bar.top-controls[0].bottom,filterToRule:bar.top-controls[1].bottom,
   ruleToSelection:rect(selection).top-bar.top-topBorder,progressToRule:bar.bottom-bottomBorder-rect(progress).bottom},
  weather:atoms('#glance-weather-quick .glance-temperature'),rangeEnd:atoms('#glance-weather-quick .glance-range-end'),currency:atoms('#glance-forex-quick .glance-currency')};
}
function assertReaderPresentation(probe,width,{balanced=false,romanian=false,forex=false}={}){
 try{
 assert.ok(probe.documentWidth<=width+2,'presentation has no horizontal overflow at '+width+'px');
 assert.equal(probe.controls.length,2);
 for(const control of probe.controls){
  assert.ok(control.width>=43.5&&control.height>=43.5,'header control has a 44px target: '+control.id);
  assert.ok(control.left>=-1&&control.right<=width+1,'header control fits viewport: '+control.id);
  assert.equal(control.labelFits,true,'complete header label fits: '+control.id);
  assert.equal(control.scrollFits,true,'header control has no clipped content: '+control.id);
 }
 assert.ok(probe.title.fits&&probe.title.text.trim(),'the complete news heading fits its own text block');
 assert.ok(probe.actionGap>=7.5&&probe.titleGap>=7.5,'heading actions and title retain separate visible slots');
 for(const control of probe.controls)assert.ok(control.top>=probe.heading.top-1&&control.bottom<=probe.heading.bottom+1,'both actions belong to the same heading rail');
 assert.ok(Math.abs((probe.controls[0].top+probe.controls[0].bottom)/2-(probe.controls[1].top+probe.controls[1].bottom)/2)<=1,'header actions share one vertical center');
 if(balanced){
  assert.ok(Math.abs(probe.controls[0].height-probe.controls[1].height)<=1,'normal RO controls have equal heights');
  if(width<=760){
   assert.ok(Math.abs(probe.controls[0].width-44)<=.5&&probe.controls[0].iconPainted,'mobile refresh is a real compact44px icon action');
   assert.equal(probe.title.oneLine,true,'the normal Romanian news heading fits one row on mobile');
  }else assert.ok(Math.abs(probe.controls[0].width-probe.controls[1].width)<=1,'desktop RO controls retain equal widths');
 }
 assert.ok(Math.abs(probe.topBorder-1)<.01&&Math.abs(probe.bottomBorder-1)<.01,'toolbar keeps two 1px rules');
 for(const [name,gap]of Object.entries(probe.clearance))assert.ok(gap>=11.5,'12px clear of toolbar rule: '+name+' = '+gap);
 assert.ok(probe.date.weekday&&probe.date.text.includes(probe.date.weekday),'calendar displays the complete capitalized local weekday');
 assert.equal(probe.weather.length,2,'actual forecast renderer exposes both negative endpoints');
 assert.equal(probe.rangeEnd.length,1,'range continuation is grouped with its second endpoint');
 if(forex)assert.equal(probe.currency.length,1,'dual-utility fixture exposes the amount/currency atom');
 for(const atom of [...probe.weather,...probe.rangeEnd,...probe.currency]){
  assert.equal(atom.fits,true,'painted value/unit fits its actual button: '+atom.text);
  assert.equal(atom.oneLine,true,'value/unit atom occupies one painted line: '+atom.text);
  assert.ok(atom.left>=-1&&atom.right<=width+1,'atomic value stays in viewport: '+atom.text);
 }
 if(romanian)assert.deepEqual(probe.weather.map(atom=>atom.text),['−4,8\u00a0°C','−3,8\u00a0°C'],'actual Romanian renderer formats negative fixture values and keeps each unit');
 }catch(error){console.error('DLKT_READER_PRESENTATION_FAILURE',JSON.stringify({width,...probe}));throw error;}
}

function readerProbe(expected){
 const visible=node=>{
  if(!node||node.getClientRects().length===0||getComputedStyle(node).visibility==='hidden'||getComputedStyle(node).display==='none')return false;
  for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS'&&!parent.open){
   const summary=[...parent.children].find(child=>child.tagName==='SUMMARY');if(!summary?.contains(node))return false;
  }
  return true;
 };
 const rect=node=>{const value=node.getBoundingClientRect();return {left:value.left,right:value.right,top:value.top,bottom:value.bottom,width:value.width,height:value.height};};
 const textFits=(node,container)=>{
  if(!visible(node)||!visible(container))return false;
  const range=document.createRange();range.selectNodeContents(node);const text=range.getBoundingClientRect(),bound=container.getBoundingClientRect();
  return text.left>=bound.left-1&&text.right<=bound.right+1&&text.top>=bound.top-1&&text.bottom<=bound.bottom+1
   &&(node.clientWidth===0||node.scrollWidth<=node.clientWidth+1)&&(node.clientHeight===0||node.scrollHeight<=node.clientHeight+1);
 };
 const titleReport=node=>{
  const style=node?getComputedStyle(node):null;
  return {text:node?.textContent??'',visible:visible(node),fits:Boolean(node&&textFits(node,node)),lineClamp:style?.webkitLineClamp??'',
   overflow:style?.textOverflow??'',...(node?rect(node):{})};
 };
 const calendar=document.querySelector('#glance-date'),city=document.querySelector('#glance-city-label'),country=document.querySelector('#glance-zone'),cityButton=document.querySelector('#glance-city');
 const normalized=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 const expectedCountry=new Intl.DisplayNames(['ro'],{type:'region'}).of(expected.city.countryCode)+(expected.estimatedCity?' · aproximativ':'');
 const streamCards=[...document.querySelectorAll('#discovery-cards article[data-news-stream-key]')];
 const cards=streamCards.filter(card=>!card.dataset.knowledgeId),groups=cards.filter(node=>node.dataset.storyKey===expected.groupKey),group=groups[0];
 const originals=group?[...group.querySelectorAll('.news-story-source-link')]:[];
 const sourceOnly=expected.sourceOnly.map(expectedCard=>{
  const card=cards.find(node=>node.dataset.cardId===expectedCard.id),citation=card?.querySelector('.publisher-citation'),title=card?.querySelector('h3'),original=card?.querySelector('.source-link');
  const evidenceTitles=[...card?.querySelectorAll(':scope > details.evidence dd')??[]].map(entry=>entry.textContent);
  return {id:expectedCard.id,found:Boolean(card),citationVisible:visible(citation),title:title?.textContent??'',evidenceTitles,
   citationLabel:citation?.textContent??'',citationUrl:citation?.href??'',originalLabel:original?.textContent?.trim()??'',originalUrl:original?.href??'',
   citationBeforeTitle:Boolean(citation&&title&&(citation.compareDocumentPosition(title)&Node.DOCUMENT_POSITION_FOLLOWING)),
   citationAboveTitle:Boolean(citation&&title&&rect(citation).bottom<=rect(title).top+1),
   photographCount:card?.querySelectorAll('figure.card-photo,img[data-article-photo],img[data-reviewed-photo],img[src*="/api/article-photo"]').length??0};
 });
 const languageLabels=cards.map(card=>({id:card.dataset.cardId,labels:[...card.querySelectorAll('[data-original-language]')].filter(visible).map(node=>({language:node.dataset.originalLanguage,text:node.textContent}))}));
 const localCards=[...document.querySelectorAll('#home-local-cards article[data-local-id]')];
 const local=expected.localExpected.map(expectedCard=>{
  const card=localCards.find(node=>node.dataset.localId===expectedCard.id),reading=card?.querySelector('details.local-reading');
  const source=card?[...card.querySelectorAll('a.source-link')].find(node=>node.href===expectedCard.sourceUrl&&!node.closest('details')):null;
  const credit=card?[...card.querySelectorAll('.card-boundary')].find(node=>node.textContent===expectedCard.publisher&&!node.closest('details')):null;
  return {id:expectedCard.id,found:Boolean(card),title:titleReport(card?.querySelector('h3')),
   readingExists:Boolean(reading),readingOpen:reading?.open??null,summaryVisible:visible(reading?.querySelector('summary')),
   temperatureUnits:[...card?.querySelectorAll('.local-temperature-value')??[]].filter(visible).map(unit=>{
    const range=document.createRange();range.selectNodeContents(unit);
    return{text:unit.textContent,whiteSpace:getComputedStyle(unit).whiteSpace,lines:[...range.getClientRects()].filter(r=>r.width>0&&r.height>0).length};
   }),
   sourceVisible:visible(source),sourceLabel:source?.textContent?.trim()??'',sourceUrl:source?.href??'',sourceTarget:source?.target??'',sourceRel:source?.rel??'',
   creditVisible:visible(credit),creditText:credit?.textContent??'',...(card?rect(card):{})};
 });
 const useful=[...localCards,...cards].filter(visible);
 const controls=[...document.querySelectorAll('#glance-city,#glance-read,#reader-language,#reader-theme-toggle,#home-news-source-scope,#home-news-english,#home-news-period,#home-news-category,#discovery-cards .card-actions > button,#discovery-cards .card-actions > a,#discovery-cards .evidence > summary,#discovery-cards .news-story-sources > summary,#header-menu,#reader-primary-nav button,#reader-primary-nav a,#header-navigation button,#header-navigation a,#discovery-refresh,#home-city,#glance-weather-quick,#glance-forex-quick,#home-news-options-toggle,#discovery-details > summary,#home-local-cards .source-link,#home-local-cards .local-reading > summary,#home-local-cards .evidence > summary')].filter(visible);
 return {scope:document.querySelector('#discovery-cards')?.dataset.sourceScope,selection:document.querySelector('#discovery-cards')?.dataset.newsSelection,filter:document.querySelector('#home-news-category')?.value,
  independentIds:[...document.querySelectorAll('#home-local-extras>article[data-knowledge-id]')].map(card=>card.dataset.knowledgeId),
  reading:streamCards.map(card=>({key:card.dataset.newsStreamKey,category:card.dataset.newsCategory,kind:card.dataset.knowledgeId?'knowledge':'news'})),documentWidth:document.documentElement.scrollWidth,
  date:calendar?.textContent??'',dateValue:calendar?.dateTime??'',dateAfter:calendar?getComputedStyle(calendar,'::after').content:null,dateVisible:visible(calendar),
  city:city?.textContent??'',country:country?.textContent??'',expectedCountry,
  cityComplete:city?.textContent===expected.cityLabel&&textFits(city,cityButton),
  countryComplete:normalized(country?.textContent??'')===normalized(expectedCountry??'')&&textFits(country,cityButton),
  cityButton:cityButton?rect(cityButton):null,storyCount:cards.length,groupCount:groups.length,
  groupUrls:originals.map(node=>node.href),groupTitles:originals.map(node=>node.textContent),languageLabels,sourceOnly,
  titles:cards.map(card=>({id:card.dataset.cardId,...titleReport(card.querySelector('h3'))})),local,localIds:localCards.map(card=>card.dataset.localId),
  firstUsefulTop:useful.length?Math.min(...useful.map(node=>rect(node).top)):null,
  firstEditorialTop:cards.length?rect(cards[0]).top:null,
   lastEditorialBottom:streamCards.length?Math.max(...streamCards.map(card=>rect(card).bottom)):null,
  layout:{header:rect(document.querySelector('.site-header')),navigation:rect(document.querySelector('#reader-primary-nav')),glance:rect(document.querySelector('#today-glance')),
   toolbar:rect(document.querySelector('#home-news-toolbar')),sourceLanguage:rect(document.querySelector('#home-news-language')),toolbarRowGap:parseFloat(getComputedStyle(document.querySelector('#home-news-toolbar')).rowGap),filtersOpen:document.querySelector('#home-news-options')?.open??null,
   categoryVisible:visible(document.querySelector('#home-news-category')),selectionVisible:visible(document.querySelector('#home-news-selection')),filtersToggleVisible:visible(document.querySelector('#home-news-options-toggle'))},
  controls:controls.map(node=>({id:node.id||node.className,tag:node.tagName,...rect(node)}))};
}
const glanceControlOrder=['glance-city','glance-weather-quick','glance-forex-quick'];
function assertGlanceControlGeometry(controls,width,{requireBoth=false,direction='ltr'}={}){
 const observed=controls.filter(control=>glanceControlOrder.includes(control.id));
 const required=glanceControlOrder.filter(id=>id!=='glance-forex-quick'||requireBoth||observed.some(control=>control.id===id));
 assert.deepEqual(observed.map(control=>control.id),required,'glance DOM focus order at '+width+'px');
 for(const control of observed){
  assert.ok(control.width>=43.5&&control.height>=43.5,'glance target size at '+width+'px: '+JSON.stringify(control));
  assert.ok(control.left>=-1&&control.right<=width+1,'glance target fits viewport at '+width+'px: '+JSON.stringify(control));
 }
 for(let i=1;i<observed.length;i++){
  const before=observed[i-1],after=observed[i];
  const overlap=Math.min(before.bottom,after.bottom)-Math.max(before.top,after.top);
  if(overlap>1)assert.ok(direction==='rtl'?after.right<=before.left+1:after.left>=before.right-1,'glance visual order matches the current writing direction at '+width+'px');
  else assert.ok(after.top>=before.bottom-1,'glance DOM order matches consecutive rows at '+width+'px');
 }
}
function glanceDualUtilityProbe(presentationProbe,holdForCapture=false){
 // Synthetic forex/pending-label layout only; weather is the actual rendered forecast fixture.
 const weather=document.getElementById('glance-weather-quick'),forex=document.getElementById('glance-forex-quick'),refresh=document.getElementById('discovery-refresh');
 if(!(weather instanceof HTMLButtonElement)||!(forex instanceof HTMLButtonElement)||!(refresh instanceof HTMLButtonElement)||weather.hidden)throw Error('DLKT_GLANCE_FIXTURE_WEATHER_MISSING');
 if(holdForCapture&&window.__dlktGlanceSyntheticRestore)throw Error('DLKT_GLANCE_CAPTURE_ALREADY_ACTIVE');
 const saved={hidden:forex.hidden,forex:[...forex.childNodes],refresh:[...refresh.childNodes],refreshLabel:refresh.getAttribute('aria-label'),refreshTitle:refresh.title,refreshCount:refresh.dataset.updateCount};
 let capturedStateReady=false;
 const restoreForex=()=>{forex.hidden=saved.hidden;forex.replaceChildren(...saved.forex);};
 try{
  const quote=document.createElement('bdi');quote.className='glance-currency';quote.dir='ltr';quote.textContent='5,1234\u00a0RON';
  const label=document.createElement('span');label.className='glance-forex-label';label.textContent=forex.querySelector('.glance-forex-label')?.textContent??'FX';
  const value=document.createElement('span');value.className='glance-utility-value';value.append(document.createTextNode('1\u00a0€ = '),quote);
  const meta=document.createElement('small');meta.className='glance-utility-meta';meta.textContent='ECB · 22 Nov';
  forex.replaceChildren(label,value,meta);forex.hidden=false;
  const nodes=[...document.querySelectorAll('#glance-city,#glance-weather-quick,#glance-forex-quick')];
  const controls=nodes.filter(node=>!node.hidden&&node.getBoundingClientRect().width>0&&node.getBoundingClientRect().height>0).map(node=>{
   const r=node.getBoundingClientRect();return {id:node.id,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};
  });
  const utilityTextFits=[weather,forex].every(node=>node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1);
  const presentation=presentationProbe();let pendingLabel=null;
  if(document.documentElement.lang==='ro'){refresh.textContent='Arată noutățile · 123';refresh.setAttribute('aria-label',refresh.textContent);refresh.title=refresh.textContent;refresh.dataset.updateCount='99+';pendingLabel=presentationProbe();}
  capturedStateReady=true;
  return {scope:'synthetic forex and pending-label layout only; not a market quote or refresh-state transition',controls,utilityTextFits,documentWidth:document.documentElement.scrollWidth,presentation,pendingLabel};
 }finally{
  refresh.replaceChildren(...saved.refresh);if(saved.refreshLabel===null)refresh.removeAttribute('aria-label');else refresh.setAttribute('aria-label',saved.refreshLabel);refresh.title=saved.refreshTitle;if(saved.refreshCount===undefined)delete refresh.dataset.updateCount;else refresh.dataset.updateCount=saved.refreshCount;
  // The caller captures only this already measured synthetic state, then restores
  // the original nodes in its finally block. No artificial rate reaches later tests.
  if(holdForCapture&&capturedStateReady)window.__dlktGlanceSyntheticRestore=()=>{try{restoreForex();}finally{delete window.__dlktGlanceSyntheticRestore;}};
  else restoreForex();
 }
}
function assertReaderGeometry(measured,format,fixture){
 const width=format.width;
 assert.ok(measured.documentWidth<=width+2,'news document overflows at '+width+'px');
 assert.equal(measured.scope,'all');assert.equal(measured.dateVisible,true,'date visible at '+width+'px');
 assert.match(measured.dateValue,/^\d{4}-\d\d-\d\d$/u);assert.ok(measured.date.length>8,'date has real text');
 assert.ok(['none','normal','""'].includes(measured.dateAfter),'date must have one text rendering, without duplicate ::after content at '+width+'px');
 assert.equal(measured.cityComplete,true,'full city text must fit at '+width+'px: '+JSON.stringify(measured.cityButton));
 assert.equal(measured.countryComplete,true,'full country text must fit at '+width+'px');
 assert.equal(measured.storyCount,fixture.storyCount,'every selected story remains represented');
 assert.equal(measured.selection,'browse');assertAllCategoryNews(measured,fixture);
 assert.equal(measured.groupCount,1,'the shared event appears once in the main feed');
 assert.deepEqual(new Set(measured.groupUrls),new Set(fixture.urls),'the single event keeps all three original source links');
 assert.deepEqual(new Set(measured.groupTitles),new Set(fixture.titles),'the three publisher headlines stay exact');
 assert.ok(measured.languageLabels.every(card=>card.labels.length>0),'every card has a visible original-language label');
 assert.deepEqual(new Set(measured.languageLabels.flatMap(card=>card.labels.map(label=>label.language))),new Set(['ro','en']),'all preserves both original languages');
 assert.equal(measured.sourceOnly.length,fixture.sourceOnly.length,'all reviewed-source cards are measured');
 assertReviewedSourceCards(measured.sourceOnly,fixture.sourceOnly,width);
 assertReaderControls(measured,width);
}

function assertReaderControls(measured,width){
 assert.ok(measured.controls.length>=10,'reader and card controls were actually measured');
 for(const control of measured.controls){
  assert.ok(control.width>=43.5&&control.height>=43.5,'tap target must be at least 44px at '+width+'px: '+JSON.stringify(control));
  assert.ok(control.left>=-1&&control.right<=width+1,'tap target must fit viewport at '+width+'px: '+JSON.stringify(control));
 }
}

function assertReviewedSourceCards(measured,expectedCards,width){
 assert.equal(measured.length,expectedCards.length,'every requested observed source is measured');
 for(const expected of expectedCards){
  const card=measured.find(value=>value.id===expected.id);assert.ok(card);
  assert.equal(card.found,true,'reviewed-source card is present at '+width+'px');
  assert.ok(card.title.trim(),'the reading face has text');
  assert.ok(card.evidenceTitles.includes(expected.title),'the original title appears verbatim in source details');
  assert.equal(card.citationVisible,true,'source citation stays visible at '+width+'px');
  assert.equal(card.citationLabel,expected.label);assert.equal(card.citationUrl,expected.homeUrl);
  assert.equal(card.originalLabel,'Deschide sursa','primary source action has the consistent Romanian label');assert.equal(card.originalUrl,expected.sourceUrl);
  assert.equal(card.citationBeforeTitle,true,'source citation precedes title in the actual DOM at '+width+'px');
  assert.equal(card.citationAboveTitle,true,'source citation appears above title at '+width+'px');
  assert.equal(card.photographCount,0,'title/date/link-only source creates no photograph request at '+width+'px');
 }
}

async function verifyObservedSourceBrowse(call,format,fixture,origin){
 const observations=[];
 try{
  await fixture.observedBrowse.activate();
  await call('Page.navigate',{url:origin+completeEditionPath});await loaded(call);await selectControlledEdition(call,fixture);
  await evaluate(call,'(()=>{window.scrollTo({top:0,behavior:"instant"});return true;})()');
  const initial=await measureReader(call,fixture);
  if(format.width<=760)assert.ok(initial.firstUsefulTop!==null&&initial.firstUsefulTop<=Math.min(360,format.height*.5),'the observed all-category stream respects the first-card mobile budget');
  assert.equal(initial.selection,'browse');assert.equal(initial.storyCount,fixture.observedBrowseStoryCount);
  assert.equal(initial.storyCount,7,'all-category browsing retains all seven distinct observed stories');assertAllCategoryNews(initial,fixture);
  const sources=fixture.observedBrowse.sourceOnly;
  for(const category of new Set(sources.map(source=>source.category))){
   const expected=sources.filter(source=>source.category===category);
   await fixture.observedBrowse.activate(category);await selectControlledEdition(call,fixture,category);
   const measured=await evaluate(call,'('+readerProbe.toString()+')('+JSON.stringify({...expectedReader(fixture),sourceOnly:expected})+')');
   assert.equal(measured.selection,'browse','an explicit category reaches the full browse corpus');
   assert.equal(measured.storyCount,fixture.storyCount);assert.ok(measured.reading.every(item=>item.category===category));
   assertReviewedSourceCards(measured.sourceOnly,expected,format.width);
   for(const item of expected){
    const selector='article[data-card-id="'+item.id+'"] > details.evidence';
    await toggleDetails(call,selector,true);
    const original=await evaluate(call,'[...document.querySelector('+JSON.stringify(selector)+').querySelectorAll("dd")].find(node=>node.textContent==='+JSON.stringify(item.title)+'&&node.getBoundingClientRect().height>0)?.textContent');
    assert.equal(original,item.title,'opening the source details exposes the full original headline');
    await toggleDetails(call,selector,false);
   }
   assertReaderControls(measured,format.width);
   assert.ok(measured.documentWidth<=format.width+2,'observed source cards fit the viewport');
   for(const expectedCard of expected)assertFullTitle(measured.titles.find(title=>title.id===expectedCard.id),'observed source title at '+format.width+'px');
   observations.push({category,stories:measured.storyCount,sources:measured.sourceOnly});
  }
  return {status:'OBSERVED_SOURCE_BROWSE_PASS',observedBrowseStories:initial.storyCount,finiteHomeStories:fixture.observedNfStoryCount,originalSourceCards:sources.length,observations};
 }finally{await fixture.layout.activate();}
}

function assertFullTitle(title,label){
 assert.equal(title.visible,true,label+' is visible');
 assert.ok(title.text.trim().length>0,label+' has text');
 assert.equal(title.fits,true,label+' keeps its complete painted text: '+JSON.stringify(title));
 assert.ok(['','none','0','normal'].includes(title.lineClamp),label+' must not be line-clamped');
 assert.notEqual(title.overflow,'ellipsis',label+' must not use ellipsis');
}
function assertReadingLayout(measured,format,fixture,{compact=true}={}){
 assertReadingDetails(measured,format);assertActionSpacing(measured.actionSpacing,format);
 for(const title of measured.titles)assertFullTitle(title,'editorial title '+title.id+' at '+format.width+'px');
 assert.deepEqual(measured.localIds,fixture.localIds,'all expected local fixture cards are present in homepage order');
 for(const expected of fixture.localExpected){
  const card=measured.local.find(value=>value.id===expected.id);assert.ok(card);
  assert.equal(card.found,true,'local fixture card is rendered');assertFullTitle(card.title,'local title '+card.id);
  assert.equal(card.title.text,expected.reading.title,'the production local reading title is retained');
  assert.equal(card.readingExists,true,'local information has an accessible disclosure');
  assert.equal(card.summaryVisible,true,'local reading action stays visible');
  assert.equal(card.sourceVisible,true,'official source action stays outside collapsed details');
  assert.equal(card.sourceLabel,'Deschide sursa','local source action uses the same label as global cards');
  assert.equal(card.sourceUrl,expected.sourceUrl);assert.equal(card.sourceTarget,'_blank');
  assert.ok(card.sourceRel.split(/\s+/u).includes('noopener')&&card.sourceRel.split(/\s+/u).includes('noreferrer'));
  assert.equal(card.creditVisible,true,'local publisher credit stays visible outside details');
  assert.equal(card.creditText,expected.publisher);
  if(expected.id.startsWith('weather:')){
   assert.ok(card.temperatureUnits.length>=2,'local forecast exposes both temperature endpoints');
   assert.deepEqual([...new Set(card.temperatureUnits.map(unit=>unit.text))],['−4,8\u00a0°C','−3,8\u00a0°C']);
   for(const unit of card.temperatureUnits){
    assert.equal(unit.whiteSpace,'nowrap','temperature and unit remain atomic at '+format.width+'px');
    assert.equal(unit.lines,1,'temperature and unit occupy one painted line at '+format.width+'px');
   }
  }
  if(compact)assert.equal(card.readingOpen,false,'utility starts compact without removing its information');
 }
 assert.equal(measured.layout.categoryVisible,measured.layout.filtersOpen,'category is available inside the open Filters panel');
 assert.equal(measured.layout.selectionVisible,true,'the current selection stays visible while advanced filters are closed');
 assert.equal(measured.layout.filtersToggleVisible,true,'advanced filters have a visible action');
 if(compact){
  assert.equal(measured.layout.filtersOpen,false,'initial geometry measures the closed filters');
  assert.ok(measured.firstUsefulTop!==null,'a useful card is measured');
  if(format.width<=760){
   assert.ok(measured.firstUsefulTop<=Math.min(360,format.height*0.5),'the raw first useful card position respects the mobile content budget: '+measured.firstUsefulTop);
   assert.ok(measured.titles[0]?.bottom<=measured.layout.navigation.top,'the first complete headline is above the mobile navigation in the first viewport');
  }
  assert.ok(measured.lastEditorialBottom!==null,'the editorial feed has a measured end');
  assert.ok(measured.local.every(card=>card.top>=measured.lastEditorialBottom-1),'local utilities follow the editorial feed');
 }
}
function expectedReader(fixture){
 return {city:fixture.city,cityLabel:'Bucuresti',estimatedCity:fixture.estimatedCity,groupKey:fixture.groupKey,urls:fixture.urls,titles:fixture.titles,sourceOnly:fixture.sourceOnly,localExpected:fixture.localExpected};
}
async function measureReader(call,fixture){
 const measured=await evaluate(call,'('+readerProbe.toString()+')('+JSON.stringify(expectedReader(fixture))+')');
 measured.details=await evaluate(call,'('+readingDetailProbe.toString()+')()');
 measured.actionSpacing=await evaluate(call,'('+actionSpacingProbe.toString()+')()');
 measured.presentation=await evaluate(call,'('+readerPresentationProbe.toString()+')()');return measured;
}


function localNewsHeadlineProbe(expected){
 const card=document.querySelector('#discovery-cards > .info-card');
 const heading=card?.querySelector('.card-content h3');
 const range=document.createRange();
 if(heading)range.selectNodeContents(heading);
 return {
  plainTitle:Boolean(heading&&heading.textContent===expected.title),
  editorial:card?.classList.contains('editorial-card')??null,
  sourceIntact:Boolean(card&&[...card.querySelectorAll('a[href]')].some(link=>link.href===expected.sourceUrl)),
  lines:heading?new Set([...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0).map(rect=>rect.top.toFixed(2))).size:0,
 };
}
async function verifyLocalNewsHeadline(call,origin,fixture){
 try{
  const expected=await fixture.activateLocalHeadline();
  await call('Emulation.setDeviceMetricsOverride',{width:320,height:750,deviceScaleFactor:1,mobile:true,scale:1});
  await call('Page.navigate',{url:origin+completeEditionPath});
  await loaded(call);await selectControlledEdition(call,fixture);
  await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
  const measured=await evaluate(call,'('+readerProbe.toString()+')('+JSON.stringify(expectedReader(fixture))+')');
  assert.equal(measured.storyCount,1,'one local publication is rendered in the news stream');
  const title=measured.titles.find(value=>value.text===expected.title);
  assert.ok(title,'the complete controlled local headline reaches the production DOM');
  const renderer=await evaluate(call,'('+localNewsHeadlineProbe.toString()+')('+JSON.stringify(expected)+')');
  assert.equal(renderer.plainTitle,true,'the local headline uses the real card-content renderer in discovery-cards');
  assert.equal(renderer.editorial,false,'the regression covers the non-editorial local renderer');
  assert.equal(renderer.sourceIntact,true,'the local publication retains its original source action');
  assert.ok(renderer.lines>4,'the controlled headline exercises more than the former four-line limit');
  assertFullTitle(title,'streamed local headline at 320px');
  return {status:'LOCAL_NEWS_HEADLINE_PASS',viewport:320,title,renderer};
 }finally{
  fixture.updates.reset();
 }
}

function localPhotosProbe(ids){
 const first=document.querySelector('#home-local-cards article[data-local-id="'+ids[0]+'"]'),failed=document.querySelector('#home-local-cards article[data-local-id="'+ids[1]+'"]');
 const image=first?.querySelector('img[data-article-photo]'),figure=image?.closest('figure'),caption=figure?.querySelector('figcaption');
 const bounds=figure?.getBoundingClientRect(),card=first?.getBoundingClientRect();
 return {loaded:Boolean(image?.complete&&image.naturalWidth>0),width:image?.naturalWidth??0,request:image?.getAttribute('src')??null,
  remainingImages:document.querySelectorAll('#home-local-cards img[data-article-photo]').length,
  creditVisible:Boolean(caption&&!caption.hidden&&caption.getBoundingClientRect().height>0),
  sourceIntact:first?.querySelector('.local-utility-actions>.source-link')?.getAttribute('href')==='https://arcub.ro/eveniment/controlled-agenda-1',
  failedTitleIntact:failed?.querySelector('h3')?.textContent==='Controlled ARCUB agenda event 2',
  failedRemoved:Boolean(failed&&!failed.querySelector('figure.card-photo')),
  figureFits:Boolean(bounds&&card&&bounds.left>=card.left&&bounds.right<=card.right&&bounds.left>=0&&bounds.right<=innerWidth)};
}

/** Additional source-valid records must be visible without opening a group. */
async function verifyInlineLocalFlow(call,origin,fixture,outputDir){
 const observations=[];
 await fixture.layout.activate();fixture.setLocalExpansion(true);
 try{
  for(const format of [{width:320,height:750,mobile:true},{width:390,height:844,mobile:true},{width:1440,height:900,mobile:false}]){
   await call('Emulation.setDeviceMetricsOverride',{width:format.width,height:format.height,deviceScaleFactor:1,mobile:format.mobile,scale:1});
   await call('Page.navigate',{url:origin+completeEditionPath});await loaded(call);await selectControlledEdition(call,fixture);
   await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
   // Exercise real lazy image loading for every local event, including controlled 404s.
   for(const id of fixture.localIds.slice(2)){
    await evaluate(call,'(()=>{document.querySelector('+JSON.stringify('#home-local-cards article[data-local-id="'+id+'"]')+').scrollIntoView({block:"center",behavior:"instant"});return true;})()');await pause(70);
   }
   let photoState;
   for(let attempt=0;attempt<40;attempt++){
    photoState=await evaluate(call,'('+localPhotosProbe.toString()+')('+JSON.stringify(fixture.localIds.slice(2,4))+')');
    if(photoState?.loaded&&photoState.remainingImages===1&&photoState.failedRemoved)break;
    if(attempt===39)throw Error('DLKT_LOCAL_PHOTO_FIXTURE_TIMEOUT');await pause(50);
   }
   assert.equal(photoState.loaded,true);assert.equal(photoState.width,640);
   assert.equal(photoState.creditVisible,true);assert.equal(photoState.sourceIntact,true);assert.equal(photoState.failedTitleIntact,true);
   assert.equal(photoState.failedRemoved,true);assert.equal(photoState.figureFits,true);
   const actual=await evaluate(call,'fetch('+JSON.stringify('/api/article-photo?id='+encodeURIComponent(fixture.localIds[2])+'&v='+'0'.repeat(64)+'&city='+fixture.city.id)+').then(response=>response.status)');
   assert.equal(actual,404,'wrong fixture revision has no photograph');
   await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
   const measured=await measureReader(call,fixture);
   assertReaderGeometry(measured,format,fixture);assertReadingLayout(measured,format,fixture,{compact:false});
   assert.equal(measured.localIds.length,10,'two utilities and eight agenda records exercise the former fold');
   assert.ok(measured.local.every(card=>card.readingOpen===false),'only individual evidence starts closed');
   const structure=await evaluate(call,`(()=>{
    const cards=[...document.querySelectorAll('#home-local-cards article[data-local-id]')],editorial=[...document.querySelectorAll('#discovery-cards article[data-news-stream-key]')].at(-1),host=document.getElementById('home-local-cards'),previous=host.previousElementSibling;
    const visible=node=>{
     for(let p=node;p&&p!==document.body;p=p.parentElement){
      const style=getComputedStyle(p);
      if(style.display==='none'||style.visibility==='hidden'||p.tagName==='DETAILS'&&!p.open)return false;
     }
     return node.getClientRects().length>0&&node.getBoundingClientRect().height>0;
    };
    const bounds=cards.map(node=>{const r=node.getBoundingClientRect();return {id:node.dataset.localId,top:r.top,bottom:r.bottom,left:r.left,right:r.right};});
    return {allIds:cards.map(n=>n.dataset.localId),visibleIds:cards.filter(visible).map(n=>n.dataset.localId),
     folded:document.querySelectorAll('#home-local-more,.home-local-more').length,
     allAfterNews:cards.every(n=>Boolean(editorial&&(n.compareDocumentPosition(editorial)&Node.DOCUMENT_POSITION_PRECEDING))),
     sectionGap:host.getBoundingClientRect().top-previous.getBoundingClientRect().bottom,bounds};
   })()`);
   assert.deepEqual(structure.allIds,fixture.localIds);assert.deepEqual(structure.visibleIds,fixture.localIds);
   assert.equal(new Set(structure.allIds).size,10);assert.equal(structure.folded,0);assert.equal(structure.allAfterNews,true);
   assert.ok(structure.sectionGap>=-1&&structure.sectionGap<=100,'local information follows the preceding reader section without an artificial gap: '+JSON.stringify(structure));
   assert.ok(measured.firstUsefulTop!==null);
   if(format.width<=760)assert.ok(measured.firstUsefulTop<=Math.min(360,format.height*0.5),'the raw first useful card position respects the mobile content budget');
   for(const a of structure.bounds)for(const b of structure.bounds)if(a.id!==b.id){
    const overlaps=Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
    assert.equal(overlaps,false,'inline local cards do not overlap');
   }
   const screenshot='dlkt-continuous-local-'+format.width+'.png';
   const captured=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
   assert.ok(typeof captured==='string'&&captured.length>=1000);
   writeFileSync(join(outputDir,screenshot),Buffer.from(captured,'base64'),{mode:0o600});
   if(format.width===390){
    const selector='#home-local-cards article[data-local-id="'+fixture.localIds.at(-1)+'"] .local-reading>summary';
    await focusSelector(call,selector);await keyboard(call,'Enter');
    const expanded=await measureReader(call,fixture);assertReaderGeometry(expanded,format,fixture);assertReadingLayout(expanded,format,fixture,{compact:false});
    assert.equal(expanded.local.find(card=>card.id===fixture.localIds.at(-1))?.readingOpen,true,'last formerly hidden event has keyboard-accessible evidence');
   }
   const photoScreenshot='dlkt-local-source-photo-'+format.width+'.png';
   await evaluate(call,'(()=>{document.querySelector('+JSON.stringify('#home-local-cards article[data-local-id="'+fixture.localIds[2]+'"]')+').scrollIntoView({block:"start",behavior:"instant"});return true;})()');
   writeFileSync(join(outputDir,photoScreenshot),Buffer.from((await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data,'base64'),{mode:0o600});
   observations.push({viewport:format.width,localCards:structure.allIds.length,structure,actionSpacing:measured.actionSpacing,photos:photoState,screenshot,photoScreenshot});
  }
 }finally{fixture.setLocalExpansion(false);fixture.updates.reset();}
 return {status:'CONTINUOUS_LOCAL_PASS',observations};
}

/** Measure rendered text-line boxes, not rasterized glyph outlines. */
function actionSpacingProbe(){
 const visible=node=>{
  if(!node||node.getClientRects().length===0||getComputedStyle(node).display==='none'||getComputedStyle(node).visibility==='hidden')return false;
  for(let p=node;p&&p!==document.body;p=p.parentElement){
   const s=getComputedStyle(p),r=p.getBoundingClientRect();
   if(s.visibility==='hidden'||s.display==='none')return false;
   if(s.position==='absolute'&&r.width<=1&&r.height<=1&&(s.overflow==='hidden'||s.clipPath!=='none'))return false;
   if(p.parentElement?.tagName==='DETAILS'&&!p.parentElement.open){
    const summary=[...p.parentElement.children].find(child=>child.tagName==='SUMMARY');
    if(!summary?.contains(node))return false;
   }
  }
  return true;
 };
 const box=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
 const selector='button,a.primary,a.secondary,a.focus-button,a.text-button,a.source-link,a.footer-link,.more-menu a,summary';
 const nodes=[...document.querySelectorAll(selector)].filter(visible),violations=[],samples=[];
 let textControls=0,iconControls=0,minInlineInset=null,minBlockInset=null;
 for(const node of nodes){
  const r=box(node),s=getComputedStyle(node),id=node.id||node.className||node.tagName.toLowerCase();
  const tree=document.createTreeWalker(node,NodeFilter.SHOW_TEXT),rects=[];let child;
  while((child=tree.nextNode())){
   const parent=child.parentElement,raw=child.textContent??'';
   if(!raw.trim()||!parent||parent.closest('svg')||!visible(parent))continue;
   const range=document.createRange(),start=raw.search(/\S/u),end=raw.search(/\s*$/u);
   range.setStart(child,start);range.setEnd(child,end);
   for(const line of range.getClientRects())if(line.width>0&&line.height>0)rects.push(line);
  }
  const iconOnly=node.matches('.icon-button,.reader-more>summary,.entry-field>button')
   ||rects.length===0;
  if(iconOnly){iconControls++;continue;}
  textControls++;
  const ink={left:Math.min(...rects.map(v=>v.left)),right:Math.max(...rects.map(v=>v.right)),top:Math.min(...rects.map(v=>v.top)),bottom:Math.max(...rects.map(v=>v.bottom))};
  const inline=Math.min(ink.left-r.left,r.right-ink.right),block=Math.min(ink.top-r.top,r.bottom-ink.bottom);
  minInlineInset=Math.min(minInlineInset??Infinity,inline);minBlockInset=Math.min(minBlockInset??Infinity,block);
  const reasons=[];
  if(r.width<43.5||r.height<43.5)reasons.push('target-smaller-than-44px');
  if(r.left< -1||r.right>innerWidth+1)reasons.push('outside-viewport');
  if(inline<7||block<3)reasons.push('text-line-too-close-to-edge');
  if(!['','none','0','normal'].includes(s.webkitLineClamp)||s.textOverflow==='ellipsis')reasons.push('truncated-label');
  for(let p=node;p&&p!==document.body;p=p.parentElement){
   const style=getComputedStyle(p),bound=box(p);
   if(['hidden','clip'].includes(style.overflowX)&&(ink.left<bound.left-1||ink.right>bound.right+1))reasons.push('ancestor-clips-label-inline');
   if(['hidden','clip'].includes(style.overflowY)&&(ink.top<bound.top-1||ink.bottom>bound.bottom+1))reasons.push('ancestor-clips-label-block');
  }
  const row={id,text:node.textContent?.trim().slice(0,100),...r,inlineInset:inline,blockInset:block,
   paddingInlineStart:parseFloat(s.paddingInlineStart),paddingInlineEnd:parseFloat(s.paddingInlineEnd),background:s.backgroundColor,color:s.color};
  if(reasons.length)violations.push({...row,reasons:[...new Set(reasons)]});
  if(['home-city','glance-city','discovery-refresh','world-back'].includes(node.id))samples.push(row);
 }
 const local=[...document.querySelectorAll('#home-local-cards article.local-utility')].filter(visible).map(card=>{
  const topic=card.querySelector('header .card-topic'),source=card.querySelector('.local-utility-actions>.source-link'),actions=card.querySelector('.local-utility-actions'),reading=card.querySelector('.local-reading');
  if(!topic||!source||!actions)return {id:card.dataset.localId,missing:true};
  const r=box(card),t=box(topic),a=box(source),footer=box(actions),style=getComputedStyle(card),f=getComputedStyle(actions);
  const summary=reading?.querySelector('summary'),lastBottom=Math.max(a.bottom,summary&&visible(summary)?box(summary).bottom:a.bottom);
  return {id:card.dataset.localId,open:Boolean(reading?.open),topInset:t.top-r.top,sourceBottomInset:r.bottom-a.bottom,
   rowBottomInset:r.bottom-lastBottom,footerPadding:parseFloat(f.paddingBottom),borderBottom:parseFloat(style.borderBottomWidth),
   footerBottom:footer.bottom,cardBottom:r.bottom,sourceHeight:a.height,summaryHeight:summary?box(summary).height:null};
 });
 return {viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,locale:document.documentElement.lang,direction:document.documentElement.dir,
  inspectedControls:nodes.length,textControls,iconControls,minInlineInset,minBlockInset,violations,samples,local};
}
function assertActionSpacing(measured,format){
 assert.ok(measured.textControls>=3,'actual text actions are measured');
 assert.ok(measured.documentWidth<=format.width+2,'action spacing does not cause horizontal document overflow');
 assert.deepEqual(measured.violations,[],'all measured action text boxes retain their internal space');
 for(const item of measured.samples){
  if(item.id==='glance-city'){
   assert.ok(item.inlineInset>=7&&item.blockInset>=3,'compact city action keeps measured text clearance: '+JSON.stringify(item));
  }else{
   assert.ok(item.paddingInlineStart>=12&&item.paddingInlineEnd>=12,'named text action keeps at least12px inline padding: '+JSON.stringify(item));
  }
 }
 for(const card of measured.local){
  assert.notEqual(card.missing,true,'local action geometry is present');
  if(!card.open){
   assert.ok(card.topInset>=8&&card.rowBottomInset>=8&&card.sourceBottomInset>=8,'compact local cards retain space around their labels and actions: '+JSON.stringify(card));
  }
  assert.ok(card.footerPadding>=8,'expanded and compact local cards retain a real bottom inset');
 }
}


function filterPanelProbe(){
 const dialog=document.getElementById('home-news-options'),advanced=document.getElementById('home-news-advanced');
 const visible=node=>{
  if(!node||node.getClientRects().length===0||getComputedStyle(node).visibility==='hidden')return false;
  for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS'&&!parent.open){
   const summary=[...parent.children].find(child=>child.tagName==='SUMMARY');if(!summary?.contains(node))return false;
  }
  return true;
 };
 const box=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
 const rgb=value=>{const numbers=value.match(/[\d.]+/gu)?.map(Number)??[];return numbers.length>=3?[numbers[0],numbers[1],numbers[2],numbers[3]??1]:null;};
 const background=node=>{for(let n=node;n;n=n.parentElement){const value=rgb(getComputedStyle(n).backgroundColor);if(value&&value[3]===1)return value.slice(0,3);}return null;};
 const lum=values=>values.map(value=>value/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4).reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
 const contrast=node=>{const ink=rgb(getComputedStyle(node).color),back=background(node);if(!ink||!back||ink[3]!==1)return null;const a=lum(ink.slice(0,3)),b=lum(back);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
 const controls=['home-news-options-close','home-news-category','home-news-period','home-news-source-scope','home-news-reset','home-news-apply'].map(id=>{
  const node=document.getElementById(id),rect=box(node),hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
  return {id,...rect,visible:visible(node),uncovered:Boolean(hit&&(hit===node||node.contains(hit))),ratio:contrast(node)};
 });
 return {open:dialog.open,modal:dialog.matches(':modal'),dialog:box(dialog),advanced:advanced.open,sourceVisible:visible(document.getElementById('home-news-source-scope')),
  controls,documentWidth:document.documentElement.scrollWidth,viewportHeight:innerHeight,locale:document.documentElement.lang,direction:document.documentElement.dir||'ltr',
  category:document.getElementById('home-news-category').value,period:document.getElementById('home-news-period').value,source:document.getElementById('home-news-source-scope').value,
  scope:document.getElementById('discovery-cards').dataset.sourceScope,summary:document.getElementById('home-news-selection').textContent,
  englishAction:document.getElementById('home-news-english')!==null,
  titleContrast:contrast(document.getElementById('home-news-dialog-title')),
  labels:['home-news-category-label','home-news-period-label'].map(id=>({id,ratio:contrast(document.getElementById(id))})),
  expanded:document.getElementById('home-news-options-toggle').getAttribute('aria-expanded'),activeInside:dialog.contains(document.activeElement),
  documentFocused:document.hasFocus(),documentVisibility:document.visibilityState,
  activeElement:document.activeElement?{tag:document.activeElement.tagName,id:document.activeElement.id,role:document.activeElement.getAttribute('role'),tabIndex:document.activeElement.tabIndex}:null};
}
function assertFilterPanel(state,format,{compact=true}={}){
 assert.equal(state.open,true);assert.equal(state.modal,true,'filters use a real modal top layer and native inert background');
 assert.equal(state.expanded,'true');assert.equal(state.englishAction,false,'filtering never offers an English interface switch');
 assert.ok(state.documentWidth<=format.width+2);
 assert.ok(state.dialog.left>=-1&&state.dialog.right<=format.width+1&&state.dialog.top>=-1&&state.dialog.bottom<=state.viewportHeight+1,'filter panel fits the actual viewport');
 if(format.width<=760){
  assert.ok(Math.abs(state.dialog.bottom-state.viewportHeight)<=1,'mobile filters sit at the safe-area bottom');
  assert.ok(state.dialog.height<=Math.min(state.viewportHeight*.82,560)+1,'the sheet stays within its finite height budget');
  if(compact)assert.ok(state.dialog.height<=(format.width>=390?350:420),'the primary mobile filter UI is compact');
 }
 if(compact){assert.equal(state.advanced,false);assert.equal(state.sourceVisible,false);}
 for(const id of ['home-news-options-close','home-news-category','home-news-period','home-news-reset','home-news-apply',...(!compact?['home-news-source-scope']:[])]){
  const control=state.controls.find(value=>value.id===id);assert.ok(control?.visible,'filter exposes '+id);
  if(compact||id==='home-news-options-close'||id==='home-news-reset'||id==='home-news-apply'||id==='home-news-source-scope'){
   assert.ok(control.width>=43.5&&control.height>=43.5&&control.left>=-1&&control.right<=format.width+1&&control.top>=-1&&control.bottom<=state.viewportHeight+1,'filter action is a visible 44px target: '+JSON.stringify(control));
   assert.equal(control.uncovered,true,'filter action is not covered: '+id);
  }
  assert.ok(control.ratio!==null&&control.ratio>=4.5,'filter action text contrast: '+JSON.stringify(control));
 }
 assert.ok(state.titleContrast>=4.5);for(const label of state.labels)assert.ok(label.ratio>=4.5);
 if(compact){
  const category=state.controls.find(value=>value.id==='home-news-category'),period=state.controls.find(value=>value.id==='home-news-period');
  const overlap=Math.min(category.bottom,period.bottom)-Math.max(category.top,period.top);
  if(overlap>1)assert.ok(state.direction==='rtl'?category.left>=period.right-1:category.right<=period.left+1,'category and period follow the writing direction');
  else assert.ok(category.bottom<=period.top+1,'stacked filters follow their actual Category then Period DOM order');
 }
}
async function verifyVisibleSourceLanguage(call,format){
 const read=()=>evaluate(call,'('+filterPanelProbe.toString()+')()');
 await toggleDetails(call,'#home-news-options',false);
 const closed=await read();assert.equal(closed.open,false);assert.equal(closed.sourceVisible,false);assert.equal(closed.expanded,'false');
 assert.ok(closed.controls.every(control=>!control.visible),'closed filters do not occupy the reading layout');
 await toggleDetails(call,'#home-news-options',true);
 const opened=await read();assertFilterPanel(opened,format);
 await emitVisualPreview(call,'filters',format.width);
 const focusTrace=[{step:'opened',active:opened.activeElement,inside:opened.activeInside,focused:opened.documentFocused,visibility:opened.documentVisibility}];
 async function observeTab(step,options){
  await evaluate(call,'(()=>{window.__dlktFilterTabEvents=[];const record=event=>window.__dlktFilterTabEvents.push({type:event.type,key:event.key,shiftKey:event.shiftKey,altKey:event.altKey,ctrlKey:event.ctrlKey,metaKey:event.metaKey,trusted:event.isTrusted});document.addEventListener("keydown",record,{capture:true,once:true});document.addEventListener("keyup",record,{capture:true,once:true});return true;})()');
  await keyboard(call,'Tab',options);const state=await read();
  const events=await evaluate(call,'(()=>{const events=window.__dlktFilterTabEvents;delete window.__dlktFilterTabEvents;return events;})()');
  focusTrace.push({step,active:state.activeElement,inside:state.activeInside,focused:state.documentFocused,visibility:state.documentVisibility,events});
  assert.deepEqual(events,['keydown','keyup'].map(type=>({type,key:'Tab',shiftKey:options?.shift===true,altKey:false,ctrlKey:false,metaKey:false,trusted:true})),'native Tab receives the requested modifiers: '+JSON.stringify({viewport:format.width,trace:focusTrace}));
  assert.equal(state.activeInside,true,'Tab stays within the native modal: '+JSON.stringify({viewport:format.width,trace:focusTrace}));
  return state;
 }
 await focusSelector(call,'#home-news-apply');
 assert.equal((await observeTab('forward-boundary')).activeElement?.id,'home-news-options-close','Tab wraps from the final action to the first visible control');
 assert.equal((await observeTab('backward-boundary',{shift:true})).activeElement?.id,'home-news-apply','Shift+Tab wraps from the first control to the final action');
 for(let step=0;step<12;step++)await observeTab(step);
 for(const id of ['home-news-options-close','home-news-category','home-news-period','home-news-reset','home-news-apply'])assert.ok(focusTrace.some(item=>item.active?.id===id),'native Tab reaches '+id);
 await evaluate(call,'(()=>{document.getElementById("discovery-refresh").focus();return true;})()');
 assert.equal((await read()).activeInside,true,'background controls are inert while filters are open');
 const otherPeriod=opened.period==='today'?'recent':'today';
 await focusSelector(call,'#home-news-period');
 await evaluate(call,'(()=>{const p=document.getElementById("home-news-period");p.value='+JSON.stringify(otherPeriod)+';p.dispatchEvent(new Event("change",{bubbles:true}));document.dispatchEvent(new Event("dlkt:location-settled"));return true;})()');
 const draft=await read();assert.equal(draft.period,otherPeriod,'a background rerender preserves the open draft');assert.equal(draft.summary,opened.summary,'draft changes do not replace the live selection');
 await keyboard(call,'Escape');assert.equal((await read()).open,false);assert.equal(await evaluate(call,'document.activeElement?.id'),'home-news-options-toggle','Escape returns focus to the visible trigger');
 await toggleDetails(call,'#home-news-options',true);
 const cancelled=await read();assert.equal(cancelled.period,opened.period,'Escape discards the draft');
 await focusSelector(call,'#home-news-source-scope');
 const advanced=await read();assert.equal(advanced.advanced,true);assert.equal(advanced.sourceVisible,true);assertFilterPanel(advanced,format,{compact:false});
 await focusSelector(call,'#home-news-apply');assert.equal((await observeTab('advanced-forward-boundary')).activeElement?.id,'home-news-options-close');
 assert.equal((await observeTab('advanced-backward-boundary',{shift:true})).activeElement?.id,'home-news-apply');
 const nextScope=opened.scope==='all'?'edition':'all';
 await evaluate(call,'(()=>{const p=document.getElementById("home-news-source-scope");p.value='+JSON.stringify(nextScope)+';p.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
 assert.equal((await read()).scope,opened.scope,'source restriction is also an unapplied draft');
 async function waitForScope(scope){
  for(let attempt=0;attempt<80;attempt++){
   const ready=await evaluate(call,'(()=>({scope:document.getElementById("discovery-cards").dataset.sourceScope,busy:document.getElementById("discovery-cards").getAttribute("aria-busy")}))()');
   if(ready.scope===scope&&ready.busy==='false')return;
   await pause(100);
  }
  throw Error('DLKT_FILTER_SCOPE_TIMEOUT_'+scope);
 }
 await focusSelector(call,'#home-news-apply');await keyboard(call,'Enter');await waitForScope(nextScope);
 const applied=await read();assert.equal(applied.open,false);assert.equal(applied.scope,nextScope);assert.equal(applied.locale,opened.locale,'source restriction cannot change the reader language');
 await toggleDetails(call,'#home-news-options',true);
 assert.equal((await read()).advanced,false,'each opening starts with the concise controls');
 await focusSelector(call,'#home-news-reset');await keyboard(call,'Enter');
 const reset=await read();assert.equal(reset.category,'all');assert.equal(reset.period,'recent');assert.equal(reset.source,'all');assert.equal(reset.scope,nextScope,'Reset edits only the draft');
 await focusSelector(call,'#home-news-apply');await keyboard(call,'Enter');await waitForScope('all');
 await toggleDetails(call,'#home-news-options',true);
 await evaluate(call,'(()=>{document.getElementById("home-news-period").value='+JSON.stringify(opened.period)+';document.getElementById("home-news-category").value='+JSON.stringify(opened.category)+';document.getElementById("home-news-source-scope").value='+JSON.stringify(opened.scope)+';return true;})()');
 await focusSelector(call,'#home-news-apply');await keyboard(call,'Enter');await waitForScope(opened.scope);
 const restored=await read();assert.equal(restored.open,false);assert.equal(restored.locale,opened.locale);assert.equal(restored.period,opened.period);assert.equal(restored.category,opened.category);
 return {closed,opened,draft,cancelled,advanced,applied,reset,restored,focusTrace};
}
async function verifyTitleLinkPresentation(call){
 const selector='#discovery-cards .card-title-link';
 await evaluate(call,'(()=>{const a=document.querySelector('+JSON.stringify(selector)+');if(!a)throw Error("TITLE_LINK_MISSING");a.scrollIntoView({block:"center",behavior:"instant"});document.activeElement?.blur();return true;})()');
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
 const read=()=>evaluate(call,'(()=>{const a=document.querySelector('+JSON.stringify(selector)+'),card=a.closest("article"),button=card.querySelector(".source-link");const r=a.getBoundingClientRect(),s=getComputedStyle(a);return {href:a.href,button:button?.href,decoration:s.textDecorationLine,outlineStyle:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),hover:a.matches(":hover"),focus:a.matches(":focus-visible"),x:r.left+Math.min(r.width/2,20),y:r.top+Math.min(r.height/2,10)};})()');
 const before=await read();assert.equal(before.decoration,'none');assert.ok(before.href);assert.equal(before.href,before.button);
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:before.x,y:before.y});
 const hover=await read();assert.equal(hover.hover,true);assert.ok(hover.decoration.includes('underline'));
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
 await keyboard(call,'Tab');await focusSelector(call,selector);
 const focus=await read();assert.equal(focus.focus,true);assert.ok(focus.outlineWidth>=2&&focus.outlineStyle!=='none');assert.equal(focus.href,before.href);
 return {restingUnderline:false,hoverIndication:true,keyboardOutline:true,sameSourceDestination:true};
}

async function verifyActionStates(call,format){
 const pointerMedia=await evaluate(call,"({hover:matchMedia('(hover: hover)').matches,fine:matchMedia('(pointer: fine)').matches})");
 assert.deepEqual(pointerMedia,{hover:true,fine:true},'desktop hover scenario has a real mouse-capable media environment');
 const observations=[];
 for(const selector of ['#home-city','#glance-city']){
  await focusSelector(call,selector);
  await evaluate(call,'(()=>{document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center",behavior:"instant"});document.activeElement?.blur();return true;})()');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
  const resting=await evaluate(call,'('+actionSpacingProbe.toString()+')()');assertActionSpacing(resting,format);
  const before=resting.samples.find(row=>row.id===selector.slice(1));assert.ok(before);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:before.left+before.width/2,y:before.top+before.height/2});
  const hovering=await evaluate(call,'('+actionSpacingProbe.toString()+')()');assertActionSpacing(hovering,format);
  assert.equal(await evaluate(call,'document.querySelector('+JSON.stringify(selector)+').matches(":hover")'),true,'real pointer hover is exercised');
  const hovered=hovering.samples.find(row=>row.id===before.id);assert.ok(hovered);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});await keyboard(call,'Tab');await focusSelector(call,selector);
  const focused=await evaluate(call,'('+actionSpacingProbe.toString()+')()');assertActionSpacing(focused,format);
  assert.equal(await evaluate(call,'document.querySelector('+JSON.stringify(selector)+').matches(":focus-visible")'),true,'keyboard focus state is exercised');
  const focus=focused.samples.find(row=>row.id===before.id);assert.ok(focus);
  for(const after of [hovered,focus])for(const key of ['width','height','paddingInlineStart','paddingInlineEnd'])assert.ok(Math.abs(after[key]-before[key])<=.1,'hover/focus preserves action geometry');
  assert.notEqual(hovered.background,before.background,'hover paints the actual button surface');
  observations.push({id:before.id,resting:before,hovered,focused:focus});
  if(selector==='#home-city')await toggleDetails(call,'#home-news-options',false);
 }
 await evaluate(call,'(()=>{document.activeElement?.blur();window.scrollTo(0,0);return true;})()');
 return {status:'ACTION_STATES_PASS',pointerMedia,observations};
}
async function verifyActionLocales(call,format){
 const {t}=await import('../source/.build/src/i18n/locale.js');
 const original=await evaluate(call,"document.querySelector('#reader-language').value"),observations=[];
 const originalDraft=await evaluate(call,"document.querySelector('#entry-query').value"),draft='Controlled unsent city query';
 const readHeader=()=>evaluate(call,'('+function headerLocaleProbe(){
  const menu=document.querySelector('#header-menu'),nav=document.querySelector('#header-navigation'),root=document.querySelector('#discovery-cards');
  return {locale:document.documentElement.lang,expanded:menu?.getAttribute('aria-expanded'),hidden:nav?.hidden,
   label:menu?.querySelector('[data-menu-label]')?.textContent,action:menu?.getAttribute('aria-label'),
   account:nav?.querySelector('a[href="/account"]')?.textContent,accountHref:nav?.querySelector('a[href="/account"]')?.getAttribute('href'),
   city:document.querySelector('#glance-city-label')?.textContent,headerCity:document.querySelector('#entry-show-city')?.textContent,
   active:document.activeElement?.id,draft:document.querySelector('#entry-query')?.value,busy:root?.getAttribute('aria-busy'),
   originals:[...root?.querySelectorAll('article[data-news-stream-key]:not([data-knowledge-id])')??[]].map(node=>({
    key:node.dataset.newsStreamKey,title:node.querySelector(':scope > details.evidence dl dd')?.textContent??null,
    url:node.querySelector(':scope > .card-content a.source-link')?.href??null,
   })).sort((a,b)=>a.key.localeCompare(b.key))};
 }.toString()+')()');
 const copy={
  en:{open:'Open menu',close:'Close menu',opened:'Close',closed:'Menu',account:'My account',city:'Bucharest'},
  ro:{open:'Deschide meniul',close:'Închide meniul',opened:'Închide',closed:'Meniu',account:'Contul meu',city:'Bucuresti'},
 };
 let restoredHeader=null;
 await evaluate(call,'(()=>{document.querySelector("#entry-query").value='+JSON.stringify(draft)+';return true;})()');
 async function choose(locale){
  await focusSelector(call,'#reader-language');
  const before=await readHeader();assert.equal(before.expanded,'true');assert.equal(before.hidden,false);
  assert.equal(before.active,'reader-language');assert.equal(before.draft,draft);assert.ok(before.originals.length>0);
  assert.ok(before.originals.every(source=>source.title?.trim()&&source.url),'every original has actual publisher text and a source destination');
  await evaluate(call,'(()=>{const picker=document.querySelector("#reader-language");picker.value='+JSON.stringify(locale)+';picker.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
  let opened=null;
  for(let i=0;i<40;i++){
   const current=await readHeader();
   if(current.locale===locale&&current.busy==='false'&&current.originals.length===before.originals.length){opened=current;break;}
   await pause(50);
  }
  if(opened===null)throw Error('DLKT_ACTION_LOCALE_TIMEOUT');
  assert.equal(opened.expanded,'true');assert.equal(opened.hidden,false);assert.equal(opened.active,'reader-language','changing language keeps focus in the open menu');
  assert.equal(opened.draft,draft,'language presentation preserves the unsubmitted entry query');
  assert.deepEqual(opened.originals,before.originals,'language changes preserve the exact original headlines and source destinations');
  assert.equal(opened.accountHref,'/account');assert.equal(opened.city,t(locale,'bucharestName'));assert.equal(opened.headerCity,opened.city);
  const expected=copy[locale];
  if(expected){assert.equal(opened.label,expected.opened);assert.equal(opened.action,expected.close);assert.equal(opened.account,expected.account);assert.equal(opened.city,expected.city);}
  await keyboard(call,'Escape');
  const closed=await readHeader();assert.equal(closed.expanded,'false');assert.equal(closed.hidden,true);assert.equal(closed.active,'header-menu');
  assert.equal(closed.draft,draft);assert.deepEqual(closed.originals,opened.originals);
  if(expected){assert.equal(closed.label,expected.closed);assert.equal(closed.action,expected.open);assert.equal(closed.account,expected.account);}
  return {locale,opened:{label:opened.label,action:opened.action,account:opened.account,city:opened.city,active:opened.active},
   closed:{label:closed.label,action:closed.action,active:closed.active},draftPreserved:true,originalHeadlinesPreserved:opened.originals.length};
 }
 try{
  for(const locale of ['en','de','ar']){
   const header=await choose(locale);
   const measured=await evaluate(call,'('+actionSpacingProbe.toString()+')()');assertActionSpacing(measured,format);
   assert.equal(measured.locale,locale);if(locale==='ar')assert.equal(measured.direction,'rtl');
   let primaryNavigation=null,dualUtility=null;
   if(locale==='ar'){
    await evaluate(call,'(()=>{window.scrollTo({top:0,behavior:"instant"});return true;})()');
    primaryNavigation=await evaluate(call,'('+primaryNavigationProbe.toString()+')()');assertPrimaryNavigation(primaryNavigation,format);
    dualUtility=await evaluate(call,'('+glanceDualUtilityProbe.toString()+')('+readerPresentationProbe.toString()+')');
    assertGlanceControlGeometry(dualUtility.controls,format.width,{requireBoth:true,direction:'rtl'});
    assert.equal(dualUtility.utilityTextFits,true,'both contextual utilities fit in RTL');
    assertReaderPresentation(dualUtility.presentation,format.width,{forex:true});
   }
   await toggleDetails(call,'#home-news-options',true);
   const filters=await evaluate(call,'('+filterPanelProbe.toString()+')()');assertFilterPanel(filters,format);
   if(locale==='ar')await emitVisualPreview(call,'filters-rtl',format.width);
   await toggleDetails(call,'#home-news-options',false);
   observations.push({...measured,header,primaryNavigation,dualUtility,filters});
  }
 }finally{
  try{restoredHeader=await choose(original);}
  finally{await evaluate(call,'(()=>{document.querySelector("#entry-query").value='+JSON.stringify(originalDraft)+';return true;})()');}
 }
 return {status:'ACTION_LOCALES_PASS',observations,restoredHeader};
}

/** CSS-pixel geometry: DPR changes raster density, not this padding contract. */
function readingDetailProbe(){
 const visible=node=>{
  if(!node||node.getClientRects().length===0||getComputedStyle(node).visibility==='hidden'||getComputedStyle(node).display==='none')return false;
  // Closed details can retain layout boxes for descendants that are not painted.
  // Only their first summary is visible; expanded evidence is still measured.
  for(let parent=node.parentElement;parent;parent=parent.parentElement){
   if(parent.tagName==='DETAILS'&&!parent.open){
    const summary=[...parent.children].find(child=>child.tagName==='SUMMARY');
    if(!summary?.contains(node))return false;
   }
  }
  return true;
 };
 const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
 const painted=node=>{
  const range=document.createRange();range.selectNodeContents(node);const text=range.getBoundingClientRect(),box=rect(node),style=getComputedStyle(node);
  let fits=text.left>=box.left-1&&text.right<=box.right+1&&text.top>=box.top-1&&text.bottom<=box.bottom+1;
  for(let parent=node.parentElement;parent&&parent!==document.body;parent=parent.parentElement){
   const parentStyle=getComputedStyle(parent),bound=rect(parent);
   if(['hidden','clip'].includes(parentStyle.overflowX))fits&&=text.left>=bound.left-1&&text.right<=bound.right+1;
   if(['hidden','clip'].includes(parentStyle.overflowY))fits&&=text.top>=bound.top-1&&text.bottom<=bound.bottom+1;
  }
  return {text:node.textContent?.trim()??'',fits,clamp:style.webkitLineClamp,overflow:style.textOverflow,
   insetLeft:text.left-box.left,insetRight:box.right-text.right,insetTop:text.top-box.top,insetBottom:box.bottom-text.bottom,...box};
 };
 const badges=[...document.querySelectorAll('#discovery-cards .card-topic,#home-local-cards .card-topic')].filter(visible).map(node=>{
  const style=getComputedStyle(node),background=style.backgroundColor;
  return {card:node.closest('article')?.dataset.cardId??node.closest('article')?.dataset.localId??'',
   news:Boolean(node.closest('article[data-news-stream-key]')),photoUnavailable:Boolean(node.closest('.photo-unavailable')),filled:background!=='transparent'&&background!=='rgba(0, 0, 0, 0)',
   background,paddingInlineStart:parseFloat(style.paddingInlineStart),paddingInlineEnd:parseFloat(style.paddingInlineEnd),
   paddingBlockStart:parseFloat(style.paddingBlockStart),paddingBlockEnd:parseFloat(style.paddingBlockEnd),...painted(node)};
 });
 const actions=[...document.querySelectorAll('#discovery-cards .card-actions>.source-link,#home-local-cards .source-link')].filter(visible).map(node=>({
  card:node.closest('article')?.dataset.cardId??node.closest('article')?.dataset.localId??'',...painted(node)}));
 return {viewport:innerWidth,devicePixelRatio,visualScale:visualViewport?.scale??null,badges,actions};
}
function assertReadingDetails(measured,format,{requireFallback=false}={}){
 const details=measured.details;assert.ok(details.badges.length>=fixtureMinimumBadges,'category labels are actually measured');
 assert.ok(details.actions.length>=7,'source actions are actually measured');
 for(const badge of details.badges){
  assert.equal(badge.fits,true,'complete category text stays inside its painted surface: '+JSON.stringify(badge));
  assert.ok(['','none','0','normal'].includes(badge.clamp));assert.notEqual(badge.overflow,'ellipsis');
  if(badge.filled||badge.photoUnavailable){
   assert.ok(badge.paddingInlineStart>=8&&badge.paddingInlineEnd>=8&&badge.paddingBlockStart>=4&&badge.paddingBlockEnd>=4,
    'filled category badges retain inner spacing, including unavailable photos: '+JSON.stringify(badge));
   assert.ok(badge.insetLeft>=7&&badge.insetRight>=7&&badge.insetTop>=3&&badge.insetBottom>=3,
    'category glyphs remain inset from all four surface edges: '+JSON.stringify(badge));
  }
 }
 if(requireFallback){
  assert.ok(details.badges.some(value=>value.photoUnavailable),'the actual failed-photo layout is exercised');
  assert.ok(details.badges.some(value=>value.news&&value.text.length>=18),'a long editorial category label is actually exercised');
 }
 for(const action of details.actions){
  assert.equal(action.fits,true,'the full source CTA text fits its wrapping control: '+JSON.stringify(action));
  assert.ok(['','none','0','normal'].includes(action.clamp));assert.notEqual(action.overflow,'ellipsis');
  assert.ok(action.width>=43.5&&action.height>=43.5&&action.left>=-1&&action.right<=format.width+1,'source action remains a 44px target inside the CSS viewport');
 }
 if(format.dpr===3){
  assert.equal(details.devicePixelRatio,3,'the 440px scenario actually uses DPR 3');
  assert.ok(details.visualScale!==null&&Math.abs(details.visualScale-1)<.01,'DPR 3 is measured at normal visual scale, not claimed as zoom');
 }
}
const fixtureMinimumBadges=7;
/** Trigger the real lazy-image failure path, without replacing card DOM or records. */
async function settleFixturePhotos(call){
 const count=await evaluate(call,"document.querySelectorAll('#discovery-cards img[data-article-photo]').length");
 assert.ok(count>0&&count<=9,'bounded fixture contains normal article-photo requests');
 for(let index=0;index<count;index++){
  await evaluate(call,'(()=>{document.querySelectorAll("#discovery-cards img[data-article-photo]")['+index+']?.scrollIntoView({block:"center"});return true;})()');
  for(let attempt=0;attempt<30;attempt++){
   const settled=await evaluate(call,'(()=>{const n=document.querySelectorAll("#discovery-cards img[data-article-photo]")['+index+'];return !n||n.complete||n.closest(".card-photo")?.dataset.photoFailed==="true";})()');
   if(settled)break;if(attempt===29)throw Error('DLKT_QA_PHOTO_FALLBACK_TIMEOUT');await pause(50);
  }
 }
 await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
}

async function keyboard(call,key,{shift=false}={}){
 const code={Enter:13,Escape:27,Tab:9,Space:32}[key];assert.ok(code,'only the tested keyboard actions are used');
 const actualKey=key==='Space'?' ':key,text=key==='Enter'?'\r':key==='Space'?' ':null;
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:actualKey,code:key,windowsVirtualKeyCode:code,modifiers:shift?8:0,...(text===null?{}:{text,unmodifiedText:text})});
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:actualKey,code:key,windowsVirtualKeyCode:code,modifiers:shift?8:0});
 await pause(30);
}
async function focusSelector(call,selector){
 const gates=await evaluate(call,'(()=>{const node=document.querySelector('+JSON.stringify(selector)+');if(!node)return null;const menu=node.closest("#header-navigation"),filters=node.closest("#home-news-options"),advanced=node.closest("#home-news-advanced");return {menu:Boolean(menu&&(menu.hidden||getComputedStyle(menu).display==="none")),filters:Boolean(filters&&!filters.open),advanced:Boolean(advanced&&(!advanced.open||Boolean(filters&&!filters.open))&&!advanced.querySelector(":scope > summary")?.contains(node))};})()');
 assert.ok(gates,'keyboard target exists: '+selector);
 if(gates.menu){await focusSelector(call,'#header-menu');await keyboard(call,'Enter');}
 if(gates.filters)await toggleDetails(call,'#home-news-options',true);
 if(gates.advanced)await toggleDetails(call,'#home-news-advanced',true);
 assert.equal(await evaluate(call,'(()=>{const node=document.querySelector('+JSON.stringify(selector)+');if(!node)return false;node.scrollIntoView({block:"center",behavior:"instant"});node.focus();return document.activeElement===node&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=="hidden";})()'),true,'keyboard target is visible and receives focus: '+selector);
}
async function toggleDetails(call,selector,open){
 if(await evaluate(call,'document.querySelector('+JSON.stringify(selector)+')?.open')===open)return;
 const action=selector==='#home-news-options'?(open?'#home-news-options-toggle':'#home-news-options-close'):selector+' > summary';
 await focusSelector(call,action);await keyboard(call,'Enter');
 assert.equal(await evaluate(call,'document.querySelector('+JSON.stringify(selector)+')?.open'),open,'native disclosure responds to Enter: '+selector);
}
function primaryNavigationProbe(){
 const nav=document.getElementById('reader-primary-nav');
 if(!nav)return null;
 const visible=node=>!node.hidden&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden'&&getComputedStyle(node).display!=='none';
 const box=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
 const controls=[...nav.querySelectorAll('button,a[href]')].filter(visible).map(node=>{
  const r=box(node),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  return {id:node.id,label:node.textContent?.trim()??'',hit:Boolean(hit&&(hit===node||node.contains(hit))),...r};
 });
 return {controls,active:[...nav.querySelectorAll('[aria-current="page"]')].map(node=>node.id),
  profile:document.getElementById('reader-profile')?.getAttribute('href'),
  position:getComputedStyle(nav).position,...box(nav),viewportHeight:innerHeight,reservedSpace:parseFloat(getComputedStyle(document.body).paddingBottom),
  view:document.body.dataset.entryView,worldOpen:document.querySelector('#world-explore')?.hidden===false,
  saved:document.querySelector('[data-view="saved"]')?.getAttribute('aria-pressed')==='true'};
}
function assertPrimaryNavigation(state,format){
 assert.ok(state,'primary navigation exists');
 assert.equal(state.controls.length,4,'Home, Explore, Saved and Profile are directly available');
 assert.deepEqual(new Set(state.controls.map(control=>control.id)),new Set(['entry-today','world-nav','entry-saved','reader-profile']));
 assert.deepEqual(state.active,['entry-today'],'the initial primary navigation has exactly one active destination');
 assert.equal(state.profile,'/wallet','Profile opens the real private-profile route');
 for(const control of state.controls){
  assert.ok(control.label.length>0,'navigation has a visible text label: '+control.id);
  assert.ok(control.width>=43.5&&control.height>=43.5,'primary navigation retains44px targets: '+JSON.stringify(control));
  assert.ok(control.left>=-1&&control.right<=format.width+1,'primary navigation stays inside the viewport');
  assert.equal(control.hit,true,'primary navigation target is not covered: '+control.id);
 }
 if(format.width<=760){
  assert.equal(state.position,'fixed','mobile navigation remains directly available');
  assert.ok(state.reservedSpace>=state.height-1,'document reserves the full measured navigation height, including enlarged labels');
  assert.ok(state.bottom<=state.viewportHeight+1&&state.top>=0,'mobile navigation fits the visual viewport');
 }
}
async function verifyNavigation(call,format,{exerciseViews=true}={}){
 await evaluate(call,'(()=>{window.scrollTo({top:0,behavior:"instant"});return true;})()');
 const primary=await evaluate(call,'('+primaryNavigationProbe.toString()+')()');
 assertPrimaryNavigation(primary,format);
 async function active(expected){
  let state;
  for(let attempt=0;attempt<60;attempt++){
   state=await evaluate(call,'('+primaryNavigationProbe.toString()+')()');
   const view=expected==='world-nav'?state?.worldOpen===true:expected==='entry-saved'?state?.view==='topics'&&state.saved&&state.worldOpen===false:state?.view==='start'&&state.worldOpen===false;
   if(view&&state.active.length===1&&state.active[0]===expected)return state;
   await pause(50);
  }
  throw Error('DLKT_PRIMARY_NAVIGATION_TIMEOUT_'+JSON.stringify({expected,state}));
 }
 if(exerciseViews){
  await focusSelector(call,'#world-nav');await keyboard(call,'Enter');await active('world-nav');
  await focusSelector(call,'#entry-saved');await keyboard(call,'Enter');await active('entry-saved');
  await focusSelector(call,'.skip');await keyboard(call,'Enter');
  assert.equal(await evaluate(call,"document.activeElement?.id==='reader-content'&&document.activeElement.getClientRects().length>0"),true,'Skip reaches the visible main content from Saved');
  await focusSelector(call,'#reader-home-slot button:not([hidden])');await keyboard(call,'Enter');await active('entry-today');
  await focusSelector(call,'.skip');await keyboard(call,'Enter');
  assert.equal(await evaluate(call,"document.activeElement?.id==='reader-content'&&document.activeElement.getClientRects().length>0"),true,'Skip reaches the visible main content from Home');
 }
 await evaluate(call,'(()=>{window.scrollTo({top:0,behavior:"instant"});return true;})()');
 await focusSelector(call,'#header-menu');await keyboard(call,'Enter');
 assert.equal(await evaluate(call,"document.getElementById('header-menu').getAttribute('aria-expanded')"),'true','keyboard opens the secondary menu at every viewport');
 assert.equal(await evaluate(call,"Boolean(document.activeElement?.closest('#header-navigation'))"),true,'opening the menu moves focus into its controls');
 const secondary=await evaluate(call,'('+function secondaryNavigationProbe(){
  const nav=document.getElementById('header-navigation');
  return {controls:[...nav.querySelectorAll('a,button,select')].filter(node=>!node.hidden&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden').map(node=>{
   const r=node.getBoundingClientRect();return {id:node.id||node.textContent,width:r.width,height:r.height,left:r.left,right:r.right};
  }),account:Boolean(nav.querySelector('a[href="/account"]'))};
 }.toString()+')()');
 for(const id of ['reader-language','reader-theme-toggle','glance-read','entry-show-city','personalise-button'])assert.ok(secondary.controls.some(control=>control.id===id),'secondary menu exposes '+id);
 assert.equal(secondary.account,true,'account management stays available');
 for(const target of secondary.controls)assert.ok(target.width>=43.5&&target.height>=43.5&&target.left>=-1&&target.right<=format.width+1,'secondary menu controls remain accessible44px targets: '+JSON.stringify(target));
 const actionSpacing=await evaluate(call,'('+actionSpacingProbe.toString()+')()');assertActionSpacing(actionSpacing,format);
 await focusSelector(call,'#reader-language');await keyboard(call,'Tab');
 assert.equal(await evaluate(call,"Boolean(document.activeElement?.closest('#header-navigation'))"),true,'Tab reaches another menu control');
 await keyboard(call,'Escape');
 assert.equal(await evaluate(call,"document.getElementById('header-menu').getAttribute('aria-expanded')"),'false','Escape closes the secondary menu');
 assert.equal(await evaluate(call,"document.activeElement===document.getElementById('header-menu')"),true,'Escape restores focus to the menu control');
 await evaluate(call,'(()=>{window.scrollTo({top:0,behavior:"instant"});return true;})()');
 return {compact:format.width<=760,keyboard:true,primary,secondary,activeUniqueAcrossViews:exerciseViews,actionSpacing};
}
function disclosureTextProbe(expected){
 const visible=node=>Boolean(node)&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden'&&getComputedStyle(node).display!=='none';
 const fits=node=>{
  if(!visible(node))return false;const range=document.createRange();range.selectNodeContents(node);
  const text=range.getBoundingClientRect(),bound=node.getBoundingClientRect(),style=getComputedStyle(node);
  return text.left>=bound.left-1&&text.right<=bound.right+1&&text.top>=bound.top-1&&text.bottom<=bound.bottom+1
   &&node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1
   &&['','none','0','normal'].includes(style.webkitLineClamp)&&style.textOverflow!=='ellipsis';
 };
 const card=[...document.querySelectorAll('#home-local-cards article[data-local-id]')].find(node=>node.dataset.localId===expected.id);
 const reading=card?.querySelector('details.local-reading');
 const wanted=[...expected.reading.paragraphs,...(expected.reading.period?[expected.reading.period]:[]),...(expected.reading.nextStep?[expected.reading.nextStep]:[])];
 const paragraphs=[...(card?.querySelectorAll('p')??[])],evidence=card?.querySelector('.evidence');
 const evidenceParagraphs=[...(evidence?.querySelectorAll('p')??[])];
 return {open:reading?.open??false,evidenceOpen:evidence?.open??false,
  evidenceFacts:expected.facts.map(text=>evidenceParagraphs.some(node=>node.textContent===text&&fits(node))),
  documentHashVisible:expected.documentHash===null||evidenceParagraphs.some(node=>node.textContent.includes(expected.documentHash)&&fits(node)),paragraphs:wanted.map(text=>({found:paragraphs.some(node=>node.textContent===text),fits:paragraphs.some(node=>node.textContent===text&&fits(node))})),
  evidenceExists:Boolean(card?.querySelector('.evidence')),documentHashRetained:expected.documentHash===null||Boolean(card?.textContent.includes(expected.documentHash)),
  factsRetained:expected.facts.every(text=>card?.textContent.includes(text))};
}
function expandedSourcesProbe(groupKey){
 const card=[...document.querySelectorAll('#discovery-cards article[data-news-stream-key]')].find(node=>node.dataset.storyKey===groupKey);
 return [...(card?.querySelectorAll('.news-story-source-link')??[])].map(node=>{
  const style=getComputedStyle(node),range=document.createRange();range.selectNodeContents(node);
  const text=range.getBoundingClientRect(),bound=node.getBoundingClientRect();
  return {title:node.textContent,url:node.href,visible:node.getClientRects().length>0&&style.visibility!=='hidden',
   fits:text.left>=bound.left-1&&text.right<=bound.right+1&&text.top>=bound.top-1&&text.bottom<=bound.bottom+1
    &&node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1,
   lineClamp:style.webkitLineClamp,overflow:style.textOverflow,width:bound.width,height:bound.height};
 });
}
async function verifyDisclosures(call,format,fixture){
 await toggleDetails(call,'#home-news-options',true);
 const expanded=await measureReader(call,fixture);assertReaderGeometry(expanded,format,fixture);assertReadingLayout(expanded,format,fixture,{compact:false});
 assert.ok(expanded.controls.some(control=>control.id==='home-news-period'),'period control is available in the modal filters');
 await focusSelector(call,'#home-news-period');await keyboard(call,'Escape');
 assert.equal(await evaluate(call,"document.getElementById('home-news-options').open"),false,'Escape closes the filter panel');
 assert.equal(await evaluate(call,"document.activeElement?.id"),'home-news-options-toggle','Escape restores the filter action');
 const outside=await evaluate(call,'(()=>{const n=document.activeElement,r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {visibleUncovered:r.width>=44&&r.height>=44&&Boolean(hit&&(hit===n||n.contains(hit))),active:n.id};})()');
 assert.equal(outside.visibleUncovered,true,'the returned filter trigger is visible and uncovered');

 // The static information action replaces the old ticker route to sources/preferences.
 await focusSelector(call,'#glance-read');await keyboard(call,'Enter');
 assert.equal(await evaluate(call,"document.getElementById('glance-list').open"),true,'visible context action opens sources and preferences');
 assertActionSpacing(await evaluate(call,'('+actionSpacingProbe.toString()+')()'),format);
 await keyboard(call,'Escape');
 assert.equal(await evaluate(call,"document.getElementById('glance-list').open"),false);
 assert.equal(await evaluate(call,"document.activeElement?.id"),'header-menu','a menu-launched context dialog restores the visible menu trigger');
 assert.equal(await evaluate(call,"document.getElementById('glance-ribbon').hidden"),true,'ordinary headlines are not repeated in the moving ribbon');
 const expectedWeather=fixture.localExpected.find(value=>value.id.startsWith('weather:'));assert.ok(expectedWeather);
 await focusSelector(call,'#glance-weather-quick');await keyboard(call,'Enter');
 const weatherDialog=await evaluate(call,'('+function weatherDialogProbe(){
  const dialog=document.getElementById('glance-detail'),body=document.getElementById('glance-detail-body');
  return {open:dialog.open,title:document.getElementById('glance-detail-title').textContent,
   text:body.textContent,source:body.querySelector('.source-link')?.href??null,
   sourceTarget:body.querySelector('.source-link')?.target??null,sourceRel:body.querySelector('.source-link')?.rel??null,
   width:document.documentElement.scrollWidth,
   units:[...body.querySelectorAll('.local-temperature-value')].map(unit=>{
    const range=document.createRange();range.selectNodeContents(unit);
    return {text:unit.textContent,whiteSpace:getComputedStyle(unit).whiteSpace,lines:[...range.getClientRects()].filter(r=>r.width>0&&r.height>0).length};
   })};
 }.toString()+')()');
 assert.equal(weatherDialog.open,true,'weather control opens its real dialog');
 assert.equal(weatherDialog.title,expectedWeather.reading.title);
 for(const paragraph of expectedWeather.reading.paragraphs)assert.ok(weatherDialog.text.includes(paragraph),'dialog uses the same complete forecast reading');
 assert.deepEqual(weatherDialog.units.map(unit=>unit.text),['−4,8\u00a0°C','−3,8\u00a0°C']);
 for(const unit of weatherDialog.units){assert.equal(unit.whiteSpace,'nowrap');assert.equal(unit.lines,1,'dialog number and Celsius unit stay on one painted line at '+format.width+'px');}
 assert.equal(weatherDialog.source,expectedWeather.sourceUrl);assert.equal(weatherDialog.sourceTarget,'_blank');
 assert.ok(weatherDialog.sourceRel.split(/\s+/u).includes('noopener')&&weatherDialog.sourceRel.split(/\s+/u).includes('noreferrer'));
 assert.ok(weatherDialog.width<=format.width+2,'weather dialog has no horizontal document overflow');
 await keyboard(call,'Escape');
 assert.equal(await evaluate(call,"document.getElementById('glance-detail').open"),false);
 assert.equal(await evaluate(call,"document.activeElement?.id"),'glance-weather-quick','weather dialog restores its visible trigger');
 const local=[];
 for(const expected of fixture.localExpected){
  const selector='#home-local-cards article[data-local-id="'+expected.id+'"] details.local-reading';
  await toggleDetails(call,selector,true);
  const details=await evaluate(call,'('+disclosureTextProbe.toString()+')('+JSON.stringify(expected)+')');
  assert.equal(details.open,true);assert.ok(details.paragraphs.length>0,'local reading contains useful information');
  assert.ok(details.paragraphs.every(value=>value.found&&value.fits),'every local reading paragraph and period is accessible without clipping: '+expected.id);
  assert.equal(details.evidenceExists,true,'local source provenance remains available');
  assert.equal(details.documentHashRetained,true,'operator evidence identity is retained');assert.equal(details.factsRetained,true,'local evidence facts are retained');
  const provenance='#home-local-cards article[data-local-id="'+expected.id+'"] .evidence';
  await toggleDetails(call,provenance,true);
  const evidence=await evaluate(call,'('+disclosureTextProbe.toString()+')('+JSON.stringify(expected)+')');
  assert.equal(evidence.evidenceOpen,true,'local provenance opens with the keyboard');
  assert.equal(evidence.documentHashVisible,true,'operator evidence identity is readable when expanded');
  assert.ok(evidence.evidenceFacts.every(Boolean),'local evidence facts are readable when expanded');
  const expandedLocal=await measureReader(call,fixture);assertReaderGeometry(expandedLocal,format,fixture);assertActionSpacing(expandedLocal.actionSpacing,format);
  await toggleDetails(call,provenance,false);
  await toggleDetails(call,selector,false);local.push({id:expected.id,paragraphs:details.paragraphs.length,evidence:true});
 }
 const groupSelector='#discovery-cards article[data-story-key="'+fixture.groupKey+'"] .news-story-sources';
 const sourcesWereOpen=await evaluate(call,'document.querySelector('+JSON.stringify(groupSelector)+')?.open');
 if(sourcesWereOpen===true)await toggleDetails(call,groupSelector,false);
 await toggleDetails(call,groupSelector,true);
 const originals=await evaluate(call,'('+expandedSourcesProbe.toString()+')('+JSON.stringify(fixture.groupKey)+')');
 assertActionSpacing(await evaluate(call,'('+actionSpacingProbe.toString()+')()'),format);
 assert.deepEqual(new Set(originals.map(value=>value.url)),new Set(fixture.urls),'expanded sources expose every original URL');
 assert.deepEqual(new Set(originals.map(value=>value.title)),new Set(fixture.titles),'expanded sources keep every exact original title');
 for(const original of originals){
  assert.equal(original.visible,true);assert.equal(original.fits,true,'expanded source headline is complete');
  assert.ok(['','none','0','normal'].includes(original.lineClamp));assert.notEqual(original.overflow,'ellipsis');
  assert.ok(original.width>=43.5&&original.height>=43.5,'expanded original source links remain 44px targets');
 }
 if(sourcesWereOpen!==true)await toggleDetails(call,groupSelector,false);
 await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');return {filters:true,weatherDialog,local,originals:originals.length};
}
function contrastProbe({allCards=false,rootSelector=null}={}){
 const rgba=value=>{
  const match=/^rgba?\(([^)]+)\)$/u.exec(value),srgb=/^color\(srgb ([^)]+)\)$/u.exec(value);
  if(!match&&!srgb)return null;
  const parts=(match??srgb)[1].split(/[,\s/]+/u).filter(Boolean).map(Number);
  return parts.length>=3&&parts.every(Number.isFinite)?[parts[0]*(srgb?255:1),parts[1]*(srgb?255:1),parts[2]*(srgb?255:1),parts[3]??1]:null;
 };
 const blend=(front,back)=>front.slice(0,3).map((channel,index)=>channel*front[3]+back[index]*(1-front[3]));
 const luminance=color=>color.map(channel=>{const c=channel/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;}).reduce((value,c,index)=>value+c*[.2126,.7152,.0722][index],0);
 const background=node=>{
  const ancestors=[];for(let current=node;current;current=current.parentElement)ancestors.push(current);
  let result=[255,255,255];for(const current of ancestors.reverse()){const color=rgba(getComputedStyle(current).backgroundColor);if(!color)return null;result=blend(color,result);}return result;
 };
 const visible=node=>{
  if(!node||node.getClientRects().length===0||getComputedStyle(node).visibility==='hidden'||getComputedStyle(node).display==='none')return false;
  for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS'&&!parent.open){
   const summary=[...parent.children].find(child=>child.tagName==='SUMMARY');if(!summary?.contains(node))return false;
  }
  return true;
 };
 const over=(front,back)=>{
  const alpha=front[3]+back[3]*(1-front[3]);
  return [...front.slice(0,3).map((channel,index)=>alpha?(channel*front[3]+back[index]*back[3]*(1-front[3]))/alpha:0),alpha];
 };
 // Composite the text and its adjacent background through every actual opacity
 // group. Reading text has solid panels; a background image cannot be inferred.
 const pixels=node=>{
  let ink=rgba(getComputedStyle(node).color),back=[0,0,0,0];const opacity=[];
  if(!ink)return null;
  for(let current=node;current;current=current.parentElement){
   const style=getComputedStyle(current),layer=rgba(style.backgroundColor),alpha=Number(style.opacity);
   if(!layer||!Number.isFinite(alpha)||alpha<0||alpha>1)return null;
   // An opaque descendant panel shields text from an ancestor's photo/gradient.
   if(style.backgroundImage!=='none'&&(ink[3]<1||back[3]<1))return null;
   ink=over(ink,layer);back=over(back,layer);ink[3]*=alpha;back[3]*=alpha;
   if(alpha!==1)opacity.push({tag:current.tagName,className:current.className,value:alpha});
  }
  return {ink:over(ink,[255,255,255,1]).slice(0,3),background:over(back,[255,255,255,1]).slice(0,3),opacity};
 };
 const role=node=>{
  if(node.closest('.source-link'))return 'source-button';
  if(node.closest('.card-topic'))return 'badge';
  if(node.closest('h3,.card-title-link'))return 'title';
  if(node.closest('.publisher-citation,.card-publisher,.card-boundary,.card-photo-caption'))return 'source-credit';
  if(node.closest('.card-date,[data-original-language],.card-meta,.news-origin-meta'))return 'meta';
  if(node.closest('button'))return 'button';if(node.closest('a'))return 'link';return 'body';
 };
 const cards=rootSelector!==null?[...document.querySelectorAll(rootSelector)]:allCards?[...document.querySelectorAll('#discovery-cards article[data-news-stream-key]:not([data-knowledge-id]),#home-local-cards article[data-local-id]')]
  :[document.querySelector('#discovery-cards article[data-news-stream-key]')].filter(Boolean);
 const samples=cards.flatMap(card=>{
  const nodes=allCards?[...card.querySelectorAll('*')].filter(node=>node instanceof HTMLElement&&visible(node)
   &&[...node.childNodes].some(child=>child.nodeType===Node.TEXT_NODE&&child.textContent?.trim()))
   :[...new Set(card.querySelectorAll('h3,.publisher-citation,.card-publisher,.card-date,[data-original-language],.card-actions .source-link'))].filter(node=>node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden');
  return nodes.map(node=>{
   const style=getComputedStyle(node),foreground=rgba(style.color),composite=allCards?pixels(node):null,back=allCards?composite?.background??null:background(node);
   const fontSize=parseFloat(style.fontSize),weight=parseInt(style.fontWeight,10),large=fontSize>=24||(fontSize>=18.66&&weight>=700);
   const painted=allCards?composite?.ink??null:foreground&&back?blend(foreground,back):null,a=painted?luminance(painted):null,b=back?luminance(back):null;
   return {tag:node.tagName,className:node.className,text:node.textContent?.slice(0,100),foreground:style.color,background:back,
    ...(allCards?{cardId:card.dataset.cardId??card.dataset.localId,surface:card.dataset.readerSurface,role:role(node),opacity:composite?.opacity??null}:{}),
    ratio:a!==null&&b!==null?(Math.max(a,b)+.05)/(Math.min(a,b)+.05):null,minimum:large?3:4.5};
  });
 });
 return {theme:document.documentElement.dataset.readerTheme,page:background(document.body),samples,
  ...(allCards?{cards:cards.map(card=>({id:card.dataset.cardId??card.dataset.localId,kind:rootSelector!==null?'surface':card.hasAttribute('data-news-stream-key')?'news':'local',
   surface:card.dataset.readerSurface,visible:visible(card),backgroundColor:rgba(getComputedStyle(card).backgroundColor),background:pixels(card)?.background??null,
   photoUnavailable:Boolean(card.querySelector('.photo-unavailable')),validPhoto:[...card.querySelectorAll('img[data-article-photo]')].some(img=>img.complete&&img.naturalWidth>0)}))}:{})};
};
// Product-approved paints are checked against browser results, not re-derived from CSS tokens.
const approvedPrismSurfaces={paper:'#F0EDE5',ivory:'#D8D6CD',coral:'#F66061',berry:'#142D44',wine:'#7D969B',gold:'#B7C4C3',yellow:'#FFDE21'};
function assertPaletteContrast(measured,fixture,{prism=false}={}){
 assert.equal(measured.theme,prism?'prism':'night');
 const news=measured.cards.filter(card=>card.kind==='news'),local=measured.cards.filter(card=>card.kind==='local');
 assert.equal(news.length,fixture.storyCount);assert.deepEqual(new Set(local.map(card=>card.id)),new Set(fixture.localIds));
 const cycle=Object.keys(approvedPrismSurfaces);
 assert.deepEqual(new Set(news.slice(0,cycle.length).map(card=>card.surface)),new Set(cycle),'the actual first news cycle paints all seven approved variants');
 for(const card of measured.cards){
  assert.equal(card.visible,true,'palette card is rendered: '+card.id);assert.ok(Object.hasOwn(approvedPrismSurfaces,card.surface),'card has an approved assigned surface');
  if(prism){
   const expected=[1,3,5].map(offset=>parseInt(approvedPrismSurfaces[card.surface].slice(offset,offset+2),16));
   assert.deepEqual(card.backgroundColor,[...expected,1],'computed card paint matches its assigned Prism swatch: '+JSON.stringify(card));
   assert.deepEqual(card.background,expected,'effective card paint preserves its full approved color: '+JSON.stringify(card));
  }
  const samples=measured.samples.filter(sample=>sample.cardId===card.id);
  for(const role of ['title','source-credit','source-button','badge'])assert.ok(samples.some(sample=>sample.role===role),'actual '+role+' text is measured on '+card.surface+': '+card.id);
  if(card.kind==='news')assert.ok(samples.some(sample=>sample.role==='meta'),'actual news metadata is measured: '+card.id);
  for(const sample of samples)assert.ok(sample.ratio!==null&&sample.ratio>=sample.minimum,'actual '+measured.theme+' card text has readable contrast after opacity compositing: '+JSON.stringify(sample));
 }
 assert.ok(measured.samples.some(sample=>sample.role==='body'),'visible body copy is actually measured where supplied by the fixture');
 assert.ok(news.some(card=>card.photoUnavailable),'the natural failed-photo reading panel remains covered');
 // Existing geometry assertions independently retain full titles, source URLs,
 // badge padding and 44px controls. No article or surface attribute is replaced.
}
async function verifyNight(call,format,fixture,outputDir){
 await settleFixturePhotos(call);
 const prism=await evaluate(call,'('+contrastProbe.toString()+')({allCards:true})');assertPaletteContrast(prism,fixture,{prism:true});
 const before=await evaluate(call,'('+contrastProbe.toString()+')()');assert.equal(before.theme,'prism','day layout is the baseline');
 await focusSelector(call,'#reader-theme-toggle');await keyboard(call,'Enter');await keyboard(call,'Escape');
 await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
 const measured=await measureReader(call,fixture);assertReaderGeometry(measured,format,fixture);assertReadingLayout(measured,format,fixture);
 const contrast=await evaluate(call,'('+contrastProbe.toString()+')()');
 assert.equal(contrast.theme,'night');assert.notDeepEqual(contrast.page,before.page,'night changes the effective computed page background');
 assert.ok(contrast.samples.length>=3,'night reads actual title, attribution and action colors');
 for(const sample of contrast.samples)assert.ok(sample.ratio!==null&&sample.ratio+.01>=sample.minimum,'night text contrast falls below its readable threshold: '+JSON.stringify(sample));
 const nightPalette=await evaluate(call,'('+contrastProbe.toString()+')({allCards:true})');assertPaletteContrast(nightPalette,fixture);
 assert.deepEqual(nightPalette.cards.map(card=>[card.id,card.surface]),prism.cards.map(card=>[card.id,card.surface]),'Night preserves actual article identities and palette assignments');
 const screenshots=[];
 for(const section of ['top','cards']){
  if(section==='cards')await evaluate(call,"(()=>{document.querySelector('#discovery-cards article[data-news-stream-key]').scrollIntoView({block:'start'});return true;})()");
  const data=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
  assert.ok(typeof data==='string'&&data.length>=1000,'night screenshot is present');
  const filename='dlkt-night-'+section+'-'+format.width+'.png';writeFileSync(join(outputDir,filename),Buffer.from(data,'base64'),{mode:0o600});screenshots.push(filename);
  if(section==='top')await emitVisualPreview(call,'night-top',format.width);
 }
 const filterNight=await (async()=>{
  await toggleDetails(call,'#home-news-options',true);
  const state=await evaluate(call,'('+filterPanelProbe.toString()+')()');assertFilterPanel(state,format);
  await emitVisualPreview(call,'filters-night',format.width);await toggleDetails(call,'#home-news-options',false);return state;
 })();
 await focusSelector(call,'#reader-theme-toggle');await keyboard(call,'Enter');await keyboard(call,'Escape');
 assert.equal(await evaluate(call,'document.documentElement.dataset.readerTheme'),'prism','theme action restores day mode');
 await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
 const restored=await evaluate(call,'('+contrastProbe.toString()+')({allCards:true})');assertPaletteContrast(restored,fixture,{prism:true});
 assert.deepEqual(restored.cards.map(card=>[card.id,card.surface]),prism.cards.map(card=>[card.id,card.surface]),'returning to Prism restores the same assigned variants');
 return {contrast,screenshots,filterNight,palette:{prism,night:nightPalette,restored}};
}

/** Small fixture-only previews make visual review possible without downloading the ZIP.
 * Full-resolution PNGs remain in the normal artifact. Only the explicit label/viewport pairs below are exported.
 */
async function emitVisualPreview(call,label,width){
 const selected=(label==='glance-two-modules-synthetic'&&width===320)||(label==='filters'&&[320,390,1440].includes(width))||(['filters-night','filters-rtl'].includes(label)&&width===390)||(width===390&&['translation-night','translation-rtl'].includes(label))||(label==='top'&&[320,390,1440].includes(width))||(width===390&&['cards','night-top','independent-knowledge'].includes(label))||(['reading-updates','finite-nf','personal-wallet','account-profile','wallet-saved','default-continuation'].includes(label)&&[390,1440].includes(width));
 if(!selected&&!(width===320&&['auth-email-ro','auth-email-ar'].includes(label)))return;
 const data=(await call('Page.captureScreenshot',{format:'jpeg',quality:72,fromSurface:true,captureBeyondViewport:false})).data;
 if(typeof data!=='string'||data.length<1000||data.length>160000){console.log('DLKT_UI_VISUAL_SKIPPED',label,width);return;}
 const bytes=Buffer.from(data,'base64'),sha256=createHash('sha256').update(bytes).digest('hex'),chunks=Math.ceil(data.length/4096);
 console.log('DLKT_UI_VISUAL_BEGIN '+JSON.stringify({label,width,encoding:'base64',mimeType:'image/jpeg',bytes:bytes.length,sha256,chunks}));
 for(let i=0;i<chunks;i++)console.log('DLKT_UI_VISUAL_CHUNK '+String(i+1).padStart(4,'0')+' '+data.slice(i*4096,(i+1)*4096));
 console.log('DLKT_UI_VISUAL_END '+sha256);
}

/** Shared bounded control measurements for Explore and the anonymous account shell. */
function surfaceProbe(rootSelector,fieldSelector,controlSelector='a[href],button,input,select,textarea,summary'){
 const visible=node=>Boolean(node)&&node.getClientRects().length>0&&getComputedStyle(node).display!=='none'&&getComputedStyle(node).visibility!=='hidden';
 const box=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
 const textFits=node=>{
  if(['INPUT','SELECT','TEXTAREA'].includes(node.tagName)||!node.textContent?.trim())return true;
  const r=document.createRange();r.selectNodeContents(node);const t=r.getBoundingClientRect(),b=box(node),s=getComputedStyle(node);
  return t.left>=b.left-1&&t.right<=b.right+1&&t.top>=b.top-1&&t.bottom<=b.bottom+1&&['','none','0','normal'].includes(s.webkitLineClamp)&&s.textOverflow!=='ellipsis';
 };
 const root=document.querySelector(rootSelector),style=root?getComputedStyle(root):null;
 return {found:visible(root),root:root?box(root):null,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth,
  contentLeft:root?box(root).left+parseFloat(style.paddingLeft):null,contentRight:root?box(root).right-parseFloat(style.paddingRight):null,
  controls:[...(root?.querySelectorAll(controlSelector)??[])].filter(visible).map(node=>({id:node.id||node.className,tag:node.tagName,text:node.textContent?.trim().slice(0,100)??'',textFits:textFits(node),...box(node)})),
  fields:[...document.querySelectorAll(fieldSelector)].filter(visible).map(node=>({id:node.id,fontSize:parseFloat(getComputedStyle(node).fontSize),...box(node)})),
  headings:[...(root?.querySelectorAll('h1,h2,h3')??[])].filter(visible).map(node=>({text:node.textContent,textFits:textFits(node)}))};
}
function assertSurface(measured,format,label){
 assert.equal(measured.found,true,label+' is visible');assert.ok(measured.documentWidth<=format.width+2,label+' does not introduce horizontal document scrolling');
 assert.ok(measured.root.left>=-1&&measured.root.right<=format.width+1,label+' fits the CSS viewport');
 for(const control of measured.controls)assert.ok(control.width>=43.5&&control.height>=43.5&&control.left>=-1&&control.right<=format.width+1&&control.textFits,
  label+' control keeps its full label and 44px target: '+JSON.stringify(control));
 for(const field of measured.fields)assert.ok(field.fontSize>=16&&field.width>=43.5&&field.height>=43.5,label+' fields use at least 16px text and 44px targets: '+JSON.stringify(field));
 for(const heading of measured.headings)assert.equal(heading.textFits,true,label+' heading is complete: '+heading.text);
}
async function verifyExploreSurface(call,format,fixture){
 await focusSelector(call,'#world-open');await keyboard(call,'Enter');
 assert.equal(await evaluate(call,"document.getElementById('world-explore').hidden"),false,'Explore opens using its real action');
 const measured=await evaluate(call,'('+surfaceProbe.toString()+')("#world-explore","#world-city-query,#world-country,#world-category",".world-controls button,.world-controls input,.world-controls select,.world-explore-top button,#world-refresh,#world-more,.world-coverage>summary,#world-empty button")');
 assertSurface(measured,format,'Explore');
 const actionSpacing=await evaluate(call,'('+actionSpacingProbe.toString()+')()');assertActionSpacing(actionSpacing,format);
 assert.equal(measured.fields.length,3,'all three Explore fields are measured');
 await focusSelector(call,'#world-back');await keyboard(call,'Enter');
 assert.equal(await evaluate(call,"document.getElementById('world-explore').hidden"),true,'Explore returns to the existing reader');
 assert.equal(await evaluate(call,'document.activeElement?.id'),'world-open','Explore restores its launch action');
 await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
 assertReaderGeometry(await measureReader(call,fixture),format,fixture);return measured;
}
/** Test-only font-size doubling; explicitly not browser zoom or Safari text autosizing. */
function startTypographyStress(){
 if(window.__dlktQaTypography)throw Error('DLKT_QA_TYPOGRAPHY_ALREADY_ACTIVE');
 const nodes=[...document.querySelectorAll('body *')].filter(node=>node instanceof HTMLElement
  &&!['SCRIPT','STYLE','NOSCRIPT'].includes(node.tagName)
  &&(['INPUT','SELECT','TEXTAREA','BUTTON','SUMMARY'].includes(node.tagName)||[...node.childNodes].some(child=>child.nodeType===Node.TEXT_NODE&&child.textContent?.trim())));
 const saved=nodes.map(node=>({node,fontValue:node.style.getPropertyValue('font-size'),fontPriority:node.style.getPropertyPriority('font-size'),font:parseFloat(getComputedStyle(node).fontSize)})).filter(row=>Number.isFinite(row.font)&&row.font>0);
 if(saved.length<20||saved.length>5000)throw Error('DLKT_QA_TYPOGRAPHY_SCOPE_INVALID');
 window.__dlktQaTypography=saved;
 for(const row of saved)row.node.style.setProperty('font-size',String(row.font*2)+'px','important');
 const samples=saved.filter(row=>row.node.matches('#discovery-cards h3 a,#discovery-cards .card-topic,#discovery-cards .source-link,#world-city-query,#home-news-category')).map(row=>({
  tag:row.node.tagName,id:row.node.id||row.node.className,before:row.font,after:parseFloat(getComputedStyle(row.node).fontSize)}));
 return {mode:'computed-font-size-times-two',nativeBrowserZoom:false,elementCount:saved.length,samples,devicePixelRatio,visualScale:visualViewport?.scale??null};
}
function restoreTypographyStress(){
 const saved=window.__dlktQaTypography;if(!Array.isArray(saved))return false;
 for(const row of saved){if(row.fontValue==='')row.node.style.removeProperty('font-size');else row.node.style.setProperty('font-size',row.fontValue,row.fontPriority);}
 delete window.__dlktQaTypography;return true;
}
async function verifyFixedNavigationClearance(call,format){
 const measured=await evaluate(call,'('+async function fixedNavigationClearanceProbe(){
  const nav=document.getElementById('reader-primary-nav');
  if(!nav||getComputedStyle(nav).position!=='fixed')return {applied:false};
  const before={x:scrollX,y:scrollY,focus:document.activeElement};
  const visible=node=>node.getClientRects().length>0&&getComputedStyle(node).display!=='none'&&getComputedStyle(node).visibility!=='hidden'&&!node.disabled;
  try{
   window.scrollTo({top:document.scrollingElement.scrollHeight,behavior:'instant'});
   await new Promise(resolve=>requestAnimationFrame(resolve));
   const candidates=[...document.querySelectorAll('.site-footer a[href],.site-footer button')].filter(visible);
   const target=candidates.sort((a,b)=>b.getBoundingClientRect().bottom-a.getBoundingClientRect().bottom)[0];
   if(!target)throw Error('DLKT_NAV_CLEARANCE_TARGET_MISSING');
   target.focus({preventScroll:true});
   const r=target.getBoundingClientRect(),n=nav.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   return {applied:true,navTop:n.top,navHeight:n.height,target:target.id||target.getAttribute('href'),
    top:r.top,bottom:r.bottom,width:r.width,height:r.height,
    reachable:Boolean(hit&&(hit===target||target.contains(hit))),focused:document.activeElement===target};
  }finally{
   window.scrollTo({left:before.x,top:before.y,behavior:'instant'});
   if(before.focus instanceof HTMLElement&&before.focus.isConnected)before.focus.focus({preventScroll:true});
  }
 }.toString()+')()');
 if(format.width<=760){
  assert.equal(measured.applied,true);
  assert.ok(measured.top>=-1&&measured.bottom<=measured.navTop-1,'fixed navigation does not cover the final footer control: '+JSON.stringify(measured));
  assert.equal(measured.reachable,true,'the final footer action remains an actual pointer target');
  assert.equal(measured.focused,true,'the final footer action remains keyboard accessible');
 }
 return measured;
}

async function verifyTypographyStress(call,format,fixture,outputDir){
 const scale=await evaluate(call,'('+startTypographyStress.toString()+')()');
 await evaluate(call,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 try{
  assert.ok(scale.samples.length>=8,'font stress reaches actual headlines, badges and actions');
  for(const sample of scale.samples)assert.ok(Math.abs(sample.after-sample.before*2)<.02,'the requested text-size stress was applied: '+JSON.stringify(sample));
  assert.equal(scale.devicePixelRatio,3);assert.ok(scale.visualScale!==null&&Math.abs(scale.visualScale-1)<.01);
  await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
  const measured=await measureReader(call,fixture);
  assertReaderPresentation(measured.presentation,format.width,{romanian:true});
  const dualUtilities=await evaluate(call,'('+glanceDualUtilityProbe.toString()+')('+readerPresentationProbe.toString()+')');
  assertReaderPresentation(dualUtilities.presentation,format.width,{romanian:true,forex:true});
  assert.ok(dualUtilities.pendingLabel);assertReaderPresentation(dualUtilities.pendingLabel,format.width,{romanian:true,forex:true});
  assertReaderGeometry(measured,format,fixture);
  // Density budgets belong to the normal layout. Enlarged text may grow vertically.
  assertReadingLayout(measured,format,fixture,{compact:false});
  assertReadingDetails(measured,format,{requireFallback:true});
  const navigation=await verifyNavigation(call,format,{exerciseViews:false});
  const explore=await verifyExploreSurface(call,format,fixture);
  const disclosures=await verifyDisclosures(call,format,fixture);
  const fixedNavigationClearance=await verifyFixedNavigationClearance(call,format);
  await evaluate(call,"(()=>{document.querySelector('#discovery-cards .photo-unavailable')?.scrollIntoView({block:'center'});return true;})()");
  const data=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
  assert.ok(typeof data==='string'&&data.length>=1000);
  const screenshot='dlkt-typography-200-percent-440-dpr3.png';writeFileSync(join(outputDir,screenshot),Buffer.from(data,'base64'),{mode:0o600});
  return {scale,measured,dualUtilities,navigation,explore,disclosures,fixedNavigationClearance,screenshot};
 }finally{
  assert.equal(await evaluate(call,'('+restoreTypographyStress.toString()+')()'),true,'the test-only typography override is removed');
  await evaluate(call,'(()=>{window.scrollTo(0,0);return true;})()');
 }
}

/** A separate controlled edition sequence exercises the shipped refresh handler without replacing its DOM or controller. */
function readingUpdateProbe(primaryId){
 const cards=[...document.querySelectorAll('#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])')];
 const owner=cards.find(card=>card.dataset.cardId===primaryId),updates=owner?.querySelector('details[data-news-updates]');
 const original=owner?[...owner.querySelectorAll('.news-story-sources')].find(panel=>!panel.closest('[data-news-updates]')):null;
 const visible=node=>Boolean(node)&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden'&&getComputedStyle(node).display!=='none';
 const linkDetails=node=>{
  const bound=node.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(node);
  const text=range.getBoundingClientRect(),style=getComputedStyle(node);
  return {text:node.textContent,url:node.href,visible:visible(node),width:bound.width,height:bound.height,
   fits:text.left>=bound.left-1&&text.right<=bound.right+1&&text.top>=bound.top-1&&text.bottom<=bound.bottom+1
    &&node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1,
   lineClamp:style.webkitLineClamp,overflow:style.textOverflow};
 };
 return {
  documentWidth:document.documentElement.scrollWidth,busy:document.querySelector('#discovery-cards')?.getAttribute('aria-busy'),
  ownerCount:cards.filter(card=>card.dataset.cardId===primaryId).length,
  cards:cards.map(card=>({id:card.dataset.cardId,key:card.dataset.newsStreamKey,title:card.querySelector('h3')?.textContent,
   surface:card.dataset.readerSurface,background:getComputedStyle(card).backgroundColor})),
  original:{open:original?.open??false,links:[...(original?.querySelectorAll('.news-story-source-link')??[])].map(node=>({text:node.textContent,url:node.href})),
   dates:[...(original?.querySelectorAll('time')??[])].map(node=>node.dateTime),evidence:owner?.querySelector('.evidence')?.textContent??null},
  updates:updates?{open:updates.open,label:updates.querySelector('summary')?.textContent,
   rows:[...updates.querySelectorAll('.news-reading-updates-list > li[data-update-source-id]')].map(row=>({
    id:row.dataset.updateSourceId,epoch:row.dataset.updateEpoch,
    links:[...row.querySelectorAll('.news-story-source-link')].map(linkDetails),
    checks:[...row.querySelectorAll('time[data-update-checked]')].map(node=>({at:node.dateTime,text:node.textContent,visible:visible(node)})),
   }))}:null,
 };
}
async function verifyReadingUpdates(call,format,fixture,origin,outputDir){
 const group='dlkt-reading-updates-'+format.width;
 let heldCard=null,heldSources=null;
 try{
  const initial=await fixture.updates.publish(0);
  await call('Page.navigate',{url:origin+completeEditionPath});await loaded(call);await selectControlledEdition(call,fixture,initial.category);await settleFixturePhotos(call);
  const selector='#discovery-cards article[data-card-id="'+initial.primaryId+'"]',sourceSelector=selector+' .news-story-sources:not([data-news-updates])';
  await toggleDetails(call,sourceSelector,true);
  const before=await evaluate(call,'('+readingUpdateProbe.toString()+')('+JSON.stringify(initial.primaryId)+')');
  assert.equal(before.ownerCount,1);assert.equal(before.cards.length,fixture.storyCount);assert.equal(before.updates,null);
  assert.equal(before.original.open,true);assert.deepEqual(new Set(before.original.links.map(link=>link.url)),new Set(initial.originalUrls));
  assert.ok(before.cards.some(card=>card.id===initial.negativeId),'the distinct negative event is initially displayed');
  const hold=async selector=>{
   const output=await call('Runtime.evaluate',{expression:'document.querySelector('+JSON.stringify(selector)+')',objectGroup:group,returnByValue:false});
   assert.equal(output.exceptionDetails,undefined);assert.ok(output.result?.objectId,'actual existing DOM node is retained for identity verification');
   return output.result.objectId;
  };
  heldCard=await hold(selector);heldSources=await hold(sourceSelector);
  const read=()=>evaluate(call,'('+readingUpdateProbe.toString()+')('+JSON.stringify(initial.primaryId)+')');
  const retain=async current=>{
   assert.equal(current.ownerCount,1,'an update never creates a second owner card');
   assert.deepEqual(current.cards,before.cards,'refresh preserves actual original card order, identities, headlines and palette');
   assert.deepEqual(current.original,before.original,'original source links, dates, evidence and open state are unchanged');
   for(const [objectId,expectedSelector]of [[heldCard,selector],[heldSources,sourceSelector]]){
    const output=await call('Runtime.callFunctionOn',{objectId,
     functionDeclaration:'function(selector){return this.isConnected&&document.querySelector(selector)===this;}',
     arguments:[{value:expectedSelector}],returnByValue:true});
    assert.equal(output.exceptionDetails,undefined);assert.equal(output.result?.value,true,'the original card/source disclosure DOM node survives refresh');
   }
   assert.ok(current.documentWidth<=format.width+2,'update disclosure cannot introduce horizontal overflow');
  };
  const refresh=async(stage,expectedIds)=>{
   const edition=await fixture.updates.publish(stage);
   assert.equal(edition.category,initial.category,'the source-wording update fixture retains its actual primary event category');
   await focusSelector(call,'#discovery-refresh');await keyboard(call,'Enter');
   let stable=0,current=null;
   for(let attempt=0;attempt<80;attempt++){
    current=await read();
    const ids=current.updates?.rows.map(row=>row.id)??[];
    if(fixture.updates.lastNewsEpoch===edition.epoch&&current.busy==='false'
      &&expectedIds.every(id=>ids.includes(id))){if(++stable===2)break;}else stable=0;
    if(attempt===79)throw Error('DLKT_UI_READING_UPDATES_TIMEOUT_'+JSON.stringify({epoch:edition.epoch,served:fixture.updates.lastNewsEpoch,busy:current.busy,ids}));
    await pause(100);
   }
   await retain(current);return {edition,current};
  };
  const added=await refresh(1,[initial.added.id]);
  const updatesSelector=selector+' details[data-news-updates]';
  await toggleDetails(call,updatesSelector,true);
  const withSource=await read(),addedRows=withSource.updates.rows;
  assert.equal(addedRows.length,1,'one newly checked original adds one meaningful source row');
  assert.equal(addedRows[0].id,initial.added.id);assert.equal(addedRows[0].epoch,added.edition.epoch);
  assert.deepEqual(addedRows[0].checks.map(check=>check.at),[added.edition.added.checkedAt],'new-source check uses its own validated source timestamp');
  assert.equal(addedRows[0].links.length,1);assert.equal(addedRows[0].links[0].url,initial.added.url);
  assert.equal(addedRows[0].links[0].text,initial.added.title);
  assert.ok(addedRows[0].checks.every(check=>check.visible),'source-check time is readable when expanded');
  for(const link of addedRows[0].links){
   assert.equal(link.visible,true);assert.equal(link.fits,true);assert.ok(link.width>=43.5&&link.height>=43.5);
   assert.ok(['','none','0','normal'].includes(link.lineClamp));assert.notEqual(link.overflow,'ellipsis');
  }
  await focusSelector(call,updatesSelector+' > summary');await keyboard(call,'Tab');
  assert.equal(await evaluate(call,'Boolean(document.activeElement?.closest('+JSON.stringify(updatesSelector)+'))'),true,'keyboard navigation reaches update contents');
  await toggleDetails(call,updatesSelector,false);await toggleDetails(call,updatesSelector,true);
  const corrected=await refresh(2,[initial.added.id,initial.corrected.id]);
  await toggleDetails(call,updatesSelector,true);
  const withCorrection=await read(),rows=withCorrection.updates.rows;
  assert.equal(rows.length,2,'the publisher correction enriches the same card alongside the added original');
  const changed=rows.find(row=>row.id===initial.corrected.id);assert.ok(changed);
  assert.equal(changed.epoch,corrected.edition.epoch);assert.deepEqual(changed.checks.map(check=>check.at),[corrected.edition.corrected.checkedAt]);
  assert.equal(changed.links.length,1);assert.equal(changed.links[0].url,initial.corrected.url);assert.equal(changed.links[0].text,initial.corrected.title);
  assert.equal(changed.links[0].visible,true);assert.equal(changed.links[0].fits,true);assert.ok(changed.links[0].height>=43.5);
  assert.deepEqual(rows.find(row=>row.id===initial.added.id).checks,addedRows[0].checks,'a later edition cannot restamp the earlier update receipt');
  const meaningful=rows.map(row=>({id:row.id,epoch:row.epoch,links:row.links.map(link=>({text:link.text,url:link.url})),checks:row.checks.map(check=>check.at)}));
  await refresh(3,[initial.added.id,initial.corrected.id]);await toggleDetails(call,updatesSelector,true);
  const rechecked=await read();
  assert.deepEqual(rechecked.updates.rows.map(row=>({id:row.id,epoch:row.epoch,links:row.links.map(link=>({text:link.text,url:link.url})),checks:row.checks.map(check=>check.at)})),meaningful,
   'source reordering, publication-date changes and rechecking alone neither add a novelty nor rewrite retained update receipts');
  assert.equal(rechecked.updates.label,withCorrection.updates.label,'unchanged information cannot inflate the update count');
  await retain(rechecked);
  await evaluate(call,'(()=>{document.querySelector('+JSON.stringify(updatesSelector)+').scrollIntoView({block:"center"});return true;})()');
  const screenshot='dlkt-reading-updates-'+format.width+'.png';
  const picture=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
  assert.ok(typeof picture==='string'&&picture.length>=1000);writeFileSync(join(outputDir,screenshot),Buffer.from(picture,'base64'),{mode:0o600});
  await emitVisualPreview(call,'reading-updates',format.width);
  return {status:'SAME_CARD_UPDATES_PASS',originalCards:before.cards.length,meaningfulSources:meaningful.length,
   originalDomIdentity:true,originalDisclosureRetained:true,sourceAddition:true,publisherCorrection:true,metadataOnlyIgnored:true,
   distinctEventRetained:true,keyboard:true,documentWidth:rechecked.documentWidth,screenshot};
 }finally{
  fixture.updates.reset();
  try{await call('Runtime.releaseObjectGroup',{objectGroup:group});}catch{/* Cleanup must not hide the original assertion. */}
 }
}

/** Test-only observation of the actual owned/news nodes; no production DOM is replaced. */
function knowledgeExposureProbe(seenKey,selectedId=null){
 const root=document.querySelector('#discovery-cards');
 const owned=[...root.querySelectorAll('article[data-knowledge-id]')];
 const current=selectedId===null?owned[0]:owned.find(card=>card.dataset.knowledgeId===selectedId);
 const news=[...root.querySelectorAll('article[data-news-stream-key]:not([data-knowledge-id])')];
 const bound=current?.getBoundingClientRect();
 const possible=bound?Math.min(bound.width,innerWidth)*Math.min(bound.height,innerHeight):0;
 const visible=bound?Math.max(0,Math.min(bound.right,innerWidth)-Math.max(bound.left,0))*Math.max(0,Math.min(bound.bottom,innerHeight)-Math.max(bound.top,0)):0;
 const raw=localStorage.getItem(seenKey),seen=raw===null?[]:JSON.parse(raw);
 return {theme:document.documentElement.dataset.readerTheme,focused:document.hasFocus(),visibility:document.visibilityState,documentWidth:document.documentElement.scrollWidth,
  selection:root.dataset.newsSelection,filter:document.querySelector('#home-news-category')?.value,reading:[...root.querySelectorAll('article[data-news-stream-key]')].map(card=>({key:card.dataset.newsStreamKey,category:card.dataset.newsCategory,kind:card.dataset.knowledgeId?'knowledge':'news'})),
  seen,independentIds:[...document.querySelectorAll('#home-local-extras>article[data-knowledge-id]')].map(card=>card.dataset.knowledgeId),ownedIds:owned.map(card=>card.dataset.knowledgeId),current:current?{id:current.dataset.knowledgeId,
   afterNews:news.filter(card=>Boolean(card.compareDocumentPosition(current)&Node.DOCUMENT_POSITION_FOLLOWING)).length,
   fraction:possible>0?visible/possible:0,top:bound.top,bottom:bound.bottom}:null,
  news:news.map(card=>({id:card.dataset.cardId,key:card.dataset.newsStreamKey,title:card.querySelector('h3')?.textContent,
   surface:card.dataset.readerSurface,background:getComputedStyle(card).backgroundColor,
   dates:[...card.querySelectorAll('time')].map(node=>({at:node.dateTime,text:node.textContent})),
   evidence:card.querySelector('.evidence')?.textContent??null})),
 };
}

// Diagnostic only. An unsuccessful, uninstrumented acceptance run stays failed.
// Repeat the reload with the same offline fixture to observe lifecycle and native
// scroll/focus calls, without substituting this repetition for acceptance.
async function diagnosePlainReload(call,prior,viewport,reloadState){
 let identifier=null;
 try{
  const source='('+function traceReload(){
   if(window!==window.top||location.hostname!=='127.0.0.1'||location.pathname!=='/')return;
   const trace=[],cleanup=[];
   let frame=null,lastState='',active=true;
   const record=(kind,stack=null)=>{
    if(!active||trace.length>=96)return;
    trace.push({kind,ms:Math.round(performance.now()),scroll:window.scrollY,
     restoration:history.scrollRestoration,ready:document.readyState,
     navigation:performance.getEntriesByType('navigation')[0]?.type??null,
     ...(stack?{stack}: {})});
   };
   const watch=(target,event)=>{
    const handler=()=>record(event);
    target.addEventListener(event,handler,{capture:true,passive:true});
    cleanup.push(()=>target.removeEventListener(event,handler,true));
   };
   const wrap=(target,name,label)=>{
    let owner=target;
    while(owner&&!Object.hasOwn(owner,name))owner=Object.getPrototypeOf(owner);
    if(!owner)return;
    const descriptor=Object.getOwnPropertyDescriptor(owner,name);
    if(!descriptor||typeof descriptor.value!=='function'||!descriptor.writable)return;
    const native=descriptor.value;
    const wrapped=function(...args){
     const stack=String(new Error().stack??'').split('\n').slice(2,7).map(line=>line.trim().replace(/http:\/\/127\.0\.0\.1:\d+/gu,'[fixture]'));
     record(label+':before',stack);
     try{return Reflect.apply(native,this,args);}finally{record(label+':after');}
    };
    Object.defineProperty(owner,name,{...descriptor,value:wrapped});
    cleanup.push(()=>{if(owner[name]===wrapped)Object.defineProperty(owner,name,descriptor);});
   };
   for(const name of ['scroll','scrollTo','scrollBy'])wrap(window,name,'window.'+name);
   wrap(Element.prototype,'scrollIntoView','Element.scrollIntoView');
   wrap(HTMLElement.prototype,'focus','HTMLElement.focus');
   for(const event of ['scroll','load','pageshow','hashchange','wheel','touchstart','pointerdown','keydown','focusin'])watch(window,event);
   for(const event of ['readystatechange','DOMContentLoaded'])watch(document,event);
   record('new-document');
   const sample=()=>{
    if(!active)return;
    const state=window.scrollY+':'+history.scrollRestoration+':'+document.readyState;
    if(state!==lastState){lastState=state;record('frame-change');}
    if(performance.now()<6500&&trace.length<96)frame=requestAnimationFrame(sample);
   };
   frame=requestAnimationFrame(sample);
   Object.defineProperty(window,'__dlktOfflineReloadDiagnostic',{configurable:true,value:{
    finish(){
     record('finish');active=false;if(frame!==null)cancelAnimationFrame(frame);
     for(const stop of cleanup.reverse())stop();
     delete window.__dlktOfflineReloadDiagnostic;
     return trace;
    }
   }});
  }.toString()+')()';
  const registration=await call('Page.addScriptToEvaluateOnNewDocument',{source});
  identifier=registration.identifier;
  if(typeof identifier!=='string')throw Error('DLKT_UI_RELOAD_DIAGNOSTIC_REGISTRATION');
  // Reposition only for the separate diagnostic repetition, after the original
  // acceptance observation has been captured. This cannot make the test pass.
  await evaluate(call,'(()=>{window.scrollTo({top:'+JSON.stringify(prior.scroll)+',behavior:"instant"});return true;})()');
  await evaluate(call,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const before=await reloadState();
  await call('Page.reload',{ignoreCache:true});
  let after=null;
  for(let attempt=0;attempt<80;attempt++){
   try{after=await reloadState();}catch(error){
    if(!/^DLKT_UI_(?:CDP_|EVAL_FAILED)/u.test(String(error?.message??'')))throw error;
    after=null;
   }
   if(after&&after.timeOrigin!==before.timeOrigin&&after.ready==='complete'&&after.busy==='false'&&after.news===prior.news&&after.city===prior.city&&JSON.stringify(after.localIds)===JSON.stringify(prior.localIds))break;
   await pause(100);
  }
  await pause(500);
  after=await reloadState();
  const events=await evaluate(call,'window.__dlktOfflineReloadDiagnostic?.finish()??null');
  console.log('DLKT_UI_RELOAD_DIAGNOSTIC '+JSON.stringify({viewport,acceptance:false,before,after,events}));
 }catch(error){
  console.log('DLKT_UI_RELOAD_DIAGNOSTIC_UNAVAILABLE '+String(error?.message??error).slice(0,240));
 }finally{
  if(typeof identifier==='string'){
   try{await call('Page.removeScriptToEvaluateOnNewDocument',{identifier});}catch{/* Preserve the original acceptance failure. */}
  }
  try{await evaluate(call,'(()=>{window.__dlktOfflineReloadDiagnostic?.finish();return true;})()');}catch{/* Preserve the original acceptance failure. */}
 }
}

/** Compare real DOM selection with raw identities from the actual service response. */
/** Real CDP reader input; observes intent and proximity without calling application pagination. */
async function scrollDefaultSentinel(call,view,hasRequest){
 const read=()=>evaluate(call,'window.__dlktDefaultScrollTrace.read()');
 const before=await evaluate(call,`(()=>{
  const sentinel=document.querySelector('#home-more-button');if(!sentinel)throw Error('DLKT_DEFAULT_SENTINEL_MISSING');
  if(window.__dlktDefaultScrollTrace)throw Error('DLKT_DEFAULT_SCROLL_TRACE_ACTIVE');
  let trusted=0,wheel=0,touch=0,positiveScrolls=0,highest=scrollY,lastTop=scrollY,reset=false,near=false;
  let watched=sentinel;
  const measureNear=()=>{
   const current=document.querySelector('#home-more-button');if(!current)return;
   const box=current.getBoundingClientRect();
   if(box.width>0&&box.height>0&&box.bottom>=-600&&box.top<=innerHeight+600&&box.right>0&&box.left<innerWidth)near=true;
  };
  const observe=event=>{
   // The application can replace its sentinel synchronously during the trusted gesture.
   measureNear();
   if(event.isTrusted&&event.type==='wheel'){trusted++;wheel++;}
   if(event.isTrusted&&event.type==='touchmove'){trusted++;touch++;}
   if(event.type==='scroll'){
    if(scrollY>lastTop+1)positiveScrolls++;
    highest=Math.max(highest,scrollY);if(trusted>0&&highest>10&&scrollY<1)reset=true;lastTop=scrollY;
   }
  };
  for(const name of ['wheel','touchmove','scroll'])window.addEventListener(name,observe,{capture:true,passive:true});
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.target===watched&&entry.target===document.querySelector('#home-more-button')&&entry.isIntersecting))near=true;
  },{rootMargin:'600px 0px'});
  observer.observe(watched);measureNear();
  const follow=()=>{
   const current=document.querySelector('#home-more-button');if(watched===current)return;
   if(watched)observer.unobserve(watched);watched=current;if(watched)observer.observe(watched);
  };
  const mutations=new MutationObserver(follow);mutations.observe(document.querySelector('#home-more-controls'),{childList:true,subtree:true});
  const state=()=>({scroll:scrollY,width:innerWidth,height:innerHeight,maxScroll:document.documentElement.scrollHeight-innerHeight,
   sentinelTop:sentinel.isConnected?sentinel.getBoundingClientRect().top:null,visible:document.visibilityState==='visible',
   trusted,wheel,touch,positiveScrolls,highest,reset,near});
  window.__dlktDefaultScrollTrace={read:state,finish(){
   observer.disconnect();mutations.disconnect();for(const name of ['wheel','touchmove','scroll'])window.removeEventListener(name,observe,true);
   const result=state();delete window.__dlktDefaultScrollTrace;return result;
  }};
  return state();
 })()`);
 const strokes=[];let trace=null;
 try{
  assert.equal(before.visible,true,'the scrolling reader is actually visible');
  assert.equal(await hasRequest(),false,'the expected continuation starts only after the observed reader input');
  assert.ok(before.sentinelTop!==null);
  const stride=Math.floor(before.height*.45),distance=Math.max(0,before.sentinelTop-before.height-500);
  const limit=Math.ceil((distance+before.height)/stride)+3,deadline=Date.now()+60_000;
  assert.ok(stride>32&&limit<=128,'the physical reading journey has a finite gesture budget');
  await evaluate(call,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  for(let stroke=0;stroke<limit;stroke++){
   if(await hasRequest())break;
   assert.ok(Date.now()<deadline,'the physical reading journey stays within its time budget');
   const start=await read(),x=Math.round(start.width/2),y=Math.round(start.height*.75);
   assert.equal(start.reset,false,'a page-top reset cannot be compensated by more scrolling');
   assert.ok(x>=24&&x<start.width-24&&y-stride>=24&&y<start.height-24,'every input path stays inside the viewport');
   if(view.mobile){
    let touching=false;
    try{
     await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:0}]});touching=true;
     for(let frame=1;frame<=12;frame++){
      await pause(16);await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-stride*frame/12,id:0}]});
     }
     await pause(200);
    }finally{if(touching)await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   }else{
    await call('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:stride});
   }
   let end=null;
   for(let attempt=0;attempt<20;attempt++){
    end=await read();if(end.scroll>start.scroll+1)break;await pause(50);
   }
   strokes.push({requested:stride,before:start.scroll,after:end?.scroll});
   assert.ok(end&&end.scroll>start.scroll+1,'every trusted gesture must advance the document: '+JSON.stringify(strokes.slice(-6)));
   assert.equal(end.reset,false,'trusted reading must not be reset to the page top');
   await pause(50);
  }
  for(let attempt=0;attempt<40&&!await hasRequest();attempt++)await pause(50);
  assert.equal(await hasRequest(),true,'trusted scrolling near the sentinel starts the actual continuation request');
  let settledTop=null,stable=0;
  for(let attempt=0;attempt<40;attempt++){
   const current=await read();assert.equal(current.reset,false,'natural scroll settling cannot conceal a page-top reset');
   if(current.scroll===settledTop)stable++;else{settledTop=current.scroll;stable=1;}
   if(stable===3)break;await pause(50);
  }
  assert.equal(stable,3,'native scrolling settles naturally before the visible reading anchor is measured');
 }finally{
  trace=await evaluate(call,'window.__dlktDefaultScrollTrace?.finish()??null');
 }
 assert.ok(trace&&trace.trusted>0&&trace.positiveScrolls>0&&trace.scroll>before.scroll+1,'actual trusted input produced positive reader scrolling');
 assert.equal(trace.near,true,'the active continuation sentinel entered the 600px observer margin: '+JSON.stringify({before,trace}));
 assert.equal(trace.reset,false);
 if(view.mobile)assert.ok(trace.touch>0);else assert.ok(trace.wheel>0);
 return {input:view.mobile?'touch':'wheel',gestures:strokes.length,first:strokes[0],last:strokes.at(-1),
  before:before.scroll,after:trace.scroll,trustedInputs:trace.trusted,positiveScrollEvents:trace.positiveScrolls,sentinelNear:true,reset:false};
}

function continuationProbe(anchorKey=null){
 const root=document.querySelector('#discovery-cards'),nodes=[...root.querySelectorAll('article[data-news-stream-key]:not([data-knowledge-id])')];
 const intersects=node=>{const box=node.getBoundingClientRect();return box.width>0&&box.height>0&&box.bottom>0&&box.top<innerHeight&&box.right>0&&box.left<innerWidth;};
 const anchor=anchorKey===null?nodes.find(intersects):nodes.find(node=>node.dataset.newsStreamKey===anchorKey),more=document.querySelector('#home-more-button');
 return {selection:root.dataset.newsSelection,filter:document.querySelector('#home-news-category')?.value,
  language:document.documentElement.lang,scope:root.dataset.sourceScope,period:document.querySelector('#home-news-period')?.value,
  city:document.querySelector('#glance-city-label')?.textContent,busy:root.getAttribute('aria-busy'),scroll:scrollY,
  documentWidth:document.documentElement.scrollWidth,anchorKey:anchor?.dataset.newsStreamKey??null,anchorVisible:Boolean(anchor&&intersects(anchor)),anchorTop:anchor?.getBoundingClientRect().top??null,
  more:Boolean(more),publicMore:Boolean(more?.hasAttribute('data-public-more')),restart:Boolean(document.querySelector('[data-news-restart]')),
  recovery:root.dataset.newsRecovery??null,
  reading:[...root.querySelectorAll('article[data-news-stream-key]')].map(card=>({kind:card.dataset.knowledgeId?'knowledge':'news',key:card.dataset.newsStreamKey})),
  cards:nodes.map(node=>({key:node.dataset.newsStreamKey,id:node.dataset.cardId??node.dataset.homeLocalId??node.dataset.localId,domStory:node.dataset.storyKey??node.dataset.newsStreamKey,
   category:node.dataset.newsCategory,title:node.querySelector('h3')?.textContent,
   dates:[...node.querySelectorAll('time')].map(time=>time.dateTime),evidence:node.querySelector('.evidence')?.textContent??null,
   urls:[...new Set([...node.querySelectorAll('a.source-link[href],a.news-story-source-link[href]')]
    .filter(link=>!link.closest('[data-news-updates]')).map(link=>link.href))]}))};
}

/** Uses the bare rolling homepage, intersection observer, signed cursors and rendered original nodes. */
async function verifyDefaultContinuation({openIsolated,origin,fixture,format,outputDir}){
 const transport=fixture.continuation,results=[];
 const read=(call,key=null)=>evaluate(call,'('+continuationProbe.toString()+')('+JSON.stringify(key)+')');
 const wait=async(call,predicate,label)=>{
  let state;
  for(let attempt=0;attempt<120;attempt++){
   state=await read(call);if(predicate(state))return state;await pause(100);
  }
  throw Error('DLKT_DEFAULT_CONTINUATION_TIMEOUT_'+label+'_'+JSON.stringify(state));
 };
 const assertArticles=(state,expected=transport.expected)=>{
  assert.equal(state.selection,'browse');assert.equal(state.filter,'all');assert.equal(state.scope,'all');
  assert.equal(state.language,'ro');assert.equal(state.period,'recent');assert.equal(state.city,'Bucuresti');
  assertEditorialPositions(state.reading);
  assert.ok(state.documentWidth<=format.width+2,'continued reading fits the actual viewport');
  for(const field of ['key','id','domStory'])assert.equal(new Set(state.cards.map(card=>card[field])).size,state.cards.length,'continued reading has no repeated '+field);
  const originals=[],apiStories=[];
  for(const card of state.cards){
   const source=expected.find(item=>item.key===card.key);assert.ok(source,'every rendered story came from the actual page service');
   assert.equal(card.id,source.id);assert.equal(card.domStory,source.domStory);assert.equal(card.category,source.category);
   apiStories.push(source.apiStory);
   assert.deepEqual(new Set(card.urls),new Set(source.urls),'every original source link remains exact, including grouped reports');
   originals.push(...card.urls);
  }
  assert.equal(new Set(apiStories).size,apiStories.length,'the rendered stream has no repeated canonical API story');
  assert.equal(new Set(originals).size,originals.length,'an original source never appears under two story cards');
 };
 const assertRequests=()=>{
  assert.ok(transport.receipts.length>0&&transport.receipts.length<=32);
  for(const receipt of transport.receipts){
   assert.equal(receipt.query.selection??'browse','browse','the first request and every continuation use the actual browse contract');
   assert.equal(receipt.query.readingFields,'4','the current reader negotiates prepared field receipts on every continuation page');
   assert.equal(receipt.query.lease,'page2','every actual browser request negotiates the durable position plan');
   assert.equal(receipt.query.category,'all');assert.equal(receipt.query.lang,'ro');
   assert.equal(receipt.query.period,'recent');assert.equal(receipt.query.sourceScope,'all');
   if(receipt.query.city===fixture.city.id)assert.equal(receipt.query.geographicHome,'3','the estimated city Home requests the geographic edition on every page');
   if(receipt.status===200){
    assert.equal(receipt.positionLease,true);assert.equal(receipt.selection,'browse');assert.equal(receipt.filter,'all');assert.equal(receipt.language,'ro');
    assert.equal(receipt.sourceScope,'all');assert.equal(receipt.period,'recent');
   }
  }
 };
 async function session(purgeCorpus){
  const initial=await transport.activate(),initialExpected=transport.expected,isolated=await openIsolated(),call=isolated.call;
  const objectGroup='dlkt-default-continuation-'+format.width+'-'+String(purgeCorpus);
  let held=null;
  try{
   await call('Page.bringToFront');await call('Emulation.setFocusEmulationEnabled',{enabled:true});
   await call('Emulation.setDeviceMetricsOverride',{width:format.width,height:format.height,deviceScaleFactor:1,mobile:format.mobile,scale:1});
   await call('Emulation.setTouchEmulationEnabled',{enabled:format.mobile,maxTouchPoints:1});
   await call('Page.navigate',{url:origin+'/?lang=ro'});await loaded(call);
   const first=await wait(call,state=>state.busy==='false'&&state.cards.length===initial.pageSize&&state.city==='Bucuresti'&&transport.receipts.at(-1)?.cityId===fixture.city.id,'first');
   assertArticles(first);assert.equal(first.more,true);assert.equal(first.publicMore,true);assert.equal(first.restart,false);
   assert.deepEqual(first.cards.map(card=>card.key),transport.expected.slice(0,initial.pageSize).map(item=>item.key));
   const pinned=transport.receipts.filter(receipt=>receipt.status===200&&receipt.cityId===fixture.city.id).at(-1);assert.ok(pinned);
   const context=({language,cityId,countryCode,filter,sourceScope,period,day})=>({language,cityId,countryCode,filter,sourceScope,period,day});
   const hold=await call('Runtime.evaluate',{expression:'[...document.querySelectorAll("#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])")]',objectGroup,returnByValue:false});
   assert.equal(hold.exceptionDetails,undefined);assert.ok(hold.result?.objectId);held=hold.result.objectId;
   const assertHeld=async()=>{
    const result=await call('Runtime.callFunctionOn',{objectId:held,
     functionDeclaration:'function(){const current=[...document.querySelectorAll("#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])")];return this.every((node,index)=>node.isConnected&&current[index]===node);}',
     returnByValue:true});
    assert.equal(result.exceptionDetails,undefined);assert.equal(result.result?.value,true,'the actual original DOM prefix survives every page, refresh and recovery');
   };
   let prior=first;
   const pageSizes=[first.cards.length],anchors=[],transientRecoveries=[],provedTransient=new Set();
   async function scrollNext(){
    const beforeRequests=fixture.loading.cursorRequests;
    const receiptStart=transport.receipts.length,recoverUnavailable=format.width===390&&!purgeCorpus&&anchors.length===0;
    fixture.loading.set('pending');
    try{
     const gesture=await scrollDefaultSentinel(call,format,()=>fixture.loading.cursorRequests>beforeRequests);
     const anchored=await read(call);assert.ok(anchored.scroll>100,'continuation starts from actual scrolled content');
     assert.ok(anchored.anchorVisible&&anchored.anchorKey&&prior.cards.some(card=>card.key===anchored.anchorKey),'the retained reading anchor is an existing article actually intersecting the viewport');
     const anchorKey=anchored.anchorKey;
     const anchorHandle=await call('Runtime.evaluate',{expression:'[...document.querySelectorAll("#discovery-cards article[data-news-stream-key]")].find(node=>node.dataset.newsStreamKey==='+JSON.stringify(anchorKey)+')',objectGroup,returnByValue:false});
     assert.equal(anchorHandle.exceptionDetails,undefined);assert.ok(anchorHandle.result?.objectId);
     assert.deepEqual(anchored.cards.slice(0,prior.cards.length),prior.cards,'loading a page cannot rewrite the already read prefix');
     if(recoverUnavailable)fixture.loading.recoverNextCursor();
     fixture.loading.set('ready');
     try{await wait(call,state=>state.busy==='false'&&(state.cards.length>prior.cards.length||(!state.more&&state.restart)),'append');}
     catch(error){
      if(recoverUnavailable)console.log('DLKT_UNAVAILABLE_RECOVERY_REPLAY '+JSON.stringify({status:'FAILED',
       responses:transport.receipts.slice(receiptStart).map(entry=>({status:entry.status,requestedAt:entry.requestedAt,respondedAt:entry.respondedAt,retryAfterSeconds:entry.retryAfterSeconds})),
       recovery:readDefaultRecoveryWitness((await read(call)).recovery)}));
      throw error;
     }
     const settled=await read(call,anchorKey);
     assertArticles(settled);assert.deepEqual(settled.cards.slice(0,prior.cards.length),prior.cards,'later pages retain the complete original prefix');
     assert.ok(anchored.anchorTop!==null&&settled.anchorTop!==null&&settled.anchorVisible);
     assert.ok(Math.abs(settled.anchorTop-anchored.anchorTop)<=1,'the visible reading anchor stays at the same viewport position after append');
     const retainedAnchor=await call('Runtime.callFunctionOn',{objectId:anchorHandle.result.objectId,
      functionDeclaration:'function(key){return this.isConnected&&[...document.querySelectorAll("#discovery-cards article[data-news-stream-key]")].find(node=>node.dataset.newsStreamKey===key)===this;}',
      arguments:[{value:anchorKey}],returnByValue:true});
     assert.equal(retainedAnchor.exceptionDetails,undefined);assert.equal(retainedAnchor.result?.value,true,'the measured visible anchor is the same original DOM node after append');
     await assertHeld();
     if(recoverUnavailable){
      const requests=transport.receipts.slice(receiptStart),witness=readDefaultRecoveryWitness(settled.recovery);
      assert.equal(requests.length,2,'one automatic retry remains inside the existing three-GET action budget');
      assert.deepEqual(requests.map(entry=>entry.status),[503,200],'the failure remains recorded before the valid response');
      assert.equal(requests[0].error,'NEWS_CORPUS_UNAVAILABLE');assert.equal(requests[0].retryAfterSeconds,1);
      assert.equal(requests[1].requestUrl,requests[0].requestUrl,'the retry uses the same exact signed request');
      assert.ok(requests[0].query.cursor,'the controlled failure belongs to a real signed continuation');
      assert.ok(witness&&witness.reason==='unavailable'&&witness.phase==='recovered'&&witness.requestNumber===1);
      assert.equal(witness.delayMs,1000);assert.ok(witness.actionStartedAt<=requests[0].requestedAt);
      assert.ok(witness.failedAt>=requests[0].respondedAt-1);
      assert.ok(requests[1].requestedAt+1>=witness.failedAt+witness.delayMs,'server arrival independently proves the exact cooldown was respected');
      assert.ok(requests[1].respondedAt<=witness.actionStartedAt+54_001);
      provedTransient.add(requests[0]);
      const proof={status:'SAME_CURSOR_UNAVAILABLE_RECOVERY_PASS',witness,
       responses:requests.map(entry=>({status:entry.status,requestedAt:entry.requestedAt,respondedAt:entry.respondedAt,retryAfterSeconds:entry.retryAfterSeconds})),
       sameRequest:true,originalDomPrefix:true,anchorBefore:anchored.anchorTop,anchorAfter:settled.anchorTop};
      transientRecoveries.push(proof);console.log('DLKT_UNAVAILABLE_RECOVERY_REPLAY '+JSON.stringify(proof));
     }
     for(const receipt of transport.receipts.filter(receipt=>receipt.status===200&&receipt.query.cursor))
      assert.deepEqual(context(receipt),context(pinned),'signed continuation preserves language, location, scope and day context');
     pageSizes.push(settled.cards.length-prior.cards.length);anchors.push({key:anchorKey,before:anchored.anchorTop,after:settled.anchorTop,scroll:settled.scroll,originalDomNode:true,gesture});
     prior=settled;
    }finally{fixture.loading.set('ready');}
   }
   const pinnedRequestCount=transport.receipts.length;
   let advanced=null;
   if(purgeCorpus)advanced=await transport.advance({purgePrevious:true});
   // A refreshed corpus does not change the already committed page2 positions.
   for(let page=0;page<5&&prior.cards.length<initial.total;page++)await scrollNext();
   const complete=await wait(call,state=>state.busy==='false'&&state.cards.length===initial.total&&!state.more&&state.restart,'exhausted');
   assertArticles(complete,initialExpected);await assertHeld();
   assert.deepEqual(pageSizes,[20,20,5],'the actual observer delivers three distinct pages from the committed plan');
   assert.deepEqual(complete.cards.map(card=>card.key),initialExpected.map(item=>item.key),'the full initial reading order equals the committed cursor order');
   assert.equal(transport.receipts.filter(receipt=>receipt.status===200).at(-1).nextCursor,null,'the terminal control is backed by actual server exhaustion');
   for(const receipt of transport.receipts.slice(pinnedRequestCount)){
    if(provedTransient.has(receipt))continue;
    assert.equal(receipt.status,200,'a durable plan remains readable after the previous corpus is removed');
    assert.ok(receipt.query.cursor,'automatic continuation never replays the head');
    assert.equal(receipt.query.renew,undefined,'continuation does not renew the committed plan');
    assert.equal(receipt.epoch,pinned.epoch);assert.equal(receipt.startedAt,pinned.startedAt);
    assert.deepEqual(context(receipt),context(pinned));
   }
   const beforeRefresh=complete.cards,requestCount=fixture.loading.requests,receiptCount=transport.receipts.length;
   if(advanced===null)advanced=await transport.advance();
   await focusSelector(call,'#discovery-refresh');await keyboard(call,'Enter');
   const refreshed=await wait(call,state=>state.busy==='false'&&state.cards.length===advanced.total,'refresh');
   assert.ok(fixture.loading.requests>requestCount,'Refresh starts actual browse acquisition after exhaustion');
   const renewed=transport.receipts.slice(receiptCount);
   assert.ok(renewed.length>0&&renewed.length<=3,'explicit Refresh retains the existing bounded acquisition budget');
   assert.equal(renewed[0].query.cursor,undefined);assert.equal(renewed[0].query.renew,'1');
   assert.equal(renewed[0].epoch,advanced.epoch);assert.deepEqual(context(renewed[0]),context(pinned));
   assertArticles(refreshed);assert.deepEqual(refreshed.cards.slice(0,beforeRefresh.length),beforeRefresh,'all-category Refresh keeps the original prefix intact');
   assert.ok(refreshed.cards.some(card=>card.id===advanced.newId),'explicit Refresh adds the new original story');
   await assertHeld();prior=refreshed;
   for(let page=0;page<3&&prior.more;page++)await scrollNext();
   await wait(call,state=>state.busy==='false'&&!state.more&&state.restart,'refresh-exhausted');
   if(!purgeCorpus){
    fixture.loading.set('error');
    const beforeFailure=fixture.loading.requests;
    await focusSelector(call,'#discovery-refresh');await keyboard(call,'Enter');
    const failed=await wait(call,state=>fixture.loading.requests>beforeFailure&&state.busy==='false'&&state.more&&state.publicMore,'retry-visible');
    assertArticles(failed);assert.deepEqual(failed.cards,refreshed.cards,'a failed refresh cannot erase or rewrite already read originals');
    fixture.loading.set('ready');
    await focusSelector(call,'#home-more-button');await keyboard(call,'Enter');
    const retried=await wait(call,state=>state.busy==='false'&&!state.more&&state.restart,'retry-complete');
    assertArticles(retried);assert.deepEqual(retried.cards,refreshed.cards,'the public continuation action retries the failed browse without duplicate stories');
    await assertHeld();prior=retried;
   }
   assertRequests();
   const screenshot='dlkt-default-continuation-'+format.width+(purgeCorpus?'-corpus-purged':'')+'.png';
   const picture=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
   assert.ok(typeof picture==='string'&&picture.length>=1000);writeFileSync(join(outputDir,screenshot),Buffer.from(picture,'base64'),{mode:0o600});
   if(!purgeCorpus)await emitVisualPreview(call,'default-continuation',format.width);
   results.push({mode:purgeCorpus?'pinned-plan-corpus-purge-explicit-refresh':'pages-refresh-retry',initialStories:initial.total,initialOriginals:initial.originals,
    pinnedStories:complete.cards.length,pinnedOriginals:initial.originals,pinnedPlanPreserved:true,automaticHeadReplay:false,
    deliveredStories:advanced.total,deliveredOriginals:advanced.originals,visiblePageDeltas:pageSizes,anchors,requests:transport.receipts.length,
    servicePages:transport.receipts.map(receipt=>({status:receipt.status,error:receipt.error,epoch:receipt.epoch,items:receipt.keys.length,cursor:Boolean(receipt.query.cursor),renew:receipt.query.renew==='1',positionLease:receipt.positionLease,more:receipt.nextCursor!==null})),
    originalDomPrefix:true,originalLinks:true,editorialCadence:true,realExhaustion:true,transientRecoveries,screenshot});
  }finally{
   fixture.loading.set('ready');
   try{await call('Runtime.releaseObjectGroup',{objectGroup});}catch{/* Preserve the original assertion. */}
   await isolated.close();transport.reset();
  }
 }
 await session(false);await session(true);
 return {status:'DEFAULT_CONTINUATION_BROWSER_PASS',viewport:format.width,scenarios:results,
  scope:'Explicit full browse reader, real NewsPageService signed cursors and real DOM intersection scrolling over a bounded synthetic corpus. No external publisher request or global coverage claim.'};
}

// Independently count original news DOM nodes, including across page boundaries.
function assertEditorialPositions(reading) {
 const encountered=[],keys=new Set();
 let stories=0;
 for(const item of reading){
  if(item.kind==='news'){stories++;continue;}
  assert.ok(!keys.has(item.key),'each editorial card is shown once');keys.add(item.key);
  encountered.push(stories);
 }
 const expected=[];
 for(let after=7,index=1;after<=stories;after+=[7,9,11][index++%3])expected.push(after);
 assert.deepEqual(encountered,expected,'reviewed cards appear after the scheduled number of stories');
 return encountered;
}

function assertAllCategoryNews(state,fixture){
 assert.equal(state.selection,'browse','explicit complete browsing opens the paginated article stream');
 assert.equal(state.filter,'complete');
 const news=state.reading.filter(item=>item.kind==='news');
 assertEditorialPositions(state.reading);
 assert.deepEqual(state.independentIds??state.independent?.map(item=>item.id),[],'the general article stream never adds an independent knowledge lane');
 const expected=fixture.browseIdentities;
 assert.deepEqual(news.map(item=>({key:item.key,category:item.category})),expected.map(item=>({key:item.key,category:item.category})),
  'the browser renders the exact actual browse page order and canonical categories');
 assert.equal(new Set(state.reading.map(item=>item.key)).size,state.reading.length,'the actual DOM has no repeated stream key');
 assert.equal(new Set(expected.map(item=>item.story)).size,expected.length,'the selected page has no repeated story identity');
 return {status:'ALL_CATEGORY_ARTICLES_VISIBLE_PASS',cards:news.length,categories:new Set(expected.map(item=>item.category)).size,
  stories:new Set(expected.map(item=>item.story)).size,legacyFiniteNfCheckedSeparately:true};
}

async function verifyAllCategoryKnowledgeBoundary(call,format,fixture,origin,outputDir){
 const seenKey='dlkt-info-knowledge-seen-v1',group='dlkt-all-category-'+format.width;
 let heldNews=null;
 try{
  await evaluate(call,'(()=>{localStorage.removeItem('+JSON.stringify(seenKey)+');return true;})()');
  const source=await fixture.owned.activate();fixture.owned.setMode('negative');
  assert.equal(source.originals,20,'the raw controlled corpus still contains all twenty distinct originals');
  assert.equal(source.storyCount,20,'all twenty distinct stories remain available despite repeated raw topic and primary publisher');
  await call('Page.bringToFront');await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await call('Page.navigate',{url:origin+completeEditionPath});await loaded(call);await selectControlledEdition(call,fixture);
  const read=()=>evaluate(call,'('+knowledgeExposureProbe.toString()+')('+JSON.stringify(seenKey)+')');
  const excluded=await read();assert.equal(excluded.news.length,20);assertAllCategoryNews(excluded,fixture);
  assert.equal(excluded.ownedIds.length,2);
  assert.ok(excluded.ownedIds.every(id=>fixture.owned.excludedIds.includes(id)),'eligible evergreen cards keep their own identity in Today');
  const periods=await evaluate(call,"[...document.querySelectorAll('#home-news-period option')].map(option=>option.value)");
  assert.deepEqual(periods,['today','recent'],'the local calendar day is first and rolling 24-hour browse remains selectable');
  fixture.owned.setMode('all');
  const freshDocument=await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+function resetControlledExposure(key){
   if(window===window.top&&location.hostname==='127.0.0.1'&&location.pathname==='/')localStorage.removeItem(key);
  }.toString()+')('+JSON.stringify(seenKey)+')'});
  assert.ok(freshDocument.identifier);
  try{
   await call('Page.navigate',{url:origin+completeEditionPath});await loaded(call);
  }finally{await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:freshDocument.identifier});}
  // The full-catalogue case begins in the explicit rolling URL, without filter
  // focus or a scroll command. The first and final cases still exercise Today.
  let initial=null;
  for(let attempt=0;attempt<80;attempt++){
   const current=await read();
   if(current.selection==='browse'&&current.filter==='complete'&&current.news.length===20&&current.ownedIds.length===2
    &&await evaluate(call,"document.documentElement.lang==='ro'&&document.querySelector('#discovery-cards')?.getAttribute('aria-busy')==='false'")){initial=current;break;}
   await pause(100);
  }
  assert.ok(initial,'the fresh full catalogue renders its complete rolling edition');
  assert.equal(initial.focused,true);assert.equal(initial.visibility,'visible');
  assert.ok(initial.ownedIds.every(id=>!initial.seen.includes(id)),'the independent full-catalogue journey starts with unseen cards');
  assert.equal(await evaluate(call,'scrollY<=1'),true,'the fresh reading starts naturally at the top');
  const articles=assertAllCategoryNews(initial,fixture);
  assert.equal(initial.ownedIds.length,2,'twenty original stories yield two distinct editorial cards');
  if(format.mobile){
   const geometry=await evaluate(call,'('+function inspectNativeColumn(){
    const root=document.querySelector('#discovery-cards'),nodes=[...root.querySelectorAll(':scope > [data-news-stream-key]')];
    return {masonry:root.dataset.newsMasonry??null,cards:nodes.map(node=>{
     const rect=node.getBoundingClientRect();
     return {key:node.dataset.newsStreamKey,position:getComputedStyle(node).position,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height};
    })};
   }.toString()+')()');
   assert.equal(geometry.masonry,null,'mobile uses native document flow');
   assert.equal(geometry.cards.length,22,'twenty news and two editorial nodes participate in layout');
   for(const [index,card] of geometry.cards.entries()){
    assert.ok(card.width>0&&card.height>0&&['static','relative'].includes(card.position),'each mobile article occupies its own natural flow box: '+JSON.stringify(card));
    if(index)assert.ok(card.top>=geometry.cards[index-1].bottom-.75,'consecutive mobile cards cannot overlap: '+JSON.stringify([geometry.cards[index-1],card]));
   }
  }
  const originalNews=cards=>cards.map(({surface,background,...content})=>content);
  const before=initial.news;
  const assertPalette=current=>{
   assert.equal(current.theme,'prism');
   for(const card of current.news){
    assert.ok(Object.hasOwn(approvedPrismSurfaces,card.surface));
    const rgb=[1,3,5].map(offset=>parseInt(approvedPrismSurfaces[card.surface].slice(offset,offset+2),16));
    assert.equal(card.background,'rgb('+rgb.join(', ')+')','every selected article paints its approved swatch');
   }
  };
  assertPalette(initial);
  const output=await call('Runtime.evaluate',{expression:'[...document.querySelectorAll("#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])")]',objectGroup:group,returnByValue:false});
  assert.equal(output.exceptionDetails,undefined);assert.ok(output.result?.objectId);heldNews=output.result.objectId;
  // Observe actual geometry throughout the entire dwell interval instead of
  // assuming the first two editorial cards are offscreen after layout changes.
  const exposure=await evaluate(call,'('+async function observeOffscreenDwell(ids){
   const started=performance.now();let samples=0;const violations=[];
   do{
    samples++;
    for(const id of ids){
     const node=[...document.querySelectorAll('#discovery-cards article[data-knowledge-id]')].find(card=>card.dataset.knowledgeId===id);
     const rect=node?.getBoundingClientRect();
     if(!rect||rect.top<innerHeight&&rect.bottom>0&&rect.left<innerWidth&&rect.right>0){
      if(violations.length<8)violations.push({id,top:rect?.top??null,bottom:rect?.bottom??null,scroll:scrollY,at:performance.now()-started});
     }
    }
    await new Promise(resolve=>requestAnimationFrame(resolve));
   }while(performance.now()-started<2300);
   return {samples,elapsed:performance.now()-started,violations};
  }.toString()+')('+JSON.stringify(initial.ownedIds)+')');
  assert.ok(exposure.samples>0&&exposure.elapsed>=2300);
  assert.deepEqual(exposure.violations,[],'both editorial cards must actually stay offscreen during the whole measured dwell');
  const settled=await read();assertAllCategoryNews(settled,fixture);assert.deepEqual(settled.ownedIds,initial.ownedIds);
  assert.deepEqual(settled.news,before,'foreground settling preserves actual selected headlines, order, original dates, evidence and palette');
  assert.ok(settled.ownedIds.every(id=>!settled.seen.includes(id)),'the two verified offscreen cards create no exposure history');
  const retained=await call('Runtime.callFunctionOn',{objectId:heldNews,
   functionDeclaration:'function(){const current=[...document.querySelectorAll("#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])")];return current.length===this.length&&this.every((node,index)=>node.isConnected&&current[index]===node);}',
   returnByValue:true});
  assert.equal(retained.exceptionDetails,undefined);assert.equal(retained.result?.value,true,'all selected article DOM nodes survive foreground settling');
  assert.ok(settled.documentWidth<=format.width+2);
  const screenshot='dlkt-all-category-'+format.width+'.png';
  const picture=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
  assert.ok(typeof picture==='string'&&picture.length>=1000);writeFileSync(join(outputDir,screenshot),Buffer.from(picture,'base64'),{mode:0o600});
  await emitVisualPreview(call,'all-category',format.width);
  // A real scrolled reload keeps its original top-reset gate, with no test-side
  // scroll or locale event after reload.
  await evaluate(call,'(()=>{window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"});return true;})()');
  await evaluate(call,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const reloadState=()=>evaluate(call,`(()=>{const root=document.querySelector('#discovery-cards');return {
   timeOrigin:performance.timeOrigin,navigation:performance.getEntriesByType('navigation')[0]?.type??null,
   href:location.href,hash:location.hash,ready:document.readyState,scroll:window.scrollY,
   restoration:history.scrollRestoration,locale:document.documentElement.lang,
   scope:root?.dataset.sourceScope??null,period:document.querySelector('#home-news-period')?.value??null,busy:root?.getAttribute('aria-busy')??null,
   news:root?.querySelectorAll('article[data-news-stream-key]:not([data-knowledge-id])').length??0,
   owned:root?.querySelectorAll('article[data-knowledge-id]').length??0,
   city:document.querySelector('#glance-city-label')?.textContent??null,
   localIds:[...document.querySelectorAll('#home-local-cards article[data-local-id]')].map(card=>card.dataset.localId),
   guardPresent:Boolean(document.querySelector('script[src="/entry-reload.js"]'))
  };})()`);

  const priorReload=await reloadState();
  assert.ok(priorReload.scroll>100,'reload starts from a genuinely scrolled homepage');
  assert.equal(priorReload.hash,'');assert.equal(priorReload.locale,'ro');assert.equal(priorReload.scope,'all');assert.equal(priorReload.guardPresent,true);
  await call('Page.reload',{ignoreCache:true});
  let observed=null,reloaded=null;
  for(let attempt=0;attempt<120;attempt++){
   try{observed=await reloadState();}catch(error){
    if(!/^DLKT_UI_(?:CDP_|EVAL_FAILED)/u.test(String(error?.message??'')))throw error;observed=null;
   }
   if(observed&&observed.timeOrigin!==priorReload.timeOrigin&&observed.ready==='complete'){
    assert.equal(observed.navigation,'reload');assert.equal(observed.href,priorReload.href);assert.equal(observed.guardPresent,true);
    if(observed.locale==='ro'&&observed.scope==='all'&&observed.busy==='false'&&observed.news===fixture.storyCount&&observed.owned===2&&
       observed.city==='Bucuresti'&&JSON.stringify(observed.localIds)===JSON.stringify(fixture.localIds)){reloaded=await read();break;}
   }
   if(attempt===119)throw Error('DLKT_UI_ALL_CATEGORY_RELOAD_TIMEOUT_'+JSON.stringify(observed));await pause(100);
  }
  assert.ok(reloaded);
  await evaluate(call,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const settledReload=await reloadState();
  console.log('DLKT_UI_RELOAD_OBSERVATION '+JSON.stringify({viewport:format.width,before:priorReload,ready:observed,settled:settledReload}));
  assert.equal(settledReload.timeOrigin,observed.timeOrigin);assert.equal(settledReload.href,priorReload.href);
  if(!(observed.scroll<=1&&settledReload.scroll<=1))await diagnosePlainReload(call,priorReload,format.width,reloadState);
  assert.ok(observed.scroll<=1&&settledReload.scroll<=1,'reloading the explicit complete edition resets and remains at the top without a test-side scroll command');
  assert.equal(settledReload.period,'recent','a real reload returns to the explicit last-24-hours URL');
  reloaded=await read();assertAllCategoryNews(reloaded,fixture);assert.equal(reloaded.ownedIds.length,2,'the rolling edition also interleaves reviewed cards');
  assert.deepEqual(originalNews(reloaded.news),originalNews(before),'reload retains selected original wording, dates and evidence');
  assertPalette(reloaded);assert.ok(reloaded.documentWidth<=format.width+2);
  await selectControlledEdition(call,fixture);const calendarReturn=await read();
  assertAllCategoryNews(calendarReturn,fixture);assert.equal(calendarReturn.ownedIds.length,2);
  assert.deepEqual(originalNews(calendarReturn.news),originalNews(before),'choosing Today retains original source evidence');
  return {status:'ALL_CATEGORY_KNOWLEDGE_BOUNDARY_PASS',originalArticles:20,selectedStories:20,articles,
   editorialAfterNews:[7,16],separateNewsCounts:true,originalNewsDomIdentity:true,originalSourceDatesRetained:true,paletteRetained:true,
   plainReloadAtTop:true,calendarAndRolling:true,screenshot,
   scope:'Actual reader and NewsPageService over20 controlled originals with repeated raw topic/publisher and an isolated eligible editorial catalogue; separate independent discovery exposure remains tested.'};
 }finally{
  fixture.owned.reset();
  try{await call('Runtime.releaseObjectGroup',{objectGroup:group});}catch{/* Preserve the measured assertion. */}
 }
}

async function verifyAccountSurfaces(call,origin,outputDir){
 // Establish the preference using the production toggle, before leaving the reader.
 await focusSelector(call,'#reader-theme-toggle');await keyboard(call,'Enter');
 const expected=await evaluate(call,'('+contrastProbe.toString()+')()');assert.equal(expected.theme,'night');
 const observations=[];
 for(const format of [{width:320,height:750,mobile:true},{width:1440,height:900,mobile:false}]){
  await call('Emulation.setDeviceMetricsOverride',{width:format.width,height:format.height,deviceScaleFactor:1,mobile:format.mobile,scale:1});
  await call('Page.navigate',{url:origin+'/account'});await loaded(call);await pause(150);
  const measured=await evaluate(call,'('+surfaceProbe.toString()+')("main.account-page","#account-email,#account-otp")');
  assertSurface(measured,format,'anonymous account shell');
  const actionSpacing=await evaluate(call,'('+actionSpacingProbe.toString()+')()');assertActionSpacing(actionSpacing,format);
  assert.ok(measured.root.width<=1122,'account container has a bounded reading width');
  assert.ok(measured.contentLeft>=15&&measured.contentRight<=format.width-15,'account content keeps its responsive side gutters');
  assert.ok(measured.controls.length>=2,'visible anonymous account controls are actually measured');
  assert.equal(await evaluate(call,"document.getElementById('account-data').hidden"),true,'offline account data remains inaccessible');
  const actual=await evaluate(call,'('+contrastProbe.toString()+')()');assert.equal(actual.theme,'night','account bootstrap restores the stored Night preference');
  assert.deepEqual(actual.page,expected.page,'account uses the actual computed Night page background');
  const data=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
  assert.ok(typeof data==='string'&&data.length>=1000);
  const screenshot='dlkt-account-night-'+format.width+'.png';writeFileSync(join(outputDir,screenshot),Buffer.from(data,'base64'),{mode:0o600});
  observations.push({viewport:format.width,theme:actual.theme,background:actual.page,measured,actionSpacing,screenshot,scope:'unavailable anonymous fixture; no login, OTP or private account data exercised'});
 }
 return observations;
}

/** Measure real rendered motion; CSS timing functions apply between keyframes, separately from effect easing. */
async function sampleDiscoveryLoadingMotion(call){
 return evaluate(call,`(async()=>{
  const panel=document.querySelector('#discovery-loading');
  const cards=[...panel.querySelectorAll('.edition-loading-mini')];
  const ranges=cards.map(()=>({min:Infinity,max:-Infinity}));
  const inspect=()=>cards.map((card,index)=>{
   const transform=getComputedStyle(card).transform;
   const y=transform==='none'?0:new DOMMatrix(transform).m42;
   ranges[index].min=Math.min(ranges[index].min,y);ranges[index].max=Math.max(ranges[index].max,y);
   return card.getAnimations().map(animation=>{
    const timing=animation.effect.getTiming();
    return {name:animation.animationName,playState:animation.playState,currentTime:animation.currentTime,startTime:animation.startTime,
     definition:{duration:timing.duration,delay:timing.delay,easing:getComputedStyle(card).animationTimingFunction,effectEasing:timing.easing,iterations:String(timing.iterations),
      keyframes:animation.effect.getKeyframes().map(frame=>({offset:frame.offset,easing:frame.easing,transform:frame.transform}))}};
   });
  });
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const first=inspect(),started=performance.now();let frames=1,last=first;
  do{await new Promise(resolve=>requestAnimationFrame(resolve));last=inspect();frames++;}while(performance.now()-started<600);
  return {phase:panel.dataset.phase,hidden:panel.hidden,frames,elapsed:performance.now()-started,
   reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
   pointerCoarse:matchMedia('(pointer: coarse)').matches,hoverNone:matchMedia('(hover: none)').matches,
   touchPoints:navigator.maxTouchPoints,
   cards:cards.map((card,index)=>({index,rendered:card.getClientRects().length>0,range:ranges[index].max-ranges[index].min,
    first:first[index],last:last[index]}))};
 })()`);
}
function expectDiscoveryLoadingMotion(sample,moving){
 assert.equal(sample.cards.length,3,'all three illustration cards are inspected');
 assert.ok(sample.frames>=8&&sample.elapsed>=590,'motion is sampled over real animation frames');
 for(const card of sample.cards){
  if(moving){
   assert.equal(sample.reduced,false);assert.equal(card.rendered,true);
   assert.equal(card.first.length,1);assert.equal(card.last.length,1);
   const first=card.first[0],last=card.last[0];
   assert.equal(last.name,'dlkt-key-assemble');assert.equal(last.playState,'running');
   assert.ok(Number.isFinite(first.startTime)&&first.startTime===last.startTime,'the animation is not replaced during sampling');
   assert.ok(last.currentTime-first.currentTime>=200,'the animation timeline advances');
   assert.ok(card.range>.5,'the rendered transform actually moves: '+JSON.stringify(card));
   assert.equal(last.definition.duration,1400);assert.equal(last.definition.delay,card.index*120);
   assert.equal(last.definition.easing,'ease-in-out');assert.equal(last.definition.iterations,'Infinity');
  }else{
   assert.deepEqual(card.first,[]);assert.deepEqual(card.last,[]);
   assert.ok(card.range<.001,'stopped cards have stable transforms');
  }
 }
}
function expectDiscoveryLoadingTimeline(previous,current){
 for(let index=0;index<3;index++){
  const before=previous.cards[index].last[0],after=current.cards[index].first[0];
  assert.equal(after.startTime,before.startTime,'phase/copy updates preserve the existing animation');
  assert.ok(after.currentTime>before.currentTime,'pending motion continues beyond the earlier sample');
 }
}

/** Follow the reader with bounded in-viewport touch strokes; never reposition by script. */
async function exposeIndependentCardByTouch(call,read){
 const before=await evaluate(call,`(()=>{
  if(location.hostname!=='127.0.0.1')throw Error('DLKT_TOUCH_DIAGNOSTIC_NON_FIXTURE');
  const card=document.querySelector('#home-local-extras>article[data-knowledge-id]');
  if(!card)throw Error('DLKT_TOUCH_CARD_MISSING');
  const box=card.getBoundingClientRect(),first=[],tail=[],listeners=[];
  const describe=node=>{if(!(node instanceof Element))return null;const style=getComputedStyle(node),rect=node.getBoundingClientRect();
   return {tag:node.tagName,id:node.id,overflowY:style.overflowY,touchAction:style.touchAction,
    pointerEvents:style.pointerEvents,inert:node.inert===true,scrollTop:node.scrollTop,scrollHeight:node.scrollHeight,
    clientHeight:node.clientHeight,top:rect.top,height:rect.height};};
  const pageState=()=>{const hit=document.elementFromPoint(Math.round(innerWidth/2),Math.round(innerHeight*.75)),ancestors=[];
   for(let node=hit;node&&ancestors.length<8;node=node.parentElement)ancestors.push(describe(node));
   return {root:describe(document.documentElement),body:describe(document.body),scrolling:describe(document.scrollingElement),
    anchor:ancestors,dialogs:[...document.querySelectorAll('dialog[open]')].slice(0,8).map(node=>node.id),
    photos:[...document.querySelectorAll('#discovery-cards img[data-article-photo]')].slice(0,9).map(node=>({complete:node.complete,naturalWidth:node.naturalWidth})),
    viewport:visualViewport?{top:visualViewport.offsetTop,pageTop:visualViewport.pageTop,height:visualViewport.height,scale:visualViewport.scale}:null};};
  let intent=null,highest=scrollY,resetAfterIntent=false,count=0;
  const record=event=>{
   if(intent===null&&event.isTrusted&&['touchstart','wheel','pointerdown'].includes(event.type))intent={kind:event.type,isTrusted:event.isTrusted};
   if(intent!==null){highest=Math.max(highest,scrollY);if(event.type==='scroll'&&highest>10&&scrollY<1)resetAfterIntent=true;}
   const row={kind:event.type,isTrusted:event.isTrusted,ms:Math.round(performance.now()),scrollY,
    target:event.target instanceof Element?{tag:event.target.tagName,id:event.target.id}:null,
    touchY:event.touches?.[0]?.clientY??null,defaultPrevented:event.defaultPrevented};
   count++;if(first.length<8)first.push(row);else{tail.push(row);if(tail.length>24)tail.shift();}
   setTimeout(()=>{row.defaultPrevented=event.defaultPrevented;},0);
  };
  for(const name of ['touchstart','touchmove','touchend','pointerdown','pointercancel','wheel','scroll','load','pageshow']){
   window.addEventListener(name,record,{capture:true,passive:true});listeners.push(name);
  }
  window.__dlktIndependentTouchTrace={get resetAfterIntent(){return resetAfterIntent;},finish(){
   for(const name of listeners)window.removeEventListener(name,record,true);
   const result={intent,resetAfterIntent,count,first,tail,scrollY,restoration:history.scrollRestoration,ready:document.readyState,page:pageState()};
   delete window.__dlktIndependentTouchTrace;return result;
  }};
  return {top:box.top,height:box.height,viewportWidth:innerWidth,viewportHeight:innerHeight,scrollY,ready:document.readyState,page:pageState()};
 })()`);
 const distance=Math.round(before.top-(before.viewportHeight-Math.min(before.height,before.viewportHeight))/2);
 const strokes=[];
 let exposed=null,trace=null;
 try{
  assert.ok(Number.isFinite(distance)&&distance>0&&distance<=15000,'bounded forward reader journey');
  const stride=Math.floor(before.viewportHeight*.45),limit=Math.ceil(distance/stride)+2;
  assert.ok(stride>0&&limit<=48,'bounded count of physical touch strokes');
  // Give the compositor two frames to register the passive touch observation.
  await evaluate(call,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  for(let stroke=0;stroke<limit;stroke++){
   exposed=await read();
   if(exposed.independent[0]?.fraction>=.5)break;
   const box=exposed.independent[0];
   assert.ok(box&&box.top>=0,'the journey must not overshoot and compensate for a reset');
   const remaining=Math.round(box.top-(before.viewportHeight-Math.min(box.height,before.viewportHeight))/2);
   const length=Math.min(stride,Math.max(32,remaining)),x=Math.round(before.viewportWidth/2),y=Math.round(before.viewportHeight*.75);
   assert.ok(y-length>=24&&y<before.viewportHeight-24,'every touch path stays in the viewport');
   const start=await evaluate(call,'({scrollY,reset:window.__dlktIndependentTouchTrace?.resetAfterIntent??false})');
   let touching=false;
   try{
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:0}]});touching=true;
    for(let frame=1;frame<=12;frame++){
     await pause(16);
     await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-length*frame/12,id:0}]});
    }
    // Hold the finger still before release, so the next observation is not a fling.
    await pause(200);
   }finally{
    if(touching)await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }
   let end=null;
   for(let attempt=0;attempt<10;attempt++){
    end=await evaluate(call,'({scrollY,reset:window.__dlktIndependentTouchTrace?.resetAfterIntent??false})');
    if(end.scrollY>start.scrollY+1)break;
    await pause(50);
   }
   strokes.push({requested:length,before:start.scrollY,after:end?.scrollY});
   assert.ok(end&&end.scrollY>start.scrollY+1,'each physical stroke must advance the reader: '+JSON.stringify(strokes));
   assert.equal(end.reset,false,'a reset is an immediate failure and cannot be compensated');
  }
  exposed=await read();
 }finally{
  trace=await evaluate(call,'window.__dlktIndependentTouchTrace?.finish()??null');
  console.log('DLKT_INDEPENDENT_TOUCH_EXPOSURE '+JSON.stringify({before,distance,strokes,after:exposed?.independent??null,trace}));
 }
 assert.equal(trace?.intent?.isTrusted,true,'the browser delivered actual reader input');
 assert.equal(trace?.resetAfterIntent,false,'reader input must not be reset to the page top');
 return exposed;
}

/** Real reader/controller and real eight-second timer; transport is loopback-only. */
async function verifyLocalizedDiscoveryLoading({openIsolated,origin,fixture,outputDir}){
 const {t,LOCALES}=await import('../source/.build/src/i18n/locale.js');
 const isolated=await openIsolated(),{call}=isolated,observations=[],motion={};
 const seenKey='dlkt-info-knowledge-seen-v1';
 const phaseKeys={
  initial:['homeLoadingTitle','homeLoadingDescription','homeLoadingAnnouncement'],
  slow:['homeSlowTitle','homeSlowDescription','homeSlowDescription'],
  error:['homeErrorTitle','storiesUnavailable','homeErrorAnnouncement'],
 };
 const read=()=>evaluate(call,`(()=>{
  const panel=document.querySelector('#discovery-loading');
  const ids=['discovery-loading-title','discovery-loading-copy','discovery-loading-hint','discovery-loading-personalise','discovery-loading-retry'];
  const independent=[...document.querySelectorAll('#home-local-extras>article[data-knowledge-id]')].map(card=>{
   const box=card.getBoundingClientRect(),style=getComputedStyle(card);
   const possible=Math.min(box.width,innerWidth)*Math.min(box.height,innerHeight);
   const visible=Math.max(0,Math.min(box.right,innerWidth)-Math.max(box.left,0))*Math.max(0,Math.min(box.bottom,innerHeight)-Math.max(box.top,0));
   return {id:card.dataset.knowledgeId,rendered:card.getClientRects().length>0&&style.visibility!=='hidden'&&style.display!=='none',
    width:box.width,height:box.height,left:box.left,right:box.right,top:box.top,bottom:box.bottom,fraction:possible>0?visible/possible:0};
  });
  return {locale:document.documentElement.lang,direction:document.documentElement.dir,
   period:document.querySelector('#home-news-period')?.value,selection:document.querySelector('#discovery-cards')?.dataset.newsSelection,filter:document.querySelector('#home-news-category')?.value,independent,
   inlineOwned:[...document.querySelectorAll('#discovery-cards article[data-knowledge-id]')].map(card=>card.dataset.knowledgeId),
   news:document.querySelectorAll('#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])').length,
   reading:[...document.querySelectorAll('#discovery-cards article[data-news-stream-key]')].map(card=>({key:card.dataset.newsStreamKey,category:card.dataset.newsCategory,kind:card.dataset.knowledgeId?'knowledge':'news'})),
   seen:JSON.parse(localStorage.getItem('dlkt-info-knowledge-seen-v1')??'[]'),
   phase:panel?.dataset.phase,hidden:panel?.hidden,
   kicker:document.getElementById('discovery-loading-kicker')?.textContent,
   progress:['home-news-progress','home-news-filter-progress'].map(id=>{
    const element=document.getElementById(id);
    return {hidden:element?.hidden,text:element?.textContent};
   }),
   continuationControls:document.getElementById('home-more-controls')?.childElementCount,
   copy:['discovery-loading-title','discovery-loading-copy','discovery-status'].map(id=>document.getElementById(id)?.textContent),
   retryHidden:document.querySelector('#discovery-loading-retry')?.hidden,
   personaliseHidden:document.querySelector('#discovery-loading-personalise')?.hidden,
   statusHidden:document.querySelector('#discovery-status')?.classList.contains('sr-only'),
   statusRole:document.querySelector('#discovery-status')?.getAttribute('role'),
   statusLive:document.querySelector('#discovery-status')?.getAttribute('aria-live'),
   statusElementHidden:document.querySelector('#discovery-status')?.hidden,
   statusAriaHidden:document.querySelector('#discovery-status')?.getAttribute('aria-hidden'),
   active:document.activeElement?.id,documentWidth:document.documentElement.scrollWidth,
   cards:document.querySelectorAll('#discovery-cards article[data-news-stream-key]').length,
   boxes:ids.map(id=>document.getElementById(id)).filter(node=>node&&node.getClientRects().length>0).map(node=>{
    const r=node.getBoundingClientRect();
    return {id:node.id,left:r.left,right:r.right,width:r.width,height:r.height,
     client:node.clientWidth,scroll:node.scrollWidth,button:node.tagName==='BUTTON'};
   })};
 })()`);
 async function wait(locale,phase,filter='complete',independentCount=filter==='complete'?0:1){
  let state;
  for(let attempt=0;attempt<120;attempt++){
   state=await read();
   if(state.locale===locale&&state.phase===phase&&state.selection==='browse'&&state.filter===filter&&state.independent.length===independentCount)return state;
   await pause(100);
  }
  throw Error('DLKT_LOADING_PHASE_TIMEOUT_'+JSON.stringify({locale,phase,state}));
 }
 function expectSelection(state,newsCount,filter='complete',independentCount=filter==='complete'?0:1){
  assert.equal(state.period,'recent','the active loading and discovery scenarios use the last24-hours period');
  assert.equal(state.selection,'browse');assert.equal(state.filter,filter);assert.equal(state.news,newsCount,'explicit discoveries preserve the actual selected news count');
  assert.equal(state.cards,newsCount+state.inlineOwned.length,'news and editorial facts are counted separately');
  if(filter==='complete'){
   assertEditorialPositions(state.reading);
   assert.deepEqual(state.independent,[],'all-category browsing never inserts independent knowledge');
   if(state.hidden)assertAllCategoryNews(state,fixture);
   return;
  }
  assert.equal(new Set(state.reading.map(item=>item.key)).size,state.reading.length,'explicit browsing retains unique visible identities');
  assert.ok(state.reading.every(item=>item.category==='13000000'),'explicit Science browsing preserves the requested category');
  assert.ok(state.inlineOwned.every(id=>fixture.owned.excludedIds.includes(id)&&!state.independent.some(card=>card.id===id)),'inline facts are disjoint from the independent discovery');
  assert.equal(state.independent.length,independentCount,'an explicit Science browse displays exactly the remaining eligible independent format');
  assert.ok(state.independent.every(card=>fixture.owned.excludedIds.includes(card.id)),'the discovery uses the controlled prior-day or undated catalogue');
  for(const card of state.independent){
   assert.equal(card.rendered,true);assert.ok(card.width>0&&card.height>0);
   assert.ok(card.left>=-1&&card.right<=391,'explicit discovery stays inside the mobile viewport');
  }
 }
 function expectStatus(state){
  assert.equal(state.statusHidden,true,'the existing compact status stays visually hidden');
  assert.equal(state.statusRole,'status');assert.equal(state.statusLive,'polite');
  assert.equal(state.statusElementHidden,false);assert.notEqual(state.statusAriaHidden,'true');
 }
 function expect(state,locale,phase){
  expectSelection(state,0);
  assert.equal(state.hidden,false);
  assert.deepEqual(state.copy,phaseKeys[phase].map(key=>t(locale,key)));
  assert.equal(state.retryHidden,phase!=='error');
  assert.equal(state.personaliseHidden,phase==='error');
  expectStatus(state);
  assert.ok(state.documentWidth<=392,'localized loading does not overflow the mobile viewport');
  for(const box of state.boxes){
   assert.ok(box.left>=-1&&box.right<=391,'loading content remains inside the viewport: '+JSON.stringify(box));
   if(box.client>0)assert.ok(box.scroll<=box.client+1,'loading content is not clipped: '+JSON.stringify(box));
   if(box.button)assert.ok(box.width>=43.5&&box.height>=43.5,'visible loading actions retain their touch target');
  }
  observations.push({locale,phase,direction:state.direction,copy:state.copy,documentWidth:state.documentWidth});
 }
 try{
  await fixture.owned.activate(7);fixture.owned.setMode('negative');
  fixture.loading.set('pending');
  await call('Page.bringToFront');
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,scale:1});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await call('Page.navigate',{url:origin+completeEditionPath+'&lang=ro'});
  await loaded(call);
  expect(await wait('ro','initial'),'ro','initial');
  motion.initial390=await sampleDiscoveryLoadingMotion(call);expectDiscoveryLoadingMotion(motion.initial390,true);
  assert.ok(motion.initial390.touchPoints>0,'mobile loading supports touch without a hover interaction');
  assert.equal(motion.initial390.pointerCoarse,true,'the mobile loader runs with a coarse primary pointer');
  assert.equal(motion.initial390.hoverNone,true,'the mobile loader runs without hover');
  expect(await wait('ro','slow'),'ro','slow');
  motion.slow390=await sampleDiscoveryLoadingMotion(call);expectDiscoveryLoadingMotion(motion.slow390,true);
  expectDiscoveryLoadingTimeline(motion.initial390,motion.slow390);
  assert.ok(motion.slow390.cards.every(card=>card.first[0].currentTime>4440),'motion outlives the previous three-cycle cutoff');
  const switched=await evaluate(call,`(async()=>{
   const panel=document.querySelector('#discovery-loading'),changes=[];
   const observer=new MutationObserver(records=>changes.push(...records.map(record=>record.oldValue)));
   observer.observe(panel,{attributes:true,attributeFilter:['data-phase'],attributeOldValue:true});
   const picker=document.querySelector('#reader-language');
   picker.value='ar';picker.dispatchEvent(new Event('change',{bubbles:true}));
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   observer.disconnect();return {changes,phase:panel.dataset.phase};
  })()`);
  assert.deepEqual(switched.changes,[],'changing language does not restart or replace the slow phase');
  assert.equal(switched.phase,'slow');
  const rtl=await wait('ar','slow');expect(rtl,'ar','slow');assert.equal(rtl.direction,'rtl');
  motion.localeChange390=await sampleDiscoveryLoadingMotion(call);expectDiscoveryLoadingMotion(motion.localeChange390,true);
  expectDiscoveryLoadingTimeline(motion.slow390,motion.localeChange390);
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  motion.reduced390=await sampleDiscoveryLoadingMotion(call);expectDiscoveryLoadingMotion(motion.reduced390,false);
  assert.equal(motion.reduced390.reduced,true);
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  const screenshot='dlkt-loading-slow-ar-390.png';
  const picture=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
  assert.ok(typeof picture==='string'&&picture.length>=1000,'localized slow-state screenshot is present');
  writeFileSync(join(outputDir,screenshot),Buffer.from(picture,'base64'),{mode:0o600});
  await focusSelector(call,'#discovery-loading-personalise');await keyboard(call,'Enter');
  assert.equal(await evaluate(call,"document.querySelector('#personalise').open"),true);
  fixture.loading.set('error');
  const failed=await wait('ar','error');expect(failed,'ar','error');
  motion.error390=await sampleDiscoveryLoadingMotion(call);expectDiscoveryLoadingMotion(motion.error390,false);
  assert.deepEqual(failed.independent,rtl.independent,'failure leaves all-category browsing without knowledge filler');
  await keyboard(call,'Escape');
  assert.equal(await evaluate(call,"document.querySelector('#personalise').open"),false);
  assert.equal(await evaluate(call,'document.activeElement?.id'),'header-menu','closing loader-opened settings restores the visible mobile control');
  // Keep the same city and a failed first page while the reader chooses each supported language.
  const outageLocales=[];
  async function selectOutageLocale(locale){
   await evaluate(call,`(() => {
    const picker=document.getElementById('reader-language');
    picker.value=${JSON.stringify(locale)};
    return picker.dispatchEvent(new Event('change',{bubbles:true}));
   })()`);
   const state=await wait(locale,'error');
   assert.equal(state.kicker,t(locale,'dailyBriefTitle'));
   assert.deepEqual(state.copy,phaseKeys.error.map(key=>t(locale,key)));
   assert.deepEqual(state.progress,[{hidden:true,text:''},{hidden:true,text:''}]);
   assert.equal(state.continuationControls,0,'there is no next page before the first successful response');
   assert.equal(state.retryHidden,false,'the first page can be retried in '+locale);
   return state;
  }
  for(const {code,direction} of LOCALES){
   const state=await selectOutageLocale(code);
   assert.equal(state.direction,direction);
   outageLocales.push(code);
  }
  await selectOutageLocale('ar');
  const requestsBefore=fixture.loading.requests;
  fixture.loading.set('pending');
  await focusSelector(call,'#discovery-loading-retry');await keyboard(call,'Enter');
  const retry=await wait('ar','initial');expect(retry,'ar','initial');
  motion.retry390=await sampleDiscoveryLoadingMotion(call);expectDiscoveryLoadingMotion(motion.retry390,true);
  assert.ok(motion.retry390.cards.every((card,index)=>card.first[0].startTime>motion.initial390.cards[index].first[0].startTime),'a real retry starts a new loading animation');
  assert.deepEqual(retry.independent,failed.independent,'retry cannot insert knowledge filler');
  assert.equal(retry.active,'entry-title','retry focuses the stable heading before hiding its button');
  assert.ok(fixture.loading.requests>requestsBefore,'the real retry starts a new request');
  fixture.loading.set('ready');
  const completed=await wait('ar','hidden');
  assert.equal(completed.hidden,true);expectStatus(completed);
  motion.success390=await sampleDiscoveryLoadingMotion(call);expectDiscoveryLoadingMotion(motion.success390,false);
  assert.ok(motion.success390.cards.every(card=>!card.rendered),'loaded news removes the illustration immediately');
  assert.ok(completed.copy[2]?.includes(t('ar','partialCoverage')),'successful acquisition announces the edition status and its source-coverage boundary');
  assert.notEqual(completed.copy[2],t('ar','homeLoadingAnnouncement'),'completed reading cannot retain a stale loading announcement');
  expectSelection(completed,fixture.storyCount);
  assert.deepEqual(completed.independent,retry.independent,'successful news acquisition cannot append knowledge filler');
  assert.equal(completed.active,'entry-title','successful acquisition does not steal retry focus');
  // Start a blank-history visit in the same locale; observe real foreground dwell.
  await evaluate(call,'(()=>{localStorage.removeItem('+JSON.stringify(seenKey)+');return true;})()');
  await reloadDocument(call);
  await wait('ar','hidden');
  await fixture.owned.browse('13000000');await selectControlledEdition(call,fixture,'13000000','ar','recent');
  const fresh=await wait('ar','hidden','13000000');expectSelection(fresh,fixture.storyCount,'13000000');
  assert.deepEqual(fresh.seen,[],'inserting an offscreen independent card does not write history');
  const independentId=fresh.independent[0].id,independentSelector='#home-local-extras>article[data-knowledge-id="'+independentId+'"]';
  const retainedReading=fresh.reading;
  function assertIndependentUnseen(state,label){
   assert.equal(state.independent[0]?.id,independentId,label+': the actual discovery identity remains stable');
   assert.equal(state.seen.includes(independentId),false,label+': no exposure receipt is written');
   assert.deepEqual(state.reading,retainedReading,label+': news and inline discovery order remain unchanged');
  }
  assert.equal(fresh.independent[0].fraction,0,'the independent Science discovery starts outside the viewport');
  await pause(2200);
  const offscreen=await read();assert.equal(offscreen.independent[0].fraction,0);assertIndependentUnseen(offscreen,'offscreen dwell beyond two seconds');
  const partialStarted=Date.now();
  await evaluate(call,'(()=>{document.querySelector('+JSON.stringify(independentSelector)+').scrollIntoView({block:"center",behavior:"instant"});return true;})()');
  await pause(550);
  const brief=await read();assert.ok(brief.independent[0].fraction>=0.5,'the brief exposure reaches the actual qualifying visible area');
  assertIndependentUnseen(brief,'brief visible dwell');
  await evaluate(call,'(()=>{window.scrollTo({top:0,behavior:"instant"});return true;})()');
  const partialMs=Date.now()-partialStarted;
  assert.ok(partialMs<1900,'the measured brief exposure remains below the two-second threshold');
  await pause(2200);
  const reset=await read();assert.equal(reset.independent[0].fraction,0);assertIndependentUnseen(reset,'leaving the viewport resets continuous dwell');
  const exposed=await exposeIndependentCardByTouch(call,read);
  assert.equal(exposed.independent[0].id,independentId);
  assert.ok(exposed.independent[0].fraction>=0.5,'the independent card is actually exposed in the viewport: '+JSON.stringify(exposed.independent));
  let qualified=null;
  for(let attempt=0;attempt<50;attempt++){
   qualified=await read();
   if(qualified.seen.includes(independentId))break;
   if(attempt===49)throw Error('DLKT_INDEPENDENT_EXPOSURE_TIMEOUT_'+JSON.stringify(qualified));
   await pause(100);
  }
  assert.ok(qualified.seen.includes(independentId),'the real section observer records the independent card after foreground dwell');
  assert.equal(qualified.seen.filter(id=>id===independentId).length,1,'independent exposure history is idempotent');
  const independentScreenshot='dlkt-independent-knowledge-390.png';
  const independentPicture=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
  assert.ok(typeof independentPicture==='string'&&independentPicture.length>=1000);
  writeFileSync(join(outputDir,independentScreenshot),Buffer.from(independentPicture,'base64'),{mode:0o600});
  await emitVisualPreview(call,'independent-knowledge',390);
  await reloadDocument(call);
  await wait('ar','hidden');
  const historyBeforeReturn=(await read()).seen;
  const remaining=fixture.owned.excludedIds.filter(id=>!historyBeforeReturn.includes(id));
  const expectedIndependentCount=Math.min(1,remaining.length);
  await fixture.owned.browse('13000000');await selectControlledEdition(call,fixture,'13000000','ar','recent');
  const returned=await wait('ar','hidden','13000000',expectedIndependentCount);
  expectSelection(returned,fixture.storyCount,'13000000',expectedIndependentCount);
  assert.ok(returned.independent.every(card=>remaining.includes(card.id)),'never recycle exposed discoveries on revisit');
  if(expectedIndependentCount===0)assert.ok(fixture.owned.excludedIds.every(id=>historyBeforeReturn.includes(id)),'empty independent section requires actual exhaustion of eligible IDs');
  assert.ok(returned.seen.includes(independentId),'independent exposure survives the next visit');
  assert.ok(returned.independent.every(card=>card.id!==independentId),'the next visit suppresses the exposed independent ID');
    // Independent fresh contexts prove desktop/mobile parity; geometry scaling remains intentional.
  motion.parity=[];
  for(const format of [{width:440,height:956,dpr:3,mobile:true},{width:1440,height:900,dpr:1,mobile:false}]){
   const variant=await openIsolated();
   try{
    fixture.loading.set('pending');
    await variant.call('Page.bringToFront');
    await variant.call('Emulation.setFocusEmulationEnabled',{enabled:true});
    await variant.call('Emulation.setDeviceMetricsOverride',{width:format.width,height:format.height,deviceScaleFactor:format.dpr,mobile:format.mobile,scale:1});
    await variant.call('Emulation.setTouchEmulationEnabled',{enabled:format.mobile,maxTouchPoints:1});
    await variant.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await variant.call('Page.navigate',{url:origin+completeEditionPath+'&lang=ro'});
    await loaded(variant.call);
    const normal=await sampleDiscoveryLoadingMotion(variant.call);expectDiscoveryLoadingMotion(normal,true);
    assert.equal(normal.phase,'initial');assert.equal(normal.hidden,false);
    assert.equal(normal.touchPoints>0,format.mobile);
    assert.equal(normal.pointerCoarse,format.mobile);assert.equal(normal.hoverNone,format.mobile);
    assert.deepEqual(normal.cards.map(card=>card.last[0].definition),motion.initial390.cards.map(card=>card.last[0].definition),'mobile and desktop use the same motion definition');
    await variant.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const reduced=await sampleDiscoveryLoadingMotion(variant.call);expectDiscoveryLoadingMotion(reduced,false);
    assert.equal(reduced.reduced,true);
    motion.parity.push({viewport:format.width,dpr:format.dpr,mobile:format.mobile,normal,reduced});
   }finally{await variant.close();fixture.loading.set('ready');}
  }
  return {status:'LOCALIZED_LOADING_BROWSER_PASS',viewport:390,observations,screenshot,motion,outageLocales,
   allCategoryWithoutFiller:true,allCategoryStableDuringRetry:true,explicitScienceDiscovery:true,scienceBrowseStories:fixture.storyCount,
   independentOffscreenUnseen:true,independentBriefExposureMs:partialMs,independentContinuousDwellReset:true,
   independentExposure:true,independentReloadSuppression:true,independentId,independentScreenshot,
   realSlowTimer:true,localeSwitchKeepsPhase:true,dialogFocusRecovery:true,retryFocus:true,retrySuccess:true,
   scope:'Actual compiled public reader in isolated Chromium with controlled loopback pending, failure and success responses. No live source or native linguistic acceptance.'};
 }finally{fixture.loading.set('ready');fixture.owned.reset();await isolated.close();}
}

async function verifyLocalePreference({openIsolated,origin,fixture,personal}) {
 assert.equal(personal.active,false,'private fixture is inactive before locale acceptance');
 assert.equal(fixture.city.countryCode,'RO','the existing initial location fixture is Romanian');
 const isolated=await openIsolated(),{call}=isolated,key='dlkt-reader-language-v1';
 const read=()=>evaluate(call,`(() => ({
  ready:document.readyState,timeOrigin:performance.timeOrigin,href:location.href,
  locale:document.documentElement.lang,picker:document.querySelector('#reader-language')?.value,
  stored:localStorage.getItem(${JSON.stringify(key)})
 }))()`);
 async function expect(locale,stored,{oldTime=null,href=null}={}) {
  let current;
  for(let attempt=0;attempt<60;attempt++) {
   current=await read();
   if(current.ready==='complete'&&current.locale===locale&&current.picker===locale&&current.stored===stored
    &&(oldTime===null||current.timeOrigin!==oldTime)&&(href===null||current.href===href))return current;
   await pause(100);
  }
  throw Error('DLKT_UI_LOCALE_TIMEOUT_'+JSON.stringify({locale,stored,current}));
 }
 async function visit(url,locale,stored) {
  const oldTime=await evaluate(call,'performance.timeOrigin');
  await call('Page.navigate',{url});await loaded(call);
  return expect(locale,stored,{oldTime,href:url});
 }
 async function reload(locale) {
  const before=await read();
  await call('Page.reload',{ignoreCache:true});await loaded(call);
  return expect(locale,locale,{oldTime:before.timeOrigin,href:before.href});
 }
 async function choose(locale) {
  assert.equal(await evaluate(call,`(() => {
   const picker=document.querySelector('#reader-language');if(!picker)return false;
   picker.value=${JSON.stringify(locale)};picker.dispatchEvent(new Event('change',{bubbles:true}));return true;
  })()`),true);
  await expect(locale,locale);
 }
 async function country(countryCode) {
  await evaluate(call,`(() => {
   document.dispatchEvent(new CustomEvent('dlkt:country-detected',{detail:${JSON.stringify({countryCode,estimated:true})}}));return true;
  })()`);
 }
 async function city(restored=false) {
  await evaluate(call,`(() => {
   document.dispatchEvent(new CustomEvent('dlkt:city-selected',{detail:${JSON.stringify({city:fixture.city,estimated:false,restored})}}));return true;
  })()`);
 }
 try {
  const userAgent=await evaluate(call,'navigator.userAgent');
  await call('Network.setUserAgentOverride',{userAgent,acceptLanguage:'en-US,en;q=0.9'});
  await visit(origin+'/','ro',null);
  const browserLanguage=await evaluate(call,'navigator.languages[0]');
  assert.equal(browserLanguage,'en-US','the browser preference differs from the IP default');
  await country('FR');await expect('fr',null);
  await city();await expect('fr',null);
  await city(true);await expect('fr',null);
  await country('DE');await expect('de',null);

  await choose('en');
  await visit(origin+'/?lang=ro&country=FR#reading','en','en');
  await reload('en');
  await country('RO');await city();await expect('en','en');

  await choose('ro');
  await visit(origin+'/?lang=en&country=DE#reading','ro','ro');
  await reload('ro');
  await country('FR');await city(true);await expect('ro','ro');
  await visit(origin+'/?lang=fr&lang=ar#reading','ro','ro');

  return {status:'LOCALE_PREFERENCE_BROWSER_PASS',browserLanguage,countryDefaultBeforeBrowser:true,
   manualCityPreservesLanguage:true,restoredCityPreservesLanguage:true,automaticCountryChangesReadingLanguage:true,
   manualEnglishOverridesConflictingUrl:true,manualRomanianOverridesConflictingUrl:true,
   malformedUrlCannotOverrideManual:true,realReloadPersistence:true,lateCountryCannotOverrideManual:true,
   scope:'Actual compiled locale controller and localStorage in an isolated Chromium context; country events are controlled fixtures. No translation, hosted account or live IP check.'};
 }finally{await isolated.close();}
}


/** Browser-only checks follow, without changing, the private owner-header gates. */
async function verifyWalletSavedNavigation(call,origin,fixture,personal,savedLink,outputDir,openIsolated){
 assert.equal(personal.active,false,'private transport is deactivated before public-reader navigation');
 assert.equal(savedLink.href,'/#saved');
 const writesBefore=personal.writes.length;
 const memoryExpression='(async function(){const {DeviceMemory}=await import("/device-memory.js");const m=new DeviceMemory();return {device:await m.read(),daily:await m.readDaily(),checkpoint:await m.readCheckpoint()};})()';
 const readMemory=target=>evaluate(target,memoryExpression);
 const click=async(target,selector)=>{await focusSelector(target,selector);await keyboard(target,'Enter');};
 const waitSaved=async(target,id=null,{headingFocus=true,total=null}={})=>{
  for(let attempt=0;attempt<60;attempt++){
   const state=await evaluate(target,'(function(){const button=document.querySelector("[data-view=saved]"),root=document.getElementById("topic-workspace");return {view:document.body.dataset.entryView,visible:Boolean(root&&!root.hidden),saved:button?.getAttribute("aria-pressed"),heading:document.getElementById("result-heading")?.textContent,active:document.activeElement?.id,budget:document.getElementById("budget")?.value,count:document.getElementById("result-count")?.textContent??"",moreVisible:Boolean(document.getElementById("show-all")&&!document.getElementById("show-all").hidden&&document.getElementById("show-all").getClientRects().length),ids:[...document.querySelectorAll("#cards [data-card-id],#cards [data-related-card-id]")].map(n=>n.dataset.cardId??n.dataset.relatedCardId)};})()');
   if(state.view==='topics'&&state.visible&&state.saved==='true'&&state.heading==='Saved in this browser'&&(!headingFocus||state.active==='result-heading')&&(total===null||Number(state.count.split(' / ')[1])===total)&&(id===null||state.ids.includes(id)))return state;
   if(attempt===59){
    const diagnostic={expectedId:id,expectedTotal:total,headingFocus,state};
    try{
     diagnostic.document=await evaluate(target,'({timeOrigin:performance.timeOrigin,href:location.href,ready:document.readyState,navigation:performance.getEntriesByType("navigation")[0]?.type??null})');
     const memory=await readMemory(target);
     diagnostic.memory={cards:memory.device.cards.map(entry=>({id:entry.id,sourceUrl:entry.card.sourceUrl,kind:entry.card.kind,date:entry.card.date,deadline:entry.card.deadline,savedAt:entry.savedAt})),focus:memory.device.focus,hasDaily:Boolean(memory.daily),hasCheckpoint:Boolean(memory.checkpoint)};
    }catch(error){diagnostic.captureError=String(error?.message??error);}
    throw Error('DLKT_SAVED_VIEW_TIMEOUT_'+JSON.stringify(diagnostic));
   }
   await pause(100);
  }
 };
 const publicSnapshot=await fixture.response(new URL(origin+'/api/iceo'));
 assert.equal(publicSnapshot.status,200);
 const other=publicSnapshot.value.cards.find(card=>card.id!==savedLink.id);
 assert.ok(other,'a distinct public original is available as an isolation control');
 // Disposable QA setup only; the target card came from the actual Wallet Save.
 await evaluate(call,'(async function(seed){const {DeviceMemory}=await import("/device-memory.js");const m=new DeviceMemory();await m.save(seed.card);await m.remember({topics:["science"],query:"controlled saved-navigation focus",budget:1,mode:"briefing"});if(await m.readCheckpoint()===null)await m.saveCheckpoint(seed.snapshot,null);return true;})('+JSON.stringify({card:other,snapshot:publicSnapshot.value})+')');
 const before=await readMemory(call);
 assert.ok(before.device.cards.some(card=>card.id===savedLink.id));
 assert.ok(before.device.cards.some(card=>card.id===other.id));
 assert.ok(before.device.focus&&before.daily&&before.checkpoint,'nonempty focus, DailyState and comparison controls are present');
 // The saved collection is paginated by the current UI budget. A remembered
 // budget of one must not be mistaken for loss of the next retained original.
 const projection=await evaluate(call,'(async function(cards){const {savedReadingCards}=await import("/reader.js");return savedReadingCards(cards,Date.now()).map(view=>[view.card.id,...view.related.map(card=>card.id)]);})('+JSON.stringify(before.device.cards.map(entry=>entry.card))+')');
 const storedIds=before.device.cards.map(entry=>entry.id).sort(),groupCount=projection.length,pagination=[];
 assert.deepEqual(projection.flat().sort(),storedIds,'the current grouping preserves every stored original exactly once');
 assert.ok(groupCount>=2,'the saved target and distinct control occupy separate reading groups');
 async function ensureSavedOriginal(target,phase){
  const first=await waitSaved(target,null,{total:groupCount});
  assert.deepEqual(await readMemory(target),before,'navigation and restored pagination preserve every browser record');
  const limit=Number(first.budget),shown=Number(first.count.split(' / ')[0]);
  assert.ok(Number.isSafeInteger(limit)&&limit>0);
  assert.equal(shown,Math.min(limit,groupCount),'Saved displays its actual positive card budget');
  assert.equal(first.moreVisible,shown<groupCount,'additional groups remain reachable through the real Show all control');
  let visible=first;
  if(first.moreVisible){
   await click(target,'#show-all');
   // Heading focus is an entry/reload contract, checked above. This second
   // wait follows the pagination button and checks the resulting collection.
   visible=await waitSaved(target,savedLink.id,{headingFocus:false,total:groupCount});
  }
  assert.deepEqual([...visible.ids].sort(),storedIds,'all retained originals are accessible after Show all');
  assert.equal(visible.count,groupCount+' / '+groupCount);
  assert.equal(visible.moreVisible,false);
  const original=await evaluate(target,'document.querySelector('+JSON.stringify('#cards [data-card-id="'+savedLink.id+'"] a.source-link')+')?.href??null');
  assert.equal(original,savedLink.sourceUrl,'the original exact source remains accessible after restored pagination');
  assert.deepEqual(await readMemory(target),before,'Show all changes only the display, not stored copies or remembered focus');
  pagination.push({phase,budget:limit,countBefore:first.count,expanded:first.moreVisible,countAfter:visible.count,headingFocusedOnEntry:first.active==='result-heading'});
 }

 const walletLink=await evaluate(call,'(function(){const a=document.getElementById("wallet-saved");return {href:a?.getAttribute("href"),visible:Boolean(a&&a.getClientRects().length),target:a?.target};})()');
 assert.deepEqual(walletLink,{href:savedLink.href,visible:true,target:''},'the same Saved destination remains accessible in signed-out Wallet');
 await click(call,'#wallet-saved');await loaded(call);await ensureSavedOriginal(call,'wallet-entry');
 assert.equal(await evaluate(call,'location.pathname+location.hash'),savedLink.href,'the real Wallet link opens the Saved entry fragment');
 assert.equal(pagination[0].headingFocusedOnEntry,true,'existing Saved behavior focuses its heading before pagination');
 assert.deepEqual(await readMemory(call),before,'opening Saved preserves all browser records');
 const originalUrl=await evaluate(call,'document.querySelector('+JSON.stringify('#cards [data-card-id="'+savedLink.id+'"] a.source-link')+')?.href??null');
 assert.equal(originalUrl,savedLink.sourceUrl,'the saved original retains its exact source link');
 await reloadDocument(call);await ensureSavedOriginal(call,'direct-reload');
 assert.deepEqual(await readMemory(call),before,'direct fragment reload is read-only and survives remembered focus restoration');
 await emitVisualPreview(call,'wallet-saved',390);
 const screenshot='dlkt-wallet-saved-390.png';
 writeFileSync(join(outputDir,screenshot),Buffer.from((await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data,'base64'),{mode:0o600});
 await click(call,'#cards [data-save-card="'+savedLink.id+'"]');
 let after;
 for(let attempt=0;attempt<60;attempt++){
  after=await readMemory(call);if(!after.device.cards.some(card=>card.id===savedLink.id))break;
  if(attempt===59)throw Error('DLKT_SAVED_REMOVE_TIMEOUT');await pause(100);
 }
 const expected={...before,device:{...before.device,cards:before.device.cards.filter(card=>card.id!==savedLink.id)}};
 assert.deepEqual(after,expected,'explicit removal changes only the chosen public original');
 await reloadDocument(call);await waitSaved(call,other.id);
 assert.deepEqual(await readMemory(call),expected,'the removal persists after reload and leaves all other originals intact');
 const empty=await openIsolated();
 try{
  await empty.call('Emulation.setDeviceMetricsOverride',{width:320,height:750,deviceScaleFactor:1,mobile:true,scale:1});
  await empty.call('Page.navigate',{url:origin+'/#saved-extra'});await loaded(empty.call);
  assert.equal(await evaluate(empty.call,'document.body.dataset.entryView'),'start','a near-match fragment does not open Saved');
  const initial=await readMemory(empty.call);assert.deepEqual(initial.device.cards,[]);
  await empty.call('Page.navigate',{url:origin+savedLink.href});await waitSaved(empty.call);
  assert.deepEqual(await readMemory(empty.call),initial,'hashchange into an empty collection does not write memory');
  assert.equal(await evaluate(empty.call,'document.activeElement?.id'),'result-heading');
  assert.equal(await evaluate(empty.call,'document.getElementById("empty").hidden'),false,'the existing empty state is visible');
  await reloadDocument(empty.call);await waitSaved(empty.call);
  assert.deepEqual(await readMemory(empty.call),initial,'an empty direct entry stays read-only');
  await empty.call('Page.navigate',{url:origin+'/#briefing-topic=science'});await pause(100);
  assert.equal(await evaluate(empty.call,'document.body.dataset.entryView'),'daily','shared-topic entry retains its existing view');
  await empty.call('Page.navigate',{url:origin+'/#org=teams&topics=science&query=controlled&cards=6'});await pause(100);
  assert.equal(await evaluate(empty.call,'document.body.dataset.entryView'),'topics','organization entry retains its existing view');
  assert.equal(await evaluate(empty.call,'document.getElementById("query").value'),'controlled');
  assert.equal(await evaluate(empty.call,'document.querySelector("[data-view=saved]").getAttribute("aria-pressed")'),'false');
 }finally{await empty.close();await call('Page.bringToFront');}
 assert.equal(personal.writes.length,writesBefore,'collection navigation never writes a private account profile');
 return {status:'WALLET_SAVED_NAVIGATION_PASS',confirmedLink:savedLink.href,actualWalletLink:true,originalSourceRetained:true,
  directEntryAndReload:true,hashchange:true,strictFragment:true,emptyCollection:true,removeOnlyChosenOriginal:true,pagination,
  otherRecordsUnchanged:true,sharedTopicAndOrganizationPreserved:true,screenshot,
  scope:'Actual compiled reader and IndexedDB in Chromium after the private fixture is deactivated. Other public records and nonempty comparison/focus are controlled test setup; no live account or source check.'};
}

async function run(){
 if(typeof WebSocket!=='function')throw Error('DLKT_UI_NODE_WEBSOCKET_UNAVAILABLE');
 const bin=process.env.DLKT_CHROME_BIN??'/usr/bin/google-chrome';
 if(!existsSync(bin))throw Error('DLKT_UI_CHROME_NOT_INSTALLED');
 const profile=mkdtempSync(join(process.env.RUNNER_TEMP??tmpdir(),'dlkt-ui-qa-'));
 const outputDir=join(process.env.RUNNER_TEMP??profile,'dlkt-ui-screenshots');
 mkdirSync(outputDir,{recursive:true});
 const fixture=await newsFixture();
 const personal=await personalProfileFixture(fixture),knowledge=await knowledgeDistributionFixture(),audience=await audienceChoiceFixture();
 const translation=await editorialTranslationFixture({publicDir}),localCancellation=await localCancellationFixture(),locationBoundary=await locationBoundaryFixture(),server=localServer(fixture,personal,knowledge,audience,translation,localCancellation,locationBoundary);
 let browser=null,ws=null;
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,HOST,resolve);});
  const binding=server.address();if(!binding||typeof binding==='string')throw Error('DLKT_UI_INVALID_SERVER');
  browser=spawn(bin,[
   '--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking',
   // Match headless desktop mouse capabilities used by Playwright's Chromium launcher.
   // https://github.com/microsoft/playwright/blob/main/packages/playwright-core/src/server/chromium/chromium.ts
   '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
   '--no-first-run','--no-default-browser-check','--remote-debugging-port=0',
   '--remote-allow-origins=*','--user-data-dir='+profile,'about:blank'
  ],{stdio:'ignore'});
  let port=null;
  for(let i=0;i<240;i++){
   if(browser.exitCode!==null)throw Error('DLKT_UI_BROWSER_EXITED');
   const file=join(profile,'DevToolsActivePort');
   if(existsSync(file)){const value=Number(readFileSync(file,'utf8').split('\n')[0]);if(Number.isSafeInteger(value)&&value>0){port=value;break;}}
   await pause(100);
  }
  if(port===null)throw Error('DLKT_UI_BROWSER_PORT_TIMEOUT_AFTER_24S');
  ws=await connectChrome(port);
  const cdp=rpcClient(ws);
  await cdp('Page.enable');await cdp('Runtime.enable');
  const countryContext=await verifyCountryContext({openIsolated:()=>openIsolatedChrome(port),origin:'http://'+HOST+':'+binding.port,fixture,evaluate,loaded,focusSelector,keyboard,pause});
  const newsroomSession=await openIsolatedChrome(port);
  let newsroomEdition;
  try{newsroomEdition=await verifyNewsroomEdition(newsroomSession.call,'http://'+HOST+':'+binding.port,fixture);}
  finally{await newsroomSession.close();}
  const attachedSession=await openIsolatedChrome(port);
  try{newsroomEdition={...newsroomEdition,attached:await verifyAttachedNewsroomEdition(attachedSession.call,'http://'+HOST+':'+binding.port,fixture)};}
  finally{await attachedSession.close();}
  const localizedLoading=await verifyLocalizedDiscoveryLoading({
   openIsolated:()=>openIsolatedChrome(port),origin:'http://'+HOST+':'+binding.port,fixture,outputDir,
  });
  const defaultContinuation=[];
  for(const format of formats.filter(format=>[390,1440].includes(format.width)))defaultContinuation.push(await verifyDefaultContinuation({openIsolated:()=>openIsolatedChrome(port),origin:'http://'+HOST+':'+binding.port,fixture,format,outputDir}));
  const mobileTailReplay=await verifyMobileTailReplay({openIsolated:()=>openIsolatedChrome(port),evaluate,browserSource:readFileSync(join(publicDir,'iceo.js'),'utf8')});
  const mobileAppendAnchoring=await verifyMobileAppendAnchoringReplay({openIsolated:()=>openIsolatedChrome(port),evaluate,browserSource:readFileSync(join(publicDir,'iceo.js'),'utf8'),appendBoundarySource:readFileSync(join(publicDir,'news-append-boundary.js'),'utf8'),settlementSource:readFileSync(join(publicDir,'news-scroll-settle.js'),'utf8')});
  await fixture.layout.activate();
  const reviewedEventBrief=await verifyReviewedEventBrief({openIsolated:()=>openIsolatedChrome(port),origin:'http://'+HOST+':'+binding.port,evaluate,loaded});
  const cardMotion=await verifyCardMotion({openIsolated:()=>openIsolatedChrome(port),origin:'http://'+HOST+':'+binding.port,fixture,evaluate,loaded,focusSelector,keyboard,pause,outputDir});
  const knowledgeDistribution=await verifyKnowledgeDistribution({fixture:knowledge,origin:'http://'+HOST+':'+binding.port,openIsolated:()=>openIsolatedChrome(port),evaluate,loaded,focusSelector,keyboard,pause,outputDir});
  const audienceChoice=await verifyAudienceChoice({fixture:audience,origin:'http://'+HOST+':'+binding.port,openIsolated:()=>openIsolatedChrome(port),evaluate,loaded,pause});
  const editorialTranslation=await verifyEditorialTranslation({fixture:translation,origin:'http://'+HOST+':'+binding.port,openIsolated:()=>openIsolatedChrome(port),evaluate,loaded,focusSelector,keyboard,pause,outputDir,emitVisualPreview});
  await cdp('Page.bringToFront');
  const observations=[];
  for(const f of formats){
   await fixture.layout.activate();
   const previousLocalRequests=fixture.localRequests;
   await cdp('Emulation.setDeviceMetricsOverride',{width:f.width,height:f.height,deviceScaleFactor:f.dpr??1,mobile:f.mobile,scale:1});
   await cdp('Emulation.setTouchEmulationEnabled',{enabled:f.mobile,maxTouchPoints:1});
   await cdp('Page.navigate',{url:'http://'+HOST+':'+binding.port+completeEditionPath});
   await loaded(cdp);await pause(400);
   await selectControlledEdition(cdp,fixture);
   if(f.width===440)await settleFixturePhotos(cdp);
   assert.ok(fixture.localRequests>previousLocalRequests,'each page loads the local fixture through the actual API path');
   await evaluate(cdp,'(()=>{window.scrollTo(0,0);return true;})()');
   const news=await measureReader(cdp,fixture);
   assertReaderPresentation(news.presentation,f.width,{balanced:true,romanian:true});
   assertGlanceControlGeometry(news.controls,f.width);
   let dualGlance;
   try{
    dualGlance=await evaluate(cdp,'('+glanceDualUtilityProbe.toString()+')('+readerPresentationProbe.toString()+','+JSON.stringify(f.width===320)+')');
    if(f.width===320){
     await emitVisualPreview(cdp,'glance-two-modules-synthetic',f.width);
     const data=(await cdp('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
     assert.ok(typeof data==='string'&&data.length>=1000,'the existing dual-utility layout has a reviewable screenshot');
     const filename='dlkt-glance-two-modules-synthetic-320.png';writeFileSync(join(outputDir,filename),Buffer.from(data,'base64'),{mode:0o600});dualGlance.screenshot=filename;
    }
   }finally{if(f.width===320)await evaluate(cdp,'(()=>{window.__dlktGlanceSyntheticRestore?.();return true;})()');}
   assertGlanceControlGeometry(dualGlance.controls,f.width,{requireBoth:true});
   assert.equal(dualGlance.utilityTextFits,true,'both utility labels fit at '+f.width+'px');
   assert.ok(dualGlance.documentWidth<=f.width+2,'dual utilities do not overflow the document at '+f.width+'px');
   assertReaderPresentation(dualGlance.presentation,f.width,{balanced:true,romanian:true,forex:true});
   assert.ok(dualGlance.pendingLabel);assertReaderPresentation(dualGlance.pendingLabel,f.width,{balanced:true,romanian:true,forex:true});
   const maxGlanceHeight=f.width<=760?174:f.width<=900?118:64;
   assert.ok(news.layout.glance.height<=maxGlanceHeight,'declared local context strip height at '+f.width+'px: '+news.layout.glance.height);
   await emitVisualPreview(cdp,'top',f.width);
   writeFileSync(join(outputDir,'measured-'+f.width+'.json'),JSON.stringify(news,null,2)+'\n',{mode:0o600});
   try{assertReaderGeometry(news,f,fixture);assertReadingLayout(news,f,fixture);if(f.width===440)assertReadingDetails(news,f,{requireFallback:true});}catch(error){
    console.error('DLKT_READER_GEOMETRY_FAILURE',JSON.stringify({viewport:f.width,date:news.date,city:news.city,country:news.country,expectedCountry:news.expectedCountry,cityComplete:news.cityComplete,countryComplete:news.countryComplete,cityButton:news.cityButton,firstUsefulTop:news.firstUsefulTop,firstEditorialTop:news.firstEditorialTop,layout:news.layout,controls:news.controls.filter(c=>c.width<43.5||c.height<43.5),titles:news.titles.filter(t=>!t.fits),local:news.local,details:news.details}));
    const failedImage=(await cdp('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
    if(typeof failedImage==='string')writeFileSync(join(outputDir,'failed-'+f.width+'.png'),Buffer.from(failedImage,'base64'),{mode:0o600});
    throw error;
   }
   const m=await evaluate(cdp,probe);
   assert.equal(m.main,1,'reader main absent');
   assert.equal(m.header,true,'header missing');
   assert.equal(m.brand,true,'brand missing');
   assert.equal(m.skipTarget,true,'skip link target missing');
   assert.equal(m.cardTemplate,true,'card template missing');
   assert.ok(m.scroll<=f.width+2,'horizontal overflow at '+f.width+'px, documentWidth='+m.scroll);
   assert.ok(m.brandRight<=f.width+2,'brand outside viewport at '+f.width+'px');
   const navigation=await verifyNavigation(cdp,f);
   if(navigation.compact)assert.equal(m.menu,true,'compact menu hidden at '+f.width+'px');
   await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   assert.equal(await evaluate(cdp,"matchMedia('(prefers-reduced-motion: reduce)').matches"),true);
   const image=(await cdp('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
   if(typeof image!=='string'||image.length<1000)throw Error('DLKT_UI_EMPTY_SCREENSHOT');
   const screenshot='dlkt-'+f.label+'-'+f.width+'.png';
   writeFileSync(join(outputDir,screenshot),Buffer.from(image,'base64'),{mode:0o600});
   await evaluate(cdp,"(()=>{document.querySelector('#discovery-cards article[data-news-stream-key]')?.scrollIntoView({block:'start'});return true;})()");
   const cardImage=(await cdp('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
   assert.ok(typeof cardImage==='string'&&cardImage.length>=1000,'card screenshot is present');
   const cardScreenshot='dlkt-cards-'+f.label+'-'+f.width+'.png';writeFileSync(join(outputDir,cardScreenshot),Buffer.from(cardImage,'base64'),{mode:0o600});
   await emitVisualPreview(cdp,'cards',f.width);
   try{
    const sourceLanguage=await verifyVisibleSourceLanguage(cdp,f);
    const disclosures=await verifyDisclosures(cdp,f,fixture);
    const night=[390,1440].includes(f.width)?await verifyNight(cdp,f,fixture,outputDir):null;
    const explore=f.width===440?await verifyExploreSurface(cdp,f,fixture):null;
    const typography=f.width===440?await verifyTypographyStress(cdp,f,fixture,outputDir):null;
    const titleLinks=f.width===1440?await verifyTitleLinkPresentation(cdp):null;
    const actionStates=f.width===1440?await verifyActionStates(cdp,f):null;
    const actionLocales=[390,1440].includes(f.width)?await verifyActionLocales(cdp,f):null;
    const readingUpdates=[390,1440].includes(f.width)?await verifyReadingUpdates(cdp,f,fixture,'http://'+HOST+':'+binding.port,outputDir):null;
    const allCategoryKnowledge=[390,1440].includes(f.width)?await verifyAllCategoryKnowledgeBoundary(cdp,f,fixture,'http://'+HOST+':'+binding.port,outputDir):null;
    const observedBrowse=await verifyObservedSourceBrowse(cdp,f,fixture,'http://'+HOST+':'+binding.port);
    observations.push({viewport:f.width,devicePixelRatio:f.dpr??1,visualScale:news.details.visualScale,documentWidth:m.scroll,menuTested:navigation.compact,brandVisible:true,reducedMotion:true,screenshot,cardScreenshot,news,dualGlance,navigation,sourceLanguage,disclosures,night,explore,typography,titleLinks,actionStates,actionLocales,readingUpdates,allCategoryKnowledge,observedBrowse});
   }catch(error){
    try{
     const failedImage=(await cdp('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
     if(typeof failedImage==='string')writeFileSync(join(outputDir,'failed-interaction-'+f.width+'.png'),Buffer.from(failedImage,'base64'),{mode:0o600});
    }catch{/* Preserve the original assertion if the browser itself is unavailable. */}
    throw error;
   }
  }
  const localNewsHeadline=await verifyLocalNewsHeadline(cdp,'http://'+HOST+':'+binding.port,fixture);
  const continuousLocal=await verifyInlineLocalFlow(cdp,'http://'+HOST+':'+binding.port,fixture,outputDir);
  const account=await verifyAccountSurfaces(cdp,'http://'+HOST+':'+binding.port,outputDir);
  const personalProfile=await verifyPersonalProfileFlow({call:cdp,origin:'http://'+HOST+':'+binding.port,
   fixture:personal,evaluate,loaded,focusSelector,keyboard,openIsolated:()=>openIsolatedChrome(port),outputDir,emitVisualPreview});
  const savedNavigation=await verifyWalletSavedNavigation(cdp,'http://'+HOST+':'+binding.port,fixture,personal,personalProfile.savedCardLink,outputDir,()=>openIsolatedChrome(port));
  const accountPreferences=await verifyAccountPreferencesFlow({call:cdp,origin:'http://'+HOST+':'+binding.port,fixture:personal,evaluate,loaded,focusSelector,keyboard,outputDir,emitVisualPreview,actionSpacingProbe,assertActionSpacing,contrastProbe,startTypographyStress,restoreTypographyStress});
  const authenticationEmail=await verifyAuthenticationEmailPreview({call:cdp,origin:'http://'+HOST+':'+binding.port,evaluate,loaded,outputDir,emitVisualPreview});
  const localePreference=await verifyLocalePreference({openIsolated:()=>openIsolatedChrome(port),
   origin:'http://'+HOST+':'+binding.port,fixture,personal});
  const localRequestCancellation=await verifyLocalRequestCancellation({transport:localCancellation,openIsolated:()=>openIsolatedChrome(port),origin:'http://'+HOST+':'+binding.port,fixture,evaluate,loaded,focusSelector,keyboard,pause});
  const locationBoundaryResult=await verifyLocationBoundary({transport:locationBoundary,openIsolated:()=>openIsolatedChrome(port),origin:'http://'+HOST+':'+binding.port,fixture,evaluate,loaded,focusSelector,keyboard,pause});
  const result={version:'dlkt-info-offline-browser-smoke-3',status:'OFFLINE_BROWSER_PASS',
   scope:'local-built-reader-with-controlled-news-local-and-private-profile-transport',articleLayout:{selectedStories:7,selectedOriginals:9},legacyFiniteNf:{layoutStories:7,layoutOriginals:9,observedCorpusStories:fixture.observedNfStoryCount},viewports:observations,knowledgeDistribution,audienceChoice,editorialTranslation,localNewsHeadline,continuousLocal,account,personalProfile,savedNavigation,accountPreferences,authenticationEmail,localePreference,countryContext,localRequestCancellation,locationBoundary:locationBoundaryResult,localizedLoading,defaultContinuation,mobileTailReplay,mobileAppendAnchoring,cardMotion,reviewedEventBrief,newsroomEdition,fixture:{storyCount:fixture.storyCount,articleTotal:fixture.articleTotal,groupOriginals:fixture.urls.length,sourceOnlyOriginals:fixture.sourceOnly.length,localCards:fixture.localIds.length,localContract:'currentLocalSnapshot'},
   limitations:['News pages use the actual service over controlled corpus fixtures. The additional private phase uses synthetic account identities; no external publisher request, hosted authentication, payment or production runtime availability is tested.',
    'The three grouped publisher headlines and four reviewed-source originals reproduce observed metadata and remain unchanged in an explicit browse scenario. Main article layout adds six explicitly synthetic stories with valid source/topic bindings; the explicit Today finite selection and its geographic priority are exercised separately from the bare rolling homepage; source-check and publication dates are controlled fixtures.',
    'Local weather and CMTEB records are synthetic controlled fixtures validated by the actual city/source contracts, not live operator or forecast checks.',
    'The 440px DPR 3 scenario is Chrome at visual scale 1. Font-size doubling is a test-only typography stress, not physical Safari zoom or Safari text autosizing.',
    'The original anonymous account-layout checks remain unchanged. The private Wallet and account-preference phases use synthetic loopback profiles; login, OTP delivery and hosted account isolation are not claimed as verified.',
    'Palette checks use actual computed card paints and visible text at 390 and 1440px. Existing body copy is measured where rendered; source-only articles are not given fabricated excerpts.',
    'One exact local-event reference serves a real synthetic PNG in the loopback fixture; other photo requests fail. Loaded and failed local-photo layouts are measured separately from live publisher image verification.',
    'Same-card update scenarios use controlled edition publication through the real page service and real refresh handler; no external publisher change is attested.',
    'All-category browsing runs at390 and1440px over20 controlled originals sharing a raw topic and publisher; it retains all20 stories with reviewed editorial cards after news seven and sixteen. The explicit finite Today selection selects one eligible story from the same-source scenario. Independent knowledge tests retain real foreground dwell and local history, without claiming actual reading.',
    'The translation phase is an isolated page importing unchanged compiled public modules with enabled:true only in its test constructor and synthetic responses. Public activation, provider access, linguistic accuracy, private storage and hosted translation availability are not claimed.',
    'Programmatic layout metrics and screenshots do not replace manual visual review.']};
  writeFileSync(join(outputDir,'report.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});
  console.log('DLKT_UI_BROWSER_QA '+JSON.stringify(result));
 }finally{
  try{ws?.close();}catch{}
  if(browser&&browser.exitCode===null){
   try{
    await Promise.race([
     new Promise(resolve=>{browser.once('exit',resolve);browser.kill('SIGTERM');}),
     pause(1500).then(()=>{if(browser.exitCode===null)browser.kill('SIGKILL');}),
    ]);
   }catch{/* Process termination must not hide the measured browser result. */}
  }
  await new Promise(resolve=>server.close(resolve));
  // Chrome writes asynchronous profile files after SIGTERM. Retry transient
  // ENOTEMPTY/EBUSY rather than turning a successful UI audit into a false fail.
  try{
   rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }catch(error){
   // Only this ephemeral, blank Chrome profile can remain; GitHub's disposable
   // runner removes it after the job. Never mask a different cleanup failure.
   if(!['ENOTEMPTY','EBUSY'].includes(error?.code))throw error;
   console.warn('DLKT_UI_EPHEMERAL_BROWSER_PROFILE_CLEANUP_DEFERRED');
  }
 }
}
await run();

