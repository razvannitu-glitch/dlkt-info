import test from 'node:test';
import assert from 'node:assert/strict';
import {eventCityProof} from '../.build/src/local/cities.js';
import {newsSourceEventTier,resolveCatalogCity,pageItemEventTier} from '../.build/src/iceo/news-event-geography.js';

// Controlled originals exercise the exact grammatical constructions observed in
// the 17 December 2026 geographic incident, without assigning publisher nationality.
const city={id:'680332',name:'Craiova',countryCode:'RO',country:'Romania',region:'Dolj',lat:44.3167,lon:23.8,timezone:'Europe/Bucharest'};
const lookup=eventCityProof;
const original=(title,publisher='Foreign Daily')=>({kind:'global',card:{id:'a'.repeat(24),contentHash:'b'.repeat(64),title,publisher}});
const reports=[
 'Incendiu la un cunoscut hotel din Craiova. Focul a afectat acoperișul clădirii.',
 'Incendiu la un hotel din Craiova. Focul a afectat etajul și acoperișul clădirii. 40 de persoane s-au autoevacuat',
 'Zeci de copii și doi profesori au ieșit în miezul nopții din hotelul din Craiova care a luat foc. Unde a pornit incendiul',
 'Mai mulți copii au ieșit în miezul nopții din hotelul din Craiova care a luat foc. Unde a pornit incendiul',
 'Incendiu la hotelul din Craiova',
];
test('directly reported hotel fire and evacuation locate the incident for city and verified national scope',()=>{
 for(const title of reports){
  const item=original(title);
  assert.equal(newsSourceEventTier(item,city,'RO'),'local',title);
  const witness=resolveCatalogCity(item,null,'RO',undefined,lookup);
  assert.ok(witness,title);
  assert.ok(witness.places.some(proof=>proof.candidates.some(c=>c[0]===city.id&&c[1]===city.name)));assert.equal(witness.revision,item.card.contentHash);
  assert.equal(pageItemEventTier({...item,catalogCity:witness},null,'RO'),'national');
  assert.equal(pageItemEventTier({...item,catalogCity:{...witness,revision:'c'.repeat(64)}},null,'RO'),null);
  assert.equal(newsSourceEventTier(item,null,'FR'),'international');
  assert.equal(resolveCatalogCity(item,null,'FR',undefined,lookup),null);
  assert.equal(resolveCatalogCity(item,null,'RO',undefined,()=>null),null,'unknown city must stay unknown');
 }
});
test('questions, hypothetical/fiction, commentary, homonyms and competing incidents do not create local evidence',()=>{
 for(const title of [
  'Incendiu la un hotel din Craiova?',
  'Incendiu la un hotel din Craiova. Exercițiu de simulare',
  'Incendiu la un hotel din Craiova, Franța',
  'Incendiu la un hotel din Craiova. Incendiu în Tokyo',
  'Cititorii comentează un incendiu la un hotel din Craiova',
  'Incendiu la un hotel din Craiova. Alarmă falsă',
  'Incendiu la un hotel din Craiova. Informația a fost infirmată',
  'Incendiu la un hotel din Craiova. Un hotel din Tokyo a luat foc',
  'Incendiu la un hotel din Craiova. Mai mulți copii au ieșit din hotelul din Tokyo care a luat foc',
  'Zvonuri că mai mulți copii au ieșit din hotelul din Craiova care a luat foc',
  'Filmul arată cum copiii au ieșit din hotelul din Craiova care a luat foc',
  'Incendiu la un hotel din Craiova Tokyo',
  'Incendiu la un hotel din Craiova potrivit unui raport din Tokyo despre o simulare',
  'Copiii nu au ieșit din hotelul din Craiova care a luat foc',
  'Turiștii din Craiova au ieșit din hotelul din Tokyo care a luat foc',
 ]){
  const item=original(title,'Romanian Daily');
  assert.equal(newsSourceEventTier(item,city,'RO'),'international',title);
  assert.equal(resolveCatalogCity(item,null,'RO',undefined,lookup),null,title);
 }
});
