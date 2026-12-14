import assert from 'node:assert/strict';

/** Replay the measured 390px sparse-append failure using the exact built
 * continuation function and real DOM geometry. This is a deterministic
 * browser regression, not another live gesture or production acceptance. */
export async function verifyMobileTailReplay({openIsolated,evaluate,browserSource}){
 const start=browserSource.indexOf('async function showNewsPage(focus, input)');
 const end=browserSource.indexOf("required('#discovery').addEventListener('click'",start);
 assert.ok(start>=0&&end>start&&end-start<12_000,'the built continuation owner must be present exactly once');
 assert.equal(browserSource.indexOf('async function showNewsPage(focus, input)',start+1),-1);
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
