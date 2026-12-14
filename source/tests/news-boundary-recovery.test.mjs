import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const root='.';
function scenario(asset,options={}){
 const code=readFileSync(root+'/'+asset,'utf8'),start=code.indexOf('function restoreNewsContinuationBoundary('),end=code.indexOf('async function showNewsPage(',start);
 assert.ok(start>=0&&end>start);const body=code.slice(start,end);
 const calls=[],page={nextCursor:'accepted'},originals=[{key:'one'},{key:'two'}],current={page,items:originals,loading:false,error:null,manualContinuation:true,canContinue:true,limitReached:false};
 const view={innerWidth:390,innerHeight:844},doc={defaultView:view,visibilityState:'visible',body:{dataset:{entryView:'start'}},documentElement:{},querySelector:()=>null};
 let boundary={top:-1017,bottom:-973,left:24,right:366};
 const sentinel={isConnected:true,getBoundingClientRect:()=>boundary};
 const readings=[{getBoundingClientRect:()=>({top:-1400,bottom:-1100})},{getBoundingClientRect:()=>({top:-1130,bottom:-1000})}];
 const target={ownerDocument:doc,isConnected:true,dataset:{},contains:node=>readings.includes(node),querySelectorAll:selector=>{assert.equal(selector,'[data-news-stream-key], [data-knowledge-id]');return readings;}};
 const menu={getAttribute:()=>options.openMenu?'true':'false'},nav={hidden:!options.visibleNavigation};
 const control={hidden:false,contains:node=>node===sentinel,scrollIntoView(value){calls.push([value.block,value.behavior]);if(!options.failedReveal)boundary={top:17,bottom:61,left:24,right:366};}};
 const ids=new Map([['discovery-cards',target],['home-more-button',sentinel],['home-more-controls',control],['header-menu',menu],['header-navigation',nav]]);
 doc.getElementById=id=>ids.get(id)??null;doc.activeElement=doc.body;
 if(options.closedMenu||options.openMenu||options.visibleNavigation)doc.activeElement=menu;
 if(options.externalFocus)doc.activeElement={};if(options.cardFocus)doc.activeElement=readings[0];if(options.rootFocus)doc.activeElement=doc.documentElement;
 if(options.pageChanged)current.page={...page};if(options.noCursor)page.nextCursor=null;if(options.nullPage)current.page=null;
 if(options.countChanged)current.items=originals.slice(0,1);if(options.loading)current.loading=true;if(options.error)current.error=options.error;
 if(options.manual===false)current.manualContinuation=false;if(options.canContinue===false)current.canContinue=false;if(options.limit)current.limitReached=true;
 if(options.hidden)doc.visibilityState='hidden';if(options.explore)doc.body.dataset.worldExplore='active';if(options.otherEntry)doc.body.dataset.entryView='local';
 if(options.desktop)target.dataset.newsMasonry='true';if(options.detachedTarget)target.isConnected=false;if(options.replacedTarget)ids.set('discovery-cards',{});
 if(options.detachedSentinel)sentinel.isConnected=false;if(options.replacedSentinel)ids.set('home-more-button',{});if(options.dialog)doc.querySelector=()=>({});
 if(options.noView)doc.defaultView=null;if(options.hiddenControl)control.hidden=true;if(options.noControl)ids.delete('home-more-controls');if(options.outsideControl)control.contains=()=>false;
 if(options.boundaryBottom!==undefined)boundary={...boundary,top:options.boundaryBottom-44,bottom:options.boundaryBottom};
 if(options.offLeft)boundary={...boundary,left:-366,right:0};if(options.offRight)boundary={...boundary,left:390,right:440};
 if(options.visibleNews)readings[1]={getBoundingClientRect:()=>({top:-100,bottom:100})};
 if(options.visibleKnowledge)readings.push({getBoundingClientRect:()=>({top:200,bottom:500})});if(options.noReadings)readings.length=0;
 const context={newsContinuation:{view:()=>current},newsInteractionRevision:options.revisionChanged?5:4};
 runInNewContext(body+'\nthis.restore=restoreNewsContinuationBoundary;',context);
 const result=context.restore(target,sentinel,options.nullPage?null:page,2,4);
 assert.strictEqual(current.items,options.countChanged?current.items:originals);assert.equal(current.items[0]?.key,'one');
 return {result,calls};
}
for(const asset of ['.build/src/iceo/browser.js','public/iceo.js']){
 for(const options of [{},{closedMenu:true},{cardFocus:true},{rootFocus:true},{boundaryBottom:-600.01}])
  test(asset+': fresh downward recovery restores only the actual committed duplicate boundary '+JSON.stringify(options),()=>{
   assert.deepEqual(scenario(asset,options),{result:true,calls:[['nearest','instant']]});
  });
 for(const options of [{pageChanged:true},{noCursor:true},{nullPage:true},{countChanged:true},{loading:true},{error:'unavailable'},{error:'expired'},
  {manual:false},{canContinue:false},{limit:true},{revisionChanged:true},{hidden:true},{explore:true},{otherEntry:true},{desktop:true},
  {detachedTarget:true},{replacedTarget:true},{detachedSentinel:true},{replacedSentinel:true},{dialog:true},{externalFocus:true},{openMenu:true},
  {visibleNavigation:true},{noView:true},{hiddenControl:true},{noControl:true},{outsideControl:true},{boundaryBottom:-600},{boundaryBottom:20},
  {offLeft:true},{offRight:true},{visibleNews:true},{visibleKnowledge:true},{noReadings:true}])
  test(asset+': boundary recovery preserves ownership and content '+JSON.stringify(options),()=>{
   assert.deepEqual(scenario(asset,options),{result:false,calls:[]});
  });
 test(asset+': a failed physical reveal does not grant continuation intent',()=>{
  assert.deepEqual(scenario(asset,{failedReveal:true}),{result:false,calls:[['nearest','instant']]});
 });
}
