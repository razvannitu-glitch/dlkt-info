import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeCurrentCity,currentCountryHint,coarseLocationRequest} from '../.build/src/local/startup.js';
import {initializeCurrentCity as browserInitializeCurrentCity} from '../public/local-startup.js';

const bucharest=Object.freeze({id:'683506',name:'Bucharest',countryCode:'RO',country:'Romania',region:'Bucharest',lat:44.4323,lon:26.1063,timezone:'Europe/Bucharest'});
const london=Object.freeze({id:'2643743',name:'London',countryCode:'GB',country:'United Kingdom',region:'England',lat:51.5085,lon:-0.1257,timezone:'Europe/London'});
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});return{promise,resolve,reject};};

test('startup selects the current connection city through exactly one bounded hint request',async()=>{
  const reads=[],selected=[];
  const result=await initializeCurrentCity({readHint:async()=>{reads.push('hint');return{city:bucharest,countryCode:'RO',estimated:true};},maySelect:()=>true,select:async city=>{selected.push(city);}});
  assert.equal(result,'selected');
  assert.deepEqual(reads,['hint']);
  assert.deepEqual(selected,[bucharest]);
});

test('a manual choice made before startup prevents an automatic request or replacement',async()=>{
  let current=london,requests=0;
  const result=await initializeCurrentCity({readHint:async()=>{requests++;return{city:bucharest,countryCode:'RO',estimated:true};},maySelect:()=>false,select:async city=>{current=city;}});
  assert.equal(result,'superseded');
  assert.equal(requests,0);
  assert.equal(current,london);
});

test('manual city selection wins when the current-location response arrives later',async()=>{
  const pending=deferred();let manual=false,current=null,automaticSelections=0;
  const startup=initializeCurrentCity({readHint:()=>pending.promise,maySelect:()=>!manual,select:async city=>{automaticSelections++;current=city;}});
  manual=true;current=london;
  pending.resolve({city:bucharest,countryCode:'RO',estimated:true});
  assert.equal(await startup,'superseded');
  assert.equal(current,london);
  assert.equal(automaticSelections,0);
});

test('a failed location lookup has no retry and does not manufacture a saved or current city',async()=>{
  let requests=0,selections=0;
  const result=await initializeCurrentCity({readHint:async()=>{requests++;throw Error('NETWORK_UNAVAILABLE');},maySelect:()=>true,select:async()=>{selections++;}});
  assert.equal(result,'unavailable');
  assert.equal(requests,1);
  assert.equal(selections,0);
});

test('a late failed lookup cannot turn an existing manual choice into an unavailable location',async()=>{
  const pending=deferred();let manual=false,current=null;
  const startup=initializeCurrentCity({readHint:()=>pending.promise,maySelect:()=>!manual,select:async city=>{current=city;}});
  manual=true;current=london;pending.reject(Error('NETWORK_UNAVAILABLE'));
  assert.equal(await startup,'superseded');
  assert.equal(current,london);
});

test('unknown, country-only, malformed and non-estimated hints never become a current city',async()=>{
  const invalid=[null,[],{}, {city:null,estimated:true}, {countryCode:'RO',estimated:true}, {city:bucharest}, {city:bucharest,estimated:false}, {city:{...bucharest,timezone:'Invalid/Zone'},estimated:true}, {city:{...bucharest,lat:120},estimated:true}, {city:{...bucharest,id:'not-canonical'},estimated:true}];
  for(const hint of invalid){
    let selected=false;
    const result=await initializeCurrentCity({readHint:async()=>hint,maySelect:()=>true,select:async()=>{selected=true;}});
    assert.equal(result,'unavailable');assert.equal(selected,false);
  }
});

test('a selection failure is not reported as a completed location selection',async()=>{
  await assert.rejects(initializeCurrentCity({readHint:async()=>({city:bucharest,countryCode:'RO',estimated:true}),maySelect:()=>true,select:async()=>{throw Error('SELECTION_FAILED');}}),/SELECTION_FAILED/u);
});

test('country-only context remains weaker than a selected city and never creates city data',()=>{
  const hint=Object.freeze({countryCode:'RO',estimated:true}),before=JSON.stringify(hint);
  assert.equal(currentCountryHint(hint,null),'RO');
  assert.equal(currentCountryHint(hint,bucharest),null);
  assert.equal(currentCountryHint(hint,london),null);
  assert.equal(currentCountryHint(hint,null,true),null);
  assert.equal(JSON.stringify(hint),before);
  for(const value of [null,[],{},'RO',{countryCode:'RO'},{countryCode:'ZZ',estimated:true},{countryCode:'ro',estimated:true},
    {countryCode:'RO',estimated:false},{countryCode:'RO',estimated:true,city:null},
    {countryCode:'RO',estimated:true,timezone:'Europe/Bucharest'},
    {countryCode:'RO',estimated:true,[Symbol('extra')]:true},Object.create(hint)]){
    assert.equal(currentCountryHint(value,null),null);
  }
});

test('coarse device suggestions retain only required fields and account for rounding exactly once',()=>{
 const now=Date.parse('2026-12-03T10:00:00.000Z');
 const result=coarseLocationRequest(44.4349,26.1049,100,now,now);
 assert.ok(result);assert.equal(Object.isFrozen(result),true);
 assert.deepEqual(Object.keys(result).sort(),['accuracy','lat','lon','timestamp']);
 assert.equal(result.lat,44.43);assert.equal(result.lon,26.1);assert.equal(result.timestamp,now);
 assert.ok(result.accuracy>=100+112000*(0.0049+0.0049));
 assert.deepEqual(coarseLocationRequest(result.lat,result.lon,result.accuracy,result.timestamp,now),result,
  'the server can validate already coarsened coordinates without adding the margin again');
});

test('near-threshold device accuracy is rejected only when effective uncertainty exceeds the existing boundary',()=>{
 const now=Date.parse('2026-12-03T10:00:00.000Z');
 assert.equal(coarseLocationRequest(44.4349,26.1049,4990,now,now),null);
 assert.deepEqual(coarseLocationRequest(44,26,4990,now,now),{lat:44,lon:26,accuracy:4990,timestamp:now});
 assert.deepEqual(coarseLocationRequest(44,26,5000,now,now),{lat:44,lon:26,accuracy:5000,timestamp:now});
 assert.equal(coarseLocationRequest(44.4349,26.1049,5000,now,now),null);
 assert.equal(coarseLocationRequest(44,26,5000.1,now,now),null);
});

test('invalid, stale and future device positions cannot become a coarse request',()=>{
 const now=Date.parse('2026-12-03T10:00:00.000Z');
 for(const args of [[44,26,-1,now,now],[44,26,100,now-120001,now],[44,26,100,now+5001,now],
  [91,26,100,now,now],[44,181,100,now,now],[NaN,26,100,now,now],[44,Infinity,100,now,now],
  [44,26,NaN,now,now],[44,26,100,NaN,now],[44,26,100,now,NaN],['44',26,100,now,now]]){
  assert.equal(coarseLocationRequest(...args),null);
 }
});

test('IP country and city must be one coherent hint in both the compiled and browser startup owners',async()=>{
 for(const initialize of [initializeCurrentCity,browserInitializeCurrentCity]){
  for(const hint of [
   {city:bucharest,estimated:true},
   {city:bucharest,countryCode:null,estimated:true},
   {city:bucharest,countryCode:'GB',estimated:true},
   {city:bucharest,countryCode:'ro',estimated:true},
   {city:{...bucharest,countryCode:'ZZ'},countryCode:'ZZ',estimated:true},
   {city:london,countryCode:'RO',estimated:true},
  ]){
   let selected=0;
   assert.equal(await initialize({readHint:async()=>hint,maySelect:()=>true,select:async()=>{selected++;}}),'unavailable');
   assert.equal(selected,0,'a rejected city cannot overwrite the country-only context');
  }
  for(const city of [bucharest,london]){
   const hint={city,countryCode:city.countryCode,estimated:true},selected=[];
   assert.equal(await initialize({readHint:async()=>hint,maySelect:()=>true,select:async current=>selected.push(current)}),'selected');
   assert.deepEqual(selected,[city]);
  }
 }
});
