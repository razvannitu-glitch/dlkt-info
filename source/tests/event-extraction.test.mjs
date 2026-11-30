import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createEventMentionExtractor} from '../.build/src/iceo/event-extraction.js';
import {createEventCandidateResolver} from '../.build/src/iceo/event-candidates.js';
import {reviewedEventFingerprint} from '../.build/src/iceo/event-identity.js';

const aliases=[
 {kind:'entity',id:'team-alpha',aliases:['Alpha','Alfa','アルファ']},
 {kind:'entity',id:'team-beta',aliases:['Beta','Bêta','ベータ']},
 {kind:'entity',id:'team-gamma',aliases:['Gamma']},
 {kind:'scope',id:'cup-final',aliases:['Continental Cup final','finala Cupei Continentale','finale de la Coupe continentale','大陸杯決勝']},
 {kind:'scope',id:'other-final',aliases:['Other Cup final']},
 {kind:'place',id:'stadium-one',aliases:['Arena One']},
 {kind:'place',id:'stadium-two',aliases:['Arena Two']},
 {kind:'action',id:'match-result',aliases:['wins','învinge','bat','defeats','勝利']},
 {kind:'action',id:'match-preview',aliases:['previews','will face']},
];
const original=(title,extra={})=>({id:'a'.repeat(24),sourceUrl:'https://publisher.example/articles/a',identity:'https://publisher.example/articles/a',
 title,kind:'publication',sourceState:'verified',contentHash:'b'.repeat(64),date:'2026-11-30T09:00:00.000Z',
 observedAt:'2026-11-30T09:05:00.000Z',publisher:'Synthetic',topic:'sport',sourceIds:['test-only'],dateLabel:'Published',
 boundary:'Synthetic.',attribution:'Synthetic.',version:null,deadline:null,...extra});
const event=(extra={})=>({authority:'test-federation',eventId:'match-001',kind:'sport-match',eventDate:'2026-11-29',scopeId:'cup-final',
 locationId:'stadium-one',participants:[{role:'competitor',entityId:'team-alpha'},{role:'competitor',entityId:'team-beta'}],...extra});
const entry=(value=event(),extra={})=>({event:value,actionIds:['match-result'],reviewRef:'review-001',authorityUrl:'https://federation.example/matches/001',...extra});
const resolver=(registry=[entry()])=>createEventCandidateResolver(aliases,registry);
test('multilingual reviewed aliases retrieve one candidate independently of wording or participant order',()=>{
 for(const title of ['Alpha defeats Beta in Continental Cup final on 2026-11-29','Alfa învinge Beta în finala Cupei Continentale din 29 noiembrie 2026','Bêta bat Alpha en finale de la Coupe continentale le 29 novembre 2026']){
  const result=resolver().resolve(original(title));
  assert.equal(result.status,'candidate-for-review',title);assert.equal(result.candidates[0].eventId,'match-001');
  assert.equal(result.candidates[0].printedDateMatched,true);
  // The result is a possible shared match, not a claim about which side won.
  assert.equal(reviewedEventFingerprint(original(title),result.candidates[0]),null);
 }
});
test('mentions retain exact original offsets, origin and revision; no mutation or accent conflation',()=>{
 const card=original('Alfa învinge Bêta în finala Cupei Continentale');
 const before=JSON.stringify(card),result=createEventMentionExtractor(aliases).extract(card);
 assert.equal(JSON.stringify(card),before);assert.equal(result.contentHash,card.contentHash);
 assert.equal(result.sourceUrl,card.sourceUrl);assert.equal(result.cardId,card.id);
 const beta=result.mentions.find(m=>m.id==='team-beta');assert.equal(card.title.slice(beta.start,beta.end),'Bêta');
 assert.ok(Object.isFrozen(result.mentions));assert.ok(result.mentions.every(m=>m.origin==='title'));
});
test('unreviewed aliases are not guessed; longer complete tokens win and substring matches do not',()=>{
 const extractor=createEventMentionExtractor([...aliases,{kind:'entity',id:'new-york',aliases:['New York']},{kind:'entity',id:'york',aliases:['York']}]);
 const result=extractor.extract(original('Alphabet GammaRay New York and York'));
 assert.deepEqual(result.mentions.map(m=>m.id),['new-york','york']);
 assert.deepEqual(extractor.extract(original('New. York')).mentions.map(m=>m.id),['york']);
 assert.deepEqual(extractor.extract(original('Alphá')).mentions,[]);
});
test('same normalized alias assigned to two targets abstains rather than guessing',()=>{
 const r=createEventCandidateResolver([...aliases,{kind:'entity',id:'other-alpha',aliases:['ALPHA']}],[entry()]);
 assert.equal(r.resolve(original('Alpha defeats Beta in Continental Cup final on 2026-11-29')).status,'ambiguous');
});
test('publication time is never substituted for a missing event date',()=>{
 const result=resolver().resolve(original('Alpha wins against Beta in Continental Cup final',{date:'2026-11-29T09:00:00.000Z'}));
 assert.equal(result.status,'needs-date');assert.equal(result.candidates[0].printedDateMatched,false);assert.deepEqual(result.extraction.printedDates,[]);
});
test('separate dated matches, location, action, scope and participant differences remain unresolved',()=>{
 for(const title of ['Alpha defeats Beta in Continental Cup final on 2026-11-30','Alpha defeats Beta in Continental Cup final at Arena Two on 2026-11-29',
 'Alpha previews Beta in Continental Cup final on 2026-11-29','Alpha defeats Beta in Other Cup final on 2026-11-29',
 'Alpha defeats Gamma in Continental Cup final on 2026-11-29','Alpha defeats Beta and Gamma in Continental Cup final on 2026-11-29'])
  assert.equal(resolver().resolve(original(title)).status,'unresolved',title);
});
test('conflicting explicit dates or scopes do not force a candidate; invalid calendar dates abstain',()=>{
 for(const title of ['Alpha wins against Beta in Continental Cup final on 2026-11-29 and 2026-11-30',
 'Alpha wins against Beta in Continental Cup final on 2026-02-29',
 'Alpha wins against Beta in Continental Cup final and Other Cup final on 2026-11-29'])
  assert.equal(resolver().resolve(original(title)).status,'ambiguous',title);
});
test('multiple possible events are returned for review without selecting a winner; date disambiguates',()=>{
 const r=resolver([entry(),entry(event({eventId:'match-002',eventDate:'2026-11-30'}))]);
 const missing=r.resolve(original('Alpha defeats Beta in Continental Cup final'));
 assert.equal(missing.status,'ambiguous');assert.equal(missing.candidates.length,2);
 const dated=r.resolve(original('Alpha defeats Beta in Continental Cup final on 2026-11-30'));
 assert.equal(dated.status,'candidate-for-review');assert.equal(dated.candidates[0].eventId,'match-002');
});
test('only same-URL publisher metadata may suggest a missing scope, never an entity or date',()=>{
 const title='Alpha defeats Beta on 2026-11-29',card=original(title),subject={basis:'publisher-jsonld',articleUrl:card.sourceUrl,sections:['Continental Cup final'],keywords:[]};
 const result=resolver().resolve(original(title,{articleSubject:subject}));
 assert.equal(result.status,'candidate-for-review');assert.equal(result.candidates[0].scopeOrigin,'publisher-metadata');
 assert.equal(result.extraction.mentions.find(m=>m.kind==='scope').origin,'publisher-section');
 assert.equal(resolver().resolve(original(title,{articleSubject:{...subject,articleUrl:'https://publisher.example/articles/other'}})).status,'unresolved');
 assert.equal(resolver().resolve(original('Alpha wins on 2026-11-29',{articleSubject:{...subject,keywords:['Beta']}})).status,'unresolved');
});
test('negation and uncertain headlines are still only proposals; they cannot create a reviewed fingerprint',()=>{
 const card=original('Alpha denies it defeats Beta in Continental Cup final on 2026-11-29');
 const result=resolver().resolve(card);
 assert.equal(result.status,'candidate-for-review');
 assert.equal(reviewedEventFingerprint(card,result.candidates[0]),null);
});
test('strict registry shape, duplicate identities and unknown alias targets fail closed',()=>{
 assert.throws(()=>resolver([entry(),entry()]),/EVENT_CANDIDATE_EVENT_DUPLICATE/u);
 assert.throws(()=>resolver([entry(event({scopeId:'unknown'}))]),/EVENT_CANDIDATE_ENTRY_INVALID/u);
 assert.throws(()=>resolver([entry(event(),{actionIds:['unknown']})]),/EVENT_CANDIDATE_ENTRY_INVALID/u);
 assert.throws(()=>resolver([entry(event(),{authorityUrl:'javascript:alert(1)'})]),/EVENT_CANDIDATE_ENTRY_INVALID/u);
 assert.throws(()=>createEventMentionExtractor([aliases[0],aliases[0]]),/EVENT_ALIAS_TARGET_DUPLICATE/u);
});
test('capacity limits abstain without truncating to an apparently unique result',()=>{
 const r=resolver(Array.from({length:257},(_,i)=>entry(event({eventId:'match-'+i}))));
 assert.equal(r.resolve(original('Alpha wins against Beta in Continental Cup final')).status,'capacity');
 assert.equal(resolver().resolve(original(('Alpha ').repeat(130)+'Beta wins in Continental Cup final')).status,'capacity');
 assert.equal(resolver().resolve(original('Alpha wins against Beta in Continental Cup final',{sourceState:'stale'})).status,'ineligible');
});
test('catalog is isolated from later mutation and output remains in the offline laboratory',()=>{
 const mutableAliases=structuredClone(aliases),registry=[entry()],r=createEventCandidateResolver(mutableAliases,registry);
 mutableAliases[0].aliases.length=0;registry[0].event.participants.length=0;
 assert.equal(r.resolve(original('Alpha defeats Beta in Continental Cup final on 2026-11-29')).status,'candidate-for-review');
 for(const path of ['src/iceo/story-grouping.ts','src/iceo/news-story.ts','src/iceo/browser.ts','scripts/sync-reader-assets.mjs'])
  assert.doesNotMatch(readFileSync(path,'utf8'),/event-(?:extraction|candidates)\b/u,path);
});
