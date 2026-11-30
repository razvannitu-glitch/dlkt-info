import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,createHmac} from 'node:crypto';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as browser from '../public/news-taxonomy.js';
import * as editorial from '../.build/src/iceo/editorial-categories.js';
import * as publicEditorial from '../public/editorial-categories.js';
import * as semantics from '../.build/src/iceo/editorial-subject-semantics.js';
import * as publicSemantics from '../public/editorial-subject-semantics.js';
import {validArchiveCard} from '../.build/src/share/archive.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const evidence=JSON.parse(readFileSync(new URL('./evidence/hotnews-temporal-context-20261130.json',import.meta.url),'utf8'));
const [original]=evidence.cards,NOW=Date.parse(evidence.snapshotGeneratedAt);
const taxonomies=[compiled,browser],editorials=[editorial,publicEditorial],helpers=[semantics,publicSemantics];
const url='https://hotnews.ro/controlled-context';
const card=(title,sourceIds=['news-unclassified'],topic='other')=>({title,sourceUrl:url,sourceIds,topic});
const writer='test-only-temporal-context-key-123456789012345678901234567890';
const context={language:'ro',cityId:null,filter:'all',cursor:null,period:'recent',sourceScope:'all'};

test('the unchanged observed diplomatic article is Politics in source and shipped taxonomy',()=>{
 const before=JSON.stringify(original);
 assert.equal(validArchiveCard(original),true);
 assert.equal(createHash('sha256').update(JSON.stringify(cardContent(original))).digest('hex'),original.contentHash);
 for(const api of taxonomies){
  assert.deepEqual(api.classifyEvidenceCard(original),{category:'11000000',basis:'headline'});
  assert.equal(api.newsCategoryLabel(api.newsCategory(original),'ro'),'Politica');
 }
 for(const api of editorials){
  assert.equal(api.classifyEditorialCard(original)?.category,'world');
  assert.equal(api.editorialInterestTopic(original),'world');
 }
 assert.equal(JSON.stringify(original),before);
});

test('temporal constructions do not require a named-person or publisher exception',()=>{
 const eras=['din vremea copilariei','de pe vremea lui Andrei','pe vremea lor','în vremea lui Andrei',
  'in vremea aceea','pe vremea aceasta','de pe vremea aia'];
 for(const era of eras)for(const api of taxonomies){
  const title='Un gest diplomatic nemaivazut '+era;
  assert.equal(api.classifyNewsSubject(title,url)?.category,'11000000',title);
  assert.equal(api.classifyNewsSubject(title,'https://www.bbc.com/news/articles/neutral')?.category,'11000000',title);
  assert.equal(api.classifyEvidenceCard(card('O amintire '+era,['news-weather'],'weather')),null,era);
 }
 for(const api of helpers){
  const title='Un gest diplomatic de pe vremea lui Andrei';
  assert.ok(api.withoutTemporalWeatherPhrases(title).includes('Andrei'),'case is preserved');
 }
});

test('literal conditions and independently reported forecasts retain Weather',()=>{
 const titles=['Pe vremea rea, oamenii stau in casa','In vremea rece, oamenii raman inauntru',
  'Vremea in Bucuresti','Prognoza meteo: temperaturi mai scazute decat pe vremea aceea',
  'Prognoza ANM: temperaturi mai mari decat de pe vremea lui Andrei',
  'Avertizare meteorologică: comparatie cu temperaturile din vremea copilariei'];
 for(const api of taxonomies)for(const title of titles)
  assert.equal(api.classifyNewsSubject(title,url)?.category,'17000000',title);
 const mixedConditions=['rea','rece','calda','bună','frumoasă','ploioasă','instabilă']
  .map(condition=>'Vremea '+condition+' revine ca pe vremea aceea');
 for(const api of taxonomies)for(const title of mixedConditions)
  assert.equal(api.classifyNewsSubject(title,url)?.category,'17000000',title);
 for(const api of editorials)for(const title of [...titles.slice(3),...mixedConditions]){
  const value=card(title,['news-weather'],'weather');
  assert.equal(api.classifyEditorialCard(value)?.category,'weather',title);
  assert.equal(api.editorialInterestTopic(value),'weather',title);
 }
});

test('unsupported temporal hints cannot recreate Weather in editorial and interest projections',()=>{
 for(const api of editorials){
  for(const title of ['O amintire de pe vremea lui Andrei','O amintire din vremea copilariei']){
   const value=card(title,['news-weather'],'weather');
   assert.equal(api.classifyEditorialCard(value),null,title);
   assert.equal(api.editorialInterestTopic(value),'other',title);
  }
  for(const title of ['Un gest diplomatic de pe vremea lui Andrei',
   'Un gest diplomatic de pe vremea lui Andrei: „prognoza meteo”']){
   const value=card(title,['news-weather'],'weather');
   assert.equal(api.classifyEditorialCard(value)?.category,'world',title);
   assert.equal(api.editorialInterestTopic(value),'world',title);
  }
  const quoted=card('O amintire de pe vremea lui Andrei: „Prognoza meteo”',['news-weather'],'weather');
  assert.equal(api.classifyEditorialCard(quoted),null);
  assert.equal(api.editorialInterestTopic(quoted),'other');
 }
 for(const api of taxonomies)
  assert.equal(api.classifyEvidenceCard(card('O amintire de pe vremea lui Andrei: „Prognoza meteo”',['news-weather'],'weather')),null);
});

test('previous English weather safeguards and capitalized fictional-title semantics survive',()=>{
 for(const api of helpers){
  assert.equal(api.hasUnsupportedWeatherDescriptor('Fair-weather friends agree to meet'),true);
  assert.equal(api.hasUnsupportedWeatherDescriptor('Fair weather is forecast for tomorrow'),false);
 }
 for(const api of taxonomies){
  assert.equal(api.classifyNewsSubject('Grand Theft Auto VI trailer launches for PlayStation',url)?.category,'10000000');
  assert.equal(api.classifyNewsSubject('Police report theft from a store',url)?.category,'02000000');
  assert.equal(api.classifyNewsSubject('Weather forecast: rain expected tomorrow',url)?.category,'17000000');
 }
});

test('verified subject metadata still outranks incidental temporal phrasing and conflicts abstain',()=>{
 for(const api of taxonomies){
  const value={...card('O amintire de pe vremea lui Andrei'),articleSubject:{
   basis:'publisher-jsonld',articleUrl:url,sections:['Meteo'],keywords:[]}};
  assert.deepEqual(api.classifyEvidenceCard(value),{category:'17000000',basis:'publisher-metadata'});
  value.articleSubject.sections=['Meteo','Politica'];
  assert.equal(api.classifyEvidenceCard(value),null);
 }
});

test('stored article category counts and filtered membership agree without source writes',async()=>{
 const value=epoch([structuredClone(original),
  article(995,{now:NOW,language:'ro',category:'17000000'}),
  article(996,{now:NOW,language:'ro',category:'other'})],[],{now:NOW,id:'903',revision:1});
 const before=JSON.stringify(value),store=new CorpusMemoryStore([value]),service=new NewsPageService(store,writer,()=>NOW);
 const all=await service.read(context),politics=await service.read({...context,filter:'11000000'}),
  weather=await service.read({...context,filter:'17000000'});
 assert.equal(all.counts['11000000'],1);assert.equal(all.counts['17000000'],1);assert.equal(all.counts.other,1);
 assert.deepEqual(politics.items.map(x=>x.card.id),[original.id]);
 assert.ok(weather.items.every(x=>x.card.id!==original.id));assert.equal(weather.filteredTotal,1);
 assert.deepEqual(politics.counts,all.counts);assert.deepEqual(weather.counts,all.counts);
 assert.deepEqual(all.items.find(x=>x.card.id===original.id)?.card,original);
 assert.equal(JSON.stringify(value),before);
});

test('signed r10 page and source cursors expire before the temporal category change',async()=>{
 const value=epoch([structuredClone(original)],[],{now:NOW,id:'904',revision:1});
 const store=new CorpusMemoryStore([value]),service=new NewsPageService(store,writer,()=>NOW);
 const first=await service.read(context),reads=store.reads.length;
 const key=createHmac('sha256',writer).update('dlkt-info/news-page/cursor-key/v1').digest();
 const sign=payload=>{
  const encoded=Buffer.from(JSON.stringify(payload),'utf8').toString('base64url');
  return encoded+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+encoded).digest('base64url');
 };
 const base={version:'news-cursor-6',orderVersion:'iptc17-local-national-world-publisher-rounds-20261130-r10',
  epoch:value.epoch,revision:value.revision,digest:value.digest,language:'ro',cityId:null,countryCode:null,filter:'all',
  after:20,startedAt:first.startedAt,expiresAt:first.expiresAt,period:'recent',sourceScope:'all',day:null,kind:'page',storyKey:null};
 await assert.rejects(service.read({...context,cursor:sign(base)}),error=>error.code==='NEWS_EDITION_EXPIRED');
 await assert.rejects(service.readSources(sign({...base,kind:'sources',storyKey:'story:'+'a'.repeat(64),after:1})),error=>error.code==='NEWS_EDITION_EXPIRED');
 assert.equal(store.reads.length,reads);
});
