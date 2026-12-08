import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';

/** Installed before navigation. Observes real native effects; it never replaces
 * a production API, constructor, stylesheet, source record or rendered card. */
function installMotionProbe(){
 if(location.hostname!=='127.0.0.1')throw Error('DLKT_CARD_MOTION_NON_FIXTURE');
 const selector='#discovery-cards > article[data-news-stream-key]:not([data-knowledge-id])';
 const key=card=>card.dataset.newsStreamKey;
 let frame=null,active=false,expired=false,started=0,budget=5_500,label='',frames=0;
 let instances=new WeakMap(),records=[];
 function sample(){
  if(!active)return;
  frames++;
  for(const card of document.querySelectorAll(selector))for(const animation of card.getAnimations()){
   if(animation.id!=='dlkt-card-enter')continue;
   let record=instances.get(animation);
   if(!record){
    const timing=animation.effect.getTiming();
    record={key:key(card),samples:0,startTime:null,minTime:Infinity,maxTime:-Infinity,minY:Infinity,maxY:-Infinity,
     pendingAtFirstSample:animation.pending,readyState:'pending',readyError:null,cancelled:false,detachedOnCancel:false,
     duration:timing.duration,iterations:timing.iterations,fill:timing.fill,easing:timing.easing,
     keyframes:animation.effect.getKeyframes().map(value=>({offset:value.offset,transform:value.transform,opacity:value.opacity}))};
    instances.set(animation,record);records.push(record);
    // Observe the original ready promise. A native cancel event resets times,
    // so its currentTime cannot establish that playback had never started.
    const observed=record;
    animation.ready.then(()=>{observed.readyState='resolved';if(Number.isFinite(animation.startTime))observed.startTime??=animation.startTime;},
     error=>{observed.readyState='rejected';observed.readyError=error?.name??'UnknownError';});
    animation.addEventListener('cancel',()=>{observed.cancelled=true;observed.detachedOnCancel=!card.isConnected;},{once:true});
   }
   record.samples++;
   if(Number.isFinite(animation.startTime))record.startTime??=animation.startTime;
   if(Number.isFinite(animation.currentTime)){record.minTime=Math.min(record.minTime,animation.currentTime);record.maxTime=Math.max(record.maxTime,animation.currentTime);}
   const transform=getComputedStyle(card).transform,y=transform==='none'?0:new DOMMatrix(transform).m42;
   record.minY=Math.min(record.minY,y);record.maxY=Math.max(record.maxY,y);
  }
  if(performance.now()-started>=budget){expired=true;active=false;frame=null;return;}
  frame=requestAnimationFrame(sample);
 }
 const stop=()=>{active=false;if(frame!==null)cancelAnimationFrame(frame);frame=null;};
 const read=()=>({label,frames,elapsed:performance.now()-started,expired,records:records.map(row=>({...row,progress:row.maxTime-row.minTime,movement:row.maxY-row.minY})),
  media:{coarse:matchMedia('(pointer:coarse)').matches,noHover:matchMedia('(hover:none)').matches,reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,touchPoints:navigator.maxTouchPoints},
  activeEffects:document.getAnimations().filter(animation=>animation.id==='dlkt-card-enter').length,
  documentWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth});
 window.__dlktCardMotionQA={
  start(name,limit=5_500){stop();label=name;budget=limit;frames=0;records=[];instances=new WeakMap();expired=false;started=performance.now();active=true;frame=requestAnimationFrame(sample);return true;},
  finish(){stop();return read();},
  snapshot:read,
  stop,
 };
 window.__dlktCardMotionQA.start('initial');
}

function cardMotionPageState(){
 const picker=document.querySelector('#home-news-category'),selectedLabel=picker?.selectedOptions[0]?.textContent?.split(' · ')[0]??'';
 const appliedLabel=document.querySelector('#home-news-selection')?.textContent?.split(' · ')[0]??'';
 const nodes=[...document.querySelectorAll('#discovery-cards > article[data-news-stream-key]:not([data-knowledge-id])')];
 return{language:document.documentElement.lang,theme:document.documentElement.dataset.readerTheme,
   filter:picker?.value,filterApplied:!document.querySelector('#home-news-options')?.open&&selectedLabel!==''&&selectedLabel===appliedLabel,
  busy:document.querySelector('#discovery-cards')?.getAttribute('aria-busy'),selection:document.querySelector('#discovery-cards')?.dataset.newsSelection,count:nodes.length,scrollY,
  nodes:nodes.map(card=>{const box=card.getBoundingClientRect();return{key:card.dataset.newsStreamKey,state:card.dataset.readerCardMotion??null,
   top:box.top,bottom:box.bottom,width:box.width,height:box.height,connected:card.isConnected,opacity:getComputedStyle(card).opacity,transform:getComputedStyle(card).transform};})};
}
function feedbackProbe(key){
 const card=[...document.querySelectorAll('#discovery-cards > article[data-news-stream-key]')].find(node=>node.dataset.newsStreamKey===key);
 if(!card)return null;
 const box=card.getBoundingClientRect(),style=getComputedStyle(card),x=Math.max(2,Math.min(innerWidth-2,box.left+12));
 const y=Math.max(100,box.top+12),hit=document.elementFromPoint(x,y);
 return{key,pressed:card.dataset.readerCardPressed??null,focused:card.contains(document.activeElement),hovered:card.matches(':hover'),
  border:style.borderColor,shadow:style.boxShadow,opacity:style.opacity,transform:style.transform,
  x,y,hit:Boolean(hit&&card.contains(hit)),inViewport:box.top>=0&&box.bottom<=innerHeight-65,
  active:card.getAnimations().filter(animation=>animation.id==='dlkt-card-enter').length};
}
export function assertFiniteProgress(report,{mobile}){
 assert.equal(report.expired,false,'the bounded native probe is completed before its deadline');
 assert.equal(report.media.coarse,mobile,'actual primary pointer media matches the scenario');
 assert.equal(report.media.noHover,mobile,'actual hover media matches the scenario');
 assert.equal(report.media.touchPoints>0,mobile);
 assert.equal(report.media.reduced,false);
 assert.ok(report.documentWidth<=report.viewportWidth+2,'entry motion cannot create horizontal overflow');
 const progressed=report.records.filter(row=>Number.isFinite(row.startTime)&&row.readyState==='resolved'&&row.samples>=3&&row.progress>=32&&row.movement>.5);
 const preStartAbort=row=>row.startTime===null&&row.pendingAtFirstSample===true&&row.readyState==='rejected'&&row.readyError==='AbortError'
  &&row.cancelled===true&&row.detachedOnCancel===true&&row.minTime===0&&row.maxTime===0&&row.progress===0&&row.movement===0;
 assert.ok(progressed.length>0,'at least one real article effect progresses across rendered frames: '+JSON.stringify(report));
 for(const row of report.records){
  assert.equal(row.duration,240);assert.equal(row.iterations,1);assert.equal(row.fill,'none');
  assert.equal(row.easing.replace(/\s+/gu,''),'cubic-bezier(0.22,1,0.36,1)');
  assert.ok(Number.isFinite(row.startTime)||(preStartAbort(row)&&progressed.some(next=>next!==row&&next.key===row.key)),
   'every effect runs natively or is a confirmed pre-start detached cancellation with a progressing replacement: '+JSON.stringify(row));
  assert.equal(row.keyframes.length,2);
  assert.equal(row.keyframes[0].transform,'translateY(8px)');assert.equal(row.keyframes[1].transform,'translateY(0px)');
  assert.equal(Number(row.keyframes[0].opacity),.94);assert.equal(Number(row.keyframes[1].opacity),1);
 }
 for(const key of new Set(report.records.map(row=>row.key))){
  const attempts=report.records.filter(row=>row.key===key);
  assert.ok(attempts.length<=2,'one identity has at most one pre-start replacement retry');
  if(attempts.length===2){
   assert.equal(preStartAbort(attempts[0]),true,'the first attempt must be cancelled before native playback');
   assert.ok(progressed.includes(attempts[1]),'only the later replacement may prove native progress for the identity');
  }
 }
 return progressed[0];
}

/** Real shipped page/controller over the existing bounded loopback news corpus. */
export async function verifyCardMotion({openIsolated,origin,fixture,evaluate,loaded,focusSelector,keyboard,pause,outputDir}){
 assert.equal(new URL(origin).hostname,'127.0.0.1');
 const formats=[{width:390,height:844,mobile:true},{width:1440,height:900,mobile:false}],observations=[];
 const selectorFor=key=>'#discovery-cards > article[data-news-stream-key='+JSON.stringify(key)+']';
 await fixture.owned.activate(20,{motion:true});fixture.owned.setMode('negative');fixture.loading.set('ready');
 const explicitCategory='13000000';
 const selected=await fixture.owned.browse(explicitCategory);assert.equal(selected.count,20,'the actual service exposes twenty distinct synthetic Science originals for explicit browsing');
 try{
  for(const format of formats){
   const isolated=await openIsolated(),{call}=isolated;let preload=null;
   const read=()=>evaluate(call,'('+cardMotionPageState.toString()+')()');
   const start=label=>evaluate(call,'window.__dlktCardMotionQA.start('+JSON.stringify(label)+')');
   const finish=async()=>{
    // Browser frame progress, not host sleep duration, determines completion.
    // Keep the original RAF records and deadline while finite effects settle.
    for(let attempt=0;attempt<40;attempt++){
     const state=await evaluate(call,'window.__dlktCardMotionQA.snapshot()');
     assert.equal(state.expired,false,'settling cannot outlive the original RAF capture');
     assert.ok(Number.isFinite(state.elapsed)&&state.elapsed>=0&&state.elapsed<=5_500,'settling retains the original bounded capture deadline');
     if(state.activeEffects===0)break;
     await pause(25);
    }
    const report=await evaluate(call,'window.__dlktCardMotionQA.finish()');
    assert.equal(report.expired,false,'every capture, including a no-motion result, must finish within its RAF deadline');
    assert.ok(Number.isFinite(report.elapsed)&&report.elapsed>=0&&report.elapsed<=5_500,'the capture elapsed time is finite and bounded');
    assert.ok(report.frames>=3,'a no-motion result requires multiple observed browser frames');
    assert.equal(report.activeEffects,0,'finite effects must settle within the bounded native wait: '+JSON.stringify(report));
    return report;
   };
   const feedback=key=>evaluate(call,'('+feedbackProbe.toString()+')('+JSON.stringify(key)+')');
   async function waitReader(language='ro'){
    let state=null;
    for(let attempt=0;attempt<80;attempt++){
     state=await read();
     if(state.count===20&&state.selection==='browse'&&state.filter===explicitCategory&&state.filterApplied&&state.busy==='false'&&state.language===language&&state.nodes.every(node=>node.state!==null))return state;
     await pause(50);
    }
    throw Error('DLKT_CARD_MOTION_READER_TIMEOUT_'+JSON.stringify(state));
   }
   async function selectScience(language='ro',{observeInitialMotion=false}={}){
    let state=null;
    for(let attempt=0;attempt<80;attempt++){
     state=await read();if(state.count===20&&state.selection==='browse'&&state.filter==='complete'&&state.filterApplied&&state.busy==='false'&&state.language===language)break;
     if(attempt===79)throw Error('DLKT_CARD_MOTION_INITIAL_BROWSE_TIMEOUT_'+JSON.stringify(state));await pause(50);
    }
    // Opening the filter can replace the first cards. Let their real entry
    // effects finish in the original capture before simulating that second action.
    if(observeInitialMotion){
     for(let attempt=0;attempt<60;attempt++){
      const capture=await evaluate(call,'window.__dlktCardMotionQA.snapshot()');
      assert.equal(capture.expired,false,'initial motion must stay inside the original capture deadline');
      if(capture.records.length&&capture.activeEffects===0)break;
      if(attempt===59)throw Error('DLKT_CARD_MOTION_INITIAL_EFFECTS_DID_NOT_SETTLE');
      await pause(25);
     }
    }
    await focusSelector(call,'#home-news-category');
    await evaluate(call,'(()=>{const picker=document.getElementById("home-news-category");picker.value='+JSON.stringify(explicitCategory)+';picker.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
    // Keep the original bounded preload capture: initial all-category articles are real
    // first entries and must remain observed when category browsing retains them.
    await focusSelector(call,'#home-news-apply');await keyboard(call,'Enter');
   }
   async function unseen(){
    const state=await read(),target=state.nodes.find(node=>node.state==='pending'&&node.top>format.height+24);
    assert.ok(target,'an actual not-yet-entered report exists below the viewport');
    assert.ok(target.top<state.scrollY+12_000&&target.height>0,'the controlled journey is bounded');
    return target;
   }
   async function advance(target){
    const strokes=[];
    for(let step=0;step<8;step++){
     const state=await read(),card=state.nodes.find(node=>node.key===target.key);
     assert.ok(card,'target identity remains in the real reader');
     if(card.state==='seen'&&card.top<format.height-150&&card.bottom>150)return strokes;
     const length=Math.max(48,Math.min(format.height*.42,card.top-format.height*.35));
     const x=Math.round(format.width/2),y=Math.round(format.height*.76),before=state.scrollY;
     if(format.mobile){
      let touching=false;
      try{
       await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:0}]});touching=true;
       for(let frame=1;frame<=10;frame++){await pause(16);await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-length*frame/10,id:0}]});}
       await pause(200);
      }finally{if(touching)await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
     }else await call('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:length});
     await pause(90);const after=(await read()).scrollY;
     assert.ok(after>before+1,'real pointer input advances the page without test-side scroll replacement');
     strokes.push({before,after,requested:length});
    }
    throw Error('DLKT_CARD_MOTION_ENTRY_JOURNEY_TIMEOUT_'+JSON.stringify(strokes));
   }
   try{
    await call('Page.bringToFront');await call('Emulation.setFocusEmulationEnabled',{enabled:true});
    await call('Emulation.setDeviceMetricsOverride',{width:format.width,height:format.height,deviceScaleFactor:1,mobile:format.mobile,scale:1});
    await call('Emulation.setTouchEmulationEnabled',{enabled:format.mobile,maxTouchPoints:1});
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    const script=await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+installMotionProbe.toString()+')()'});preload=script.identifier;
    await call('Page.navigate',{url:origin+'/?selection=browse&period=recent&lang=ro'});await loaded(call);await selectScience('ro',{observeInitialMotion:true});await waitReader();await pause(320);
    const initial=await finish(),definition=assertFiniteProgress(initial,format);
    assert.equal(initial.activeEffects,0,'finite initial effects finish without a retained animation loop');
    const original=await read();

    const target=await unseen();await start('viewport-entry');
    const strokes=await advance(target);await pause(300);
    const entry=await finish();assertFiniteProgress(entry,format);
    assert.ok(entry.records.some(row=>row.key===target.key&&row.samples>=3&&row.progress>=32&&row.movement>.5),'native scrolling reveals the selected unseen article');
    assert.equal(entry.activeEffects,0);

    // All feedback states come from native input and the shipped stylesheet.
    // Focusing a card can reveal other, previously unseen cards. Observe and
    // settle that distinct interaction before testing locale/theme replay.
    await start('pointer-and-focus-feedback');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});await pause(190);
    const resting=await feedback(target.key);assert.ok(resting?.hit,'the actual article surface is reachable');
    let indicated;
    if(format.mobile){
     await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:resting.x,y:resting.y,id:0}]});
     try{await pause(190);indicated=await feedback(target.key);assert.equal(indicated.pressed,'true');}
     finally{await call('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});}
     assert.equal((await feedback(target.key)).pressed,null,'native pointer cancellation clears the touch state');
    }else{
     await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:resting.x,y:resting.y});await pause(190);
     indicated=await feedback(target.key);assert.equal(indicated.hovered,true);
    }
    assert.notEqual(indicated.shadow,resting.shadow,'pointer interaction paints the actual card surface');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await focusSelector(call,selectorFor(target.key)+' .source-link');await pause(190);
    const focused=await feedback(target.key);
    assert.equal(focused.focused,true);assert.equal(focused.shadow,indicated.shadow);assert.equal(focused.border,indicated.border);
    assert.equal(focused.active,0,'focused reading stays geometrically still');
    await evaluate(call,'(()=>{document.activeElement?.blur();return true;})()');

    const feedbackTrace=await finish();
    // Keep an actual prior DOM reference while the real language handler replaces cards.
    const beforeRerender=await read(),seenKeys=beforeRerender.nodes.filter(node=>node.state==='seen').map(node=>node.key);
    const tracked=target.key;
    await evaluate(call,'(()=>{window.__dlktMotionPriorCard=[...document.querySelectorAll("#discovery-cards > article[data-news-stream-key]")].find(node=>node.dataset.newsStreamKey==='+JSON.stringify(tracked)+');return true;})()');
    await start('locale-and-theme');
    await evaluate(call,'(()=>{const picker=document.querySelector("#reader-language");picker.value="en";picker.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
    const translated=await waitReader('en');
    assert.deepEqual(translated.nodes.map(node=>node.key).sort(),original.nodes.map(node=>node.key).sort(),'changing the reading language retains the same real source identities');
    const replaced=await evaluate(call,'(()=>{const next=[...document.querySelectorAll("#discovery-cards > article[data-news-stream-key]")].find(node=>node.dataset.newsStreamKey==='+JSON.stringify(tracked)+');return Boolean(next&&next!==window.__dlktMotionPriorCard&&!window.__dlktMotionPriorCard.isConnected);})()');
    assert.equal(replaced,true,'this check crosses an actual DOM replacement by the production renderer');
    const themeBefore=translated.theme;
    await focusSelector(call,'#reader-theme-toggle');await keyboard(call,'Enter');await keyboard(call,'Escape');await pause(320);
    const themeAfter=(await read()).theme;assert.notEqual(themeAfter,themeBefore,'the production theme control was exercised');
    const rerender=await finish();assert.equal(rerender.expired,false);
    assert.equal(rerender.records.filter(row=>seenKeys.includes(row.key)).length,0,'seen identities never replay after real locale and theme changes');
    await evaluate(call,'(()=>{delete window.__dlktMotionPriorCard;return true;})()');

    const focusTarget=await unseen();await start('focused-entry');
    await focusSelector(call,selectorFor(focusTarget.key)+' .source-link');await pause(320);
    const focusEntry=await finish(),focusState=await feedback(focusTarget.key);
    assert.equal(focusState.focused,true);assert.equal(focusState.active,0);
    assert.equal(focusEntry.records.filter(row=>row.key===focusTarget.key).length,0,'focusing an unseen real report does not move it under the keyboard');
    await evaluate(call,'(()=>{document.activeElement?.blur();return true;})()');

    // A real reload supplies a fresh reduced-motion document with unseen cards.
    // It does not pretend that the per-visit identity memory survives navigation.
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const oldTime=await evaluate(call,'performance.timeOrigin');await call('Page.reload',{ignoreCache:true});
    let reloaded=false;
    for(let attempt=0;attempt<80;attempt++){
     try{reloaded=await evaluate(call,'document.readyState==="complete"&&performance.timeOrigin!=='+JSON.stringify(oldTime));}
     catch(error){if(!/^DLKT_UI_(?:CDP_|EVAL_FAILED)/u.test(String(error?.message??'')))throw error;}
     if(reloaded)break;await pause(50);
    }
    assert.equal(reloaded,true,'reduced-motion acceptance observes the new reload document');
    await selectScience('en');await waitReader('en');await pause(320);
    const reducedInitial=await finish();
    assert.equal(reducedInitial.media.reduced,true);assert.equal(reducedInitial.records.length,0);assert.equal(reducedInitial.activeEffects,0);
    const reducedTarget=await unseen();await start('reduced-motion-entry');
    const reducedStrokes=await advance(reducedTarget);await pause(300);
    const reduced=await finish(),reducedState=await feedback(reducedTarget.key);
    assert.equal(reduced.media.reduced,true);assert.equal(reduced.records.length,0);assert.equal(reduced.activeEffects,0);
    assert.equal(reducedState.opacity,'1');assert.equal(reducedState.transform,'none');
    assert.equal(reduced.expired,false);assert.ok(reduced.documentWidth<=format.width+2);
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await start('reduced-motion-return');await pause(320);
    const restored=await finish();assert.equal(restored.records.filter(row=>row.key===reducedTarget.key).length,0,'reenabling motion does not replay a report already read in reduced-motion mode');

    const image=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
    assert.ok(typeof image==='string'&&image.length>1_000);
    const screenshot='dlkt-card-motion-'+format.width+'.png';writeFileSync(join(outputDir,screenshot),Buffer.from(image,'base64'),{mode:0o600});
    observations.push({viewport:format.width,mobile:format.mobile,definition,initial,entry,target:target.key,strokes,
     feedback:{resting,indicated,focused,pointerCancellation:format.mobile,trace:feedbackTrace},rerender:{actualReplacement:replaced,seenKeys,trace:rerender,themeBefore,themeAfter},
     focusEntry:{key:focusTarget.key,state:focusState,trace:focusEntry},reduced:{freshReload:true,initial:reducedInitial,key:reducedTarget.key,state:reducedState,strokes:reducedStrokes,trace:reduced,restored},screenshot});
   }catch(error){
    try{
     const diagnostic=await evaluate(call,'({state:('+cardMotionPageState.toString()+')(),probe:window.__dlktCardMotionQA?.snapshot()??null})');
     console.error('DLKT_CARD_MOTION_FAILURE '+JSON.stringify({viewport:format.width,diagnostic}));
     const image=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
     if(typeof image==='string')writeFileSync(join(outputDir,'failed-card-motion-'+format.width+'.png'),Buffer.from(image,'base64'),{mode:0o600});
    }catch{/* Preserve the original native assertion. */}
    throw error;
   }finally{
    try{await evaluate(call,'(()=>{window.__dlktCardMotionQA?.stop();delete window.__dlktMotionPriorCard;return true;})()');if(preload)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload});}catch{/* The isolated context is still closed below. */}
    await isolated.close();
   }
  }
  assert.deepEqual(observations[0].definition.keyframes,observations[1].definition.keyframes,'mobile and desktop run the same actual keyframes');
  assert.equal(observations[0].definition.duration,observations[1].definition.duration);
  const result={status:'CARD_MOTION_BROWSER_PASS',scope:'unchanged compiled reader and twenty clearly synthetic Science records admitted by the real corpus service, selected through the actual category dialog; native Chromium, not Safari',observations};
  writeFileSync(join(outputDir,'card-motion-report.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});
  console.log('DLKT_CARD_MOTION_QA '+JSON.stringify(result));return result;
 }finally{fixture.owned.reset();fixture.loading.set('ready');}
}
