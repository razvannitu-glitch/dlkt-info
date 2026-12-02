import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ReaderCardMotion,readerCardMotionKey,CARD_REVEAL_DURATION_MS,CARD_MOTION_IDENTITY_LIMIT,CARD_MOTION_CONCURRENCY_LIMIT,READER_CARD_SELECTOR} from '../.build/src/iceo/card-motion.js';

function harness(t,{reduced=false,hidden=false,observer=true,mutations=true,legacyMedia=false,initial=0}={}){
 const previous={IntersectionObserver:Object.getOwnPropertyDescriptor(globalThis,'IntersectionObserver'),MutationObserver:Object.getOwnPropertyDescriptor(globalThis,'MutationObserver')};
 const intersections=[],mutationObservers=[],mediaListeners=new Set(),windowListeners=new Map(),documentListeners=new Map(),rootListeners=new Map();
 const media={matches:reduced,addEventListener:(_name,fn)=>mediaListeners.add(fn),removeEventListener:(_name,fn)=>mediaListeners.delete(fn),addListener:fn=>mediaListeners.add(fn),removeListener:fn=>mediaListeners.delete(fn)};
 if(legacyMedia){delete media.addEventListener;delete media.removeEventListener;}
 const win={innerWidth:390,innerHeight:844,matchMedia(query){assert.equal(query,'(prefers-reduced-motion: reduce)');return media;},addEventListener:(name,fn)=>windowListeners.set(name,fn),removeEventListener:name=>windowListeners.delete(name)};
 const doc={defaultView:win,visibilityState:hidden?'hidden':'visible',activeElement:null,addEventListener:(name,fn)=>documentListeners.set(name,fn),removeEventListener:name=>documentListeners.delete(name)};
 const root={ownerDocument:doc,nodeType:1,cards:[],isConnected:true,matches:()=>false,contains:node=>root.cards.includes(node),querySelectorAll:selector=>{assert.equal(selector,READER_CARD_SELECTOR);return root.cards;},addEventListener:(name,fn,options)=>rootListeners.set(name,{fn,options}),removeEventListener:name=>rootListeners.delete(name)};
 function card(id,{visible=true,recognized=true,dataset={}}={}){
  const node={nodeType:1,dataset:{cardId:id,...dataset},ownerDocument:doc,isConnected:true,visible,recognized,played:[],rect:{top:80,bottom:400,left:0,right:360,width:360,height:320},style:{},textContent:'Existing readable report',
   matches:selector=>{assert.equal(selector,READER_CARD_SELECTOR);return node.recognized;},querySelectorAll:()=>[],
   closest:selector=>{assert.equal(selector,READER_CARD_SELECTOR);return node;},
   contains:target=>target===node||target?.card===node,getClientRects:()=>node.visible?[node.rect]:[],
   getBoundingClientRect:()=>node.rect,
   animate(frames,options){const animation={id:'',cancelled:false,onfinish:null,oncancel:null,cancel(){this.cancelled=true;this.oncancel?.();},finish(){this.onfinish?.();}};node.played.push({frames,options,animation});return animation;}};
  return node;
 }
 for(let index=0;index<initial;index++)root.cards.push(card('initial-'+index));
 class FakeIntersectionObserver{
  constructor(callback,options){this.callback=callback;this.options=options;this.observed=new Set();this.removed=[];this.closed=false;intersections.push(this);}
  observe(node){this.observed.add(node);}
  unobserve(node){this.observed.delete(node);this.removed.push(node);}
  disconnect(){this.closed=true;this.observed.clear();}
 }
 class FakeMutationObserver{
  constructor(callback){this.callback=callback;this.closed=false;mutationObservers.push(this);}
  observe(node,options){this.root=node;this.options=options;}
  disconnect(){this.closed=true;}
 }
 Object.defineProperty(globalThis,'IntersectionObserver',{configurable:true,value:observer?FakeIntersectionObserver:undefined});
 Object.defineProperty(globalThis,'MutationObserver',{configurable:true,value:mutations?FakeMutationObserver:undefined});
 t.after(()=>{for(const[name,descriptor]of Object.entries(previous))if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];});
 const motion=new ReaderCardMotion(root);t.after(()=>motion.disconnect());
 const append=node=>{root.cards.push(node);mutationObservers[0]?.callback([{addedNodes:[node]}]);};
 const remove=node=>{root.cards=root.cards.filter(item=>item!==node);node.isConnected=false;mutationObservers[0]?.callback([{addedNodes:[]}]);};
 const intersect=(nodes,{intersecting=true,ratio=.4}={})=>intersections[0]?.callback(nodes.map(target=>({target,isIntersecting:intersecting,intersectionRatio:ratio})));
 const preference=value=>{media.matches=value;for(const listener of mediaListeners)listener();};
 const visibility=value=>{doc.visibilityState=value;documentListeners.get('visibilitychange')?.();};
 const press=(node,pointerType='touch',pointerId=7)=>rootListeners.get('pointerdown').fn({target:node,pointerType,pointerId});
 const release=(type='pointerup',pointerId=7)=>windowListeners.get(type)?.({pointerId});
 return {root,doc,win,motion,card,append,remove,intersect,preference,visibility,press,release,intersections,mutationObservers,mediaListeners,windowListeners,documentListeners,rootListeners};
}

test('motion identities ignore rendering context and share story/local identities across views',()=>{
 const key=data=>readerCardMotionKey({dataset:data});
 assert.equal(key({storyKey:'story-7',cardId:'a',newsStreamKey:'other',liveSignature:'ro'}),'story:story-7');
 assert.equal(key({storyKey:'story-7',cardId:'b',liveSignature:'en',readerSurface:'night'}),'story:story-7');
 assert.equal(key({homeLocalId:'forecast-7',localId:'forecast-7'}),key({localId:'forecast-7'}));
 assert.equal(key({knowledgeId:'1'}),'knowledge:1');assert.equal(key({dailyId:'1'}),'daily:1');
 assert.equal(key({newsStreamKey:'1'}),'stream:1');assert.equal(key({cardId:'1'}),'card:1');
 assert.equal(key({}),null);assert.equal(key({cardId:'x'.repeat(1_025)}),null);
});

test('visible cards animate once with one finite shared definition and never hide baseline content',t=>{
 const h=harness(t,{initial:1}),node=h.root.cards[0];assert.equal(node.played.length,0);
 assert.equal(node.dataset.readerCardMotion,'pending');assert.equal(node.textContent,'Existing readable report');assert.deepEqual(node.style,{});
 h.intersect([node],{intersecting:false});assert.equal(node.played.length,0);
 h.intersect([node],{ratio:0});assert.equal(node.played.length,0);
 h.intersect([node]);assert.equal(node.played.length,1);assert.equal(node.dataset.readerCardMotion,'seen');
 const effect=node.played[0];assert.equal(effect.animation.id,'dlkt-card-enter');assert.equal(effect.options.duration,CARD_REVEAL_DURATION_MS);
 assert.equal(effect.options.fill,'none');assert.equal(effect.options.iterations,undefined);
 assert.deepEqual(effect.frames,[{transform:'translateY(8px)',opacity:.94},{transform:'translateY(0px)',opacity:1}]);
 assert.ok(h.intersections[0].removed.includes(node));h.intersect([node]);assert.equal(node.played.length,1);
 effect.animation.finish();assert.deepEqual(node.style,{});assert.equal(node.textContent,'Existing readable report');
});

test('a replaced or moved report does not replay after locale, theme, revision or position changes',t=>{
 const h=harness(t),first=h.card('report-a',{dataset:{storyKey:'stable-story',liveSignature:'ro:old'}});h.append(first);h.intersect([first]);
 first.played[0].animation.finish();h.remove(first);
 const replacement=h.card('report-b',{dataset:{storyKey:'stable-story',liveSignature:'en:new',readerSurface:'night'}});h.append(replacement);h.intersect([replacement]);
 assert.equal(replacement.played.length,0);assert.equal(replacement.dataset.readerCardMotion,'seen');
 h.mutationObservers[0].callback([{addedNodes:[replacement]}]);h.intersect([replacement]);assert.equal(replacement.played.length,0);
 const fresh=h.card('report-c');h.append(fresh);h.intersect([fresh]);assert.equal(fresh.played.length,1);
});

test('new nested cards are discovered while unrelated and identity-free elements remain untouched',t=>{
 const h=harness(t),a=h.card('nested'),unrelated=h.card('unrelated',{recognized:false}),missing=h.card('');
 h.root.cards.push(a,unrelated,missing);
 const wrapper={nodeType:1,matches:()=>false,querySelectorAll:selector=>{assert.equal(selector,READER_CARD_SELECTOR);return[a,unrelated,missing];}};
 h.mutationObservers[0].callback([{addedNodes:[{nodeType:3},wrapper]}]);h.intersect([a,unrelated,missing]);
 assert.equal(a.played.length,1);assert.equal(unrelated.played.length,0);assert.equal(missing.played.length,0);
 assert.equal(unrelated.dataset.readerCardMotion,undefined);assert.equal(missing.dataset.readerCardMotion,undefined);
});

test('offscreen and hidden cards wait for visibility without blocking their original content',t=>{
 const h=harness(t),node=h.card('hidden',{visible:false});h.append(node);h.intersect([node]);assert.equal(node.played.length,0);
 node.visible=true;node.rect={...node.rect,top:900,bottom:1_220};h.intersect([node]);assert.equal(node.played.length,0);
 node.rect={...node.rect,top:200,bottom:520};h.intersect([node]);assert.equal(node.played.length,1);
});

test('reduced motion is respected at startup and when the preference changes during an effect',t=>{
 const h=harness(t,{reduced:true}),first=h.card('reduced');h.append(first);h.intersect([first]);
 assert.equal(first.played.length,0);assert.equal(first.dataset.readerCardMotion,'seen');
 h.preference(false);h.intersect([first]);assert.equal(first.played.length,0,'already read content must not animate when motion is enabled later');
 const next=h.card('next');h.append(next);h.intersect([next]);assert.equal(next.played.length,1);
 h.preference(true);assert.equal(next.played[0].animation.cancelled,true);h.preference(false);h.intersect([next]);assert.equal(next.played.length,1);
});

test('legacy media-query listeners remain usable and are removed by cleanup',t=>{
 const h=harness(t,{legacyMedia:true}),node=h.card('legacy');h.append(node);h.intersect([node]);
 h.preference(true);assert.equal(node.played[0].animation.cancelled,true);assert.equal(h.mediaListeners.size,1);
 h.motion.disconnect();assert.equal(h.mediaListeners.size,0);
});

test('background pages start no effects, cancel active work, and retain unseen entry eligibility',t=>{
 const h=harness(t,{hidden:true}),node=h.card('background');h.append(node);h.intersect([node]);assert.equal(node.played.length,0);
 h.visibility('visible');assert.equal(node.played.length,1);
 h.press(node);h.visibility('hidden');assert.equal(node.played[0].animation.cancelled,true);assert.equal(node.dataset.readerCardPressed,undefined);
 h.visibility('visible');h.intersect([node]);assert.equal(node.played.length,1);
});

test('keyboard focus suppresses or cancels an entry without moving or replacing the focused element',t=>{
 const h=harness(t),first=h.card('focused'),focus={card:first};h.append(first);h.doc.activeElement=focus;h.intersect([first]);
 assert.equal(first.played.length,0);assert.strictEqual(h.doc.activeElement,focus);
 h.doc.activeElement=null;const next=h.card('new');h.append(next);h.intersect([next]);assert.equal(next.played.length,1);
 h.doc.activeElement={card:next};h.rootListeners.get('focusin').fn({target:next});
 assert.equal(next.played[0].animation.cancelled,true);assert.strictEqual(h.doc.activeElement.card,next);
});

test('touch and pen feedback is passive and clears on release, cancellation, blur and removal',t=>{
 const h=harness(t),node=h.card('touch');h.append(node);
 assert.deepEqual(h.rootListeners.get('pointerdown').options,{passive:true});
 h.press(node,'mouse');assert.equal(node.dataset.readerCardPressed,undefined);
 h.intersect([node]);h.press(node);assert.equal(node.played[0].animation.cancelled,true);assert.equal(node.dataset.readerCardPressed,'true');h.release('pointerup',999);assert.equal(node.dataset.readerCardPressed,'true');
 h.release();assert.equal(node.dataset.readerCardPressed,undefined);
 h.press(node,'pen');h.release('pointercancel');assert.equal(node.dataset.readerCardPressed,undefined);
 h.press(node);h.windowListeners.get('blur')();assert.equal(node.dataset.readerCardPressed,undefined);
 h.press(node);h.remove(node);assert.equal(node.dataset.readerCardPressed,undefined);
});

test('detached articles cancel and unobserve; stale observer callbacks cannot animate them',t=>{
 const h=harness(t),active=h.card('active'),pending=h.card('pending');h.append(active);h.append(pending);h.intersect([active]);
 h.remove(active);h.remove(pending);
 assert.equal(active.played[0].animation.cancelled,true);assert.ok(h.intersections[0].removed.includes(pending));
 h.intersect([active,pending]);assert.equal(active.played.length,1);assert.equal(pending.played.length,0);
});

test('missing observer support and native animation failures leave readable static cards',t=>{
 const h=harness(t,{observer:false,initial:1}),node=h.root.cards[0];assert.equal(h.intersections.length,0);assert.equal(node.played.length,0);
 assert.equal(node.textContent,'Existing readable report');assert.deepEqual(node.style,{});
 h.press(node);assert.equal(node.dataset.readerCardPressed,'true');h.release();
});

test('native animate errors are contained and are not retried on rerender',t=>{
 const h=harness(t),node=h.card('unsupported');let attempts=0;node.animate=()=>{attempts++;throw new Error('Unsupported effect');};h.append(node);
 assert.doesNotThrow(()=>h.intersect([node]));assert.equal(attempts,1);assert.deepEqual(node.style,{});
 h.remove(node);const next=h.card('unsupported');h.append(next);h.intersect([next]);assert.equal(next.played.length,0);
});

test('entry concurrency is bounded without queuing a delayed replay of visible reports',t=>{
 const h=harness(t),nodes=Array.from({length:CARD_MOTION_CONCURRENCY_LIMIT+3},(_,index)=>h.card('batch-'+index));
 for(const node of nodes)h.append(node);h.intersect(nodes);
 assert.equal(nodes.filter(node=>node.played.length).length,CARD_MOTION_CONCURRENCY_LIMIT);
 for(const node of nodes)node.played[0]?.animation.finish();h.intersect(nodes);
 assert.equal(nodes.filter(node=>node.played.length).length,CARD_MOTION_CONCURRENCY_LIMIT);
});

test('identity memory has a finite ceiling and never evicts older cards into a repeated animation',t=>{
 const h=harness(t,{reduced:true});
 for(let index=0;index<CARD_MOTION_IDENTITY_LIMIT;index++){const node=h.card('limit-'+index);h.append(node);h.intersect([node]);h.remove(node);}
 h.preference(false);const extra=h.card('over-limit');h.append(extra);h.intersect([extra]);
 assert.equal(extra.played.length,0);assert.equal(h.intersections[0].closed,true);assert.equal(h.mutationObservers[0].closed,true);
 const original=h.card('limit-0');h.append(original);h.intersect([original]);assert.equal(original.played.length,0);
});

test('disconnect is idempotent and removes observer, animation, gesture and preference work',t=>{
 const h=harness(t),node=h.card('dispose');h.append(node);h.intersect([node]);h.press(node);h.motion.disconnect();h.motion.disconnect();
 assert.equal(node.played[0].animation.cancelled,true);assert.equal(node.dataset.readerCardPressed,undefined);
 assert.equal(h.intersections[0].closed,true);assert.equal(h.mutationObservers[0].closed,true);
 assert.equal(h.mediaListeners.size,0);assert.equal(h.rootListeners.size,0);assert.equal(h.windowListeners.size,0);assert.equal(h.documentListeners.size,0);
 h.intersect([node]);assert.equal(node.played.length,1);
});

test('shipped motion assets retain visible fallback, touch feedback, reduced motion and reproducible public module',()=>{
 const css=readFileSync('public/card-motion.css','utf8');
 assert.doesNotMatch(css,/(?:^|[;{])\s*(?:opacity|visibility|display)\s*:/u,'the enhancement cannot hide cards when scripting fails');
 assert.match(css,/\[data-reader-card-pressed=true\]/u);assert.match(css,/:focus-within/u);assert.match(css,/@media\(hover:none\),\(pointer:coarse\)/u);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)[\s\S]*transition:none/u);
 const compiled=readFileSync('.build/src/iceo/card-motion.js','utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'');
 assert.equal(readFileSync('public/card-motion.js','utf8'),compiled);
 const html=readFileSync('public/iceo.html','utf8');assert.match(html,/href="\/card-motion\.css"/u);
 const source=readFileSync('src/iceo/browser.ts','utf8');assert.match(source,/new ReaderCardMotion\(document\.body\)/u);
});
