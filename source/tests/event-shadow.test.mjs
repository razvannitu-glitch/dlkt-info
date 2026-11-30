import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedEventFingerprint} from '../.build/src/iceo/event-identity.js';
import {evaluateEventShadow} from '../.build/src/iceo/event-shadow.js';

// Synthetic reviewed identities: these are not assertions about real matches,
// articles, publishers or independently adjudicated production accuracy.
const card=(n,title,extra={})=>({id:n.toString(16).padStart(24,'0'),identity:'https://publisher.example/articles/'+n,
 sourceUrl:'https://publisher.example/articles/'+n,title,kind:'publication',topic:'sport',publisher:'Synthetic '+n,
 sourceIds:['test-only'],date:'2026-11-30T09:00:00.000Z',observedAt:'2026-11-30T09:05:00.000Z',dateLabel:'Published',
 contentHash:n.toString(16).padStart(64,'0'),boundary:'Synthetic original.',deadline:null,version:null,
 attribution:'Synthetic fixture.',sourceState:'verified',...extra});
const event=(extra={})=>({authority:'test-federation',eventId:'match-001',kind:'sport-match',eventDate:'2026-11-29',
 scopeId:'championship-2026-final',locationId:'stadium-001',participants:[{role:'competitor',entityId:'team-alpha'},{role:'competitor',entityId:'team-beta'}],...extra});
const review=(original,match=event(),extra={})=>({cardId:original.id,sourceUrl:original.sourceUrl,contentHash:original.contentHash,
 authorityUrl:'https://federation.example/matches/001',reviewRef:'review-001',event:match,...extra});
const pair=(a,b,sameEvent)=>({leftId:a.id,rightId:b.id,sameEvent});
const a=card(1,'Alpha wins the final'),b=card(2,'Beta pierde la final'),c=card(3,'Alpha and Beta meet in another competition'),d=card(4,'Club news without a known event');

test('canonical identities are stable across different languages, source order and changed representatives',()=>{
 const first=reviewedEventFingerprint(a,review(a)),second=reviewedEventFingerprint(b,review(b,event({participants:[...event().participants].reverse()})));
 assert.ok(first);assert.ok(second);assert.equal(first.key,second.key);assert.equal(first.signature,second.signature);
 const labels=[pair(a,b,true)];
 const report=evaluateEventShadow([a,b],[review(a),review(b)],labels);
 assert.equal(report.baselineGroups,2);assert.equal(report.events.length,1);assert.deepEqual(report.events[0].originalIds,[a.id,b.id]);
 assert.equal(report.shadow.truePositive,1);assert.equal(report.shadow.precision,1);assert.equal(report.shadow.recall,1);
 assert.deepEqual(evaluateEventShadow([b,a],[review(b),review(a)],labels).events,report.events);
 assert.equal(evaluateEventShadow([b],[review(b)]).events[0].eventKey,first.key);
});
test('same competitors do not imply the same match; canonical event IDs are scoped to authorities',()=>{
 const result=evaluateEventShadow([a,b,c],[review(a),review(b),review(c,event({eventId:'match-002',scopeId:'other-cup'}))],[pair(a,b,true),pair(a,c,false)]);
 assert.equal(result.events.length,2);assert.equal(result.shadow.truePositive,1);assert.equal(result.shadow.trueNegative,1);
 const foreign=evaluateEventShadow([a,b],[review(a),review(b,event({authority:'other-federation'}))],[pair(a,b,true)]);
 assert.equal(foreign.events.length,2);assert.equal(foreign.shadow.abstainedPositive,1);
});
test('conflicting identity fields under one authoritative ID abstain for all originals',()=>{
 for(const delta of [{eventDate:'2026-11-30'},{scopeId:'other-cup'},{locationId:null},{participants:[{role:'competitor',entityId:'team-alpha'},{role:'competitor',entityId:'team-gamma'}]}]){
  const result=evaluateEventShadow([a,b],[review(a),review(b,event(delta))],[pair(a,b,true)]);
  assert.equal(result.conflictingEventKeys.length,1);assert.equal(result.events.length,0);
  assert.deepEqual(result.abstainedOriginalIds,[a.id,b.id]);assert.equal(result.shadow.abstainedPositive,1);
 }
});
test('source binding rejects a changed original, wrong URL, stale state, unreviewed content or extra fields',()=>{
 for(const evidence of [review(a,event(),{contentHash:b.contentHash}),review(a,event(),{sourceUrl:b.sourceUrl}),review(a,event(),{cardId:b.id}),review(a,event(),{authorityUrl:'javascript:alert(1)'}),review(a,event(),{unexpected:true}),null])
  assert.equal(reviewedEventFingerprint(a,evidence),null);
 assert.equal(reviewedEventFingerprint({...a,sourceState:'stale'},review(a)),null);
 assert.equal(reviewedEventFingerprint({...a,contentHash:b.contentHash},review(a)),null);
 assert.equal(reviewedEventFingerprint({...a,kind:'legal-document'},review(a)),null);
});
test('invalid dates, noncanonical IDs and malformed competitors do not create an identity',()=>{
 for(const delta of [{eventDate:'2026-02-29'},{eventDate:'2026-11-29T00:00:00Z'},{eventId:'Match 001'},{kind:'unknown'},{participants:[]},{participants:[{role:'competitor',entityId:'team-alpha'},{role:'competitor',entityId:'team-alpha'}]},{participants:[{role:'actor',entityId:'team-alpha'},{role:'competitor',entityId:'team-beta'}]}])
  assert.equal(reviewedEventFingerprint(a,review(a,event(delta))),null);
});
test('abstentions are visible and count against recall; missing labels do not imply perfect quality',()=>{
 const result=evaluateEventShadow([a,b,c,d],[review(a),review(b),review(c,event({eventId:'match-002'}))],[pair(a,b,true),pair(a,c,false),pair(a,d,true),pair(c,d,false)]);
 assert.equal(result.identifiedOriginals,3);assert.deepEqual(result.abstainedOriginalIds,[d.id]);assert.equal(result.shadow.precision,1);
 assert.equal(result.shadow.recall,0.5);assert.equal(result.shadow.coverage,0.5);assert.equal(result.shadow.abstainedNegative,1);
 assert.equal(result.baseline.falseNegative,2);
 const empty=evaluateEventShadow([a,b],[]);assert.equal(empty.shadow.precision,null);assert.equal(empty.shadow.recall,null);assert.equal(empty.shadow.coverage,null);
 assert.equal(empty.identifiedOriginals,0);assert.equal(empty.abstainedOriginalIds.length,2);
});
test('false-positive and false-negative metrics use the independent labels rather than identity assignments',()=>{
 const result=evaluateEventShadow([a,b,c],[review(a),review(b),review(c,event({eventId:'match-002'}))],[pair(a,b,false),pair(a,c,true)]);
 assert.equal(result.shadow.falsePositive,1);assert.equal(result.shadow.falseNegative,1);assert.equal(result.shadow.precision,0);assert.equal(result.shadow.recall,0);
});
test('multiple reviews for one original abstain regardless of ordering and excluded records cannot be resurrected',()=>{
 for(const reviews of [[review(a),review(a,event({eventId:'match-002'}))],[review(a,event({eventId:'match-002'})),review(a)]])
  assert.deepEqual(evaluateEventShadow([a],reviews).abstainedOriginalIds,[a.id]);
 const conflict={...a,contentHash:b.contentHash};
 const report=evaluateEventShadow([a,conflict],[review(a)]);
 assert.equal(report.baselineOriginals,0);assert.equal(report.baselineExcluded,2);assert.equal(report.events.length,0);
});
test('duplicate, self, out-of-corpus and malformed gold labels are rejected',()=>{
 for(const labels of [[pair(a,b,true),pair(b,a,false)],[pair(a,a,true)],[pair(a,c,true)],[{...pair(a,b,true),sameEvent:'true'}]])
  assert.throws(()=>evaluateEventShadow([a,b],[],labels),/EVENT_SHADOW_LABEL_/u);
 assert.throws(()=>evaluateEventShadow(Array(5001).fill(a),[]),/EVENT_SHADOW_INPUT_INVALID/u);
});
test('originals and review evidence are immutable; coverage accounts for every retained original',()=>{
 const originals=[a,b,c],evidence=[review(a),review(b)],before=JSON.stringify([originals,evidence]);
 const result=evaluateEventShadow(originals,evidence);
 assert.equal(JSON.stringify([originals,evidence]),before);assert.ok(Object.isFrozen(result));assert.ok(Object.isFrozen(result.events[0].originalIds));
 assert.equal(result.events.flatMap(group=>group.originalIds).length+result.abstainedOriginalIds.length,result.baselineOriginals);
});
test('official decisions can use the same contract without headline or language rules',()=>{
 const decision=event({kind:'official-decision',eventId:'decision-003',scopeId:'policy-register',locationId:null,participants:[{role:'issuer',entityId:'agency-001'},{role:'subject',entityId:'policy-001'}]});
 const result=evaluateEventShadow([a,b],[review(a,decision),review(b,decision)],[pair(a,b,true)]);
 assert.equal(result.events.length,1);assert.equal(result.shadow.truePositive,1);
});
test('the offline laboratory is not imported by the public grouping, reader, or asset synchronizer',()=>{
 for(const path of ['src/iceo/story-grouping.ts','src/iceo/news-story.ts','src/iceo/browser.ts','scripts/sync-reader-assets.mjs'])
  assert.doesNotMatch(readFileSync(path,'utf8'),/event-(?:identity|shadow)\b/u,path);
});
