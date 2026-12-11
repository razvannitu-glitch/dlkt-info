import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// This is a wiring regression using actual compiled browser code and a controlled
// continuation transport, not proof of DOM scrolling, live inventory or localization.
// The real NewsContinuation/NewsPageService 1,009-event fixture is covered separately
// by source/tests/news-home-continuation.test.mjs.
const browser=readFileSync(new URL('../source/public/iceo.js',import.meta.url),'utf8');
function section(start,end){
 const first=browser.indexOf(start),last=browser.indexOf(end,first);
 assert.ok(first>=0&&last>first,'actual compiled reader section exists');
 return browser.slice(first,last);
}
const action=section('async function showNewsPage(',"required('#discovery').addEventListener('click'");
const wiring=section("const sentinel = controls.querySelector('#home-more-button');",'\n    //');

test('plain daily opening arms scroll and reaches at least 500 distinct fixture events without a click',async()=>{
 const items=Array.from({length:11},(_,i)=>({key:'event:'+i}));
 const prefix=items.map(x=>x.key);
 let expansions=0,pages=0,renders=0,focused=0,callback=null;
 const view=()=>({items,loading:false,error:null,manualContinuation:false,limitReached:false,
  canExpand:expansions===0,canContinue:expansions===1&&items.length<520,
  page:{nextCursor:expansions===1&&items.length<520?'cursor:'+items.length:null},queuedCount:0});
 function append(){const n=items.length;items.push(...Array.from({length:Math.min(20,520-n)},(_,i)=>({key:'event:'+(n+i)})));}
 const model={view,async expandDailyReading(){expansions++;append();},async next(){pages++;append();}};
 const env={document:{visibilityState:'visible',body:{dataset:{entryView:'start'}}},newsContinuation:model,
  required:()=>({querySelectorAll:()=>[],dataset:{}}),getLocale:()=> 'ro',
  newsSourceScope:'all',newsFilter:'all',newsPeriod:'today',contextualCity:null,contextualCountry:'RO',
  newsInteractionRevision:0,renderDiscovery(){renders++;},announcement:{set textContent(value){focused++;}},tr:key=>key};
 runInNewContext(action+'\nthis.advance=showNewsPage;',env);
 let work;
 const arm=()=>{callback=null;
  runInNewContext(wiring,{controls:{querySelector:()=>({})},server:view(),stopNewsObserver:null,
   observeNewsStream(_sentinel,next){callback=next;return()=>{};},showNewsPage(focus){assert.equal(focus,false);work=env.advance(focus);}});
 };
 arm();
 assert.equal(typeof callback,'function','finite daily opening must arm the automatic continuation');
 for(let i=0;i<30&&items.length<500;i++){
  assert.equal(typeof callback,'function','observer must rearm before exhaustion');
  callback();await work;arm();
 }
 assert.ok(items.length>=500);
 assert.equal(new Set(items.map(item=>item.key)).size,items.length);
 assert.deepEqual(items.slice(0,prefix.length).map(x=>x.key),prefix);
 assert.equal(expansions,1);assert.equal(renders,expansions+pages);assert.equal(focused,0);
});
