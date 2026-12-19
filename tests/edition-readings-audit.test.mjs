import assert from 'node:assert/strict';
import test from 'node:test';
import {editionOptions, traceEditionEvent} from '../scripts/qa-event-trace.mjs';
import {availableReadingField} from '../scripts/qa-reading-language.mjs';
import {NEWS_PAGE_VERSION, NEWS_STORY_SOURCES_VERSION, validNewsPage, newsCitationKeys} from '../source/public/news-page-contracts.js';
import {NEWS_CATEGORIES, newsCategory} from '../source/public/news-taxonomy.js';
import {auditEdition, editionExitCode, walkReadingEdition} from '../scripts/qa-edition-readings.mjs';

const item = index => ({kind:'global',key:'event-'+index,card:{id:String(index),identity:String(index),sourceUrl:'https://test.example/'+index}});
const first = {epoch:'42',revision:7,startedAt:'2026-12-08T16:00:00.000Z',expiresAt:'2026-12-08T16:03:00.000Z',
  total:21,filteredTotal:21,articleTotal:22,items:Array.from({length:20},(_,i)=>item(i)),nextCursor:'signed-next'};
const last = {...first,items:[{...item(20),story:{key:'shared-20',sourceTotal:2,related:[item(21)],nextSourcesCursor:null}}],nextCursor:null};
const walk = pages => walkReadingEdition(async cursor => {
  assert.ok(cursor === null || cursor === first.nextCursor, 'cursor must come from the preceding response');
  return cursor === null ? pages[0] : pages[1];
}, async () => {}, {clock:() => Date.parse(first.startedAt)});

test('one short terminal page completes the full denominator and counts grouped originals once', async () => {
  const result = await walk([first,last]);
  assert.equal(result.pages,2); assert.equal(result.events,21); assert.equal(result.originals,22);
});

test('a changed edition or lease and a repeated original cannot be credited to a frozen edition', async () => {
  for (const change of [{epoch:'43'}, {revision:8}, {expiresAt:'2026-12-08T16:08:00.000Z'}])
    await assert.rejects(walk([first,{...last,...change}]),/PUBLIC_EDITION_CHANGED/u);
  await assert.rejects(walk([first,{...last,items:[item(0)]}]),/PUBLIC_EDITION_DUPLICATE_EVENT/u);
  await assert.rejects(walk([first,{...last,items:[{...item(20),card:item(0).card}]}]),/PUBLIC_EDITION_DUPLICATE_ORIGINAL/u);
});

test('early exhaustion, impossible continuation, or missing originals fails without a completed report', async () => {
  await assert.rejects(walk([{...first,nextCursor:null}]),/PUBLIC_EDITION_INCOMPLETE/u);
  await assert.rejects(walk([first,{...last,items:[item(20)]}]),/PUBLIC_EDITION_ORIGINALS_INCOMPLETE/u);
  await assert.rejects(walk([first,{...last,items:[],nextCursor:first.nextCursor}]),/PUBLIC_EDITION_BAD_CURSOR/u);
});

test('API availability keeps each unavailable original in the denominator, with a cause for both fields', () => {
  const reading={language:'en',title:'A new programme for local schools',summary:null};
  assert.equal(availableReadingField(reading,'title','ro'),'foreign-original');
  assert.equal(availableReadingField(reading,'summary','ro'),'missing');
  assert.equal(availableReadingField({...reading,summary:reading.title},'summary','ro'),'repeated-title');
  assert.equal(availableReadingField({...reading,brief:{title:'Revizuit',summary:'Verificat'}},'summary','ro'),'reviewed');
  assert.equal(availableReadingField({...reading,language:null},'title','ro'),'unknown-source-language');
});

const now = Date.parse(first.startedAt);
const city = {id:'2643743',name:'London',country:'United Kingdom',countryCode:'GB',region:'England',lat:51.51,lon:-0.13,timezone:'Europe/London'};
const token = n => 'cursor'+n+'.'+'a'.repeat(43);
function source(index) {
  const url = 'https://www.dw.com/en/controlled-story/a-'+(12345000+index);
  const card = {id:index.toString(16).padStart(24,'0'),identity:url,kind:'publication',topic:'other',title:'Quantum computing research result',
    date:first.startedAt,dateLabel:'Published',observedAt:first.startedAt,sourceUrl:url,publisher:'DW',attribution:'Source: DW.',
    sourceIds:['news-unclassified'],contentHash:'f'.repeat(64),boundary:'Controlled fixture.',sourceState:'verified',version:null,deadline:null};
  return {kind:'global',card};
}
function asItem(original) {
  const {card} = original;
  return {...original,key:'article:'+card.id,category:newsCategory(card),nf:{version:'dlkt-nf-1',development:1,essential:false,localReference:false,
    relevance:0,discovered:false,headline:0,frontpage:false,publishedAt:card.date,sourceId:card.id}};
}
function sourceCapture() {
  const sources=Array.from({length:6},(_,i)=>source(i));
  sources.at(-1).card.summary='A distinct summary on the last original.';
  const group={...asItem(sources[0]),story:{key:'story:'+'b'.repeat(64),basis:'shared-event',related:sources.slice(1,4),
    sourceTotal:sources.length,nextSourcesCursor:token(1),citationKeys:newsCitationKeys(sources)}};
  const singleton=asItem(source(9));
  const context={epoch:'42',revision:7,generatedAt:first.startedAt,startedAt:first.startedAt,expiresAt:first.expiresAt,
    cityId:city.id,countryCode:city.countryCode,cityConfirmed:true,sourceScope:'all',language:'en',period:'recent',day:null,filter:'all'};
  const counts=Object.fromEntries(['other',...NEWS_CATEGORIES.map(category=>category.id)].map(id=>[id,0]));
  counts[group.category??'other']=2;
  const page={...context,version:NEWS_PAGE_VERSION,coverage:{national:0,local:0,international:2},geographicPackages:{local:[],national:[],international:[1,1]},
    total:2,filteredTotal:2,articleTotal:7,items:[singleton,group],counts,nextCursor:null};
  assert.ok(validNewsPage(page,now,city),'valid edition before source continuations');
  const response=offset=>({...context,version:NEWS_STORY_SOURCES_VERSION,storyKey:group.story.key,offset,sourceTotal:sources.length,
    sources:[sources[offset]],nextCursor:offset===4?token(2):null});
  const run=(readSources,onEvent,clock=()=>now)=>auditEdition('en',city,undefined,async()=>page,clock,false,{readSources,onEvent});
  return {page,sources,singleton,response,run};
}

test('a source continuation that expires cannot be counted from its declaration',async()=>{
  const {run}=sourceCapture();
  let requests=0;
  await assert.rejects(run(async()=>{requests++;throw Error('PUBLIC_EDITION_HTTP_410');}),/PUBLIC_EDITION_HTTP_410/u);
  assert.equal(requests,1);
});

test('the complete capture visits every signed continuation in order and preserves the selected reading',async()=>{
  const {run,sources,response,page}=sourceCapture(),tokens=[],events=[];
  const result=await run(async cursor=>{
    tokens.push(cursor);
    return response(cursor===token(1)?4:5);
  },event=>events.push(event));
  assert.deepEqual(tokens,[token(1),token(2)]);
  assert.equal(result.edition.originals,7);
  const queued = result.missing.find(row => row.key === page.items[1].story.key);
  assert.deepEqual(queued.sourceUrls, sources.map(source => source.card.sourceUrl));
  assert.equal(queued.evidenceSha256, null, 'source traversal alone does not approve a new editorial reading');
  assert.deepEqual(events.map(event=>event.index),[0,1]);
  assert.equal(events[1].page,page);
  assert.equal(events[1].item,page.items[1]);
  assert.deepEqual(events[1].sources,sources);
  assert.equal(events[1].summaryStatus,'missing','an original on the last source page does not become the displayed summary');
  assert.deepEqual(result.sourceSummaries,{present:1,absent:1,additionalOriginalsNotInspected:0});
});

test('replacement story, lease, cursor loop, missing continuation and cross-card duplicate prevent a complete capture',async()=>{
  const {run,response,singleton,page}=sourceCapture();
  for(const change of [{epoch:'43'},{storyKey:'story:'+'c'.repeat(64)},{offset:5},{sourceTotal:7},{nextCursor:null},{nextCursor:token(1)}]){
    await assert.rejects(run(async()=>({...response(4),...change})),/PUBLIC_EDITION_STORY_SOURCES/u);
  }
  await assert.rejects(run(async cursor=>cursor===token(1)?response(4):{...response(5),sources:[{kind:singleton.kind,card:singleton.card}]}),
    /PUBLIC_EDITION_DUPLICATE_ORIGINAL/u);
  let expired=false;
  await assert.rejects(run(async()=>{expired=true;return response(4);},undefined,()=>expired?Date.parse(page.expiresAt):now),
    /PUBLIC_EDITION_(?:STORY_SOURCES|INVALID_OR_EXPIRED)/u);
});

test('aggregate publisher, topic and category claims must be evidenced by the complete group',async()=>{
  const {page,run,response} = sourceCapture();
  const group = page.items[1], read = async cursor => response(cursor===token(1)?4:5);
  group.story.citationKeys = [...group.story.citationKeys,'publisher:uncited'].sort();
  assert.ok(validNewsPage(page,now,city),'permitted until all originals are available');
  await assert.rejects(run(read),/PUBLIC_EDITION_STORY_CITATIONS/u);
  delete group.story.citationKeys;
  const additional = NEWS_CATEGORIES.find(category=>category.id!==group.category).id;
  group.story.categories=[group.category,additional];
  page.primaryCounts={...page.counts};
  page.counts[additional]=1;
  assert.ok(validNewsPage(page,now,city),'a category evidenced only on a potential continuation is provisionally valid');
  await assert.rejects(run(read),/PUBLIC_EDITION_STORY_SOURCES/u);
});

test('an exact URL on the final source page identifies its event, classification and edition slot', async () => {
  const {page, run, response, sources} = sourceCapture();
  const url = sources.at(-1).card.sourceUrl;
  const trace = traceEditionEvent(url);
  const audit = await run(async cursor => response(cursor === token(1) ? 4 : 5), trace.onEvent);
  const result = trace.result(audit.edition.events);
  assert.equal(result.matchedOriginalUrl, url);
  assert.equal(result.representativeUrl, sources[0].card.sourceUrl);
  assert.equal(result.eventKey, page.items[1].story.key);
  assert.equal(result.groupingBasis, 'shared-event');
  assert.deepEqual([result.position, result.round, result.geographicPackage], [2, 2, 'international']);
  assert.deepEqual([result.originalCount, result.publisherCount], [6, 1]);
  assert.deepEqual(result.originals.map(({url, revision}) => [url,revision]), sources.map(({card}) => [card.sourceUrl,card.contentHash]));
  assert.equal(result.displayedCategory, page.items[1].category ?? 'other');
  assert.equal(result.reading.summaryStatus, 'missing');
  assert.equal(result.reading.locale, page.language);
  assert.equal(result.reading.nativeCandidateId, page.items[1].card.id);
  assert.equal(result.reading.nativeCandidateRevision, page.items[1].card.contentHash);
  assert.deepEqual(result.orderEvidence, page.items[1].nf);
});

test('an absent URL is scoped to a complete selection and a wrong package cannot issue a trace', async () => {
  const {page, run, response, singleton} = sourceCapture();
  const read = async cursor => response(cursor === token(1) ? 4 : 5);
  const trace = traceEditionEvent(singleton.card.sourceUrl + '?different=1');
  await run(read, trace.onEvent);
  assert.deepEqual(trace.result(2), {status:'absent-from-edition'});
  const incomplete = traceEditionEvent(singleton.card.sourceUrl);
  assert.throws(() => incomplete.result(2), /EVENT_TRACE_INCOMPLETE/u);
  const misplaced = {...page, geographicPackages:{local:[1], national:[], international:[1]}};
  await assert.rejects(auditEdition('en', city, undefined, async () => misplaced, () => now, false, {readSources:read}), /PUBLIC_EDITION_INVALID_OR_EXPIRED/u);
});

test('operator options keep existing modes and admit one exact HTTPS original', () => {
  const url = 'https://www.bbc.com/news/articles/example?edition=2';
  assert.deepEqual(editionOptions([]), {daily:false, eventUrl:null, requireComplete:false});
  assert.deepEqual(editionOptions(['--daily']), {daily:true, eventUrl:null, requireComplete:false});
  for (const args of [['--daily','--event-url',url],['--event-url',url,'--daily']])
    assert.deepEqual(editionOptions(args), {daily:true, eventUrl:url, requireComplete:false});
  for (const args of [['--daily','--daily'],['--event-url'],['--event-url',url,'--event-url',url],['--unknown']])
    assert.throws(() => editionOptions(args));
  for (const value of ['http://example.com/x','https:example.com/x',url+'#section','https://user:pw@example.com/x',url+' '])
    assert.throws(() => editionOptions(['--event-url',value]), /EXPECTED_EXACT_HTTPS_ORIGINAL_URL/u);
});

test('strict reading coverage can be requested for the daily edition or recent collection', () => {
  const url = 'https://www.bbc.com/news/articles/example';
  assert.deepEqual(editionOptions(['--require-complete']), {daily:false, eventUrl:null, requireComplete:true});
  assert.deepEqual(editionOptions(['--event-url',url,'--require-complete','--daily']), {daily:true, eventUrl:url, requireComplete:true});
  assert.throws(() => editionOptions(['--require-complete','--require-complete']));
});

test('edition coverage credits same-card title and summary pairs and never passes an empty edition', async () => {
  const {page} = sourceCapture();
  const items = Array.from({length:2}, (_, i) => {
    const original = source(i);
    original.card.title = 'The city council has approved a new budget for schools.';
    original.card.summary = 'The additional funding will help schools hire more teachers and repair their buildings.';
    return asItem(original);
  });
  const auditItems = async selected => {
    const counts = Object.fromEntries(Object.keys(page.counts).map(key => [key,0]));
    for (const item of selected) counts[item.category ?? 'other']++;
    const edition = {...page, items:selected, counts, filteredTotal:selected.length, total:selected.length, articleTotal:selected.length,
      coverage:{local:0,national:0,international:selected.length}, geographicPackages:{local:[],national:[],international:selected.map(() => 1)}};
    return auditEdition('en', city, undefined, async () => edition, () => now);
  };
  const complete = await auditItems(items);
  assert.deepEqual(complete.readingCoverage, {status:'complete', completeCards:2, totalCards:2});
  delete items[1].card.summary;
  const partial = await auditItems(items);
  assert.deepEqual(partial.readingCoverage, {status:'incomplete', completeCards:1, totalCards:2});
  assert.deepEqual((await auditItems([])).readingCoverage, {status:'empty', completeCards:0, totalCards:0});
});

test('strict exit distinguishes incomplete language coverage, absent originals and ordinary inventory', () => {
  for (const coverage of ['incomplete','empty']) {
    assert.equal(editionExitCode(false, coverage), 0);
    assert.equal(editionExitCode(true, coverage), 3);
    assert.equal(editionExitCode(true, coverage, 'found'), 3);
    assert.equal(editionExitCode(true, coverage, 'absent-from-edition'), 2);
  }
  assert.equal(editionExitCode(true, 'complete', 'found'), 0);
  assert.equal(editionExitCode(false, 'complete', 'absent-from-edition'), 2);
});

test('a closer place in a paginated original invalidates the served package', async () => {
  const {run, response, sources} = sourceCapture();
  const lastSource = sources.at(-1);
  lastSource.card.title = 'Hospital reopens in London';
  await assert.rejects(run(async cursor => response(cursor === token(1) ? 4 : 5)), /PUBLIC_EDITION_PACKAGE_MISMATCH/u);
});

test('verified prepared pairs count exactly once in the same captured clock and expire independently of wall time',async()=>{
 const {newsTranslationContext}=await import('../source/public/news-page-contracts.js');
 const {EDITORIAL_TRANSLATION_VERSION,EDITORIAL_TRANSLATION_PROVIDER}=await import('../source/public/editorial-translation-contracts.js');
 const {page,singleton}=sourceCapture();
 singleton.card.summary='The council has published the agenda for the next meeting and invited local representatives.';
 const context=newsTranslationContext(singleton,page.epoch,'ro');assert.ok(context);
 const fields={title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',
  summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'};
 const reading={version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'c'.repeat(64),expiresAt:new Date(now+60000).toISOString(),
  provider:EDITORIAL_TRANSLATION_PROVIDER,fields,outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}};
 const entry={...singleton,preparedTranslation:{contentHash:singleton.card.contentHash,reading}};
 const fixture={...page,language:'ro',items:[entry],coverage:{national:0,local:0,international:1},geographicPackages:{local:[],national:[],international:[1]},
  total:1,filteredTotal:1,articleTotal:1,counts:{...page.counts,[entry.category??'other']:1}};
 assert.ok(validNewsPage(fixture,now,city));
 const result=await auditEdition('ro',city,null,async()=>fixture,()=>now);
 assert.equal(result.counts.both,1);
 assert.equal(result.counts.prepared,1);
 assert.equal(result.counts.native,0);
 assert.equal(result.missing.length,0);
 assert.equal(result.readingCoverage.status,'complete');
});
