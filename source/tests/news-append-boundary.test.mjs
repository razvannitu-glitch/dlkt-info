import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// The measured action 20 in public run 49344612314 inserted 31 news cards.
// Native anchoring moved scroll by 16501px and the control by 16500.453125px.
function fixture(){
 const calls=[],view={scrollY:154069,innerHeight:844,innerWidth:390,scrollBy(options){calls.push({...options});this.scrollY+=options.top;}};
 const body={dataset:{entryView:'start'}},menu={getAttribute:()=> 'false'},navigation={hidden:true};
 const doc={visibilityState:'visible',body,documentElement:{},defaultView:view,activeElement:body,dialog:null,querySelector(){return this.dialog;}};
 const article=(key,top,bottom)=>({dataset:{newsStreamKey:key},isConnected:true,top,bottom,getBoundingClientRect(){return {top:this.top-view.scrollY,bottom:this.bottom-view.scrollY,left:24,right:366};}});
 const originals=[article('prior-a',152444.640625,152955.25),article('prior-b',153057.25,153546.609375)];
 const knowledge=article('knowledge',92000,92778.296875);knowledge.dataset={knowledgeId:'fact'};
 const root={ownerDocument:doc,dataset:{newsLanguage:'en',sourceScope:'all',newsSelection:'browse'},isConnected:true,hidden:false,nodes:[...originals],knowledge:[knowledge],
  querySelectorAll(selector){return selector.includes(',')?[...this.nodes,...this.knowledge]:this.nodes;},contains(node){return this.nodes.includes(node)||this.knowledge.includes(node);}};
 const control={isConnected:true,hidden:false,top:153558.609375,getBoundingClientRect(){return {top:this.top-view.scrollY,bottom:this.top+77-view.scrollY,left:24,right:366};}};
 const elements={'discovery-cards':root,'home-more-controls':control,'header-menu':menu,'header-navigation':navigation};doc.getElementById=id=>elements[id]??null;
 const added=Array.from({length:31},(_,i)=>article('added-'+i,153560+i*532,154050+i*532));added.at(-1).top=169580.453125;added.at(-1).bottom=170047.0625;
 const keys=[...originals,...added].map(node=>node.dataset.newsStreamKey);
 const append=()=>{root.nodes.push(...added);control.top=170059.0625;view.scrollY=170570;};
 return {calls,view,doc,body,menu,navigation,root,control,elements,originals,knowledge,added,keys,append};
}

for(const asset of ['.build/src/iceo/news-append-boundary.js','public/news-append-boundary.js']){
 const context={queueMicrotask};runInNewContext(readFileSync(asset,'utf8').replace(/^export /gmu,'')+'\nthis.capture=captureNewsAppendBoundary;',context);const capture=context.capture;
 test(asset+': compensates only the synchronous native append jump and retains the actual original boundary',()=>{
  const f=fixture(),before=f.originals.at(-1).getBoundingClientRect().bottom,restore=capture(f.root,f.control,f.keys);assert.equal(typeof restore,'function');
  f.append();assert.equal(f.added.at(-1).getBoundingClientRect().bottom,-522.9375);restore();
  assert.deepEqual(f.calls,[{left:0,top:-16501,behavior:'instant'}]);assert.equal(f.view.scrollY,154069);
  assert.equal(f.originals.at(-1).getBoundingClientRect().bottom,before);assert.ok(f.added.at(-1).getBoundingClientRect().bottom>844);
  assert.ok(f.originals.every((node,index)=>f.root.nodes[index]===node));assert.equal(f.doc.activeElement,f.body);
  restore();assert.equal(f.calls.length,1,'an append restoration is one-shot');
 });
 test(asset+': unchanged closed-menu focus remains owned',()=>{
  const f=fixture();f.doc.activeElement=f.menu;const restore=capture(f.root,f.control,f.keys);assert.equal(typeof restore,'function');f.append();restore();assert.equal(f.calls.length,1);assert.equal(f.doc.activeElement,f.menu);
 });
 test(asset+': cannot compensate any later task or gesture',async()=>{
  const f=fixture(),restore=capture(f.root,f.control,f.keys);assert.equal(typeof restore,'function');await Promise.resolve();f.append();restore();assert.deepEqual(f.calls,[]);
 });
 const beforeCases={
  'visible news':f=>{f.originals.at(-1).bottom=f.view.scrollY+20;},
  'visible knowledge':f=>{f.knowledge.bottom=f.view.scrollY+20;},
  'long deliberate scroll before append':f=>{f.view.scrollY+=17011;},
  'reverse move away from boundary':f=>{f.view.scrollY-=5000;},
  'desktop masonry':f=>{f.root.dataset.newsMasonry='true';},
  'hidden document':f=>{f.doc.visibilityState='hidden';},
  'another view':f=>{f.body.dataset.entryView='elsewhere';},
  'world explorer':f=>{f.body.dataset.worldExplore='true';},
  'open dialog':f=>{f.doc.dialog={};},
  'external focus':f=>{f.doc.activeElement={};},
  'detached root':f=>{f.root.isConnected=false;},
  'hidden control':f=>{f.control.hidden=true;},
  'replaced control':f=>{f.elements['home-more-controls']={};},
  'changed original prefix':f=>{f.keys[0]='different';},
  'duplicate new identity':f=>{f.keys[3]=f.keys[2];},
  'no appended news':f=>{f.keys.splice(2);},
 };
 for(const [name,change] of Object.entries(beforeCases))test(asset+': does not capture '+name,()=>{
  const f=fixture();change(f);assert.equal(capture(f.root,f.control,f.keys),null);assert.deepEqual(f.calls,[]);
 });
 const afterCases={
  'genuine additional forward motion':f=>{f.view.scrollY+=2000;},
  'genuine reverse motion':f=>{f.view.scrollY=153900;},
  'unmatched layout shift':f=>{f.control.top+=100;},
  'old content changed height':f=>{f.originals.at(-1).bottom+=100;},
  'new tail already reachable':f=>{f.view.scrollY=154069;},
  'old DOM node replaced':f=>{f.root.nodes[0]={...f.originals[0]};},
  'old knowledge detached':f=>{f.knowledge.isConnected=false;},
  'different suffix':f=>{f.added.at(-1).dataset.newsStreamKey='other';},
  'another root':f=>{f.elements['discovery-cards']={};},
  'another control':f=>{f.elements['home-more-controls']={};},
  'hidden page':f=>{f.doc.visibilityState='hidden';},
  'language changed':f=>{f.root.dataset.newsLanguage='ro';},
  'source scope changed':f=>{f.root.dataset.sourceScope='edition';},
  'selection changed':f=>{f.root.dataset.newsSelection='nf';},
  'new focus':f=>{f.doc.activeElement={};},
  'dialog opened':f=>{f.doc.dialog={};},
 };
 for(const [name,change] of Object.entries(afterCases))test(asset+': does not restore after '+name,()=>{
  const f=fixture(),restore=capture(f.root,f.control,f.keys);assert.equal(typeof restore,'function');f.append();change(f);restore();assert.deepEqual(f.calls,[]);
 });
 test(asset+': opening the inherited menu cancels restoration',()=>{
  const f=fixture();f.doc.activeElement=f.menu;const restore=capture(f.root,f.control,f.keys);f.append();f.navigation.hidden=false;restore();assert.deepEqual(f.calls,[]);
 });
}

test('native append preservation surrounds actual rendering after deferred reading is ready, before the next observer',()=>{
 for(const asset of ['.build/src/iceo/browser.js','public/iceo.js']){
  const source=readFileSync(asset,'utf8'),start=source.indexOf('function renderDiscovery()'),end=source.indexOf('function refreshNewsEdition()',start),render=source.slice(start,end);
  const capture=render.indexOf('captureNewsAppendBoundary(target, controls, visible.map('),append=render.indexOf('reconcileDiscovery(target, host)'),layout=render.indexOf('newsMasonry.update()'),restore=render.indexOf('restoreAppendBoundary?.()'),observe=render.indexOf('observeNewsStream(sentinel');
  assert.ok(capture>render.indexOf('if (deferAutomatic)')&&append>capture&&layout>append&&restore>layout&&observe>restore,'same render task owns capture, DOM append, layout and restoration');
  assert.match(source,/displacement <= 2 \* view.innerHeight && controls.bottom < 0/u,'the original reader-motion bound remains unchanged');
 }
});
