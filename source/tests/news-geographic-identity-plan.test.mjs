import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage,NEWS_SERVER_PAGE_SIZE} from '../.build/src/iceo/news-page-contracts.js';
import {newsReadingPlanDigest,validNewsReadingPlan} from '../.build/src/iceo/news-reading-plan.js';
import {findCity} from '../.build/src/local/cities.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {article,epoch,CorpusMemoryStore,NOW,hash} from './fixtures/news-corpus.mjs';

const KEY='controlled-geographic-identity-plan-key-not-for-production-20261217';
const READER_CITY=findCity('683506');
const QUERY={language:'ro',sourceScope:'all',geographicHome:true,cityId:READER_CITY.id,
 cityConfirmed:true,countryCode:'RO',filter:'all',cursor:null,period:'recent',pageLease:true,positionLease:true};
const clock=()=>NOW+1000;
const make=(id,title)=>{
 const card={...article(id,{published:NOW-1000*(id%100+1)}),title};
 card.contentHash=hash(cardContent(card));return card;
};
const fixture=()=>[
 make(8601,'Incident bulletin CVE-2026-49051'),
 make(8602,'Incendiu la Craiova: comunicat CVE-2026-49051'),
 make(8603,'Incendiu la Cluj-Napoca'),
 make(8604,'Floods hit Alexandria'),
];
const receipt=plan=>{
 const digest=newsReadingPlanDigest(plan);
 return {handle:{id:digest,digest,expiresAt:plan.expiresAt},plan};
};

test('geo21 position plans persist only the winning immutable source, then reconstruct the catalog proof for the actual reader page',async()=>{
 const cards=fixture(),store=new CorpusMemoryStore([epoch(cards)]),put=store.plans.put;let retained;
 store.plans.put=async plan=>{retained=structuredClone(plan);return put(plan);};
 const service=new NewsPageService(store,KEY,clock),page=await service.read(QUERY);
 assert.equal(page.positionLease,true);
 assert.ok(validNewsPage(page,clock(),READER_CITY));
 assert.ok(retained.orderVersion.endsWith('-geo21'));
 assert.ok(validNewsReadingPlan(retained,clock()));
 assert.ok(retained.groups.every(group=>!Object.hasOwn(group,'catalogCity')));
 const joined=retained.groups.find(group=>group.sources.some(source=>source.id===cards[1].id));
 assert.equal(joined.sources.length,2);
 assert.equal(joined.scope,'national');
 assert.deepEqual(joined.eventWitness,{kind:'global',id:cards[1].id,revision:cards[1].contentHash});
 const story=page.items.find(item=>item.story?.related.some(source=>source.card.id===cards[1].id)||item.card.id===cards[1].id);
 assert.equal(story.catalogCity.version,'event-city-identity-1');
 assert.equal(story.catalogCity.sourceId,cards[1].id);
 assert.equal(story.catalogCity.revision,cards[1].contentHash);
 assert.ok(story.catalogCity.places.some(proof=>proof.candidates.some(candidate=>candidate[0]==='680332')));
 const standalone=page.items.find(item=>item.card.id===cards[2].id);
 assert.equal(standalone.catalogCity.sourceId,cards[2].id);
 assert.equal(standalone.catalogCity.revision,cards[2].contentHash);
 const rejected=page.items.find(item=>item.card.id===cards[3].id);
 assert.equal(rejected.catalogCity,undefined);
 const legacy={id:'680332',name:'Craiova',countryCode:'RO',sourceId:cards[1].id,revision:cards[1].contentHash};
 for(const generation of ['geo13','geo14','geo15','geo16','geo17','geo18','geo19','geo20']){
  const previous=structuredClone(retained);previous.orderVersion=previous.orderVersion.replace(/geo21$/,generation);
  assert.equal(validNewsReadingPlan(previous,clock()),true,'existing source-bound data retains the source-bound format');
  const missingWinner=structuredClone(previous);
  delete missingWinner.groups.find(group=>group.storyKey===joined.storyKey).eventWitness;
  assert.equal(validNewsReadingPlan(missingWinner,clock()),false,'old identity plans still require the winning original');
  previous.groups.find(group=>group.storyKey===joined.storyKey).catalogCity=legacy;
  assert.equal(validNewsReadingPlan(previous,clock()),false,'prior plans must never downgrade to the legacy evidence format');
 }
 const historical=structuredClone(retained);historical.orderVersion=historical.orderVersion.replace(/geo21$/,'geo12');
 historical.groups.find(group=>group.storyKey===joined.storyKey).catalogCity=legacy;
 assert.equal(validNewsReadingPlan(historical,clock()),true,'existing DB legacy shape remains readable only as history');
 const forged=structuredClone(retained);
 forged.groups.find(group=>group.storyKey===joined.storyKey).catalogCity=legacy;
 assert.equal(validNewsReadingPlan(forged,clock()),false,'active order cannot persist legacy place data');
 forged.groups.find(group=>group.storyKey===joined.storyKey).catalogCity=story.catalogCity;
 assert.equal(validNewsReadingPlan(forged,clock()),false,'active order cannot persist new browser witness either');
});

test('a same-member but wrong winning source cannot replay a retained geographic plan',async()=>{
 const cards=fixture(),store=new CorpusMemoryStore([epoch(cards)]);
 store.plans.put=async draft=>{
  const plan=structuredClone(draft),group=plan.groups.find(group=>group.sources.some(source=>source.id===cards[1].id));
  const other=group.sources.find(source=>source.id===cards[0].id);
  group.eventWitness={kind:other.kind,id:other.id,revision:other.revision};
  assert.ok(validNewsReadingPlan(plan,clock()),'shape and source membership alone are insufficient');
  return receipt(plan);
 };
 const service=new NewsPageService(store,KEY,clock);
 await assert.rejects(service.read(QUERY),error=>error.code==='NEWS_CORPUS_UNAVAILABLE');
});

test('removing the winning original binding from a single-source proved location fails closed',async()=>{
 const cards=fixture(),store=new CorpusMemoryStore([epoch(cards)]);
 store.plans.put=async draft=>{
  const plan=structuredClone(draft),group=plan.groups.find(group=>group.sources.some(source=>source.id===cards[2].id));
  assert.equal(group.sources.length,1);assert.ok(group.eventWitness);delete group.eventWitness;
  assert.ok(validNewsReadingPlan(plan,clock()),'the receipt cannot prove a title location without re-reading its original');
  return receipt(plan);
 };
 await assert.rejects(new NewsPageService(store,KEY,clock).read(QUERY),error=>error.code==='NEWS_CORPUS_UNAVAILABLE');
});

test('a genuine geo21 position cursor replays, while authenticated geo12 through geo20 cursors expire before plan access',async()=>{
 const cards=Array.from({length:NEWS_SERVER_PAGE_SIZE+3},(_,index)=>make(8700+index,'Independent controlled report from issuer '+index+' on item '+(8700+index)));
 const store=new CorpusMemoryStore([epoch(cards)]);let reads=0;
 const read=store.plans.read;store.plans.read=async reference=>{reads++;return read(reference);};
 const service=new NewsPageService(store,KEY,clock);
 const first=await service.read(QUERY);assert.ok(first.nextCursor);
 const [encoded]=first.nextCursor.split('.');
 const cursor=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
 assert.ok(cursor.orderVersion.endsWith('-geo21'));
 const before=reads,corpusReads=store.reads.length;
 for(const previous of ['geo12','geo13','geo14','geo15','geo16','geo17','geo18','geo19','geo20']){
  const old=signOrder(cursor,cursor.orderVersion.replace(/geo21$/,previous));
  await assert.rejects(service.read({...QUERY,cursor:old}),error=>error.code==='NEWS_EDITION_EXPIRED');
  assert.equal(reads,before,'obsolete order receipts expire without a plan-store lookup');
  assert.equal(store.reads.length,corpusReads,'obsolete order receipts expire without even a corpus lookup');
 }
 const next=await new NewsPageService(store,KEY,clock).read({...QUERY,cursor:first.nextCursor});
 assert.ok(validNewsPage(next,clock(),READER_CITY));
 assert.equal(reads,before+1);
 assert.equal(next.epoch,first.epoch);
 assert.equal(next.startedAt,first.startedAt);
 assert.notEqual(next.resolution.from,first.resolution.from);
});

test('geo20 source and retained reference position cursors expire before a plan or corpus read, while geo21 replays',async()=>{
 const cards=Array.from({length:6},(_,index)=>make(8900+index,'Controlled technology report CVE-2026-89901 from issuer '+index));
 const store=new CorpusMemoryStore([epoch(cards)]);let reads=0;
 const read=store.plans.read;store.plans.read=async reference=>{reads++;return read(reference);};
 const service=new NewsPageService(store,KEY,clock),first=await service.read(QUERY);
 const sourceToken=first.items.find(item=>item.story?.nextSourcesCursor)?.story.nextSourcesCursor;
 const referenceToken=first.resolution.entries.find(entry=>entry.sources.length===6)?.sourceReferencesCursor;
 assert.ok(sourceToken);assert.ok(referenceToken);
 for(const [token,replay] of [[sourceToken,token=>service.readSources(token)],[referenceToken,token=>service.readReferences(token)]]){
  const [encoded,signature]=token.split('.');
  const payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
  assert.ok(payload.orderVersion.endsWith('-geo21'));
  const before=reads,corpusReads=store.reads.length;
  const stale=signOrder(payload,payload.orderVersion.replace(/geo21$/,'geo20'));
  await assert.rejects(replay(stale),{code:'NEWS_EDITION_EXPIRED'});
  await assert.rejects(replay(stale.split('.')[0]+'.'+signature),{code:'NEWS_CURSOR_INVALID'});
  assert.equal(reads,before);assert.equal(store.reads.length,corpusReads);
  const next=await replay(token);
  assert.equal(next.epoch,first.epoch);assert.equal(next.sourceTotal,6);
  assert.equal(reads,before+1);
 }
});

function signOrder(payload,orderVersion){
 const encoded=Buffer.from(JSON.stringify({...payload,orderVersion}),'utf8').toString('base64url');
 const key=createHmac('sha256',KEY).update('dlkt-info/news-page/cursor-key/v1').digest();
 return encoded+'.'+createHmac('sha256',key).update('dlkt-info/news-page/cursor/v1:'+encoded).digest('base64url');
}

test('geo13 to geo20 signed page offsets for all five orders expire before a corpus read',async()=>{
 const store=new CorpusMemoryStore([epoch(Array.from({length:44},(_,index)=>article(8800+index)))]);
 const service=new NewsPageService(store,KEY,clock);
 const base={language:'ro',sourceScope:'all',cityId:null,countryCode:'RO',filter:'all',cursor:null,period:'recent'};
 for(const [name,context] of [
  ['nf-v2-finite-selection',{}],
  ['geographic-home-legacy',{geographicHome:'legacy'}],
  ['geographic-home-single',{geographicHome:'single'}],
  ['home-diversity',{geographicHome:true}],
  ['explore',{explore:true,countryCode:null}],
 ]){
  const query={...base,...context},page=await service.read(query);
  assert.ok(page.nextCursor,name);
  const [encoded,signature]=page.nextCursor.split('.');
  const payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
  assert.equal(payload.orderVersion,'dlkt-'+name+'-20261216-r30-geo21');
  for(const old of ['geo13','geo14','geo15','geo16','geo17','geo18','geo19','geo20']){
   const stale=signOrder(payload,'dlkt-'+name+'-20261216-r30-'+old);
   const before=store.reads.length;
   await assert.rejects(service.read({...query,cursor:stale}),{code:'NEWS_EDITION_EXPIRED'});
   const tampered=stale.split('.')[0]+'.'+signature;
   await assert.rejects(service.read({...query,cursor:tampered}),{code:'NEWS_CURSOR_INVALID'});
   assert.equal(store.reads.length,before);
  }
  const next=await service.read({...query,cursor:page.nextCursor});
  assert.equal(next.epoch,page.epoch);
  assert.ok(next.items.length>0);
 }
});
