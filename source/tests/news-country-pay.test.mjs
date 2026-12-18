import test from 'node:test';
import assert from 'node:assert/strict';
import * as server from '../.build/src/iceo/news-event-geography.js';
import * as browser from '../public/news-event-geography.js';
import {findCity,eventCityProof} from '../.build/src/local/cities.js';

// A published distribution of earnings identifies its national scope. The
// publication, currency, selected city and reader language are not evidence.
const cases=[
 ['România din spatele salariului mediu: jumătate dintre angajați câștigă cel mult 4.095 de lei în mână - HotNews.ro','RO'],
 ['România din spatele salariului mediu: jumătate dintre angajați câștigă cel mult 4.095 de lei în mână','RO'],
 ['Salariul mediu în Franța a crescut cu 2,4%','FR'],
 ['Salariul mediu net din România a scăzut cu 2%','RO'],
 ['The median wage in Canada rose by 4.5%','CA'],
 ['Average earnings in New Zealand fell by 3%','NZ'],
 ['Average wages in Georgia rose by 4%',null],
 ['Average wages in Bucharest rose by 4%',null],
 ['Average wages in Romania may rise by 2%',null],
 ['Average wages in Canada rose by 4% compared with Romania',null],
 ['Romania discusses average wages in Canada',null],
 ['Salariul mediu în România ar putea crește cu 3%',null],
 ['România din spatele salariului mediu: jumătate dintre angajați câștigă cel mult 4.095 de lei în Paris',null],
];
for(const [title,expected] of cases)test('wage geography '+title,()=>{
 const item={kind:'global',card:{id:'673e68b1cc0f44aa5a781a6d',contentHash:'a'.repeat(64),title,publisher:'HotNews.ro'}};
 for(const [city,code] of [[findCity('683506'),'RO'],[null,expected??'RO'],[null,'JP']]){
  const tier=expected===code?'national':'international';
  for(const entry of [server,browser]){
   const result=entry.resolveSourceGeography(item,city,code,undefined,eventCityProof);
   assert.equal(result.tier,tier);
   assert.equal(entry.pageItemEventTier({...item,...(result.witness?{catalogCity:result.witness}:{})},city,code),tier);
  }
 }
});
