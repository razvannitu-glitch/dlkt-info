import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {EDITORIAL_TRANSLATION_ROUTE,editorialTranslationFailure} from '../source/public/editorial-translation-contracts.js';
import {NEWSROOM_MAX_BYTES,newsroomRevisionPayload,parseNewsroomReadings} from '../source/public/newsroom-readings.js';
import {LOCALES} from '../source/public/i18n-locale.js';
import {editorialTranslationMessages} from '../source/public/i18n-editorial-translation-messages.js';

const ORIGIN = 'https://www.dlkt.info';
const HOST = '127.0.0.1';
const MAX_WAIT_MS = 18_000;
const MAX_RECOVERY_WAIT_MS = 54_000;
const RECOVERY_RENDER_ALLOWANCE_MS = MAX_WAIT_MS-12_000;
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

/** Keep verified update disclosures separate from the immutable original-date projection. */
export function defaultReadingDateEvidence(node){
 const rows=new Map([...node.querySelectorAll('[data-news-updates] [data-update-source-id]')].map(row=>[row,{
  id:row.dataset.updateSourceId,epoch:row.dataset.updateEpoch,url:row.querySelector('a.news-story-source-link[href]')?.href??null,
  published:[],checked:[]}]));
 const dates=[];
 for(const time of node.querySelectorAll('time')){
  const update=rows.get(time.closest('[data-update-source-id]'));
  if(update)(time.hasAttribute('data-update-checked')?update.checked:update.published).push(time.dateTime);
  else dates.push(time.dateTime);
 }
 return {dates,updates:[...rows.values()]};
}

/** Publisher-language citations have their own source-bound contract. They
 * must not replace an original or silently authorize another original URL. */
export function defaultReadingLinkEvidence(node){
 const links=[...node.querySelectorAll('a.source-link[href],a.news-story-source-link[href]')]
  .filter(link=>!link.closest('[data-news-updates],.local-card details.evidence'));
 const publisher=link=>link.dataset.publisherReadingSource==='true';
 return {urls:[...new Set(links.filter(link=>!publisher(link)).map(link=>link.href))],
  publisherReadingLinks:{active:node.dataset.readingFields==='publisher',urls:[...new Set(links.filter(publisher).map(link=>link.href))]}};
}

function browserProbe(readingDates,readingLinks,readingRecovery) {
  const get=id=>document.getElementById(id);
  const visible=n=>Boolean(n)&&!n.hidden&&getComputedStyle(n).display!=='none'
    &&n.getBoundingClientRect().width>0;
  const cards=[...document.querySelectorAll('#discovery-cards article')],root=get('discovery-cards');
  const stream=cards.filter(node=>node.hasAttribute('data-news-stream-key')&&!node.hasAttribute('data-knowledge-id'));
  const dateEvidence=stream.map(readingDates);
  let newsBefore=0;
  const discoveries=[];
  for(const card of cards){
    if(card.hasAttribute('data-knowledge-id')){
      const source=card.querySelector('a.knowledge-source'),explanation=card.querySelector('.knowledge-explanation');
      discoveries.push({id:card.dataset.knowledgeId,afterNews:newsBefore,format:card.dataset.knowledgeFormat,
        title:card.querySelector('h3')?.textContent,language:card.lang,explanation:explanation?.textContent,source:source?.href,
        visible:visible(card)&&visible(source)&&visible(explanation),
        label:card.querySelector('.knowledge-category-tag')?.textContent,part:card.dataset.editionPart});
    }else if(card.hasAttribute('data-news-stream-key'))newsBefore++;
  }
  const more=get('home-more-button');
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
    locale:document.documentElement?.lang??null,selection:root?.dataset.newsSelection,filter:root?.dataset.newsSelection==='browse'&&get('home-news-category')?.value==='complete'?'all':get('home-news-category')?.value,
    sourceScope:root?.dataset.sourceScope,period:get('home-news-period')?.value,scroll:scrollY,
    more:Boolean(more),restart:Boolean(document.querySelector('[data-news-restart]')),
    discoveries,extraDiscoveries:document.querySelectorAll('#home-local-extras article[data-knowledge-id]').length,
    updates:stream.flatMap((node,index)=>dateEvidence[index].updates.map(update=>({...update,key:node.dataset.newsStreamKey}))),
    stream:stream.map((node,index)=>({key:node.dataset.newsStreamKey,id:node.dataset.cardId??node.dataset.homeLocalId??node.dataset.localId,domStory:node.dataset.storyKey??node.dataset.newsStreamKey,
      category:node.dataset.newsCategory,title:node.querySelector('h3')?.textContent,
      dates:dateEvidence[index].dates,
      ...readingLinks(node)})),
    editionState:get('discovery-cards')?.dataset.editionState??null,
    busy:get('discovery-cards')?.getAttribute('aria-busy')??null,
    loadingState:get('discovery')?.dataset.loading??null,
    recovery:readingRecovery(root?.dataset.newsRecovery),
    skipTarget:Boolean(get('briefing')),
    title:document.title==='DLKT INFO — Daily Life. Key Things.',
  };
}
const PROBE='('+browserProbe.toString()+')('+defaultReadingDateEvidence.toString()+','+defaultReadingLinkEvidence.toString()+','+readDefaultRecoveryWitness.toString()+')';
async function waitForEdition(call,traffic=null,batch=null){
  let deadline={at:Date.now()+MAX_WAIT_MS,recovery:null};
  let last;
  while(Date.now()<deadline.at){
    last=await evaluate(call,PROBE);
    if(traffic){await traffic.settle();deadline=defaultRecoveryDeadline(deadline,traffic.entries(batch),last.recovery,true);}
    if(last.ready==='complete'&&last.cards>0&&last.sourceLinks>0&&last.busy==='false')break;
    await pause(300);
  }
  return last;
}

/** Scroll offsets are document coordinates, not reading coordinates. A native
 * stroke may move through a retained visible original while content above it
 * shrinks. Gesture progress is separate from the required continuation request
 * and sentinel checks at the end of the action. */
export function nativeGestureProgress(start,end,continuationObserved=false,requestedStroke=null){
 if(!start||!end||start.reset!==false||end.reset!==false||!Number.isFinite(start.scroll)||!Number.isFinite(end.scroll))return null;
 if(end.scroll>start.scroll+1)return 'document';
 if(!Number.isSafeInteger(start.trusted)||start.trusted<0||!Number.isSafeInteger(end.trusted)
  ||end.trusted<=start.trusted||!Number.isSafeInteger(start.positiveScrolls)||start.positiveScrolls<0||!Number.isSafeInteger(end.positiveScrolls)
  ||end.positiveScrolls<=start.positiveScrolls)return null;
 // A control return still needs the expected request and proximity, followed
 // by the unchanged exact-response/duplicate-only proof after the action.
 if(continuationObserved===true&&end.near===true&&defaultControlRecoveryProgress(start,end,continuationObserved))return 'control-recovered';
 const a=start.anchor,b=end.anchor;
 if(a?.scope!=='visible'||b?.scope!=='visible'||start.visible!==true||end.visible!==true
  ||!Number.isFinite(start.height)||start.height<=0||end.height!==start.height
  ||!Number.isFinite(start.width)||start.width<=0||end.width!==start.width
  ||!Number.isFinite(requestedStroke)||requestedStroke<=1||requestedStroke>start.height)return null;
 if(a.sameNode!==true||b.sameNode!==true||typeof a.key!=='string'||!a.key||a.key!==b.key)return null;
 const origin=a.before,initial=a.after,prior=b.before,after=b.after;
 if(!origin||!initial||!prior||!after)return null;
 if(![origin.top,origin.bottom,origin.scroll,origin.documentY,initial.top,initial.bottom,initial.scroll,initial.documentY,
  prior.top,prior.bottom,prior.scroll,prior.documentY,after.top,after.bottom,after.scroll,after.documentY].every(Number.isFinite))return null;
 // The current start measurement must attest the mark, not a retained earlier rectangle.
 if(initial.top>=start.height||initial.bottom<=0||initial.bottom<=initial.top
  ||Math.abs(initial.scroll-start.scroll)>1||Math.abs(initial.documentY-initial.top-initial.scroll)>1
  ||['top','bottom','scroll','documentY'].some(field=>Math.abs(initial[field]-origin[field])>1))return null;
 // The exact marked original must intersect the viewport before the gesture.
 if(origin.top>=start.height||origin.bottom<=0||origin.bottom<=origin.top||after.bottom<=after.top)return null;
 if(origin.top!==prior.top||origin.bottom!==prior.bottom||origin.scroll!==prior.scroll||origin.documentY!==prior.documentY||Math.abs(origin.scroll-start.scroll)>1
  ||Math.abs(after.scroll-end.scroll)>1||Math.abs(origin.documentY-origin.top-origin.scroll)>1
  ||Math.abs(after.documentY-after.top-after.scroll)>1)return null;
 const forward=origin.top-after.top,contraction=origin.documentY-after.documentY;
 // A small real stroke cannot justify unrelated large movement or collapse.
 if(forward<=1||forward>requestedStroke+1||contraction<=1||contraction>start.height)return null;
 return 'anchor-compensated';
}

// A longer, still overlapping native touch stroke reduces observer overhead within the existing job budget.
export function defaultScrollStride(height,mobile){
 assert.ok(Number.isFinite(height)&&height>0,'LIVE_DEFAULT_VIEWPORT_HEIGHT');
 return Math.floor(height*(mobile?.60:.45));
}
export function defaultScrollGeometry(doc,scroll,height){
 const news=[...doc.querySelectorAll('#discovery-cards [data-news-stream-key]:not([data-knowledge-id])')];
 const knowledge=[...doc.querySelectorAll('#discovery-cards [data-knowledge-id]')];
 const measure=node=>{
  if(!node||!node.isConnected)return null;
  const rect=node.getBoundingClientRect();
  return {key:node.dataset.newsStreamKey??node.dataset.knowledgeId??node.id??null,top:rect.top,bottom:rect.bottom,documentTop:rect.top+scroll,documentBottom:rect.bottom+scroll};
 };
 const visible=rect=>rect!==null&&rect.top<height&&rect.bottom>0&&rect.bottom>rect.top;
 return {scroll,height,newsCount:news.length,knowledgeCount:knowledge.length,
  visibleNews:news.map(measure).find(visible)??null,visibleKnowledge:knowledge.map(measure).filter(visible).slice(0,6),
  tailNews:news.slice(-3).map(measure),tailKnowledge:knowledge.slice(-3).map(measure),
  controls:measure(doc.getElementById('home-more-controls')),sentinel:measure(doc.getElementById('home-more-button'))};
}

/** Choose a real original at the actual continuation boundary, never a fabricated visible card.
 * A blank or knowledge-only viewport away from this boundary cannot establish an anchor. */
export function defaultReadingAnchor(retained,height,sentinel){
 if(!Number.isFinite(height)||height<=0)return null;
 let boundary=null,bottom=-Infinity,allBefore=true;
 for(const node of retained){
  if(!node.isConnected)continue;
  const key=node.dataset.newsStreamKey,rect=node.getBoundingClientRect();
  if(typeof key!=='string'||!key||!Number.isFinite(rect.top)||!Number.isFinite(rect.bottom)||rect.bottom<=rect.top)return null;
  if(rect.top<height&&rect.bottom>0)return {node,scope:'visible'};
  if(rect.bottom>0)allBefore=false;
  if(rect.bottom<=0&&rect.bottom>=-height&&rect.bottom>bottom){boundary=node;bottom=rect.bottom;}
 }
 if(!allBefore||!boundary||!sentinel?.isConnected)return null;
 const rect=sentinel.getBoundingClientRect();
 if(!Number.isFinite(rect.top)||!Number.isFinite(rect.bottom)||rect.bottom<=rect.top||rect.top>height+600||rect.bottom< -600)return null;
 return {node:boundary,scope:'continuation-boundary'};
}

/** A new mobile suffix must not end completely above the reader after the response. */
export function defaultMobileTailReachable(geometry){
 const tail=geometry?.tailNews?.at(-1);
 return Boolean(tail&&typeof tail.key==='string'&&tail.key&&Number.isFinite(tail.top)&&Number.isFinite(tail.bottom)&&tail.bottom>tail.top&&tail.bottom>0);
}

// Capture the real DOM boundary only on a trusted forward-scroll event, once per stroke.
export function captureDefaultControlRecovery(doc,scroll,height,trusted,positiveScrolls){
 if(!Number.isFinite(scroll)||scroll<=1||!Number.isFinite(height)||height<=0
  ||!Number.isSafeInteger(trusted)||trusted<=0||!Number.isSafeInteger(positiveScrolls)||positiveScrolls<=0)return null;
 const root=doc.getElementById('discovery-cards'),control=doc.getElementById('home-more-controls');
 if(!root?.isConnected||!control?.isConnected||control.hidden||root.dataset.newsMasonry==='true')return null;
 const rect=control.getBoundingClientRect();
 if(!Number.isFinite(rect.top)||!Number.isFinite(rect.bottom)||rect.bottom<=rect.top||rect.bottom>=0)return null;
 // Expensive card geometry is read only after the actual control is above the
 // viewport; a completed witness is never rescanned during this stroke.
 const news=[...root.querySelectorAll('[data-news-stream-key]:not([data-knowledge-id])')];
 const knowledge=[...root.querySelectorAll('[data-knowledge-id]')];
 if(news.length===0)return null;
 for(const node of [...news,...knowledge]){
  if(!node.isConnected)return null;
  const box=node.getBoundingClientRect();
  if(!Number.isFinite(box.top)||!Number.isFinite(box.bottom)||box.bottom<=box.top||box.bottom>0)return null;
 }
 return {root,control,before:{scroll,height,trusted,positiveScrolls,newsCount:news.length,knowledgeCount:knowledge.length,allReadingAbove:true,
  controlTop:rect.top,controlBottom:rect.bottom,controlDocumentTop:rect.top+scroll,controlDocumentBottom:rect.bottom+scroll}};
}

// Fresh DOM projection of a retained witness. Safe to use after finish(),
// because the actual root/control references remain until release().
export function readDefaultControlRecovery(witness,doc,scroll,height){
 if(!witness)return null;
 const {root,control,before}=witness;
 const sameRoot=root.isConnected&&root===doc.getElementById('discovery-cards');
 const sameControl=control.isConnected&&control===doc.getElementById('home-more-controls');
 const rect=sameControl?control.getBoundingClientRect():null;
 const sentinel=doc.getElementById('home-more-button');
 const button=sentinel?.isConnected&&sameControl&&control.contains(sentinel)?sentinel:null;
 const box=button?.getBoundingClientRect();
 const finite=shape=>shape&&[shape.top,shape.bottom].every(Number.isFinite)&&shape.bottom>shape.top;
 return {sameRoot,sameControl,before,
  after:{scroll,height,controlTop:rect?.top??null,controlBottom:rect?.bottom??null,
   controlDocumentTop:rect?rect.top+scroll:null,controlDocumentBottom:rect?rect.bottom+scroll:null,
   controlVisible:Boolean(finite(rect)&&!control.hidden&&rect.top>=-1&&rect.bottom<=height+1),
   sentinelVisible:Boolean(finite(box)&&!button.hidden&&box.top>=-1&&box.bottom<=height+1),
   sentinelEnabled:Boolean(button&&button.disabled===false)}};
}

// A provisional native gesture mode. The caller must additionally prove
// the existing complete signed chain, identical original/knowledge prefix,
// duplicateOnly=true and a still accessible real control after the response.
export function defaultControlRecoveryProgress(start,end,continuationObserved=false){
 if(!start||!end||continuationObserved!==true||start.reset!==false||end.reset!==false||end.near!==true
  ||!Number.isFinite(start.scroll)||!Number.isFinite(end.scroll)||end.scroll>start.scroll+1
  ||!Number.isFinite(start.height)||start.height<=0||end.height!==start.height
  ||![start.trusted,end.trusted,start.positiveScrolls,end.positiveScrolls].every(Number.isSafeInteger)
  ||end.trusted<=start.trusted||end.positiveScrolls<=start.positiveScrolls)return false;
 const proof=end.controlRecovery,a=proof?.before,b=proof?.after;
 if(proof?.sameRoot!==true||proof?.sameControl!==true||a?.allReadingAbove!==true
  ||!a||!b||a.height!==start.height||b.height!==end.height
  ||![a.scroll,a.controlTop,a.controlBottom,a.controlDocumentTop,a.controlDocumentBottom,
    b.scroll,b.controlTop,b.controlBottom,b.controlDocumentTop,b.controlDocumentBottom].every(Number.isFinite)
  ||!Number.isSafeInteger(a.newsCount)||a.newsCount<1||!Number.isSafeInteger(a.knowledgeCount)||a.knowledgeCount<0
  ||!Number.isSafeInteger(a.trusted)||a.trusted<=start.trusted||a.trusted>end.trusted
  ||!Number.isSafeInteger(a.positiveScrolls)||a.positiveScrolls<=start.positiveScrolls||a.positiveScrolls>end.positiveScrolls
  ||a.scroll<=start.scroll+1||a.scroll>start.scroll+2*start.height||a.scroll<=end.scroll+1
  ||a.controlBottom>=0||a.controlBottom<=a.controlTop
  ||b.controlVisible!==true||b.sentinelVisible!==true||b.sentinelEnabled!==true
  ||b.controlBottom<=b.controlTop||Math.abs(b.scroll-end.scroll)>1)return false;
 // Do not mistake unrelated layout collapse for a deliberate return to the
 // very same control. Existing anchor-compensation evidence handles that case.
 for(const point of [a,b]){
  if(Math.abs(point.controlDocumentTop-point.controlTop-point.scroll)>1
   ||Math.abs(point.controlDocumentBottom-point.controlBottom-point.scroll)>1)return false;
 }
 if(Math.abs(a.controlDocumentTop-b.controlDocumentTop)>1||Math.abs(a.controlDocumentBottom-b.controlDocumentBottom)>1)return false;
 const first=start.anchor,last=end.anchor;
 if(first?.sameNode!==true||last?.sameNode!==true||typeof first.key!=='string'||!first.key||last.key!==first.key)return false;
 const origin=first.before,mark=last.before,after=last.after;
 if(!origin||!mark||!after||![origin.top,origin.scroll,origin.documentY,mark.top,mark.scroll,mark.documentY,after.top,after.scroll,after.documentY].every(Number.isFinite))return false;
 if(origin.top!==mark.top||origin.scroll!==mark.scroll||origin.documentY!==mark.documentY
  ||Math.abs(origin.scroll-start.scroll)>1||Math.abs(after.scroll-end.scroll)>1
  ||Math.abs(origin.documentY-origin.top-origin.scroll)>1||Math.abs(after.documentY-after.top-after.scroll)>1)return false;
 return true;
}

// Apply only after defaultContinuationChain and existing state/prefix/cadence
// assertions. Use current release() proof and geometry, never just the earlier
// gesture snapshot. Volume remains the number of unique actual DOM news cards.
export function defaultControlRecoverySettled(proof,geometry,duplicateOnly,prior){
 const before=proof?.before,after=proof?.after;
 return Boolean(duplicateOnly===true&&proof?.sameRoot===true&&proof?.sameControl===true
  &&before?.allReadingAbove===true&&after?.controlVisible===true&&after?.sentinelVisible===true&&after?.sentinelEnabled===true
  &&before.newsCount===prior.stream.length&&geometry?.newsCount===before.newsCount
  &&before.knowledgeCount===prior.discoveries.length&&geometry?.knowledgeCount===before.knowledgeCount
  &&Number.isFinite(after.scroll)&&Math.abs(geometry.scroll-after.scroll)<=1
  &&Number.isFinite(before.controlDocumentTop)&&Number.isFinite(after.controlDocumentTop)
  &&Number.isFinite(before.controlDocumentBottom)&&Number.isFinite(after.controlDocumentBottom)
  &&Math.abs(before.controlDocumentTop-after.controlDocumentTop)<=1
  &&Math.abs(before.controlDocumentBottom-after.controlDocumentBottom)<=1);
}

/** Real CDP reader input; observes intent and proximity without calling application pagination. */
async function scrollDefaultSentinel(call,view,hasRequest,diagnostics){
 const read=()=>evaluate(call,'window.__dlktDefaultScrollTrace.read()');
 const before=await evaluate(call,`(()=>{
  const sentinel=document.querySelector('#home-more-button');if(!sentinel)throw Error('DLKT_DEFAULT_SENTINEL_MISSING');
  if(window.__dlktDefaultScrollTrace)throw Error('DLKT_DEFAULT_SCROLL_TRACE_ACTIVE');
  let trusted=0,wheel=0,touch=0,positiveScrolls=0,highest=scrollY,lastTop=scrollY,lastScrollAt=performance.now(),reset=false,near=false,manualRefreshes=0,replacements=0,watched=sentinel,anchor=null,controlWitness=null;
  const measureGeometry=${defaultScrollGeometry.toString()},pickAnchor=${defaultReadingAnchor.toString()},geometry=()=>measureGeometry(document,scrollY,innerHeight),largeScrollEvents=[];
  const captureControl=${captureDefaultControlRecovery.toString()},readControl=${readDefaultControlRecovery.toString()};
  const retained=[...document.querySelectorAll('#discovery-cards [data-news-stream-key]:not([data-knowledge-id])')];
  const observe=event=>{
   if(event.type==='click'&&event.target instanceof Element&&event.target.closest('#discovery-refresh,[data-news-restart],[data-news-reset]'))manualRefreshes++;
   if(event.isTrusted&&(event.type==='wheel'||event.type==='touchmove')){
    const current=document.querySelector('#home-more-button'),rect=current?.getBoundingClientRect();
    if(rect&&rect.top<=innerHeight+600&&rect.bottom>=-600&&rect.right>0&&rect.left<innerWidth)near=true;
   }
   if(event.isTrusted&&event.type==='wheel'){trusted++;wheel++;}
   if(event.isTrusted&&event.type==='touchmove'){trusted++;touch++;}
   if(event.type==='scroll'){
    lastScrollAt=performance.now();
    if(scrollY>lastTop+1){positiveScrolls++;if(!controlWitness&&trusted>0)controlWitness=captureControl(document,scrollY,innerHeight,trusted,positiveScrolls);}
    if(Math.abs(scrollY-lastTop)>innerHeight){largeScrollEvents.push({at:Date.now(),from:lastTop,to:scrollY,height:innerHeight});largeScrollEvents.sort((a,b)=>Math.abs(b.to-b.from)-Math.abs(a.to-a.from));if(largeScrollEvents.length>8)largeScrollEvents.pop();}
    highest=Math.max(highest,scrollY);if(trusted>0&&highest>10&&scrollY<1)reset=true;lastTop=scrollY;
   }
  };
  for(const name of ['wheel','touchmove','scroll','click'])window.addEventListener(name,observe,{capture:true,passive:true});
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.target===watched&&entry.target===document.querySelector('#home-more-button')&&entry.target.isConnected&&entry.isIntersecting))near=true;
  },{rootMargin:'600px 0px'});
  observer.observe(watched);
  const follow=()=>{const current=document.querySelector('#home-more-button');if(current===watched)return;
   if(watched)observer.unobserve(watched);watched=current;replacements++;if(watched)observer.observe(watched);};
  const mutations=new MutationObserver(follow);mutations.observe(document.querySelector('#home-more-controls'),{childList:true,subtree:true});
  const state=()=>{
   const current=document.querySelector('#home-more-button');
   const anchorRect=anchor?.node.getBoundingClientRect();
   return {at:Date.now(),scroll:scrollY,width:innerWidth,height:innerHeight,maxScroll:document.documentElement.scrollHeight-innerHeight,
    sentinelTop:sentinel.isConnected?sentinel.getBoundingClientRect().top:null,sentinelConnected:sentinel.isConnected,sentinelIsCurrent:sentinel===current,
    currentSentinel:current?{top:current.getBoundingClientRect().top,bottom:current.getBoundingClientRect().bottom,
     disabled:current instanceof HTMLButtonElement?current.disabled:null,text:current.textContent?.trim().slice(0,160)??''}:null,
    visible:document.visibilityState==='visible',trusted,wheel,touch,positiveScrolls,highest,reset,near,manualRefreshes,replacements,scrollQuietMs:Math.max(0,performance.now()-lastScrollAt),
    controlRecovery:readControl(controlWitness,document,scrollY,innerHeight),
    anchor:anchor?{key:anchor.key,scope:anchor.scope,before:anchor.before,sameNode:anchor.node.isConnected&&anchor.node.dataset.newsStreamKey===anchor.key&&document.getElementById('discovery-cards').contains(anchor.node),
     after:{top:anchorRect.top,bottom:anchorRect.bottom,scroll:scrollY,documentY:anchorRect.top+scrollY}}:null};
  };
  window.__dlktDefaultScrollTrace={read(){follow();return state();},geometry,mark(){
    follow();controlWitness=null;anchor=null;const selected=pickAnchor(retained,innerHeight,document.querySelector('#home-more-button'));
   if(selected){const {node,scope}=selected,rect=node.getBoundingClientRect(),top=rect.top;anchor={node,scope,key:node.dataset.newsStreamKey,before:{top,bottom:rect.bottom,scroll:scrollY,documentY:top+scrollY}};}
   return {...state(),geometry:geometry()};
  },finish(){
   follow();mutations.disconnect();observer.disconnect();for(const name of ['wheel','touchmove','scroll','click'])window.removeEventListener(name,observe,true);
   return {...state(),geometry:geometry(),largeScrollEvents};
  },release(){try{const current=state();return {anchor:current.anchor,controlRecovery:current.controlRecovery,geometry:geometry()};}finally{delete window.__dlktDefaultScrollTrace;}}};
  return state();
 })()`);
 const strokes=[],compensatedStrokes=[];let compensatedStrokeCount=0,trace=null,lastMark=null;
 diagnostics.before=before;
 try{
  assert.equal(before.visible,true,'the scrolling reader is actually visible');
  assert.equal(await hasRequest(),false,'the expected continuation starts only after the observed reader input');
  assert.ok(before.sentinelTop!==null);
  const stride=defaultScrollStride(before.height,view.mobile),distance=Math.max(0,before.sentinelTop-before.height-500);
  const limit=Math.ceil((distance+before.height)/stride)+3,deadline=Date.now()+60_000;
  diagnostics.stride=stride;diagnostics.gestureLimit=limit;
  assert.ok(stride>32&&limit<=128,'the physical reading journey has a finite gesture budget');
  await evaluate(call,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  for(let stroke=0;stroke<limit;stroke++){
   if(await hasRequest())break;
   assert.ok(Date.now()<deadline,'the physical reading journey stays within its time budget');
   const start=await evaluate(call,'window.__dlktDefaultScrollTrace.mark()'),x=Math.round(start.width/2),y=Math.round(start.height*.75);
   lastMark=start;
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
   let end=null,progress=null;
   for(let attempt=0;attempt<20;attempt++){
    end=await read();
    assert.equal(end.reset,false,'a page-top reset cannot be compensated by more scrolling');
    progress=nativeGestureProgress(start,end,end.scroll<=start.scroll+1&&await hasRequest(),stride);
    if(progress)break;
    await pause(50);
   }
   const strokeEvidence={requested:stride,before:start.scroll,after:end?.scroll,progress};
   if(!progress||progress==='anchor-compensated'){
    const witness=mark=>mark?{scroll:mark.scroll,height:mark.height,width:mark.width,visible:mark.visible,reset:mark.reset,near:mark.near,
     trusted:mark.trusted,positiveScrolls:mark.positiveScrolls,anchor:mark.anchor}:null;
    strokeEvidence.start=witness(start);strokeEvidence.end=witness(end);
   }
   if(progress==='anchor-compensated'){
    compensatedStrokeCount++;if(compensatedStrokes.length===8)compensatedStrokes.shift();compensatedStrokes.push(strokeEvidence);
   }
   if(!start.geometry.visibleNews||end&&Math.abs(end.scroll-start.scroll)>start.height){
    strokeEvidence.geometryBefore=start.geometry;
    strokeEvidence.geometryAfter=await evaluate(call,'window.__dlktDefaultScrollTrace.geometry()');
   }
   strokes.push(strokeEvidence);
   assert.ok(end&&progress,'every trusted gesture must advance the reading: '+JSON.stringify(strokes.slice(-6)));
   assert.equal(end.reset,false,'trusted reading must not be reset to the page top');
   await pause(50);
  }
  for(let attempt=0;attempt<40&&!await hasRequest();attempt++)await pause(50);
  assert.equal(await hasRequest(),true,'trusted scrolling near the sentinel starts the actual continuation request');
  let settledTop=null,stable=0,settled=false;
  for(let attempt=0;attempt<40;attempt++){
   const current=await read();assert.equal(current.reset,false,'natural scroll settling cannot conceal a page-top reset');
   if(current.scroll===settledTop)stable++;else{settledTop=current.scroll;stable=1;}
   // Position samples may precede delivery of the last native scroll event.
   // Require actual event quiet as well, within the existing observation budget.
   if(stable>=3&&current.scrollQuietMs>=150){settled=true;break;}await pause(50);
  }
  assert.equal(settled,true,'native scrolling settles naturally before the visible reading anchor is measured');
 }finally{
  try{trace=await evaluate(call,'window.__dlktDefaultScrollTrace?.finish()??null');}
  finally{Object.assign(diagnostics,{gestures:strokes.length,first:strokes[0]??null,last:strokes.at(-1)??null,lastStrokes:strokes.slice(-6),compensatedStrokeCount,compensatedStrokes,omittedCompensatedStrokes:compensatedStrokeCount-compensatedStrokes.length,final:trace});}
 }
 const lateControlRecovery=Boolean(trace&&lastMark&&trace.scroll<=before.scroll+1&&defaultControlRecoveryProgress(lastMark,trace,await hasRequest()));
 const controlRecoveryRequired=lateControlRecovery||strokes.some(stroke=>stroke.progress==='control-recovered');
 assert.ok(trace&&trace.trusted>0&&trace.positiveScrolls>0
  &&(trace.scroll>before.scroll+1||controlRecoveryRequired||strokes.some(stroke=>stroke.progress==='anchor-compensated')),'actual trusted input produced positive reader scrolling');
 assert.equal(trace.near,true,'the actual continuation sentinel entered the observer margin');
 assert.equal(trace.reset,false);
 assert.equal(trace.manualRefreshes,0,'scroll continuation must not be initiated by refresh or reset clicks');
 assert.ok(trace.anchor?.sameNode,'the visible or bounded continuation-boundary original anchor keeps its actual DOM node and identity');
 if(view.mobile)assert.ok(trace.touch>0);else assert.ok(trace.wheel>0);
 return {input:view.mobile?'touch':'wheel',gestures:strokes.length,first:strokes[0],last:strokes.at(-1),
  compensatedStrokeCount,compensatedStrokes,omittedCompensatedStrokes:compensatedStrokeCount-compensatedStrokes.length,
  before:before.scroll,after:trace.scroll,trustedInputs:trace.trusted,positiveScrollEvents:trace.positiveScrolls,sentinelNear:true,reset:false,
  sentinelReplacements:trace.replacements,anchor:trace.anchor,controlRecoveryRequired,controlRecoveryTiming:controlRecoveryRequired?(lateControlRecovery?'settling':'stroke'):null,
  anchorGeometry:controlRecoveryRequired?'NATIVE_SCROLL_AND_PROVISIONAL_CONTROL_RECOVERY':'NATIVE_SCROLL_AND_PROVED_ANCHOR_COMPENSATION'};
}

/** Project the exact display identity from a validated page and the contracts
 * of the deployed release. The ranked original remains the owner of the
 * event and its citation identity; the selected native report supplies the
 * visible card ID. Never accept arbitrary alternative originals. */
export function observedStoryProjection(item,page,contract){
 const identity=contract.newsSelectionIdentity(item,item.story?.key??item.key);
 assert.ok(identity,'LIVE_BROWSE_IDENTITY_MISSING');
 const originals=[{kind:item.kind,card:item.card},...(item.story?.related??[])];
 const selected=contract.eventReadingOriginal(item,page.language,page.countryCode);
 assert.ok(originals.some(source=>source.kind===selected.kind&&source.card===selected.card),'LIVE_BROWSE_READING_ORIGINAL_UNBOUND');
 let publisherReading=null;
 if(item.publisherReading!==undefined){
  const reading=item.publisherReading,documentId=contract.commissionDocumentId?.(item.card.sourceUrl,'en');
  assert.ok(item.kind==='global'&&!item.story&&reading&&reading.locale===page.language
   &&reading.originalId===item.card.id&&reading.originalRevision===item.card.contentHash
   &&contract.commissionReadingLocale?.(reading.locale)&&documentId
   &&contract.commissionDocumentId?.(reading.url,reading.locale)===documentId,'LIVE_BROWSE_PUBLISHER_READING_UNBOUND');
  publisherReading={locale:reading.locale,url:reading.url,originalId:reading.originalId,originalRevision:reading.originalRevision};
 }
 return {key:item.key,id:selected.card.id,rankedId:item.card.id,apiStory:identity.story,selectionIdentity:identity,
  domStory:item.story?.key??(selected.kind==='global'?'article:'+selected.card.identity:item.key),
  category:contract.newsPresentationCategory(item,page.filter)??'other',
  urls:[...new Set(originals.map(source=>source.card.sourceUrl))],publisherReading,
  sourceReceipts:originals.map(({kind,card})=>({id:card.id,epoch:page.epoch,
   url:card.sourceUrl,published:kind==='global'?card.date:card.news?.publishedAt,checked:kind==='global'?card.observedAt:card.checkedAt}))};
}

const sameObservedLinks=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
function samePublisherLinks(card,item){
 const shown=card.publisherReadingLinks??{active:false,urls:[]};
 if(typeof shown.active!=='boolean'||!Array.isArray(shown.urls))return false;
 if(!shown.active)return shown.urls.length===0;
 const reading=item.publisherReading;
 return Boolean(reading&&reading.originalId===item.rankedId&&typeof reading.originalRevision==='string'
  &&shown.urls.length===1&&shown.urls[0]===reading.url);
}
/** Require one exact previously observed projection, not a combination of
 * fields from different responses. Retained cards may refer to an earlier
 * edition; this does not relax source links, identity or category. */
export function observedStoryMatch(card,known,retained=false){
 const candidates=known.filter(value=>value.key===card.key);
 const matches=value=>value.id===card.id&&value.domStory===card.domStory&&value.category===card.category;
 const item=retained?candidates.find(value=>matches(value)&&sameObservedLinks(value.urls,card.urls)&&samePublisherLinks(card,value)):candidates[0];
 if(item&&matches(item)&&sameObservedLinks(item.urls,card.urls)&&samePublisherLinks(card,item))return {item,mismatch:null,code:null};
 // Bounded URL hashes identify a wrong citation without retaining publisher prose or cursors.
 const safeId=value=>typeof value==='string'&&/^[a-zA-Z0-9:_-]{1,320}$/u.test(value)?value:null;
 const linkHashes=values=>Array.isArray(values)?values.slice(0,8).map(value=>typeof value==='string'&&value.length<=3000?createHash('sha256').update(value).digest('hex'):null):[];
 const mismatch={key:safeId(card.key),observedCount:candidates.length,displayedId:safeId(card.id),displayedCategory:safeId(card.category),
  displayedStoryKind:typeof card.domStory==='string'&&card.domStory.startsWith('story:')?'group':'original',
  displayedLinks:card.urls.length,displayedUrlSha256:linkHashes(card.urls),omittedDisplayedUrls:Math.max(0,card.urls.length-8),
  publisherReadingLinks:{active:card.publisherReadingLinks?.active??false,count:card.publisherReadingLinks?.urls?.length??0,
   urlSha256:linkHashes(card.publisherReadingLinks?.urls),omitted:Math.max(0,(card.publisherReadingLinks?.urls?.length??0)-8)},
  candidates:candidates.slice(0,4).map(value=>({
   id:safeId(value.id),rankedId:safeId(value.rankedId),category:safeId(value.category),
   links:value.urls.length,idMatches:value.id===card.id,storyMatches:value.domStory===card.domStory,
   categoryMatches:value.category===card.category,linksMatch:sameObservedLinks(value.urls,card.urls),
   originalUrlSha256:linkHashes(value.urls),omittedOriginalUrls:Math.max(0,value.urls.length-8),publisherLinksMatch:samePublisherLinks(card,value),
   publisherReading:value.publisherReading?{locale:safeId(value.publisherReading.locale),originalId:safeId(value.publisherReading.originalId),
    originalRevision:safeId(value.publisherReading.originalRevision),urlSha256:linkHashes([value.publisherReading.url])[0]}:null}))};
 const code=candidates.length===0?'LIVE_DEFAULT_UNKNOWN_STORY':
  candidates.some(matches)?candidates.some(value=>matches(value)&&sameObservedLinks(value.urls,card.urls))?'LIVE_DEFAULT_PUBLISHER_LINKS':'LIVE_DEFAULT_ORIGINAL_LINKS':'LIVE_DEFAULT_IDENTITY';
 return {item:null,mismatch,code};
}

function rejectedBrowsePageEvidence(page,completedAt,contract,city){
 const body=page&&typeof page==='object'&&!Array.isArray(page)?page:{};
 const time=value=>{const parsed=typeof value==='string'&&value.length<=40?Date.parse(value):NaN;return Number.isFinite(parsed)?parsed:null;};
 const generatedAt=time(body.generatedAt),startedAt=time(body.startedAt),deliveryExpiresAt=time(body.expiresAt),editionExpiresAt=time(body.editionExpiresAt);
 const expired=deliveryExpiresAt===null?null:completedAt>=deliveryExpiresAt;
 let validImmediatelyBeforeDeliveryExpiry=null;
 if(expired===true&&startedAt!==null&&deliveryExpiresAt>startedAt){
  try{validImmediatelyBeforeDeliveryExpiry=contract.validNewsPage(page,deliveryExpiresAt-1,city)===true;}catch{}
 }
 const probeAt=expired===true&&startedAt!==null&&deliveryExpiresAt>startedAt?deliveryExpiresAt-1:completedAt;
 let rejectedItemIndexes=null;
 if(Array.isArray(body.items)&&Number.isSafeInteger(contract.NEWS_SERVER_PAGE_SIZE)&&body.items.length<=contract.NEWS_SERVER_PAGE_SIZE&&typeof contract.validNewsPageItem==='function'){
  try{rejectedItemIndexes=body.items.flatMap((item,index)=>contract.validNewsPageItem(item,probeAt,city,body.geographicPackages!==undefined)?[]:[index]);}catch{}
 }
 // Diagnostic only. Neither a retrospective validation nor individual item validity can accept a rejected response.
 return {generatedAt,startedAt,deliveryExpiresAt,editionExpiresAt,positionLease:body.positionLease===true,expiredAtBodyCompletion:expired,
  validImmediatelyBeforeDeliveryExpiry,itemProbeAt:probeAt,itemCount:Array.isArray(body.items)?body.items.length:null,rejectedItemIndexes};
}

function browserRequestEventTime(wallTime,startedAt,eventAt){
 if(!Number.isFinite(wallTime)||!Number.isFinite(startedAt)||!Number.isFinite(eventAt)||eventAt<startedAt)return null;
 const mapped=Math.floor(wallTime*1000+(eventAt-startedAt)*1000);
 return Number.isSafeInteger(mapped)&&mapped>=0?mapped:null;
}

// Correlate a canceled or unsuccessful response with its server request log.
// Never retain arbitrary response headers, cookies, credentials or response text.
function browseResponseMetadata(headers){
 const entries=headers&&typeof headers==='object'&&!Array.isArray(headers)?Object.entries(headers):[];
 const one=name=>{const matches=entries.filter(([key])=>key.toLowerCase()===name);return matches.length===1?matches[0][1]:null;};
 const requestId=one('x-vercel-id'),retryAfter=one('retry-after');
 return {vercelRequestId:typeof requestId==='string'&&/^[A-Za-z0-9][A-Za-z0-9:_-]{0,255}$/u.test(requestId)?requestId:null,
  retryAfterSeconds:typeof retryAfter==='string'&&/^(0|[1-9][0-9]{0,4})$/u.test(retryAfter)&&Number(retryAfter)<=86400?Number(retryAfter):null};
}
/** Observe only requests the normal homepage makes; never request a publisher or add a browse API fetch. */
export function observeBrowseTraffic(ws,call,contract,validCity,captureReadingPage=false,maxNewsRequests=48,readResumption=()=>[]){
 assert.ok(maxNewsRequests===48||maxNewsRequests===144,'LIVE_BROWSE_REQUEST_BUDGET_INVALID');
 let batch=0,overBudget=false;const entries=[],byId=new Map(),pending=new Set(),cities=new Map();
 const listener=event=>{
  let payload;try{payload=JSON.parse(String(event.data));}catch{return;}
  const params=payload.params??{};
  if(payload.method==='Network.requestWillBeSent'){
   let url;try{url=new URL(params.request?.url);}catch{return;}
   if(url.origin!==ORIGIN||!['/api/news-page','/api/places'].includes(url.pathname))return;
   const kind=url.pathname==='/api/places'?'places':url.searchParams.get('view')==='readings'?'readings':'news';
   if(entries.filter(entry=>entry.kind===kind).length>=(kind==='places'?16:kind==='news'?maxNewsRequests:48)){overBudget=true;return;}
   const entry={batch,id:params.requestId,kind,method:params.request?.method??null,requestUrl:url.href,uniqueQuery:new Set(url.searchParams.keys()).size===[...url.searchParams.keys()].length,
    query:Object.fromEntries(url.searchParams),observedAt:Date.now(),
    dispatchedAt:Number.isFinite(params.wallTime)?Math.floor(params.wallTime*1000):null,responseAt:null,completedAt:null,failedAt:null,status:null,canceled:false,page:null,error:null};
   if(kind==='readings'){
    const keys=[...url.searchParams.keys()],prepared=url.searchParams.has('prepared');
    if(params.request.method!=='GET'||keys.length!==(prepared?3:2)||new Set(keys).size!==keys.length
      ||!keys.every(key=>['view','lang','prepared'].includes(key))||!url.searchParams.has('lang')
      ||prepared&&url.searchParams.get('prepared')!=='1')entry.error='LIVE_NEWSROOM_REQUEST_INVALID';
   }
   entries.push(entry);byId.set(params.requestId,{entry,wallTime:params.wallTime,timestamp:params.timestamp});return;
  }
  const request=byId.get(params.requestId);if(!request)return;
  const {entry,wallTime,timestamp}=request;
  const eventAt=browserRequestEventTime(wallTime,timestamp,params.timestamp);
  if(payload.method==='Network.responseReceived'){
   entry.responseAt=eventAt;entry.status=params.response?.status??null;entry.mime=params.response?.mimeType??null;
   entry.responseMetadata=browseResponseMetadata(params.response?.headers);
  }
  if(payload.method==='Network.loadingFailed'){entry.failedAt=eventAt;entry.canceled=Boolean(params.canceled);entry.error=entry.canceled?'canceled':'LIVE_BROWSE_TRANSPORT_FAILED';}
  if(payload.method==='Network.loadingFinished')entry.completedAt=eventAt;
  if(payload.method!=='Network.loadingFinished'||entry.status!==200&&!(entry.kind==='news'&&entry.status===503)||entry.error||entry.kind==='readings'&&!captureReadingPage)return;
  const job=(async()=>{
   try{
    if(entry.kind==='news'){
     // Map CDP's body-completion time to the same request's wall clock before any QA-side waits.
     assert.ok(entry.completedAt!==null,'LIVE_BROWSE_COMPLETION_TIME_INVALID');
    }
    assert.equal(entry.mime,'application/json','LIVE_BROWSE_CONTENT_TYPE');
    const limit=entry.status===503?1024:entry.kind==='places'?16_384:entry.kind==='readings'?NEWSROOM_MAX_BYTES:contract.NEWS_MAX_RESPONSE_BYTES;
    assert.ok(params.encodedDataLength<=limit+65_536,'LIVE_BROWSE_TRANSFER_LIMIT');
    const body=await call('Network.getResponseBody',{requestId:entry.id});
    assert.equal(typeof body.body,'string','LIVE_BROWSE_RESPONSE_MISSING');
    const bytes=Buffer.from(body.body,body.base64Encoded?'base64':'utf8');
    assert.ok(bytes.byteLength<=limit,'LIVE_BROWSE_RESPONSE_LIMIT');
    const page=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(entry.status===503){
     assert.ok(page!==null&&typeof page==='object'&&!Array.isArray(page)&&Object.keys(page).length===1&&page.error==='NEWS_CORPUS_UNAVAILABLE','LIVE_BROWSE_UNAVAILABLE_BODY_INVALID');
     entry.transientFailure='NEWS_CORPUS_UNAVAILABLE';return;
    }
    if(entry.kind==='readings'){
     const catalog=parseNewsroomReadings(page,entry.query.lang);
     assert.ok(catalog,'LIVE_NEWSROOM_CATALOG_INVALID');
     verifyNewsroomRevisions(catalog);
     entry.catalog=catalog;return;
    }
    if(entry.kind==='places'){
     assert.ok(page!==null&&typeof page==='object','LIVE_BROWSE_PLACES_INVALID');
     const observed=Array.isArray(page.cities)?page.cities:page.city===null?[]:[page.city];
     assert.ok(observed.length<=16,'LIVE_BROWSE_CITY_BUDGET');
     for(const city of observed){
      assert.ok(validCity(city),'LIVE_BROWSE_CITY_INVALID');
      if(Object.hasOwn(page,'city'))assert.equal(city.countryCode,page.countryCode,'LIVE_BROWSE_CITY_COUNTRY');
      assert.ok(cities.has(city.id)||cities.size<16,'LIVE_BROWSE_CITY_BUDGET');
      const existing=cities.get(city.id);if(existing)assert.equal(existing.countryCode,city.countryCode,'LIVE_BROWSE_CITY_CHANGED');
      cities.set(city.id,city);
     }
     entry.observedCities=observed.map(city=>city.id);return;
    }
    let city;
    if(page.cityId!==null){
     const deadline=Date.now()+4000;
     while(!cities.has(page.cityId)&&Date.now()<deadline)await pause(25);
     city=cities.get(page.cityId);
     assert.ok(city&&city.id===page.cityId&&city.countryCode===page.countryCode,'LIVE_BROWSE_CITY_NOT_OBSERVED');
    }
    const original=JSON.stringify(page);
    if(!contract.validNewsPage(page,entry.completedAt,city)){
     entry.validationFailure=rejectedBrowsePageEvidence(page,entry.completedAt,contract,city);
     throw Error('LIVE_BROWSE_PAGE_INVALID');
    }
    assert.equal(page.selection??'browse',entry.query.selection??'browse','LIVE_READER_WRONG_SELECTION');
    if(captureReadingPage)entry.readingPage=page;
    const items=page.items.map(item=>observedStoryProjection(item,page,contract));
    assert.equal(JSON.stringify(page),original,'LIVE_BROWSE_ORIGINAL_MUTATION');
    entry.page={selection:page.selection??'browse',epoch:page.epoch,revision:page.revision,startedAt:page.startedAt,expiresAt:page.editionExpiresAt??page.expiresAt,deliveryExpiresAt:page.expiresAt,pageScopedLease:page.editionExpiresAt!==undefined,positionLease:page.positionLease===true,resolution:page.resolution??null,
     context:{language:page.language,cityId:page.cityId,countryCode:page.countryCode,filter:page.filter,sourceScope:page.sourceScope,period:page.period,day:page.day},
     total:page.filteredTotal,articleTotal:page.articleTotal,nextCursor:page.nextCursor,items,responseBytes:bytes.byteLength};
   }catch(error){entry.error=String(error?.message??'LIVE_BROWSE_RESPONSE_INVALID').split('\n')[0].slice(0,200);}
  })();
  pending.add(job);void job.finally(()=>pending.delete(job));
 };
 ws.addEventListener('message',listener);
 return {
  next(){return ++batch;},
  entries(value){return entries.filter(entry=>entry.batch===value&&entry.kind==='news').map(entry=>{entry.resumptions=readResumption(entry.id);return entry;});},
  readings(value,locale){return entries.filter(entry=>entry.batch===value&&entry.kind==='readings'&&entry.query.lang===locale).at(-1);},
  cityTimeZone(id){return cities.get(id)?.timezone??'UTC';},
  cityEvidence(value){return entries.filter(entry=>entry.batch===value&&entry.kind==='places').map(entry=>({status:entry.status,canceled:entry.canceled,cityIds:entry.observedCities??[],error:entry.error}));},
  exceeded(){return overBudget;},
  async settle(){const deadline=Date.now()+4000;while(pending.size>0&&Date.now()<deadline)await pause(50);},
  close(){ws.removeEventListener('message',listener);},
 };
}

/** Safe report projection: never include signed cursors or publisher text. */
export function browseRequestEvidence(entry){
 const page=entry.page;
 return {dispatchedAt:entry.dispatchedAt,observedAt:entry.observedAt,responseAt:entry.responseAt,completedAt:entry.completedAt,failedAt:entry.failedAt,
  responseMetadata:entry.responseMetadata??null,
  responseErrorCode:entry.transientFailure??null,
  resumptions:entry.resumptions??[],
  page:page?{items:page.items.length,hasNextCursor:page.nextCursor!==null,epoch:page.epoch,revision:page.revision,
   startedAt:page.startedAt,expiresAt:page.expiresAt,deliveryExpiresAt:page.deliveryExpiresAt,pageScopedLease:page.pageScopedLease,positionLease:page.positionLease===true,
   resolution:page.resolution?{from:page.resolution.from,to:page.resolution.to,checkedAt:page.resolution.checkedAt,
    delivered:page.resolution.entries.filter(entry=>entry.outcome==='delivered').length,unavailable:page.resolution.entries.filter(entry=>entry.outcome==='unavailable').length}:null,context:page.context}:null};
}
export function browseContinuationEvidence(entry){
 const {page,...timing}=browseRequestEvidence(entry);
 const {context,hasNextCursor,...edition}=page;
 return {hasCursor:Object.hasOwn(entry.query,'cursor'),...timing,...edition};
}

/** A bounded runtime witness carries no URL, signed cursor or publisher text. */
export function readDefaultRecoveryWitness(raw){
 let value=raw;
 if(typeof value==='string'){
  if(value.length>512)return null;
  try{value=JSON.parse(value);}catch{return null;}
 }
 if(!value||typeof value!=='object'||Array.isArray(value)
  ||Object.keys(value).length!==6||!Object.keys(value).every(key=>['reason','delayMs','failedAt','phase','requestNumber','actionStartedAt'].includes(key)))return null;
 // Keep the exact public shape; an extra field must not enter the report.
 if(!['unavailable','initial-timeout'].includes(value.reason)
  ||!Number.isSafeInteger(value.delayMs)||value.delayMs<0||value.delayMs>30_000
  ||!Number.isSafeInteger(value.failedAt)||value.failedAt<0
  ||!Number.isSafeInteger(value.actionStartedAt)||value.actionStartedAt<0||value.actionStartedAt>value.failedAt
  ||!['waiting','retrying','recovered','failed','canceled'].includes(value.phase)
  ||!Number.isSafeInteger(value.requestNumber)||value.requestNumber<1||value.requestNumber>2)return null;
 if(value.reason==='initial-timeout'?(value.delayMs!==1000||value.requestNumber!==1):value.delayMs%1000!==0)return null;
 return {reason:value.reason,delayMs:value.delayMs,failedAt:value.failedAt,phase:value.phase,requestNumber:value.requestNumber,actionStartedAt:value.actionStartedAt};
}

function headerlessInitialCancellation(entry){
 return entry?.method==='GET'&&!Object.hasOwn(entry.query,'cursor')&&entry.status===null&&entry.responseAt===null
  &&entry.completedAt===null&&entry.canceled===true&&entry.error==='canceled'
  &&Number.isFinite(entry.dispatchedAt)&&Number.isFinite(entry.failedAt)&&entry.failedAt>=entry.dispatchedAt;
}
function recoveryFailureMatches(entry,witness,initial,actionStart){
 if(!entry||entry.method!=='GET'||entry.uniqueQuery!==true||typeof entry.requestUrl!=='string'
  ||entry.requestUrl.length>16_384||!entry.requestUrl.startsWith(ORIGIN+'/api/news-page?')
  ||(entry.query.selection??'browse')!=='browse'||entry.page
  ||!Number.isFinite(entry.dispatchedAt)||!Number.isFinite(actionStart)
  ||actionStart>entry.dispatchedAt||witness.failedAt<entry.dispatchedAt||witness.failedAt>actionStart+MAX_WAIT_MS)return false;
 if(initial&&Object.hasOwn(entry.query,'cursor'))return false;
 if(witness.reason==='initial-timeout')return initial&&headerlessInitialCancellation(entry)
  &&Math.abs(entry.failedAt-witness.failedAt)<=1000&&witness.failedAt-actionStart>=11_999;
 return entry.status===503&&!entry.canceled&&entry.error===null&&entry.transientFailure==='NEWS_CORPUS_UNAVAILABLE'
  &&Number.isFinite(entry.responseAt)&&Number.isFinite(entry.completedAt)
  &&witness.failedAt+1>=Math.max(entry.responseAt,entry.completedAt)
  &&Number.isSafeInteger(entry.responseMetadata?.retryAfterSeconds)
  &&entry.responseMetadata.retryAfterSeconds>=0&&entry.responseMetadata.retryAfterSeconds<=30
  &&witness.delayMs===entry.responseMetadata.retryAfterSeconds*1000;
}
function recoveryAttempt(entries,rawWitness,initial){
 const witness=readDefaultRecoveryWitness(rawWitness);
 if(!witness||!['waiting','retrying','recovered'].includes(witness.phase))return null;
 const matches=[];
 for(let index=0;index<entries.length;index++){
  const start=index-witness.requestNumber+1;
  if(start<0||!initial&&start!==0)continue;
  const action=entries.slice(start),actionStart=witness.actionStartedAt;
  // A suffix cannot hide earlier GETs from this same action. Only requests
  // demonstrably dispatched before its runtime start belong to an old reading.
  if(initial&&entries.slice(0,start).some(entry=>!Number.isFinite(entry.dispatchedAt)||entry.dispatchedAt>=actionStart))continue;
  if(action.length>3||!Number.isFinite(action[0]?.dispatchedAt)||action[0].dispatchedAt<actionStart
   ||!recoveryFailureMatches(entries[index],witness,initial,actionStart))continue;
  matches.push({witness,failed:entries[index],retry:entries[index+1]??null,action,actionStart});
 }
 return matches.length===1?matches[0]:null;
}
/** One conditional observer extension; repeated or changed witnesses cannot restart it. */
export function defaultRecoveryDeadline(current,entries,witness,initial=false){
 if(current.recovery!==null)return current;
 const attempt=recoveryAttempt(entries,witness,initial);
 if(!attempt)return current;
 return {at:Math.max(current.at,attempt.actionStart+MAX_RECOVERY_WAIT_MS+RECOVERY_RENDER_ALLOWANCE_MS),recovery:{reason:attempt.witness.reason,
  failedAt:attempt.witness.failedAt,requestNumber:attempt.witness.requestNumber,actionStartedAt:attempt.actionStart,
  clientActionLimitMs:MAX_RECOVERY_WAIT_MS,renderAllowanceMs:RECOVERY_RENDER_ALLOWANCE_MS}};
}
export function matchedDefaultRecovery(entries,witness,initial=false){
 const attempt=recoveryAttempt(entries,witness,initial),retry=attempt?.retry;
 if(!attempt||attempt.witness.phase!=='recovered'||!retry||!Number.isFinite(retry.dispatchedAt)
  ||retry.dispatchedAt+1<attempt.witness.failedAt+attempt.witness.delayMs)return null;
 const requests=[attempt.failed];
 for(const entry of attempt.action.slice(attempt.witness.requestNumber)){
  if(entry.method!=='GET'||entry.uniqueQuery!==true||entry.requestUrl!==attempt.failed.requestUrl
   ||!Number.isFinite(entry.dispatchedAt)||!Number.isFinite(entry.completedAt)
   ||entry.completedAt<entry.dispatchedAt||entry.completedAt>attempt.actionStart+MAX_RECOVERY_WAIT_MS+1)return null;
  requests.push(entry);
  if(entry.status===200&&!entry.canceled&&entry.error===null&&entry.page)return {...attempt,accepted:entry,requests};
  // The existing expired-in-transit proof can consume the final third GET.
  if(!expiredPositionResponse(entry,attempt.failed.query.cursor))return null;
 }
 return null;
}
export function defaultRecoveryEvidence(attempt){
 if(!attempt)return null;
 const project=entry=>({method:entry.method,status:entry.status,canceled:entry.canceled,error:entry.error,
  hasCursor:Object.hasOwn(entry.query,'cursor'),...browseRequestEvidence(entry)});
 return {status:'SAME_REQUEST_RECOVERY_OBSERVED',...attempt.witness,actionStartedAt:attempt.actionStart,
  requests:attempt.requests.map(project)};
}
export function assertDefaultRequestResult(entry,provedExpired=new Set(),provedTransient=new Set(),initialRetry=false){
 if(entry.status===503||initialRetry){
  assert.ok(provedTransient.has(entry),'LIVE_DEFAULT_UNPROVED_TRANSIENT_FAILURE');return;
 }
 if(!entry.canceled&&entry.error&&!provedExpired.has(entry))throw Error(entry.error);
 assert.ok(entry.canceled||entry.status===200||provedExpired.has(entry),'LIVE_DEFAULT_HTTP_STATUS');
}

/** A changed edition is accepted only when the old page was already expired at actual browser dispatch. */
function sameDefaultRequestContext(entry,context){
 const q=entry.query;
 return (q.selection??'browse')==='browse'&&q.lang===context.language&&(q.city??null)===context.cityId
  &&(q.country??null)===context.countryCode&&q.category===context.filter&&q.sourceScope===context.sourceScope&&q.period===context.period;
}
function observedExpiredRestart(entry,page){
 const expires=Date.parse(page.expiresAt);
 return !Object.hasOwn(entry.query,'cursor')&&Number.isFinite(expires)&&Number.isFinite(entry.dispatchedAt)
  &&Number.isFinite(entry.observedAt)&&entry.observedAt>=entry.dispatchedAt&&entry.dispatchedAt>=expires;
}
const defaultEdition=page=>JSON.stringify({epoch:page.epoch,revision:page.revision,startedAt:page.startedAt,expiresAt:page.expiresAt});
function expiredCursorResponse(entry,cursor) {
 return entry?.status===410&&entry.query.cursor===cursor&&(!entry.error||entry.error==='canceled');
}
function expiredPositionResponse(entry,cursor){
 const failure=entry?.validationFailure;
 return entry?.status===200&&!entry.canceled&&entry.error==='LIVE_BROWSE_PAGE_INVALID'&&entry.query.cursor===cursor
  &&entry.query.lease==='page2'&&failure?.positionLease===true&&failure.expiredAtBodyCompletion===true
  &&failure.validImmediatelyBeforeDeliveryExpiry===true&&Number.isFinite(entry.completedAt)
  &&Number.isFinite(failure.deliveryExpiresAt)&&failure.deliveryExpiresAt<=entry.completedAt;
}
function positionContinuationChain(entries,previous,context){
 let active=previous;const retried=[];
 assert.ok(active.resolution&&Number.isSafeInteger(active.resolution.to),'LIVE_DEFAULT_RESOLUTION_MISSING');
 for(const entry of entries){
  assert.ok(sameDefaultRequestContext(entry,context)&&entry.query.lease==='page2','LIVE_DEFAULT_CONTINUATION_CONTEXT');
  assert.equal(entry.query.cursor,active.nextCursor,'LIVE_DEFAULT_CURSOR_CHAIN');
  if(expiredPositionResponse(entry,active.nextCursor)){retried.push(entry);continue;}
  assert.ok(!entry.canceled&&entry.status===200&&entry.error===null&&entry.page,'LIVE_DEFAULT_ACTION_RESPONSE');
  const next=entry.page,range=next.resolution;
  assert.ok(next.positionLease===true&&range&&range.version==='dlkt-news-resolution-1','LIVE_DEFAULT_RESOLUTION_MISSING');
  assert.equal(JSON.stringify(next.context),JSON.stringify(context),'LIVE_DEFAULT_CONTINUATION_CONTEXT');
  assert.equal(defaultEdition(next),defaultEdition(active),'LIVE_DEFAULT_CONTINUATION_EDITION');
  assert.equal(next.total,active.total,'LIVE_DEFAULT_RESOLUTION_TOTAL');
  assert.equal(range.from,active.resolution.to,'LIVE_DEFAULT_RESOLUTION_GAP');
  assert.ok(range.to>range.from&&range.to===range.from+range.entries.length&&range.to<=next.total,'LIVE_DEFAULT_RESOLUTION_RANGE');
  assert.ok(range.entries.every((entry,index)=>entry.position===range.from+index),'LIVE_DEFAULT_RESOLUTION_RANGE');
  const delivered=range.entries.filter(entry=>entry.outcome==='delivered');
  assert.deepEqual(delivered.map(entry=>entry.itemKey),next.items.map(item=>item.key),'LIVE_DEFAULT_RESOLUTION_DELIVERY');
  assert.ok(range.entries.every(entry=>entry.outcome==='delivered'||entry.outcome==='unavailable'&&entry.cause&&entry.sourceReferencesCursor),'LIVE_DEFAULT_RESOLUTION_OUTCOME');
  assert.equal(next.nextCursor===null,range.to===next.total,'LIVE_DEFAULT_RESOLUTION_TERMINAL');
  assert.notEqual(next.nextCursor,active.nextCursor,'LIVE_DEFAULT_CURSOR_CHAIN');active=next;
 }
 assert.notEqual(active,previous,'LIVE_DEFAULT_ACTION_RESPONSE');
 assert.ok(entries.at(-1)?.page===active,'LIVE_DEFAULT_ACTION_RESPONSE');
 return {page:active,recovery:null,retried};
}
export function defaultContinuationChain(entries,previous,context,witness=null){
 assert.ok(entries.length>0&&entries.length<=3,'LIVE_DEFAULT_ACTION_REQUEST_BUDGET');
 const transientRecovery=matchedDefaultRecovery(entries,witness);
 const chain=validatedContinuationChain(transientRecovery?entries.filter(entry=>entry!==transientRecovery.failed):entries,previous,context);
 return transientRecovery?{...chain,transientRecovery}:chain;
}
function validatedContinuationChain(entries,previous,context){
 assert.ok(entries.length>0&&entries.length<=3,'LIVE_DEFAULT_ACTION_REQUEST_BUDGET');
 if(previous.positionLease===true)return positionContinuationChain(entries,previous,context);
 let active=previous,recovery=null;
 for(const [index,entry]of entries.entries()){
  assert.ok(sameDefaultRequestContext(entry,context),'LIVE_DEFAULT_CONTINUATION_CONTEXT');
  if(index===0&&expiredCursorResponse(entry,active.nextCursor)){
   assert.ok(entries[1]&&!Object.hasOwn(entries[1].query,'cursor'),'LIVE_DEFAULT_MISSING_RESTART');continue;
  }
  assert.ok(!entry.canceled&&entry.status===200&&entry.error===null&&entry.page,'LIVE_DEFAULT_ACTION_RESPONSE');
  assert.equal(JSON.stringify(entry.page.context),JSON.stringify(context),'LIVE_DEFAULT_CONTINUATION_CONTEXT');
  if(!Object.hasOwn(entry.query,'cursor')){
   const serverExpired=index===1&&expiredCursorResponse(entries[0],active.nextCursor);
   assert.ok(!recovery&&(serverExpired||index===0&&observedExpiredRestart(entry,active)),'LIVE_DEFAULT_UNPROVED_RESTART');
   const current=entry.page;
   assert.ok(Date.parse(current.expiresAt)>entry.dispatchedAt&&defaultEdition(current)!==defaultEdition(active),'LIVE_DEFAULT_RECOVERY_REUSED_LEASE');
   if(current.epoch===active.epoch){
    assert.ok(current.revision===active.revision&&Date.parse(current.startedAt)>Date.parse(active.startedAt)
     &&(Date.parse(current.expiresAt)>Date.parse(active.expiresAt)||current.pageScopedLease===true&&active.pageScopedLease===true&&current.expiresAt===active.expiresAt),'LIVE_DEFAULT_RECOVERY_REUSED_LEASE');
   }
   recovery={status:'RECOVERY_OBSERVED',priorEpoch:active.epoch,priorRevision:active.revision,expiredAt:active.expiresAt,
    dispatchedAt:entry.dispatchedAt,observedAt:entry.observedAt,epoch:current.epoch,revision:current.revision};
  }else{
   assert.equal(entry.query.cursor,active.nextCursor,'LIVE_DEFAULT_CURSOR_CHAIN');
   assert.equal(defaultEdition(entry.page),defaultEdition(active),'LIVE_DEFAULT_CONTINUATION_EDITION');
  }
  active=entry.page;
 }
 return {page:active,recovery};
}

// The existing live GitHub check also runs before the new reader is promoted. Match only the
// audited public manifests that predate inline discoveries; later releases must pass the cadence.
const PRE_DISCOVERY_MANIFESTS=new Set([
 '5887509def3f0f51016b597e0cb9fc4b83c946eb68591b5aa31edc29892c79e4',
 'f68970b0198220d9a3a841b927863faa52c1c3182068a358b11614b409e97b5e',
]);
async function deliveredDiscoveries(context,seenIds){
 const [{KNOWLEDGE_CARDS},{selectInlineKnowledge},knowledge]=await Promise.all([
  import('/knowledge-catalog.js'),import('/knowledge-stream.js'),import('/knowledge.js'),
 ]);
 const seen=new Set(seenIds),now=Date.now();
 // Pull requests exercise the published reader, which can precede the new editorial translations.
 const hasReadingVariants=typeof knowledge.knowledgeReading==='function';
 const catalogue=hasReadingVariants?knowledge.knowledgeCatalogForReading(KNOWLEDGE_CARDS,context.language):KNOWLEDGE_CARDS;
 const eligible=selectInlineKnowledge(catalogue,{cityId:context.cityId,countryCode:context.countryCode,
  timeZone:context.day?.timeZone??context.timeZone},now,'qa-catalogue');
 return eligible.filter(entry=>!seen.has(entry.card.id)).map(({card})=>{
  const language=knowledge.knowledgeLanguage(context.language);
  const reading=hasReadingVariants?knowledge.knowledgeReading(card,context.language):{language,copy:card.copy[language]};
  if(hasReadingVariants&&context.language==='fr'&&reading.language!=='fr')throw Error('LIVE_DEFAULT_FRENCH_DISCOVERY_UNAVAILABLE');
  return {id:card.id,format:card.format??'did-you-know',language:reading.language,title:reading.copy.title,
   explanation:reading.copy.explanation,source:card.source.url};
 });
}
export function assertDefaultDiscoveries(state,eligible,legacy){
 assert.equal(state.extraDiscoveries,0,'LIVE_DEFAULT_UNEXPECTED_EDITORIAL_TAIL');
 assert.equal(state.cards,state.stream.length+state.discoveries.length,'LIVE_DEFAULT_ARTICLE_COUNT');
 const expected=[];
 if(!legacy){
  const gaps=[7,9,11];let afterNews=0;
  for(let i=0;i<eligible.length;i++){
   afterNews+=gaps[i%gaps.length];
   if(afterNews>state.stream.length)break;
   expected.push(afterNews);
  }
 }
 assert.deepEqual(state.discoveries.map(card=>card.afterNews),expected,'LIVE_DEFAULT_DISCOVERY_CADENCE');
 assert.equal(new Set(state.discoveries.map(card=>card.id)).size,expected.length,'LIVE_DEFAULT_DISCOVERY_REPEATED');
 const byId=new Map(eligible.map(card=>[card.id,card]));
 for(const card of state.discoveries){
  const original=byId.get(card.id);
  assert.ok(original&&card.visible&&card.part==='knowledge'&&card.label?.trim(),'LIVE_DEFAULT_DISCOVERY_PRESENTATION');
  assert.equal(card.format,original.format,'LIVE_DEFAULT_DISCOVERY_FORMAT');
  assert.equal(card.title,original.title,'LIVE_DEFAULT_DISCOVERY_TITLE');
  assert.ok(original.language&&card.language===original.language,'LIVE_DEFAULT_DISCOVERY_LANGUAGE');
  assert.ok(original.explanation&&card.explanation===original.explanation,'LIVE_DEFAULT_DISCOVERY_EXPLANATION');
  assert.equal(card.source,original.source,'LIVE_DEFAULT_DISCOVERY_SOURCE');
  assert.equal(new URL(card.source).protocol,'https:','LIVE_DEFAULT_DISCOVERY_SOURCE');
 }
}
// Keep the entire original projection strict and record the first visible difference.
export function defaultPrefixDifference(prior,current){
 for(let index=0;index<prior.length;index++){
  const before=prior[index],after=current[index];
  if(JSON.stringify(before)===JSON.stringify(after))continue;
  const fields=[...new Set([...Object.keys(before),...Object.keys(after??{})])].filter(key=>JSON.stringify(before[key])!==JSON.stringify(after?.[key]));
  return {index,key:before.key,afterKey:after?.key??null,fields,
   before:Object.fromEntries(fields.map(key=>[key,before[key]])),after:Object.fromEntries(fields.map(key=>[key,after?.[key]??null]))};
 }
 return null;
}
/** An update does not replace original dates; independently require its observed source receipt. */
export function assertDefaultUpdateEvidence(state,known){
 const owners=new Map(state.stream.map(card=>[card.key,card]));
 const receipts=new Map();
 for(const item of known)for(const source of item.sourceReceipts??[]){
  const identity=JSON.stringify([source.id,source.epoch,source.url,source.published,source.checked]);
  const matches=receipts.get(identity)??[];matches.push(item);receipts.set(identity,matches);
 }
 for(const update of state.updates??[]){
  const owner=owners.get(update.key);
  assert.ok(owner&&typeof update.id==='string'&&update.id&&typeof update.epoch==='string'&&update.epoch
   &&typeof update.url==='string'&&update.published.length===1&&update.checked.length===1
   &&Number.isFinite(Date.parse(update.published[0]))&&Number.isFinite(Date.parse(update.checked[0])),
   'LIVE_DEFAULT_UPDATE_FIELDS_INVALID');
  const identity=JSON.stringify([update.id,update.epoch,update.url,update.published[0],update.checked[0]]);
  assert.ok(receipts.get(identity)?.some(item=>item.key===owner.key||item.urls.some(url=>owner.urls.includes(url))),
   'LIVE_DEFAULT_UPDATE_RECEIPT_UNVERIFIED');
 }
}

export function defaultReaderVolume(available,observed){
 assert.ok(Number.isSafeInteger(available)&&available>=0&&Number.isSafeInteger(observed)&&observed>=0,'LIVE_DEFAULT_VOLUME_COUNT_INVALID');
 const minimum=500;
 return {minimum,inventoryAtStart:available,distinctNewsObserved:observed,status:available<minimum?'INVENTORY_INSUFFICIENT':observed<minimum?'SCROLL_UNVERIFIED':'PASS'};
}
export function defaultDuplicateOnlyScan(prior,current,entries,renewing,previous,next){
 if(previous?.positionLease===true&&next?.positionLease===true){
  if(current.stream.length!==prior.stream.length||current.busy!=='false'||defaultPrefixDifference(prior.stream,current.stream)!==null
   ||current.more!==(next.nextCursor!==null)||current.restart!==(next.nextCursor===null))return false;
  const served=entries.flatMap(entry=>entry.page?[entry.page]:[]);
  const seen=new Set(prior.stream.map(card=>card.key)),delivered=served.flatMap(page=>page.items);
  return served.length>0&&served.every(page=>page.resolution?.entries.length>0&&page.resolution.entries.every(entry=>entry.outcome==='delivered'||entry.outcome==='unavailable'))
   &&(delivered.length===0||renewing&&delivered.every(item=>seen.has(item.key)))&&next.resolution.to>previous.resolution.to;
 }
 if(!renewing||!previous?.nextCursor||!next?.nextCursor||next.nextCursor===previous.nextCursor||current.stream.length!==prior.stream.length||!current.more||current.restart||current.busy!=='false')return false;
 if(defaultPrefixDifference(prior.stream,current.stream)!==null)return false;
 const seen=new Set(prior.stream.map(card=>card.key)),served=entries.flatMap(entry=>entry.page?.items??[]);
 return served.length>0&&served.every(item=>seen.has(item.key));
}
const translationStatusHeadlines=new Set(LOCALES.flatMap(({code})=>{
 const messages=editorialTranslationMessages(code);
 return [messages.unavailable,messages.loading,messages.pending].map(text=>text.trim());
}));
/** A translation status can be shown separately, never in the headline itself.
 * This verifies content visibility, not language coverage or provider success. */
export function assertReadableHeadline(title){
 assert.ok(typeof title==='string'&&title.trim()&&!translationStatusHeadlines.has(title.trim()),'LIVE_DEFAULT_HEADLINE_UNREADABLE');
}
// A canceled job must preserve its last fully validated action, never a successful release receipt.
export function defaultVolumeCheckpoint(receipt,view,context,available,observed,observations){
 const volume=defaultReaderVolume(available,observed);
 return {version:'dlkt-info-live-browser-volume-checkpoint-1',status:'NEVERIFICAT',origin:ORIGIN,
  observedAt:new Date().toISOString(),gitCommitSha:receipt.gitCommitSha,manifestSha256:receipt.manifestSha256,
  viewport:{width:view.width,height:view.height,mobile:view.mobile},context,
  volume:{minimum:volume.minimum,inventoryAtStart:available,distinctNewsObserved:observed,
   thresholdObserved:volume.status==='PASS'},
  actionsObserved:Math.max(0,observations.length-1),observations,
  limitation:'Partial evidence only; final release identity, full browser checks, language and geography acceptance are not established by this checkpoint.'};
}
async function inspectDefaultBrowseReader(call,traffic,batch,initial,view,destination,seenIds,legacy,requireVolume=false,receipt=null){
 const observations=[],provedExpired=new Set(),provedTransient=new Set(),doScroll=[390,1440].includes(view.width);
 const maxActions=requireVolume?40:doScroll?2:0;
 let inventoryAtStart=null,distinctObserved=0;
 let continuationAttempt=null,eligible=[],storyMismatch=null;
 const checkpoint=context=>{
  if(!requireVolume)return;
  assert.ok(receipt?.gitCommitSha&&receipt?.manifestSha256,'LIVE_DEFAULT_CHECKPOINT_RELEASE_REQUIRED');
  const filename=join(destination,'mobile-volume-checkpoint.json'),temporary=filename+'.tmp';
  writeFileSync(temporary,JSON.stringify(defaultVolumeCheckpoint(receipt,view,context,inventoryAtStart,distinctObserved,observations),null,2)+'\n',{mode:0o600});
  renameSync(temporary,filename);
 };
 const check=(condition,code)=>{if(!condition)throw Error(code);};
 const assertState=(state,known,retained=false)=>{
  check(state.selection==='browse'&&state.filter==='all'&&state.sourceScope==='all'&&state.period==='recent','LIVE_DEFAULT_CONTEXT');
  assertDefaultDiscoveries(state,eligible,legacy);
  check(state.stream.length>0,'LIVE_DEFAULT_ARTICLE_COUNT');
  check(state.scrollWidth<=view.width+2,'LIVE_DEFAULT_SCROLL_OVERFLOW');
  const originals=[],apiStories=[];
  for(const field of ['key','id','domStory'])check(new Set(state.stream.map(item=>item[field])).size===state.stream.length,'LIVE_DEFAULT_REPEATED_'+field.toUpperCase());
  for(const card of state.stream){
   assertReadableHeadline(card.title);
   const result=observedStoryMatch(card,known,retained);
   if(!result.item){storyMismatch=result.mismatch;throw Error(result.code);}
   apiStories.push(result.item.apiStory);
   originals.push(...card.urls);
  }
  check(new Set(apiStories).size===apiStories.length,'LIVE_DEFAULT_REPEATED_API_STORY');
  check(new Set(originals).size===originals.length,'LIVE_DEFAULT_REPEATED_ORIGINAL');
  assertDefaultUpdateEvidence(state,known);
 };
 try{
  let initialDeadline={at:Date.now()+MAX_WAIT_MS,recovery:null},first=null,stable=0,previous=null;
  while(Date.now()<initialDeadline.at){
   await traffic.settle();initial=await evaluate(call,PROBE);
   initialDeadline=defaultRecoveryDeadline(initialDeadline,traffic.entries(batch),initial.recovery,true);
   const latest=traffic.entries(batch).filter(entry=>!entry.canceled).at(-1);
   first=latest?.page&&JSON.stringify(latest.page.items.map(item=>item.key))===JSON.stringify(initial.stream.map(item=>item.key))?latest:null;
   const fingerprint=first?JSON.stringify({context:first.page.context,keys:initial.stream.map(item=>item.key)}):null;
   if(first&&initial.busy==='false'&&fingerprint===previous){if(++stable===2)break;}else stable=0;
   previous=fingerprint;await pause(100);
  }
  check(Boolean(first)&&stable===2,'LIVE_DEFAULT_FIRST_PAGE_NOT_OBSERVED');
  let page=first.page,prior=initial,known=[...page.items];
  inventoryAtStart=page.total;distinctObserved=initial.stream.length;
  if(requireVolume)check(defaultReaderVolume(inventoryAtStart,distinctObserved).status!=='INVENTORY_INSUFFICIENT','LIVE_DEFAULT_INVENTORY_BELOW_500');
  const initialContext={...page.context};
  check(page.context.language===initial.locale,'LIVE_DEFAULT_LANGUAGE');
  const initialRequests=traffic.entries(batch),initialEntries=initialRequests.slice(0,initialRequests.indexOf(first)+1);
  const initialRecovery=matchedDefaultRecovery(initialEntries,initial.recovery,true);
  if(initialRecovery){
   check(initialRecovery.accepted===first,'LIVE_DEFAULT_INITIAL_RECOVERY_RESPONSE');
   provedTransient.add(initialRecovery.failed);
   for(const entry of initialRecovery.requests)if(expiredPositionResponse(entry,first.query.cursor))provedExpired.add(entry);
  }
  for(const entry of initialEntries){
   const initialRetry=headerlessInitialCancellation(entry)&&entry.requestUrl===first.requestUrl;
   if(entry.status===503||initialRetry)assertDefaultRequestResult(entry,provedExpired,provedTransient,initialRetry);
  }
  if(!legacy){
   const editorialContext={...initialContext,timeZone:traffic.cityTimeZone(initialContext.cityId)};
   eligible=await evaluate(call,'('+deliveredDiscoveries.toString()+')('+JSON.stringify(editorialContext)+','+JSON.stringify(seenIds)+')');
  }
  assertState(initial,known);
  observations.push({stories:initial.stream.length,items:page.items.length,responseBytes:page.responseBytes,hasNextCursor:page.nextCursor!==null,scroll:initial.scroll,chain:[browseContinuationEvidence(first)],
   ...(initialRecovery?{transientRecovery:defaultRecoveryEvidence(initialRecovery)}:{})});
  checkpoint(initialContext);
  let follows=0,recoveries=0;
  while(doScroll&&page.nextCursor!==null&&follows<maxActions&&(!requireVolume||prior.stream.length<500)){
   const cursor=page.nextCursor,requestStart=traffic.entries(batch).length;
   continuationAttempt={action:follows+1,phase:'scroll',cursor,requestStart,priorStories:prior.stream.length,scroll:{}};
   const hasRequest=()=>{const entry=traffic.entries(batch)[requestStart];if(!entry)return false;
    check(sameDefaultRequestContext(entry,initialContext),'LIVE_DEFAULT_REQUEST_CONTEXT');
    check(entry.query.cursor===cursor||observedExpiredRestart(entry,page),'LIVE_DEFAULT_UNPROVED_RESTART');return true;};
   const gesture=await scrollDefaultSentinel(call,view,hasRequest,continuationAttempt.scroll);
   continuationAttempt.phase='response';
   let deadline={at:Date.now()+MAX_WAIT_MS,recovery:null},current=null,next=null,actionEntries=[],duplicateOnly=false;
   while(Date.now()<deadline.at){
    current=await evaluate(call,PROBE);
    await traffic.settle();
    actionEntries=traffic.entries(batch).slice(requestStart);
    check(actionEntries.length<=3,'LIVE_DEFAULT_ACTION_REQUEST_BUDGET');
    deadline=defaultRecoveryDeadline(deadline,actionEntries,current.recovery);
    continuationAttempt.recoveryDeadline=deadline.recovery;
    next=null;
    if(actionEntries.at(-1)?.page){
     try{defaultContinuationChain(actionEntries,page,initialContext,current.recovery);next=actionEntries.at(-1);}
     catch{/* In-flight bounded actions may still be waiting for their final response. */}
    }
    duplicateOnly=false;
    if(next&&current.busy==='false'){
     if(current.stream.length>prior.stream.length)break;
     const renewalObserved=recoveries>0||actionEntries.some(entry=>entry.page&&!Object.hasOwn(entry.query,'cursor'));
     duplicateOnly=defaultDuplicateOnlyScan(prior,current,actionEntries,renewalObserved,page,next.page);
     if(duplicateOnly)break;
    }
    await pause(150);
   }
   continuationAttempt.phase='validation';
   check(Boolean(next)&&Boolean(current)&&(current.stream.length>prior.stream.length||duplicateOnly),'LIVE_DEFAULT_PAGINATION_NOT_OBSERVED');
   check(current.scroll>100,'LIVE_DEFAULT_SCROLL_NOT_OBSERVED');
   const chain=defaultContinuationChain(actionEntries,page,initialContext,current.recovery);if(chain.recovery){recoveries++;if(expiredCursorResponse(actionEntries[0],cursor))provedExpired.add(actionEntries[0]);}
   for(const entry of chain.retried??[])provedExpired.add(entry);
   check(current.more===(chain.page.nextCursor!==null)&&current.restart===(chain.page.nextCursor===null),'LIVE_DEFAULT_CONTINUATION_CONTROL');
   const difference=defaultPrefixDifference(prior.stream,current.stream);
   if(difference){continuationAttempt.prefixDifference=difference;throw Error('LIVE_DEFAULT_PREFIX_CHANGED');}
   check(JSON.stringify(current.discoveries.slice(0,prior.discoveries.length))===JSON.stringify(prior.discoveries),'LIVE_DEFAULT_DISCOVERY_PREFIX_CHANGED');
   const served=actionEntries.filter(entry=>entry.page);known.push(...served.flatMap(entry=>entry.page.items));
   check(recoveries>0?current.stream.length<=known.length:current.stream.length===known.length,'LIVE_DEFAULT_CURSOR_ITEMS');
   assertState(current,known,recoveries>0);
   distinctObserved=current.stream.length;
   const afterResponse=await evaluate(call,'window.__dlktDefaultScrollTrace?.release()??null');
   const anchorAfterResponse=afterResponse?.anchor??null;
   continuationAttempt.scroll.geometryAfterResponse=afterResponse?.geometry??null;
   check(anchorAfterResponse?.sameNode===true,'LIVE_DEFAULT_ANCHOR_REPLACED_AFTER_RESPONSE');
   if(gesture.controlRecoveryRequired){
    check(defaultControlRecoverySettled(afterResponse?.controlRecovery,afterResponse?.geometry,duplicateOnly,prior),'LIVE_DEFAULT_CONTROL_RECOVERY_UNPROVED');
    gesture.controlRecovery=afterResponse.controlRecovery;
    gesture.anchorGeometry='NATIVE_SCROLL_AND_VALIDATED_DUPLICATE_CONTROL_RECOVERY';
   }
   if(view.mobile&&current.stream.length>prior.stream.length)check(defaultMobileTailReachable(afterResponse?.geometry),'LIVE_DEFAULT_MOBILE_NEW_TAIL_BEHIND_VIEWPORT');
   gesture.anchorAfterResponse=anchorAfterResponse;page=chain.page;prior=current;follows++;
   if(chain.transientRecovery)provedTransient.add(chain.transientRecovery.failed);
   observations.push({stories:current.stream.length,duplicateOnly,pages:served.length,items:served.reduce((sum,entry)=>sum+entry.page.items.length,0),
    responseBytes:served.reduce((sum,entry)=>sum+entry.page.responseBytes,0),hasNextCursor:page.nextCursor!==null,scroll:current.scroll,gesture,recovery:chain.recovery,
    chain:served.map(browseContinuationEvidence),...(chain.transientRecovery?{transientRecovery:defaultRecoveryEvidence(chain.transientRecovery)}:{})});
   console.log('DLKT_LIVE_SCROLL_PROGRESS '+JSON.stringify({viewport:view.width,requiredDistinct:requireVolume?500:null,distinct:distinctObserved,action:follows,epoch:page.epoch,revision:page.revision,status:'OBSERVED_PREFIX_NOT_ACCEPTANCE'}));
   checkpoint(initialContext);
   continuationAttempt=null;
  }
  await traffic.settle();
  const requests=traffic.entries(batch);
  check(!traffic.exceeded()&&requests.length>0&&requests.length<=(requireVolume?124:12),'LIVE_DEFAULT_REQUEST_BUDGET');
  const volume=defaultReaderVolume(inventoryAtStart,distinctObserved);
  if(requireVolume)check(volume.status==='PASS','LIVE_DEFAULT_VOLUME_NOT_OBSERVED');
  for(const entry of requests){
   check((entry.query.selection??'browse')==='browse'&&entry.query.category==='all'&&entry.query.period==='recent'&&entry.query.sourceScope==='all','LIVE_DEFAULT_REQUEST_CONTEXT');
   const initialRetry=headerlessInitialCancellation(entry)&&requests.some(next=>next!==entry&&next.requestUrl===entry.requestUrl&&next.dispatchedAt>=entry.failedAt);
   assertDefaultRequestResult(entry,provedExpired,provedTransient,initialRetry);
  }
  const exhausted=page.nextCursor===null;
  if(exhausted)check(!prior.more&&prior.restart,'LIVE_DEFAULT_FALSE_TERMINAL_STATE');
  let screenshot=null;
  if(doScroll&&follows>0){
   screenshot='live-continuation-'+view.width+'.png';
   const picture=await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
   check(typeof picture.data==='string'&&picture.data.length>=1000,'LIVE_DEFAULT_SCREENSHOT');
   writeFileSync(join(destination,screenshot),Buffer.from(picture.data,'base64'),{mode:0o600});
  }
  return {status:'LIVE_DEFAULT_BROWSE_PASS',selection:'browse',filter:'all',sourceScope:'all',context:initialContext,
   pageBudget:requireVolume?124:doScroll?7:1,maxContinuationActions:maxActions,maxRequestsPerAction:3,actionsObserved:follows,
   volume:requireVolume?volume:{...volume,status:'NOT_FULL_VOLUME_RUN'},
   pagesObserved:observations.reduce((sum,item)=>sum+(item.pages??1),0),requests:requests.length,observedCityResponses:traffic.cityEvidence(batch),storiesObserved:prior.stream.length,recoveries,
   paginationEvidence:recoveries>0?'OBSERVED_DEFAULT_SCROLL_WITH_EXPIRY_RECOVERY':follows>0?'OBSERVED_DEFAULT_SCROLL':doScroll?'NOT_OBSERVED_NO_NEXT_CURSOR':'NOT_REQUESTED_VIEWPORT_SMOKE',
   serverExhausted:exhausted,boundedStop:doScroll&&!exhausted&&follows===maxActions,
   observations,originalPrefixRetained:true,originalLinksRetained:true,
   editorial:{status:legacy?'PRE_CADENCE_PUBLIC_BUILD':'VERIFIED',eligibleUnseen:legacy?null:eligible.length,
    positions:prior.discoveries.map(card=>card.afterNews),formats:prior.discoveries.map(card=>card.format)},screenshot,
   anchorScope:'Live checks actual visible or bounded continuation-boundary original DOM identity, original prefix, native progress, no reset, and a reachable new mobile tail; exact pixel anchoring is checked offline with controlled transport.',
   limitation:requireVolume?'At least 500 distinct news cards were observed in this mobile reading; other locations, languages, dates and complete worldwide coverage remain unverified.':exhausted?'Only the eligible delivered corpus was exhausted; this does not establish worldwide completeness.':doScroll?'Stopped after two continuations; unvisited pages and worldwide source coverage are not verified.':'This viewport checks the first default page; continuation is observed separately at390px and1440px.'};
 }catch(error){
  let state=null,stateError=null;
  try{
   const current=await evaluate(call,PROBE);
   state={ready:current.ready,cards:current.cards,scroll:current.scroll,scrollWidth:current.scrollWidth,innerWidth:current.innerWidth,
    busy:current.busy,more:current.more,restart:current.restart,editionState:current.editionState,loadingState:current.loadingState,
    locale:current.locale,selection:current.selection,filter:current.filter,sourceScope:current.sourceScope,period:current.period,recovery:current.recovery};
  }catch(probeError){stateError=String(probeError?.message??'LIVE_DEFAULT_DIAGNOSTIC_FAILED').split('\n')[0].slice(0,200);}
  const requests=traffic.entries(batch),attempt=continuationAttempt,offset=Math.max(0,requests.length-12);
  const diagnostics={state,stateError,...(storyMismatch?{storyMismatch}:{}),continuation:attempt?{action:attempt.action,phase:attempt.phase,priorStories:attempt.priorStories,
   requestStart:attempt.requestStart,expectedCursorObservedBefore:requests.slice(0,attempt.requestStart).some(entry=>entry.query.cursor===attempt.cursor),
   expectedCursorObservedAfter:requests.slice(attempt.requestStart).some(entry=>entry.query.cursor===attempt.cursor),scroll:attempt.scroll,
   recoveryDeadline:attempt.recoveryDeadline??null,...(attempt.prefixDifference?{prefixDifference:attempt.prefixDifference}:{})}:null,
   requestCount:requests.length,omittedRequests:offset,requests:requests.slice(offset).map((entry,index)=>({index:offset+index,
    beforeAttempt:attempt?offset+index<attempt.requestStart:null,hasCursor:Object.hasOwn(entry.query,'cursor'),
    expectedCursor:attempt?entry.query.cursor===attempt.cursor:null,...browseRequestEvidence(entry),status:entry.status,canceled:entry.canceled,error:entry.error,
    context:{language:entry.query.lang??null,selection:entry.query.selection??'browse',filter:entry.query.category??null,
     sourceScope:entry.query.sourceScope??null,period:entry.query.period??null,cityId:entry.query.city??null,countryCode:entry.query.country??null},
    ...(entry.validationFailure?{validationFailure:entry.validationFailure}:{})}))};
  return {status:'LIVE_DEFAULT_BROWSE_BLOCKED',selection:'browse',filter:'all',observations,diagnostics,
   volume:inventoryAtStart===null?{status:'NOT_OBSERVED',minimum:500}:defaultReaderVolume(inventoryAtStart,distinctObserved),
   reason:String(error?.message??'LIVE_DEFAULT_UNEXPECTED_FAILURE').split('\n')[0].slice(0,200)};
 }finally{
  if(continuationAttempt!==null)try{await evaluate(call,'window.__dlktDefaultScrollTrace?.release()??null');}catch{/* A failed CDP connection must not conceal the original failure. */}
 }
}

/** Bind the reader's actual first request, visible ordered cards and all declared citations to one daily edition. */
export function checkDailyHome(state, entry) {
 assert.equal(entry?.status,200,'DAILY_HOME_HTTP');
 assert.equal(entry.error,null,'DAILY_HOME_RESPONSE');
 assert.ok(['1','2','3','4'].includes(entry.query.readingFields),'DAILY_HOME_FIELD_CONTRACT');
 const page=entry.page;
 assert.ok(page&&page.selection==='nf'&&entry.query.selection==='nf','DAILY_HOME_SELECTION');
 assert.ok(page.context.period==='today'&&entry.query.period==='today'&&page.context.day?.date,'DAILY_HOME_DATE');
 assert.equal(page.context.sourceScope,'all');
 assert.equal(page.context.language,state.locale);
 assert.equal(state.selection,'nf');
 assert.equal(state.period,'today');
 assert.equal(state.busy,'false');
 assert.equal(page.nextCursor,null);
 assert.ok(page.total>0&&page.items.length===page.total,'DAILY_HOME_INCOMPLETE');
 assert.deepEqual(state.stream.map(card=>card.key),page.items.map(item=>item.key),'DAILY_HOME_STORY_ORDER');
 const used=new Set();
 for(const [index,item] of page.items.entries()){
  const card=state.stream[index],identity=item.selectionIdentity;
  assert.equal(card.category,identity.category,'DAILY_HOME_DISPLAYED_CATEGORY');
  assert.deepEqual([...card.urls].sort(),[...item.urls].sort(),'DAILY_HOME_ORIGINAL_LINKS');
  assert.ok(samePublisherLinks(card,item),'DAILY_HOME_PUBLISHER_LINKS');
  const keys=new Set(['story:'+identity.story,'category:'+identity.category,'publisher:'+identity.publisher,
   'topic:'+identity.topic,...(identity.citationKeys??[])]);
  for(const key of keys){
   assert.ok(!used.has(key),'DAILY_HOME_REPEATED_'+key);
   used.add(key);
  }
 }
 return {selection:page.selection,date:page.context.day.date,timeZone:page.context.day.timeZone,
  city:page.context.cityId,country:page.context.countryCode,locale:state.locale,stories:page.total,originals:page.articleTotal};
}

/** Legacy explicit NF service contract, separate from the default browse reader; never follows article/source URLs. */
function deployedDailyHome(){
 return readFileSync(new URL('../source/public/iceo.html',import.meta.url),'utf8').includes('<option value="today" selected>');
}
function deployedRollingHome(){
 return readFileSync(new URL('../source/public/iceo.html',import.meta.url),'utf8').includes('<option value="recent" selected>')&&readFileSync(new URL('../source/public/iceo.js',import.meta.url),'utf8').includes("entryNewsOptions.get('period') === 'today' ? 'today' : 'recent'");
}
async function inspectPublicFiniteEdition(countryCode=null){
  assert.ok(countryCode===null||typeof countryCode==='string'&&/^[A-Z]{2}$/u.test(countryCode));
  const url=ORIGIN+'/api/news-page?lang=ro&category=all&period=recent&sourceScope=all&selection=nf'+(deployedDailyHome()||deployedRollingHome()?'&readingFields=1':'')+(countryCode===null?'':'&country='+countryCode);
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


/** Block automatic translations before network delivery; this QA never exercises the provider. */
export async function installReadOnlyTranslationBoundary(ws,cdp,origin=ORIGIN){
  const route=new URL(EDITORIAL_TRANSLATION_ROUTE,origin);
  const mutations=[],blockedNetworkIds=new Map(),otherMutationPauses=[],pending=new Set();
  const resumptions=new Map();let resumptionCount=0;
  const mutationKey=(id,request)=>typeof id==='string'&&id.length>0?JSON.stringify([id,request?.url,request?.method]):null;
  let blockedTranslationRequests=0,translationBlockingErrors=0;
  const classify=request=>{
    let url;try{url=new URL(request?.url);}catch{return{mutation:false,translation:false};}
    const sameOrigin=url.origin===route.origin;
    return{
      mutation:sameOrigin&&url.pathname.startsWith('/api/')&&!['GET','HEAD','OPTIONS'].includes(request.method),
      translation:sameOrigin&&url.pathname===route.pathname&&request.method==='POST',
    };
  };
  const respond=async params=>{
    if(typeof params?.requestId!=='string'){translationBlockingErrors++;return;}
    const classified=classify(params.request);
    if(!classified.translation){
      if(classified.mutation){
        otherMutationPauses.push(mutationKey(params.networkId,params.request));
        if(params.responseStatusCode!==undefined||params.responseErrorReason!==undefined)translationBlockingErrors++;
        await cdp('Fetch.failRequest',{requestId:params.requestId,errorReason:'BlockedByClient'});
        return;
      }
      let timing=null,url=null;try{url=new URL(params.request?.url);}catch{/* Diagnostics do not change request handling. */}
      if(params.request?.method==='GET'&&url?.origin===route.origin&&url.pathname==='/api/news-page'
        &&url.searchParams.get('view')!=='readings'&&typeof params.networkId==='string'&&params.networkId.length>0&&resumptionCount<144){
        // Host observations, not browser event times. Preserve repeated pauses for a redirected network id.
        timing={qaPausedObservedAt:Date.now(),qaContinueSentAt:null,qaContinueAcknowledgedAt:null,qaContinueFailedAt:null,qaContinueElapsedMs:null};
        const rows=resumptions.get(params.networkId)??[];rows.push(timing);resumptions.set(params.networkId,rows);resumptionCount++;
      }
      const started=performance.now();if(timing)timing.qaContinueSentAt=Date.now();
      try{await cdp('Fetch.continueRequest',{requestId:params.requestId});if(timing)timing.qaContinueAcknowledgedAt=Date.now();}
      catch(error){if(timing)timing.qaContinueFailedAt=Date.now();throw error;}
      finally{if(timing)timing.qaContinueElapsedMs=performance.now()-started;}
      return;
    }
    try{
      if(params.responseStatusCode!==undefined||params.responseErrorReason!==undefined)
        throw Error('LIVE_TRANSLATION_INTERCEPTED_TOO_LATE');
      await cdp('Fetch.fulfillRequest',{
        requestId:params.requestId,responseCode:503,
        responseHeaders:[
          {name:'Content-Type',value:'application/json; charset=utf-8'},
          {name:'Cache-Control',value:'private, no-store'},
          {name:'X-Content-Type-Options',value:'nosniff'},
        ],
        body:Buffer.from(JSON.stringify(editorialTranslationFailure('TRANSLATION_DISABLED'))).toString('base64'),
      });
      blockedTranslationRequests++;
      if(typeof params.networkId==='string'&&params.networkId.length>0)blockedNetworkIds.set(params.networkId,(blockedNetworkIds.get(params.networkId)??0)+1);
    }catch{
      translationBlockingErrors++;
      // A failed fulfilment must never resume a potentially chargeable request.
      try{await cdp('Fetch.failRequest',{requestId:params.requestId,errorReason:'BlockedByClient'});}catch{}
    }
  };
  const listener=event=>{
    let data;try{data=JSON.parse(String(event.data));}catch{return;}
    if(data.method==='Network.requestWillBeSent'){
      const classified=classify(data.params?.request);
      if(classified.mutation)mutations.push({networkId:data.params?.requestId,translation:classified.translation,key:mutationKey(data.params?.requestId,data.params?.request)});
    }
    if(data.method==='Fetch.requestPaused'){
      const job=respond(data.params).catch(()=>{translationBlockingErrors++;}).finally(()=>pending.delete(job));
      pending.add(job);
    }
  };
  ws.addEventListener('message',listener);
  try{
    await cdp('Fetch.enable',{patterns:[
      {urlPattern:route.origin+'/api/*',requestStage:'Request'},
    ]});
  }catch{
    ws.removeEventListener('message',listener);
    throw Error('LIVE_TRANSLATION_BOUNDARY_UNAVAILABLE');
  }
  return Object.freeze({
    readResumption(networkId){return (resumptions.get(networkId)??[]).map(row=>({...row}));},
    async flush(){
      // Each CDP command already has a timeout. Keep draining new pauses arriving during acknowledgements.
      while(pending.size>0)await Promise.all([...pending]);
      const remaining=new Map(blockedNetworkIds);
      let mutatingFirstPartyRequests=mutations.filter(item=>{
        const count=remaining.get(item.networkId)??0;
        if(!item.translation||count===0)return true;
        remaining.set(item.networkId,count-1);return false;
      }).length;
      // Count unexpected pauses even if the corresponding Network event was absent.
      const observedOther=new Map();
      for(const item of mutations)if(!item.translation&&item.key!==null)observedOther.set(item.key,(observedOther.get(item.key)??0)+1);
      for(const key of otherMutationPauses){
        const count=observedOther.get(key)??0;
        if(count>0)observedOther.set(key,count-1);else mutatingFirstPartyRequests++;
      }
      return Object.freeze({
        mutatingFirstPartyRequests,
        blockedTranslationRequests,translationBlockingErrors,
      });
    },
    // Do not disable Fetch while the page is still alive: paused requests must remain blocked until Chrome exits.
    close(){ws.removeEventListener('message',listener);},
  });
}

export function verifyNewsroomRevisions(catalog){
 for(const row of catalog.rows){
  const digest=createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24);
  assert.equal(row.revision,catalog.locale+'-'+digest,'LIVE_NEWSROOM_REVISION_INVALID');
 }
}

export function checkedOfficialRelease(value,expectedSha){
  assert.ok(value?.format==='dlkt-info-public-build-1'&&value.product==='dlkt-info'
    &&typeof value.version==='string'&&/^\d+\.\d+\.\d+$/u.test(value.version)
    &&typeof value.gitCommitSha==='string'&&/^[a-f0-9]{40}$/u.test(value.gitCommitSha)
    &&typeof value.manifestSha256==='string'&&/^[a-f0-9]{64}$/u.test(value.manifestSha256),'LIVE_RELEASE_RECEIPT_INVALID');
  if(expectedSha!==undefined)assert.equal(value.gitCommitSha,expectedSha,'LIVE_RELEASE_CHANGED');
  return value;
}

export async function readOfficialRelease(expectedSha){
  const response=await fetch(ORIGIN+'/release.json',{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10_000)});
  assert.ok(response.ok,'LIVE_RELEASE_RECEIPT_MISSING');
  return checkedOfficialRelease(await response.json(),expectedSha);
}

export function verifyProducerManifest(release,manifestBytes){
  assert.equal(createHash('sha256').update(manifestBytes).digest('hex'),release.manifestSha256,'LIVE_PRODUCER_MANIFEST_MISMATCH');
}

async function main(){
  assert.equal(typeof WebSocket,'function','Node 22 WebSocket required');
  const args=process.argv.slice(2);
  const semantic=args.length?await import('./qa-reading-language.mjs'):null;
  const journey=semantic?.readingJourneyOptions(args);
  const bin=process.env.DLKT_CHROME_BIN??'/usr/bin/google-chrome';
  if(!existsSync(bin))throw Error('LIVE_BROWSER_CHROME_MISSING');
  const profile=mkdtempSync(join(process.env.RUNNER_TEMP??tmpdir(),'dlkt-live-browser-'));
  const destination=join(process.env.RUNNER_TEMP??profile,'dlkt-live-reader');
  mkdirSync(destination,{recursive:true});
  let chrome=null,ws=null,traffic=null,translationBoundary=null;
  const results=[];
  try{
    const receipt=await readOfficialRelease(process.env.DLKT_QA_DEPLOYED_SHA);
    const manifestBytes=readFileSync(new URL('../source/RELEASE-'+receipt.version+'.json',import.meta.url));
    verifyProducerManifest(receipt,manifestBytes);
    const verifySameRelease=async()=>verifyProducerManifest(await readOfficialRelease(receipt.gitCommitSha),manifestBytes);
    const legacy=PRE_DISCOVERY_MANIFESTS.has(receipt.manifestSha256);
    // CI restores the deployed HTML before running the observer, including on pre-promotion PRs.
    const dailyHome=deployedDailyHome(),rollingHome=deployedRollingHome();
    const finiteEdition=semantic?null:await inspectPublicFiniteEdition();
    const countryContext=semantic?null:await inspectPublicCountryContext();
    if(!semantic)writeFileSync(join(destination,'finite-edition.json'),JSON.stringify(finiteEdition,null,2)+'\n',{mode:0o600});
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
    translationBoundary=await installReadOnlyTranslationBoundary(ws,cdp);
    const [browseContract,{validCity}]=await Promise.all([import('../source/public/news-page-contracts.js'),import('../source/public/local-contracts.js')]);
    assert.equal(browseContract.NEWS_MAX_RESPONSE_BYTES,1_572_864);
    traffic=observeBrowseTraffic(ws,cdp,browseContract,validCity,Boolean(semantic),!semantic&&rollingHome?144:48,translationBoundary.readResumption);
    await cdp('Network.enable');await cdp('Page.bringToFront');await cdp('Emulation.setFocusEmulationEnabled',{enabled:true});
    if(semantic){
      await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
      const {publicCity}=await import('./qa-public-city.mjs');
      const cityId=journey.cityId==='rotating'?(await import('./qa-city-rotation.mjs')).rotatingCityId():journey.cityId;
      const city=await publicCity(cityId);
      const report={version:'reader-language-acceptance-1',cityId:city.id,countryCode:city.countryCode,origin:ORIGIN,release:receipt.manifestSha256,gitCommitSha:receipt.gitCommitSha,
        scope:(dailyHome?'Entire finite daily selection':'First page of the recent edition')+' displayed on mobile in the selected city, all categories and sources. Provider POSTs are blocked before delivery. Exact source text requires independent field-language confirmation or an exact revision-bound reviewed brief. The report and editorial queues exclude publisher prose.'};
      const inputs=join(process.env.RUNNER_TEMP??profile,'dlkt-newsroom-inputs');
      mkdirSync(inputs,{recursive:true,mode:0o700});
      const saveStage=(page,queue)=>{
        // Exact CLI input, including source evidence, stays outside the uploaded public report.
        writeFileSync(join(inputs,queue.locale+'.json'),JSON.stringify(page)+'\n',{mode:0o600});
        writeFileSync(join(destination,'queue-'+queue.locale+'.json'),JSON.stringify(queue,null,2)+'\n',{mode:0o600});
      };
      try{Object.assign(report,await semantic.observeReadingJourney({origin:ORIGIN,cdp,traffic,evaluate,pause,city,locales:journey.locales,saveStage,dailyHome,
        recoveryPolicy:{readWitness:readDefaultRecoveryWitness,extendDeadline:defaultRecoveryDeadline,matchRecovery:matchedDefaultRecovery}}));}
      catch(error){report.pass=false;report.status='READING_NOT_MEASURED';report.error=String(error.message).slice(0,180);}
      const boundary=await translationBoundary.flush();
      Object.assign(report,boundary);
      if(boundary.mutatingFirstPartyRequests||boundary.translationBlockingErrors||traffic.exceeded()){report.pass=false;report.status='READING_BOUNDARY_FAILED';}
      await verifySameRelease();
      writeFileSync(join(destination,'reading-language.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
      console.log('DLKT_READING_LANGUAGE_ACCEPTANCE '+JSON.stringify(report));
      if(!report.pass)process.exitCode=1;
      return;
    }
    for(const view of VIEWPORTS){
      const failures=[];
      await cdp('Emulation.setDeviceMetricsOverride',{
        width:view.width,height:view.height,deviceScaleFactor:1,mobile:view.mobile,scale:1,
      });
      await cdp('Emulation.setTouchEmulationEnabled',{enabled:view.mobile,maxTouchPoints:1});
      let seenIds=results.length===0||legacy?[]:await evaluate(cdp,"import('/knowledge-stream.js').then(module=>[...module.readKnowledgeSeen()])");
      let batch=traffic.next();
      await cdp('Page.navigate',{url:ORIGIN+'/'});
      const state=await waitForEdition(cdp,traffic,batch);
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
      let daily=null,browseState=state;
      if(dailyHome){
        await traffic.settle();
        const entry=traffic.entries(batch).filter(row=>!row.canceled&&!row.query.cursor).at(-1);
        daily=checkDailyHome(state,entry);
        seenIds=await evaluate(cdp,"import('/knowledge-stream.js').then(module=>[...module.readKnowledgeSeen()])");
        batch=traffic.next();
        await cdp('Page.navigate',{url:ORIGIN+'/?selection=browse&period=recent'});
        browseState=await waitForEdition(cdp,traffic,batch);
      }
      const defaultBrowse=await inspectDefaultBrowseReader(cdp,traffic,batch,browseState,view,destination,seenIds,legacy,rollingHome&&view.width===390,receipt);
      if(defaultBrowse.status!=='LIVE_DEFAULT_BROWSE_PASS')failures.push('default-browse:'+defaultBrowse.reason);
      results.push({
        viewport:view.width,documentWidth:state.scrollWidth,cards:state.cards,
        sourceLinks:state.sourceLinks,editionState:state.editionState,
        loadingState:state.loadingState,menuTested:view.mobile,
        screenshot:name,daily,defaultBrowse,failures,
      });
    }
    const {mutatingFirstPartyRequests,blockedTranslationRequests,translationBlockingErrors}=await translationBoundary.flush();
    const status=results.every(item=>item.failures.length===0)&&mutatingFirstPartyRequests===0&&translationBlockingErrors===0&&finiteEdition.status==='LIVE_NF_PASS'&&countryContext.status==='LIVE_COUNTRY_CONTEXT_PASS'
      ?'LIVE_READER_PASS':'LIVE_READER_BLOCKED';
    const report={
      version:'dlkt-info-live-browser-smoke-1',status,origin:ORIGIN,release:receipt.manifestSha256,gitCommitSha:receipt.gitCommitSha,
      anonymous:true,mutatingFirstPartyRequests,blockedTranslationRequests,translationBlockingErrors,defaultReader:{selection:dailyHome?'nf':'browse',period:dailyHome?'today':'recent',filter:'all',sourceScope:'all',continuationViewports:[390,1440],maxContinuationActionsPerViewport:2,fullVolumeViewport:rollingHome?390:null,minimumDistinct:rollingHome?500:null,fullVolumeActionLimit:rollingHome?40:null},
      finiteEditionScope:'legacy-explicit-nf-service-contract',finiteEdition,countryContext,viewports:results,
      limitations:[
        'Anonymous public homepage only; no OTP, wallet, payments, precise geolocation or third-party article accuracy checked.',
        'Same-origin POST /api/news-translate is intercepted at the request stage and receives a synthetic TRANSLATION_DISABLED response. Blocked attempts are counted separately; this QA does not verify real translation, provider or storage behavior. Other unsafe same-origin API methods are blocked at request stage and their attempts remain a failing gate.',
        'Country probes use one real approximate connection hint for this GitHub runner and at most two cookie-free country-only edition requests. They do not establish the end user location or worldwide local source coverage.',
        'The separate legacy NF API probe makes exactly one cookie-free public request. It checks the finite NF service and provenance; it is not evidence for the default browse reader and does not fetch original articles or recompute corpus ranking or translation accuracy.',
        'The complete browse view is checked against actual traffic and visible cards. The rolling homepage requires a real 500-distinct-news mobile reading at390px, bounded to40 scroll continuations and124 requests. Other scroll smoke checks retain at most two continuations; neither an API count nor exhaustion is full volume acceptance.',
        'Screenshots and browser DOM checks do not replace human visual review.',
      ],
    };
    await verifySameRelease();
    writeFileSync(join(destination,'report.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
    console.log('DLKT_LIVE_BROWSER_QA '+JSON.stringify(report));
    if(status!=='LIVE_READER_PASS')process.exitCode=1;
  }finally{
    traffic?.close();
    translationBoundary?.close();
    try{ws?.close();}catch{}
    if(chrome&&chrome.exitCode===null){
      try{chrome.kill('SIGTERM');await pause(400);if(chrome.exitCode===null)chrome.kill('SIGKILL');}catch{}
    }
    try{rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
    catch(error){if(!['ENOTEMPTY','EBUSY'].includes(error?.code))throw error;}
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length===3&&process.argv[2]==='--official-sha')console.log((await readOfficialRelease()).gitCommitSha);
  else await main();
}
