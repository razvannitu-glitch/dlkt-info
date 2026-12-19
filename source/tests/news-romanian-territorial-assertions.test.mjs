import assert from 'node:assert/strict';
import test from 'node:test';
import {eventCityProof,findCity} from '../.build/src/local/cities.js';
import {newsCard} from '../.build/src/local/service.js';
import {resolveSourceGeography,pageItemEventTier} from '../.build/src/iceo/news-event-geography.js';
import {article} from './fixtures/news-corpus.mjs';

// Exact admitted originals from production corpus revisions 17050 and 17176,
// 2026-12-19. Geography is proved by the original assertion, not its publisher.
const localOriginal={
 id:'local-news:683506:bucharest-b365:5d27653c81fd6bf23023fa4f',
 url:'https://b365.ro/video-ciprian-ciucu-spune-ca-este-imperios-necesar-ca-bucurestiul-sa-aiba-propria-aplicatie-ingrijorat-de-faptul-ca-pmb-nu-sta-prea-bine-cu-digitalizarea-primarul-cere-ajutorul-companiilor-private-633489/',
 title:'VIDEO | Ciprian Ciucu spune că este imperios necesar ca Bucureștiul să aibă propria aplicație. Îngrijorat de faptul că PMB nu stă prea bine cu digitalizarea, primarul cere ajutorul companiilor private',
 topic:'city',cityId:'683506',sourceId:'bucharest-b365',checkedAt:'2026-12-19T12:52:51.621Z',publisher:'B365',
 geoAnchors:['PMB'],validUntil:'2026-12-19T12:57:51.621Z',attribution:'Source: B365. Publisher headline and optional short excerpt. Read the original article for its full context.',
 documentUrl:'https://b365.ro/feed/',publishedAt:'2026-12-19T11:26:10.000Z',
 documentHash:'458f058e2d7bf071bdb56f1e7f94d737d000013c180e890e606948fdf562eaba',geographyBasis:'article-place-reference',
};
const nationalOriginals=[
 {id:'b85c6ba615bd8fc6b6e0374e',publisher:'Digi24',
  title:'Guvernul a aprobat construirea primului Centru de protonoterapie pentru pacienţii oncologici din România',
  sourceUrl:'https://www.digi24.ro/stiri/actualitate/politica/guvernul-a-aprobat-construirea-primului-centru-de-protonoterapie-pentru-pacientii-oncologici-din-romania-4087109',
  contentHash:'2c742f2f7ba86cf5929cf8a26de662f1adfb9dd084be67b0c1c392179e270756'},
 {id:'3fb9fcdea23f3252974f0e86',publisher:'Știrile ProTV',
  title:'Cutremur de 3,8 grade în România, sâmbătă dimineață. În ce județ s-a produs seismul',
  sourceUrl:'https://stirileprotv.ro/stiri/actualitate/cutremur-de-3-8-grade-in-romania-sambata-dimineata-in-ce-judet-s-a-produs-seismul.html',
  contentHash:'2ef7e9aefae4d2a73eed02e187fe62253b1dce50944b70c01ae8481c5773017e'},
 {id:'c97964bae3f5c7de5b721b02',publisher:'HotNews.ro',
  title:'Cutremur, sâmbătă dimineață, într-o zonă neobișnuită din România - HotNews.ro',
  sourceUrl:'https://hotnews.ro/cutremur-sambata-dimineata-vaslui-2437044',
  contentHash:'1faad7dc84053c738a386d98a89e453017d421ea9e7ae64947e09925d09660d8'},
 {id:'6681bc75c186f176a4138848',publisher:'HotNews.ro',
  title:'Doi şoferi au murit într-un accident produs pe un drum din județul Buzău - HotNews.ro',
  sourceUrl:'https://hotnews.ro/doi-soferi-au-murit-intr-un-accident-produs-pe-un-drum-din-judetul-buzau-2437421',
  contentHash:'16110a23b4c0eab5de79c0b3c13dbe6b748e1ed6b060ae6255dcac2071da2345'},
 {id:'abbaaf2e2ab48eb376cd818f',publisher:'Știrile ProTV',
  title:'Alertă în Marea Neagră. Încă două nave maritime, în pericol, în apele teritoriale româneşti',
  sourceUrl:'https://stirileprotv.ro/stiri/actualitate/alerta-in-marea-neagra-inca-doua-nave-maritime-in-pericol-in-apele-teritoriale-romanesti.html',
  contentHash:'cf44da49a2eb04dc2221e419c04949c51d422a11b48ff92f67c2a3c9f13c6c28'},
];
const bucharest=findCity('683506'),cluj=findCity('681290'),buzau=findCity('683123'),tokyo=findCity('1850147');
function local(patch={}){return {kind:'local',card:newsCard({...localOriginal,...patch},bucharest)};}
function global(original){return {kind:'global',card:{...article(60120),...original}};}
function observed(source,city=bucharest,country='RO',neighborhood){return resolveSourceGeography(source,city,country,neighborhood,eventCityProof);}
function assertScope(source,city,country,tier,neighborhood){
 const result=observed(source,city,country,neighborhood);assert.equal(result.tier,tier,source.card.title);
 assert.equal(pageItemEventTier({...source,...(result.witness?{catalogCity:result.witness}:{})},city,country,neighborhood),tier,source.card.title);
 return result;
}
test('current Romanian municipal digitalisation proposal is geographically certain, not an asserted launch',()=>{
 const s=local();
 const result=assertScope(s,bucharest,'RO','local','Sector 6');
 assert.ok(result.witness?.places.some(proof=>proof.candidates.some(candidate=>candidate[0]===bucharest.id)));
 assert.equal(pageItemEventTier(s,bucharest,'RO'),'international','client must replay exact city identity proof');
 assertScope(s,null,'RO','national');assertScope(s,cluj,'RO','national');assertScope(s,tokyo,'JP','international');
 for(const patch of [
  {title:localOriginal.title.replace('Bucureștiul','Cluj-Napoca')},
  {title:localOriginal.title.replace('este imperios necesar','nu este necesar')},
  {title:localOriginal.title.replace('PMB nu stă prea bine','Primăria din Paris nu stă prea bine')},
  {title:localOriginal.title.replace('companiilor private','companiilor private din Paris')},
  {title:localOriginal.title+' Un incendiu izbucnește în Paris.'},
  {title:localOriginal.title.replace('spune că','neagă că')},
  {geoAnchors:['București']},
 ]) assertScope(local(patch),bucharest,'RO','international');
 const direct=global({title:'Primarul din Cluj-Napoca spune că este necesar ca Cluj-Napoca să aibă propria aplicație.'});
 assertScope(direct,cluj,'RO','local');assertScope(direct,bucharest,'RO','national');
 assertScope(global({title:direct.card.title.replace('Primarul din Cluj-Napoca','Primarul din Paris')}),cluj,'RO','international');
});
test('explicit national scope is restored for five current originals without equating county and city',()=>{
 for(const record of nationalOriginals){
  const source=global(record);assertScope(source,bucharest,'RO','national');assertScope(source,null,'RO','national');assertScope(source,tokyo,'JP','international');
 }
 assert.ok(buzau && buzau.countryCode==='RO');
 assertScope(global(nationalOriginals[3]),buzau,'RO','national');
});
test('denials, simulations, foreign recipients, vague subjects, and appended places never establish Romanian territory',()=>{
 const variants=[
  'Guvernul nu a aprobat construirea primului Centru de protonoterapie pentru pacienții oncologici din România',
  'Guvernul francez a aprobat construirea primului Centru de protonoterapie pentru pacienții oncologici din România',
  'Guvernul a aprobat construirea primului Centru de protonoterapie pentru pacienții oncologici din România și Bulgaria',
  'Guvernul a aprobat construirea primului Centru de protonoterapie pentru pacienții oncologici din România la Viena',
  'Guvernul a aprobat creșterea salariului minim brut pe economie la 4.600 de lei de la 1 iulie 2027. Ce se întâmplă cu suma neimpozabilă',
  'Cutremur de 3,8 grade în România, sâmbătă dimineață. Simulare',
  'Cutremur de 3,8 grade în România, sâmbătă dimineață. Nu s-a produs seismul',
  'Cutremur de 3,8 grade în România și Bulgaria',
  'Doi șoferi au murit într-un accident produs pe un drum din județul Buzău, Bulgaria',
  'Doi șoferi au murit într-un accident produs pe un drum din județul Buzău. Nu este real',
  'Doi șoferi au murit într-un accident produs pe un drum din județul Buzău și în Paris',
  'Alertă în Marea Neagră. Încă două nave maritime românești, în pericol, în apele teritoriale turcești',
  'Alertă în Marea Neagră. Încă două nave maritime, în pericol, în apropierea apelor teritoriale românești',
  'Alertă în Oceanul Pacific. Încă două nave maritime, în pericol, în apele teritoriale românești',
  'Alertă în Marea Neagră. Încă două nave maritime, în pericol, în apele teritoriale românești. Exercițiu de simulare',
 ];
 for(const title of variants)assertScope(global({title,publisher:'Digi24'}),bucharest,'RO','international');
});

test('complete magnitude assertions work independently of publisher and the reader locale',()=>{
 for(const [title,city] of [
  ['Magnitude-4.5 earthquake strikes Tokyo, Monday morning',tokyo],
  ['Séisme de magnitude 4,5 à Tokyo',tokyo],
  ['Terremoto de magnitud 4,5 en Tokio',tokyo],
  ['Cutremur de 3,8 grade în România, luni seara',bucharest],
 ]) assertScope(global({title,publisher:'Unrelated publisher'}),city,city.countryCode,city===bucharest?'national':'local');
 for(const title of [
  'Magnitude-4.5 earthquake strikes Tokyo, Monday morning. Simulation',
  'Magnitude-4.5 earthquake strikes Tokyo and Seoul',
  'Séisme de magnitude 4,5 à Tokyo ou Paris',
  'Terremoto de magnitud 4,5 en Tokio, previsto',
  'Accident produs pe un drum din județul Paris',
  'Accident produs pe un drum din județul Cluj-Napoca',
 ]) assertScope(global({title,publisher:'Unrelated publisher'}),title.includes('Tokyo')||title.includes('Tokio')?tokyo:bucharest,title.includes('Tokyo')||title.includes('Tokio')?'JP':'RO','international');
});
