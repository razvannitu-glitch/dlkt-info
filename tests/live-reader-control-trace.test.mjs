import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {defaultScrollGeometry,defaultReadingAnchor,captureDefaultControlRecovery,readDefaultControlRecovery,
 nativeGestureProgress,defaultControlRecoverySettled} from '../scripts/qa-live-reader.mjs';

// Exercise the actual browser-injected passive trace, not a reconstruction of its
// listeners. This is a controlled DOM test, not public mobile/volume evidence.
test('actual injected trace keeps a fresh per-stroke witness through finish and projects the live control at release',()=>{
 const source=readFileSync(new URL('../scripts/qa-live-reader.mjs',import.meta.url),'utf8');
 const marker='const before=await evaluate(call,`',start=source.indexOf(marker,source.indexOf('async function scrollDefaultSentinel('));
 assert.ok(start>=0);const templateStart=start+marker.length,templateEnd=source.indexOf('`);',templateStart);assert.ok(templateEnd>templateStart);
 const materialize={defaultScrollGeometry,defaultReadingAnchor,captureDefaultControlRecovery,readDefaultControlRecovery};
 runInNewContext('this.traceCode=`'+source.slice(templateStart,templateEnd)+'`;',materialize);
 const top=198068.046875,view={scroll:198542},reads={news:0,knowledge:0};
 class Element{
  constructor(id,kind,documentTop,height){this.id=id;this.kind=kind;this.documentTop=documentTop;this.height=height;this.isConnected=true;this.hidden=false;this.dataset=kind==='news'?{newsStreamKey:id}:kind==='knowledge'?{knowledgeId:id}:{};this.children=[];}
  getBoundingClientRect(){if(this.kind==='news'||this.kind==='knowledge')reads[this.kind]++;return {top:this.documentTop-view.scroll,bottom:this.documentTop+this.height-view.scroll,left:0,right:390};}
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
 const listeners=new Map(),intersections=[],mutations=[];
 const win={addEventListener(type,listener){const set=listeners.get(type)??new Set();set.add(listener);listeners.set(type,set);},removeEventListener(type,listener){listeners.get(type)?.delete(listener);}};
 const context={document:doc,window:win,performance:{now:()=>0},innerHeight:844,innerWidth:390,Element,HTMLButtonElement:Button,
  IntersectionObserver:class{constructor(fn){this.fn=fn;this.stopped=false;intersections.push(this);}observe(){}unobserve(){}disconnect(){this.stopped=true;}},
  MutationObserver:class{constructor(fn){this.fn=fn;this.stopped=false;mutations.push(this);}observe(){}disconnect(){this.stopped=true;}}};
 Object.defineProperty(context,'scrollY',{get:()=>view.scroll});
 const emit=(type,isTrusted=false)=>{for(const listener of listeners.get(type)??[])listener({type,isTrusted,target:button});};
 const before=runInNewContext(materialize.traceCode,context);
 assert.equal(before.controlRecovery,null);assert.equal(before.trusted,0);
 const trace=win.__dlktDefaultScrollTrace,startState=trace.mark();
 assert.equal(startState.anchor.scope,'continuation-boundary');assert.equal(startState.controlRecovery,null);
 // No trusted input: positive document movement alone must not capture proof.
 view.scroll+=10;emit('scroll');assert.equal(trace.read().controlRecovery,null);
 const marked=trace.mark();emit('touchmove',true);view.scroll=199033;emit('scroll');
 const captured=trace.read().controlRecovery;
 assert.equal(captured.before.allReadingAbove,true);assert.equal(captured.before.newsCount,2);assert.equal(captured.before.knowledgeCount,1);
 const readCounts={...reads};view.scroll+=5;emit('scroll');assert.deepEqual(reads,readCounts,'a second positive scroll must not rescan the accepted witness');
 view.scroll=top;emit('scroll');
 const end=trace.read();
 assert.equal(nativeGestureProgress(marked,end,true),'control-recovered');
 assert.equal(end.controlRecovery.after.controlVisible,true);
 // The next mark must not reuse a preceding stroke's proof.
 assert.equal(trace.mark().controlRecovery,null);
 view.scroll=198542;emit('scroll');const finalMark=trace.mark();
 assert.equal(finalMark.controlRecovery,null);emit('touchmove',true);view.scroll=199033;emit('scroll');
 const finished=trace.finish();
 assert.equal(finished.controlRecovery.before.allReadingAbove,true);assert.equal(finished.controlRecovery.after.controlVisible,false);
 assert.ok([...listeners.values()].every(set=>set.size===0));assert.ok(intersections.every(item=>item.stopped));assert.ok(mutations.every(item=>item.stopped));
 // A response may finish after passive listeners have been removed. The fresh
 // release projection must read the actual current control, not the snapshot.
 view.scroll=top;
 const released=trace.release();
 assert.equal(released.controlRecovery.after.controlVisible,true);
 assert.equal(defaultControlRecoverySettled(released.controlRecovery,released.geometry,true,{stream:news,discoveries:knowledge}),true);
 assert.equal(win.__dlktDefaultScrollTrace,undefined);
});
