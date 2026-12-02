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
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const observation=JSON.parse(readFileSync(new URL('./evidence/billboard-judicial-subject-20261202.json',import.meta.url),'utf8'));
const original=observation.cards[0],apis=[compiled,publicReader],contexts=[contextCompiled,contextPublic],editorials=[editorial,publicEditorial];
const url='https://www.bbc.com/news/articles/controlled-custody-decision';
const minimal=title=>({title,sourceUrl:url,sourceIds:['news-unclassified'],topic:'other'});
const NOW=Date.parse(observation.generatedAt),writer='test-only-custody-subject-key-123456789012345678901234567890';
const pageContext={language:'en',cityId:null,filter:'all',cursor:null,period:'recent',sourceScope:'all'};

test('observed Billboard custody decision keeps its exact original evidence while business hints are corrected',()=>{
 const before=JSON.stringify(original);
 assert.equal(validArchiveCard(original),true);
 assert.equal(createHash('sha256').update(JSON.stringify(cardContent(original))).digest('hex'),original.contentHash);
 for(const api of apis){
  assert.equal(api.newsCategory(original),'02000000');
  assert.equal(api.explainEvidenceSubject(original).reason,'reported-development');
  assert.equal(api.classifyNewsSubject(original.title,original.sourceUrl)?.category,'02000000');
 }
 for(const api of editorials){
  assert.equal(api.classifyNewsHeadline(original.title,original.sourceUrl),'public-affairs');
  assert.equal(api.classifyEditorialCard(original)?.category,'public-affairs');
 }
 for(const api of contexts)assert.ok(api.analyzeSubjectContext(original.title).evidence.some(item=>item.rule==='custody-release-decision'&&item.role==='development'));
 assert.equal(JSON.stringify(original),before);
});

test('express custody-release decisions identify the legal action without requiring an institutional actor',()=>{
 for(const title of [
  'Defendant approved for conditional prison release if future earnings secure the bond',
  'Singer denied early release from prison',
  'Prisoner granted temporary jail release',
  'Football player approved for release from jail',
  'Defendant refused conditional release from prison',
  'Court rejects early prison release',
 ])for(const api of apis)assert.equal(api.newsCategory(minimal(title)),'02000000',title);
 for(const sourceUrl of [url,'https://www.billboard.com/pro/controlled-report','https://www.prosport.ro/actualitate/controlled-report'])
  for(const sourceIds of [['news-business'],['news-sport'],['news-culture']])for(const api of apis)
   assert.equal(api.newsCategory({...original,sourceUrl,sourceIds}),'02000000');
});

test('financial developments retain custody history as context; independent developments stay ambiguous',()=>{
 for(const api of apis){
  for(const title of [
   'Music earnings rise after rapper is approved for jail release',
   'Bail bond insurer reports quarterly earnings after a prisoner is approved for release',
   'Government bond earnings rise after quarterly results',
  ])assert.equal(api.newsCategory(minimal(title)),'04000000',title);
  const title='Rapper approved for jail release and record label reports increased earnings';
  assert.equal(api.explainNewsSubject(title,url).state,'ambiguous');
  assert.equal(api.newsCategory({...minimal(title),sourceIds:['news-business'],topic:'business'}),null);
 }
 for(const api of editorials)assert.equal(api.classifyNewsHeadline('Rapper approved for jail release and record label reports increased earnings',url),null);
});

test('fiction attached to the actor and ordinary release or sporting metaphors do not become real custody decisions',()=>{
 for(const api of apis){
  assert.equal(api.newsCategory(minimal('Film depicts a musician approved for jail release')),'01000000');
  for(const title of ['A fictional character is approved for jail release','A fictional prisoner was denied early prison release',
   'Music label announces a new release','A participant said “Singer denied early release from prison”'])
   assert.notEqual(api.newsCategory(minimal(title)),'02000000',title);
  assert.equal(api.newsCategory(minimal('Striker escapes football jail as team wins derby')),'15000000');
  assert.equal(api.newsCategory(minimal('A fictional character is approved for jail release and a real defendant is denied early release from prison')),'02000000');
  assert.equal(api.newsCategory(minimal('Film depicts a musician approved for jail release. A real defendant is denied early release from prison')),null,'independent real judicial and creative developments stay ambiguous');
 }
 for(const api of contexts){
  const value=api.analyzeSubjectContext('A fictional character is approved for jail release');
  assert.equal(value.state,'insufficient');
  assert.ok(value.evidence.length>0&&value.evidence.every(item=>item.role==='context'));
 }
});

test('the original custody decision has one shared page, stream, count and category-filter projection',async()=>{
 const value=epoch([original],[],{now:NOW,id:'1206',revision:1}),before=JSON.stringify(value);
 const service=new NewsPageService(new CorpusMemoryStore([value]),writer,()=>NOW);
 const page=await service.read(pageContext);
 const view={...readingCard(original,NOW),reason:'Observed original',localMatch:false,grouping:'single'};
 const stream=selectNewsStream({first:[view],more:[]},[],NOW);
 assert.equal(page.total,1);assert.equal(page.items[0].category,'02000000');assert.equal(page.counts['02000000'],1);assert.equal(page.counts['04000000'],0);
 assert.deepEqual(stream.counts,page.counts);
 for(const filter of ['02000000','04000000']){
  const result=await service.read({...pageContext,filter});
  assert.equal(result.filteredTotal,filter==='02000000'?1:0);
  assert.equal(selectNewsStream({first:[view],more:[]},[],NOW,filter).filtered.length,result.filteredTotal);
 }
 assert.equal(JSON.stringify(value),before);assert.equal(publicSnapshotDigest(value.corpus),value.digest);
});

test('validly signed previous projection cursors expire before any corpus read',async()=>{
 const value=epoch([original],[],{now:NOW,id:'1206',revision:1}),store=new CorpusMemoryStore([value]),service=new NewsPageService(store,writer,()=>NOW);
 const first=await service.read(pageContext),reads=store.reads.length;
 const key=createHmac('sha256',writer).update('dlkt-info/news-page/cursor-key/v1').digest();
 for(const orderVersion of ['iptc17-local-national-world-publisher-rounds-20261202-r14','iptc17-local-national-world-publisher-rounds-20261202-r15']){
 const token={version:'news-cursor-6',orderVersion,
  epoch:value.epoch,revision:value.revision,digest:value.digest,language:'en',cityId:null,countryCode:null,filter:'all',
  after:20,startedAt:first.startedAt,expiresAt:first.expiresAt,period:'recent',sourceScope:'all',day:null,kind:'page',storyKey:null};
 const encoded=Buffer.from(JSON.stringify(token),'utf8').toString('base64url');
 const cursor=encoded+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+encoded).digest('base64url');
 await assert.rejects(service.read({...pageContext,cursor}),error=>error.code==='NEWS_EDITION_EXPIRED');
 assert.equal(store.reads.length,reads);
 }
});
