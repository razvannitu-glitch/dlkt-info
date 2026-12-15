import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {LOCALES} from '../.build/src/i18n/catalog.js';
import {t} from '../.build/src/i18n/locale.js';

const reader=readFileSync('.build/src/iceo/browser.js','utf8');
const start=reader.indexOf('async function showNewsPage(');
const end=reader.indexOf("required('#discovery').addEventListener('click'",start);
assert.ok(start>=0&&end>start,'test executes the actual compiled progressive-loading handler');
const handler=reader.slice(start,end).trim();
function harness(){
 let release,renders=0,focus=0,calls=0,cancellations=0;const state={items:[{key:'old'}],loading:false,error:null,page:{nextCursor:'next'},initialized:true,
  activeReceivedCount:1,retainedCount:0,manualContinuation:false,limitReached:false,canContinue:true};
 const title={tabIndex:0,focus(){focus++;},getBoundingClientRect(){return {top:100,bottom:140};},scrollIntoView(){}};
 const old={dataset:{newsStreamKey:'old'}},added={dataset:{newsStreamKey:'new'},querySelector(){return title;}};
 const root={querySelectorAll(){return state.items.length>1?[old,added]:[old];}};
 const context={completeNewsEdition:false,contextualNeighborhood:undefined,language:'en',newsFilter:'all',newsPeriod:'today',newsSourceScope:'all',contextualCity:{id:'city'},contextualLocation:'estimated',contextualCountry:null,newsInteractionRevision:1,newsInteractionKey:'',restartNewsEdition:false,
  document:{visibilityState:'visible',body:{dataset:{entryView:'start'}}},innerHeight:800,
  announcement:{textContent:''},required(){return root;},getLocale(){return context.language;},tr:(key,params)=>t(context.language,key,params),
  renderDiscovery(){renders++;},
  editorialTranslations:{setLocale(){},setContext(){},reset(){}},
  newsContinuation:{cancelRecovery(){cancellations++;},view(){return state;},next(){calls++;return new Promise(resolve=>{release=()=>{state.items.push({key:'new'});state.activeReceivedCount=state.items.length;resolve();};});}},
 };
 const run=vm.runInNewContext('('+handler+')',context);
 return {context,run,release(){release();},cancelCount(){return cancellations;},result(){return {renders,focus,calls,announcement:context.announcement.textContent};}};
}
test('pending news continuation never focuses or announces a page after changing its period or reading context',async()=>{
 for(const [name,change] of [
  ['period',h=>{h.context.newsPeriod='recent';}],
  ['source scope',h=>{h.context.newsSourceScope='edition';}],
  ['local view',h=>{h.context.document.body.dataset.entryView='local';}],
  ['Explore',h=>{h.context.document.body.dataset.worldExplore='active';}],
  ['language',h=>{h.context.language='it';}],
  ['category',h=>{h.context.newsFilter='15000000';}],
  ['city',h=>{h.context.contextualCity={id:'other'};}],
  ['interaction revision',h=>{h.context.newsInteractionRevision+=2;}],
 ]){
  const h=harness(),pending=h.run(true);assert.equal(h.result().calls,1,name);change(h);h.release();await pending;
  assert.deepEqual(h.result(),{renders:0,focus:0,calls:1,announcement:''},name);
 }
});
test('news continuation focuses and announces the first appended heading in every unchanged reading language',async()=>{
 for(const {code:locale} of LOCALES){
  const h=harness();h.context.language=locale;const pending=h.run(true);h.release();await pending;
  assert.equal(h.result().renders,1,locale);assert.equal(h.result().focus,1,locale);
  assert.equal(h.result().announcement,t(locale,'homeMoreReportsAvailable'),locale);
 }
});
test('Explore, other reader views and hidden documents do not start news continuation',async()=>{
 for(const [name,change] of [
  ['Explore',h=>{h.context.document.body.dataset.worldExplore='active';}],
  ['local view',h=>{h.context.document.body.dataset.entryView='local';}],
  ['daily view',h=>{h.context.document.body.dataset.entryView='daily';}],
  ['hidden document',h=>{h.context.document.visibilityState='hidden';}],
 ]){
  const h=harness();change(h);const pending=h.run(true);
  // Release an unexpectedly started request so a failed guard reports directly,
  // rather than leaving a pending promise that cancels the rest of this file.
  if(h.result().calls)h.release();await pending;
  assert.deepEqual(h.result(),{renders:0,focus:0,calls:0,announcement:''},name);
 }
});
test('returning to the same News context still invalidates a request begun before an Explore or period round trip',async()=>{
 const renderStart=reader.indexOf('function renderDiscovery()');
 const begin=reader.indexOf('const interactionKey =',renderStart),finish=reader.indexOf('renderReturnBrief();',begin);
 assert.ok(renderStart>=0&&begin>renderStart&&finish>begin,'execute the actual compiled context revision guard');
 const selectionStart=reader.indexOf('const newsSelection =',renderStart),selectionEnd=reader.indexOf('\n',selectionStart);
 assert.ok(selectionStart>renderStart&&selectionEnd<begin,'execute the real local selection declaration with the guard');
 const contextGuard=reader.slice(selectionStart,selectionEnd)+'\n'+reader.slice(begin,finish);
 for(const [name,leave,returnToNews] of [
  ['Explore',h=>{h.context.document.body.dataset.worldExplore='active';},h=>{delete h.context.document.body.dataset.worldExplore;}],
  ['period',h=>{h.context.newsPeriod='recent';},h=>{h.context.newsPeriod='today';}],
  ['source scope',h=>{h.context.newsSourceScope='edition';},h=>{h.context.newsSourceScope='all';}],
  ['complete edition',h=>{h.context.completeNewsEdition=true;},h=>{h.context.completeNewsEdition=false;}],
  ['category and NF selection',h=>{h.context.newsFilter='15000000';},h=>{h.context.newsFilter='all';}],
  ['country-only',h=>{h.context.contextualCountry='DE';},h=>{h.context.contextualCountry='RO';}],
  ['city preference',h=>{h.context.contextualLocation='selected';},h=>{h.context.contextualLocation='estimated';}],
 ]){
  const h=harness();h.context.language='it';
  if(name==='country-only'){h.context.contextualCity=null;h.context.contextualCountry='RO';}
  const update=vm.runInNewContext('(function(){'+contextGuard+'})',h.context);
  update();const before=h.context.newsInteractionRevision,originalKey=h.context.newsInteractionKey,cancelBefore=h.cancelCount();
  const pending=h.run(true);assert.equal(h.result().calls,1,name);
  leave(h);update();returnToNews(h);update();
  assert.equal(h.context.newsInteractionKey,originalKey,'the final visible context matches the initial context');
  assert.equal(h.context.newsInteractionRevision,before+2,'both navigation changes invalidate earlier work');
  assert.equal(h.cancelCount(),cancelBefore+2,'both navigation changes cancel the earlier automatic recovery intent');
  update();assert.equal(h.cancelCount(),cancelBefore+2,'an unchanged rerender does not cancel a current recovery intent');
  h.release();await pending;
  assert.deepEqual(h.result(),{renders:0,focus:0,calls:1,announcement:''},name);
  assert.equal(h.context.language,'it','navigation does not alter the chosen reading language');
 }
});

test('a country-only change prevents focus and announcements from an earlier pending continuation',async()=>{
 for(const nextCountry of ['DE',null]){
  const h=harness();h.context.contextualCity=null;h.context.contextualCountry='RO';h.context.language='ro';
  const pending=h.run(true);assert.equal(h.result().calls,1);
  h.context.contextualCountry=nextCountry;h.release();await pending;
  assert.deepEqual(h.result(),{renders:0,focus:0,calls:1,announcement:''});
  assert.equal(h.context.language,'ro');
 }
});
