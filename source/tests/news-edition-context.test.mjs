import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {findCity} from '../.build/src/local/cities.js';
import {newsEditionSession,normalizeNewsEditionContext,newsEditionPageQuery,matchesNewsEditionContext} from '../.build/src/iceo/news-edition-context.js';
const now=Date.parse('2026-12-12T07:00:00Z'),base={language:'ro',cityId:null,filter:'all'};
const session=input=>{const value=newsEditionSession(input,now);assert.ok(value);return value;};
test('all supported reading languages remain independent of the same confirmed geographic edition',()=>{
 const city=findCity('683506');assert.ok(city);
 const keys=new Set();
 for(const {code} of LOCALES){
  const value=session({...base,language:code,city,cityId:city.id,cityConfirmed:true,geographicHome:true,sourceScope:'all',pageLease:true});
  const q=newsEditionPageQuery(value.context,'opaque-cursor');
  assert.equal(q.get('lang'),code);assert.equal(q.get('city'),city.id);assert.equal(q.get('country'),'RO');
  assert.equal(q.get('cityConfirmed'),'1');assert.equal(q.get('geographicHome'),'3');assert.equal(q.get('lease'),'page');
  assert.equal(q.get('readingFields'),'3');assert.equal(q.get('sourceScope'),'all');assert.equal(q.get('cursor'),'opaque-cursor');
  assert.equal(value.context.language,code);keys.add(value.key);
 }
 assert.equal(keys.size,30);
});
test('equivalent defaults share a key; every independent context dimension fences old responses',()=>{
 const initial=session(base);
 assert.equal(initial.key,session({...base,sourceScope:'edition',period:'recent',selection:'browse',cityConfirmed:false,geographicHome:false,countryCode:null}).key);
 for(const patch of [{language:'en'},{language:'zh-Hans'},{language:'zh-Hant'},{countryCode:'RO'},{period:'today'},{sourceScope:'all'},{selection:'nf'},{geographicHome:true},{pageLease:true},{filter:'other'}])
  assert.notEqual(initial.key,session({...base,...patch}).key);
 const leased=session({...base,pageLease:true});
 assert.notEqual(leased.key,initial.key);assert.equal(leased.readingKey,initial.readingKey);
 assert.notEqual(session({...base,language:'en'}).readingKey,initial.readingKey);
 assert.notEqual(session({...base,countryCode:'RO'}).readingKey,initial.readingKey);
 assert.equal(newsEditionPageQuery(leased.context,null).get('lease'),'page');
 assert.equal(newsEditionPageQuery(initial.context,null).has('lease'),false);
});
test('all-source reading identity survives locale changes while every request remains locale-bound',()=>{
 const city=findCity('683506');assert.ok(city);
 const baseAll={...base,sourceScope:'all',city,cityId:city.id,cityConfirmed:true,geographicHome:true,pageLease:true};
 const first=session(baseAll),requests=new Set();
 for(const {code} of LOCALES){
  const changed=session({...baseAll,language:code});
  assert.equal(changed.readingKey,first.readingKey);
  requests.add(changed.key);
  assert.equal(newsEditionPageQuery(changed.context,null).get('lang'),code);
 }
 assert.equal(requests.size,30);
 for(const patch of [{sourceScope:'edition'},{filter:'other'},{period:'today'},{selection:'nf',pageLease:undefined},{cityConfirmed:false}])
  assert.notEqual(session({...baseAll,...patch}).readingKey,first.readingKey);
});
test('city metadata is snapshotted, parent labels are not neighborhoods and mismatched country is rejected',()=>{
 const selected=findCity('683506');assert.ok(selected);
 const city={...selected};const input={...base,cityId:city.id,city,countryCode:'RO',cityConfirmed:true,geographicHome:true,neighborhood:city.name};
 const value=session(input);
 assert.equal(value.context.neighborhood,undefined);assert.equal(value.context.countryCode,'RO');
 city.countryCode='GB';city.timezone='UTC';
 assert.equal(value.context.city.countryCode,'RO');assert.equal(value.context.city.timezone,selected.timezone);
 assert.equal(Object.isFrozen(value.context.city),true);assert.equal(Object.isFrozen(value.context),true);
 assert.equal(normalizeNewsEditionContext(input),null,'mutated city no longer matches original country only when explicitly bound');
});
test('page envelope binding rejects cross-language, country, filter and unrequested lease fields',()=>{
 const value=session({...base,countryCode:'RO',sourceScope:'all'}).context;
 const page={language:'ro',cityId:null,countryCode:'RO',filter:'all',period:'recent',sourceScope:'all'};
 assert.equal(matchesNewsEditionContext(page,value),true);
 for(const patch of [{language:'en'},{countryCode:'GB'},{cityId:'683506'},{filter:'other'},{period:'today'},{sourceScope:'edition'},{selection:'nf'},{editionExpiresAt:'2026-12-12T08:00:00Z'},{cityConfirmed:true}])
  assert.equal(matchesNewsEditionContext({...page,...patch},value),false);
});
