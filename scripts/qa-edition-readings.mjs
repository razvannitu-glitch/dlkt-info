import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {LOCALES} from '../source/public/i18n-locale.js';
import {publicCity, publicGet, publicJson} from './qa-public-city.mjs';
import {fetchNewsroomReadings, NEWS_READING_MAX_ITEMS} from '../source/public/news-continuation.js';
import {NEWS_MAX_RESPONSE_BYTES, validNewsCityId, validNewsPage} from '../source/public/news-page-contracts.js';
import {readOfficialRelease, verifyNewsroomRevisions, verifyProducerManifest} from './qa-live-reader.mjs';
import {availableReadingField, expectedReadings, newsroomQueue} from './qa-reading-language.mjs';

const available = new Set(['source', 'reviewed', 'publisher']);
// Keep a small, ordered private sample for every observed pair of field outcomes.
const samplesPerReason = 3;

/** Each page comes from the preceding signed cursor. Partial captures never become coverage reports. */
export async function walkReadingEdition(readPage, visitPage) {
  let cursor = null, header, articleCount = 0, pages = 0;
  const cursors = new Set(), events = new Set(), originals = new Set();
  do {
    const page = await readPage(cursor);
    const {items, nextCursor, ...metadata} = page;
    if (!header) header = metadata;
    assert.deepEqual(metadata, header, 'PUBLIC_EDITION_CHANGED');
    assert.ok(page.filteredTotal === page.total && page.total <= NEWS_READING_MAX_ITEMS, 'PUBLIC_EDITION_TOTAL');
    for (const item of items) {
      const key = item.story?.key ?? item.key;
      assert.ok(!events.has(key), 'PUBLIC_EDITION_DUPLICATE_EVENT');
      events.add(key);
      for (const source of [item, ...(item.story?.related ?? [])]) {
        assert.ok(!originals.has(source.card.sourceUrl), 'PUBLIC_EDITION_DUPLICATE_ORIGINAL');
        originals.add(source.card.sourceUrl);
      }
      articleCount += item.story?.sourceTotal ?? 1;
    }
    assert.ok(events.size <= page.total && articleCount <= page.articleTotal, 'PUBLIC_EDITION_OVERFLOW');
    if (nextCursor !== null) {
      assert.ok(items.length && events.size < page.total && !cursors.has(nextCursor), 'PUBLIC_EDITION_BAD_CURSOR');
      cursors.add(nextCursor);
    }
    await visitPage(page);
    cursor = nextCursor;
    pages++;
  } while (cursor !== null);
  assert.equal(events.size, header.total, 'PUBLIC_EDITION_INCOMPLETE');
  assert.equal(articleCount, header.articleTotal, 'PUBLIC_EDITION_ORIGINALS_INCOMPLETE');
  return {epoch:header.epoch, revision:header.revision, generatedAt:header.generatedAt, startedAt:header.startedAt,
    expiresAt:header.expiresAt, pages, events:events.size, originals:articleCount};
}

export async function auditEdition(locale, city, catalog, readPage, clock = Date.now, daily = false) {
  const counts = {titles:0, summaries:0, both:0, reviewed:0, publisher:0, native:0};
  const reasons = {}, missing = [];
  let geography, day;
  const sourceSummaries = {present:0, absent:0, additionalOriginalsNotInspected:0};
  const edition = await walkReadingEdition(readPage, async page => {
    const receivedAt = clock();
    assert.ok(validNewsPage(page, receivedAt, city), 'PUBLIC_EDITION_INVALID_OR_EXPIRED');
    assert.ok(page.language === locale && page.cityId === city.id && page.countryCode === city.countryCode && page.cityConfirmed === true
      && page.neighborhood === undefined && page.filter === 'all' && page.sourceScope === 'all' && page.period === (daily?'today':'recent')
      && (page.selection ?? 'browse') === (daily?'nf':'browse') && page.geographicPackages !== undefined, 'PUBLIC_EDITION_CONTEXT');
    geography=page.coverage; day=page.day;
    const expected = await expectedReadings(page, catalog, receivedAt);
    const rows = expected.map((reading,index) => {
      const item = page.items[index];
      const sources = [item, ...(item.story?.related ?? [])];
      const anySummary = sources.some(({card,kind}) => {
        const summary = (kind === 'local' ? card.news : card)?.summary?.trim();
        return summary && summary !== card.title.trim();
      });
      if (anySummary) sourceSummaries.present++;
      else if (sources.length === (item.story?.sourceTotal ?? 1)) sourceSummaries.absent++;
      else sourceSummaries.additionalOriginalsNotInspected++;
      const title = availableReadingField(reading,'title',locale), summary = availableReadingField(reading,'summary',locale);
      if (available.has(title)) counts.titles++;
      if (available.has(summary)) counts.summaries++;
      if (available.has(title) && available.has(summary)) {
        counts.both++;
        if (title==='reviewed') counts.reviewed++;
        else if (title==='publisher') counts.publisher++;
        else counts.native++;
      }
      return {key:item.key, title, summary};
    });
    const queue = await newsroomQueue(page, {rows});
    for (const row of queue.missing) {
      const reason = row.titleStatus + '/' + row.summaryStatus;
      reasons[reason] = (reasons[reason] ?? 0) + 1;
      if (reasons[reason] <= samplesPerReason) missing.push(row);
    }
  });
  assert.equal(counts.both + Object.values(reasons).reduce((sum, n) => sum + n, 0), edition.events);
  return {edition, selection:daily?'nf':'browse', day, geography, counts, sourceSummaries, reasons, missing};
}

async function main() {
  const [locale, cityId, ...extra] = process.argv.slice(2);
  const daily=extra.length===1&&extra[0]==='--daily';
  assert.ok((daily||!extra.length) && LOCALES.some(item => item.code === locale) && validNewsCityId(cityId),
    'Usage: node scripts/qa-edition-readings.mjs <reading-language> <GeoNames-city-id> [--daily]');
  const receipt = await readOfficialRelease(process.env.DLKT_QA_DEPLOYED_SHA);
  const manifest = readFileSync(new URL('../source/RELEASE-' + receipt.version + '.json', import.meta.url));
  verifyProducerManifest(receipt, manifest);
  const [city, catalog] = await Promise.all([publicCity(cityId),
    fetchNewsroomReadings(locale, AbortSignal.timeout(15_000), publicGet)]);
  verifyNewsroomRevisions(catalog);
  const supportsReadingFields=readFileSync(new URL('../source/public/iceo.html',import.meta.url),'utf8').includes('<option value="today" selected>');
  const readPage = cursor => {
    const query = new URLSearchParams({lang:locale, category:'all', country:city.countryCode, city:cityId, cityConfirmed:'1',
      geographicHome:'3', sourceScope:'all', period:daily?'today':'recent'});
    if(daily)query.set('selection','nf');
    if(supportsReadingFields)query.set('readingFields','1');
    if (cursor !== null) query.set('cursor', cursor);
    return publicJson('/api/news-page?' + query, NEWS_MAX_RESPONSE_BYTES);
  };
  const {missing, ...metrics} = await auditEdition(locale, city, catalog, readPage, Date.now, daily);
  verifyProducerManifest(await readOfficialRelease(receipt.gitCommitSha), manifest);
  const result = {scope:'Public API and captured newsroom catalog, all pages, no provider or DOM measurement',
    gitCommitSha:receipt.gitCommitSha, manifestSha256:receipt.manifestSha256, cityId, country:city.countryCode, locale,
    catalogSha256:createHash('sha256').update(JSON.stringify(catalog)).digest('hex'), ...metrics};
  const directory = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'dlkt-edition-readings-'));
  writeFileSync(join(directory,'review.json'), JSON.stringify({...result, samplesPerReason, missing}, null, 2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({...result, privateReviewDirectory:directory}));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
