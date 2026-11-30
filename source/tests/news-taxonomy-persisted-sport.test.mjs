import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,createHmac} from 'node:crypto';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as publicReader from '../public/news-taxonomy.js';
import {validArchiveCard} from '../.build/src/share/archive.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {createNewsCorpusStore,validNewsCorpusEpoch} from '../.build/src/iceo/news-corpus-store.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {NEWS_ORDER_VERSION} from '../.build/src/iceo/news-corpus.js';
import {article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const evidence=JSON.parse(readFileSync(new URL('./evidence/prosport-handball-category-20261130.json',import.meta.url),'utf8'));
const originals=evidence.cards,NOW=Date.parse(evidence.snapshotGeneratedAt);
const writer='test-only-prosport-category-key-123456789012345678901234567890';
const context={language:'ro',cityId:null,filter:'all',cursor:null,period:'recent',sourceScope:'all'};
const response=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
const ids=values=>values.map(value=>value.card.id).sort();
// This is a constructed test epoch, not a copy of the full public production corpus.
const storedEpoch=()=>epoch([...structuredClone(originals),article(991,{now:NOW,category:'other'})],[],{now:NOW,id:'901',revision:1});

test('the exact observed handball and football records classify as Sport in compiled and public modules without rewriting evidence',()=>{
 assert.equal(originals.length,2);
 for(const api of [compiled,publicReader])for(const card of originals){
  const before=JSON.stringify(card);
  assert.equal(validArchiveCard(card),true,'the original identity and content hash must remain authentic');
  assert.equal(createHash('sha256').update(JSON.stringify(cardContent(card))).digest('hex'),card.contentHash);
  assert.deepEqual(api.classifyEvidenceCard(card),{category:'15000000',basis:'publisher-metadata'});
  assert.equal(api.newsCategoryLabel(api.newsCategory(card),'ro'),'Sport');
  assert.equal(JSON.stringify(card),before);
  assert.equal(card.topic,'other');assert.deepEqual(card.sourceIds,['news-unclassified']);
 }
});

test('sports section coverage includes non-football records without relying on the club, headline, URL slug or publisher name',()=>{
 for(const api of [compiled,publicReader])for(const sections of [['Alte Sporturi'],['Handbal'],['Alte Sporturi','Handbal'],['Handbal','Alte Sporturi']]){
  const card={...originals[0],title:'O actualizare a competitiei',articleSubject:{...originals[0].articleSubject,sections,keywords:[]}};
  assert.deepEqual(api.classifyEvidenceCard(card),{category:'15000000',basis:'publisher-metadata'});
 }
});

test('absent, unbound, keyword-only and conflicting sports metadata cannot manufacture Sport',()=>{
 for(const api of [compiled,publicReader]){
  const card=originals[0],without={...card};delete without.articleSubject;
  assert.equal(api.classifyEvidenceCard(without),null);
  assert.equal(api.classifyNewsSubject(card.title,card.sourceUrl),null,'URL segments are not expanded by this fix');
  for(const articleSubject of [
   {...card.articleSubject,articleUrl:originals[1].sourceUrl},
   {...card.articleSubject,sections:[],keywords:['Handbal','Alte Sporturi']},
   {...card.articleSubject,sections:['Handbal','Economia'],keywords:['Sport']},
   {...card.articleSubject,sections:['Alte Sporturi','Cultura'],keywords:['Sport']},
   {...card.articleSubject,sections:['Handbalistic'],keywords:[]},
  ])assert.equal(api.classifyEvidenceCard({...card,articleSubject}),null,JSON.stringify(articleSubject));
  assert.deepEqual(api.classifyEvidenceCard({...card,articleSubject:{...card.articleSubject,sections:['Economia'],keywords:['Handbal']}}),
   {category:'04000000',basis:'publisher-metadata'});
 }
});

test('the existing stored corpus projects both originals into Sport consistently across all, Sport and Other pages',async()=>{
 const value=storedEpoch(),before=JSON.stringify(value),digest=value.digest;
 assert.equal(validNewsCorpusEpoch(value,NOW),true);
 assert.equal(value.corpus.orderVersion,NEWS_ORDER_VERSION);
 const store=new CorpusMemoryStore([value]),service=new NewsPageService(store,writer,()=>NOW);
 const all=await service.read(context),sport=await service.read({...context,filter:'15000000'}),other=await service.read({...context,filter:'other'});
 const expected=originals.map(card=>card.id).sort();
 assert.equal(all.total,3);assert.equal(all.articleTotal,3);assert.equal(all.counts['15000000'],2);assert.equal(all.counts.other,1);
 assert.deepEqual(ids(all.items.filter(item=>item.category==='15000000')),expected);
 assert.deepEqual(ids(sport.items),expected);assert.equal(sport.filteredTotal,2);
 assert.equal(other.filteredTotal,1);assert.ok(other.items.every(item=>!expected.includes(item.card.id)));
 assert.deepEqual(sport.counts,all.counts);assert.deepEqual(other.counts,all.counts);
 for(const original of originals)assert.deepEqual(all.items.find(item=>item.card.id===original.id)?.card,original);
 assert.equal(JSON.stringify(value),before);assert.equal(publicSnapshotDigest(value.corpus),digest);
});

test('the validated corpus adapter and exact revision lookup apply the same category without a database rewrite',async()=>{
 const value=storedEpoch(),before=JSON.stringify(value),calls=[];
 const environment={DLKT_INFO_SUPABASE_PROJECT_REF:'a'.repeat(20),DLKT_INFO_SUPABASE_URL:'https://'+'a'.repeat(20)+'.supabase.co',
  DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(30),DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:writer};
 const store=createNewsCorpusStore(environment,async(url,init)=>{
  const path=new URL(String(url)).pathname,args=JSON.parse(init.body);calls.push(path);
  if(path.endsWith('/dlkt_info_read_news_corpus'))return response(value);
  assert.ok(path.endsWith('/dlkt_info_find_news_corpus_article'),'only existing read operations are allowed');
  const card=originals.find(item=>item.id===args.p_id&&item.contentHash===args.p_revision);
  assert.ok(card);return response({kind:'global',card});
 },()=>NOW);
 assert.ok(store);
 const page=await new NewsPageService(store,writer,()=>NOW).read({...context,filter:'15000000'});
 assert.deepEqual(ids(page.items),originals.map(card=>card.id).sort());
 for(const original of originals){
  const found=await store.lookup({id:original.id,revision:original.contentHash});
  assert.equal(found.category,'15000000');assert.deepEqual(found.card,original);
 }
 assert.equal(calls.length,3);assert.equal(JSON.stringify(value),before);
});

test('the real reader continuation consumes the corrected server page and switches filters without retaining the wrong category',async()=>{
 const store=new CorpusMemoryStore([storedEpoch()]),service=new NewsPageService(store,writer,()=>NOW),requests=[];
 const model=new NewsContinuation(async(url,init)=>{
  requests.push({url,method:init.method,credentials:init.credentials});
  return response(await service.read(parseNewsPageRequest(url)));
 },()=>NOW);
 const {cursor:unused,...readerContext}=context;assert.equal(unused,null);
 await model.start(readerContext);
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,3);
 assert.deepEqual(ids(model.view().items.filter(item=>item.category==='15000000')),originals.map(card=>card.id).sort());
 await model.start({...readerContext,filter:'15000000'});
 assert.equal(model.view().error,null);assert.deepEqual(ids(model.view().items),originals.map(card=>card.id).sort());
 await model.start({...readerContext,filter:'other'});
 assert.equal(model.view().error,null);assert.equal(model.view().items.length,1);
 assert.ok(model.view().items.every(item=>!originals.some(card=>card.id===item.card.id)));
 assert.equal(requests.length,3);assert.ok(requests.every(request=>request.method==='GET'&&request.credentials==='omit'));
});

test('signed pre-correction page and source cursors expire before reading or mixing the reordered corpus',async()=>{
 const value=storedEpoch(),store=new CorpusMemoryStore([value]),service=new NewsPageService(store,writer,()=>NOW);
 const first=await service.read(context),reads=store.reads.length;
 const key=createHmac('sha256',writer).update('dlkt-info/news-page/cursor-key/v1').digest();
 const sign=payload=>{
  const encoded=Buffer.from(JSON.stringify(payload),'utf8').toString('base64url');
  return encoded+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+encoded).digest('base64url');
 };
 const base={version:'news-cursor-6',orderVersion:'iptc17-local-national-world-publisher-rounds-20261130-r8',
  epoch:value.epoch,revision:value.revision,digest:value.digest,language:'ro',cityId:null,countryCode:null,filter:'all',
  after:20,startedAt:first.startedAt,expiresAt:first.expiresAt,period:'recent',sourceScope:'all',day:null,kind:'page',storyKey:null};
 await assert.rejects(service.read({...context,cursor:sign(base)}),error=>error.code==='NEWS_EDITION_EXPIRED');
 await assert.rejects(service.readSources(sign({...base,kind:'sources',storyKey:'story:'+'a'.repeat(64),after:1})),error=>error.code==='NEWS_EDITION_EXPIRED');
 assert.equal(store.reads.length,reads,'old offsets must be rejected before the store is consulted');
});
