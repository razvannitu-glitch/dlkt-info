import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {LOCALES,MESSAGES,messageParameters} from '../.build/src/i18n/catalog.js';
import {t} from '../.build/src/i18n/locale.js';
import {NEWS_PAGE_SIZE} from '../.build/src/iceo/news-stream.js';

const keys=["homeRetainedReadingNotice","homeEmptyTodayEdition","homeEmptyRecentEdition","homeEmptyTodayAll","homeEmptyRecentAll","homeNationalSourcesUnavailable","homeReadingLimit","homeStartNewReading","homeExpiredReading","homeContinueUnseen","homeFindingUnseen","homeRetryLoading","homeFindUnseen","homeManualContinuationNotice","homeContinuationError","homeReadingExhausted","homeCheckNewStories"];
const source=readFileSync('.build/src/iceo/browser.js','utf8');
function compiledBlock(startMarker,endMarker){
 const start=source.indexOf(startMarker),end=source.indexOf(endMarker,start);
 assert.ok(start>=0&&end>start,'execute the actual compiled reader block: '+startMarker);
 return source.slice(start,end);
}
const emptyBlock=compiledBlock("if (!visible.length && loadingPhase === 'hidden')","const streamEnd = document.createElement('div');");
const controlsStart=source.indexOf("const streamEnd = document.createElement('div');");
const controlsMarker='controls.replaceChildren(...streamEnd.childNodes);';
const controlsEnd=source.indexOf(controlsMarker,controlsStart);
assert.ok(controlsStart>=0&&controlsEnd>controlsStart);
const controlsBlock=source.slice(controlsStart,controlsEnd+controlsMarker.length);
const retainedBlock=compiledBlock("if (server.retainedCount > 0)\n        host.append", 'let newsIndex = 0;');

class ElementFixture {
 constructor(tag,text=''){this.tag=tag;this.textContent=text;this.dataset={};this.childNodes=[];this.id='';this.disabled=false;}
 append(...nodes){this.childNodes.push(...nodes);}
 replaceChildren(...nodes){this.childNodes=[...nodes];}
}
const make=(tag,_class,text)=>new ElementFixture(tag,text);

test('all 30 locales provide the complete reading-feedback group with the same parameter contract',()=>{
 for(const {code} of LOCALES){
  for(const key of keys){
   const value=MESSAGES[code][key];
   assert.equal(typeof value,'string',code+':'+key);assert.ok(value.trim(),code+':'+key);
   assert.deepEqual(messageParameters(value),messageParameters(MESSAGES.en[key]),code+':'+key);
   if(code!=='en')assert.notEqual(value,MESSAGES.en[key],code+':'+key);
  }
 }
});

test('compiled empty results preserve period, source scope, coverage and unavailable distinctions in all locales',()=>{
 for(const {code} of LOCALES){
  const render=(overrides={})=>{
   const host=new ElementFixture('div');
   const context={host,make,visible:[],loadingPhase:'hidden',editionState:'empty',newsPeriod:'today',newsSourceScope:'all',
    countryProfile:null,language:code,languageLabel:()=> 'language '+code,countryLabel:(country,name)=>{assert.equal(country,'RO');assert.equal(name,'Romania');return 'România';},tr:(key,params)=>t(code,key,params),...overrides};
   runInNewContext(emptyBlock,context);return host.childNodes;
  };
  for(const scope of ['all','edition'])for(const period of ['today','recent']){
   const key=scope==='all'?(period==='today'?'homeEmptyTodayAll':'homeEmptyRecentAll'):(period==='today'?'homeEmptyTodayEdition':'homeEmptyRecentEdition');
   const nodes=render({newsSourceScope:scope,newsPeriod:period});assert.equal(nodes.length,1,code);
   assert.equal(nodes[0].textContent,period==='today'?t(code,key,{recent:t(code,'homeRecentPeriod')}):t(code,key),code+':'+scope+':'+period);
   assert.equal(nodes[0].id,'home-edition-empty',code);
   const unavailable=render({newsSourceScope:scope,newsPeriod:period,editionState:'unavailable',
    countryProfile:{state:'unconnected',countryCode:'RO',countryName:'Romania'}});
   assert.equal(unavailable.length,1,code);assert.equal(unavailable[0].textContent,t(code,'storiesUnavailable'),code);
   assert.equal(unavailable[0].id,'home-edition-unavailable',code);
  }
  const national=render({newsSourceScope:'edition',countryProfile:{state:'unconnected',countryCode:'RO',countryName:'Romania'}});
  assert.equal(national[0].textContent,t(code,'homeNationalSourcesUnavailable',{language:'language '+code,country:'România',recent:t(code,'homeRecentPeriod')}),code);
  for(const phase of ['initial','slow','error'])assert.equal(render({loadingPhase:phase}).length,0,code+':'+phase);
  assert.equal(render({visible:[{}]}).length,0,code+':visible reports suppress empty copy');
 }
});

test('compiled continuation feedback preserves action identity, precedence and disabled state in all locales',()=>{
 const cases=[
  {name:'limit before error',state:{limitReached:true,error:'expired',canContinue:true},keys:['homeReadingLimit','homeStartNewReading'],action:'newsReset'},
  {name:'expired before loading',state:{error:'expired',loading:true,canContinue:true},keys:['homeExpiredReading','homeContinueUnseen'],action:'publicMore',id:'home-more-button'},
  {name:'loading',state:{loading:true,canContinue:true},keys:['homeFindingUnseen'],action:'publicMore',id:'home-more-button',disabled:true},
  {name:'failed next page',state:{error:'unavailable',canContinue:true},keys:['homeContinuationError','homeRetryLoading'],action:'publicMore',id:'home-more-button'},
  {name:'manual continuation',state:{manualContinuation:true,canContinue:true},keys:['homeManualContinuationNotice','homeFindUnseen'],action:'publicMore',id:'home-more-button'},
  {name:'manual retry retains both notices',state:{manualContinuation:true,error:'unavailable',canContinue:true},keys:['homeManualContinuationNotice','homeContinuationError','homeRetryLoading'],action:'publicMore',id:'home-more-button'},
  {name:'ordinary continuation',state:{canContinue:true},keys:['showMore'],action:'publicMore',id:'home-more-button'},
  {name:'exhausted edition',state:{},keys:['homeReadingExhausted','homeCheckNewStories'],action:'newsRestart'},
  {name:'empty edition',state:{},keys:[],empty:true},
 ];
 for(const {code} of LOCALES)for(const scenario of cases){
  const controls=new ElementFixture('div'),remainingCount=37;
  const context={controls,document:{createElement:tag=>new ElementFixture(tag)},make,NEWS_PAGE_SIZE,remainingCount,
   language:code,tr:(key,params)=>t(code,key,params),visible:scenario.empty?[]:[{}],
   server:{limitReached:false,error:null,loading:false,canContinue:false,manualContinuation:false,...scenario.state}};
  runInNewContext(controlsBlock,context);
  const expected=scenario.keys.map(key=>key==='showMore'?t(code,key,{count:Math.min(NEWS_PAGE_SIZE,remainingCount),remaining:remainingCount}):t(code,key));
  assert.deepEqual(controls.childNodes.map(node=>node.textContent),expected,code+':'+scenario.name);
  const buttons=controls.childNodes.filter(node=>node.tag==='button');
  assert.equal(buttons.length,scenario.action?1:0,code+':'+scenario.name);
  if(scenario.action){
   const button=buttons[0];assert.equal(button.type,'button');assert.equal(button.id,scenario.id??'');
   assert.deepEqual(button.dataset,{[scenario.action]:'true'},code+':'+scenario.name);
   assert.equal(button.disabled,scenario.disabled??false,code+':'+scenario.name);
  }
 }
});

test('compiled retained-reading notice formats its count without renewing source checks, and zero stays absent',()=>{
 for(const {code} of LOCALES)for(const count of [0,1234]){
  const host=new ElementFixture('div'),server=Object.freeze({retainedCount:count}),before=JSON.stringify(server);
  runInNewContext(retainedBlock,{host,server,make,language:code,tr:(key,params)=>t(code,key,params)});
  assert.equal(JSON.stringify(server),before,'presentation cannot mutate its source state');
  assert.equal(host.childNodes.length,count>0?1:0,code);
  if(count>0)assert.equal(host.childNodes[0].textContent,t(code,'homeRetainedReadingNotice',{count}),code);
 }
});
