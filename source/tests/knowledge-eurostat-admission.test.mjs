import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {KNOWLEDGE_CARDS} from '../.build/src/iceo/knowledge-catalog.js';
import {KNOWLEDGE_EDITORIAL_APPROVALS,knowledgeEditorialPayload,knowledgeRightsForCard,validateKnowledgeCatalog,researchAdmissionHeader,readResearchAdmissionLease,researchKnowledgeVisible} from '../.build/src/iceo/knowledge.js';
import {selectInlineKnowledge,interleaveKnowledge} from '../.build/src/iceo/knowledge-stream.js';
import {resolveKnowledgeShare} from '../.build/src/share/knowledge-resolution.js';
const e=JSON.parse(readFileSync(new URL('./evidence/eurostat-ai-education-admission-20261130.json',import.meta.url),'utf8'));
const id='dlkt-research-eurostat-ai-education',card=KNOWLEDGE_CARDS.find(item=>item.id===id),digest='8f9b6f6a5e16a8480b5032dacef03e24119ca6e24a9f96ec10c65d442362c1b8';
const sha=value=>createHash('sha256').update(value,'utf8').digest('hex');
test('Eurostat feed admission binds real independent review and the fresh pinned-HTTPS observation',()=>{
 assert.ok(card);assert.equal(e.kind,'dlkt-exact-admission-release-candidate');assert.equal(e.cardId,id);
 assert.equal(sha(knowledgeEditorialPayload(card)),digest);assert.equal(e.candidateDigest,digest);
 assert.equal(e.reviewedAt,card.reviewedAt);assert.equal(e.reviewBy,card.reviewBy);
 assert.equal(Date.parse(card.reviewBy)-Date.parse(card.reviewedAt),86400000);
 assert.equal(e.review.wordingStatus,'eligible');assert.equal(e.review.feedSuitability,'eligible');assert.equal(e.review.standaloneSuitability,'not-approved');
 assert.ok(Date.parse(e.review.confirmedAt)>=Date.parse(card.reviewedAt));
 assert.equal(e.originalPublicationDate,'2026-02-10');assert.equal(e.dataset,'isoc_ai_iaiu');assert.equal(Object.hasOwn(card,'publishAt'),false);
 assert.equal(e.observation.commit,'193bbe04d875f1b6803e67c9ec8d9ea1c58c6e2c');assert.equal(e.observation.workflowRun,46450149789);assert.equal(e.observation.workflowJob,141958122654);
 assert.equal(e.observation.transportChecks.state,'passed');assert.equal(e.observation.transportChecks.cases,52);assert.equal(e.observation.transportChecks.networkRequests,0);
 assert.deepEqual(e.observation.attempts,{robots:1,feed:0,article:2});
 const r=e.observation.receipt;
 assert.equal(r.candidateDigest,digest);assert.equal(r.activationAllowed,false);
 assert.ok(Date.parse(r.observedAt)>=Date.parse(e.review.confirmedAt));assert.ok(Date.parse(r.observedAt)<Date.parse(card.reviewBy));
 assert.equal(r.reviewedDocumentContinuity.state,'unchanged-reviewed-editorial-containers');
 assert.equal(r.reviewedDocumentContinuity.finalCandidateDigest,digest);assert.equal(r.reviewedDocumentContinuity.reviewedLabDigest,e.priorLabDigest);
 assert.equal(r.sourceUrl,card.source.url);assert.equal(r.policyUrl,e.rights.policyUrl);
 assert.ok(r.access.source.allowed&&r.access.policy.allowed);
 for(const page of [r.source,r.terms]){
  assert.equal(page.status,200);assert.equal(page.complete,true);assert.equal(page.canonicalObserved,true);
  assert.ok(Object.values(page.claimAnchors).every(anchor=>anchor.matches===1));
 }
 assert.equal(Object.keys(r.source.claimAnchors).length,3);assert.equal(Object.keys(r.terms.claimAnchors).length,4);
 const fingerprints=[r.robots.bodySha256,r.source.bodySha256,r.source.mainSha256,r.terms.bodySha256,r.terms.mainSha256];
 const observedDigest=sha(JSON.stringify(['dlkt-knowledge-observation-v1',id,card.revision,digest,r.sourceUrl,r.policyUrl,r.observedAt,fingerprints]));
 assert.equal(observedDigest,r.revalidation.evidenceDigest);
 assert.deepEqual(e.decisions.map(d=>d.scope),['feed']);
 const decision=e.decisions[0];assert.equal(decision.digest,digest);assert.equal(decision.evidenceDigest,observedDigest);assert.equal(decision.decision,'permit-on-verified-release');assert.equal(decision.expiresAt,card.reviewBy);
 assert.equal(e.release.activationAllowed,false);assert.equal(e.release.state,'HOLD');
 assert.deepEqual(knowledgeRightsForCard(card),e.rights);
});
test('Eurostat is one exact extra card; all 26 prior cards and NSW approval are preserved',()=>{
 const prior=KNOWLEDGE_CARDS.filter(item=>item.id!==id);
 assert.equal(prior.length,e.baseline.count);assert.equal(e.baseline.count,26);
 assert.equal(sha(JSON.stringify(prior)),e.baseline.canonicalJsonSha256);
 assert.equal(KNOWLEDGE_CARDS.length,27);assert.equal(validateKnowledgeCatalog(KNOWLEDGE_CARDS).length,27);
 assert.equal(KNOWLEDGE_CARDS.filter(item=>item.id===id).length,1);
 assert.deepEqual(KNOWLEDGE_EDITORIAL_APPROVALS.map(a=>[a.id,a.digest]),[['dlkt-elsewhere-nsw-fuelcheck','d4c1df98ae87865402292c04c46811d60eee7ed3bde9583f1e16cd243611110e'],[id,digest]]);
 for(const language of ['en','ro','it'])for(const field of ['title','explanation','connection']){
  const changed=structuredClone(card);changed.copy[language][field]+=' Unreviewed.';
  assert.throws(()=>validateKnowledgeCatalog([changed]),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 }
 for(const change of [{revision:2},{reviewBy:'2026-12-30T00:00:00.000Z'}])assert.throws(()=>validateKnowledgeCatalog([{...card,...change}]),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
});
test('real admitted Eurostat participates in the reader only with its exact unexpired acknowledgement',async()=>{
 const now=Date.parse(card.reviewedAt)+1000,context={countryCode:null,cityId:null,timeZone:'UTC'};
 const header=researchAdmissionHeader(KNOWLEDGE_CARDS,now);
 assert.equal(header,'v1.'+digest);
 const lease=readResearchAdmissionLease(header,'0',1000,1500);assert.ok(lease);
 assert.equal(researchKnowledgeVisible(card,lease,1500),true);
 assert.equal(researchKnowledgeVisible(card,null,1500),false);
 assert.equal(researchKnowledgeVisible(card,lease,61000),false);
 assert.equal(researchAdmissionHeader(KNOWLEDGE_CARDS,Date.parse(card.reviewBy)),'v1');
 assert.equal(researchAdmissionHeader(KNOWLEDGE_CARDS,Date.parse(card.reviewedAt)-1),'v1');
 const selected=selectInlineKnowledge([card],context,now,'eurostat-admission');
 assert.equal(selected.length,1);assert.equal(selected[0].scope,'global');assert.equal(selected[0].card.id,id);
 const news=Array.from({length:33},(_,i)=>({key:'article-'+i})),mixed=interleaveKnowledge(news,selected);
 assert.deepEqual(mixed.filter(item=>item.kind==='news').map(item=>item.item),news);
 assert.equal(mixed.filter(item=>item.kind==='knowledge').length,1);
 assert.equal(selectInlineKnowledge([card],context,Date.parse(card.reviewBy),'eurostat-admission').length,0);
 assert.equal(await resolveKnowledgeShare({id,revision:card.revision,digest,language:'en'},now),null);
});
