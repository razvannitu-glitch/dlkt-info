import test from 'node:test';
import assert from 'node:assert/strict';

const qa=await import(process.env.DLKT_POSITION_QA_MODULE??'../scripts/qa-live-reader.mjs');
const {defaultContinuationChain,defaultDuplicateOnlyScan,defaultReaderVolume,browseRequestEvidence}=qa;
const context={language:'ro',cityId:null,countryCode:'RO',filter:'all',sourceScope:'all',period:'recent',day:null};
const query={lang:'ro',country:'RO',category:'all',sourceScope:'all',period:'recent',lease:'page2',readingFields:'3'};
const iso=value=>new Date(value).toISOString();
function page(from,to,{unavailable=false,total=60,terminal=to===total}={}){
 const entries=Array.from({length:to-from},(_,index)=>{
  const position=from+index,key='article:'+position;
  return {position,editionPosition:position,key,storyKey:key,sourceReferencesCursor:'private-reference-'+position,
   ...(unavailable?{outcome:'unavailable',cause:{reason:'evidence-expired',url:'https://example.com/private-'+position,expiresAt:iso(2000)}}:{outcome:'delivered',itemKey:key})};
 });
 return {epoch:'12',revision:8,startedAt:iso(1000),expiresAt:iso(3601000),deliveryExpiresAt:iso(20000),context,
  positionLease:true,pageScopedLease:true,total,articleTotal:total,nextCursor:terminal?null:'cursor-'+to,
  items:entries.filter(entry=>entry.outcome==='delivered').map(entry=>({key:entry.itemKey})),
  resolution:{version:'dlkt-news-resolution-1',from,to,checkedAt:iso(4000),entries}};
}
const response=(cursor,value)=>({query:{...query,cursor},status:200,canceled:false,error:null,dispatchedAt:4000,completedAt:4005,observedAt:4005,page:value});

test('native acceptance follows accounted unavailable intervals without increasing news volume',()=>{
 const first=page(0,20),middle=page(20,40,{unavailable:true}),last=page(40,60);
 const chain=defaultContinuationChain([response('cursor-20',middle),response('cursor-40',last)],first,context);
 assert.equal(chain.page,last);assert.equal(chain.recovery,null);
 assert.equal(first.items.length+middle.items.length+last.items.length,40);
 assert.equal(defaultReaderVolume(600,40).status,'SCROLL_UNVERIFIED');
});

test('native acceptance rejects a skipped, repeated or misreported interval even when the signed cursor chain looks plausible',()=>{
 const first=page(0,20),valid=page(20,40);
 const mutations=[
  p=>{p.resolution.from=21;},
  p=>{p.resolution.to=41;},
  p=>{p.resolution.entries[1].position=20;},
  p=>{p.resolution.entries[0].itemKey='a-different-event';},
  p=>{p.items.pop();},
  p=>{p.total=61;},
  p=>{p.nextCursor=null;},
  p=>{p.positionLease=false;},
  p=>{p.resolution.entries[0]={position:20,outcome:'unavailable'};p.items.shift();},
 ];
 for(const mutate of mutations){const changed=structuredClone(valid);mutate(changed);
  assert.throws(()=>defaultContinuationChain([response('cursor-20',changed)],first,context),/LIVE_DEFAULT_/);
 }
});

test('only a proved expired-in-transit response may be retried at the same uncommitted position',()=>{
 const first=page(0,20),next=page(20,40);
 const expired={...response('cursor-20',null),error:'LIVE_BROWSE_PAGE_INVALID',completedAt:5000,
  validationFailure:{positionLease:true,expiredAtBodyCompletion:true,validImmediatelyBeforeDeliveryExpiry:true,deliveryExpiresAt:4999}};
 const chain=defaultContinuationChain([expired,response('cursor-20',next)],first,context);
 assert.equal(chain.page,next);assert.deepEqual(chain.retried,[expired]);
 for(const mutation of [
  {validationFailure:{...expired.validationFailure,validImmediatelyBeforeDeliveryExpiry:false}},
  {validationFailure:{...expired.validationFailure,deliveryExpiresAt:5001}},
  {status:503},{canceled:true},{query:{...query,cursor:'another-cursor'}},
 ])assert.throws(()=>defaultContinuationChain([{...expired,...mutation},response('cursor-20',next)],first,context),/LIVE_DEFAULT_/);
 assert.throws(()=>defaultContinuationChain([expired],first,context),/LIVE_DEFAULT_ACTION_RESPONSE/);
 assert.throws(()=>defaultContinuationChain([expired,expired,expired,response('cursor-20',next)],first,context),/REQUEST_BUDGET/);
});

test('position-based native acceptance never accepts an automatic new head after source expiry',()=>{
 const first=page(0,20),expired={query:{...query,cursor:'cursor-20'},status:410,canceled:false,error:null};
 const restart={...response(undefined,{...first,startedAt:iso(5000)}),query:{...query,renew:'1'}};
 assert.throws(()=>defaultContinuationChain([expired,restart],first,context),/LIVE_DEFAULT_ACTION_RESPONSE/);
 assert.throws(()=>defaultContinuationChain([restart],first,context),/LIVE_DEFAULT_CURSOR_CHAIN/);
 assert.throws(()=>defaultContinuationChain([response('cursor-20',{...page(20,40),startedAt:iso(5000)})],first,context),/CONTINUATION_EDITION/);
});

test('zero delivered but fully resolved terminal intervals finish controls without creating fictitious news',()=>{
 const first=page(0,20),next=page(20,40,{unavailable:true,total:40});first.total=40;first.articleTotal=40;
 const entry=response('cursor-20',next),prior={stream:first.items},current={stream:first.items,more:false,restart:true,busy:'false'};
 assert.equal(defaultContinuationChain([entry],first,context).page.nextCursor,null);
 assert.equal(defaultDuplicateOnlyScan(prior,current,[entry],false,first,next),true);
 assert.equal(defaultDuplicateOnlyScan(prior,{...current,more:true},[entry],false,first,next),false);
 assert.equal(defaultReaderVolume(600,current.stream.length).distinctNewsObserved,20);
});

test('an explicit retained refresh may account for known delivered rows but cannot count an unknown row as duplicate-only',()=>{
 const first=page(0,20),next=page(20,40),prior={stream:[...first.items,...next.items]},current={...prior,more:true,restart:false,busy:'false'};
 const entries=[response('cursor-20',next)];
 assert.equal(defaultDuplicateOnlyScan(prior,current,entries,true,first,next),true);
 assert.equal(defaultDuplicateOnlyScan(prior,current,entries,false,first,next),false);
 assert.equal(defaultDuplicateOnlyScan({stream:first.items},{...current,stream:first.items},entries,true,first,next),false);
});

test('public evidence records accounted counts without exposing reference tokens or source URLs',()=>{
 const value=page(20,40,{unavailable:true}),evidence=browseRequestEvidence(response('cursor-20',value));
 assert.deepEqual(evidence.page.resolution,{from:20,to:40,checkedAt:iso(4000),delivered:0,unavailable:20});
 const serialized=JSON.stringify(evidence);
 assert.ok(!serialized.includes('private-reference-'));assert.ok(!serialized.includes('https://example.com/'));
});
