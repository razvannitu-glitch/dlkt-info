import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as reader from '../public/news-taxonomy.js';
import {validArchiveCard} from '../.build/src/share/archive.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {validNewsCorpusEpoch} from '../.build/src/iceo/news-corpus-store.js';
import {publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {article,epoch,hash,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
const {card,snapshotGeneratedAt}=JSON.parse(readFileSync(new URL('./evidence/stirile-protv-robbery-subject-20261218.json',import.meta.url),'utf8'));
const now=Date.parse(snapshotGeneratedAt),url='https://www.dw.com/en/controlled-article/a-12345678';
const crime='02000000';
const cases=[
 ['Un nepalez și un indian, jefuiți prin „metoda Maradona”, în București. Cum au fost lăsați fără bani',crime],
 ['Doi bărbați, jefuiți în Craiova',crime],['O turistă a fost jefuită în Cluj-Napoca',crime],
 ['Doi bărbați jefuiți în Craiova',crime],['Turist jefuit în București',crime],
 ['Hoții au jefuit magazinul',crime],['Jaf în București',crime],['Tâlhărie în București',crime],
 ['Two tourists were robbed in Edinburgh',crime],['Two tourists robbed in Edinburgh',crime],
 ['Tourists from Edinburgh robbed abroad',crime],
 ['Thieves robbed a shop',crime],['Robbery in London',crime],['A robbery occurred downtown',crime],
 ['Police investigate the robbery',crime],['Un turist nu a fost jefuit în București',null],
 ['Doi turiști ar fi fost jefuiți în București',null],['Doi turiști, jefuiți în București?',null],
 ['Un turist ar fi putut fi jefuit în București',null],['Police prevented a person from being robbed',null],
 ['Simulare de jaf în București',null],['Jaf dejucat în București',null],
 ['Un turist a fost jefuit în noul film',null],['Film despre un jaf în București',null],
 ['Risc de jaf în București',null],['Posibil jaf în București',null],
 ['Two tourists were not robbed in Edinburgh',null],['Two tourists might have been robbed in Edinburgh',null],
 ['Robbery in London?',null],['Possible robbery in London',null],['Robbery prevention training',null],
 ['A robbery was simulated',null],['Two tourists were robbed in a film',null],
 ['A team was robbed of victory',null],['Echipa a fost jefuită de victorie',null],
 ['The home team was robbed of points',null],['The striker was robbed of a certain goal',null],
 ['The team was robbed of 3 points',null],['Un turist riscă să fie jefuit',null],
 ['The team was robbed of the championship',null],['A man was robbed of his dignity',null],
 ['Un turist, jefuit de taxe',null],['Robbery in London may have occurred',null],
 ['No evidence of robbery in town',null],['Nu există dovezi de jaf în București',null],
 ['A family robbed of their savings',crime],['A tourist was robbed of $1000',crime],
 ['Un turist a fost jefuit de doi indivizi',crime],['Jaf în București, potrivit poliției',crime],
 ['Concert opens in Bucharest', '01000000'],['Software engineers launch a new tool','13000000'],
 ['Thieves robbed a shop and football team wins championship',null],
];
for(const [title,expected] of cases)test('robbery subject: '+title,()=>{
 for(const api of [compiled,reader])assert.equal(api.classifyNewsSubject(title,url)?.category??null,expected,JSON.stringify(api.explainNewsSubject(title,url)));
});
test('crime does not crowd out independent technical or creative evidence',()=>{
 for(const api of [compiled,reader]){
  assert.equal(api.classifyNewsSubject('Software engineers develop systems to prevent robbery',url)?.category,'13000000');
  assert.equal(api.classifyNewsSubject('Film premieres about a robbery',url)?.category,'01000000');
  const mixed=api.explainNewsSubject('Thieves robbed a shop and football team wins championship',url);
  assert.equal(mixed.state,'ambiguous');
  assert.ok(mixed.evidence.some(e=>e.category===crime&&e.role==='development'));
  assert.ok(mixed.evidence.some(e=>e.category==='15000000'&&e.role==='development'));
 }
});
test('the exact observed persisted original becomes crime and justice without rewriting identity, text or content hash',()=>{
 const original=JSON.stringify(card);
 assert.equal(card.id,'0f3835218b9cd96f3afe4112');assert.equal(card.topic,'other');
 assert.deepEqual(card.sourceIds,['news-unclassified']);assert.equal(validArchiveCard(card),true);
 assert.equal(hash(cardContent(card)),card.contentHash);
 for(const api of [compiled,reader]){
  const result=api.explainEvidenceSubject(card);
  assert.equal(result.classification?.category,crime);assert.equal(result.reason,'reported-development');
  assert.equal(api.newsCategoryLabel(crime,'ro'),'Justitie');
  assert.ok(result.evidence.some(e=>e.rule==='robbery-occurrence'&&e.role==='development'));
  assert.equal(JSON.stringify(card),original);
 }
});
test('an existing corpus projects the corrected category consistently on All, Crime and Other pages and the real continuation',async()=>{
 const other=article(95503,{now,category:'other'}),stored=epoch([structuredClone(card),other],[],{now}),before=JSON.stringify(stored),digest=stored.digest;
 assert.equal(validNewsCorpusEpoch(stored,now),true);
 const store=new CorpusMemoryStore([stored]),service=new NewsPageService(store,'test-only-robbery-category-fixture-key-012345678901234567890123456789012345',()=>now);
 const query={language:'ro',cityId:null,filter:'all',cursor:null,period:'recent',sourceScope:'all'};
 const all=await service.read(query),crimePage=await service.read({...query,filter:crime}),otherPage=await service.read({...query,filter:'other'});
 assert.equal(all.counts[crime],1);assert.equal(all.counts.other,1);
 assert.deepEqual(all.items.find(item=>item.card.id===card.id)?.card,card);
 assert.equal(all.items.find(item=>item.card.id===card.id)?.category,crime);
 assert.deepEqual(crimePage.items.map(item=>item.card.id),[card.id]);assert.deepEqual(otherPage.items.map(item=>item.card.id),[other.id]);
 assert.equal(JSON.stringify(stored),before);assert.equal(publicSnapshotDigest(stored.corpus),digest);
 const continuation=new NewsContinuation(async(input)=>new Response(JSON.stringify(await service.read(parseNewsPageRequest(input))),{headers:{'content-type':'application/json'}}),()=>now);
 const {cursor,...context}=query;
 for(const filter of ['all',crime,'other']){
  await continuation.start({...context,filter});assert.equal(continuation.view().error,null);
  assert.equal(continuation.view().items.some(item=>item.card.id===card.id&&item.category===crime),filter!=='other');
 }
});
