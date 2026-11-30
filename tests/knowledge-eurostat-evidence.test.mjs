import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {observeKnowledgeEvidence,knowledgeEvidenceSubject,assessKnowledgeProbeOutcome} from '../scripts/knowledge-editorial-evidence.mjs';
import {knowledgeClaimAnchors,assessKnowledgeClaimEvidence} from '../scripts/knowledge-claim-evidence.mjs';
const packet=JSON.parse(readFileSync(new URL('../docs/evidence/eurostat-editorial-candidate-20261130.json',import.meta.url),'utf8'));
const {card,rights,candidateDigest}=packet,id=card.id,sourceUrl=card.source.url,policyUrl=rights.policyUrl,origin='https://ec.europa.eu';
const hash=value=>createHash('sha256').update(value,'utf8').digest('hex');
const payload=JSON.stringify(['dlkt-knowledge-editorial-v1',card.kind,id,card.revision,card.category,card.format,null,null,[card.source.publisher,sourceUrl],null,['en','ro','it'].map(l=>[l,card.topic[l],card.copy[l].title,card.copy[l].explanation,card.copy[l].connection]),card.reviewedAt,null,card.reviewBy,[rights.credit,rights.licenseUrl,policyUrl]]);
const identity={id,revision:card.revision,digest:candidateDigest,payload,sourceUrl,policyUrl};
const now=Date.parse('2026-11-30T12:00:00Z');
const page=(title,body,url)=>'<html><head><link rel="canonical" href="'+url+'"></head><body><main><h1>'+title+'</h1><p>'+body+'</p></main></body></html>';
const title='64% of 16-24-year-olds used AI in 2025',policyTitle='Copyright notice and free re-use of data';
// Synthetic signals, deliberately not the original publisher paragraphs.
const sourceText='10 February 2026. isoc_ai_iaiu. Controlled signal fixture: 39.3%, 9.4%, 15.8%, 15.1%. Ages 16-24 and 16 to 74, last 3 months.';
const termsText='Controlled signals: Creative Commons Attribution 4.0 International licence, commercial or non-commercial purposes, source is acknowledged, changes, individual copyright notices, third-party, non-responsibility of Eurostat.';
const response=(url,text,contentType='text/html',extra={})=>({url,status:200,ok:true,partial:false,contentType,text,sha256:hash(text),...extra});
function harness({deny=false,sourceExtra={},termsExtra={},sourceBody=page(title,sourceText,sourceUrl),policyBody=page(policyTitle,termsText,policyUrl)}={}){
 const requests=[],data=new Map([[origin+'/robots.txt',response(origin+'/robots.txt','User-agent: *\nDisallow: /admin','text/plain')],[sourceUrl,response(sourceUrl,sourceBody,'text/html',sourceExtra)],[policyUrl,response(policyUrl,policyBody,'text/html',termsExtra)]]);
 return {requests,input:{id,revision:card.revision,sourceUrl,policyUrl,candidateDigest,get:async(url,kind)=>{requests.push({url,kind});return data.get(url);},parseRobots:()=>({state:'observed',bodyEvidence:{bodyKind:'text'},groupCount:1,malformedDirectives:0}),decideRobots:()=>({allowed:!deny}),clock:()=>now}};
}
test('Eurostat corrected admission packet binds real review dates, exact wording and rights',()=>{
 assert.equal(packet.kind,'dlkt-editorial-admission-candidate-not-authorized');
 assert.equal(packet.activationAllowed,false);assert.equal(packet.syntheticReviewDates,false);
 assert.equal(packet.review.reviewedAt,card.reviewedAt);
 assert.equal(Date.parse(card.reviewBy)-Date.parse(card.reviewedAt),86400000);
 assert.equal(packet.review.standaloneSuitability,'not-approved');
 assert.match(card.copy.en.connection,/These shares do not show/u);
 assert.match(card.copy.ro.connection,/Aceste ponderi nu arata/u);
 assert.match(card.copy.it.connection,/Queste quote non indicano/u);
 assert.equal(hash(payload),candidateDigest);
 const subject=knowledgeEvidenceSubject(id);
 assert.deepEqual([subject.origin,subject.sourceUrl,subject.policyUrl],[origin,sourceUrl,policyUrl]);
 const sourceAnchors=knowledgeClaimAnchors(id,'source');
 assert.equal(Object.keys(sourceAnchors).length,3);
 assert.equal(Object.keys(knowledgeClaimAnchors(id,'terms')).length,4);
 // The actual source combines education and work in one complete p block.
 assert.equal(sourceAnchors['education-and-work'],'1fd2e1da69d2d637a76af8a530e9adbaac7d519e097acde018edbce872011454');
 assert.equal(sourceAnchors['education-use'],undefined);
 assert.equal(sourceAnchors['professional-use'],undefined);
});
test('Eurostat finite exact observation never grants admission from signal matches alone',async()=>{
 const h=harness(),observation=await observeKnowledgeEvidence(h.input);
 assert.deepEqual(h.requests.map(r=>[r.url,r.kind]),[[origin+'/robots.txt','robots'],[sourceUrl,'article'],[policyUrl,'article']]);
 assert.equal(observation.state,'observed-for-review');assert.equal(observation.activationAllowed,false);
 assert.equal(observation.source.canonicalObserved,true);assert.equal(observation.terms.canonicalObserved,true);
 assert.ok(Object.values(observation.source.claimAnchors).every(x=>x.matches===0));
 const claimEvidence=assessKnowledgeClaimEvidence(identity,observation);
 assert.equal(claimEvidence.state,'held');assert.equal(assessKnowledgeProbeOutcome([{...observation,claimEvidence}],[id]).complete,false);
 assert.ok(!JSON.stringify(observation).includes(sourceText));assert.ok(!JSON.stringify(observation).includes(termsText));
});
test('Eurostat rejects unknown paths, robots denial, changed headings, canonical and incomplete pages',async()=>{
 for(const patch of [{sourceUrl:sourceUrl+'?x=1'},{sourceUrl:origin+'/eurostat/other'},{policyUrl:origin+'/eurostat/other'},{candidateDigest:'bad'}]){
  const h=harness(),r=await observeKnowledgeEvidence({...h.input,...patch});assert.equal(r.state,'held');assert.equal(h.requests.length,0);
 }
 for(const [options,count] of [[{deny:true},1],[{sourceExtra:{status:302,ok:false}},2],[{sourceBody:page('Different heading',sourceText,sourceUrl)},3],[{sourceBody:page(title,sourceText,origin+'/wrong')},3],[{sourceBody:page(title,sourceText.replace('39.3%','38.3%'),sourceUrl)},2],[{termsExtra:{partial:true}},3]]){
  const h=harness(options),r=await observeKnowledgeEvidence(h.input);assert.equal(r.state,'held');assert.equal(r.activationAllowed,false);assert.equal(h.requests.length,count);
 }
});
test('Eurostat synthetic exact-anchor counts remain evidence only; all language mutations and anchor loss are denied',async()=>{
 const h=harness(),observed=await observeKnowledgeEvidence(h.input);
 const observation=structuredClone(observed);
 for(const role of ['source','terms'])observation[role].claimAnchors=Object.fromEntries(Object.entries(knowledgeClaimAnchors(id,role)).map(([key,digest])=>[key,{digest,matches:1}]));
 const matched=assessKnowledgeClaimEvidence(identity,observation);
 assert.equal(matched.state,'evidence-ready-for-independent-review');assert.equal(matched.activationAllowed,false);
 assert.equal(matched.fields.length,12);assert.equal(matched.independentReviewRequired,true);assert.equal(matched.translationReviewRequired,true);assert.equal(matched.rightsReviewRequired,true);
 for(let l=0;l<3;l++)for(let f=1;f<=4;f++){
  const p=JSON.parse(payload);p[10][l][f]+=' changed';const nextPayload=JSON.stringify(p),digest=hash(nextPayload);
  assert.equal(assessKnowledgeClaimEvidence({...identity,payload:nextPayload,digest},{...observation,candidateDigest:digest}).state,'held');
 }
 for(const role of ['source','terms'])for(const kind of ['missing','duplicate','changed']){
  const next=structuredClone(observation),key=Object.keys(next[role].claimAnchors)[0];
  if(kind==='missing')delete next[role].claimAnchors[key];
  if(kind==='duplicate')next[role].claimAnchors[key].matches=2;
  if(kind==='changed')next[role].claimAnchors[key].digest='f'.repeat(64);
  const r=assessKnowledgeClaimEvidence(identity,next);assert.equal(r.state,'held');assert.equal(r.activationAllowed,false);
 }
});

test('robots parser diagnostic is bounded, non-content-bearing and never grants access',async()=>{
 const h=harness();
 h.input.parseRobots=()=>({state:'unavailable',reason:'robots-rule-limit',recognizedLines:280,malformedDirectives:0,groupCount:4,applicableGroupCount:1,totalRuleCount:250,rules:Array.from({length:220},()=>({path:'controlled-not-for-log'})),bodyEvidence:{bodyKind:'text',bodyPrefix:'controlled-not-for-log'}});
 const r=await observeKnowledgeEvidence(h.input);
 assert.equal(r.state,'held');assert.equal(r.activationAllowed,false);assert.equal(h.requests.length,1);
 assert.deepEqual(r.robotsParsing,{reason:'robots-rule-limit',recognizedLines:280,malformedDirectives:0,groupCount:4,applicableGroupCount:1,totalRuleCount:250,applicableRuleCount:220,bodyKind:'text'});
 assert.ok(!JSON.stringify(r).includes('controlled-not-for-log'));
});

test('ambiguous Eurostat structure yields a bounded diagnosis and separately permitted terms, never admission',async()=>{
 const body=page(title,'<div id="controlled-article" class="ecl-content"><p>'+sourceText+'</p></div>',sourceUrl)
  .replace('<main>','<main id="first"><h2>Unrelated heading</h2></main><main id="second">');
 const h=harness({sourceBody:body,policyBody:page(policyTitle,termsText,policyUrl).replace('<main>','<div role="main" id="controlled-policy">').replace('</main>','</div>')});
 const r=await observeKnowledgeEvidence(h.input);
 assert.equal(r.state,'held');assert.equal(r.reason,'ambiguous-main-content');assert.equal(r.activationAllowed,false);
 assert.equal(h.requests.length,3);assert.equal(r.source.structure.mainCount,2);
 assert.equal(r.source.structure.exactVisibleHeadingCount,1);assert.equal(r.source.structure.exactCanonical,true);
 assert.equal(r.source.structure.containers.length,1);
 assert.equal(r.source.structure.containers[0].ancestors[0].id,'second');
 assert.ok(Object.values(r.source.structure.containers[0].ancestors[0].signals).every(Boolean));
 assert.equal(r.terms.structure.mainCount,0);assert.equal(r.terms.structure.containers[0].ancestors[0].role,'main');
 assert.ok(!JSON.stringify(r).includes(sourceText));assert.ok(!JSON.stringify(r).includes(termsText));
 assert.equal(assessKnowledgeClaimEvidence(identity,r).state,'held');
});

test('observed Eurostat section is accepted for evidence only and must be uniquely identified',async()=>{
 const section=html=>html.replace('<main>','<section id="content" class="ecl-u-pb-xl">').replace('</main>','</section>');
 const source=section(page(title,sourceText,sourceUrl)),terms=section(page(policyTitle,termsText,policyUrl));
 const h=harness({sourceBody:source,policyBody:terms}),r=await observeKnowledgeEvidence(h.input);
 assert.equal(r.state,'observed-for-review');assert.equal(r.activationAllowed,false);
 assert.deepEqual(r.source.container,{tag:'section',id:'content'});
 assert.deepEqual(r.terms.container,{tag:'section',id:'content'});
 assert.equal(r.source.relevantBlocks.length,1);
 assert.equal(r.source.relevantBlocks[0].digest,hash(sourceText));
 assert.ok(Object.values(r.source.relevantBlocks[0].signals).every(Boolean));
 assert.ok(!JSON.stringify(r).includes(sourceText));assert.equal(assessKnowledgeClaimEvidence(identity,r).state,'held');
 for(const broken of [
  source.replace('id="content"','id="elsewhere"'),
  source.replace('ecl-u-pb-xl','unreviewed'),
  source.replace('</body>','<div id="content"></div></body>'),
  source.replace('<section id="content"','<section hidden id="content"'),
  source.replace('</body>','<main></main><main></main></body>'),
  source.replace('href="'+sourceUrl+'"','href="'+origin+'/wrong"')
 ]){
  const bad=harness({sourceBody:broken,policyBody:terms}),held=await observeKnowledgeEvidence(bad.input);
  assert.equal(held.state,'held');assert.equal(held.activationAllowed,false);
 }
});

test('prior laboratory payload and any changed wording remain unmapped after the independent correction',()=>{
 const prior={...identity,digest:packet.priorLabDigest};
 assert.equal(assessKnowledgeClaimEvidence(prior,{}).reason,'exact-candidate-text-changed-or-unmapped');
 for(const language of ['en','ro','it']){
  const changed=JSON.parse(payload);changed[10].find(row=>row[0]===language)[4]+=' Unsupported claim.';
  const altered=JSON.stringify(changed);
  assert.equal(assessKnowledgeClaimEvidence({...identity,payload:altered,digest:hash(altered)},{}).reason,'exact-candidate-text-changed-or-unmapped');
 }
});
