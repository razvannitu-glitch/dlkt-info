import test from 'node:test';
import assert from 'node:assert/strict';
import {captureDefaultControlRecovery,readDefaultControlRecovery,defaultControlRecoveryProgress,
 defaultControlRecoverySettled,nativeGestureProgress,defaultContinuationChain,defaultDuplicateOnlyScan,
 defaultReaderVolume} from '../scripts/qa-live-reader.mjs';

// Real action26 geometry from native run519. Three news/two knowledge DOM nodes
// keep this fixture small; they do not represent the live424 or volume proof.
function fixture(){
 const controlTop=198068.046875,controlHeight=77,height=844;
 const view={scroll:198542,height,width:390},reads={news:0,knowledge:0};
 const node=(key,kind,documentTop,nodeHeight)=>({isConnected:true,hidden:false,
  dataset:kind==='news'?{newsStreamKey:key}:kind==='knowledge'?{knowledgeId:key}:{},
  documentTop,height:nodeHeight,getBoundingClientRect(){
   if(kind==='news'||kind==='knowledge')reads[kind]++;
   return {top:this.documentTop-view.scroll,bottom:this.documentTop+this.height-view.scroll,left:0,right:390};
  }});
 const news=Array.from({length:3},(_,i)=>node('news:'+i,'news',controlTop-452.265625-(2-i)*600,440.265625));
 const knowledge=[node('knowledge:0','knowledge',controlTop-1600,200),node('knowledge:1','knowledge',controlTop-750,150)];
 const root={isConnected:true,dataset:{},querySelectorAll:selector=>selector.includes(':not(')?news:knowledge};
 const control=node('control','control',controlTop,controlHeight),button=node('button','button',controlTop+17,44);
 button.disabled=false;control.contains=value=>value===button;
 const nodes=new Map([['discovery-cards',root],['home-more-controls',control],['home-more-button',button]]);
 const doc={getElementById:id=>nodes.get(id)??null};
 const anchorNode=news.at(-1),origin={top:anchorNode.getBoundingClientRect().top,scroll:view.scroll,documentY:anchorNode.documentTop};
 const anchor={key:anchorNode.dataset.newsStreamKey,scope:'continuation-boundary',sameNode:true,before:origin,after:origin};
 const start={scroll:view.scroll,height,width:390,visible:true,reset:false,near:true,trusted:10,positiveScrolls:20,anchor};
 function capture(){view.scroll=199033;return captureDefaultControlRecovery(doc,view.scroll,height,22,32);}
 function complete(witness,block='nearest'){
  view.scroll=block==='end'?controlTop+controlHeight-height:controlTop;
  const proof=readDefaultControlRecovery(witness,doc,view.scroll,height);
  return {scroll:view.scroll,height,width:390,visible:true,reset:false,near:true,trusted:22,positiveScrolls:32,controlRecovery:proof,
   anchor:{...anchor,after:{top:anchorNode.getBoundingClientRect().top,scroll:view.scroll,documentY:anchorNode.documentTop}}};
 }
 function geometry(){return {scroll:view.scroll,height,newsCount:news.length,knowledgeCount:knowledge.length};}
 const prior={stream:news.map(item=>({key:item.dataset.newsStreamKey})),discoveries:knowledge.map(item=>({id:item.dataset.knowledgeId}))};
 return {view,reads,news,knowledge,root,control,button,nodes,doc,start,capture,complete,geometry,prior};
}

test('native gesture recognises a witnessed duplicate-control return provisionally, never as visible news',()=>{
 for(const block of ['nearest','end']){
  const f=fixture(),witness=f.capture(),end=f.complete(witness,block);
  assert.ok(end.scroll<f.start.scroll,'actual return to the same control reduces document scroll');
  assert.equal(defaultControlRecoveryProgress(f.start,end,true),true);
  assert.equal(nativeGestureProgress(f.start,end,true),'control-recovered');
  assert.equal(defaultReaderVolume(879,f.prior.stream.length).status,'SCROLL_UNVERIFIED');
 }
});

test('control witness reads all actual news and knowledge only after control is above the viewport',()=>{
 const f=fixture();f.view.scroll=f.control.documentTop-100;f.reads.news=0;f.reads.knowledge=0;
 assert.equal(captureDefaultControlRecovery(f.doc,f.view.scroll,844,22,32),null);
 assert.deepEqual(f.reads,{news:0,knowledge:0},'cheap control guard avoids a card scan');
 const witness=f.capture();
 assert.strictEqual(witness.root,f.root);assert.strictEqual(witness.control,f.control);
 assert.equal(witness.before.allReadingAbove,true);assert.equal(witness.before.newsCount,3);assert.equal(witness.before.knowledgeCount,2);
 assert.deepEqual(f.reads,{news:3,knowledge:2});
 const end=f.complete(witness);
 assert.equal(end.controlRecovery.sameRoot,true);assert.equal(end.controlRecovery.sameControl,true);
 assert.equal(end.controlRecovery.after.controlVisible,true);assert.equal(end.controlRecovery.after.sentinelVisible,true);
 assert.equal(end.controlRecovery.after.sentinelEnabled,true);
 const beforeReads={...f.reads};readDefaultControlRecovery(witness,f.doc,f.view.scroll,844);
 assert.deepEqual(f.reads,beforeReads,'a retained witness projection never rescans card geometry');
});

test('witness cannot hide a visible or later knowledge/news card, invalid geometry or detached reader',()=>{
 const cases=[
  ['visible news',f=>{f.news[0].documentTop=199030;}],
  ['later news',f=>{f.news[0].documentTop=200000;}],
  ['visible knowledge',f=>{f.knowledge[0].documentTop=199030;}],
  ['later knowledge',f=>{f.knowledge[0].documentTop=200000;}],
  ['detached news',f=>{f.news[0].isConnected=false;}],
  ['detached knowledge',f=>{f.knowledge[0].isConnected=false;}],
  ['invalid news',f=>{f.news[0].documentTop=NaN;}],
  ['zero-height knowledge',f=>{f.knowledge[0].height=0;}],
  ['no news',f=>{f.news.length=0;}],
  ['hidden control',f=>{f.control.hidden=true;}],
  ['detached control',f=>{f.control.isConnected=false;}],
  ['detached root',f=>{f.root.isConnected=false;}],
  ['desktop masonry',f=>{f.root.dataset.newsMasonry='true';}],
 ];
 for(const [name,change]of cases){const f=fixture();change(f);assert.equal(f.capture(),null,name);}
 const f=fixture();
 for(const [scroll,height,trusted,positive]of [[NaN,844,22,32],[199033,0,22,32],[199033,844,0,32],[199033,844,22,0]])
  assert.equal(captureDefaultControlRecovery(f.doc,scroll,height,trusted,positive),null);
});

test('control-recovery projection checks live identity and actual current control accessibility',()=>{
 const cases=[
  ['replaced root',f=>{f.nodes.set('discovery-cards',{...f.root});}],
  ['replaced control',f=>{f.nodes.set('home-more-controls',{...f.control});}],
  ['detached root',f=>{f.root.isConnected=false;}],
  ['detached control',f=>{f.control.isConnected=false;}],
  ['hidden control',f=>{f.control.hidden=true;}],
  ['disabled current button',f=>{f.button.disabled=true;}],
  ['hidden button',f=>{f.button.hidden=true;}],
  ['unrelated button',f=>{f.nodes.set('home-more-button',{...f.button});}],
  ['control still outside',f=>{f.view.scroll+=100;}],
  ['control moved in document',f=>{f.control.documentTop+=10;f.button.documentTop+=10;}],
 ];
 for(const [name,change]of cases){
  const f=fixture(),witness=f.capture(),end=f.complete(witness);change(f);
  const proof=readDefaultControlRecovery(witness,f.doc,f.view.scroll,844);
  const after={...end,scroll:f.view.scroll,controlRecovery:proof};
  assert.equal(defaultControlRecoveryProgress(f.start,after,true),false,name);
  assert.equal(defaultControlRecoverySettled(proof,f.geometry(),true,f.prior),false,name);
 }
});

test('negative scroll needs a fresh actual witness, trusted forward events, exact mark and expected request',()=>{
 const f=fixture(),witness=f.capture(),end=f.complete(witness);
 assert.equal(nativeGestureProgress(f.start,end,false),null);
 const variants=[
  ['missing witness',{controlRecovery:null}],['reset',{reset:true}],['not near',{near:false}],
  ['no trusted input',{trusted:f.start.trusted}],['no positive event',{positiveScrolls:f.start.positiveScrolls}],
  ['changed viewport',{height:900}],['replaced anchor',{anchor:{...end.anchor,sameNode:false}}],
  ['changed anchor',{anchor:{...end.anchor,key:'other'}}],
  ['stale mark',{anchor:{...end.anchor,before:{...end.anchor.before,scroll:f.start.scroll-10}}}],
 ];
 for(const [name,change]of variants)assert.equal(nativeGestureProgress(f.start,{...end,...change},true),null,name);
 for(const [name,change]of [
  ['unproved reading',{allReadingAbove:false}],['no forward witness',{scroll:f.start.scroll}],
  ['old input',{trusted:f.start.trusted}],['old scroll',{positiveScrolls:f.start.positiveScrolls}],
  ['overshoot',{scroll:f.start.scroll+2*844+1}],['invalid count',{knowledgeCount:NaN}],
  ['changed document position',{controlDocumentTop:witness.before.controlDocumentTop+50}],
 ]){
  const proof={...end.controlRecovery,before:{...end.controlRecovery.before,...change}};
  assert.equal(nativeGestureProgress(f.start,{...end,controlRecovery:proof},true),null,name);
 }
 assert.equal(nativeGestureProgress(f.start,{...end,scroll:f.start.scroll+40,controlRecovery:null},false),'document','existing positive-scroll path is unchanged');
});

test('settled control recovery requires duplicate-only valid state and current proof with unchanged actual card counts',()=>{
 const f=fixture(),witness=f.capture(),end=f.complete(witness),proof=end.controlRecovery;
 assert.equal(defaultControlRecoverySettled(proof,f.geometry(),true,f.prior),true);
 assert.equal(defaultControlRecoverySettled(proof,f.geometry(),false,f.prior),false,'newly added news cannot use control recovery');
 assert.equal(defaultControlRecoverySettled(null,f.geometry(),true,f.prior),false);
 for(const change of [{newsCount:4},{knowledgeCount:3},{scroll:f.view.scroll+10}])
  assert.equal(defaultControlRecoverySettled(proof,{...f.geometry(),...change},true,f.prior),false);
 assert.equal(defaultControlRecoverySettled(proof,f.geometry(),true,{...f.prior,stream:[...f.prior.stream,{key:'added'}]}),false);
 assert.equal(defaultControlRecoverySettled(proof,f.geometry(),true,{...f.prior,discoveries:[]}),false);
 f.view.scroll+=900;
 const later=readDefaultControlRecovery(witness,f.doc,f.view.scroll,844);
 assert.equal(defaultControlRecoverySettled(later,f.geometry(),true,f.prior),false,'earlier visibility cannot attest the postresponse viewport');
});

test('geometric recovery does not forgive canceled or failed response tails and does not increase news volume',()=>{
 const f=fixture(),witness=f.capture(),end=f.complete(witness);
 const context={language:'en',cityId:null,countryCode:'US',filter:'all',sourceScope:'all',period:'recent',day:null};
 const previous={epoch:'14195',revision:13601,startedAt:new Date(1000).toISOString(),expiresAt:new Date(8000).toISOString(),context,nextCursor:'old'};
 const query={lang:'en',country:'US',category:'all',sourceScope:'all',period:'recent',cursor:'old'};
 const next={...previous,nextCursor:'next',items:f.prior.stream.map(card=>({key:card.key}))};
 const entry={query,status:200,canceled:false,error:null,dispatchedAt:4000,observedAt:4005,page:next};
 const current={...f.prior,more:true,restart:false,busy:'false'};
 assert.equal(defaultContinuationChain([entry],previous,context).page,next);
 assert.equal(defaultDuplicateOnlyScan(f.prior,current,[entry],true,previous,next),true);
 assert.equal(defaultControlRecoverySettled(end.controlRecovery,f.geometry(),true,f.prior),true);
 for(const failure of [{canceled:true,error:'canceled',page:null},{status:503,error:'unavailable',page:null},{error:'invalid',page:null}]){
  const tail={...entry,query:{...query,cursor:'next'},...failure};
  assert.throws(()=>defaultContinuationChain([entry,tail],previous,context),/LIVE_DEFAULT_ACTION_RESPONSE/);
 }
 assert.equal(defaultReaderVolume(879,current.stream.length).distinctNewsObserved,3);
 assert.equal(defaultReaderVolume(879,current.stream.length).status,'SCROLL_UNVERIFIED');
});
