import assert from 'node:assert/strict';
import test from 'node:test';
import {ContinuousSnapshotService,validDailySnapshot} from '../.build/src/iceo/daily-cache.js';
import {resolveCurrentCard} from "../.build/src/share/corpus-card.js";
import {validArchiveCard} from "../.build/src/share/archive.js";
import {Readable} from "node:stream";
import {currentCard} from "../.build/src/share/current-card.js";
import {validTopicSnapshot} from "../.build/src/daily/contracts.js";
import {handleEdition} from "../.build/api/edition.js";
import {emptyInsight} from "../.build/src/iceo/insight.js";
import {publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {handleIceo} from '../.build/api/iceo.js';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {article,hash,iso,snapshot} from './fixtures/news-corpus.mjs';

// Review dates move independently. Exercise both sides of a real UTC cutoff
// without assuming a fixed renewal order for feeds from the same publisher.
const feeds=ICEO_SOURCES.filter(source=>['govuk-products','govuk-news'].includes(source.id))
 .sort((a,b)=>a.rightsReviewBy.localeCompare(b.rightsReviewBy));
assert.equal(feeds.length,2);
const expiring=feeds[0],healthy=feeds.at(-1);
assert.ok(expiring&&healthy);
const reviewEnd=Date.parse(expiring.rightsReviewBy+'T00:00:00.000Z')+86_400_000;
assert.ok(Date.parse(healthy.rightsReviewBy+'T00:00:00.000Z')+86_400_000>reviewEnd);
const generated=reviewEnd-3000;
function fixture(onlyExpired=false){
 const make=(id,source,sourceIds=[source.id])=>{
  const sourceUrl=new URL(source.feed.articlePaths[0]+'controlled-rights-fixture-'+id,source.feed.homeOrigin).href;
  const card={...article(id,{now:generated}),id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,topic:source.topic,dateLabel:source.feed.dateLabel,publisher:source.publisher,sourceIds,attribution:source.attribution,boundary:source.feed.boundary};card.contentHash=hash(cardContent(card));return card;
 };
 const old=make(70101,expiring),safe=make(70102,healthy),mixed=make(70103,healthy,[healthy.id,expiring.id]);
 const original=snapshot(onlyExpired?[old]:[old,safe,mixed],generated),checkedAt=iso(generated);
 const envelope={version:'iceo-shared-snapshot-1',snapshot:original,digest:publicSnapshotDigest(original),revision:7,refreshedAt:checkedAt,lastAttemptAt:checkedAt,lastScheduledAttemptAt:checkedAt,lastScheduledSuccessAt:checkedAt,status:'ready',retryAt:null};
 let reads=0;
 const ledger={writable:false,async read(){reads++;return structuredClone(envelope);},async claim(){assert.fail('read must never collect');},async publish(){assert.fail('read must not write');},async fail(){assert.fail('read must not write');}};
 return {original,safe,old,mixed,envelope,ledger,reads:()=>reads};
}
const noCollect=async()=>assert.fail('a public read never invokes a source');
const response=()=>({headers:{},statusCode:0,body:'',setHeader(name,value){this.headers[name]=value;},end(body=''){this.body=body;}});
const req=(headers={},method='GET')=>({method,url:'/api/iceo',headers});
function assertCurrentProjection(value,f){
 assert.deepEqual(value.cards,[f.safe],'all cards with expired provenance, including mixed evidence, must be absent');
 assert.equal(value.state,'partial');assert.equal(value.generatedAt,f.original.generatedAt);
 assert.deepEqual(value.coverage,[...new Set(value.cards.map(card=>card.topic))]);
 const expired=value.sources.find(source=>source.id===expiring.id),other=value.sources.find(source=>source.id===healthy.id);
 assert.equal(expired.state,'unavailable');assert.equal(expired.error,'RIGHTS_REVIEW_EXPIRED');assert.equal(expired.count,0);assert.equal(expired.verifiedAt,null);
 assert.equal(expired.checkedAt,f.original.sources.find(source=>source.id===expiring.id).checkedAt);
 assert.deepEqual(other,{...f.original.sources.find(source=>source.id===healthy.id),count:1},'unrelated source checks are unchanged; count describes retained cards');
 assert.ok(validTopicSnapshot(value,reviewEnd),'public projection remains structurally valid');
 assert.equal(currentCard(value,{id:f.safe.id,revision:f.safe.contentHash},reviewEnd,true).card.id,f.safe.id);
}

test('exact UTC review boundary removes expired and mixed cards from warm memory, durable reads and shared-cache hits',async()=>{
 const f=fixture();let now=reviewEnd-1;const clock=()=>now;
 const warm=new ContinuousSnapshotService(f.ledger,noCollect,null,clock);
 assert.deepEqual((await warm.read()).snapshot,f.original);assert.equal(f.reads(),1);
 now=reviewEnd;assertCurrentProjection((await warm.read()).snapshot,f);assert.equal(f.reads(),1,'still-warm cache must not recollect or reread');
 const cold=new ContinuousSnapshotService(f.ledger,noCollect,null,clock);assertCurrentProjection((await cold.read()).snapshot,f);
 const cached={read:async()=>({version:'iceo-continuous-read-1',readAt:now,envelope:structuredClone(f.envelope)}),write:async()=>assert.fail('shared hit does not write')};
 const shared=new ContinuousSnapshotService(f.ledger,noCollect,cached,clock);assertCurrentProjection((await shared.read()).snapshot,f);
 assert.equal(f.reads(),2);
 assert.equal(publicSnapshotDigest(f.original),f.envelope.digest,'original persisted receipt is untouched');
 assert.ok(validDailySnapshot(f.original,now),'the raw generation remains structurally valid for refresh recovery');
});

test('a coalesced ledger read completing after review expiry projects at delivery time',async()=>{
 const f=fixture();let now=reviewEnd-1,release;
 const ledger={...f.ledger,read:()=>new Promise(resolve=>{release=resolve;})};
 const service=new ContinuousSnapshotService(ledger,noCollect,null,()=>now),one=service.read(),two=service.read();
 now=reviewEnd;release(structuredClone(f.envelope));
 assertCurrentProjection((await one).snapshot,f);assertCurrentProjection((await two).snapshot,f);
});

test('API bounds CDN lifetime to UTC review deadline and old ETag cannot return expired content',async()=>{
 const f=fixture();let now=reviewEnd-2500;const clock=()=>now;
 const before=response();await handleIceo(req(),before,async()=>structuredClone(f.original),clock);
 assert.equal(before.statusCode,200);assert.equal(before.headers['Cache-Control'],'public, max-age=0, s-maxage=2, must-revalidate');assert.equal(JSON.parse(before.body).cards.length,3);
 now=reviewEnd-500;const marginal=response();await handleIceo(req(),marginal,async()=>structuredClone(f.original),clock);assert.equal(marginal.headers['Cache-Control'],'no-store');
 now=reviewEnd;const after=response();await handleIceo(req({'if-none-match':before.headers.ETag}),after,async()=>structuredClone(f.original),clock);
 assert.equal(after.statusCode,200);assert.notEqual(after.headers.ETag,before.headers.ETag);assertCurrentProjection(JSON.parse(after.body),f);assert.equal(after.headers['Cache-Control'],'public, max-age=0, s-maxage=10, must-revalidate');
 const head=response();await handleIceo(req({},'HEAD'),head,async()=>structuredClone(f.original),clock);assert.equal(head.body,'');assert.equal(head.headers.ETag,after.headers.ETag);
});

test('all-expired rights leave no original content and are never cached publicly',async()=>{
 const f=fixture(true),clock=()=>reviewEnd;
 const service=new ContinuousSnapshotService(f.ledger,noCollect,null,clock);const current=await service.snapshot();assert.equal(current.state,'unavailable');assert.deepEqual(current.cards,[]);assert.ok(validTopicSnapshot(current,reviewEnd));
 const res=response();await handleIceo(req(),res,async()=>structuredClone(f.original),clock);assert.equal(res.statusCode,200);assert.equal(res.headers['Cache-Control'],'no-store');assert.deepEqual(JSON.parse(res.body).cards,[]);
});

test('current share card is clamped independently of a cached loader and healthy cards remain resolvable',()=>{
 const f=fixture(),ref=card=>({id:card.id,revision:card.contentHash});
 assert.ok(validTopicSnapshot(f.original,reviewEnd-1));
 assert.equal(currentCard(f.original,ref(f.old),reviewEnd-1,true).validUntil,reviewEnd);
 assert.equal(currentCard(f.original,ref(f.mixed),reviewEnd-1,true).validUntil,reviewEnd);
 assert.throws(()=>currentCard(f.original,ref(f.old),reviewEnd,true),{status:503,message:'CARD_EXPIRED'});
 assert.throws(()=>currentCard(f.original,ref(f.mixed),reviewEnd,true),{status:503,message:'CARD_EXPIRED'});
 assert.equal(currentCard(f.original,ref(f.safe),reviewEnd,true).card.id,f.safe.id);
});

function editionRequest(settings){const request=Readable.from([Buffer.from(JSON.stringify({settings}))]);return Object.assign(request,{method:'POST',url:'/api/edition',headers:{host:'www.dlkt.info',origin:'https://www.dlkt.info','x-dlkt-info-request':'edition-v1','content-type':'application/json'}});}
const editionRecords=edition=>[...edition.cards,...(edition.storyGroups??[]).flatMap(group=>group.related)];
test('edition API refuses a selected original crossing review expiry during asynchronous enrichment and keeps healthy records on retry',async()=>{
 const f=fixture();let now=reviewEnd-1,reads=0;
 const sourceUrl='https://github.com/nodejs/node/releases/tag/v22.1.0';
 const release={...article(70104,{now:generated}),id:hash(sourceUrl).slice(0,24),identity:sourceUrl,title:'Node.js v22.1.0',topic:'technology',kind:'software-release',sourceUrl,publisher:'Node.js',sourceIds:['nodejs'],version:'v22.1.0'};release.contentHash=hash(cardContent(release));
 const raw=snapshot([...f.original.cards,release],generated),settings={topics:['public-affairs','technology'],query:'',budget:25,mode:'briefing'};
 const deps={load:async()=>structuredClone(raw),environment:{NODE_ENV:'production'},now:()=>now,readInsight:async card=>{reads++;return emptyInsight(card,now,'unavailable','CONTROLLED_FIXTURE');}};
 const before=response();await handleEdition(editionRequest(settings),before,deps);assert.equal(before.statusCode,200);assert.ok(editionRecords(JSON.parse(before.body).edition).some(card=>card.id===f.old.id));
 assert.ok(reads>0,'controlled supported source enrichment must have run');
 const crossed=response();await handleEdition(editionRequest(settings),crossed,{...deps,readInsight:async card=>{now=reviewEnd;return emptyInsight(card,now,'unavailable','CONTROLLED_FIXTURE');}});
 assert.equal(crossed.statusCode,503);assert.deepEqual(JSON.parse(crossed.body),{error:'EDITION_UNAVAILABLE'});
 const after=response();await handleEdition(editionRequest(settings),after,deps);assert.equal(after.statusCode,200);
 const delivered=JSON.parse(after.body);assert.deepEqual(new Set(editionRecords(delivered.edition).map(card=>card.id)),new Set([f.safe.id,release.id]));
 assert.ok(!after.body.includes(f.old.sourceUrl)&&!after.body.includes(f.mixed.sourceUrl));
 assert.equal(delivered.edition.sourceCheckAt,raw.generatedAt);assert.equal(after.headers['Cache-Control'],'private, no-store');
});

test('current corpus-only share card and fallback independently enforce the original review cutoff',async()=>{
 const source=ICEO_SOURCES.find(entry=>entry.id==='gv-world');assert.ok(source);
 const deadline=Date.parse(source.rightsReviewBy+'T00:00:00.000Z')+86_400_000,created=deadline-3000;
 let now=deadline-1;
 const sourceUrl='https://globalvoices.org/2026/12/16/controlled-rights-fixture/';
 const card={...article(70105,{now:created}),id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,topic:source.topic,publisher:source.publisher,sourceIds:[source.id],dateLabel:'Published',byline:'Controlled fixture author',licenseUrl:source.feed.licenseUrl,attribution:source.attribution,boundary:source.feed.boundary};card.contentHash=hash(cardContent(card));
 assert.ok(validArchiveCard(card));
 const ref={id:card.id,revision:card.contentHash},corpus={lookup:async()=>({kind:'global',card})};
 const before=await resolveCurrentCard(async()=>assert.fail('exact corpus hit must not load compatibility snapshot'),ref,()=>now,true,corpus);
 assert.equal(before.validUntil,deadline);
 now=deadline;
 await assert.rejects(resolveCurrentCard(async()=>snapshot([card],created),ref,()=>now,true,corpus),{status:503,message:'CARD_EXPIRED'});
});
