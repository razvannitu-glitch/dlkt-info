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

test('Romanian retail competition is economic, not an armed conflict',()=>{
 const observed={
  title:'Războiul de o Zi al Titanilor din București. Reacția Carrefour la deschiderea Lidl Obor, cel mai mare din București și la doi pași de hipermarketul din Veranda Mall al fraților Pavăl',
  url:'https://b365.ro/razboiul-de-o-zi-al-titanilor-din-bucuresti-reactia-carrefour-la-deschiderea-lidl-obor-cel-mai-mare-din-bucuresti-si-la-doi-pasi-de-hipermarketul-din-veranda-mall-al-fratilor-paval-633327/',
 };
 for(const reader of [server,browser]){
  const local={kind:'local-news',title:observed.title,sourceUrl:observed.url,news:{title:observed.title,url:observed.url}};
  const before=JSON.stringify(local);
  assert.deepEqual(reader.classifyLocalCard(local),{category:'04000000',basis:'headline'});
  assert.equal(JSON.stringify(local),before);
  assert.equal(reader.classifyEvidenceCard({title:observed.title,sourceUrl:observed.url,sourceIds:['news-unclassified'],topic:'other'})?.category,'04000000');
  for(const title of ['Războiul prețurilor continuă','Război comercial între două țări','Războiul de două zile al titanilor. Un hipermarket se deschide și un supermarket oferă reduceri','Războiul titanilor din oraș: deschiderea unui nou magazin']){
   assert.equal(reader.classifyNewsSubject(title,'https://example.org/article')?.category,'04000000',title);
  }
  for(const title of ['Războiul din Ucraina. Magazinele rămân închise','Războiul titanilor a început. Trupele au atacat un hipermarket','Războiul prețurilor continuă. Bombardamente în oraș','Războiul comercial afectează retailerii. Armistițiu în conflictul armat','Războiul comercial dintre state. Bombardamentele continuă în Ucraina','Războiul titanilor din Ucraina. Armata a deschis un magazin pentru civili']){
   assert.equal(reader.classifyNewsSubject(title,'https://example.org/article')?.category,'16000000',title);
  }
  for(const [title,category] of [['Războiul prețurilor. Cutremur în Vrancea','03000000'],['Războiul comercial. Poliția anchetează un furt','02000000']]){
   assert.equal(reader.classifyNewsSubject(title,'https://example.org/article')?.category,category,title);
  }
 }
});
