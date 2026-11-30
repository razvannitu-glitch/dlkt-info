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
import {article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const evidence=JSON.parse(readFileSync(new URL('./evidence/prosport-football-context-20261130.json',import.meta.url),'utf8'));
const [original]=evidence.cards,NOW=Date.parse(evidence.snapshotGeneratedAt);
const modules=[compiled,publicReader],labels=['Fotbal Extern','Campionate Externe','La Liga'];
const writer='test-only-football-context-key-123456789012345678901234567890';
const context={language:'ro',cityId:null,filter:'all',cursor:null,period:'recent',sourceScope:'all'};
const response=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
const ids=items=>items.map(item=>item.card.id).sort();
const withSubject=(sections,keywords=[],title=original.title)=>({...original,title,
 articleSubject:{...original.articleSubject,sections,keywords}});
// Controlled comparison records and epoch; only original is an untouched observed publication.
const storedEpoch=()=>epoch([structuredClone(original),article(992,{now:NOW,language:'ro',category:'07000000'}),
 article(993,{now:NOW,language:'ro',category:'other'})],[],{now:NOW,id:'902',revision:1});

test('the untouched observed football quote is Sport in compiled and public projections',()=>{
 assert.equal(evidence.cards.length,1);
 assert.deepEqual(original.articleSubject.sections,['Campionate Externe','Fotbal Extern','La Liga']);
 for(const api of modules){
  const before=JSON.stringify(original);
  assert.equal(validArchiveCard(original),true);
  assert.equal(createHash('sha256').update(JSON.stringify(cardContent(original))).digest('hex'),original.contentHash);
  assert.deepEqual(api.classifyEvidenceCard(original),{category:'15000000',basis:'publisher-metadata'});
  assert.equal(api.newsCategoryLabel(api.newsCategory(original),'ro'),'Sport');
  assert.equal(JSON.stringify(original),before);
  assert.equal(original.topic,'other');assert.deepEqual(original.sourceIds,['news-unclassified']);
 }
});

test('each observed football desk works independently and preserves context across incidental headline terms',()=>{
 const headlines=[original.title,'O actualizare a competitiei',
  '„Ajungeai la spital”, replica adversarului dupa meci',
  '„Este razboi”, replica adversarului dupa meci',
  '„Profitul nu conteaza”, replica antrenorului dupa meci'];
 for(const api of modules)for(const sections of labels.map(label=>[label]).concat([labels,[...labels].reverse()]))
  for(const title of headlines)assert.deepEqual(api.classifyEvidenceCard(withSubject(sections,[],title)),
   {category:'15000000',basis:'publisher-metadata'},JSON.stringify({sections,title}));
});

test('publisher identity, geography, URL slugs, unbound metadata and keywords cannot manufacture the new sports mapping',()=>{
 for(const api of modules){
  const without={...original};delete without.articleSubject;
  assert.deepEqual(api.classifyEvidenceCard(without),{category:'07000000',basis:'headline'});
  assert.equal(api.classifyNewsSubject(original.title,original.sourceUrl)?.category,'07000000',
   'the diagnostic fallback is unchanged; the correction uses the existing bound editorial evidence');
  const unbound=withSubject(labels);
  unbound.articleSubject.articleUrl=original.sourceUrl+'-another-article';
  assert.equal(api.classifyEvidenceCard(unbound)?.category,'07000000');
  for(const section of ['Spania','Fotbal international','La Liga 2','Campionate','Fotbal Extern Extra']){
   assert.equal(api.classifyEvidenceCard(withSubject([section]))?.category,'07000000',section);
   assert.equal(api.classifyEvidenceCard(withSubject([section],[],'O actualizare')),null,section);
  }
  for(const label of labels){
   assert.equal(api.classifyEvidenceCard(withSubject([],[label]))?.category,'07000000',label);
   assert.equal(api.classifyEvidenceCard(withSubject([],[label],'O actualizare')),null,label);
  }
  assert.equal(api.classifyEvidenceCard({...without,title:'O actualizare'}),null);
  assert.equal(api.classifyNewsSubject('O actualizare',original.sourceUrl),null);
 }
});

test('genuine health, economy and culture sections keep their subjects on the same publisher',()=>{
 for(const api of modules){
  for(const [section,category] of [['Sanatate','07000000'],['Economia','04000000'],['Cultura','01000000']]){
   const card=withSubject([section],['Sport',...labels],'O actualizare');
   assert.deepEqual(api.classifyEvidenceCard(card),{category,basis:'publisher-metadata'});
  }
  assert.deepEqual(api.classifyEvidenceCard(withSubject(['Sanatate'],['Sport'],'Spitalul anunta un tratament pentru pacienti')),
   {category:'07000000',basis:'publisher-metadata'});
  for(const title of ['Spitalul anunta un tratament pentru pacienti','Hospitals receive new vaccines'])
   assert.deepEqual(api.classifyNewsSubject(title,'https://www.prosport.ro/actualitate/control-article'),
    {category:'07000000',basis:'headline'});
  for(const section of ['Sanatate','Economia','Cultura'])for(const label of labels)
   assert.equal(api.classifyEvidenceCard(withSubject([label,section],[],'O actualizare')),null,
    'conflicting precise subjects remain ambiguous');
 }
});

test('existing stored content moves consistently from Health to Sport without changing corpus evidence',async()=>{
 const value=storedEpoch(),before=JSON.stringify(value),digest=value.digest;
 assert.equal(validNewsCorpusEpoch(value,NOW),true);
 const store=new CorpusMemoryStore([value]),service=new NewsPageService(store,writer,()=>NOW);
 const all=await service.read(context),sport=await service.read({...context,filter:'15000000'}),
  health=await service.read({...context,filter:'07000000'}),other=await service.read({...context,filter:'other'});
 assert.equal(all.total,3);assert.equal(all.articleTotal,3);
 assert.equal(all.counts['15000000'],1);assert.equal(all.counts['07000000'],1);assert.equal(all.counts.other,1);
 assert.deepEqual(ids(sport.items),[original.id]);assert.equal(sport.filteredTotal,1);
 assert.equal(health.filteredTotal,1);assert.equal(other.filteredTotal,1);
 for(const page of [sport,health,other])assert.deepEqual(page.counts,all.counts);
 assert.ok(health.items.every(item=>item.card.id!==original.id));
 assert.ok(other.items.every(item=>item.card.id!==original.id));
 assert.deepEqual(all.items.find(item=>item.card.id===original.id)?.card,original);
 assert.equal(JSON.stringify(value),before);assert.equal(publicSnapshotDigest(value.corpus),digest);
});

test('validated corpus adapter and exact revision lookup reuse the corrected projection without writes',async()=>{
 const value=storedEpoch(),before=JSON.stringify(value),calls=[];
 const environment={DLKT_INFO_SUPABASE_PROJECT_REF:'a'.repeat(20),DLKT_INFO_SUPABASE_URL:'https://'+'a'.repeat(20)+'.supabase.co',
  DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(30),DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:writer};
 const store=createNewsCorpusStore(environment,async(url,init)=>{
  const path=new URL(String(url)).pathname,args=JSON.parse(init.body);calls.push(path);
  if(path.endsWith('/dlkt_info_read_news_corpus'))return response(value);
  assert.ok(path.endsWith('/dlkt_info_find_news_corpus_article'));
  assert.equal(args.p_id,original.id);assert.equal(args.p_revision,original.contentHash);
  return response({kind:'global',card:original});
 },()=>NOW);
 assert.ok(store);
 const page=await new NewsPageService(store,writer,()=>NOW).read({...context,filter:'15000000'});
 assert.deepEqual(ids(page.items),[original.id]);
 const found=await store.lookup({id:original.id,revision:original.contentHash});
 assert.equal(found.category,'15000000');assert.deepEqual(found.card,original);
 assert.equal(calls.length,2);assert.equal(JSON.stringify(value),before);
});

test('reader continuation keeps Sport and Health filter results coherent after a context change',async()=>{
 const store=new CorpusMemoryStore([storedEpoch()]),service=new NewsPageService(store,writer,()=>NOW),requests=[];
 const model=new NewsContinuation(async(url,init)=>{
  requests.push({url,method:init.method,credentials:init.credentials});
  return response(await service.read(parseNewsPageRequest(url)));
 },()=>NOW);
 const {cursor:unused,...readerContext}=context;assert.equal(unused,null);
 for(const filter of ['all','15000000','07000000','all']){
  await model.start({...readerContext,filter});
  const view=model.view();assert.equal(view.error,null);
  assert.equal(view.items.some(item=>item.card.id===original.id),filter!=='07000000',filter);
  if(filter==='15000000')assert.deepEqual(ids(view.items),[original.id]);
  if(filter==='07000000')assert.ok(view.items.every(item=>item.category==='07000000'));
 }
 assert.equal(requests.length,4);assert.ok(requests.every(request=>request.method==='GET'&&request.credentials==='omit'));
});

test('signed previous r9 page and source cursors expire before a changed category can mix offsets',async()=>{
 const value=storedEpoch(),store=new CorpusMemoryStore([value]),service=new NewsPageService(store,writer,()=>NOW);
 const first=await service.read(context),reads=store.reads.length;
 const key=createHmac('sha256',writer).update('dlkt-info/news-page/cursor-key/v1').digest();
 const sign=payload=>{
  const encoded=Buffer.from(JSON.stringify(payload),'utf8').toString('base64url');
  return encoded+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+encoded).digest('base64url');
 };
 const base={version:'news-cursor-6',orderVersion:'iptc17-local-national-world-publisher-rounds-20261130-r9',
  epoch:value.epoch,revision:value.revision,digest:value.digest,language:'ro',cityId:null,countryCode:null,filter:'all',
  after:20,startedAt:first.startedAt,expiresAt:first.expiresAt,period:'recent',sourceScope:'all',day:null,kind:'page',storyKey:null};
 await assert.rejects(service.read({...context,cursor:sign(base)}),error=>error.code==='NEWS_EDITION_EXPIRED');
 await assert.rejects(service.readSources(sign({...base,kind:'sources',storyKey:'story:'+'a'.repeat(64),after:1})),error=>error.code==='NEWS_EDITION_EXPIRED');
 assert.equal(store.reads.length,reads);
});
