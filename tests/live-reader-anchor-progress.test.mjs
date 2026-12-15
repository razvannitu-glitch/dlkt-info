import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {nativeGestureProgress,defaultReaderVolume,defaultScrollStride,defaultScrollGeometry,defaultReadingAnchor,
 captureDefaultControlRecovery,readDefaultControlRecovery,defaultControlRecoveryProgress} from '../scripts/qa-live-reader.mjs';

function observed529(){
 // Native run529/action14 exact recorded top/scroll/documentY, viewport, stride
 // and ending counters. The starting counters AND anchor bottom are controlled
 // witnesses: the old artifact did not retain them. This is not retrospective
 // acceptance of that run or a claim about which element changed height.
 const before={top:-6.890625,bottom:300,scroll:127598,documentY:127591.109375};
 const after={top:-497.140625,bottom:-190.25,scroll:127517,documentY:127019.859375};
 const anchor={key:'article:264b84c37bed812bcb45456d',scope:'visible',sameNode:true,before};
 const start={scroll:before.scroll,height:844,width:390,visible:true,reset:false,near:false,trusted:100,positiveScrolls:118,anchor:{...anchor,after:before}};
 const end={scroll:after.scroll,height:844,width:390,visible:true,reset:false,near:false,trusted:110,positiveScrolls:130,anchor:{...anchor,after},scrollQuietMs:200};
 return {start,end,stride:506};
}

test('native529 same-visible-node forward stroke is independent of the later continuation admission',()=>{
 const {start,end,stride}=observed529();
 assert.equal(start.anchor.before.top-end.anchor.after.top,490.25);
 assert.equal(end.scroll-start.scroll,-81);
 assert.equal(nativeGestureProgress(start,end,false,stride),'anchor-compensated');
 assert.equal(nativeGestureProgress(start,{...end,near:true},false,stride),'anchor-compensated');
 assert.equal(nativeGestureProgress(start,end,true,stride),'anchor-compensated');
 assert.equal(defaultReaderVolume(988,279).status,'SCROLL_UNVERIFIED','stroke progress never substitutes for 500 real news cards');
});

test('compensated stroke requires a real visible origin, stable viewport and bounded native input',()=>{
 const cases=[
  ['missing scope',f=>{delete f.start.anchor.scope;}],
  ['boundary scope',f=>{f.start.anchor.scope=f.end.anchor.scope='continuation-boundary';}],
  ['hidden document',f=>{f.start.visible=false;}],
  ['hidden ending document',f=>{f.end.visible=false;}],
  ['above viewport',f=>{f.start.anchor.before.bottom=f.end.anchor.before.bottom=0;}],
  ['below viewport',f=>{const mark={top:844,bottom:1000,scroll:f.start.scroll,documentY:f.start.scroll+844};f.start.anchor.before=mark;f.end.anchor.before=mark;}],
  ['missing bottom',f=>{delete f.start.anchor.before.bottom;}],
  ['invalid rectangle',f=>{f.start.anchor.before.bottom=f.end.anchor.before.bottom=-10;}],
  ['changed viewport',f=>{f.end.height=900;}],
  ['changed width',f=>{f.end.width=400;}],
  ['missing viewport',f=>{delete f.start.height;}],
  ['missing actual stroke',f=>{f.stride=undefined;}],
  ['invalid stroke',f=>{f.stride=NaN;}],
  ['zero stroke',f=>{f.stride=0;}],
  ['stroke beyond viewport',f=>{f.stride=845;}],
 ];
 for(const [name,mutate]of cases){const f=observed529();mutate(f);assert.equal(nativeGestureProgress(f.start,{...f.end,near:true},true,f.stride),null,name);}
});

test('compensation cannot use stale/untrusted input, a reset or a different original mark',()=>{
 const cases=[
  ['no fresh input',f=>{f.end.trusted=f.start.trusted;}],
  ['no positive scroll event',f=>{f.end.positiveScrolls=f.start.positiveScrolls;}],
  ['invalid input counter',f=>{f.start.trusted=-1;}],
  ['invalid scroll counter',f=>{f.start.positiveScrolls=-1;}],
  ['start reset',f=>{f.start.reset=true;}],
  ['end reset',f=>{f.end.reset=true;}],
  ['replaced original',f=>{f.end.anchor.sameNode=false;}],
  ['disconnected starting original',f=>{f.start.anchor.sameNode=false;}],
  ['different key',f=>{f.end.anchor.key='article:different';}],
  ['stale mark',f=>{f.end.anchor.before={...f.end.anchor.before,scroll:f.start.scroll-2};}],
  ['changed initial rectangle',f=>{f.end.anchor.before={...f.end.anchor.before,bottom:301};}],
  ['incoherent document position',f=>{f.end.anchor.after.documentY+=2;}],
  ['incoherent viewport position',f=>{f.end.anchor.after.scroll+=2;}],
 ];
 for(const [name,mutate]of cases){const f=observed529();mutate(f);assert.equal(nativeGestureProgress(f.start,{...f.end,near:true},true,f.stride),null,name);}
});

test('compensation requires the real starting rectangle to agree with the current mark',()=>{
 // A retained mark can share the current scroll offset after reflow while its
 // original is already offscreen and makes no visual progress in this stroke.
 const stale=observed529();
 stale.start.anchor.after={...stale.end.anchor.after,scroll:stale.start.scroll,
  documentY:stale.start.scroll+stale.end.anchor.after.top};
 stale.start.geometry={visibleNews:null};
 assert.equal(stale.start.anchor.after.top-stale.end.anchor.after.top,0);
 assert.equal(nativeGestureProgress(stale.start,stale.end,false,stale.stride),null,'an earlier visible mark cannot replace the actual offscreen start');
 const cases=[
  ['different still-visible rectangle',f=>{const a=f.start.anchor.after;f.start.anchor.after={...a,top:a.top-40,bottom:a.bottom-40,documentY:a.documentY-40};}],
  ['missing actual start',f=>{delete f.start.anchor.after;}],
  ['non-finite actual start',f=>{f.start.anchor.after={...f.start.anchor.after,top:NaN};}],
  ['incoherent actual start',f=>{const a=f.start.anchor.after;f.start.anchor.after={...a,documentY:a.documentY+2};}],
  ['different actual scroll',f=>{const a=f.start.anchor.after;f.start.anchor.after={...a,scroll:a.scroll-2,documentY:a.documentY-2};}],
 ];
 for(const [name,mutate]of cases){const f=observed529();mutate(f);assert.equal(nativeGestureProgress(f.start,f.end,false,f.stride),null,name);}
});

test('the actual trace mark drops an unselected prior anchor and captures each selected original afresh',()=>{
 const text=readFileSync(new URL('../scripts/qa-live-reader.mjs',import.meta.url),'utf8');
 const trace=text.indexOf('window.__dlktDefaultScrollTrace={'),from=text.indexOf('mark(){',trace),to=text.indexOf('},finish(){',from);
 assert.ok(trace>=0&&from>trace&&to>from);
 let selected=null;
 const context={follow(){},controlWitness:{},anchor:{key:'article:old'},retained:[],innerHeight:844,scrollY:127598,
  document:{querySelector:()=>null},pickAnchor:()=>selected,geometry:()=>({visibleNews:null})};
 context.state=()=>({anchor:context.anchor});
 runInNewContext('this.mark=function(){'+text.slice(from+'mark(){'.length,to)+'};',context);
 assert.equal(context.mark().anchor,null,'no original selected for this stroke means no retained witness');
 for(const scope of ['visible','continuation-boundary']){
  const top=scope==='visible'?20:-200,bottom=top+100;
  selected={scope,node:{dataset:{newsStreamKey:'article:'+scope},getBoundingClientRect:()=>({top,bottom})}};
  const mark=context.mark().anchor;
  assert.equal(mark.key,'article:'+scope);assert.equal(mark.scope,scope);
  assert.deepEqual(JSON.parse(JSON.stringify(mark.before)),{top,bottom,scroll:127598,documentY:127598+top});
 }
});

test('negative document scroll cannot conceal no progress, excessive visual travel or an oversized collapse',()=>{
 const setAfter=(f,scroll,top)=>{f.end.scroll=scroll;f.end.anchor.after={top,bottom:top+306.890625,scroll,documentY:top+scroll};};
 const cases=[
  ['no reading progress',f=>setAfter(f,f.start.scroll-100,f.start.anchor.before.top)],
  ['backwards reading',f=>setAfter(f,f.start.scroll-100,f.start.anchor.before.top+10)],
  ['beyond native stroke',f=>setAfter(f,f.start.scroll-81,f.start.anchor.before.top-f.stride-2)],
  ['collapse beyond viewport',f=>setAfter(f,f.start.scroll-845,f.start.anchor.before.top-490.25)],
 ];
 for(const [name,mutate]of cases){const f=observed529();mutate(f);assert.equal(nativeGestureProgress(f.start,{...f.end,near:true},true,f.stride),null,name);}
});

async function orchestration({requestAfterStroke=false,progress=true,nearAtEnd=false}={}){
 const text=readFileSync(new URL('../scripts/qa-live-reader.mjs',import.meta.url),'utf8');
 const from=text.indexOf('async function scrollDefaultSentinel('),to=text.indexOf('\n/** Project the exact display identity',from);
 assert.ok(from>=0&&to>from);const actual=text.slice(from,to),f=observed529(),diagnostics={};let requests=0;
 if(!progress){f.end.trusted=f.start.trusted;f.end.positiveScrolls=f.start.positiveScrolls;}
 Object.assign(f.end,{near:nearAtEnd,touch:110,manualRefreshes:0,replacements:0});
 const before={...f.start,sentinelTop:5000,geometry:{visibleNews:{key:f.start.anchor.key}}};
 const evaluate=async(_call,expression)=>{
  if(expression.includes('window.__dlktDefaultScrollTrace={'))return before;
  if(expression==='window.__dlktDefaultScrollTrace.mark()')return before;
  if(expression==='window.__dlktDefaultScrollTrace.read()'||expression.includes('?.finish()'))return f.end;
  if(expression.includes('requestAnimationFrame'))return true;
  throw Error('unexpected isolated trace read');
 };
 const context={assert,evaluate,pause:async()=>{},defaultScrollStride,defaultScrollGeometry,defaultReadingAnchor,
  captureDefaultControlRecovery,readDefaultControlRecovery,defaultControlRecoveryProgress,nativeGestureProgress};
 runInNewContext(actual+'\nthis.execute=scrollDefaultSentinel;',context);
 let failure=null,result=null;
 try{result=await context.execute(async(method)=>{assert.equal(method,'Input.dispatchTouchEvent');return {};},{width:390,height:844,mobile:true},async()=>requestAfterStroke&&++requests>=4,diagnostics);}
 catch(error){failure=error;}
 return {failure,diagnostics,f,result};
}

test('actual orchestration keeps the final proximity and expected-request gates after a valid compensated stroke',async()=>{
 const withRequest=await orchestration({requestAfterStroke:true});
 assert.equal(withRequest.diagnostics.last.progress,'anchor-compensated');
 assert.match(withRequest.failure.message,/actual continuation sentinel entered the observer margin/u);
 const withoutRequest=await orchestration();
 assert.equal(withoutRequest.diagnostics.last.progress,'anchor-compensated');
 assert.match(withoutRequest.failure.message,/trusted scrolling near the sentinel starts the actual continuation request/u);
 assert.equal(withoutRequest.diagnostics.compensatedStrokeCount,withoutRequest.diagnostics.gestures);
 assert.equal(withoutRequest.diagnostics.compensatedStrokes.length,8,'retained witness memory is bounded');
 assert.equal(withoutRequest.diagnostics.omittedCompensatedStrokes,withoutRequest.diagnostics.gestures-8);
 const accepted=await orchestration({requestAfterStroke:true,nearAtEnd:true});
 assert.equal(accepted.failure,null);assert.equal(accepted.result.compensatedStrokeCount,1);
 assert.equal(accepted.result.compensatedStrokes.length,1);assert.equal(accepted.result.omittedCompensatedStrokes,0);
 const stroke=accepted.result.compensatedStrokes[0];
 assert.equal(stroke.start.trusted,accepted.f.start.trusted);assert.equal(stroke.end.trusted,accepted.f.end.trusted);
 assert.equal(stroke.start.positiveScrolls,accepted.f.start.positiveScrolls);assert.equal(stroke.end.positiveScrolls,accepted.f.end.positiveScrolls);
 assert.deepEqual(JSON.parse(JSON.stringify(stroke.start.anchor)),accepted.f.start.anchor);
 assert.deepEqual(JSON.parse(JSON.stringify(stroke.end.anchor)),accepted.f.end.anchor);
 assert.equal(accepted.diagnostics.compensatedStrokes[0],stroke);
});

test('failed-stroke diagnostics retain both real marks/counters for future artifact diagnosis',async()=>{
 const {failure,diagnostics,f}=await orchestration({progress:false});
 assert.match(failure.message,/every trusted gesture must advance the reading/u);
 for(const [label,mark]of [['start',f.start],['end',f.end]]){
  const evidence=diagnostics.last[label];assert.ok(evidence,label+' witness');
  for(const key of ['scroll','height','width','trusted','positiveScrolls','reset','near'])assert.equal(evidence[key],mark[key],label+' '+key);
  assert.deepEqual(JSON.parse(JSON.stringify(evidence.anchor)),mark.anchor);
 }
});
