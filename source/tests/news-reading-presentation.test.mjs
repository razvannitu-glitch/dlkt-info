import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {findCity} from '../.build/src/local/cities.js';
import {NOW,article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const browser=readFileSync('.build/src/iceo/browser.js','utf8');
function section(start,end){
 const first=browser.indexOf(start),last=browser.indexOf(end,first);
 assert.ok(first>=0&&last>first,'execute the compiled reader boundary');
 return browser.slice(first,last);
}

test('translation context follows the actual edition identity across locales and real geography changes',async()=>{
 const source=new NewsPageService(new CorpusMemoryStore([epoch([article(101),article(102)])]),'reading-presentation-fixture-key-'.repeat(3),()=>NOW);
 const model=new NewsContinuation(async url=>Response.json(await source.read(parseNewsPageRequest(url))),()=>NOW);
 const keys=[],pending=[];let recoveryCancellations=0;
 const environment={newsSourceScope:'all',newsSelection:'browse',newsFilter:'all',newsPeriod:'recent',contextualNeighborhood:undefined,
  contextualCity:findCity('683506'),contextualCountry:'RO',contextualLocation:'selected',restartNewsEdition:false,applyPublicUpdate:false,
  newsInteractionKey:'',newsInteractionRevision:0,language:'ro',now:NOW,context:{countryCode:'RO'},
  document:{body:{dataset:{entryView:'start'}}},getLocale:()=>environment.language,
  editorialTranslations:{setLocale(){},setContext(key){keys.push(key);},reset(){}},
  newsContinuation:{cancelRecovery(){recoveryCancellations++;model.cancelRecovery();},start(context,restart){const work=model.start(context,restart);pending.push(work);return work;},view:()=>model.view()},
  continuationItems:()=>[],
 };
 const code=section('const interactionKey =','renderReturnBrief();')+'\n'+section('void newsContinuation.start({','const checkedItems =');
 const render=async()=>{
  const before=keys.length;
  runInNewContext('(function(){'+code+'})()',environment);await Promise.all(pending.splice(0));
  assert.equal(model.view().error,null);assert.equal(keys.length,before+1,'one context owner runs after edition selection');
  return {key:keys.at(-1),readingId:model.view().readingId};
 };
 const ro=await render(),cancelAfterFirst=recoveryCancellations,unchanged=await render();
 assert.equal(unchanged.readingId,ro.readingId);assert.equal(recoveryCancellations,cancelAfterFirst,'ordinary rerender retains the active recovery intent');
 environment.language='it';const it=await render();environment.language='ro';const returned=await render();
 assert.equal(recoveryCancellations,cancelAfterFirst+2,'both all-source presentation changes invalidate automatic recovery');
 assert.equal(it.readingId,ro.readingId);assert.equal(returned.readingId,ro.readingId);
 assert.equal(it.key,ro.key,'presentation language cannot clear already validated readings');assert.equal(returned.key,ro.key);
 environment.newsSourceScope='edition';const editionRo=await render();environment.language='it';const editionIt=await render();
 assert.notEqual(editionIt.readingId,editionRo.readingId);assert.notEqual(editionIt.key,editionRo.key,'edition-source language changes still reset');
 environment.newsSourceScope='all';const city=await render();
 environment.contextualCity=findCity('2643743');environment.contextualCountry='GB';environment.context.countryCode='GB';
 const moved=await render();assert.notEqual(moved.readingId,city.readingId);assert.notEqual(moved.key,city.key,'actual city changes clear reading replies');
});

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
