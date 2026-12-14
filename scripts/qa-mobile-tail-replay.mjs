import assert from 'node:assert/strict';

/** Replay the measured 390px sparse-append failure using the exact built
 * continuation function and real DOM geometry. This is a deterministic
 * browser regression, not another live gesture or production acceptance. */
export async function verifyMobileTailReplay({openIsolated,evaluate,browserSource}){
 const signature='async function showNewsPage(';
 const start=browserSource.indexOf(signature);
 const end=browserSource.indexOf("required('#discovery').addEventListener('click'",start);
 assert.ok(start>=0&&end>start&&end-start<12_000,'the built continuation owner must be present exactly once');
 assert.equal(browserSource.indexOf(signature,start+1),-1);
 const continuation=browserSource.slice(start,end);
 const isolated=await openIsolated(),call=isolated.call;
 const scenarios=[];
 try{
  await call('Page.bringToFront');
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,scale:1});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const html='<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}html{overflow-anchor:none;scroll-behavior:auto}body{margin:0}#discovery-cards{display:flex;flex-direction:column;gap:14px}article{height:470px;flex-shrink:0}#home-more-controls{margin-top:12px;height:77px}#support{height:2000px}</style><body data-entry-view="start"><main id="discovery-cards"></main><div id="home-more-controls"><button id="home-more-button">More</button></div><div id="support"></div></body>';
  const tree=await call('Page.getFrameTree');
  for(const [deferred,mode] of [[false,'skipped'],[true,'skipped'],[false,'visible'],[false,'away'],[false,'up']]){
   await call('Page.setDocumentContent',{frameId:tree.frameTree.frame.id,html});
   const expression='(async()=>{'+
    'const deferred='+JSON.stringify(deferred)+',mode='+JSON.stringify(mode)+';'+
    'const target=document.querySelector("#discovery-cards");'+
    'const makeArticle=(key,height)=>{const a=document.createElement("article");a.dataset.newsStreamKey=key;a.style.height=height+"px";a.textContent=key;return a;};'+
    'for(let i=0;i<380;i++)target.append(makeArticle("original-"+i,i===379?Math.max(1,184234-379*484):470));'+
    'const originals=[...target.children],added=makeArticle("new-381",484),controls=document.querySelector("#home-more-controls");'+
    'scrollTo(0,184237);const initial={scroll:scrollY,controlsTop:controls.getBoundingClientRect().top,tailBottom:originals.at(-1).getBoundingClientRect().bottom,width:innerWidth,height:innerHeight};'+
    'let state={items:originals,loading:false,error:null,limitReached:false,canContinue:true,page:{nextCursor:"fixture"}},ready=false,focusAfterNewsroomPresentation=null,newsInteractionRevision=0;'+
    'const required=s=>document.querySelector(s),getLocale=()=>"en",newsSourceScope="all",newsFilter="all",newsPeriod="recent",contextualCity=null,contextualCountry="US",announcement={},tr=x=>x;'+
    'const newsContinuation={view:()=>state,next:async()=>{state={...state,items:[...originals,added]};if(mode==="away")newsInteractionRevision++;}};'+
    'const renderDiscovery=()=>{if(deferred&&!ready){target.dataset.newsroomReadings="pending";return;}if(!added.isConnected){added.style.marginTop="88px";target.append(added);}target.dataset.newsroomReadings="ready";scrollTo(0,mode==="up"?184100:mode==="visible"?184400:185314);};'+
    continuation+
    'await showNewsPage(false);const pending=deferred?target.children.length:null;if(deferred){ready=true;renderDiscovery();focusAfterNewsroomPresentation?.();}'+
    'const rect=added.getBoundingClientRect();return {initial,pending,scroll:scrollY,tailTop:added.isConnected?rect.top:null,tailBottom:added.isConnected?rect.bottom:null,visible:added.isConnected&&rect.bottom>0&&rect.top<innerHeight,prefix:originals.every((node,index)=>node.isConnected&&target.children[index]===node),count:target.children.length,focusUnchanged:document.activeElement===document.body};})()';
   const result=await evaluate(call,expression);
   assert.deepEqual(result.initial,{scroll:184237,controlsTop:9,tailBottom:-3,width:390,height:844},'the recorded native continuation geometry must be reproduced before the simulated displacement');
   assert.equal(result.prefix,true,'all 380 original nodes remain mounted and in order');
   assert.equal(result.focusUnchanged,true,'automatic continuation must not steal focus');
   if(mode==='away'){
    assert.equal(result.count,380);assert.equal(result.scroll,184237);
   }else{
    assert.equal(result.count,381);assert.equal(result.visible,true,'the actual appended report must be visible after replay');
    if(mode==='skipped'){
     assert.equal(result.tailTop,0);assert.equal(result.tailBottom,484);
     assert.equal(result.scroll,184336);
     if(deferred)assert.equal(result.pending,380,'no reveal occurs before deferred presentation');
    }else assert.equal(result.scroll,mode==='up'?184100:184400,'a deliberate move or already visible tail must not be overridden');
   }
   scenarios.push({mode,deferred,...result});
  }
  return {status:'MOBILE_TAIL_REPLAY_PASS',scope:'Measured geometry replay in isolated Chromium using the exact built continuation; controlled offsets, no live acquisition or gesture claim.',scenarios};
 }finally{await isolated.close();}
}

/** Keep native scroll anchoring enabled. Compare the observed footer jump with
 * the exact production append helper, in immediate and deferred presentations. */
export async function verifyMobileAppendAnchoringReplay({openIsolated,evaluate,browserSource,appendBoundarySource,settlementSource}){
 const signature='async function showNewsPage(',start=browserSource.indexOf(signature),end=browserSource.indexOf("required('#discovery').addEventListener('click'",start);
 assert.ok(start>=0&&end>start&&end-start<12_000);assert.equal(browserSource.indexOf(signature,start+1),-1);
 const continuation=browserSource.slice(start,end),append=appendBoundarySource.replace(/^export /gmu,''),settlement=settlementSource.replace(/^export /gmu,'');
 assert.match(append,/function captureNewsAppendBoundary\(/u);assert.match(settlement,/function beginNewsScrollSettlement\(/u);
 const isolated=await openIsolated(),call=isolated.call,scenarios=[];
 try{
  await call('Page.bringToFront');await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,scale:1});
  const html='<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}html{scroll-behavior:auto}body{margin:0}#discovery-cards{display:flex;flex-direction:column;gap:14px;--news-columns:1}article{flex-shrink:0}#home-more-controls{margin-top:12px;height:77px}#support{height:1357.390625px}#support p{height:48px;margin:0}</style><body data-entry-view="start"><main id="discovery-cards" data-news-language="en" data-source-scope="all" data-news-selection="browse"></main><div id="home-more-controls"><button id="home-more-button">More</button></div><div id="support">'+Array.from({length:28},(_,index)=>'<p>Footer anchor row '+index+'</p>').join('')+'</div></body>';
  const frame=(await call('Page.getFrameTree')).frameTree.frame.id;
  for(const deferred of [false,true])for(const recovery of [false,true]){
   await call('Page.setDocumentContent',{frameId:frame,html});
   const expression='(async()=>{'+
    'const deferred='+JSON.stringify(deferred)+',recovery='+JSON.stringify(recovery)+';'+
    'const target=document.getElementById("discovery-cards"),control=document.getElementById("home-more-controls"),events=[];'+
    'const make=(key,height)=>{const n=document.createElement("article");n.dataset.newsStreamKey=key;n.style.height=height+"px";n.textContent=key;return n;};'+
    'const originals=Array.from({length:321},(_,i)=>make("original-"+i,i===320?586.609375:464));target.append(...originals);'+
    'const added=Array.from({length:31},(_,i)=>make("added-"+i,i===30?498.453125:516));added[0].style.marginTop="88px";'+
    'const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));'+
    'const geometry=()=>{const c=control.getBoundingClientRect(),old=originals.at(-1).getBoundingClientRect(),tail=added.at(-1).getBoundingClientRect();return {scroll:scrollY,controlTop:c.top,controlDocumentTop:c.top+scrollY,oldBottom:old.bottom,oldDocumentBottom:old.bottom+scrollY,tailBottom:added.at(-1).isConnected?tail.bottom:null};};'+
    'scrollTo(0,153559);await frame();const initial=geometry();'+
    'let state={items:originals,loading:false,error:null,limitReached:false,canContinue:true,manualContinuation:true,page:{nextCursor:"before"}},ready=!deferred,focusAfterNewsroomPresentation=null,newsInteractionRevision=0;'+
    'const required=selector=>document.querySelector(selector),getLocale=()=>"en",newsSourceScope="all",newsFilter="all",newsPeriod="recent",contextualCity=null,contextualCountry="US";'+
    append+'\n'+settlement+'\n'+
    'const renderDiscovery=()=>{if(!ready){target.dataset.newsroomReadings="pending";return;}if(!added[0].isConnected){const before=geometry(),restore=recovery?captureNewsAppendBoundary(target,control,state.items.map(node=>node.dataset.newsStreamKey)):null;target.append(...added);target.dataset.newsroomReadings="ready";getComputedStyle(target).getPropertyValue("--news-columns");const afterLayout=geometry();restore?.();events.push({before,afterLayout,afterRestoration:geometry(),captured:typeof restore==="function"});}const present=focusAfterNewsroomPresentation;focusAfterNewsroomPresentation=null;present?.();};'+
    'const newsContinuation={view:()=>state,next:async()=>{scrollTo(0,154069);await frame();await new Promise(resolve=>setTimeout(resolve,400));state={...state,items:[...originals,...added],manualContinuation:false,page:{nextCursor:"after"}};queueMicrotask(renderDiscovery);}};'+
    continuation+'\n'+
    'await showNewsPage(false,{touch:null});if(deferred){ready=true;renderDiscovery();}const immediate=geometry();await frame();return {deferred,recovery,initial,events,immediate,final:geometry(),nativeAnchoring:getComputedStyle(document.documentElement).overflowAnchor,prefix:originals.every((node,index)=>node.isConnected&&target.children[index]===node),count:target.children.length,focusUnchanged:document.activeElement===document.body};})()';
   const result=await evaluate(call,expression);scenarios.push(result);console.log('DLKT_NATIVE_APPEND_REPLAY '+JSON.stringify(result));
   assert.equal(result.nativeAnchoring,'auto','the regression must retain native browser anchoring');
   assert.equal(result.count,352);assert.equal(result.prefix,true);assert.equal(result.focusUnchanged,true);assert.equal(result.events.length,1);
   const event=result.events[0];assert.equal(event.before.scroll,154069);assert.ok(Math.abs(event.before.oldBottom+522.390625)<=1);
   assert.ok(event.afterLayout.scroll-event.before.scroll>2*844,'the real browser must reproduce the large native anchor jump');
   assert.ok(event.afterLayout.tailBottom<0,'the native jump puts all 31 new cards above the viewport');
   assert.ok(Math.abs(event.afterLayout.oldDocumentBottom-event.before.oldDocumentBottom)<=1,'the original boundary stays in place in the document');
   if(recovery){
    assert.equal(event.captured,true);assert.equal(event.afterRestoration.scroll,event.before.scroll);
    assert.equal(result.final.scroll,event.before.scroll);assert.ok(result.final.tailBottom>844,'the appended tail remains reachable after native rendering completes');
    assert.ok(Math.abs(result.final.oldBottom-event.before.oldBottom)<=1,'the genuine pre-append reading position is retained');
   }else{
    assert.equal(event.captured,false);assert.ok(result.final.tailBottom<0,'the exact baseline failure must remain reproducible without the helper');
   }
  }
  return {status:'MOBILE_NATIVE_APPEND_ANCHORING_PASS',scope:'Isolated Chrome with native anchoring enabled, exact built continuation and append helper, controlled data and offsets; no live acquisition or trusted-touch volume claim.',scenarios};
 }finally{await isolated.close();}
}
