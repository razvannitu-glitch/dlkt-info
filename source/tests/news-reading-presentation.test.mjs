import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const browser=readFileSync('.build/src/iceo/browser.js','utf8');
function section(start,end){
 const first=browser.indexOf(start),last=browser.indexOf(end,first);
 assert.ok(first>=0&&last>first,'execute the compiled reader boundary');
 return browser.slice(first,last);
}

test('the actual renderer asks for selected-locale text on an unchanged transport page',()=>{
 const code=section('const newsroomState =','target.dataset.newsroomReadings =');
 const item={key:'retained',card:{sourceUrl:'https://example.test/original'}},page={language:'ro'},calls=[];
 const context={server:{page},checkedItems:new Set([item]),language:'en',newsroomEdition:{sync(...args){calls.push(args);return 'pending';}}};
 runInNewContext(code,context);
 assert.equal(calls.length,1);assert.strictEqual(calls[0][0],page);
 assert.strictEqual(calls[0][1][0],item);assert.equal(calls[0][2],'en');
 assert.equal(page.language,'ro','rendering cannot relabel the signed source-page language');
});

function pendingPresentation({reading=4,displayed=4,previous='ro',selected='en'}={}){
 let cleared=0;const attributes=new Map(),button={disabled:false};
 const target={dataset:{newsLanguage:previous},setAttribute(name,value){attributes.set(name,value);}};
 const context={deferAutomatic:true,displayedNewsReadingId:displayed,server:{readingId:reading},language:selected,target,
  controls:{querySelector(){return button;}},showInitialLoading(){cleared++;}};
 runInNewContext('(function(){'+section('if (deferAutomatic) {','const sourcePresentation =')+'})()',context);
 return {cleared,attributes,button,target};
}

test('a language-only catalog wait retains the visible reading and source links',()=>{
 const result=pendingPresentation();
 assert.equal(result.cleared,0,'a pending presentation must not erase the existing edition');
 assert.equal(result.attributes.get('aria-busy'),'true');assert.equal(result.button.disabled,true);
 assert.equal(result.target.dataset.newsLanguage,'ro','old text is not mislabeled as the selected language');
});

test('pending presentation clears a genuinely replaced reading but preserves same-language pages',()=>{
 assert.equal(pendingPresentation({reading:5}).cleared,1);
 assert.equal(pendingPresentation({displayed:null}).cleared,1);
 const same=pendingPresentation({selected:'ro'});assert.equal(same.cleared,0);assert.equal(same.button.disabled,true);
});

function anchors({previous='ro',selected='en',masonry='false',scroll=850}={}){
 const first={dataset:{newsStreamKey:'same-event'},getBoundingClientRect:()=>({top:-25,bottom:275})};
 const offscreen={dataset:{newsStreamKey:'older-event'},getBoundingClientRect:()=>({top:-500,bottom:-200})};
 const target={dataset:{newsLanguage:previous,newsMasonry:masonry},querySelectorAll:()=>[offscreen,first]};
 const context={window:{scrollY:scroll},innerHeight:800,target,getLocale:()=>selected};
 const code=section('const anchors =','const now = Date.now();');
 const result=runInNewContext('(function(){'+code+'return anchors;})()',context);
 return {result,first};
}

test('a language replacement retains the visible event anchor in a native single-column reader',()=>{
 const value=anchors();assert.equal(value.result.length,1);assert.strictEqual(value.result[0].node,value.first);
 assert.equal(value.result[0].top,-25);
});

test('anchor retention leaves top-of-page and ordinary native scrolling under browser control',()=>{
 assert.equal(anchors({scroll:0}).result.length,0);
 assert.equal(anchors({selected:'ro'}).result.length,0);
 assert.equal(anchors({selected:'ro',masonry:'true'}).result.length,1);
});
