import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {LOCALES,MESSAGES,messageParameters} from '../.build/src/i18n/catalog.js';
import {t} from '../.build/src/i18n/locale.js';

const source=readFileSync('.build/src/iceo/browser.js','utf8');
function block(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,'compiled reader block: '+start);
 return source.slice(a,b);
}
class Element{
 constructor(tag,textContent=''){this.tag=tag;this.textContent=textContent;this.childNodes=[];}
 append(...nodes){this.childNodes.push(...nodes);}
}
function context(locale){
 return {languages:new Element('div'),tr:(key,params)=>t(locale,key,params),language:locale,countryLabel:(code,name)=>{assert.equal(code,'JP');assert.equal(name,'Japan');return '日本';},make:(tag,_class,text)=>new Element(tag,text)};
}
const keys=['homeRetainedLinksExpired','homeCoverageBreakdown','homeNoVerifiedLocal','homeNationalNotConnected','homeNationalNoEligible','homeUpdatesAdded','homeUpdatesChanged','homeUpdatesRemoved','homeUpdatesLocal','homeUpdatesAvailable','homeUpdateInstruction','homeLocationEstimated','homeLocationSaved','homeLocationSelected'];
test('every locale supplies all edition-coverage, update and location messages with exact parameter contracts',()=>{
 for(const {code} of LOCALES)for(const key of keys){
  const value=MESSAGES[code][key];
  assert.ok(value.trim(),code+':'+key);
  assert.deepEqual(messageParameters(value),messageParameters(MESSAGES.en[key]),code+':'+key);
  if(code!=='en')assert.notEqual(value,MESSAGES.en[key],code+':'+key);
 }
});

test('compiled geography coverage keeps publisher edition distinct from event location in every locale',()=>{
 const raw=block("languages.append(make('p', 'privacy-note', tr('homeCoverageBreakdown'","const anchor = anchors.find(");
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

test('actual compiled update detail preserves new, changed, removed and local counts and the localized action',()=>{
 const script=block('const updateParts = [','const editionGeneratedAt =')+'\nthis.result=updates;';
 for(const {code} of LOCALES){
  const changes={added:1234,updated:2,removed:3,total:1239};
  const env={...context(code),live:{changes},reading:{pending:4},newsUpdates:1243};
  runInNewContext(script,env);
  assert.equal(env.result,' '+[
   t(code,'homeUpdatesAdded',{count:1234}),t(code,'homeUpdatesChanged',{count:2}),
   t(code,'homeUpdatesRemoved',{count:3}),t(code,'homeUpdatesLocal',{count:4}),
  ].join(' · ')+'. '+t(code,'homeUpdateInstruction',{action:t(code,'homeShowUpdates')}),code);
  const none={...context(code),live:{changes:{added:0,updated:0,removed:0,total:0}},reading:{pending:0},newsUpdates:0};
  runInNewContext(script,none);assert.equal(none.result,'',code);
  const local={...none,reading:{pending:1},newsUpdates:1};
  runInNewContext(script,local);assert.equal(local.result,' '+t(code,'homeUpdatesLocal',{count:1})+'. '+t(code,'homeUpdateInstruction',{action:t(code,'homeShowUpdates')}),code);
 }
});
test('actual compiled location detail distinguishes approximate, saved and selected city without changing its identity',()=>{
 const script=block('const locationDetail =','if (detailCopy.textContent')+'\nthis.result=locationDetail;';
 for(const {code} of LOCALES){
  const city=Object.freeze({name:'東京',country:'Japan',countryCode:'JP'});
  for(const [state,key] of [['estimated','homeLocationEstimated'],['saved','homeLocationSaved'],['selected','homeLocationSelected']]){
   const env={...context(code),contextualCity:city,contextualLocation:state};
   runInNewContext(script,env);
   assert.equal(env.result,' '+t(code,key,{city:'東京',country:'日本'}),code+':'+state);
  }
  const env={...context(code),contextualCity:null,contextualLocation:'estimated'};
  runInNewContext(script,env);assert.equal(env.result,'',code);
 }
});
test('non-English compact status announces the update count, without changing its existing state precedence',()=>{
 const script=block("if (loadingPhase === 'hidden')","const editionDetails =");
 for(const {code} of LOCALES.filter(locale=>locale.code!=='en')){
  const env={...context(code),note:{textContent:''},loadingPhase:'hidden',getLocale:()=>code,server:{page:null},
   editionState:'ready',topCount:12,loading:false,automaticPublicLoad:false,lastLoadFailed:false,snapshot:null,newsUpdates:1234};
  runInNewContext(script,env);
  assert.equal(env.note.textContent,[t(code,'matchingStories',{count:12}),t(code,'partialCoverage'),t(code,'homeUpdatesAvailable',{count:1234})].join(' · '),code);
  env.editionState='unavailable';runInNewContext(script,env);assert.equal(env.note.textContent,t(code,'storiesUnavailable'),code);
  env.editionState='pending';env.topCount=0;runInNewContext(script,env);assert.equal(env.note.textContent,t(code,'loadingStories'),code);
  env.editionState='ready';env.topCount=12;env.newsUpdates=0;runInNewContext(script,env);assert.equal(env.note.textContent,[t(code,'matchingStories',{count:12}),t(code,'partialCoverage')].join(' · '),code);
 }
});
