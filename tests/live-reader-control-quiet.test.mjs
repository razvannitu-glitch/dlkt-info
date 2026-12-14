import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext,runInNewContext} from 'node:vm';
import {defaultScrollGeometry,defaultReadingAnchor,captureDefaultControlRecovery,readDefaultControlRecovery,
 defaultControlRecoveryProgress,nativeGestureProgress,defaultScrollStride} from '../scripts/qa-live-reader.mjs';

// Runs the actual orchestration function and its injected DOM trace with a
// controlled CDP/input clock. It does not claim public browser or network proof.
async function pairedQuietScenario(){
 const source=readFileSync(new URL('../scripts/qa-live-reader.mjs',import.meta.url),'utf8');
 const start=source.indexOf('async function scrollDefaultSentinel('),end=source.indexOf('\n/** Project the exact display identity',start);
 assert.ok(start>=0&&end>start);const actualFunction=source.slice(start,end);
 const top=198068.046875,view={scroll:198542},listeners=new Map();let now=0,timerId=0;const timers=new Map(),timeline=[];
 const later=(fn,ms)=>{const id=++timerId;timers.set(id,{at:now+ms,fn});return id;};
 const advance=ms=>{const target=now+ms;for(;;){const due=[...timers].filter(([,task])=>task.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;now=due[1].at;timers.delete(due[0]);due[1].fn();}now=target;};
 class Element{
  constructor(id,kind,documentTop,height){Object.assign(this,{id,kind,documentTop,height,isConnected:true,hidden:false,children:[]});this.dataset=kind==='news'?{newsStreamKey:id}:kind==='knowledge'?{knowledgeId:id}:{};}
  getBoundingClientRect(){return {top:this.documentTop-view.scroll,bottom:this.documentTop+this.height-view.scroll,left:0,right:390};}
  contains(node){return this===node||this.children.includes(node);}
  closest(){return null;}
 }
 class Button extends Element{}
 const news=[new Element('first','news',top-1600,400),new Element('last','news',top-452.265625,440.265625)];
 const knowledge=[new Element('fact','knowledge',top-900,200)];
 const root=new Element('discovery-cards','root',0,1);root.children=[...news,...knowledge];
 root.querySelectorAll=selector=>selector.includes(':not(')?news:knowledge;
 const control=new Element('home-more-controls','control',top,77),button=new Button('home-more-button','button',top+17,44);
 button.disabled=false;button.textContent='Continue';control.children=[button];
 const nodes=new Map([root,control,button].map(node=>[node.id,node]));
 const doc={visibilityState:'visible',documentElement:{scrollHeight:200274},getElementById:id=>nodes.get(id)??null,
  querySelector:selector=>selector==='#home-more-button'?nodes.get('home-more-button'):selector==='#home-more-controls'?nodes.get('home-more-controls'):null,
  querySelectorAll:selector=>selector.includes(':not(')?news:knowledge};
 const win={addEventListener(type,listener){const set=listeners.get(type)??new Set();set.add(listener);listeners.set(type,set);},removeEventListener(type,listener){listeners.get(type)?.delete(listener);}};
 doc.addEventListener=()=>{};doc.removeEventListener=()=>{};
 Object.assign(win,{document:doc,performance:{now:()=>now},setTimeout:later,clearTimeout:id=>timers.delete(id)});Object.defineProperty(win,'scrollY',{get:()=>view.scroll});
 class ClockDate extends Date{static now(){return 1700000000000+now;}}
 const browser={performance:win.performance,Date:ClockDate,document:doc,window:win,innerHeight:844,innerWidth:390,Element,HTMLButtonElement:Button,requestAnimationFrame:callback=>callback(),
  IntersectionObserver:class{observe(){}unobserve(){}disconnect(){}},MutationObserver:class{observe(){}disconnect(){}}};
 Object.defineProperty(browser,'scrollY',{get:()=>view.scroll});createContext(browser);
 const emit=(type,isTrusted=false,extra={})=>{for(const listener of [...listeners.get(type)??[]])listener({type,isTrusted,target:button,defaultPrevented:false,...extra});};
 const helper=readFileSync(new URL('../source/public/news-scroll-settle.js',import.meta.url),'utf8').replace(/^export /gmu,'');runInContext(helper+'\nthis.beginSettlement=beginNewsScrollSettlement;',browser);let action=null;
 let requested=false,ended=false,readAfterEnd=0,revealed=false,moves=0;const commands=[];
 const call=async(method,params)=>{
  commands.push(method);assert.equal(method,'Input.dispatchTouchEvent');
  if(params.type==='touchMove'){
   const point=params.touchPoints[0];emit('touchmove',true,{touches:[{clientX:point.x,clientY:point.y}]});
   if(!action){action=browser.beginSettlement(win,{touch:{x:point.x,y:point.y}},()=>true);action.complete(()=>{revealed=true;timeline.push({at:now,type:'reveal'});view.scroll=top;emit('scroll');});}
   moves++;view.scroll=198542+491*moves/12;emit('scroll');requested=true;
  }else if(params.type==='touchEnd'){ended=true;emit('touchend',true,{touches:[]});
   later(()=>{view.scroll+=150;timeline.push({at:now,type:'inertia-and-scroll'});emit('scroll');},58);
   later(()=>{view.scroll+=150;timeline.push({at:now,type:'last-position-update'});},83);
   later(()=>{timeline.push({at:now,type:'last-scroll-event'});emit('scroll');},108);
  }
  return {};
 };
 const evaluate=async(_call,expression)=>{
  if(ended&&expression==='window.__dlktDefaultScrollTrace.read()')readAfterEnd++;
  return await runInContext(expression,browser);
 };
 const pause=async ms=>advance(ms);
 const context={assert,evaluate,pause,defaultScrollGeometry,defaultReadingAnchor,captureDefaultControlRecovery,
  readDefaultControlRecovery,defaultControlRecoveryProgress,nativeGestureProgress,defaultScrollStride};
 runInNewContext(actualFunction+'\nthis.execute=scrollDefaultSentinel;',context);
 const diagnostics={};
 const result=await context.execute(call,{width:390,height:844,mobile:true},async()=>requested,diagnostics);
 assert.ok(view.scroll<=doc.documentElement.scrollHeight-844,'fixture scroll remains within actual document bounds');
 const finish={at:now,offset:view.scroll,revealed,scrollQuietMs:diagnostics.final.scrollQuietMs,pendingTimers:timers.size,controlBottom:control.getBoundingClientRect().bottom,sentinelBottom:button.getBoundingClientRect().bottom};
 // A following gesture, issued immediately after QA declares settled, owns the
 // reader and legitimately cancels an older pending presentation.
 emit('touchstart',true,{touches:[{clientX:195,clientY:633}]});advance(200);
 return {result:{before:result.before,after:result.after,controlRecoveryRequired:result.controlRecoveryRequired,controlRecoveryTiming:result.controlRecoveryTiming},finish,afterNextTouch:{at:now,revealed,pendingTimers:timers.size,controlBottom:control.getBoundingClientRect().bottom},timeline};
}


test('QA waits for delivered scroll-event quiet before accepting a paired actual product control recovery',async()=>{
 const evidence=await pairedQuietScenario();
 assert.equal(evidence.finish.revealed,true,'QA must not declare settled before the actual product quiet window completes');
 assert.ok(evidence.finish.scrollQuietMs>=150,'event quiet is measured in the browser monotonic clock');
 assert.equal(evidence.finish.pendingTimers,0);
 assert.equal(evidence.result.controlRecoveryRequired,true);
 assert.equal(evidence.result.controlRecoveryTiming,'settling');
 assert.ok(evidence.result.after<evidence.result.before);
 assert.ok(evidence.finish.controlBottom>0&&evidence.finish.controlBottom<=844);
 assert.ok(evidence.finish.sentinelBottom>0&&evidence.finish.sentinelBottom<=844);
 assert.equal(evidence.afterNextTouch.revealed,true,'a following native gesture cannot cancel the completed reveal');
 assert.equal(evidence.afterNextTouch.pendingTimers,0);
 assert.ok(evidence.timeline.some(item=>item.type==='last-position-update'&&item.at===475));
 assert.ok(evidence.timeline.some(item=>item.type==='last-scroll-event'&&item.at===500));
 assert.ok(evidence.timeline.some(item=>item.type==='reveal'&&item.at===600));
});
