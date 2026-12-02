// LAB ONLY. Dates below are deterministic test inputs, not evidence of editorial review.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {KNOWLEDGE_CARDS} from '../.build/src/iceo/knowledge-catalog.js';
import {safeKnowledgeSource,validKnowledgeCard,knowledgeRightsForCard,knowledgeEditorialPayload,matchesKnowledgeEditorialApproval,validateKnowledgeCatalog,selectKnowledgeCards,KNOWLEDGE_EDITORIAL_APPROVALS,RESEARCH_ADMISSION_HEADER,EMPTY_RESEARCH_ADMISSIONS,RESEARCH_ADMISSION_LEASE_MS,researchAdmissionHeader,readResearchAdmissionLease,researchKnowledgeVisible} from '../.build/src/iceo/knowledge.js';
import {selectInlineKnowledge} from '../.build/src/iceo/knowledge-stream.js';
import {knowledgeShareEligible} from '../.build/src/share/link.js';
import {resolveKnowledgeShare} from '../.build/src/share/knowledge-resolution.js';

const candidate={
 kind:'knowledge',id:'dlkt-research-oecd-social-connections',revision:1,category:'14000000',format:'useful',
 topic:{en:'Social connections',ro:'Relatii sociale',it:'Relazioni sociali'},
 source:{publisher:'OECD',url:'https://www.oecd.org/en/publications/social-connections-and-loneliness-in-oecd-countries_6df2d6a0-en.html'},
 copy:{
  en:{title:'Daily meetings with friends became less common.',explanation:'An OECD report published on 16 October 2025 compares survey data across 21 European OECD countries. Daily in-person meetings with friends fell from 21% of respondents in 2006 to 12% in 2022.',connection:'These are survey trends in the countries studied, not evidence that digital communication caused the decline.'},
  ro:{title:'Intalnirile zilnice cu prietenii au devenit mai rare.',explanation:'Un raport OECD publicat la 16 octombrie 2025 compara date din sondaje din 21 de tari europene OECD. Proportia respondentilor care se intalneau zilnic cu prietenii a scazut de la 21% in 2006 la 12% in 2022.',connection:'Datele descriu tendinte in tarile studiate, nu demonstreaza ca aceasta scadere a fost cauzata de comunicarea digitala.'},
  it:{title:'Gli incontri quotidiani con gli amici sono diventati meno frequenti.',explanation:'Un rapporto OCSE del 16 ottobre 2025 confronta i dati di indagini in 21 paesi europei OCSE. La quota di intervistati che incontravano amici ogni giorno è scesa dal 21% nel 2006 al 12% nel 2022.',connection:'Sono tendenze nei paesi studiati, non una prova che la comunicazione digitale abbia causato il calo.'}
 },
 reviewedAt:'2026-11-30T00:00:00.000Z',reviewBy:'2026-12-30T00:00:00.000Z'
};
const now=Date.parse('2026-12-01T00:00:00.000Z');
const pilotId='dlkt-research-eurostat-ai-education';
const legacyCards=KNOWLEDGE_CARDS.filter(card=>card.id!==pilotId);
const legacyApprovals=KNOWLEDGE_EDITORIAL_APPROVALS.filter(approval=>approval.id!==pilotId);
const sha=value=>createHash('sha256').update(value,'utf8').digest('hex');
test('an exact international research source can be validated without fabricated geography',()=>{
 assert.equal(safeKnowledgeSource(candidate.source.url),true);
 assert.equal(validKnowledgeCard(candidate),true);
 const rights=knowledgeRightsForCard(candidate);
 assert.ok(Object.isFrozen(rights));
 assert.equal(rights.licenseUrl,'https://creativecommons.org/licenses/by/4.0/');
 assert.equal(rights.policyUrl,'https://www.oecd.org/content/dam/oecd/en/publications/reports/2025/10/social-connections-and-loneliness-in-oecd-countries_d6404192/6df2d6a0-en.pdf');
 assert.ok(rights.credit.includes("This is an adaptation of an original work by the OECD. The opinions expressed and arguments employed in this adaptation should not be reported as representing the official views of the OECD or of its Member countries."));
 assert.ok(rights.credit.includes("In the event of any discrepancy between the original work and the translation, only the text of the original work should be considered valid."));
 assert.match(rights.credit,/10\.1787\/6df2d6a0-en/);
 assert.match(rights.credit,/Eurostat EU-SILC/);
});
test('research remains denied in the real catalogue and reader until independently approved',()=>{
 assert.throws(()=>validateKnowledgeCatalog([candidate]),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 assert.throws(()=>selectKnowledgeCards([candidate],'all',now,'research-lab'),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 for(const countryCode of [null,'RO','IT','FR']){
  assert.throws(()=>selectInlineKnowledge([candidate],{countryCode,cityId:null,timeZone:'UTC'},now,'research-lab'),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 }
 assert.equal(KNOWLEDGE_CARDS.some(c=>c.id===candidate.id),false);
 assert.equal(knowledgeShareEligible(candidate),false);
});
test('a report binding does not grant blanket publisher permission',()=>{
 for(const url of ['https://www.oecd.org/','https://www.oecd.org/en/publications/unreviewed.html',candidate.source.url+'?x=1',candidate.source.url+'#figure',candidate.source.url.replace('www.oecd.org','www.oecd.org.example')]){
  assert.equal(safeKnowledgeSource(url),false,url);
 }
 for(const changed of [
  {...candidate,id:'other-research'},
  {...candidate,source:{...candidate.source,publisher:'DLKT'}},
  {...candidate,source:KNOWLEDGE_CARDS[0].source},
  {...candidate,category:'04000000'},
  {...candidate,format:'elsewhere'},
  {...candidate,distribution:'cross-border'},
  {...candidate,geography:{countryCode:'RO',cityIds:[],label:{en:'Romania',ro:'Romania',it:'Romania'}}}
 ]){
  assert.equal(validKnowledgeCard(changed),false);
  assert.throws(()=>validateKnowledgeCatalog([changed]),/KNOWLEDGE_CARD_INVALID/);
 }
});
test('reviewing the source is not approval of any wording, translation or revision',async()=>{
 const payload=knowledgeEditorialPayload(candidate),digest=sha(payload);
 const synthetic={id:candidate.id,revision:candidate.revision,payload,digest};
 assert.equal(matchesKnowledgeEditorialApproval(candidate,synthetic),true);
 for(const language of ['en','ro','it']){
  const changed=structuredClone(candidate);changed.copy[language].explanation+=' Additional wording.';
  assert.equal(matchesKnowledgeEditorialApproval(changed,synthetic),false);
  assert.throws(()=>validateKnowledgeCatalog([changed]),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 }
 assert.equal(matchesKnowledgeEditorialApproval({...candidate,revision:2},synthetic),false);
 assert.equal(await resolveKnowledgeShare({id:candidate.id,revision:1,language:'en',digest},now),null);
 assert.throws(()=>validateKnowledgeCatalog([candidate]),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
});
test('existing catalogue and exact prior approval remain intact',()=>{
 assert.equal(KNOWLEDGE_CARDS.length,26);
 assert.equal(validateKnowledgeCatalog(KNOWLEDGE_CARDS).length,26);
 assert.deepEqual(legacyApprovals.map(a=>[a.id,a.revision,a.digest]),[['dlkt-elsewhere-nsw-fuelcheck',1,'d4c1df98ae87865402292c04c46811d60eee7ed3bde9583f1e16cd243611110e']]);
 for(const approval of KNOWLEDGE_EDITORIAL_APPROVALS){
  const card=KNOWLEDGE_CARDS.find(c=>c.id===approval.id);
  assert.ok(card);
  assert.equal(sha(knowledgeEditorialPayload(card)),approval.digest);
 }
});

 
// The second exact item is independently written factual reporting, not translated publisher copy.
// No image, map, logo, article text, production catalogue entry or approval is reused.
const eurostat={
 kind:'knowledge',id:'dlkt-research-eurostat-ai-education',revision:1,category:'13000000',format:'useful',
 topic:{en:'AI and education',ro:'AI si educatie',it:'IA e istruzione'},
 source:{publisher:'Eurostat',url:'https://ec.europa.eu/eurostat/web/products-eurostat-news/w/edn-20260210-1'},
 copy:{
  en:{title:'Young people in the EU report more AI use for education than for work.',explanation:'Eurostat published 2025 EU survey results on 10 February 2026. Among people aged 16–24, 39.3% reported using generative AI for formal education and 15.8% for work. For ages 16–74, the shares were 9.4% and 15.1%.',connection:'The age groups overlap and the survey covers the preceding three months. It does not measure frequency, learning gains or productivity.'},
  ro:{title:'Mai multi tineri din UE declara ca folosesc AI generativ pentru educatie decat pentru munca.',explanation:'Eurostat a publicat la 10 februarie 2026 rezultatele sondajului UE din 2025. Dintre persoanele de 16–24 de ani, 39,3% au declarat ca folosesc AI generativ pentru educatie formala si 15,8% pentru munca. Pentru varstele de 16–74 de ani, ponderile au fost 9,4% si 15,1%.',connection:'Grupele de varsta se suprapun, iar sondajul acopera cele trei luni precedente. Nu masoara frecventa utilizarii, rezultatele invatarii sau productivitatea.'},
  it:{title:'Nell’UE, più giovani dichiarano di usare l’IA generativa per lo studio che per il lavoro.',explanation:'Eurostat ha pubblicato il 10 febbraio 2026 i risultati dell’indagine UE del 2025. Tra le persone di 16–24 anni, il 39,3% ha dichiarato di usare l’IA generativa per l’istruzione formale e il 15,8% per il lavoro. Per la fascia 16–74 anni, le quote erano 9,4% e 15,1%.',connection:'Le fasce di età si sovrappongono e l’indagine riguarda i tre mesi precedenti. Non misura la frequenza d’uso, i risultati dell’apprendimento o la produttività.'}
 },
 reviewedAt:'2026-11-30T00:00:00.000Z',reviewBy:'2026-12-30T00:00:00.000Z'
};
test('Eurostat exact factual research binding preserves provenance without blanket publisher access',()=>{
 assert.equal(validKnowledgeCard(eurostat),true);
 assert.equal(safeKnowledgeSource(eurostat.source.url),true);
 const rights=knowledgeRightsForCard(eurostat);
 assert.ok(Object.isFrozen(rights));
 assert.equal(rights.policyUrl,'https://ec.europa.eu/eurostat/help/copyright-notice');
 assert.equal(rights.licenseUrl,'https://creativecommons.org/licenses/by/4.0/');
 assert.match(rights.credit,/isoc_ai_iaiu/);
 assert.match(rights.credit,/Eurostat is not responsible for this adaptation/);
 assert.match(rights.credit,/Independent DLKT summary/);
 for(const url of ['https://ec.europa.eu/','https://ec.europa.eu/eurostat/','https://ec.europa.eu/eurostat/web/unreviewed',eurostat.source.url+'?x=1',eurostat.source.url+'#figure',eurostat.source.url.replace('ec.europa.eu','ec.europa.eu.example')])assert.equal(safeKnowledgeSource(url),false,url);
 for(const altered of [
  {...eurostat,id:candidate.id},{...eurostat,id:'unreviewed-statistic'},
  {...eurostat,source:candidate.source},{...eurostat,category:'14000000'},
  {...eurostat,source:{...eurostat.source,publisher:'DLKT'}},
  {...eurostat,geography:{countryCode:'RO',cityIds:[],label:{en:'Romania',ro:'Romania',it:'Romania'}}}
 ])assert.equal(validKnowledgeCard(altered),false);
});
test('Eurostat item remains blocked in feed and standalone distribution until exact independent admission',async()=>{
 const payload=knowledgeEditorialPayload(eurostat),digest=sha(payload),decision={id:eurostat.id,revision:eurostat.revision,payload,digest};
 assert.equal(matchesKnowledgeEditorialApproval(eurostat,decision),true);
 for(const language of ['en','ro','it']){
  const altered=structuredClone(eurostat);altered.copy[language].connection+=' Extra claim.';
  assert.equal(matchesKnowledgeEditorialApproval(altered,decision),false);
 }
 assert.throws(()=>validateKnowledgeCatalog([eurostat]),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 assert.throws(()=>selectInlineKnowledge([eurostat],{countryCode:'RO',cityId:null,timeZone:'UTC'},now,'eurostat-lab'),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 assert.equal(knowledgeShareEligible(eurostat),false);
 assert.equal(await resolveKnowledgeShare({id:eurostat.id,revision:1,language:'en',digest},now),null);
 assert.notDeepEqual(KNOWLEDGE_CARDS.find(c=>c.id===eurostat.id),eurostat,'synthetic wording and dates never become the reviewed edition');
 assert.equal(KNOWLEDGE_CARDS.length,26);
});

// Offline source-only release rehearsal. Synthetic approval is confined to
// temporary modules in this test, never committed to the production registry.
// This tests artifact-level atomic withdrawal, not live alias/cache revocation.
test('source-only release rehearsal: exact admission and atomic withdrawal preserve the rest of the reader',async t=>{
 const root=mkdtempSync(join(tmpdir(),'dlkt-knowledge-release-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const compiled=new URL('../.build/src/iceo/',import.meta.url);
 const knowledge=readFileSync(new URL('knowledge.js',compiled),'utf8');
 const catalogue=readFileSync(new URL('knowledge-catalog.js',compiled),'utf8');
 const stream=readFileSync(new URL('knowledge-stream.js',compiled),'utf8');
 const replaceOnce=(text,anchor,replacement)=>{
  assert.equal(text.split(anchor).length,2,'compiled fixture anchor: '+anchor);
  return text.replace(anchor,replacement);
 };
 // Rehearse the historical 26-card baseline with the actual compiled runtime.
 // Only immutable input registries are replaced; all admission, API, reader
 // and withdrawal functions below remain the compiled candidate functions.
 const replaceRegistry=(text,start,end,values)=>{
  assert.equal(text.split(start).length,2,'single registry start');
  const from=text.indexOf(start)+start.length,to=text.indexOf(end,from);
  assert.ok(to>=from,'registry end');
  return text.slice(0,from)+'\n'+values+text.slice(to);
 };
 const baselineKnowledge=replaceRegistry(knowledge,'export const KNOWLEDGE_EDITORIAL_APPROVALS = Object.freeze([','\n]);',legacyApprovals.map(a=>' Object.freeze('+JSON.stringify(a)+'),').join('\n'));
 const baselineCatalogue=replaceRegistry(catalogue,'const reviewed = [','\n];',JSON.stringify(legacyCards).slice(1,-1));
 const taxonomy=replaceOnce(baselineKnowledge,"'./news-taxonomy.js'",JSON.stringify(new URL('news-taxonomy.js',compiled).href));
 const localCatalogue=replaceOnce(baselineCatalogue,"'./knowledge.js'","'./knowledge.mjs'");
 const localStream=replaceOnce(stream,"'./knowledge.js'","'./knowledge.mjs'");
 const payload=knowledgeEditorialPayload(eurostat);
 const decision={id:eurostat.id,revision:eurostat.revision,payload,digest:sha(payload)};
 const approvalAnchor='export const KNOWLEDGE_EDITORIAL_APPROVALS = Object.freeze([';
 const cardAnchor='const reviewed = [';
 async function isolated(name,{card=false,approval=false}={}){
  const dir=join(root,name);mkdirSync(dir);
  const files={
   'knowledge.mjs':approval?replaceOnce(taxonomy,approvalAnchor,approvalAnchor+'\n Object.freeze('+JSON.stringify(decision)+'),'):taxonomy,
   'knowledge-catalog.mjs':card?replaceOnce(localCatalogue,cardAnchor,cardAnchor+'\n '+JSON.stringify(eurostat)+','):localCatalogue,
   'knowledge-stream.mjs':localStream,
  };
  for(const [file,body] of Object.entries(files))writeFileSync(join(dir,file),body,{encoding:'utf8',flag:'wx',mode:0o600});
  const load=file=>import(pathToFileURL(join(dir,file)).href);
  const boundary=await load('knowledge.mjs'),reader=await load('knowledge-stream.mjs');
  return {boundary,reader,loadCatalogue:()=>load('knowledge-catalog.mjs'),dir};
 }
 const before=await isolated('before');
 const enabled=await isolated('enabled',{card:true,approval:true});
 const withdrawn=await isolated('withdrawn');
 const partial=await isolated('partial-withdrawal',{card:true});
 const read=async version=>(await version.loadCatalogue()).KNOWLEDGE_CARDS;
 const baseline=await read(before),active=await read(enabled),restored=await read(withdrawn);
 assert.equal(baseline.length,26);
 assert.deepEqual(baseline,legacyCards);
 assert.equal(active.length,27);
 assert.deepEqual(active.filter(c=>c.id!==eurostat.id),baseline);
 assert.deepEqual(restored,baseline);
 // Run the real compiled public handler against isolated release module
 // graphs. Replace only import locations and clock; no live service calls.
 let api=readFileSync(new URL('../.build/api/iceo.js',import.meta.url),'utf8');
 for(const [from,to] of [
  ["'../src/iceo/daily-cache.js'",JSON.stringify(new URL('daily-cache.js',compiled).href)],
  ["'../src/iceo/knowledge.js'","'./knowledge.mjs'"],
  ["'../src/iceo/knowledge-catalog.js'","'./knowledge-catalog.mjs'"],
  ['researchAdmissionHeader(KNOWLEDGE_CARDS, Date.now())','researchAdmissionHeader(KNOWLEDGE_CARDS, '+now+')']
 ])api=replaceOnce(api,from,to);
 async function apiFor(version){
  const file=join(version.dir,'iceo.mjs');writeFileSync(file,api,{encoding:'utf8',flag:'wx',mode:0o600});
  return (await import(pathToFileURL(file).href)).handleIceo;
 }
 const snapshot={mode:'fixture',state:'ready',generatedAt:'2026-12-01T00:00:00.000Z',cards:[],sources:[]};
 const request=async(handler,etag=null,method='GET')=>{
  const response={headers:{},statusCode:0,body:'',setHeader(key,value){this.headers[key]=value;},end(body=''){this.body=body;}};
  await handler({method,url:'/api/iceo',headers:etag===null?{}:{'if-none-match':etag}},response,async()=>snapshot);
  return response;
 };
 const beforeApi=await apiFor(before),enabledApi=await apiFor(enabled),withdrawnApi=await apiFor(withdrawn);
 const expected=enabled.boundary.researchAdmissionHeader(active,now);
 assert.notEqual(expected,'v1');
 const prior=await request(beforeApi),admitted=await request(enabledApi);
 assert.equal(prior.statusCode,200);assert.equal(prior.headers[RESEARCH_ADMISSION_HEADER],'v1');
 assert.equal(admitted.statusCode,200);assert.equal(admitted.headers[RESEARCH_ADMISSION_HEADER],expected);
 assert.equal(admitted.body,prior.body);
 assert.notEqual(admitted.headers.ETag,prior.headers.ETag);
 const unchanged=await request(enabledApi,admitted.headers.ETag);
 assert.equal(unchanged.statusCode,304);
 assert.equal(unchanged.headers[RESEARCH_ADMISSION_HEADER],expected);
 const removed=await request(withdrawnApi,admitted.headers.ETag);
 assert.equal(removed.headers[RESEARCH_ADMISSION_HEADER],'v1');
 assert.equal(removed.headers.ETag,prior.headers.ETag);
 assert.equal(removed.statusCode,200);
 const leaseBefore=enabled.boundary.readResearchAdmissionLease(admitted.headers[RESEARCH_ADMISSION_HEADER],null,1000,1500);
 const leaseAfter=enabled.boundary.readResearchAdmissionLease(removed.headers[RESEARCH_ADMISSION_HEADER],null,2000,2500);
 assert.ok(leaseBefore);
 assert.equal(enabled.boundary.researchKnowledgeVisible(active.find(c=>c.id===eurostat.id),leaseBefore,1500),true);
 assert.equal(leaseAfter,null);
 assert.deepEqual(active.filter(c=>enabled.boundary.researchKnowledgeVisible(c,leaseAfter,2500)),baseline,'old open module graph hides the withdrawn item and preserves legacy catalogue');
 const headResponse=await request(beforeApi,null,'HEAD');
 assert.equal(headResponse.statusCode,200);assert.equal(headResponse.body,'');
 assert.equal(headResponse.headers[RESEARCH_ADMISSION_HEADER],'v1');
 assert.deepEqual(enabled.boundary.KNOWLEDGE_EDITORIAL_APPROVALS.filter(a=>a.id!==eurostat.id),legacyApprovals);
 assert.deepEqual(withdrawn.boundary.KNOWLEDGE_EDITORIAL_APPROVALS,legacyApprovals);
 assert.equal(active.filter(c=>c.id===eurostat.id).length,1);
 assert.equal(enabled.boundary.matchesKnowledgeEditorialApproval(active.find(c=>c.id===eurostat.id),decision),true);
 await assert.rejects(partial.loadCatalogue(),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 assert.throws(()=>withdrawn.boundary.validateKnowledgeCatalog([eurostat]),/KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED/);
 const sortedIds=items=>items.map(item=>item.card.id).sort();
 for(const countryCode of [null,'RO','IT','FR']){
  const context={countryCode,cityId:null,timeZone:'UTC'};
  const a=before.reader.selectInlineKnowledge(baseline,context,now,'withdrawal-lab');
  const b=enabled.reader.selectInlineKnowledge(active,context,now,'withdrawal-lab');
  const c=withdrawn.reader.selectInlineKnowledge(restored,context,now,'withdrawal-lab');
  assert.equal(b.filter(i=>i.card.id===eurostat.id).length,1);
  assert.equal(b.find(i=>i.card.id===eurostat.id).scope,'global');
  assert.deepEqual(sortedIds(b.filter(i=>i.card.id!==eurostat.id)),sortedIds(a));
  assert.deepEqual(c,a);
  const news=Object.freeze(Array.from({length:330},(_,i)=>Object.freeze({key:'fixture-news-'+i})));
  for(const [reader,items] of [[enabled.reader,b],[withdrawn.reader,c]]){
   const mixed=reader.interleaveKnowledge(news,items);
   assert.deepEqual(mixed.filter(i=>i.kind==='news').map(i=>i.item),news);
   assert.equal(new Set(mixed.filter(i=>i.kind==='knowledge').map(i=>i.item.card.id)).size,mixed.filter(i=>i.kind==='knowledge').length);
  }
  assert.ok(enabled.reader.interleaveKnowledge(news,b).some(i=>i.kind==='knowledge'&&i.item.card.id===eurostat.id));
  assert.ok(!withdrawn.reader.interleaveKnowledge(news,c).some(i=>i.kind==='knowledge'&&i.item.card.id===eurostat.id));
 }
 const expiry=Date.parse(eurostat.reviewBy);
 assert.deepEqual(enabled.boundary.selectKnowledgeCards([eurostat],'all',expiry,'expiry'),[]);
 assert.equal(knowledgeShareEligible(eurostat),false);
 assert.equal(await resolveKnowledgeShare({id:eurostat.id,revision:eurostat.revision,digest:decision.digest,language:'en'},now),null);
 assert.deepEqual(legacyApprovals,withdrawn.boundary.KNOWLEDGE_EDITORIAL_APPROVALS);
});

test('research acknowledgement is exact-item, time-bounded and preserves legacy eligibility',()=>{
 const approval=card=>{const payload=knowledgeEditorialPayload(card);return {id:card.id,revision:card.revision,payload,digest:sha(payload)};};
 const euro=approval(eurostat),oecd=approval(candidate),both=[euro,oecd];
 const current=researchAdmissionHeader([eurostat,candidate],now,both);
 assert.equal(current,['v1',...[euro.digest,oecd.digest].sort()].join('.'));
 assert.equal(researchAdmissionHeader(legacyCards,now),EMPTY_RESEARCH_ADMISSIONS);
 assert.equal(researchAdmissionHeader([eurostat],now),EMPTY_RESEARCH_ADMISSIONS);
 assert.equal(researchAdmissionHeader([eurostat],now,[{...euro,payload:euro.payload+' '}]),EMPTY_RESEARCH_ADMISSIONS);
 assert.equal(researchAdmissionHeader([eurostat,eurostat],now,[euro]),EMPTY_RESEARCH_ADMISSIONS);
 assert.equal(researchAdmissionHeader([eurostat],Date.parse(eurostat.reviewBy),[euro]),EMPTY_RESEARCH_ADMISSIONS);
 assert.equal(researchAdmissionHeader([eurostat],Date.parse(eurostat.reviewedAt)-1,[euro]),EMPTY_RESEARCH_ADMISSIONS);
 const lease=readResearchAdmissionLease(current,'2',1000,1500);
 assert.ok(lease);assert.equal(lease.expiresAt,1000+RESEARCH_ADMISSION_LEASE_MS-2000);
 assert.equal(researchKnowledgeVisible(eurostat,lease,1500,both),true);
 assert.equal(researchKnowledgeVisible(candidate,lease,1500,both),true);
 assert.equal(researchKnowledgeVisible(eurostat,lease,1500),false);
 assert.equal(researchKnowledgeVisible(eurostat,lease,999,both),false);
 assert.equal(researchKnowledgeVisible(eurostat,lease,lease.expiresAt,both),false);
 assert.equal(researchKnowledgeVisible({...eurostat,revision:2},lease,1500,both),false);
 assert.equal(researchKnowledgeVisible({...KNOWLEDGE_CARDS[0],id:'dlkt-research-unreviewed'},lease,1500,both),false);
 const remaining=readResearchAdmissionLease(researchAdmissionHeader([candidate],now,both),null,2000,2100);
 assert.equal(researchKnowledgeVisible(eurostat,remaining,2100,both),false);
 assert.equal(researchKnowledgeVisible(candidate,remaining,2100,both),true);
 for(const raw of [null,'','v1','v2.'+euro.digest,'v1.'+euro.digest+'.'+euro.digest,'v1.'+euro.digest.toUpperCase(),'v1.'+'a'.repeat(64)+'.'+'0'.repeat(64),'v1.'+Array(33).fill(euro.digest).join('.')]){
  assert.equal(readResearchAdmissionLease(raw,null,1000,2000),null);
 }
 for(const age of ['11','-1','abc','1.5',' 2'])assert.equal(readResearchAdmissionLease(current,age,1000,2000),null);
 assert.equal(readResearchAdmissionLease(current,null,1000,61000),null);
 assert.equal(readResearchAdmissionLease(current,null,1000,999),null);
 assert.equal(readResearchAdmissionLease(current,null,NaN,2000),null);
 assert.ok(legacyCards.every(card=>researchKnowledgeVisible(card,null,2000)));
 assert.equal(KNOWLEDGE_CARDS.find(card=>card.id===pilotId),undefined,'withdrawn Eurostat is absent from the actual catalogue');
});
test('browser reuses the existing refresh, filters both lanes and clears a research lease on failure or page suspension',()=>{
 const js=readFileSync(new URL('../.build/src/iceo/browser.js',import.meta.url),'utf8');
 assert.equal((js.match(/fetch\('\/api\/iceo'/gu)??[]).length,1);
 assert.match(js,/readResearchAdmissionLease\(response\.headers\.get\(RESEARCH_ADMISSION_HEADER\)/u);
 assert.match(js,/response\.status === 304 && snapshot\) \{\s*acceptResearch\(response\)/u);
 assert.match(js,/const availableKnowledge = KNOWLEDGE_CARDS\.filter\(knowledgeVisible\)/u);
 assert.match(js,/const independentCatalog = availableKnowledge\.filter/u);
 assert.match(js,/!knowledgeVisible\(entry\.item\.card\) \|\| !isInlineKnowledgeCurrent/u);
 assert.match(js,/knowledgeDelay, researchDelay, following\.nextDelay/u);
 assert.match(js,/catch \(error\) \{\s*researchAdmission = null;\s*publicRefreshFailures/u);
 assert.match(js,/researchAdmission = null;\s*researchVisibilityGeneration\+\+;/u);
});
