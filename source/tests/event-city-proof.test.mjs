import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import {eventCityProof} from '../.build/src/local/cities.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {cityJson} from '../.build/src/local/city-data.js';
import {EVENT_CITY_CATALOG_LEAVES,EVENT_CITY_CATALOG_ROOT,eventCountryCode,foldEventPlace,isEligibleEventCitySpelling,isEventCountryLabel,isGuardedEventCountryLabel,hashEventCityCatalogText,resolveEventCityProof,validEventCityProof} from '../.build/src/explore/event-city-identity.js';

const nodeSha=value=>createHash('sha256').update(value,'utf8').digest('hex');

test('public catalog SHA-256 agrees with standard vectors and independent Node UTF-8 hashing',()=>{
 for(const [text,expected] of [
  ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
  ['abc','ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
  ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq','248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1']
 ]){assert.equal(hashEventCityCatalogText(text),expected);assert.equal(nodeSha(text),expected);}
 for(const length of [1,55,56,57,63,64,65,119,120,128,255,1400]){
  const text='a'.repeat(length);assert.equal(hashEventCityCatalogText(text),nodeSha(text));
 }
 for(const text of ['DLKT_EVENT_CITY_V1_LEAF\0','DLKT_EVENT_CITY_V1_NODE\0','東京 Ελληνικά القاهرة București 🧭','é','e\u0301','\ud800'])assert.equal(hashEventCityCatalogText(text),nodeSha(text));
 assert.throws(()=>hashEventCityCatalogText('a'.repeat(100_001)),/EVENT_CITY_HASH_INPUT_LIMIT/u);
});

function proofFor(label){const proof=eventCityProof(label);assert.ok(proof,label);assert.ok(validEventCityProof(proof),label);return proof;}

test('exact catalog proof binds all original competing city candidates and globally explicit qualifiers',()=>{
 assert.equal(EVENT_CITY_CATALOG_LEAVES,322767);assert.match(EVENT_CITY_CATALOG_ROOT,/^[0-9a-f]{64}$/u);
 const paris=proofFor('Paris');assert.deepEqual(paris.candidates.map(c=>c[0]),['2988507','4717560','966166']);
 assert.equal(resolveEventCityProof(paris,'Paris',[]),null);
 assert.equal(resolveEventCityProof(paris,'Paris',['France'])?.cityId,'2988507');
 assert.equal(resolveEventCityProof(paris,'Paris',['Texas'])?.cityId,'4717560');
 assert.equal(resolveEventCityProof(paris,'Paris',['U.S.A.'])?.cityId,'4717560');
 assert.equal(resolveEventCityProof(paris,'Paris',['usa']),null);
 assert.equal(resolveEventCityProof(paris,'Paris',['Texas','FR']),null);
 assert.equal(resolveEventCityProof(paris,'Paris',['Japon']),null);
 const springfield=proofFor('Springfield');assert.ok(springfield.candidates.length>1);
 assert.equal(resolveEventCityProof(springfield,'Springfield',[])?.cityId,null);
 assert.equal(resolveEventCityProof(springfield,'Springfield',['US'])?.cityId,null);
 assert.equal(resolveEventCityProof(springfield,'Springfield',['Illinois','US'])?.cityId,'4250542');
 const native=proofFor('京都');assert.equal(resolveEventCityProof(native,'京都',[])?.cityId,'1857910');
 const bucharest=proofFor('București');assert.equal(resolveEventCityProof(bucharest,'Bucuresti',[])?.cityId,'683506');
 const normalized=foldEventPlace('  TŌKYŌ  ');assert.equal(normalized,'tokyo');
 assert.notEqual(foldEventPlace('は'),foldEventPlace('ば'));
 assert.equal(eventCityProof('No such city 73243'),null);
 assert.equal(resolveEventCityProof(native,'京都\u202e',[]),null);
 assert.equal(resolveEventCityProof(native,'京都',['123']),null);
});

test('catalog proof rejects candidate deletion, mutation, reordering, wrong path/position and wrong source label',()=>{
 const p=proofFor('Paris'),withTuple=(index,value)=>p.candidates.map((row,j)=>j===index?value:row);
 for(const candidate of [
  {...p,candidates:p.candidates.slice(0,1)},
  {...p,candidates:[...p.candidates].reverse()},
  {...p,candidates:withTuple(0,['42',...p.candidates[0].slice(1)])},
  {...p,candidates:withTuple(0,[p.candidates[0][0],'Wrong city',...p.candidates[0].slice(2)])},
  {...p,candidates:withTuple(0,[...p.candidates[0].slice(0,2),'GB',...p.candidates[0].slice(3)])},
  {...p,index:p.index+1}, {...p,index:-1}, {...p,index:EVENT_CITY_CATALOG_LEAVES},
  {...p,siblings:p.siblings.slice(1)},
  {...p,siblings:['0'.repeat(64),...p.siblings.slice(1)]},
  {...p,label:'london'}, {...p,label:'Paris'}, {...p,extra:true}, null,
 ])assert.equal(validEventCityProof(candidate),false);
 assert.equal(resolveEventCityProof(p,'London',['France']),null);
 assert.equal(resolveEventCityProof(p,'Paris',['France','Île-de-France','US']),null);
 assert.equal(resolveEventCityProof(p,'Paris',['France','']),null);
 assert.equal(resolveEventCityProof(p,'Paris',new Array(1)),null);
});

// The pinned catalog has an odd leaf count. Verify the last leaf against an
// independently selected lexicographic endpoint, including its required self sibling.
test('last odd catalog leaf duplicates its own hash at the bottom path level',()=>{
 let last='';
 for(const row of JSON.parse(cityJson).rows)for(const original of [row[1],...row[9]]){
  const label=foldEventPlace(original);if(label&&label.length<=100&&label>last)last=label;
 }
 const proof=proofFor(last);assert.equal(proof.index,EVENT_CITY_CATALOG_LEAVES-1);
 const leaf=nodeSha('DLKT_EVENT_CITY_V1_LEAF\0'+JSON.stringify([proof.label,proof.candidates]));
 assert.equal(proof.siblings[0],leaf);
 assert.equal(validEventCityProof({...proof,siblings:['0'.repeat(64),...proof.siblings.slice(1)]}),false);
});


test('all catalog countries and 30-locale CLDR names block city-label collisions, guarded names remain explicit',()=>{
 const countries=new Map(JSON.parse(cityJson).rows.map(row=>[row[2],row[3]]));
 assert.equal(countries.size,244);assert.equal(LOCALES.length,30);
 for(const [code,name] of countries){
  assert.ok(isEventCountryLabel(code),code);assert.ok(isEventCountryLabel(name),name);
  assert.equal(eventCountryCode(code),code);
  const canonical=eventCountryCode(name);assert.ok(canonical===null||canonical===code,name);
 }
 for(const {code:locale} of LOCALES){
  const labels=new Intl.DisplayNames([locale],{type:'region',fallback:'none'});
  for(const code of countries.keys()){
   const label=labels.of(code);if(!label||label===code)continue;
   assert.ok(isEventCountryLabel(label),`${locale}: ${label}`);
   const reverse=eventCountryCode(label);assert.ok(reverse===null||reverse===code,`${locale}: ${label}: ${reverse} != ${code}`);
   if(['GE','JO','TD','CG','CD','NE','OM'].includes(code))assert.ok(isGuardedEventCountryLabel(label),`${locale}: ${label}`);
  }
 }
 for(const name of ['Georgia','Jordan','Chad','Republic of the Congo','Democratic Republic of the Congo','Niger','Oman','GE','JO','CD','CG','NE','TD','OM']){
  assert.ok(isGuardedEventCountryLabel(name),name);assert.ok(isEventCountryLabel(name),name);
 }
 for(const [label,code] of [['USA','US'],['U.S.A.','US'],['UK','GB'],['Britain','GB'],['Hong Kong','HK'],['Ivory Coast','CI'],['Palestinian Territory','PS']]){
  assert.ok(isEventCountryLabel(label),label);assert.equal(eventCountryCode(label),code,label);assert.equal(isGuardedEventCountryLabel(label),false);
 }
 assert.equal(eventCountryCode('us'),null);assert.equal(eventCountryCode('uk'),null);
 assert.equal(eventCountryCode('AO'),'AO');assert.equal(eventCountryCode('Áo'),'AT');
 assert.equal(eventCountryCode('BI'),'BI');assert.equal(eventCountryCode('Bỉ'),'BE');
 for(const name of ['Yorkshire','No such country','Jordan Clinic','Congo Hospital','Paris'])assert.equal(isEventCountryLabel(name),false,name);
 assert.equal(isEventCountryLabel('Jor\u202edan'),false);
 for(const word of ['Reading','Nice','Orange','Mobile','Bath','Sale','Gap','Split','Victoria','Hamilton']){
  assert.ok(isEligibleEventCitySpelling(word));assert.equal(isEligibleEventCitySpelling(word.toLowerCase()),false,word);
 }
 assert.equal(isEligibleEventCitySpelling('京都'),true);assert.equal(isEligibleEventCitySpelling('京'),false);assert.equal(isEligibleEventCitySpelling('Nice\u202e'),false);
 const nice=proofFor('Nice');assert.equal(resolveEventCityProof(nice,'nice',['France']),null);
});


test('regenerate and verify all committed catalog blocks against the pinned source',()=>{
 const script=fileURLToPath(new URL('../scripts/build-event-city-blocks.mjs',import.meta.url));
 const result=execFileSync(process.execPath,[script,'--check'],{encoding:'utf8',timeout:60_000});
 assert.ok(result.includes(`EVENT_CITY_BLOCKS_VERIFIED 1261 ${EVENT_CITY_CATALOG_LEAVES} ${EVENT_CITY_CATALOG_ROOT}`));
});
