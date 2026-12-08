import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {LOCALES,t} from '../.build/src/i18n/locale.js';

const reader=readFileSync(new URL('../.build/src/iceo/browser.js',import.meta.url),'utf8');
const start=reader.indexOf('if (!suppressLocalPending && !local.supporting.length');
const end=reader.indexOf('displayedNewsReadingId =',start);
assert.ok(start>=0&&end>start);
const renderer=reader.slice(start,end);
const city={name:'București'};
const make=(tag,style,textContent='')=>({tag,textContent,children:[],setAttribute(){},append(...nodes){this.children.push(...nodes);}});
function draw(locale,patch={}){
 const extrasHost=make('section','','');
 const context={extrasHost,make,language:locale,tr:(key,params)=>t(locale,key,params),suppressLocalPending:false,local:{supporting:[]},localNewsCount:0,recoveryNews:[],
  contextualCity:city,contextualLocationPending:false,contextualNeighborhood:null,contextualLocalState:'loaded',contextualLocal:null,awaitingLocal:false,newsSourceScope:'all',
  now:300001,localCoverageReading:()=>[],cityLabel:value=>value.name,formatted:()=> '12:45',...patch};
 runInNewContext(renderer,context);
 return Object.fromEntries(extrasHost.children.map(el=>[el.id,el.children.map(c=>c.textContent)]));
}
test('local status and coverage respect the reading language for pending, failed, expired and empty checks',()=>{
 for(const {code} of LOCALES){
  const tr=(key,params)=>t(code,key,params);
  for(const [patch,expected] of [
   [{awaitingLocal:true,contextualLocalState:'loading'},tr('homeLocalChecking')],
   [{contextualLocal:{checkedAt:new Date(0).toISOString()}},tr('homeLocalCheckExpired')+' '+tr('refreshHint')],
   [{contextualLocalState:'unavailable'},tr('homeLocalCheckUnavailable')+' '+tr('refreshHint')],
   [{},tr('homeLocalEmptyAll')],
   [{newsSourceScope:'edition'},tr('homeLocalEmptyLanguage')],
  ])assert.deepEqual(draw(code,patch)['home-local-state'],[expected],code);
  assert.deepEqual(draw(code,{contextualLocalState:'unavailable'})['home-coverage'],
   [tr('homeLocalCoverageTitle'),tr('homeLocalUnverifiedCoverage'),tr('homeLocalCityOnly')],code);
  assert.deepEqual(draw(code,{contextualLocal:{checkedAt:new Date(0).toISOString()},contextualNeighborhood:'Drumul Taberei'})['home-coverage'],
   [tr('homeLocalCoverageTitle'),tr('homeLocalCheckedAt',{time:'12:45'}),'Drumul Taberei · București'],code);
  assert.deepEqual(draw(code,{contextualCity:null,contextualLocationPending:true,awaitingLocal:true}),{'home-local-state':[tr('homeLocalChecking')]},code);
 }
});
