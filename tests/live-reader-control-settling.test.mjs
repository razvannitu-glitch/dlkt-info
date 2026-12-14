import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext,runInNewContext} from 'node:vm';
import {defaultScrollGeometry,defaultReadingAnchor,captureDefaultControlRecovery,readDefaultControlRecovery,
 defaultControlRecoveryProgress,nativeGestureProgress,defaultScrollStride} from '../scripts/qa-live-reader.mjs';

// Runs the actual orchestration function and its injected DOM trace with a
// controlled CDP/input clock. It does not claim public browser or network proof.
async function lateSettlingScenario({moveControl=false,missingTrusted=false}={}){
 const source=readFileSync(new URL('../scripts/qa-live-reader.mjs',import.meta.url),'utf8');
 const start=source.indexOf('async function scrollDefaultSentinel('),end=source.indexOf('\n/** Project the exact display identity',start);
 assert.ok(start>=0&&end>start);const actualFunction=source.slice(start,end);
 const top=198068.046875,view={scroll:198542},listeners=new Map();let elapsed=0;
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
 const browser={document:doc,window:win,performance:{now:()=>elapsed},innerHeight:844,innerWidth:390,Element,HTMLButtonElement:Button,requestAnimationFrame:callback=>callback(),
  IntersectionObserver:class{observe(){}unobserve(){}disconnect(){}},MutationObserver:class{observe(){}disconnect(){}}};
 Object.defineProperty(browser,'scrollY',{get:()=>view.scroll});createContext(browser);
 const emit=(type,isTrusted=false)=>{for(const listener of listeners.get(type)??[])listener({type,isTrusted,target:button});};
 let requested=false,ended=false,readAfterEnd=0,revealed=false,moves=0;const commands=[];
 const call=async(method,params)=>{
  commands.push(method);assert.equal(method,'Input.dispatchTouchEvent');
  if(params.type==='touchMove'){
   emit('touchmove',!missingTrusted);moves++;view.scroll=198542+491*moves/12;emit('scroll');requested=true;
  }else if(params.type==='touchEnd')ended=true;
  return {};
 };
 const evaluate=async(_call,expression)=>{
  if(ended&&expression==='window.__dlktDefaultScrollTrace.read()')readAfterEnd++;
  return await runInContext(expression,browser);
 };
 const pause=async ms=>{
  elapsed+=ms;
  // The immediate stroke read has already established positive document motion;
  // only the later settling loop sees the delayed application's control reveal.
  if(ended&&readAfterEnd>=2&&!revealed){
   revealed=true;view.scroll=top;
   if(moveControl){control.documentTop+=10;button.documentTop+=10;}
   emit('scroll');
  }
 };
 const context={assert,evaluate,pause,defaultScrollGeometry,defaultReadingAnchor,captureDefaultControlRecovery,
  readDefaultControlRecovery,defaultControlRecoveryProgress,nativeGestureProgress,defaultScrollStride};
 runInNewContext(actualFunction+'\nthis.execute=scrollDefaultSentinel;',context);
 const diagnostics={};
 const result=await context.execute(call,{width:390,height:844,mobile:true},async()=>requested,diagnostics);
 return {result,diagnostics,revealed,commands};
}

test('a stroke that finishes forward can prove its delayed duplicate-control return during native settling',async()=>{
 const {result,diagnostics,revealed,commands}=await lateSettlingScenario();
 assert.equal(revealed,true);assert.equal(diagnostics.last.progress,'document','immediate stroke evidence is preserved');
 assert.ok(diagnostics.last.after>diagnostics.last.before);assert.ok(result.after<result.before);
 assert.equal(result.controlRecoveryRequired,true,'late proof remains provisional pending existing signed-chain gate');
 assert.equal(result.anchorGeometry,'NATIVE_SCROLL_AND_PROVISIONAL_CONTROL_RECOVERY');
 assert.equal(diagnostics.final.controlRecovery.sameControl,true);
 assert.ok(commands.every(method=>method==='Input.dispatchTouchEvent'),'no synthetic application calls or additional request action');
});

test('late settling cannot forgive a changed control position or a gesture without trusted input',async()=>{
 await assert.rejects(lateSettlingScenario({moveControl:true}),/actual trusted input produced positive reader scrolling/);
 await assert.rejects(lateSettlingScenario({missingTrusted:true}),/actual trusted input produced positive reader scrolling/);
});
