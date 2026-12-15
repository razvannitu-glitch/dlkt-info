import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {LOCALES,t} from '../.build/src/i18n/locale.js';

const reader=readFileSync('.build/src/iceo/browser.js','utf8');
function block(start,end){
 const a=reader.indexOf(start),b=reader.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,'compiled reader block: '+start);
 return reader.slice(a,b);
}
class Element{
 constructor(tag,textContent=''){this.tag=tag;this.textContent=textContent;this.childNodes=[];this.dataset={};this.disabled=false;}
 append(...nodes){this.childNodes.push(...nodes);}
 replaceChildren(...nodes){this.childNodes=[...nodes];}
}
function context(locale){
 const host=new Element('div'),controls=new Element('div'),languages=new Element('div');
 return {host,controls,languages,tr:(key,params)=>t(locale,key,params),language:locale,languageLabel:()=> '日本語',countryLabel:(code,name)=>{assert.equal(code,'JP');assert.equal(name,'Japan');return '日本';},make:(tag,_class,text)=>new Element(tag,text),document:{createElement:tag=>new Element(tag)},Math,NEWS_PAGE_SIZE:20,remainingCount:37};
}

test('compiled empty-state renderer distinguishes time, source scope, disconnected country and outage in all locales',()=>{
 const source=block("if (!visible.length && loadingPhase === 'hidden')","const streamEnd =");
 for(const {code} of LOCALES){
  const profile={state:'unconnected',countryCode:'JP',countryName:'Japan'};
  const scenarios=[
   {period:'today',scope:'all',key:'homeEmptyTodayAll',coverage:true},
   {period:'today',scope:'edition',key:'homeEmptyTodayEdition',coverage:true},
   {period:'recent',scope:'all',key:'homeEmptyRecentAll'},
   {period:'recent',scope:'edition',key:'homeEmptyRecentEdition'},
   {period:'today',scope:'edition',countryProfile:profile,key:'homeNationalNotConnectedHint',params:{country:'日本',language:'日本語'}},
   {period:'recent',scope:'edition',countryProfile:profile,state:'unavailable',key:'storiesUnavailable'},
  ];
  for(const s of scenarios){
   const env={...context(code),visible:[],loadingPhase:'hidden',editionState:s.state??'empty',newsPeriod:s.period,newsSourceScope:s.scope,countryProfile:s.countryProfile??null};
   runInNewContext(source,env);
   assert.equal(env.host.childNodes.length,1,code);
   assert.equal(env.host.childNodes[0].id,'home-edition-'+env.editionState);
   assert.equal(env.host.childNodes[0].textContent,t(code,s.key,s.params)+(s.coverage?' '+t(code,'partialCoverage'):''),code+':'+s.key);
  }
  for(const [visible,loadingPhase] of [[[{key:'article'}],'hidden'],[[],'initial'],[[],'slow'],[[],'error']]){
   const env={...context(code),visible,loadingPhase,editionState:'empty',newsPeriod:'recent',newsSourceScope:'all',countryProfile:null};
   runInNewContext(source,env);assert.equal(env.host.childNodes.length,0,code+':'+loadingPhase);
  }
 }
});

test('compiled continuation controls preserve action identities, branch precedence and counts across all locales',()=>{
 const source=block("const streamEnd = document.createElement('div');","controls.replaceChildren(...streamEnd.childNodes);")+"controls.replaceChildren(...streamEnd.childNodes);";
 const base={limitReached:false,error:null,loading:false,canContinue:false,manualContinuation:false};
 for(const {code} of LOCALES){
  const scenarios=[
   {server:{limitReached:true,error:'expired'},keys:['homeReadingLimit','homeNewReading'],action:'newsReset'},
   {server:{error:'expired'},keys:['homeExpiredContinuation','homeContinueUnseen'],action:'publicMore'},
   {server:{loading:true,canContinue:true},keys:['homeFindingUnseen'],action:'publicMore',disabled:true},
   {server:{error:'network',canContinue:true},keys:['homeContinuationError','homeRetryLoading'],action:'publicMore'},
   {server:{error:'unavailable',canContinue:true},keys:['homeContinuationError','homeRetryLoading'],action:'publicMore'},
   {server:{error:'expired',canContinue:true},keys:['homeExpiredContinuation','homeContinueUnseen'],action:'publicMore'},
   {server:{manualContinuation:true,canContinue:true},keys:['homeManualContinuation','homeFindUnseen'],action:'publicMore'},
   {server:{canContinue:true},keys:['showMore'],action:'publicMore'},
   {server:{},keys:['homeReadingExhausted','homeCheckNewStories'],action:'newsRestart'},
  ];
  for(const s of scenarios){
   const env={...context(code),newsSelection:'browse',visible:[{key:'old'}],server:{...base,...s.server}};
   runInNewContext(source,env);
   assert.deepEqual(env.controls.childNodes.map(n=>n.textContent),s.keys.map(k=>t(code,k,k==='showMore'?{count:20,remaining:37}:undefined)),code);
   const button=env.controls.childNodes.at(-1);
   assert.equal(button.tag,'button');assert.equal(button.type,'button');
   assert.equal(button.dataset[s.action],'true');assert.equal(button.disabled,s.disabled??false);
   assert.deepEqual(Object.keys(button.dataset),[s.action],'only the applicable action is exposed');
   if(s.action==='publicMore')assert.equal(button.id,'home-more-button');
  }
  for(const state of [{},{loading:true,canContinue:true},{error:'unavailable',canContinue:true},{error:'expired',canContinue:true}]){
   const env={...context(code),visible:[],server:{...base,...state,page:null}};
   runInNewContext(source,env);assert.equal(env.controls.childNodes.length,0,code+': first-page panel owns feedback and retry');
  }
 }
});

test('compiled geography coverage keeps publisher edition distinct from event location in every locale',()=>{
 const raw=block("languages.append(make('p', 'privacy-note', tr('homeCoverageBreakdown'","for (const anchor of anchors)");
 const source=raw.replace(/\s*\}\s*\}\s*$/u,'');
 assert.notEqual(source,raw,'strip two enclosing coverage/page braces');
 for(const {code} of LOCALES){
  const scenarios=[
   {coverage:{national:1234,local:3,international:7},profile:null,notes:[]},
   {coverage:{national:0,local:0,international:7},profile:{state:'unconnected',countryCode:'JP',countryName:'Japan'},notes:['homeNoVerifiedLocal','homeNationalNotConnected']},
   {coverage:{national:0,local:0,international:7},profile:{state:'currentNoArticles',countryCode:'JP',countryName:'Japan'},notes:['homeNoVerifiedLocal','homeNationalNoEligible']},
   {coverage:{national:0,local:2,international:7},profile:null,notes:[]},
  ];
  for(const s of scenarios){
   const env={...context(code),coverage:s.coverage,countryProfile:s.profile};
   runInNewContext(source,env);
   assert.deepEqual(env.languages.childNodes.map(n=>n.textContent),[t(code,'homeCoverageBreakdown',s.coverage),...s.notes.map(k=>t(code,k,k==='homeNationalNotConnected'?{country:'日本'}:undefined))],code);
  }
 }
});


test('the compiled compact refresh keeps the exact accessible update count while bounding its visual badge',()=>{
 const source=block('button.textContent = newsUpdates','const globalEditionState =');
 for(const {code} of LOCALES)for(const newsUpdates of [0,7,99,123]){
  const attributes=new Map(),button={textContent:'',dataset:{updateCount:'previous'},title:'',setAttribute:(name,value)=>attributes.set(name,value)};
  runInNewContext(source,{...context(code),button,newsUpdates,Intl});
  const expected=newsUpdates?t(code,'homeShowUpdates')+' · '+new Intl.NumberFormat(code).format(newsUpdates):t(code,'refresh');
  assert.equal(button.textContent,expected);assert.equal(attributes.get('aria-label'),expected);assert.equal(button.title,expected);
  if(newsUpdates)assert.equal(button.dataset.updateCount,new Intl.NumberFormat(code).format(Math.min(newsUpdates,99))+(newsUpdates>99?'+':''));
  else assert.equal(Object.hasOwn(button.dataset,'updateCount'),false,'a completed refresh removes a previously visible update badge');
 }
});

test('the localized reader distinguishes unknown story counts from a confirmed empty edition',()=>{
 const source=block('const availableArticleTotal =','target.dataset.newsLanguage')+
  block("const progress = required('#home-news-progress');","host.dataset.editionState");
 const html=readFileSync('public/iceo.html','utf8');
 assert.match(html,/<p id="discovery-loading-kicker"[^>]*data-i18n="dailyBriefTitle"/u);
 for(const locale of ['ro','it']){
  const progress=new Element('p'),filterProgress=new Element('p');
  const environment={...context(locale),server:{page:null,retainedCount:0,activeReceivedCount:0,unavailableSourceCount:0},visible:[],topCount:0,
   stream:{total:0},newsSourceScope:'all',required:selector=>selector==='#home-news-progress'?progress:filterProgress};
  const render=runInNewContext('(function(){'+source+'})',environment);
  render();
  assert.equal(progress.hidden,true);assert.equal(progress.textContent,'');assert.equal(progress.title,'');
  assert.equal(filterProgress.hidden,true);assert.equal(filterProgress.textContent,'');
  environment.server.page={articleTotal:0};render();
  assert.equal(progress.hidden,false);assert.equal(filterProgress.hidden,false);
  assert.equal(progress.textContent,t(locale,'homeShownProgress',{visible:0,total:0}));
  assert.equal(filterProgress.textContent,progress.textContent);
  assert.equal(progress.title,t(locale,'homeArticleCountAll',{stories:0,articles:0}));
  environment.server.page=null;render();
  assert.equal(progress.textContent,'');assert.equal(filterProgress.textContent,'');assert.equal(progress.title,'');
 }
});
