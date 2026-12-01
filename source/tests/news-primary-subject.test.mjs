import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,createHmac} from 'node:crypto';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as publicReader from '../public/news-taxonomy.js';
import * as contextCompiled from '../.build/src/iceo/news-subject-context.js';
import * as contextPublic from '../public/news-subject-context.js';
import * as editorial from '../.build/src/iceo/editorial-categories.js';
import * as publicEditorial from '../public/editorial-categories.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {validArchiveCard} from '../.build/src/share/archive.js';
import {selectNewsStream} from '../.build/src/iceo/news-stream.js';
import {readingCard} from '../.build/src/iceo/reader.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {article,epoch,CorpusMemoryStore,CATEGORIES} from './fixtures/news-corpus.mjs';

const observation=JSON.parse(readFileSync(new URL('./evidence/primary-subject-observation-20261130.json',import.meta.url),'utf8'));
const apis=[compiled,publicReader],editorials=[editorial,publicEditorial];
const url='https://www.bbc.com/news/articles/controlled-primary-subject';
const minimal=(title,extra={})=>({title,sourceUrl:url,sourceIds:['news-unclassified'],topic:'other',...extra});
const expected=new Map([
 ['d0b5543c8ddc9260cfe5bc27','03000000'],['708c054a34ccdba3a9c56194','03000000'],
 ['a59b72bd258f47cee70e7c6e','03000000'],['f5cd0576d92d7db7d1ef79c5','02000000'],
 ['b2fa3017ed4fde072032c02a','01000000'],['d0f545b1c58eb161234e51b1','07000000'],
 ['3836900c2962765b680b72d7','01000000'],['ea2cf7aa074407192af4e258',null],
]);
const synthetic=[
 ['Medicii prezinta noul tratament de recuperare pentru pacientii raniti intr-un accident rutier','07000000'],
 ['Studiul clinic compara tratamentele care previn complicatiile dupa caderea pacientilor','07000000'],
 ['Inginerii lanseaza software de prevenire a coliziunilor pentru autobuzele scolare','13000000'],
 ['Regizorul explica filmarea scenei de accident auto din noul film','01000000'],
 ['Echipa de fotbal schimba lotul pentru finala dupa accidentarea atacantului in meci','15000000'],
 ['O tribuna s-a prabusit la stadion, iar spectatorii raniti au fost transportati la spital','03000000'],
 ['Procurorii au trimis in judecata soferul implicat in accidentul de autobuz','02000000'],
 ['Un autobuz care transporta elevi si profesori s-a rasturnat; mai multe persoane au fost ranite','03000000'],
 ['Scoala introduce in programa un curs despre siguranta in transportul cu autobuzul','05000000'],
 ['Profesorii intra in greva pentru salarii, iar cursurile sunt suspendate','09000000'],
 ['Reteaua de spitale raporteaza cresterea profitului trimestrial','04000000'],
 ['Spitalul introduce un tratament nou pentru pacientii cu diabet','07000000'],
 ['Meteorologii anunta ploi abundente pentru maine si avertizeaza asupra riscului de inundatii','17000000'],
 ['Inundatiile au distrus locuinte, iar echipele de salvare evacueaza oamenii','03000000'],
 ['Echipa de fotbal castiga finala dupa declaratia antrenorului „A fost un razboi”','15000000'],
 ['Doctors introduce rehabilitation for patients injured in a bus crash','07000000'],
 ['After a bus crash, doctors introduce rehabilitation for patients','07000000'],
 ['A film recreates a school bus crash','01000000'],
 ['A software system predicts bus collisions','13000000'],
 ['A bus carrying students crashes near a hospital','03000000'],
 ['Police investigate a football player','02000000'],
 ['Government approves legislation on medical treatment in hospitals','11000000'],
 ['Injured patients receive treatment after a bus crash','03000000'],
 ['Doctors treat patients after a bus crash','03000000'],
 ['A bus carrying students to exams crashes, killing 24','03000000'],
 ['A bus carrying patients for medical treatment crashes','03000000'],
 ['Despite accident-prevention measures, a bus crashes near a hospital','03000000'],
 ['A bus crashes during filming of a movie scene, injuring five crew members','03000000'],
 ['A bus did not crash into a hospital but collided with a car','03000000'],
 ['Police investigate the hospital treatment of a football player','02000000'],
 ['Doctors treat a police officer','07000000'],
 ['Government adopts new carbon emissions policy','11000000'],
];
for(const record of observation.cards)test('observed primary subject retains original source evidence: '+record.id,()=>{
 const before=JSON.stringify(record);
 assert.equal(validArchiveCard(record),true);
 assert.equal(createHash('sha256').update(JSON.stringify(cardContent(record))).digest('hex'),record.contentHash);
 for(const api of apis){
  assert.equal(api.newsCategory(record),expected.get(record.id),record.title);
  const explained=api.explainEvidenceSubject(record);
  assert.equal(explained.classification?.category??null,expected.get(record.id));
  assert.equal(explained.state,expected.get(record.id)===null?'insufficient':'resolved');
 }
 assert.equal(JSON.stringify(record),before);
});

test('reported action, participant, location, consequence and historical context have distinct subjects',()=>{
 for(const [title,category] of synthetic)for(const api of apis)
  assert.equal(api.newsCategory(minimal(title)),category,title);
});

test('context decisions are invariant under evidence ordering and duplicate same-subject rules',()=>{
 for(const api of [contextCompiled,contextPublic]){
  const crime={category:'02000000',role:'development',rule:'controlled-crime',clause:0};
  const health={category:'07000000',role:'context',rule:'controlled-consequence',clause:0};
  for(const rows of [[crime,health],[health,crime],[crime,crime,health]]){
   const decision=api.resolveSubjectEvidence(rows);assert.equal(decision.state,'resolved');assert.equal(decision.category,'02000000');
  }
  for(const rows of [[crime,{...health,role:'development'}],[{...health,role:'development'},crime]]){
   const decision=api.resolveSubjectEvidence(rows);assert.equal(decision.state,'ambiguous');assert.equal(decision.category,null);
  }
  assert.equal(api.resolveSubjectEvidence([health]).state,'insufficient');
 }
});

test('two independent primary developments cannot be decided by list order or stale hints',()=>{
 for(const title of ['A bus carrying students crashes. A hospital introduces treatment for patients',
 'Government approves legislation on medical treatment in hospitals and a bus crashes, killing students',
 'Government approves legislation on medical treatment in hospitals and a court sentences a driver']){
 for(const api of apis)for(const sourceIds of [['news-unclassified'],['news-health'],['news-education'],['news-sport']]){
  const record=minimal(title,{sourceIds,topic:'health'});
  assert.equal(api.explainEvidenceSubject(record).state,'ambiguous');
  assert.equal(api.classifyEvidenceCard(record),null);
 }
 for(const api of editorials){
  assert.equal(api.classifyNewsHeadline(title,url),null);
  const record=minimal(title,{sourceIds:['news-health'],topic:'health'});
  assert.equal(api.classifyEditorialCard(record),null);assert.equal(api.editorialInterestTopic(record),'other');
 }
 }
});

test('counterfactual query, slug, domain and discovery terms cannot change the primary development',()=>{
 const [observed]=observation.cards;
 for(const api of apis)for(const sourceUrl of [url,url+'-health-school-football',url+'?category=health','https://www.prosport.ro/actualitate/controlled-report'])
  for(const sourceIds of [['news-unclassified'],['news-health'],['news-education'],['news-sport']]){
   const controlled={...observed,sourceUrl,sourceIds};delete controlled.articleSubject;
   assert.equal(api.newsCategory(controlled),'03000000');
  }
});

test('a publisher desk is context while a supported new development can establish the primary subject',()=>{
 const title='A bus carrying students crashes near a hospital';
 for(const api of apis){
  for(const section of ['Education','Health','Sport']){
   const record=minimal(title,{articleSubject:{basis:'publisher-jsonld',articleUrl:url,sections:[section],keywords:[]}});
   assert.equal(api.newsCategory(record),'03000000');
   assert.equal(api.explainEvidenceSubject(record).reason,'reported-development');
  }
  assert.equal(api.newsCategory(minimal('An unexpected outcome',{articleSubject:{basis:'publisher-jsonld',articleUrl:url,sections:['Sport'],keywords:[]}})),'15000000');
  assert.equal(api.newsCategory(minimal(title,{articleSubject:{basis:'publisher-jsonld',articleUrl:url,sections:['Education','Health'],keywords:[]}})),null);
  assert.equal(api.newsCategory(minimal(title,{articleSubject:{basis:'publisher-jsonld',articleUrl:url+'-unrelated',sections:['Education','Health'],keywords:[]}})),'03000000');
 }
});

test('bound keyword plus narrative can identify a subject filed under a broader desk',()=>{
 const original=observation.cards.find(card=>card.id==='b2fa3017ed4fde072032c02a');
 for(const api of apis){
  assert.equal(api.explainEvidenceSubject(original).reason,'corroborated-subject');
  assert.equal(api.newsCategory(original),'01000000');
  const unrelated={...original,articleSubject:{...original.articleSubject,articleUrl:url}};
  assert.equal(api.newsCategory(unrelated),'13000000','unbound tags cannot corroborate a correction');
 }
});

test('negation, simulation and figurative software or market crashes do not become physical disasters',()=>{
 for(const api of apis)for(const title of ['A school bus did not crash near the hospital','A software system simulates bus crashes','Software crash prompts an urgent update','Bitcoin crash sparks investor concern'])
  assert.notEqual(api.newsCategory(minimal(title)),'03000000',title);
 for(const api of apis){
  assert.equal(api.newsCategory(minimal('A film recreates a bus crash')),'01000000');
  assert.equal(api.newsCategory(minimal('Doctors introduce a new treatment protocol after a bus crash')),'07000000');
 }
});

test('all17 category anchors, quotation guards and invalid-input boundaries remain available',()=>{
 for(const api of apis)for(const [category,title] of Object.entries(CATEGORIES).filter(([id])=>id!=='other')){
  assert.equal(api.newsCategory(minimal(title)),category,title);
  assert.equal(api.newsCategory(minimal('A participant said “'+title+'”')),null);
 }
 for(const api of apis)for(const sourceUrl of ['http://example.test/health/a','https://u:p@example.test/health/a','not a URL'])
  assert.equal(api.classifyEvidenceCard(minimal('A hospital introduces treatment',{sourceUrl,
   articleSubject:{basis:'publisher-jsonld',articleUrl:sourceUrl,sections:['Health'],keywords:[]}})),null);
});

test('shared contextual decisions repair old discovery hints without rewriting saved preferences or source records',()=>{
 for(const api of editorials)for(const [title,category] of [
  ['A bus carrying students crashes near a hospital','weather'],
  ['Doctors introduce a new treatment protocol after a bus crash','health'],
  ['Police investigate a football player','public-affairs'],
  ['A film recreates a school bus crash','culture'],
 ]){
  const record=minimal(title,{sourceIds:['news-education'],topic:'work-education'}),before=JSON.stringify(record);
  assert.equal(api.classifyNewsHeadline(title,url),category,title);
  assert.equal(api.classifyEditorialCard(record)?.category,category,title);
  assert.equal(api.editorialInterestTopic(record),api.EDITORIAL_CATEGORY_TOPICS[category],title);
  assert.equal(JSON.stringify(record),before);
 }
});

const NOW=Date.parse(observation.generatedAt),writer='test-only-primary-subject-key-123456789012345678901234567890';
const pageContext={language:'ro',cityId:null,filter:'all',cursor:null,period:'recent',sourceScope:'all'};
const response=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
function controlledEpoch(){
 const subjects=Object.keys(CATEGORIES),additional=Array.from({length:25},(_,index)=>article(4000+index,{now:NOW,language:'ro',category:subjects[index%subjects.length]}));
 return epoch([...observation.cards,...additional],[],{now:NOW,id:'1203',revision:1});
}

test('stream badges, filters and counts consume one canonical category with no source mutation',()=>{
 const views=observation.cards.map(card=>({...readingCard(card,NOW),reason:'Observed original',localMatch:false,grouping:'single'}));
 const before=JSON.stringify(observation),all=selectNewsStream({first:views,more:[]},[],NOW);
 assert.equal(all.total,observation.cards.length);
 assert.equal(Object.values(all.counts).reduce((a,b)=>a+b,0),all.total);
 for(const card of observation.cards){
  const category=expected.get(card.id),filter=category??'other';
  const selected=selectNewsStream({first:views,more:[]},[],NOW,filter);
  const item=selected.filtered.find(item=>item.view.card.id===card.id);
  assert.ok(item);assert.equal(item.category,category);assert.deepEqual(selected.counts,all.counts);
  assert.strictEqual(item.view.card,card);
 }
 assert.equal(JSON.stringify(observation),before);
});

test('two-page API and browser continuation preserve classifications, totals and immutable corpus digest',async()=>{
 const value=controlledEpoch(),before=JSON.stringify(value),store=new CorpusMemoryStore([value]);
 assert.equal(value.corpus.cards.length,33,'all eight originals and 25 constructed records enter the corpus');
 for(const original of observation.cards)assert.deepEqual(value.corpus.cards.find(card=>card.id===original.id),original);
 const service=new NewsPageService(store,writer,()=>NOW),calls=[];
 const first=await service.read(pageContext);assert.ok(first.nextCursor);assert.equal(first.items.length,20);
 assert.equal(first.articleTotal,33);
 const expectedCategory=card=>expected.has(card.id)?expected.get(card.id):Object.entries(CATEGORIES).find(([,title])=>card.title.startsWith(title+' '))?.[0];
 const second=await service.read({...pageContext,cursor:first.nextCursor});
 assert.equal(new Set([...first.items,...second.items].map(item=>item.key)).size,first.total);
 assert.equal(first.items.length+second.items.length,first.total);assert.equal(second.nextCursor,null);
 assert.equal(Object.values(first.counts).reduce((a,b)=>a+b,0),first.total);
 for(const item of [...first.items,...second.items]){
  const wanted=expectedCategory(item.card);assert.notEqual(wanted,undefined);assert.equal(item.category,wanted==='other'?null:wanted);
  assert.equal(item.category,compiled.newsCategory(item.card));
 }
 for(const category of Object.keys(CATEGORIES)){
  const page=await service.read({...pageContext,filter:category});
  assert.equal(page.filteredTotal,first.counts[category]);assert.deepEqual(page.counts,first.counts);
  assert.ok(page.items.every(item=>(item.category??'other')===category));
 }
 const model=new NewsContinuation(async(url,init)=>{
  calls.push({method:init.method,credentials:init.credentials});return response(await service.read(parseNewsPageRequest(url)));
 },()=>NOW);
 const {cursor:unused,...context}=pageContext;assert.equal(unused,null);
 await model.start(context);
 const initial=model.view();assert.equal(initial.error,null);assert.equal(initial.loading,false);assert.equal(initial.activeReceivedCount,20);assert.equal(initial.canContinue,true);
 // Use the documented continuation method, preserving one edition context.
 await model.next();
 const view=model.view();assert.equal(view.error,null);assert.equal(view.items.length,first.total);
 assert.equal(new Set(view.items.map(item=>item.key)).size,first.total);
 assert.ok(calls.every(call=>call.method==='GET'&&call.credentials==='omit'));
 assert.equal(calls.length,2);assert.equal(view.canContinue,false);assert.deepEqual(view.items.slice(0,20),initial.items);
 await model.next();assert.equal(calls.length,2,'exhausted continuation makes no third request');
 assert.equal(JSON.stringify(value),before);assert.equal(publicSnapshotDigest(value.corpus),value.digest);
});

for(const previousOrder of ['r11','r12'])test('signed '+previousOrder+' cursors expire before a changed primary-subject projection can mix offsets',async()=>{
 const value=controlledEpoch(),store=new CorpusMemoryStore([value]),service=new NewsPageService(store,writer,()=>NOW);
 const first=await service.read(pageContext),reads=store.reads.length;
 const key=createHmac('sha256',writer).update('dlkt-info/news-page/cursor-key/v1').digest();
 const base={version:'news-cursor-6',orderVersion:'iptc17-local-national-world-publisher-rounds-20261130-'+previousOrder,
  epoch:value.epoch,revision:value.revision,digest:value.digest,language:'ro',cityId:null,countryCode:null,filter:'all',
  after:20,startedAt:first.startedAt,expiresAt:first.expiresAt,period:'recent',sourceScope:'all',day:null,kind:'page',storyKey:null};
 const encoded=Buffer.from(JSON.stringify(base),'utf8').toString('base64url');
 const token=encoded+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+encoded).digest('base64url');
 await assert.rejects(service.read({...pageContext,cursor:token}),error=>error.code==='NEWS_EDITION_EXPIRED');
 assert.equal(store.reads.length,reads);
});


test('direct, local and evidence adapters apply the same URL-section conflict precedence',()=>{
 for(const api of apis)for(const title of ['A bus crashes','Engineers launch software']){
  const sourceUrl='https://example.test/business/technology/report',card=minimal(title,{sourceUrl});
  assert.equal(api.explainNewsSubject(title,sourceUrl).reason,'conflicting-sections');
  assert.equal(api.explainEvidenceSubject(card).reason,'conflicting-sections');
  assert.equal(api.classifyNewsSubject(title,sourceUrl),null);assert.equal(api.classifyEvidenceCard(card),null);
  assert.equal(api.classifyLocalCard({kind:'local-news',title,sourceUrl,news:{title,url:sourceUrl}}),null);
 }
});

test('removed clothing modifiers cannot restore stale sport hints without a quoted-title guard',()=>{
 for(const title of ['Two teenagers walk up a mountain in sports shoes','Doi adolescenti urca pe munte in pantofi sport']){
  const card=minimal(title,{sourceIds:['news-sport'],topic:'sport'}),before=JSON.stringify(card);
  for(const api of apis){assert.equal(api.classifyNewsSubject(title,url),null);assert.equal(api.classifyEvidenceCard(card),null);}
  for(const api of editorials){
   assert.equal(api.classifyNewsHeadline(title,url),null);assert.equal(api.classifyEditorialCard(card),null);
   assert.equal(api.editorialInterestTopic(card),'other');assert.ok(api.contradictedHeadlineHints(title).includes('sport'));
  }
  assert.equal(JSON.stringify(card),before);
 }
 for(const api of apis)assert.equal(api.newsCategory(minimal('Football team wins the match in sports shoes',{sourceIds:['news-sport'],topic:'sport'})),'15000000');
});

test('quoted incidents cannot return as a priority bonus through the separate editorial signal path',()=>{
 for(const api of editorials){
  assert.deepEqual(api.editorialHeadlineSignals('A participant said “Court rules and opens an investigation”','public-affairs'),[]);
  assert.equal(api.headlineDiscoveryPriority('A participant said “Court rules and opens an investigation”','public-affairs'),0);
  assert.ok(api.editorialHeadlineSignals('Police investigate a reported offence after “hospital” remarks','public-affairs').includes('investigation-or-regulatory-action'));
 }
});


test('active and directly attached passive representation retain one subject without masking a real later incident',()=>{
 for(const api of apis)for(const [title,category] of [
  ['Software simulates a school bus crash','13000000'],
  ['A school bus crash is simulated by software','13000000'],
  ['A film recreates a school bus crash','01000000'],
  ['A school bus crash is recreated in a film','01000000'],
  ['A school bus crash recreated in a film','01000000'],
  ['A bus crash prevented patients from reaching hospital','03000000'],
  ['A school bus crash was prevented by software','13000000'],
  ['Despite a simulated crash, a bus crashes near a hospital','03000000'],
  ['A bus crashes during filming of a movie scene, injuring five crew members','03000000'],
 ])assert.equal(api.newsCategory(minimal(title)),category,title);
 for(const api of apis)assert.notEqual(api.newsCategory(minimal('Accident-prevention measures for school buses')),'03000000');
 for(const api of editorials){
  assert.equal(api.classifyNewsHeadline('Software simulates a school bus crash',url),'technology');
  assert.equal(api.classifyNewsHeadline('A school bus crash is simulated by software',url),'technology');
  assert.equal(api.classifyNewsHeadline('A film recreates a school bus crash',url),'culture');
  assert.equal(api.classifyNewsHeadline('A school bus crash is recreated in a film',url),'culture');
 }
});

const relationObservation=JSON.parse(readFileSync(new URL('./evidence/primary-subject-relations-observation-20261130.json',import.meta.url),'utf8'));
const relationExpected=new Map([
 ['a7c17baaa2ecacb16b6282e6',{category:'12000000',old:'07000000',legacy:'culture'}],
 ['fcb6098c2a11ecfd09f65b41',{category:'04000000',old:'03000000',legacy:'business'}],
]);
for(const record of relationObservation.cards)test('observed predicate-object subject preserves original evidence: '+record.id,()=>{
 const before=JSON.stringify(record),wanted=relationExpected.get(record.id);
 assert.ok(wanted);assert.equal(validArchiveCard(record),true);
 assert.equal(createHash('sha256').update(JSON.stringify(cardContent(record))).digest('hex'),record.contentHash);
 for(const api of apis){
  assert.equal(api.newsCategory(record),wanted.category,record.title);
  assert.equal(api.explainEvidenceSubject(record).state,'resolved');
  assert.equal(api.explainEvidenceSubject(record).reason,'reported-development');
 }
 for(const api of editorials){
  assert.equal(api.classifyEditorialCard(record)?.category,wanted.legacy);
  assert.equal(api.editorialInterestTopic(record),api.EDITORIAL_CATEGORY_TOPICS[wanted.legacy]);
 }
 assert.equal(JSON.stringify(record),before);
});

const relationControls=[
 ['A young woman who died of cancer could become the first Gen Z saint','12000000'],
 ['Biserica a respins canonizarea Mariei, care murise de cancer','12000000'],
 ['Medicii prezinta un tratament nou pentru cancerul de care a suferit viitoarea sfanta','07000000'],
 ['Spitalul Sfanta Maria introduce un tratament nou pentru cancer','07000000'],
 ['Un film recreeaza procesul de canonizare a unei sfinte','01000000'],
 ['A film depicts a girl who becomes a saint','01000000'],
 ['A woman is canonized in a film released today','01000000'],
 ['A woman becomes a saint in a film released today','01000000'],
 ['Biserica analizeaza canonizarea Mariei, iar spitalul introduce un tratament nou pentru cancer',null],
 ['Spitalul introduce un tratament nou pentru cancer, iar biserica analizeaza canonizarea Mariei',null],
 ['A woman becomes a saint. Doctors introduce a new cancer treatment',null],
 ['An insurer proposes a new wildfire insurance plan for California','04000000'],
 ['No wildfire occurred. An insurer introduces a new wildfire insurance plan','04000000'],
 ['A wildfire destroys homes after an insurer announced a new insurance plan','03000000'],
 ['Parliament approves a bill regulating wildfire insurance','11000000'],
 ['Government approves legislation on wildfire insurance','11000000'],
 ['A wildfire destroys homes and an insurer introduces a new insurance plan',null],
 ['An insurer introduces a new insurance plan and a wildfire destroys homes',null],
];
for(const [title,wanted] of relationControls)test('status, insurance, biography and hazard roles: '+title,()=>{
 for(const api of apis)for(const sourceIds of [['news-unclassified'],['news-health'],['news-weather']]){
  const record=minimal(title,{sourceIds,topic:'health'}),before=JSON.stringify(record);
  assert.equal(api.newsCategory(record),wanted,title);
  assert.equal(api.explainEvidenceSubject(record).state,wanted===null?'ambiguous':'resolved',title);
  assert.equal(JSON.stringify(record),before);
 }
});

test('new observed relations agree across public badges, API filters and counts without changing corpus evidence',async()=>{
 const now=Date.parse(relationObservation.generatedAt);
 const value=epoch(relationObservation.cards,[],{now,id:'1204',revision:1}),before=JSON.stringify(value);
 const service=new NewsPageService(new CorpusMemoryStore([value]),writer,()=>now),page=await service.read(pageContext);
 assert.equal(page.articleTotal,2);assert.equal(page.total,2);assert.equal(page.nextCursor,null);
 assert.equal(Object.values(page.counts).reduce((sum,count)=>sum+count,0),2);
 const views=relationObservation.cards.map(card=>({...readingCard(card,now),reason:'Observed original',localMatch:false,grouping:'single'}));
 const stream=selectNewsStream({first:views,more:[]},[],now);assert.deepEqual(stream.counts,page.counts);
 for(const record of relationObservation.cards){
  const wanted=relationExpected.get(record.id);assert.ok(wanted);
  assert.deepEqual(value.corpus.cards.find(card=>card.id===record.id),record);
  assert.equal(page.items.find(item=>item.card.id===record.id)?.category,wanted.category);
  const selected=await service.read({...pageContext,filter:wanted.category});
  assert.equal(selected.filteredTotal,1);assert.equal(selected.items.length,1);
  assert.equal(selected.items[0].card.id,record.id);assert.deepEqual(selected.counts,page.counts);
  const selectedStream=selectNewsStream({first:views,more:[]},[],now,wanted.category);
  assert.equal(selectedStream.filtered.length,1);assert.equal(selectedStream.filtered[0].view.card.id,record.id);
  const old=await service.read({...pageContext,filter:wanted.old});
  assert.equal(old.filteredTotal,0);assert.equal(old.items.length,0);
  assert.equal(selectNewsStream({first:views,more:[]},[],now,wanted.old).filtered.length,0);
 }
 assert.equal(JSON.stringify(value),before);assert.equal(publicSnapshotDigest(value.corpus),value.digest);
});

test('Saint in a renamed hospital is an institution name rather than a religious status change',()=>{
 const title="A hospital becomes Saint Mary's Hospital after a merger";
 for(const api of [contextCompiled,contextPublic])assert.equal(api.analyzeSubjectContext(title).state,'insufficient');
 for(const api of apis)assert.notEqual(api.newsCategory(minimal(title)),'12000000');
});


const leadershipAiObservation=JSON.parse(readFileSync(new URL('./evidence/leadership-ai-subject-observation-20261201.json',import.meta.url),'utf8'));
const leadershipAiExpected=new Map([
 ['3f60accb7eed564f73ed3553',{category:'13000000',reason:'corroborated-subject',legacy:'technology'}],
 ['424416928491dace090dd63f',{category:'13000000',reason:'headline',legacy:'technology'}],
 ['31e7b3fff4dd71a375509494',{category:'11000000',reason:'reported-development',legacy:'public-affairs'}],
]);
for(const record of leadershipAiObservation.cards)test('observed leadership or AI subject preserves original evidence: '+record.id,()=>{
 const wanted=leadershipAiExpected.get(record.id),before=JSON.stringify(record);assert.ok(wanted);
 assert.equal(validArchiveCard(record),true);
 assert.equal(createHash('sha256').update(JSON.stringify(cardContent(record))).digest('hex'),record.contentHash);
 for(const api of apis){
  const decision=api.explainEvidenceSubject(record);
  assert.equal(decision.classification?.category,wanted.category,record.title);
  assert.equal(decision.reason,wanted.reason,record.title);
  assert.equal(api.newsCategory(record),wanted.category);
 }
 for(const api of editorials){
  assert.equal(api.classifyNewsHeadline(record.title,record.sourceUrl),wanted.legacy,record.title);
  assert.equal(api.editorialInterestTopic(record),wanted.legacy,record.title);
 }
 assert.equal(JSON.stringify(record),before);
});

test('public leadership selection describes politics while actual institutional recruitment remains employment',()=>{
 const political=[
  'Two women race for top UN job: What is their record?',
  'Two candidates compete to become the next UN secretary-general',
  'Candidates campaign for the top NATO post',
  'Parliament appoints a new prime minister',
  'Delegates elect the next UN chief',
  'Candidatii concureaza pentru functia de secretar general al ONU',
  'O candidata intra in cursa pentru postul de primar',
 ];
 const employment=[
  'UN job vacancies for interpreters and engineers',
  'The United Nations recruits staff for new jobs',
  'Candidates compete for a job at a software company',
  'Engineers apply for jobs at a software company',
  'O institutie anunta posturi vacante pentru angajari',
  'Primaria publica noi posturi vacante pentru ingineri',
  'O companie software ofera locuri de munca',
 ];
 for(const api of apis){
  for(const title of political)assert.equal(api.newsCategory(minimal(title,{sourceIds:['news-work'],topic:'work-education'})),'11000000',title);
  for(const title of employment)assert.equal(api.newsCategory(minimal(title)),'09000000',title);
 }
 for(const api of editorials){
  for(const title of political)assert.equal(api.classifyNewsHeadline(title,url),'public-affairs',title);
  for(const title of employment)assert.equal(api.classifyNewsHeadline(title,url),'work',title);
 }
});

test('AI concept corroboration uses bound technical metadata and explicit objects without overruling financial developments',()=>{
 const bound=(title,sections=['Business'],keywords=['artificial intelligence'])=>minimal(title,{
  articleSubject:{basis:'publisher-jsonld',articleUrl:url,sections,keywords},
 });
 for(const api of apis){
  for(const title of [
   'A new AI model becomes available',
   'The AI assistant gains a new capability',
   'New AI tools are available to developers',
   'An artificial intelligence system gains new capabilities',
   'Software discusses artificial-intelligence tools',
   'Software discusses a new AI-model',
  ]){
   const record=bound(title),before=JSON.stringify(record),decision=api.explainEvidenceSubject(record);
   assert.equal(decision.classification?.category,'13000000',title);
   assert.equal(decision.reason,'corroborated-subject',title);
   assert.equal(JSON.stringify(record),before);
  }
  for(const title of [
   'An AI model maker reports quarterly earnings',
   'Revenue rises at an artificial intelligence company',
   'A software company reports annual financial results',
  ])for(const sections of [['Business'],[],['Technology']]){
   assert.equal(api.newsCategory(bound(title,sections)),'04000000',title+' / '+JSON.stringify(sections));
  }
  for(const title of [
   'Ai o veste noua despre companie',
   'Ai modelul formularului pentru inscriere',
   'A participant said “AI model”',
   'AI “unrelated words” model becomes available',
  ]){
   const decision=api.explainEvidenceSubject(bound(title));
   assert.equal(decision.classification?.category,'04000000',title);
   assert.equal(decision.reason,'publisher-metadata',title);
  }
  for(const [title,keyword] of [
   ['Software discusses artificial “unrelated words” intelligence','artificial intelligence'],
   ['Software discusses machine “unrelated words” learning','machine learning'],
   ['Software discusses artificial. Intelligence is another topic','artificial intelligence'],
   ['Software discusses artificial． Intelligence is another topic','artificial intelligence'],
   ['Software discusses artificial！ Intelligence is another topic','artificial intelligence'],
   ['Software discusses artificial？ Intelligence is another topic','artificial intelligence'],
   ['Software discusses artificial； Intelligence is another topic','artificial intelligence'],
   ['Software discusses AI． Model design is another topic','artificial intelligence'],
   ["Software discusses artificial。 Intelligence is another topic",'artificial intelligence'],
   ["Software discusses artificial｡ Intelligence is another topic",'artificial intelligence'],
   ["Software discusses artificial؟ Intelligence is another topic",'artificial intelligence'],
   ["Software discusses artificial؛ Intelligence is another topic",'artificial intelligence'],
   ["Software discusses artificial। Intelligence is another topic",'artificial intelligence'],
   ["Software discusses artificial, intelligence is another topic",'artificial intelligence'],
   ["Software discusses artificial: intelligence is another topic",'artificial intelligence'],
  ]){
   const decision=api.explainEvidenceSubject(bound(title,['Business'],[keyword]));
   assert.equal(decision.classification?.category,'04000000',title);
   assert.equal(decision.reason,'publisher-metadata',title);
  }
  for(const keyword of ['science, technology','science; technology','science | technology']){
   const decision=api.explainEvidenceSubject(bound('Software discusses science, technology and research',['Business'],[keyword]));
   assert.equal(decision.classification?.category,'13000000',keyword);
   assert.equal(decision.reason,'corroborated-subject',keyword);
  }
  const canonical=api.explainEvidenceSubject(bound(
   'Hollywood discusses arts, culture, entertainment and media',
   ['Business'],['arts, culture, entertainment and media'],
  ));
  assert.equal(canonical.classification?.category,'01000000');
  assert.equal(canonical.reason,'corroborated-subject','complete canonical labels keep their original mapping');
  for(const [title,keyword] of [
   ['Software discusses science','science, technology'],
   ['Software discusses science; someone says “technology”','science, technology'],
   ['Software discusses artificial, intelligence is another topic','artificial, intelligence'],
  ]){
   const decision=api.explainEvidenceSubject(bound(title,['Business'],[keyword]));
   assert.equal(decision.classification?.category,'04000000',title);
   assert.equal(decision.reason,'publisher-metadata',title);
  }
  const unrelated=bound('A new announcement',[],['artificial intelligence']);
  unrelated.articleSubject.articleUrl=url+'-different';
  assert.equal(api.classifyEvidenceCard(unrelated),null,'unbound tags cannot supply a subject');
  const conflicted=bound('A new AI model becomes available',['Business','Technology']);
  assert.equal(api.explainEvidenceSubject(conflicted).reason,'conflicting-sections');
  assert.equal(api.classifyEvidenceCard(conflicted),null);
 }
});

test('political leadership in quotations or fiction is not an independently reported political development',()=>{
 for(const api of apis){
  const quoted=minimal('A participant said “Two candidates race for top UN job”');
  assert.equal(api.classifyEvidenceCard(quoted),null);
  assert.equal(api.classifyEvidenceCard(minimal('Un participant spune „Primaria publica posturi vacante”')),null);
  assert.equal(api.newsCategory(minimal('A film depicts candidates who race for top UN job')),'01000000');
  for(const title of [
   'Candidates race for top UN job; workers strike over salary cuts',
   'Candidates race for top UN job and a company reports quarterly earnings',
   'Candidates race for top UN job and a company reports revenue',
   'Candidates race for top UN job and company profits rise',
  ]){
   assert.equal(api.explainEvidenceSubject(minimal(title)).state,'ambiguous',title);
   assert.equal(api.classifyEvidenceCard(minimal(title)),null,title);
  }
 }
});

test('retained leadership and AI originals have matching page, stream, badge, count and filter projections',async()=>{
 const now=Date.parse(leadershipAiObservation.generatedAt);
 const value=epoch(leadershipAiObservation.cards,[],{now,id:'1205',revision:1}),before=JSON.stringify(value);
 const service=new NewsPageService(new CorpusMemoryStore([value]),writer,()=>now);
 const page=await service.read(pageContext);
 assert.equal(page.articleTotal,3);assert.equal(page.total,3);assert.equal(page.nextCursor,null);
 const views=leadershipAiObservation.cards.map(card=>({...readingCard(card,now),reason:'Observed original',localMatch:false,grouping:'single'}));
 const stream=selectNewsStream({first:views,more:[]},[],now);
 assert.deepEqual(stream.counts,page.counts);
 assert.equal(page.counts['13000000'],2);assert.equal(page.counts['11000000'],1);
 assert.equal(Object.values(page.counts).reduce((sum,count)=>sum+count,0),3);
 for(const [category,ids] of [
  ['13000000',['3f60accb7eed564f73ed3553','424416928491dace090dd63f']],
  ['11000000',['31e7b3fff4dd71a375509494']],
  ['04000000',[]],['09000000',[]],
 ]){
  const selected=await service.read({...pageContext,filter:category});
  assert.equal(selected.filteredTotal,ids.length);
  assert.deepEqual(selected.items.map(item=>item.card.id).sort(),[...ids].sort());
  const visible=selectNewsStream({first:views,more:[]},[],now,category);
  assert.deepEqual(visible.filtered.map(item=>item.view.card.id).sort(),[...ids].sort());
  assert.deepEqual(selected.counts,page.counts);
 }
 for(const record of leadershipAiObservation.cards){
  assert.equal(page.items.find(item=>item.card.id===record.id)?.category,leadershipAiExpected.get(record.id).category);
  assert.deepEqual(value.corpus.cards.find(card=>card.id===record.id),record);
 }
 assert.equal(JSON.stringify(value),before);assert.equal(publicSnapshotDigest(value.corpus),value.digest);
});
