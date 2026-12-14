import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import * as audit from '../../scripts/qa-edition-readings.mjs';
import {pendingReviewedReadings,pendingFrenchOriginals,pendingMultilingualReadings,buildReviewedCatalog,reusePreparedEditionReadings} from '../../scripts/prepare-reviewed-readings.mjs';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {findCity} from '../.build/src/local/cities.js';
import {newsEditionPageQuery,normalizeNewsEditionContext} from '../public/news-edition-context.js';
import {validNewsPage} from '../public/news-page-contracts.js';
import {article,epoch,CorpusMemoryStore,NOW,hash} from './fixtures/news-corpus.mjs';

const city=findCity('683506'),release={gitCommitSha:'a'.repeat(40),manifestSha256:'b'.repeat(64)};
const key='actual-editorial-capture-fixture-signing-key-'.repeat(2);
const singletonCards=()=>Array.from({length:45},(_,index)=>article(index+1,{published:NOW-(index+1)*1000,
 observed:NOW-(index>=20&&index<40?3597000:0)}));
function fixture(cards,{language='ro',step=6000}={}){
 let now=NOW;
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),key,()=>now);
 const context=normalizeNewsEditionContext({language,cityId:city.id,city,countryCode:city.countryCode,cityConfirmed:true,
  geographicHome:true,filter:'all',period:'recent',sourceScope:'all',selection:'browse',pageLease:true,positionLease:true});
 const request=newsEditionPageQuery(context,null).toString(),query=parseNewsPageRequest('/api/news-page?'+request);
 const requests=[],sourceRequests=[];
 return {city,request,clock:()=>now,requests,sourceRequests,
  async readPage(cursor){requests.push(cursor);if(cursor!==null)now+=step;return service.read({...query,cursor});},
  async readSources(cursor){sourceRequests.push(cursor);now+=10;return service.readSources(cursor);}};
}
async function envelope(reading){
 const pages=[];let cursor=null;
 do{
  const page=await reading.readPage(cursor),record={cursor,receivedAt:reading.clock(),page,sources:[]};
  for(const item of page.items){
   if(!item.story?.nextSourcesCursor)continue;
   const response={itemKey:item.key,pages:[]};let sourceCursor=item.story.nextSourcesCursor;
   do{const sourcePage=await reading.readSources(sourceCursor);response.pages.push({cursor:sourceCursor,receivedAt:reading.clock(),page:sourcePage});sourceCursor=sourcePage.nextCursor;}while(sourceCursor!==null);
   record.sources.push(response);
  }
  pages.push(record);cursor=page.nextCursor;
 }while(cursor!==null);
 return {version:'dlkt-reading-edition-capture-1',release,request:reading.request,city,pages};
}
function groupedCards(title='COP31: New draft deal aims to avert collapse of talks at climate summit'){return Array.from({length:27},(_,index)=>{
 const card={...article(index+1000,{published:NOW-10000}),title};
 return {...card,contentHash:hash(cardContent(card))};
});}
const emptyCatalog=locale=>({version:1,locale,rows:[]});

test('actual page2 walk accounts a late unavailable-only batch and records unmodified responses at receipt time',async()=>{
 const reading=fixture(singletonCards()),receipts=[],seen=[];
 const result=await audit.walkReadingEdition(reading.readPage,async page=>seen.push(JSON.stringify(page)),
  {city,clock:reading.clock,readSources:reading.readSources,onPageReceipt:record=>receipts.push(record)});
 assert.equal(result.events,45);assert.equal(result.deliveredEvents,25);assert.equal(result.unavailableEvents,20);
 assert.equal(result.originals,45);assert.equal(result.deliveredOriginals,25);assert.equal(result.unavailableOriginals,20);
 assert.equal(receipts.length,3);assert.equal(receipts[1].page.items.length,0);assert.ok(receipts[1].page.nextCursor);
 assert.deepEqual(receipts.map(record=>JSON.stringify(record.page)),seen);
 assert.equal(receipts[1].receivedAt,NOW+6000);assert.equal(receipts[2].receivedAt,NOW+12000);
 assert.deepEqual(reading.requests,[null,receipts[0].page.nextCursor,receipts[1].page.nextCursor]);
});

test('actual page2 capture feeds pending and all thirty denominators without creating text for unavailable positions',async()=>{
 const reading=fixture(singletonCards()),capture=await envelope(reading),before=JSON.stringify(capture);
 assert.equal(validNewsPage(capture.pages[1].page,NOW,city),false,'the old startedAt check rejects a valid late response');
 const pending=await pendingReviewedReadings(capture);
 assert.equal(pending.length,45);const unavailable=pending.filter(row=>row.reason==='source-unavailable');
 assert.equal(unavailable.length,20);
 for(const row of unavailable){assert.equal(row.evidenceSha256,null);assert.equal(row.sourceIdentities.length,1);
  assert.equal(row.cause.reason,'evidence-expired');for(const field of ['title','summary','url','publisher','sourceUrls'])assert.equal(Object.hasOwn(row,field),false,field);}
 const multi=await pendingMultilingualReadings(capture,emptyCatalog);
 assert.equal(multi.eventCount,45);assert.equal(multi.requiredPairs,45*30);assert.equal(multi.missingPairs,45*30);
 assert.equal(multi.pending.filter(row=>row.reason==='source-unavailable').length,20);
 assert.equal(JSON.stringify(capture),before,'no page, timestamp or original is rewritten');
});

test('complete signed source continuations beyond twenty originals reach authoring while the raw preview stays partial',async()=>{
 const reading=fixture(groupedCards()),capture=await envelope(reading),record=capture.pages[0],item=record.page.items[0];
 assert.equal(record.page.total,1);assert.equal(item.story.basis,'shared-event');assert.equal(item.story.sourceTotal,27);assert.equal(record.sources[0].pages.length,2);
 assert.equal(record.sources[0].pages[0].page.sources.length,20);assert.ok(item.story.nextSourcesCursor);
 const all=[item,...item.story.related,...record.sources[0].pages.flatMap(receipt=>receipt.page.sources)],before=JSON.stringify(capture);
 const [pending]=await pendingReviewedReadings(capture);
 assert.equal(pending.evidenceSha256,await reviewedEvidenceDigest(all));assert.equal(pending.sourceUrls.length,27);
 const draft={url:item.card.sourceUrl,evidenceSha256:pending.evidenceSha256,
  title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',
  summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.',
  evidence:all.map(source=>({url:source.card.sourceUrl,note:'Articolul identifică informația verificată.'}))};
 const catalog=await buildReviewedCatalog(capture,[draft]);
 assert.equal(catalog.rows[0].evidenceSha256,pending.evidenceSha256);assert.equal(catalog.rows[0].evidence.length,27);
 assert.equal(JSON.stringify(capture),before);
});

test('complete-capture consumers reject changed or incomplete cursor, membership, receipt and release evidence',async()=>{
 const original=await envelope(fixture(groupedCards()));
 for(const alter of [
  capture=>{capture.pages[0].sources[0].pages[0].cursor='wrong.'+'a'.repeat(43);},
  capture=>{capture.pages[0].sources[0].pages.pop();},
  capture=>{capture.pages[0].sources[0].pages[1].page.sources[0].card.contentHash='c'.repeat(64);},
  capture=>{capture.pages[0].sources[0].pages[1].receivedAt=NOW-1;},
  capture=>{capture.pages[0].sources.push(structuredClone(capture.pages[0].sources[0]));},
  capture=>{capture.release.manifestSha256='unknown';},
 ]){const capture=structuredClone(original);alter(capture);await assert.rejects(pendingReviewedReadings(capture));}
 const pages=await envelope(fixture(singletonCards()));
 for(const alter of [capture=>{capture.pages.pop();},capture=>{capture.pages[1].cursor=capture.pages[0].cursor;},
  capture=>{capture.pages[1].receivedAt=NOW;},capture=>{capture.pages[2].page.counts['13000000']++;},
  capture=>{capture.pages[1].page.resolution.entries.pop();}]){
  const capture=structuredClone(pages);alter(capture);await assert.rejects(pendingReviewedReadings(capture));
 }
});

test('CLI persists the complete capture and authoring CLI reads it; a failed traversal never emits a complete capture',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'dlkt-page2-capture-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const reading=fixture(groupedCards()),capture=await envelope(reading);
 const file=audit.writeEditionCapture(dir,capture);assert.equal(file,join(dir,'capture.json'));
 assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),capture);
 const program=fileURLToPath(new URL('../../scripts/prepare-reviewed-readings.mjs',import.meta.url));
 const pending=JSON.parse(execFileSync(process.execPath,[program,'--pending',file],{encoding:'utf8'}));
 assert.equal(pending.length,1);assert.equal(pending[0].sourceUrls.length,27);assert.match(pending[0].evidenceSha256,/^[a-f0-9]{64}$/u);
 const incomplete=structuredClone(capture);incomplete.pages[0].sources[0].pages.pop();
 const other=mkdtempSync(join(tmpdir(),'dlkt-page2-incomplete-'));t.after(()=>rmSync(other,{recursive:true,force:true}));
 assert.throws(()=>audit.writeEditionCapture(other,incomplete));
 assert.throws(()=>readFileSync(join(other,'capture.json')),{code:'ENOENT'});
 let visits=0;const broken=fixture(singletonCards());
 await assert.rejects(audit.walkReadingEdition(async cursor=>{if(cursor)throw Error('HTTP_503');return broken.readPage(cursor);},async()=>{visits++;},
  {city,clock:broken.clock,readSources:broken.readSources}),/HTTP_503/u);
 assert.equal(visits,1);
});

test('legacy raw arrays retain their existing partial membership semantics',async()=>{
 const capture=await envelope(fixture(groupedCards()));
 const page=structuredClone(capture.pages[0].page);delete page.positionLease;delete page.resolution;delete page.editionExpiresAt;
 const [pending]=await pendingReviewedReadings([page]);assert.equal(pending.reason,'incomplete-membership');assert.equal(pending.evidenceSha256,null);
});


test('the actual audit preserves unavailable geographic slots and writes its own complete capture for authoring',async t=>{
 const reading=fixture(singletonCards()),pages=[],positions=[];
 const metrics=await audit.auditEdition('ro',city,undefined,reading.readPage,reading.clock,false,
  {readSources:reading.readSources,onPageReceipt:record=>pages.push(record),onEvent:event=>positions.push(event.position)});
 assert.deepEqual(positions,[...Array.from({length:20},(_,index)=>index+1),41,42,43,44,45]);
 assert.equal(metrics.readingCoverage.totalCards,45);assert.equal(metrics.readingCoverage.completeCards,0);
 assert.equal(metrics.unavailable.length,20);assert.equal(metrics.reasons['source-unavailable/source-unavailable'],20);
 const capture={version:'dlkt-reading-edition-capture-1',release,request:reading.request,city,pages};
 const dir=mkdtempSync(join(tmpdir(),'dlkt-audited-capture-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=audit.writeEditionCapture(dir,capture);
 assert.equal((await pendingReviewedReadings(JSON.parse(readFileSync(file,'utf8')))).length,45);
 assert.equal(audit.editionExitCode(false,'incomplete','unresolved-in-edition'),2);
 await assert.rejects(pendingReviewedReadings(pages.map(record=>record.page)),/completed-response receipts/u);
});

test('complete membership of matching headlines never invents a shared-event authoring digest',async()=>{
 const capture=await envelope(fixture(groupedCards('Researchers independently confirm a detailed quantum computing result at the international laboratory')));
 assert.equal(capture.pages[0].page.items[0].story.basis,'matching-headlines');
 const [pending]=await pendingReviewedReadings(capture);assert.equal(pending.sourceUrls.length,27);
 assert.equal(pending.reason,'matching-headlines');assert.equal(pending.evidenceSha256,null);
});

test('historical completed receipts do not renew the evidence for provider-cache work',async()=>{
 const capture=await envelope(fixture(groupedCards())),before=JSON.stringify(capture);let calls=0;
 assert.equal((await pendingReviewedReadings(capture)).length,1);
 await assert.rejects(reusePreparedEditionReadings(capture,'ro',emptyCatalog('ro'),{readPrepared(){calls++;throw Error('Unexpected cache call');}},
  {clock:()=>NOW+3600001}),/requires a current all-source capture/u);
 assert.equal(calls,0);assert.equal(JSON.stringify(capture),before);
});


test('the French pending entry point retains unavailable positions from a complete capture',async()=>{
 const capture=await envelope(fixture(singletonCards(),{language:'fr'}));
 const pending=await pendingFrenchOriginals(capture);
 assert.equal(pending.length,45);assert.equal(pending.filter(row=>row.reason==='source-unavailable').length,20);
});
