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

test('geo13 position plans persist only the winning immutable source, then reconstruct the catalog proof for the actual reader page',async()=>{
 const cards=fixture(),store=new CorpusMemoryStore([epoch(cards)]),put=store.plans.put;let retained;
 store.plans.put=async plan=>{retained=structuredClone(plan);return put(plan);};
 const service=new NewsPageService(store,KEY,clock),page=await service.read(QUERY);
 assert.equal(page.positionLease,true);
 assert.ok(validNewsPage(page,clock(),READER_CITY));
 assert.ok(retained.orderVersion.endsWith('-geo13'));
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
 const historical=structuredClone(retained);historical.orderVersion=historical.orderVersion.replace(/geo13$/,'geo12');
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

test('a genuine geo13 position cursor replays, while the same authenticated geo12 cursor expires before plan access',async()=>{
 const cards=Array.from({length:NEWS_SERVER_PAGE_SIZE+3},(_,index)=>make(8700+index,'Independent controlled report from issuer '+index+' on item '+(8700+index)));
 const store=new CorpusMemoryStore([epoch(cards)]);let reads=0;
 const read=store.plans.read;store.plans.read=async reference=>{reads++;return read(reference);};
 const service=new NewsPageService(store,KEY,clock);
 const first=await service.read(QUERY);assert.ok(first.nextCursor);
 const [encoded]=first.nextCursor.split('.');
 const cursor=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
 assert.ok(cursor.orderVersion.endsWith('-geo13'));
 const oldEncoded=Buffer.from(JSON.stringify({...cursor,orderVersion:cursor.orderVersion.replace(/geo13$/,'geo12')}),'utf8').toString('base64url');
 const cursorKey=createHmac('sha256',KEY).update('dlkt-info/news-page/cursor-key/v1').digest();
 const old=oldEncoded+'.'+createHmac('sha256',cursorKey).update('dlkt-info/news-page/cursor/v1:'+oldEncoded).digest('base64url');
 const before=reads;
 await assert.rejects(service.read({...QUERY,cursor:old}),error=>error.code==='NEWS_EDITION_EXPIRED');
 assert.equal(reads,before,'obsolete order receipts expire without a plan-store lookup');
 const next=await service.read({...QUERY,cursor:first.nextCursor});
 assert.ok(validNewsPage(next,clock(),READER_CITY));
 assert.equal(reads,before+1);
 assert.equal(next.epoch,first.epoch);
 assert.equal(next.startedAt,first.startedAt);
 assert.notEqual(next.resolution.from,first.resolution.from);
});
