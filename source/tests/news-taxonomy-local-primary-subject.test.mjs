import test from 'node:test';
import assert from 'node:assert/strict';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as publicReader from '../public/news-taxonomy.js';
import * as compiledContext from '../.build/src/iceo/news-subject-context.js';
import * as publicContext from '../public/news-subject-context.js';
import * as compiledEditorial from '../.build/src/iceo/editorial-categories.js';
import * as publicEditorial from '../public/editorial-categories.js';
const apis=[compiled,publicReader],contexts=[compiledContext,publicContext],editorials=[compiledEditorial,publicEditorial];
const urls=['https://example.test/local/controlled-subject','https://buletin.de/bucuresti/controlled-subject/'];
// Classifier inputs observed in the reader; these are not reconstructed source records or source hashes.
const observed=[
 {title:"Un bărbat fără permis a fugit de polițiști și a lovit un autobuz în Sectorul 2. Tânărul de 26 de ani ar fi furat scule electrice și un laptop din două mașini",category:'03000000',editorial:'weather',rule:'road-vehicle-impact-ro'},
 {title:'Unde iesim in perioada 1-6 decembrie. Programul complet al institutiilor de cultura',category:'01000000',editorial:'culture',rule:'cultural-institution-programme-ro'},
 {title:'Primaria Capitalei face apel la cetateni sa semnaleze persoanele fara adapost din mijloacele de transport in comun. Cate locuri sunt disponibile in centrele din Bucuresti',category:'14000000',editorial:'family',rule:'homeless-assistance-appeal-ro'},
 {title:'VIDEO | PMB ii cheama la hora pe bucuresteni, in Piata Constitutiei. Ce program are Targul de Craciun in aceasta seara',category:'01000000',editorial:'culture',rule:'festive-event-programme-ro'},
];
const localInput=(title,sourceUrl,topic='city')=>({kind:'local-news',title,sourceUrl,news:{title,url:sourceUrl,topic,summary:'Unrelated summary mentions economy, a school and a hospital.'}});
const evidenceInput=(title,sourceUrl)=>({title,sourceUrl,sourceIds:['news-business'],topic:'business'});
test('observed local headlines use the same primary subject in the public and compiled readers',()=>{
 for(const row of observed)for(const sourceUrl of urls){
  const local=localInput(row.title,sourceUrl),evidence=evidenceInput(row.title,sourceUrl),before=JSON.stringify({local,evidence});
  for(const api of apis){
   assert.equal(api.classifyNewsSubject(row.title,sourceUrl)?.category,row.category,row.title);
   assert.equal(api.classifyLocalCard(local)?.category,row.category,row.title);
   assert.equal(api.classifyEvidenceCard(evidence)?.category,row.category,row.title);
   assert.equal(api.newsCategory(local),row.category,row.title);
   assert.equal(api.newsCategory(evidence),row.category,row.title);
   assert.equal(api.explainNewsSubject(row.title,sourceUrl).reason,'reported-development');
  }
  assert.equal(JSON.stringify({local,evidence}),before,'classification does not rewrite inputs');
 }
});
test('discovery and reader projections share the same supported relation',()=>{
 for(const row of observed){
  for(const api of contexts){
   const decision=api.analyzeSubjectContext(row.title);
   assert.equal(decision.state,'resolved',row.title);assert.equal(decision.category,row.category,row.title);
   assert.ok(decision.evidence.some(item=>item.rule===row.rule&&item.role==='development'));
  }
  for(const sourceUrl of urls)for(const api of editorials){
   assert.equal(api.classifyNewsHeadline(row.title,sourceUrl),row.editorial,row.title);
   assert.equal(api.classifyEditorialCard(evidenceInput(row.title,sourceUrl))?.category,row.editorial,row.title);
  }
 }
});
test('cultural programmes use explicit grammatical objects and ordinary Romanian forms',()=>{
 for(const title of ['Programul complet al instituțiilor de cultură','Calendarul artistic al institutiilor de cultura','Programul cultural al Targului de Craciun','Ce program are Targul de Craciun in aceasta seara'])
  for(const api of apis)assert.equal(api.classifyNewsSubject(title,urls[0])?.category,'01000000',title);
});
test('social assistance recognizes articulated forms without requiring a municipal actor',()=>{
 for(const title of [
  'Voluntarii lanseaza un apel catre locuitori pentru a semnala prezenta persoanelor fara adapost',
  'O organizatie face apel la cetateni sa raporteze situatia persoanelor fara adapost',
  'Voluntarii ofera ajutor persoanelor fara adapost','Persoanele fara adapost','Nevoile persoanelor fara adapost',
 ])for(const api of apis)assert.equal(api.classifyNewsSubject(title,urls[0])?.category,'14000000',title);
});
test('a cultural or social venue does not override a different supported development',()=>{
 const cases=[
  ['Primaria publica programul de plata a taxelor','11000000'],
  ['Primaria aproba bugetul institutiilor de cultura','11000000'],
  ['Muzeele anunta concedieri','09000000'],
  ['Targul de Craciun raporteaza venituri record','04000000'],
  ['Incendiu la Targul de Craciun','03000000'],
  ['Guvernul adopta legea privind persoanele fara adapost','11000000'],
  ['Procurorii ancheteaza abuzuri asupra persoanelor fara adapost','02000000'],
  ['Spitalul anunta locuri disponibile in centre medicale','07000000'],
 ];
 for(const [title,category] of cases)for(const api of apis){
  assert.equal(api.classifyNewsSubject(title,urls[0])?.category,category,title);
  assert.equal(api.newsCategory(localInput(title,urls[0])),category,title);
 }
});
test('quoted or fictional appeals do not become real social-service developments',()=>{
 const titles=[
  'Actorul spune „Primaria face apel la cetateni sa semnaleze persoanele fara adapost”',
  'Un personaj fictiv face apel la cetateni sa semnaleze persoanele fara adapost',
  'Primaria face apel la cetateni sa semnaleze „persoanele fara adapost”',
 ];
 for(const title of titles)for(const api of apis)assert.notEqual(api.classifyNewsSubject(title,urls[0])?.category,'14000000',title);
 for(const api of apis)assert.notEqual(api.classifyNewsSubject('Primaria transmite mesajul „Programul complet al institutiilor de cultura”',urls[0])?.category,'01000000');
 const fictional='Un personaj fictiv face apel la cetateni sa semnaleze persoanele fara adapost';
 for(const api of contexts){
  const decision=api.analyzeSubjectContext(fictional);assert.equal(decision.state,'insufficient');
  assert.ok(decision.evidence.some(item=>item.rule==='homeless-assistance-appeal-ro'));
  assert.ok(decision.evidence.every(item=>item.role==='context'));
 }
});
test('two independent supported developments remain ambiguous',()=>{
 for(const title of [
  'Programul complet al institutiilor de cultura. Guvernul adopta noua lege',
  'Primaria face apel la cetateni sa semnaleze persoanele fara adapost. Compania raporteaza venituri record',
 ])for(const api of apis){
  assert.equal(api.explainNewsSubject(title,urls[0]).state,'ambiguous',title);
  assert.equal(api.newsCategory(localInput(title,urls[0])),null,title);assert.equal(api.newsCategory(evidenceInput(title,urls[0])),null,title);
 }
});

test('road impacts require an asserted driving actor and a vehicle object, never merely an incidental device',()=>{
 for(const title of ["Un șofer fără permis de conducere a izbit un autoturism","Un autoturism a lovit o mașină","Un camion a tamponat un autobuz"])for(const api of apis){
  assert.equal(api.newsCategory(localInput(title,urls[0])),'03000000',title);
  assert.equal(api.newsCategory(evidenceInput(title,urls[0])),'03000000',title);
 }
 for(const title of ["Un șofer nu a lovit un autobuz","Un șofer a lovit un autobuz cu pumnul","Un bărbat a lovit un autobuz cu o bâtă","Un șofer vinde un laptop și vorbește despre autobuze","Un șofer a evitat să lovească un autobuz"])for(const api of apis){
  assert.notEqual(api.classifyNewsSubject(title,urls[0])?.category,'03000000',title);
 }
 for(const api of contexts){
  const decision=api.analyzeSubjectContext('Un film recreează scena în care un șofer fără permis a lovit un autobuz');
  assert.ok(decision.evidence.some(item=>item.rule==='road-vehicle-impact-ro'));
  assert.ok(decision.evidence.every(item=>item.rule!=='road-vehicle-impact-ro'||item.role==='context'));
 }
});
