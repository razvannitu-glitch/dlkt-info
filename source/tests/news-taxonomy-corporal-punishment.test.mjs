import test from 'node:test';
import assert from 'node:assert/strict';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as publicReader from '../public/news-taxonomy.js';
import * as compiledContext from '../.build/src/iceo/news-subject-context.js';
import * as publicContext from '../public/news-subject-context.js';

const readers=[compiled,publicReader],contexts=[compiledContext,publicContext];
// Observed reader headline inputs only; no reconstructed publisher body, timestamp or source hash.
const observed=[
 ['O cântăreață iraniană și membrii trupei sale, pedepsiți cu 74 de lovituri de bici pentru un concert - HotNews.ro','https://hotnews.ro/o-cantareata-iraniana-si-membrii-trupei-sale-pedepsiti-cu-74-de-lovituri-de-bici-pentru-un-concert-2412112'],
 ['O cântăreață iraniană a fost pedepsită cu 74 de lovituri de bici pentru un concert fără vălul islamic. VIDEO','https://stirileprotv.ro/stiri/international/o-cantareata-iraniana-a-fost-pedepsita-cu-74-de-lovituri-de-bici-pentru-un-concert-fara-valul-islamic-video.html'],
 ['O cântăreaţă iraniană şi membrii trupei sale au primit 74 de lovituri de bici din cauza unui concert pe YouTube','https://www.digi24.ro/stiri/externe/mapamond/o-cantareata-iraniana-si-membrii-trupei-sale-au-primit-74-de-lovituri-de-bici-din-cauza-unui-concert-pe-youtube-4049697'],
];
test('observed corporal penalties classify by the reported penalty rather than the concert cause',()=>{
 for(const [title,sourceUrl]of observed)for(const reader of readers){
  const card={kind:'publication',title,sourceUrl,topic:'other',sourceIds:['news-unclassified']},before=JSON.stringify(card);
  assert.equal(reader.classifyNewsSubject(title,sourceUrl)?.category,'02000000',title);
  assert.equal(reader.classifyEvidenceCard(card)?.category,'02000000',title);
  assert.equal(reader.newsCategory(card),'02000000',title);
  assert.equal(JSON.stringify(card),before,'classification preserves original headline, topic and source');
 }
});
test('both public and compiled subject contexts require a stated numeric corporal penalty',()=>{
 for(const [title]of observed)for(const context of contexts){
  const result=context.analyzeSubjectContext(title);
  assert.equal(result.state,'resolved');assert.equal(result.category,'02000000');
  assert.ok(result.evidence.some(item=>item.rule==='corporal-punishment-ro'&&item.role==='development'));
 }
 for(const title of ['O artista a primit 75 de lovituri de bici pentru un concert','O artista, pedepsita la 74 de lovituri de bici'])
  for(const reader of readers)assert.equal(reader.classifyNewsSubject(title,'https://example.test/controlled-penalty')?.category,'02000000');
});
test('concerts, fictional scenes and sporting metaphors retain their own reported subject',()=>{
 const rows=[
  ['Concertul unei cantarete iraniene are loc pe YouTube','01000000'],
  ['Programul institutiilor de cultura include un concert','01000000'],
  ['Filmul recreeaza o artista pedepsita cu 74 de lovituri de bici','01000000'],
  ['Echipa de fotbal a fost pedepsita cu o infrangere in finala','15000000'],
 ];
 for(const [title,expected]of rows)for(const reader of readers)
  assert.equal(reader.classifyNewsSubject(title,'https://example.test/controlled-subject')?.category,expected,title);
});
test('standalone punishment language or the presence of a whip cannot fabricate this event relation',()=>{
 for(const title of ['Artista a fost pedepsita pentru concert','Echipa a primit 74 de puncte','Muzeul expune 74 de biciuri','Concertul foloseste sunete de lovituri de bici'])
  for(const context of contexts)assert.ok(!context.analyzeSubjectContext(title).evidence.some(item=>item.rule==='corporal-punishment-ro'&&item.role==='development'),title);
});
