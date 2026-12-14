import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const modulePath='.build/src/iceo/news-scroll-settle.js';
const compiled=readFileSync(modulePath,'utf8').replace(/^export /gmu,'');
class FixtureElement {constructor(interactive=false){this.interactive=interactive;}closest(){return this.interactive?this:null;}}
class Events {
 listeners=new Map();
 addEventListener(name,fn){const set=this.listeners.get(name)??new Set();set.add(fn);this.listeners.set(name,set);}
 removeEventListener(name,fn){this.listeners.get(name)?.delete(fn);}
 emit(type,options={}){const event={type,isTrusted:true,defaultPrevented:false,target:this.body??this.document?.body,...options};for(const fn of [...this.listeners.get(type)??[]])fn(event);}
 listenerCount(){return [...this.listeners.values()].reduce((sum,set)=>sum+set.size,0);}
}
function harness(input={touch:{x:195,y:590}}){
 let now=0,id=0,owned=true,throwsOwnership=false,reveals=0;
 const timers=new Map(),doc=new Events(),view=new Events();
 doc.body=new FixtureElement();doc.visibilityState='visible';doc.dialog=false;doc.querySelector=()=>doc.dialog?new FixtureElement():null;
 view.document=doc;view.scrollY=198542;view.performance={now:()=>now};
 view.setTimeout=(fn,delay)=>{const key=++id;timers.set(key,{at:now+delay,fn});return key;};view.clearTimeout=key=>timers.delete(key);
 const context={Element:FixtureElement};runInNewContext(compiled+'\nthis.begin=beginNewsScrollSettlement;',context);
 const action=context.begin(view,input,()=>{if(throwsOwnership)throw Error('ownership fixture');return owned;});
 const clean=()=>{assert.equal(view.listenerCount()+doc.listenerCount(),0);assert.equal(timers.size,0);};
 const callback=()=>{clean();reveals++;};
 const advance=ms=>{const target=now+ms;for(;;){const next=[...timers].filter(([,timer])=>timer.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();}now=target;};
 return {action,begin:context.begin,doc,view,timers,advance,clean,callback,reveals:()=>reveals,own(value){owned=value;},throwOwnership(){throwsOwnership=true;},
  end(){view.emit('touchend',{touches:[]});},scroll(delta){view.scrollY+=delta;view.emit('scroll');}};
}

test('a held initiating touch cannot reveal before touchend even after the response and long quiet time',()=>{
 const h=harness();assert.equal(h.action.active(),true);assert.equal(h.action.complete(h.callback),true);
 h.advance(5000);assert.equal(h.reveals(),0);assert.equal(h.timers.size,0);
 h.end();h.advance(99);assert.equal(h.reveals(),0);h.advance(1);assert.equal(h.reveals(),1);h.clean();
});
test('a response completed before long inertia waits for the final quiet100ms and cleans up before one reveal',()=>{
 const h=harness();h.action.complete(h.callback);h.end();
 for(const delta of [250,300,250,1000,1800]){h.advance(80);h.scroll(delta);assert.equal(h.reveals(),0);}
 h.advance(99);assert.equal(h.reveals(),0);h.advance(1);assert.equal(h.reveals(),1);assert.equal(h.action.active(),false);h.clean();
 h.scroll(200);h.advance(500);assert.equal(h.reveals(),1);
});
test('a response arriving after motion settled may reveal immediately, without a second touch or timer',()=>{
 const h=harness();h.end();h.scroll(800);h.advance(500);
 assert.equal(h.reveals(),0);assert.equal(h.timers.size,0);assert.equal(h.action.complete(h.callback),true);assert.equal(h.reveals(),1);h.clean();
});
test('a committed action accepts only one presentation callback',()=>{
 const h=harness();assert.equal(h.action.complete(h.callback),true);assert.equal(h.action.complete(()=>assert.fail('second callback')),false);
 h.end();h.advance(100);assert.equal(h.reveals(),1);assert.equal(h.action.complete(()=>assert.fail('closed callback')),false);h.clean();
});
test('positive remaining touch moves stay owned and require the release followed by quiet motion',()=>{
 const h=harness();h.action.complete(h.callback);
 h.view.emit('touchmove',{touches:[{clientX:195,clientY:550}]});h.scroll(40);h.advance(200);
 h.view.emit('touchmove',{touches:[{clientX:196,clientY:510}]});h.scroll(40);h.advance(200);
 assert.equal(h.action.active(),true);assert.equal(h.reveals(),0);h.end();h.advance(100);assert.equal(h.reveals(),1);h.clean();
});
test('positive wheel sequence extends quiet time while no pointer is held',()=>{
 const h=harness({touch:null});h.action.complete(h.callback);h.advance(80);
 h.view.emit('wheel',{deltaX:0,deltaY:50});h.scroll(50);h.advance(99);assert.equal(h.reveals(),0);
 h.advance(1);assert.equal(h.reveals(),1);h.clean();
});
test('untrusted touchend and wheel cannot claim release or ownership',()=>{
 const h=harness();h.action.complete(h.callback);h.view.emit('touchend',{isTrusted:false,touches:[]});
 h.view.emit('wheel',{isTrusted:false,deltaX:0,deltaY:-20});h.advance(300);assert.equal(h.reveals(),0);assert.equal(h.action.active(),true);
 h.end();h.advance(100);assert.equal(h.reveals(),1);h.clean();
});
for(const [name,act] of [
 ['upward touch',h=>h.view.emit('touchmove',{touches:[{clientX:195,clientY:610}]})],
 ['sideways touch',h=>h.view.emit('touchmove',{touches:[{clientX:295,clientY:580}]})],
 ['multiple touches',h=>h.view.emit('touchmove',{touches:[{clientX:195,clientY:550},{clientX:205,clientY:550}]})],
 ['modified touch',h=>h.view.emit('touchmove',{ctrlKey:true,touches:[{clientX:195,clientY:550}]})],
 ['prevented touch',h=>h.view.emit('touchmove',{defaultPrevented:true,touches:[{clientX:195,clientY:550}]})],
 ['interactive touch',h=>h.view.emit('touchmove',{target:new FixtureElement(true),touches:[{clientX:195,clientY:550}]})],
 ['touch cancellation',h=>h.view.emit('touchcancel',{touches:[]})],
 ['new pointer',h=>h.view.emit('pointerdown')],
 ['new keyboard input',h=>h.view.emit('keydown',{key:'ArrowDown'})],
 ['new click',h=>h.view.emit('click')],
 ['new focus',h=>h.view.emit('focusin')],
 ['new wheel after touch',h=>h.view.emit('wheel',{deltaX:0,deltaY:30})],
 ['lost window focus',h=>h.view.emit('blur')],
 ['page hidden',h=>{h.doc.visibilityState='hidden';h.doc.emit('visibilitychange');}],
 ['page navigation',h=>h.view.emit('pagehide')],
])test('pending duplicate presentation cancels on '+name,()=>{
 const h=harness();h.action.complete(h.callback);act(h);assert.equal(h.action.active(),false);h.clean();h.end();h.advance(1000);assert.equal(h.reveals(),0);
});
test('successive downward swipes during one pending scan retain presentation ownership until the last motion settles',()=>{
 const h=harness();h.end();h.advance(50);
 h.view.emit('pointerdown',{pointerType:'touch'});h.view.emit('touchstart',{touches:[{clientX:195,clientY:590}]});
 h.view.emit('touchmove',{touches:[{clientX:195,clientY:400}]});h.scroll(800);
 assert.equal(h.action.active(),true);assert.equal(h.action.complete(h.callback),true);h.advance(500);assert.equal(h.reveals(),0);
 h.end();h.advance(70);h.scroll(800);h.advance(99);assert.equal(h.reveals(),0);h.advance(1);assert.equal(h.reveals(),1);h.clean();
});
test('a later swipe that reverses direction, becomes horizontal or enters an interactive control cancels the pending presentation',()=>{
 for(const change of [{clientX:195,clientY:610},{clientX:295,clientY:580},null]){
  const h=harness();h.action.complete(h.callback);h.end();h.advance(50);
  h.view.emit('pointerdown',{pointerType:'touch'});h.view.emit('touchstart',{touches:[{clientX:195,clientY:590}],...(change?{}:{target:new FixtureElement(true)})});
  if(change)h.view.emit('touchmove',{touches:[change]});
  assert.equal(h.action.active(),false);h.clean();h.end();h.advance(1000);assert.equal(h.reveals(),0);
 }
});
test('a newer accepted continuation owns the only settlement watcher for its window',()=>{
 const h=harness();h.action.complete(()=>assert.fail('the earlier accepted page no longer owns presentation'));
 const newer=h.begin(h.view,{touch:{x:195,y:590}},()=>true);
 assert.equal(h.action.active(),false);assert.equal(newer.active(),true);newer.complete(h.callback);
 h.end();h.advance(100);assert.equal(h.reveals(),1);h.clean();
});
test('a later touch without confirmed downward movement cancels rather than repositioning after a tap',()=>{
 const h=harness();h.action.complete(h.callback);h.end();h.advance(50);
 h.view.emit('pointerdown',{pointerType:'touch'});h.view.emit('touchstart',{touches:[{clientX:195,clientY:590}]});
 h.end();assert.equal(h.action.active(),false);h.clean();h.advance(1000);assert.equal(h.reveals(),0);
});
for(const options of [{deltaX:0,deltaY:-10},{deltaX:60,deltaY:10},{deltaX:0,deltaY:10,shiftKey:true},{deltaX:0,deltaY:10,target:new FixtureElement(true)}])
 test('wheel does not override changed direction or interaction '+JSON.stringify(options),()=>{
  const h=harness({touch:null});h.action.complete(h.callback);h.view.emit('wheel',options);h.clean();h.advance(1000);assert.equal(h.reveals(),0);
 });
for(const when of ['before complete','while settling','during active touch'])test('context ownership loss cancels '+when,()=>{
 const h=harness();if(when!=='before complete')h.action.complete(h.callback);if(when==='while settling')h.end();h.own(false);
 if(when==='before complete')assert.equal(h.action.complete(h.callback),false);else if(when==='while settling')h.advance(100);else h.scroll(10);
 assert.equal(h.action.active(),false);h.clean();assert.equal(h.reveals(),0);
});
test('an open dialog cancels even if the body still holds focus',()=>{
 const h=harness();h.action.complete(h.callback);h.doc.dialog=true;h.end();h.clean();h.advance(1000);assert.equal(h.reveals(),0);
});
test('ownership exceptions cancel with no dangling listeners or timer',()=>{
 const h=harness({touch:null});h.action.complete(h.callback);h.throwOwnership();h.advance(100);h.clean();assert.equal(h.reveals(),0);
});
test('explicit cancellation for a failed response or new-news response releases every listener',()=>{
 for(const completed of [false,true]){const h=harness();if(completed)h.action.complete(h.callback);h.action.cancel();h.action.cancel();h.clean();h.end();h.advance(1000);assert.equal(h.reveals(),0);}
});
test('invalid captured touch coordinates never establish ownership',()=>{
 for(const touch of [{x:NaN,y:500},{x:195,y:Infinity}]){const h=harness({touch});assert.equal(h.action.active(),false);assert.equal(h.action.complete(h.callback),false);h.clean();}
});
test('even a presentation exception occurs only after cleanup',()=>{
 const h=harness({touch:null});h.action.complete(()=>{h.clean();throw Error('presentation fixture');});
 assert.throws(()=>h.advance(100),/presentation fixture/u);h.clean();assert.equal(h.action.active(),false);
});
