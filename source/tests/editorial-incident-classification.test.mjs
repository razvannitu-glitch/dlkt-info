import test from 'node:test';
import assert from 'node:assert/strict';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as publicReader from '../public/news-taxonomy.js';
import * as contextCompiled from '../.build/src/iceo/news-subject-context.js';
import * as contextPublic from '../public/news-subject-context.js';
import * as editorial from '../.build/src/iceo/editorial-categories.js';
import * as publicEditorial from '../public/editorial-categories.js';

const apis=[compiled,publicReader],contexts=[contextCompiled,contextPublic],editorials=[editorial,publicEditorial];
const neutral='https://publisher.example/news/incident';
const minimal=title=>({title,sourceUrl:neutral,sourceIds:['news-unclassified'],topic:'other'});
// Public reader observation, revision 7720 at 2026-12-03T13:19:04.612Z.
// This binds the displayed headline and classification, not an independent review
// of the publisher's article body or the truth of every underlying factual claim.
const police={
 id:'7014554615464eaf33544a85',
 title:'SAPS mobilises additional resources following discovery of 120 bodies',
 sourceUrl:'https://www.sanews.gov.za/south-africa/saps-mobilises-additional-resources-following-discovery-120-bodies',
 sourceIds:['sanews'],topic:'science',
 contentHash:'6ec630819ba21dd0a583b499881a5aba65497f218498ec3ad76bcec62a902db6',
 date:'2026-12-03T08:10:31.000Z',observedAt:'2026-12-03T13:18:50.583Z',
};
// Exact Reuters headline independently retrieved on 2026-12-03.
// Prior public NF revision 7673 contains the linked Straits Times identity with
// Economy/money. Its full original payload was not recovered; this retained-hint
// case is a controlled syndication projection, not a claimed captured article.
const strike={
 title:'Russian strike on Kyiv shopping mall kills four, after days of deadly attacks',
 sourceUrl:'https://www.straitstimes.com/world/europe/russian-strike-on-kyiv-shopping-mall-kills-four-after-days-of-deadly-attacks',
 sourceIds:['news-shopping'],topic:'money',
};
const cases=[
 {card:police,category:'02000000',editorial:'public-affairs',rule:'police-body-discovery-response'},
 {card:strike,category:'16000000',editorial:'world',rule:'targeted-strike-casualties'},
];

test('police body-discovery response and targeted strike casualties project the incident instead of incidental nouns',()=>{
 for(const item of cases){
  const before=JSON.stringify(item.card);
  for(const api of apis){
   assert.equal(api.newsCategory(item.card),item.category,item.card.title);
   assert.equal(api.classifyNewsSubject(item.card.title,item.card.sourceUrl)?.category,item.category);
   assert.equal(api.explainEvidenceSubject(item.card).reason,'reported-development');
  }
  for(const api of editorials){
   assert.equal(api.classifyNewsHeadline(item.card.title,item.card.sourceUrl),item.editorial);
   assert.equal(api.classifyEditorialCard(item.card)?.category,item.editorial);
  }
  for(const api of contexts){
   const decision=api.analyzeSubjectContext(item.card.title);
   assert.equal(decision.category,item.category);
   assert.ok(decision.evidence.some(value=>value.rule===item.rule&&value.role==='development'));
  }
  assert.equal(JSON.stringify(item.card),before,'classification must not rewrite original identity, topic, source IDs or content hash');
 }
});

test('the incident relationship is independent of the country, city, publisher and former acquisition hint',()=>{
 for(const [title,category]of [
  ['Police deploy additional forensic resources following the discovery of human remains','02000000'],
  ['Detectives sent investigators after discovery of a body','02000000'],
  ['South African Police Service has mobilised extra resources after discovery of over 120 bodies','02000000'],
  ['A missile strike against a shopping centre wounded seven people','16000000'],
  ['A strike on a residential building kills four people','16000000'],
 ])for(const api of apis)for(const topic of ['science','money','sport','other'])
  assert.equal(api.newsCategory({...minimal(title),topic,sourceIds:[topic==='other'?'news-unclassified':'news-'+topic]}),category,title);
});

test('scientific discovery, ordinary shopping, police recruitment and financial developments retain their subjects',()=>{
 for(const [title,category]of [
  ['Scientific discovery reveals ancient bodies','13000000'],
  ['Archaeology discovery reveals an ancient settlement','13000000'],
  ['Discovery','13000000'],
  ['Shopping','04000000'],
  ['Shopping mall reports quarterly profits','04000000'],
  ['Police announces job vacancies following discovery of 120 bodies','09000000'],
  ['Police pension fund reports higher profits following discovery of 120 bodies','04000000'],
  ['Workers strike on Friday after pay cuts','09000000'],
  ['A football striker scores four goals','15000000'],
 ])for(const api of apis)assert.equal(api.newsCategory(minimal(title)),category,title);
});

test('unrelated denial, conditional language and the month May do not demote an asserted incident',()=>{
 for(const [title,category]of [
  ['May report: A strike on Kyiv shopping mall kills four people','16000000'],
  ['Officials deny delays as a strike on a shopping mall kills four people','16000000'],
  ['Officials would welcome clarity as a strike on a shopping mall kills four people','16000000'],
  ['May report: SAPS mobilises additional resources following discovery of 120 bodies','02000000'],
  ['Officials deny budget delays as police deploy resources following discovery of 120 bodies','02000000'],
 ])for(const api of apis)assert.equal(api.newsCategory(minimal(title)),category,title);
});

test('archaeological activity, natural strikes, lost jobs and sales do not acquire a crime or conflict subject',()=>{
 for(const [title,excluded]of [
  ['Archaeologists mobilise additional resources following discovery of 120 bodies','02000000'],
  ['Police mobilisation for a scientific discovery','02000000'],
  ['Police did not mobilise resources following discovery of 120 bodies','02000000'],
  ['Police denies mobilising resources following discovery of 120 bodies','02000000'],
  ['Lightning strike on a shopping mall kills four people','16000000'],
  ['Bird strike on an aircraft kills four people','16000000'],
  ['A hunger strike on a factory floor kills four people','16000000'],
  ['Prisoners announce a hunger strike on a factory floor kills four people','16000000'],
  ['Workers general strike on Black Friday kills four planned shifts','16000000'],
  ['A strike on a shopping mall kills four jobs','16000000'],
  ['A strike on a shopping mall kills sales','16000000'],
 ])for(const api of apis)assert.notEqual(api.newsCategory(minimal(title)),excluded,title);
});

test('denied, hypothetical and simulated incidents stay contextual instead of becoming reported events',()=>{
 for(const title of [
  'Officials deny reports that a strike on a shopping mall kills four people',
  'Officials deny reports that a Russian strike on a shopping mall kills four people',
  'False reports claim police deploy resources following discovery of 120 bodies',
  'A hypothetical strike on a shopping mall kills four people',
  'A strike on a shopping mall kills four people in a simulation',
  'Fictional police deploy resources following discovery of 120 bodies',
 ]){
  for(const api of contexts){
   const decision=api.analyzeSubjectContext(title);
   assert.equal(decision.state,'insufficient',title);
   assert.ok(decision.evidence.length>0&&decision.evidence.every(value=>value.role==='context'),title);
  }
  for(const api of apis)assert.equal(api.newsCategory(minimal(title)),null,title);
 }
});

test('creative representation and a separately asserted real incident preserve the existing clause semantics',()=>{
 for(const [title,category]of [
  ['Film depicts how a strike on a shopping mall kills four people','01000000'],
  ['Film depicts police deploying additional resources following discovery of 120 bodies','01000000'],
  ['A fictional strike on a shopping mall kills four people and police deploy resources following discovery of 120 bodies','02000000'],
 ])for(const api of apis)assert.equal(api.newsCategory(minimal(title)),category,title);
});

test('a supported financial foreground retains a later police or strike event as context',()=>{
 for(const title of [
  'Police pension fund reports higher profits after SAPS mobilises additional resources following discovery of 120 bodies',
  'Shopping mall reports quarterly profits after a strike on its building kills four people',
 ])for(const api of apis)assert.equal(api.newsCategory(minimal(title)),'04000000',title);
});

test('independent financial and incident developments remain ambiguous regardless of stored hints',()=>{
 for(const title of [
  'SAPS mobilises additional resources following discovery of 120 bodies and a police pension fund reports higher profits',
  'A strike on a shopping mall kills four people and an insurer reports quarterly profits',
 ])for(const api of apis){
  assert.equal(api.explainNewsSubject(title,neutral).state,'ambiguous',title);
  assert.equal(api.newsCategory({...minimal(title),sourceIds:['news-business'],topic:'business'}),null,title);
 }
});

test('a quoted incident cannot become independent evidence and original wording remains unchanged',()=>{
 for(const item of cases){
  const title='A spokesperson said “'+item.card.title+'”',card={...item.card,title},before=JSON.stringify(card);
  for(const api of apis)assert.notEqual(api.newsCategory(card),item.category);
  assert.equal(JSON.stringify(card),before);
 }
});
