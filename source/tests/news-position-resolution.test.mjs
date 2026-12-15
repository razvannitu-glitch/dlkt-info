import test from 'node:test';
import assert from 'node:assert/strict';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import * as contract from '../.build/src/iceo/news-page-contracts.js';
import {handleNewsPage} from '../.build/api/news-page.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {findCity} from '../.build/src/local/cities.js';
import {article,epoch,local,CorpusMemoryStore,NOW,iso,hash} from './fixtures/news-corpus.mjs';

const KEY='position-resolution-fixture-key-'.repeat(3);
const url='/api/news-page?lang=en&category=all&sourceScope=all&period=recent&selection=browse&lease=page2';
const query=(extra={})=>({...parseNewsPageRequest(url),...extra});
function fixture(cards,locals=[]){
 let now=NOW;
 const original=epoch(cards,locals),store=new CorpusMemoryStore([original]),service=new NewsPageService(store,KEY,()=>now);
 return {original,store,service,clock:()=>now,time(value){now=value;},publish(cards){
  const revision=store.epochs.size+1,newer=epoch(cards,[],{now,id:String(revision),revision});
  store.epochs.set(newer.epoch,newer);store.latest=newer.epoch;return newer;
 }};
}
const singletonCards=(count,stale=index=>index>=20&&index<40)=>Array.from({length:count},(_,index)=>article(index+1,{
 published:NOW-(index+1)*1000,observed:NOW-(stale(index)?3_597_000:0),
}));
const clone=value=>JSON.parse(JSON.stringify(value));
async function api(reader,path,clock,method='GET',headers={}){
 const response={headers:{},statusCode:0,body:'',setHeader(key,value){this.headers[key]=value;},end(body=''){this.body=body;}};
 await handleNewsPage({url:path,method,headers},response,reader,clock,async()=>{throw Error('No external fetch');},null);
 return response;
}
function groupedCards(count=25){
 return Array.from({length:count},(_,index)=>{
  const card={...article(index+1000,{published:NOW-1_000_000,observed:NOW-(index===0?3_597_000:0)}),
   title:'Researchers independently confirm a detailed quantum computing result at the international laboratory'};
  return {...card,contentHash:hash(cardContent(card))};
 });
}

test('page2 traverses a wholly expired middle batch while legacy still refuses expired originals',async()=>{
 const cards=singletonCards(45),reading=fixture(cards),before=JSON.stringify(reading.original);
 const legacyQuery=parseNewsPageRequest(url.replace('page2','page'));
 const legacy=await reading.service.read(legacyQuery);
 const first=await reading.service.read(query());
 assert.equal(first.resolution.from,0);assert.equal(first.resolution.to,20);
 assert.equal(first.resolution.entries.every(entry=>entry.outcome==='delivered'),true);
 reading.time(NOW+4000);
 await assert.rejects(reading.service.read({...legacyQuery,cursor:legacy.nextCursor}),/NEWS_EDITION_EXPIRED/u);
 const middle=await reading.service.read(query({cursor:first.nextCursor}));
 assert.equal(contract.validNewsPage(middle,reading.clock()),true);
 assert.equal(middle.items.length,0);assert.ok(middle.nextCursor);
 assert.equal(middle.resolution.from,20);assert.equal(middle.resolution.to,40);
 assert.equal(middle.resolution.checkedAt,iso(NOW+4000));
 assert.equal(middle.resolution.entries.every(entry=>entry.outcome==='unavailable'),true);
 for(const entry of middle.resolution.entries){
  assert.equal(entry.cause.reason,'evidence-expired');assert.equal(entry.cause.expiresAt,iso(NOW+3000));
  assert.ok(cards.some(card=>card.id===entry.cause.id&&card.sourceUrl===entry.cause.url&&card.contentHash===entry.cause.revision));
  assert.equal(entry.sources.length,1);assert.ok(entry.sourceReferencesCursor);
 }
 assert.equal(middle.expiresAt,first.editionExpiresAt,'unavailable evidence never shortens a delivery containing no current cards');
 const last=await reading.service.read(query({cursor:middle.nextCursor}));
 assert.equal(last.items.length,5);assert.equal(last.nextCursor,null);
 assert.equal(last.resolution.from,40);assert.equal(last.resolution.to,45);
 const entries=[...first.resolution.entries,...middle.resolution.entries,...last.resolution.entries];
 assert.deepEqual(entries.map(entry=>entry.position),Array.from({length:45},(_,index)=>index));
 assert.equal(new Set(entries.map(entry=>entry.key)).size,45);
 assert.equal(entries.filter(entry=>entry.outcome==='delivered').length,25);
 assert.equal(entries.reduce((sum,entry)=>sum+entry.sources.length,0),first.articleTotal);
 for(const page of [middle,last]){
  for(const field of ['epoch','revision','startedAt','editionExpiresAt','total','articleTotal','filteredTotal'])assert.equal(page[field],first[field]);
  assert.deepEqual(page.counts,first.counts);assert.deepEqual(page.coverage,first.coverage);
 }
 assert.equal(JSON.stringify(reading.original),before,'neither excluded sources nor edition timestamps are refreshed');
});

test('page2 negotiation and renewal markers are closed and bound to the signed cursor',async()=>{
 assert.equal(parseNewsPageRequest(url).positionLease,true);
 assert.equal(parseNewsPageRequest(url.replace('page2','page')).positionLease,undefined);
 assert.equal(parseNewsPageRequest(url+'&renew=1').positionLease,true);
 for(const suffix of ['lease=page3','lease=page2&selection=nf','lease=page2&geographicHome=1','lease=page2&lease=page2','renew=1','lease=page2&renew=2','lease=page2&renew=1&renew=1']){
  assert.throws(()=>parseNewsPageRequest('/api/news-page?lang=en&'+suffix),/NEWS_PAGE_QUERY_INVALID/u);
 }
 const reading=fixture(singletonCards(45,()=>false)),first=await reading.service.read(query());
 await assert.rejects(reading.service.read({...parseNewsPageRequest(url.replace('page2','page')),cursor:first.nextCursor}),/NEWS_CONTEXT_MISMATCH/u);
 const legacy=await reading.service.read(parseNewsPageRequest(url.replace('page2','page')));
 await assert.rejects(reading.service.read(query({cursor:legacy.nextCursor})),/NEWS_CONTEXT_MISMATCH/u);
 assert.throws(()=>parseNewsPageRequest(url+'&cursor='+encodeURIComponent(first.nextCursor)+'&renew=1'),/NEWS_PAGE_QUERY_INVALID/u);
});

test('exact independent reobservation delivers the original pinned positions without changing the order receipt',async()=>{
 const cards=singletonCards(45),reading=fixture(cards),first=await reading.service.read(query());
 reading.time(NOW+4000);
 reading.publish(cards.map((card,index)=>index>=20&&index<40?{...card,observedAt:iso(reading.clock())}:card));
 const middle=await reading.service.read(query({cursor:first.nextCursor}));
 assert.equal(middle.items.length,20);assert.equal(middle.resolution.entries.every(entry=>entry.outcome==='delivered'),true);
 assert.equal(middle.epoch,first.epoch);assert.equal(middle.startedAt,first.startedAt);assert.equal(middle.editionExpiresAt,first.editionExpiresAt);
 assert.equal(middle.items.every(item=>item.card.observedAt===iso(reading.clock())),true);
 assert.equal(cards[20].observedAt,iso(NOW-3_597_000));
});

test('missing or changed observations stay explicitly unavailable, while lookup failures remain errors',async()=>{
 for(const mode of ['absent','changed','not-reobserved','store-failure']){
  const cards=singletonCards(45),reading=fixture(cards),first=await reading.service.read(query());reading.time(NOW+4000);
  if(mode==='store-failure'){
   const originalRead=reading.store.read.bind(reading.store);
   reading.store.read=async id=>{if(id===undefined)throw Error('read outage');return originalRead(id);};
   await assert.rejects(reading.service.read(query({cursor:first.nextCursor})),/NEWS_CORPUS_UNAVAILABLE/u);continue;
  }
  const next=cards.filter((_,index)=>index<20||index>=40);
  if(mode!=='absent')for(let index=20;index<40;index++){
   let card={...cards[index],observedAt:iso(mode==='not-reobserved'?NOW-1000:reading.clock())};
   if(mode==='changed'){card.title+=' Corrected report';card.contentHash=hash(cardContent(card));}
   next.push(card);
  }
  reading.publish(next);
  const page=await reading.service.read(query({cursor:first.nextCursor}));
  assert.equal(page.items.length,0);assert.equal(page.resolution.entries.every(entry=>entry.outcome==='unavailable'),true);
  assert.equal(page.resolution.entries.every(entry=>entry.cause.reason==='evidence-expired'),true);
 }
});

test('unavailable groups retain every original through bounded historical plan references',async()=>{
 const grouped=groupedCards(25),cards=[...singletonCards(20,()=>false),...grouped],reading=fixture(cards);
 const first=await reading.service.read(query());assert.equal(first.total,21);
 reading.time(NOW+4000);
 const second=await reading.service.read(query({cursor:first.nextCursor}));
 assert.equal(second.items.length,0);assert.equal(second.resolution.entries.length,1);
 const entry=second.resolution.entries[0];assert.equal(entry.sources.length,25);assert.equal(entry.cause.id,grouped[0].id);
 const references=[];let cursor=entry.sourceReferencesCursor,pages=0;
 while(cursor){
  const page=await reading.service.readReferences(cursor);pages++;
  assert.equal(contract.validNewsPlanReferencesPage(page,reading.clock()),true);
  assert.equal(page.mode,'historical-plan');assert.equal(page.epoch,first.epoch);assert.equal(page.startedAt,first.startedAt);
  assert.ok(page.references.length<=20);assert.equal(page.offset,references.length);
  references.push(...page.references);cursor=page.nextCursor;
 }
 assert.equal(pages,2);assert.equal(references.length,25);
 assert.deepEqual(new Set(references.map(reference=>reference.url)),new Set(grouped.map(card=>card.sourceUrl)));
 assert.deepEqual(references.find(reference=>reference.id===grouped[0].id),{
  kind:'global',id:grouped[0].id,revision:grouped[0].contentHash,url:grouped[0].sourceUrl,publisher:grouped[0].publisher,
  publishedAt:grouped[0].date,observedAt:grouped[0].observedAt,expiresAt:iso(NOW+3000),
 });
 assert.equal(references.some(reference=>['sourceState','title','summary','body'].some(key=>Object.hasOwn(reference,key))),false);
 await assert.rejects(reading.service.readSources(entry.sourceReferencesCursor),/NEWS_CURSOR_INVALID/u);
 await assert.rejects(reading.service.readReferences(first.nextCursor),/NEWS_CURSOR_INVALID/u);
 const response=await api(reading.service,'/api/news-page?references='+encodeURIComponent(entry.sourceReferencesCursor),reading.clock);
 assert.equal(response.statusCode,200);assert.equal(response.headers['Cache-Control'],'no-store');
 assert.equal(JSON.parse(response.body).mode,'historical-plan');
 const injected=await api(reading.service,'/api/news-page?references='+encodeURIComponent(entry.sourceReferencesCursor)+'&url=https://private.example/',reading.clock);
 assert.equal(injected.statusCode,400);
});

test('strict resolution validation rejects gaps, duplicate originals, forged causes and current-card leakage',async()=>{
 const reading=fixture(singletonCards(45)),first=await reading.service.read(query());reading.time(NOW+4000);
 const page=await reading.service.read(query({cursor:first.nextCursor}));
 for(const mutate of [
  value=>{value.resolution.entries.pop();},
  value=>{value.resolution.entries[0].position++;},
  value=>{value.resolution.to++;},
  value=>{value.resolution.entries[1].sources=value.resolution.entries[0].sources;},
  value=>{value.resolution.entries[0].cause.id='0'.repeat(24);},
  value=>{value.resolution.entries[0].cause.expiresAt=iso(NOW+5000);},
  value=>{value.resolution.entries[0].cause.url='https://private.example/';},
  value=>{value.resolution.entries[0].cause.sourceState='verified';},
  value=>{value.resolution.entries[0].categories=['other','13000000'];},
  value=>{value.resolution.entries[0].primaryCategory='04000000';},
  value=>{value.resolution.checkedAt=iso(NOW+10000);},
  value=>{value.items=[first.items[0]];},
  value=>{delete value.editionExpiresAt;},
  value=>{delete value.resolution;},
 ]){const invalid=clone(page);mutate(invalid);assert.equal(contract.validNewsPage(invalid,reading.clock()),false);}
 const projection=contract.newsBrowseProjection(page,[]);assert.equal(projection.resolution,undefined);
 const invalidReference={version:'dlkt-news-references-1',references:[{sourceState:'verified'}]};
 assert.equal(contract.validNewsPlanReferencesPage(invalidReference,reading.clock()),false);
});

test('all-unavailable terminal batches remain accounted and whole-plan expiration is never extended',async()=>{
 const cards=singletonCards(25,index=>index>=20),reading=fixture(cards),first=await reading.service.read(query());reading.time(NOW+4000);
 const terminal=await reading.service.read(query({cursor:first.nextCursor}));
 assert.equal(terminal.items.length,0);assert.equal(terminal.resolution.from,20);assert.equal(terminal.resolution.to,25);
 assert.equal(terminal.nextCursor,null);assert.equal(contract.validNewsPage(terminal,reading.clock()),true);
 const referenceCursor=terminal.resolution.entries[0].sourceReferencesCursor;
 reading.time(NOW+3_600_000);
 await assert.rejects(reading.service.read(query({cursor:first.nextCursor})),/NEWS_EDITION_EXPIRED/u);
 await assert.rejects(reading.service.readReferences(referenceCursor),/NEWS_EDITION_EXPIRED/u);
});

test('renewal uses a distinct noncacheable head while ordinary anonymous heads keep their policy',async()=>{
 const reading=fixture(singletonCards(45,()=>false));
 const initial=await api(reading.service,url,reading.clock);assert.equal(initial.statusCode,200);
 assert.equal(initial.headers['Cache-Control'],'public, max-age=0, s-maxage=10, must-revalidate');assert.ok(initial.headers.ETag);
 reading.time(NOW+7000);
 const renewal=await api(reading.service,url+'&renew=1',reading.clock,'GET',{'if-none-match':'*'});
 assert.equal(renewal.statusCode,200);assert.equal(renewal.headers['Cache-Control'],'no-store');assert.equal(renewal.headers.ETag,undefined);
 assert.equal(JSON.parse(renewal.body).startedAt,JSON.parse(initial.body).startedAt,'an origin renewal reuses the accepted fixed plan for unchanged scope');
 assert.equal(JSON.parse(renewal.body).resolution.checkedAt,iso(reading.clock()),'current evidence is resolved again without extending the plan deadline');
 const legacy=await api(reading.service,url.replace('page2','page')+'&renew=1',reading.clock);
 assert.equal(legacy.statusCode,200);assert.equal(legacy.headers['Cache-Control'],'no-store');
});

test('concurrent ordinary heads adopt one immutable plan per unchanged full context and corpus',async()=>{
 const cards=singletonCards(45,()=>false),store=new CorpusMemoryStore([epoch(cards)]);
 const readers=Array.from({length:12},(_,index)=>new NewsPageService(store,KEY,()=>NOW+index*1000));
 const pages=await Promise.all(readers.map(reader=>reader.read(query())));
 assert.equal(new Set(pages.map(page=>page.startedAt)).size,1);assert.equal(new Set(pages.map(page=>page.editionExpiresAt)).size,1);
 assert.equal(new Set(pages.map(page=>page.nextCursor)).size,1);
 assert.equal(new Set(pages.map(page=>page.resolution.checkedAt)).size,12,'each origin response still evaluates current evidence at its own clock');
 for(const [index,page] of pages.entries())assert.equal(contract.validNewsPage(page,NOW+index*1000),true);
});

test('a pinned plan survives corpus purge using only exact current originals and keeps its fixed deadline',async()=>{
 const cards=singletonCards(45,()=>false),reading=fixture(cards);reading.time(NOW+3_000_000);
 const first=await reading.service.read(query()),started=first.startedAt,deadline=first.editionExpiresAt;
 assert.equal(deadline,iso(NOW+6_600_000));
 reading.time(NOW+3_660_000);
 const current=cards.map(card=>({...card,observedAt:iso(reading.clock())}));reading.publish(current);reading.store.epochs.delete('1');
 const middle=await reading.service.read(query({cursor:first.nextCursor}));
 assert.equal(middle.epoch,'1');assert.equal(middle.generatedAt,iso(NOW));assert.equal(middle.startedAt,started);assert.equal(middle.editionExpiresAt,deadline);
 assert.equal(middle.items.length,20);assert.equal(middle.resolution.entries.every(entry=>entry.outcome==='delivered'),true);
 assert.equal(contract.validNewsPage(middle,reading.clock()),true);
 assert.ok(Date.parse(middle.expiresAt)>NOW+3_600_000,'fresh delivery may outlive the purged corpus but never its source proof');
 const historical=await reading.service.readReferences(first.resolution.entries[0].sourceReferencesCursor);
 assert.equal(historical.references[0].observedAt,iso(NOW));assert.equal(historical.references[0].expiresAt,iso(NOW+3_600_000));
 assert.equal(historical.startedAt,started);assert.equal(historical.expiresAt,deadline);assert.equal(contract.validNewsPlanReferencesPage(historical,reading.clock()),true);
 const last=await reading.service.read(query({cursor:middle.nextCursor}));assert.equal(last.nextCursor,null);assert.equal(last.resolution.to,45);
 assert.equal(last.editionExpiresAt,deadline);assert.equal(reading.store.reads.some(id=>id==='1'),false,'page2 does not resurrect the expired historical corpus');
 reading.time(Date.parse(deadline));await assert.rejects(reading.service.read(query({cursor:middle.nextCursor})),/NEWS_EDITION_EXPIRED/u);
});

test('absence and changed originals with still-valid old proof have distinct newer-corpus witnesses',async()=>{
 for(const mode of ['absent','changed']){
  const cards=singletonCards(45,()=>false),reading=fixture(cards),first=await reading.service.read(query());reading.time(NOW+4000);
  const current=cards.filter((_,index)=>mode!=='absent'||index!==20).map((card,index)=>{
   if(mode!=='changed'||index!==20)return card;
   const next={...card,title:card.title+' Correction',observedAt:iso(reading.clock())};next.contentHash=hash(cardContent(next));return next;
  });
  const latest=reading.publish(current),page=await reading.service.read(query({cursor:first.nextCursor}));
  const entry=page.resolution.entries.find(value=>value.key==='article:'+cards[20].id);assert.equal(entry.outcome,'unavailable');
  assert.equal(entry.cause.reason,mode==='absent'?'not-in-current-corpus':'original-changed');
  assert.deepEqual(entry.cause.witness,{epoch:latest.epoch,revision:latest.revision,generatedAt:latest.generatedAt});
  assert.ok(Date.parse(entry.cause.expiresAt)>reading.clock());assert.equal(page.items.length,19);
  assert.equal(contract.validNewsPage(page,reading.clock()),true);
  if(mode==='changed')assert.notEqual(entry.cause.originalImmutableDigest,entry.cause.currentImmutableDigest);
  const forged=clone(page);delete forged.resolution.entries.find(value=>value.outcome==='unavailable').cause.witness;
  assert.equal(contract.validNewsPage(forged,reading.clock()),false);
  const expired=clone(page);const cause=expired.resolution.entries.find(value=>value.outcome==='unavailable').cause;
  delete cause.witness;delete cause.originalImmutableDigest;delete cause.currentImmutableDigest;cause.reason='evidence-expired';
  assert.equal(contract.validNewsPage(expired,reading.clock()),false,'a still-valid old deadline cannot be relabeled expired');
 }
});

test('category positions and geographic packages account for unavailable members without moving their full ordinals',async()=>{
 const categories=['04000000','07000000','13000000'];
 const cards=Array.from({length:75},(_,index)=>article(index+1,{category:categories[index%3],published:NOW-(index+1)*1000,observed:NOW-3_597_000}));
 const reading=fixture(cards),selected={countryCode:'US',geographicHome:true,filter:'13000000'};
 const first=await reading.service.read(query(selected));assert.equal(first.filteredTotal,25);assert.equal(first.total,75);
 reading.time(NOW+4000);
 const last=await reading.service.read(query({...selected,cursor:first.nextCursor}));
 assert.equal(last.items.length,0);assert.equal(last.resolution.from,20);assert.equal(last.resolution.to,25);
 assert.equal(last.nextCursor,null);assert.deepEqual(last.counts,first.counts);assert.deepEqual(last.geographicPackages,first.geographicPackages);
 assert.equal(contract.validNewsPage(last,reading.clock()),true);
 const entries=[...first.resolution.entries,...last.resolution.entries];
 assert.equal(entries.every(entry=>entry.categories.includes('13000000')),true);
 assert.equal(entries.every((entry,index)=>index===0||entry.editionPosition>entries[index-1].editionPosition),true);
 assert.ok(entries.some(entry=>entry.editionPosition!==entry.position));
 const forged=clone(last);forged.resolution.entries[0].scope='national';assert.equal(contract.validNewsPage(forged,reading.clock()),false);
});

test('byte-limited page2 keeps whole resolution entries, required originals and the exact next ordinal together',async()=>{
 const places=['Bucuresti','Cluj','Brasov','Sibiu','Constanta','Timisoara','Oradea','Arad','Iasi','Braila','Galati','Bacau','Suceava','Deva','Alba','Tulcea','Botosani','Ploiesti','Pitesti','Satu Mare'];
 const records=places.flatMap((place,index)=>Array.from({length:5},(_,part)=>{
  const id=7000+index*5+part,base=article(id,{language:part===3?'ro':'en'}),section=part===2?'Science':'Education';
  if(part===1){base.sourceUrl='https://www.theguardian.com/world/2026/nov/22/nf-hotel-fire-'+id;base.identity=base.sourceUrl;base.id=hash(base.sourceUrl).slice(0,24);base.publisher='The Guardian';}
  const card={...base,title:'Hotelul '+(part===1?'':'Meridian ')+'din '+place+' arde. '+(part===3?'Pompierii au evacuat toate persoanele din clădire și au închis strada pentru a stinge incendiul.':'記'.repeat(1400)),
   sourceIds:part===1?['news-unclassified','editorial-frontpage']:['news-unclassified'],date:iso(NOW-(part===1?1000:10000+part*1000)),boundary:'日'.repeat(3900),attribution:'文'.repeat(3900),
   articleSubject:{basis:'publisher-jsonld',articleUrl:base.sourceUrl,sections:[section],keywords:[]}};
  card.contentHash=hash(cardContent(card));return card;
 }));
 const reading=fixture(records),selected={language:'ro',filter:'13000000'},entries=[];let cursor=null,pages=0;
 do{
  const page=await reading.service.read(query({...selected,cursor}));assert.equal(contract.validNewsPage(page,reading.clock()),true);
  assert.ok(Buffer.byteLength(JSON.stringify(page))<=contract.NEWS_MAX_RESPONSE_BYTES);assert.equal(page.resolution.from,entries.length);
  if(pages++===0){assert.ok(page.nextCursor);assert.ok(page.resolution.entries.length<20);assert.ok(page.resolution.nextEntryBytes);
   const forged=clone(page);delete forged.resolution.nextEntryBytes;assert.equal(contract.validNewsPage(forged,reading.clock()),false);}
  assert.equal(page.items.length,page.resolution.entries.length);entries.push(...page.resolution.entries);cursor=page.nextCursor;
 }while(cursor);
 assert.equal(entries.length,20);assert.equal(new Set(entries.map(entry=>entry.key)).size,20);
 assert.equal(entries.reduce((count,entry)=>count+entry.sources.length,0),records.length);
});

test('local historical references preserve the admitted publisher URL and publication clock tolerance',async()=>{
 const localEntry=local(25,{published:NOW+60_000}),reading=fixture([],[localEntry]);
 const selected={language:'ro',cityId:localEntry.city.id,countryCode:'RO',cityConfirmed:true,geographicHome:true};
 const first=await reading.service.read(query(selected));assert.equal(first.total,25);
 reading.time(NOW+300001);
 const last=await reading.service.read(query({...selected,cursor:first.nextCursor}));
 assert.equal(last.items.length,0);assert.equal(last.resolution.entries.length,5);
 const entry=last.resolution.entries[0];assert.equal(entry.cause.kind,'local');assert.equal(entry.cause.reason,'evidence-expired');
 const page=await reading.service.readReferences(entry.sourceReferencesCursor);
 assert.equal(contract.validNewsPlanReferencesPage(page,reading.clock(),findCity(localEntry.city.id)),true);
 assert.equal(page.references[0].publishedAt,iso(NOW+60_000));
 assert.equal(page.references[0].url,entry.cause.url);assert.ok(page.references[0].url.startsWith('https://b365.ro/'));
});

test('only an attested previous schema yields the initial page2 not-ready response; existing cursors never downgrade',async()=>{
 const reading=fixture(singletonCards(45,()=>false)),initial=await reading.service.read(query());
 reading.store.plans.capability=async()=>'previous-schema';
 const response=await api(reading.service,url,reading.clock);
 assert.equal(response.statusCode,409);assert.deepEqual(JSON.parse(response.body),{error:'NEWS_POSITION_LEASE_NOT_READY'});
 assert.equal(response.headers['Cache-Control'],'no-store');
 const legacy=await api(reading.service,url.replace('page2','page'),reading.clock);assert.equal(legacy.statusCode,200);
 const continuation=await reading.service.read(query({cursor:initial.nextCursor}));assert.equal(continuation.positionLease,true);assert.equal(continuation.resolution.from,20);
 reading.store.plans.capability=async()=>{throw Error('schema read timeout');};
 const failed=await api(reading.service,url,reading.clock);assert.equal(failed.statusCode,503);assert.deepEqual(JSON.parse(failed.body),{error:'NEWS_CORPUS_UNAVAILABLE'});
 delete reading.store.plans.capability;
 const unknown=await api(reading.service,url,reading.clock);assert.equal(unknown.statusCode,503);
});
