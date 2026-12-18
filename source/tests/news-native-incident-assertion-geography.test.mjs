import test from 'node:test';
import assert from 'node:assert/strict';
import {newsSourceEventTier} from '../.build/src/iceo/news-event-geography.js';
import {newsSourceEventTier as publicTier} from '../public/news-event-geography.js';

// Independently check the two generated module entrypoints against controlled
// originals. Identities/coordinates are exact rows from the city catalog;
// these are grammatical fixtures, not a claim that the incidents happened.
const cities=[
 ['1850147','Tokyo','JP','Japan','Tokyo',35.6895,139.6917,'Asia/Tokyo'],
 ['1853909','Osaka','JP','Japan','Osaka',34.6938,135.5011,'Asia/Tokyo'],
 ['1835848','Seoul','KR','South Korea','Seoul',37.566,126.9784,'Asia/Seoul'],
 ['1816670','Beijing','CN','China','Beijing',39.9075,116.3972,'Asia/Shanghai'],
 ['1796236','Shanghai','CN','China','Shanghai',31.2222,121.4581,'Asia/Shanghai'],
 ['360630','Cairo','EG','Egypt','Cairo',30.0626,31.2497,'Africa/Cairo'],
 ['184745','Nairobi','KE','Kenya','Nairobi County',-1.2833,36.8167,'Africa/Nairobi'],
].map(([id,name,countryCode,country,region,lat,lon,timezone])=>({id,name,countryCode,country,region,lat,lon,timezone}));
const [tokyo,osaka,seoul,beijing,shanghai,cairo,nairobi]=cities;
const original=(title,publisher='Fixture',extra={})=>({kind:'global',card:{id:'a'.repeat(24),contentHash:'b'.repeat(64),title,publisher,sourceIds:[],...extra}});
const check=(source,city,country,expected)=>{
 for(const tier of [newsSourceEventTier,publicTier])assert.equal(tier(source,city,country),expected,source.card.title+' / '+(city?.id??country));
};
const approved=[
 ['東京で火災が発生',tokyo,'JP','local'],
 ['東京都で地震が発生した。',tokyo,'JP','local'],
 ['大阪で停電が発生',tokyo,'JP','national'],
 ['大阪市で交通事故が発生',osaka,'JP','local'],
 ['日本で地震が発生',tokyo,'JP','national'],
 ['東京で火災が発生',null,'JP','national'],
 ['东京发生火灾',tokyo,'JP','local'],
 ['北京发生地震',beijing,'CN','local'],
 ['在北京市发生一起火灾。',beijing,'CN','local'],
 ['上海市發生停電',shanghai,'CN','local'],
 ['上海发生洪水',beijing,'CN','national'],
 ['中國發生地震',beijing,'CN','national'],
 ['서울에서 화재 발생',seoul,'KR','local'],
 ['서울특별시에서 지진이 발생했다',seoul,'KR','local'],
 ['대한민국에서 정전 발생',seoul,'KR','national'],
 ['اندلاع حريق في القاهرة',cairo,'EG','local'],
 ['وقوع زلزال في مصر',cairo,'EG','national'],
 ['حدوث فيضانات في نايروبي',nairobi,'KE','local'],
 ['انقطاع الكهرباء في القاهرة',null,'EG','national'],
 ['東京で火災が起きた',tokyo,'JP','local'],
 ['東京で火災が発生！',tokyo,'JP','local'],
 ['北京发生地震！',beijing,'CN','local'],
 ['서울에서 화재 발생.',seoul,'KR','local'],
 ['اندلاع حريق في القاهرة!',cairo,'EG','local'],
];
test('all established directly asserted native incident constructions remain geographically correct',()=>{
 for(const [title,city,country,expected] of approved)check(original(title,'Foreign Gazette'),city,country,expected);
});
test('recognized publisher bylines do not erase a direct factual assertion',()=>{
 for(const [title,city] of [['東京で火災が発生',tokyo],['北京发生地震',beijing],['서울에서 화재 발생',seoul],['اندلاع حريق في القاهرة',cairo]]) {
  for(const suffix of [' | Fixture',' — Reuters']) {
   check(original(title+suffix),city,city.countryCode,'local');
   check(original(title+suffix),null,city.countryCode,'national');
  }
 }
});
const uncertain=[
 ['東京で火災が発生？',tokyo],['東京で火災が発生?',tokyo],
 ['北京发生地震？',beijing],['北京发生地震?',beijing],
 ['서울에서 화재 발생?',seoul],['서울에서 화재 발생？',seoul],
 ['اندلاع حريق في القاهرة؟',cairo],['اندلاع حريق في القاهرة?',cairo],
 ['東京で火災が発生？！',tokyo],['北京发生地震??',beijing],
 ['서울에서 화재 발생?!',seoul],['اندلاع حريق في القاهرة؟!',cairo],
 ['東京で火災が起きる',tokyo],['اندلاع حريق في القاهرة،',cairo],
 ['東京で火災が発生 according to Reuters?',tokyo],
 ['北京发生地震 according to Reuters?',beijing],
 ['서울에서 화재 발생 according to Reuters?',seoul],
 ['اندلاع حريق في القاهرة according to Reuters?',cairo],
 ['東京で火災が発生 compared with Osaka',tokyo],
 ['北京发生地震 compared with Tokyo',beijing],
 ['서울에서 화재 발생 compared with Tokyo',seoul],
 ['اندلاع حريق في القاهرة compared with Tokyo',cairo],
 // These skip the exact direct-incident grammar, but are still explicit
 // questions or denials of that incident. Their fallback must also fail.
 ['東京で火災が発生したか？',tokyo],['東京で火災が発生したか',tokyo],
 ['東京で火災は発生していない',tokyo],['東京で火災が発生？ (動画)',tokyo],
 ['北京发生地震吗？',beijing],['北京发生地震吗',beijing],
 ['北京没有发生地震',beijing],['北京是否发生地震',beijing],
 ['서울에서 화재 발생했나?',seoul],['서울에서 화재 발생했나',seoul],
 ['서울에서 화재가 발생하지 않았다',seoul],
 ['هل اندلاع حريق في القاهرة؟',cairo],['هل اندلاع حريق في القاهرة',cairo],
 ['لم يندلع حريق في القاهرة',cairo],
];
for(const [title,city] of uncertain)test('non-assertion cannot establish geography: '+title,()=>{
 const country=city.countryCode,sourceUrl='https://example.test/fixture';
 for(const suffix of ['',' | Fixture',' — Reuters']){
  check(original(title+suffix),city,country,'international');
  check(original(title+suffix),null,country,'international');
  // A native question must not silently fall back to a purportedly matching
  // excerpt, country category, or publisher subject label.
  for(const [selection,place] of [[city,city.name],[null,city.country]]){
   const tagged=original(title+suffix,'Fixture',{sourceUrl,summary:'Fire in '+place,articleSubject:{basis:'publisher-jsonld',articleUrl:sourceUrl,sections:[],keywords:[place]}});
   check(tagged,selection,country,'international');
  }
 }
});
test('unsupported references, nearby places, negations, and mixed incidents stay international',()=>{
 for(const [title,city,country] of [
  ['東京新聞で火災が発生',tokyo,'JP'],
  ['東京の記者が大阪の火災についてコメント',tokyo,'JP'],
  ['東京付近で地震が発生',tokyo,'JP'],
  ['北京附近发生火灾',beijing,'CN'],
  ['在东京发生火灾的消息在北京传播',beijing,'CN'],
  ['서울신문에서 화재 발생',seoul,'KR'],
  ['서울에서 도쿄 화재 소식 시청',seoul,'KR'],
  ['حريق قرب القاهرة',cairo,'EG'],
  ['وقوع حادث في القاهرة الجديدة',cairo,'EG'],
  ['اندلاع حريق في القاهرة',nairobi,'KE'],
  ['東京で火災が発生',beijing,'CN'],
  ['東京で火災が発生、ソウルで地震が発生',tokyo,'JP'],
  ['東京で火災が発生したか',tokyo,'JP'],
  ['東京で火災は発生していない',tokyo,'JP'],
  ['北京发生地震吗',beijing,'CN'],
  ['北京没有发生地震',beijing,'CN'],
  ['서울에서 화재 발생했나',seoul,'KR'],
  ['서울에서 화재가 발생하지 않았다',seoul,'KR'],
  ['هل اندلاع حريق في القاهرة',cairo,'EG'],
  ['لم يندلع حريق في القاهرة',cairo,'EG'],
 ])check(original(title,city.name),city,country,'international');
});

test('a separate follow-up question and an affirmative original retain existing qualified excerpt treatment',()=>{
 const sourceUrl='https://example.test/fixture';
 for(const [city,title] of [
  [tokyo,'東京で火災が発生。何が原因？'],
  [tokyo,'東京で火災、消防隊が出動'],
  [beijing,'北京发生地震，没有伤亡'],
  [seoul,'서울에서 화재가 발생했다. 인명 피해는 없었다'],
  [cairo,'اندلاع حريق في القاهرة. لا إصابات'],
 ]){
  const card=original(title,'Fixture',{sourceUrl,summary:'Fire in '+city.name,articleSubject:{basis:'publisher-jsonld',articleUrl:sourceUrl,sections:[],keywords:[city.name]}});
  check(card,city,city.countryCode,'local');
 }
});
