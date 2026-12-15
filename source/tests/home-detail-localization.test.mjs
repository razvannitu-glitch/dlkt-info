import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {LOCALES,t} from '../.build/src/i18n/locale.js';
import {compactEditionStatus} from '../.build/src/iceo/editorial-presentation.js';
import {editionUpdateLabel} from '../.build/src/iceo/live-edition.js';

const reader=readFileSync('.build/src/iceo/browser.js','utf8');
const start=reader.indexOf('const detailParts = [];'),end=reader.indexOf("let languages = editionDetails.querySelector",start);
assert.ok(start>=0&&end>start,'actual compiled edition-detail renderer');
const availableStart=reader.indexOf('const availableArticleTotal ='),availableEnd=reader.indexOf('target.dataset.newsLanguage',availableStart);
assert.ok(availableStart>=0&&availableEnd>availableStart,'actual compiled available-original count');
const source=reader.slice(availableStart,availableEnd)+reader.slice(start,end);
const date='2026-11-29T12:34:00.000Z',city={name:'東京',countryCode:'JP',country:'Japan'};
const page={generatedAt:date,articleTotal:18};
function draw(code,patch={}){
 const nodes=new Map();
 function element(name){
  if(!nodes.has(name))nodes.set(name,{textContent:'',hidden:false,querySelector:selector=>element(name+':'+selector)});
  return nodes.get(name);
 }
 const tr=(key,params)=>t(code,key,params),note=element('status');
 const env={server:{page,loading:false,error:null,activeReceivedCount:4,retainedCount:2},stream:{total:12},newsSourceScope:'all',visible:Array(6),topCount:9,
  editionState:'ready',loading:false,automaticPublicLoad:false,lastLoadFailed:true,snapshot:{state:'partial',generatedAt:'2026-01-01T00:00:00Z'},localNewsCount:3,awaitingLocal:false,local:{supporting:[{}]},
  contextualCity:city,contextualLocation:'estimated',newsUpdates:9,live:{changes:{added:2,updated:3,removed:1,total:6}},reading:{pending:3},loadingPhase:'hidden',
  cityLabel:value=>{assert.strictEqual(value,city,'the renderer uses the selected city');return value.name;},
  getLocale:()=>code,formatted:value=>{assert.equal(value,date,'never use independent snapshot timestamp');return '29/11/2026 12:34';},countryLabel:(id,name)=>{assert.equal(id,'JP');assert.equal(name,'Japan');return '日本';},
  tr,required:element,note,compactEditionStatus,editionUpdateLabel,Intl,Date,...patch};
 env.server={unavailableSourceCount:0,...env.server};
 runInNewContext(source,env);
 return {text:element('#discovery-details-copy').textContent,compact:note.textContent,hidden:element('#discovery-details').hidden,tr};
}

test('actual compiled edition details localize loading counts, retention, update provenance and geography in every locale',()=>{
 for(const {code} of LOCALES){
  const result=draw(code),tr=result.tr;
  const expected=[
   tr('homeEditionGenerated',{time:'29/11/2026 12:34'}),
   tr('homeArticleCountAll',{stories:12,articles:18}),
   tr('homeRetainedProgress',{visible:6,received:4,total:9}),
   tr('homeRetainedReading',{count:2}),
   tr('homeEditionGrouping'),tr('homeRefreshRetained'),tr('partialCoverage'),
   tr('homeLocalReadingCount',{count:3}),tr('homeLocalSupporting',{count:1}),
   tr('homeUpdateAdded',{count:2}),tr('homeUpdateChanged',{count:3}),tr('homeUpdateRemoved',{count:1}),tr('homeUpdateLocal',{count:3}),
   tr('homeUpdateApplyHint',{action:tr('homeShowUpdates')}),
   tr('homeLocationCity',{city:'東京',country:'日本'}),tr('homeLocationEstimated')
  ];
  for(const phrase of expected)assert.ok(result.text.includes(phrase),code+':'+phrase);
  assert.equal(result.hidden,false);assert.ok(result.compact.includes(tr('homeUpdateCount',{count:9})),code);
  assert.ok(result.compact.includes(tr('refreshUnavailable')),code);
  assert.equal(result.text.includes(tr('homeArticleCountEdition',{stories:12,articles:18})),false,code);
  const edition=draw(code,{newsSourceScope:'edition',contextualLocation:'saved'});
  assert.ok(edition.text.includes(tr('homeArticleCountEdition',{stories:12,articles:18})),code);
  assert.ok(edition.text.includes(tr('homeLocationSaved')),code);
  assert.equal(edition.text.includes(tr('homeLocationEstimated')),false,code);
 }
});

test('outage, pending and empty editions never collapse into the same result or inherit a snapshot timestamp',()=>{
 for(const {code} of LOCALES){
  const base={stream:{total:0},visible:[],topCount:0,newsUpdates:0,localNewsCount:0,local:{supporting:[]},contextualCity:null,lastLoadFailed:false,snapshot:{state:'ready',generatedAt:'2026-01-01T00:00:00Z'}};
  const noPage={page:null,loading:false,error:null,retainedCount:0,activeReceivedCount:0};
  const scenarios=[
   {patch:{server:{...noPage,error:'network'},editionState:'unavailable'},key:'storiesUnavailable'},
   {patch:{server:{...noPage,loading:true},editionState:'pending'},key:'checkingSources'},
   {patch:{server:noPage,editionState:'ready'},key:'coveragePending'},
   {patch:{server:{...noPage,page:{...page,articleTotal:0}},editionState:'empty'},key:'homeEditionEmptyAll'},
   {patch:{server:{...noPage,page:{...page,articleTotal:0}},editionState:'empty',newsSourceScope:'edition'},key:'homeEditionEmptyLanguage'}
  ];
  for(const s of scenarios){
   const result=draw(code,{...base,...s.patch}),tr=result.tr;
   assert.ok(result.text.includes(tr(s.key)),code+':'+s.key);
   if(!s.patch.server.page)assert.equal(result.text.includes('29/11/2026 12:34'),false,code);
   if(s.key==='storiesUnavailable'||s.key==='checkingSources')assert.equal(result.text.includes(tr('homeEditionEmptyAll')),false,code);
  }
  const loading=draw(code,{...base,server:{...noPage,loading:true},editionState:'pending',loadingPhase:'slow'});
  assert.equal(loading.hidden,true);assert.equal(loading.compact,'');
 }
});

test('location and local detail statements reflect only the available context',()=>{
 for(const {code} of LOCALES){
  const selected=draw(code,{contextualLocation:'selected',awaitingLocal:true,local:{supporting:[{}]}}),tr=selected.tr;
  assert.ok(selected.text.includes(tr('homeLocationSelected')),code);assert.ok(selected.text.includes(tr('homeLocalChecking')),code);
  assert.equal(selected.text.includes(tr('homeLocalSupporting',{count:1})),false,code);
  const unknown=draw(code,{contextualLocation:null,local:{supporting:[]},newsUpdates:0});
  assert.ok(unknown.text.includes(tr('homeLocationCity',{city:'東京',country:'日本'})),code);
  assert.ok(unknown.text.includes(tr('homeLocalCoverageBelow')),code);
  for(const key of ['homeLocationSelected','homeLocationSaved','homeLocationEstimated'])assert.equal(unknown.text.includes(tr(key)),false,code+':'+key);
  assert.equal(unknown.text.includes(tr('homeUpdateApplyHint',{action:tr('homeShowUpdates')})),false,code);
 }
});

test('localized edition details exclude historical unavailable sources from the current article count',()=>{
 for(const {code} of LOCALES){
  const result=draw(code,{server:{page,loading:false,error:null,activeReceivedCount:4,retainedCount:2,unavailableSourceCount:5},
   stream:{total:10},topCount:7});
  assert.ok(result.text.includes(result.tr('homeArticleCountAll',{stories:10,articles:13})),code);
  assert.equal(result.text.includes(result.tr('homeArticleCountAll',{stories:10,articles:18})),false,code);
 }
});
