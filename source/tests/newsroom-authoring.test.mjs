import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {bindReviewedReadings, buildReviewedCatalog, pendingReviewedReadings} from '../../scripts/prepare-reviewed-readings.mjs';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {prepareReviewedEventBriefs, reviewedEventBrief, reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {CorpusMemoryStore, article, epoch, NOW} from './fixtures/news-corpus.mjs';

const sourceFixture = JSON.parse(readFileSync(new URL('./fixtures/worksite-fire-originals.json',import.meta.url)));
const program = fileURLToPath(new URL('../../scripts/prepare-reviewed-readings.mjs',import.meta.url));
const key = 'an-editorial-test-key-which-is-not-used-outside-the-test-suite';
function capture(cards, time = NOW, language = 'ro') {
 const snapshot = epoch(cards, [], {now: time});
 return new NewsPageService(new CorpusMemoryStore([snapshot]),key,()=>time + 1)
  .read({language,cityId:null,countryCode:'RO',filter:'all',sourceScope:'all',cursor:null});
}
function review(item) {
 return {url:item.card.sourceUrl, title:'O nouă ediție a raportului a fost publicată',
  summary:'Cititorii pot consulta datele și explicațiile din raportul publicat.',
  evidence:[item,...(item.story?.related ?? [])].map(x=>({url:x.card.sourceUrl,note:'Articolul identifică informația verificată.'}))};
}

test('all thirty home languages bind copy to an exact source revision without a network or provider',async()=>{
 const page = await capture([article(111)]), item = page.items[0];
 for (const {code:locale} of LOCALES) {
  const localized = {...page,language:locale};
  const [missing] = await pendingReviewedReadings([localized]);
  assert.equal(missing.evidenceSha256, await reviewedEvidenceDigest([item]));
  const catalog = await buildReviewedCatalog([localized],[review(item)]);
  assert.equal(catalog.locale,locale);
  assert.equal(catalog.rows[0].evidenceSha256,missing.evidenceSha256);
  assert.deepEqual(await pendingReviewedReadings([localized],catalog),[]);
 }
 const french = {...page,language:'fr'};
 assert.deepEqual((await buildReviewedCatalog([french],[review(item)])).rows,await bindReviewedReadings([french],[review(item)]));
});

test('capture and previous catalog may not mix languages, conflicting source revisions, or unverified data',async()=>{
 const page = await capture([article(110),article(111,{category:'06000000'})]), [first,second] = page.items;
 const initial = await buildReviewedCatalog([page],[review(first)]);
 const appended = await buildReviewedCatalog([page],[review(second)],initial);
 assert.equal(appended.rows.length,2);
 assert.deepEqual(await buildReviewedCatalog([page],[review(first)],appended),appended);
 await assert.rejects(pendingReviewedReadings([page,{...page,language:'fr'}]),/mixed reading languages/);
 await assert.rejects(pendingReviewedReadings([page],{...initial,locale:'fr'}),/Invalid or oversized/);
 const corrupted = structuredClone(initial); corrupted.rows[0].title += '.';
 await assert.rejects(pendingReviewedReadings([page],corrupted),/revision/);
 await assert.rejects(buildReviewedCatalog([page],[{...review(first),note:'unexpected'}]),/fields/);
 await assert.rejects(buildReviewedCatalog([page],[{...review(first),summary:review(first).title}]),/Invalid newsroom row/);
 await assert.rejects(buildReviewedCatalog([page],[review(first),review(first)]),/repeated story/);
 const corrected = structuredClone(page); corrected.items[0].card.contentHash = 'c'.repeat(64);
 await assert.rejects(pendingReviewedReadings([page,corrected]),/Conflicting source revisions/);
 await assert.rejects(buildReviewedCatalog([page,corrected],[review(first)]),/Conflicting source revisions/);
 const queue = await pendingReviewedReadings([corrected],appended);
 assert.equal(queue.length,1);
 await assert.rejects(buildReviewedCatalog([corrected],[review(first)],appended),/current source revision/);
 const rebound = await buildReviewedCatalog([corrected],[{...review(first),evidenceSha256:queue[0].evidenceSha256}],appended);
 assert.deepEqual(await pendingReviewedReadings([corrected],rebound),[]);
 assert.notEqual(rebound.rows.find(row=>row.key===first.key).revision,initial.rows[0].revision);
});

test('a shared event binds all distinct originals independently of their representative; partial groups stay pending',async()=>{
 const time = Date.parse(sourceFixture.local.a.checkedAt)+1000;
 const page = await capture(sourceFixture.global,time,'de');
 const item = page.items.find(row=>row.story?.basis === 'shared-event');
 assert.ok(item);
 const draft = review(item), catalog = await buildReviewedCatalog([page],[draft]);
 const row = catalog.rows[0];
 assert.equal(row.key,item.story.key);
 assert.equal(row.evidenceSha256,await reviewedEvidenceDigest([item,...item.story.related]));
 await prepareReviewedEventBriefs([item],'de',300,catalog);
 assert.equal(reviewedEventBrief(item,'de',time + 1).title,draft.title);
 assert.ok(!(await pendingReviewedReadings([page],catalog)).some(missing=>missing.key===row.key));
 await assert.rejects(buildReviewedCatalog([page],[{...draft,evidence:draft.evidence.slice(1)}]),/each reviewed original/);
 const partial = structuredClone(page), group = partial.items.find(x=>x.story);
 group.story.sourceTotal++;
 group.story.nextSourcesCursor = 'cursor.' + 'a'.repeat(43);
 partial.articleTotal++;
 const unavailable = (await pendingReviewedReadings([partial],catalog)).find(x=>x.key===row.key);
 assert.equal(unavailable.reason,'incomplete-membership');
 assert.equal(unavailable.evidenceSha256,null);
 await assert.rejects(buildReviewedCatalog([partial],[draft]),/Incomplete/);
});

test('CLI emits JSON, accepts its own previous catalog, and retains the French row-array format',async t=>{
 const dir = mkdtempSync(join(tmpdir(),'dlkt-readings-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const page = await capture([article(80)],NOW,'fr'), draft = review(page.items[0]);
 const pagesFile=join(dir,'pages.json'), draftsFile=join(dir,'drafts.json'), catalogFile=join(dir,'catalog.json');
 writeFileSync(pagesFile,JSON.stringify(page));
 writeFileSync(draftsFile,JSON.stringify([draft]));
 const run = (...args)=>JSON.parse(execFileSync(process.execPath,[program,...args],{encoding:'utf8'}));
 const catalog = run('--catalog',pagesFile,draftsFile);
 writeFileSync(catalogFile,JSON.stringify(catalog));
 assert.deepEqual(run(pagesFile,draftsFile),catalog.rows);
 assert.deepEqual(run('--catalog',pagesFile,draftsFile,catalogFile),catalog);
 assert.deepEqual(run('--pending',pagesFile,catalogFile),[]);
 assert.equal(run('--pending',pagesFile).length,1);
});
