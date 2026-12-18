import test from 'node:test';
import assert from 'node:assert/strict';
import {cityJson} from '../.build/src/local/city-data.js';
import {eventCityProof,findCity} from '../.build/src/local/cities.js';
import {foldEventPlace,resolveEventCityProof} from '../.build/src/explore/event-city-identity.js';
import {pageItemEventTier,resolveSourceGeography} from '../.build/src/iceo/news-event-geography.js';

test('An exact marked canonical spelling survives a conflicting plain alias, with all candidates proved',()=>{
 const title='Accident grav cu un autocar în Bacău. Cinci persoane au ajuns la spital, iar șoferul a rămas încarcerat.';
 const item={kind:'global',card:{id:'99f3427053b1779a513dc4b2',title,publisher:'Digi24',contentHash:'80626beef1861dcd52b20786fb341cd29167f68c57ac4eaaa312d233931a3f89'}};
 const check=(text,cityId,expected)=>{
  const source={...item,card:{...item.card,title:text}};
  const city=findCity(cityId);
  const {tier,witness}=resolveSourceGeography(source,city,city.countryCode,undefined,eventCityProof);
  assert.equal(tier,expected,text+' '+cityId);
  assert.equal(pageItemEventTier(witness?{...source,catalogCity:witness}:source,city,city.countryCode),expected);
  return witness;
 };
 const witness=check(title,'683506','national');
 assert.equal(witness.places[0].candidates.length,2);
 check(title,'685948','local');
 assert.equal(resolveEventCityProof(eventCityProof('Bacău'),'Bacău'.normalize('NFD'))?.cityId,'685948');
 check(title,'1649539','international');
 check(title.replace('Bacău','Bacau'),'683506','international');
 check('Accident grav cu un autocar în Sibiu.','683506','national');
 const proof=eventCityProof('Bacău');
 assert.equal(resolveEventCityProof({...proof,candidates:proof.candidates.slice(1)},'Bacău'),null);
 assert.equal(resolveEventCityProof(proof,'Bacău',['France']),null);
 assert.equal(resolveEventCityProof(proof,'Bacau',['Timor Leste'])?.cityId,'1649539');
 for(const name of ['Paris','Dhāka','Dhaka','Los Ángeles','Bacau','Bácau']){
   assert.equal(resolveEventCityProof(eventCityProof(name),name),null,name);
 }
});

test('All cross-border collisions retain every canonical competitor and every marked competing alias',()=>{
 const marked=name=>/\p{Script=Latin}\p{M}/u.test(name.normalize('NFD'));
 const rows=JSON.parse(cityJson).rows;
 const cities=new Map(rows.map(row=>[row[0],row]));
 const buckets=new Map();
 for(const [id,name] of rows)if(marked(name))buckets.set(foldEventPlace(name),new Set());
 for(const [id,name,,,,,,,,aliases] of rows){
   for(const text of [name,...aliases])buckets.get(foldEventPlace(text))?.add(id);
 }
 const allowed=[];
 for(const [key,ids] of buckets){
  const entries=[...ids].map(id=>cities.get(id));
  if(new Set(entries.map(row=>row[2])).size<2)continue;
  const canonical=entries.filter(row=>foldEventPlace(row[1])===key);
  for(const [id,name] of canonical){
   if(!marked(name))continue;
   const competitors=entries.filter(row=>row[0]!==id);
   const otherMarked=competitors.some(row=>row[9].some(alias=>foldEventPlace(alias)===key&&marked(alias)));
   const expected=[...key].length>=3&&canonical.length===1&&!otherMarked?id:null;
   const proof=eventCityProof(name);
   assert.equal(resolveEventCityProof(proof,name)?.cityId??null,expected,name);
   assert.equal(resolveEventCityProof(proof,key)?.cityId??null,null,key);
   if(expected)allowed.push(expected);
  }
 }
 assert.equal(allowed.length,94);
});
