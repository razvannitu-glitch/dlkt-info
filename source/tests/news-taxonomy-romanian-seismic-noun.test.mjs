import test from 'node:test';
import assert from 'node:assert/strict';
import * as server from '../.build/src/iceo/news-taxonomy.js';
import * as browser from '../public/news-taxonomy.js';

const observed={
 title:'Preţul nevăzut al războiului din Ucraina: povestea cutremurătoare a lui Saşa, soldatul care a supravieţuit imposibilului',
 sourceUrl:'https://www.digi24.ro/stiri/externe/pretul-nevazut-al-razboiului-din-ucraina-povestea-cutremuratoare-a-lui-sasa-soldatul-care-a-supravietuit-imposibilului-4067313',
 sourceIds:['news-unclassified'],topic:'other',kind:'publication',
};
test('the verified unclassified military story remains in War in both readers',()=>{
 for(const reader of [server,browser]){
  assert.deepEqual(reader.classifyEvidenceCard(observed),{category:'16000000',basis:'headline'});
  assert.equal(reader.classifyNewsSubject(observed.title,observed.sourceUrl)?.category,'16000000');
 }
});
test('inflected earthquake nouns retain Disasters while figurative adjectives provide no hazard evidence',()=>{
 const neutral='https://example.org/article';
 for(const reader of [server,browser]){
  for(const title of ['Cutremur în Vrancea','Cutremurul a fost resimțit în oraș','Epicentrul cutremurului a fost localizat în Vrancea',
   'Două cutremure în România','Cutremurele au produs pagube','Bilanțul cutremurelor din regiune']){
   assert.equal(reader.classifyNewsSubject(title,neutral)?.category,'03000000',title);
  }
  for(const title of ['O poveste cutremurătoare a afectat comunitatea','Un mesaj cutremurător a lovit familia','Oamenii s-au cutremurat la aflarea veștii']){
   assert.notEqual(reader.classifyNewsSubject(title,neutral)?.category,'03000000',title);
  }
  for(const title of ['Costul războiului comercial pentru un fost soldat','Povestea cutremurătoare a unui soldat într-un film al războiului']){
   assert.notEqual(reader.classifyNewsSubject(title,neutral)?.category,'16000000',title);
  }
  assert.equal(reader.classifyNewsSubject('Un cutremur a lovit regiunea. Povestea cutremurătoare a familiei',neutral)?.category,'03000000');
 }
});
