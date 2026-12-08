import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {LOCALES} from '../source/public/i18n-locale.js';
import {publicCity, publicGet, publicJson} from './qa-public-city.mjs';
import {fetchNewsroomReadings, NEWS_READING_MAX_ITEMS} from '../source/public/news-continuation.js';
import {appendNewsStorySources, createNewsStorySourcesState} from '../source/public/news-story-browser.js';
import {newsEventTier, pageItemEventTier} from '../source/public/news-event-geography.js';
import {NEWS_MAX_RESPONSE_BYTES, geographicPackageSlots, newsCitationKeys, validNewsCityId, validNewsPage} from '../source/public/news-page-contracts.js';
import {readOfficialRelease, verifyNewsroomRevisions, verifyProducerManifest} from './qa-live-reader.mjs';
import {availableReadingField, expectedReadings, newsroomQueue} from './qa-reading-language.mjs';
import {editionOptions, traceEditionEvent} from './qa-event-trace.mjs';

const available = new Set(['source', 'reviewed', 'publisher']);
// Keep a small, ordered private sample for every observed pair of field outcomes.
const samplesPerReason = 3;

async function completeOriginals(page, item, city, clock, readSources) {
  let sources = [{kind:item.kind, card:item.card}, ...(item.story?.related ?? [])];
  if (item.story?.nextSourcesCursor) {
    assert.equal(typeof readSources, 'function', 'PUBLIC_EDITION_SOURCE_READER_REQUIRED');
    let state = createNewsStorySourcesState(item, page, clock(), city);
    assert.ok(state, 'PUBLIC_EDITION_STORY_SOURCES');
    while (state.nextCursor !== null) {
      assert.ok(Date.parse(page.expiresAt) > clock(), 'PUBLIC_EDITION_INVALID_OR_EXPIRED');
      const next = await readSources(state.nextCursor);
      state = appendNewsStorySources(state, next, clock(), city);
      assert.ok(state, 'PUBLIC_EDITION_STORY_SOURCES');
    }
    sources = state.sources;
  }
  assert.equal(sources.length, item.story?.sourceTotal ?? 1, 'PUBLIC_EDITION_ORIGINALS_INCOMPLETE');
  if (item.story?.citationKeys !== undefined)
    assert.deepEqual(newsCitationKeys(sources), item.story.citationKeys, 'PUBLIC_EDITION_STORY_CITATIONS');
  return sources;
}

/** Each page comes from the preceding signed cursor. Partial captures never become coverage reports. */
export async function walkReadingEdition(readPage, visitPage, {city, clock = Date.now, readSources} = {}) {
  let cursor = null, header, pages = 0;
  const cursors = new Set(), events = new Set(), urls = new Set(), ids = new Set(), identities = new Set();
  do {
    const page = await readPage(cursor);
    const {items, nextCursor, ...metadata} = page;
    if (!header) header = metadata;
    assert.deepEqual(metadata, header, 'PUBLIC_EDITION_CHANGED');
    assert.ok(page.filteredTotal === page.total && page.total <= NEWS_READING_MAX_ITEMS, 'PUBLIC_EDITION_TOTAL');
    const pageSources = [];
    for (const item of items) {
      const key = item.story?.key ?? item.key;
      assert.ok(!events.has(key), 'PUBLIC_EDITION_DUPLICATE_EVENT');
      events.add(key);
      const sources = await completeOriginals(page, item, city, clock, readSources);
      for (const {kind, card} of sources) {
        const identity = kind === 'global' ? card.identity : card.sourceUrl;
        assert.ok(!urls.has(card.sourceUrl) && !ids.has(card.id) && !identities.has(identity), 'PUBLIC_EDITION_DUPLICATE_ORIGINAL');
        urls.add(card.sourceUrl);
        ids.add(card.id);
        identities.add(identity);
      }
      pageSources.push(sources);
    }
    assert.ok(events.size <= page.total && urls.size <= page.articleTotal, 'PUBLIC_EDITION_OVERFLOW');
    if (nextCursor !== null) {
      assert.ok(items.length && events.size < page.total && !cursors.has(nextCursor), 'PUBLIC_EDITION_BAD_CURSOR');
      cursors.add(nextCursor);
    }
    await visitPage(page, pageSources);
    cursor = nextCursor;
    pages++;
  } while (cursor !== null);
  assert.equal(events.size, header.total, 'PUBLIC_EDITION_INCOMPLETE');
  assert.equal(urls.size, header.articleTotal, 'PUBLIC_EDITION_ORIGINALS_INCOMPLETE');
  assert.ok(Date.parse(header.expiresAt) > clock(), 'PUBLIC_EDITION_INVALID_OR_EXPIRED');
  return {epoch:header.epoch, revision:header.revision, generatedAt:header.generatedAt, startedAt:header.startedAt,
    expiresAt:header.expiresAt, pages, events:events.size, originals:urls.size};
}

export async function auditEdition(locale, city, catalog, readPage, clock = Date.now, daily = false, {readSources, onEvent} = {}) {
  const counts = {titles:0, summaries:0, both:0, reviewed:0, publisher:0, native:0};
  const reasons = {}, missing = [];
  let geography, day, slots;
  let position = 0;
  const sourceSummaries = {present:0, absent:0, additionalOriginalsNotInspected:0};
  const checkedPage = async cursor => {
    const page = await readPage(cursor);
    assert.ok(validNewsPage(page, clock(), city), 'PUBLIC_EDITION_INVALID_OR_EXPIRED');
    assert.ok(page.language === locale && page.cityId === city.id && page.countryCode === city.countryCode && page.cityConfirmed === true
      && page.neighborhood === undefined && page.filter === 'all' && page.sourceScope === 'all' && page.period === (daily?'today':'recent')
      && (page.selection ?? 'browse') === (daily?'nf':'browse') && page.geographicPackages !== undefined, 'PUBLIC_EDITION_CONTEXT');
    return page;
  };
  const edition = await walkReadingEdition(checkedPage, async (page, pageSources) => {
    geography=page.coverage; day=page.day;
    slots ??= geographicPackageSlots(page.geographicPackages);
    const expected = await expectedReadings(page, catalog, clock());
    const rows = [];
    for (const [index, reading] of expected.entries()) {
      const item = page.items[index], sources = pageSources[index];
      const nextSlot = slots.next();
      assert.ok(!nextSlot.done && nextSlot.value.scope === pageItemEventTier(item, city, page.countryCode, page.neighborhood),
        'PUBLIC_EDITION_PACKAGE_MISMATCH');
      const slot = nextSlot.value;
      if (item.story?.nextSourcesCursor) {
        const completeTier = newsEventTier(sources, city, page.countryCode, page.neighborhood);
        // A server-resolved domestic city may supply the only evidence for a national assignment.
        const catalogNational = item.catalogCity && slot.scope === 'national' && completeTier === 'international';
        assert.ok(completeTier === slot.scope || catalogNational, 'PUBLIC_EDITION_PACKAGE_MISMATCH');
      }
      position++;
      const anySummary = sources.some(({card,kind}) => {
        const summary = (kind === 'local' ? card.news : card)?.summary?.trim();
        return summary && summary !== card.title.trim();
      });
      if (anySummary) sourceSummaries.present++;
      else sourceSummaries.absent++;
      const title = availableReadingField(reading,'title',locale), summary = availableReadingField(reading,'summary',locale);
      if (available.has(title)) counts.titles++;
      if (available.has(summary)) counts.summaries++;
      if (available.has(title) && available.has(summary)) {
        counts.both++;
        if (title==='reviewed') counts.reviewed++;
        else if (title==='publisher') counts.publisher++;
        else counts.native++;
      }
      rows.push({key:item.key, title, summary});
      await onEvent?.({page, item, index, position, slot, sources, reading, titleStatus:title, summaryStatus:summary});
    }
    const queue = await newsroomQueue(page, {rows}, pageSources);
    for (const row of queue.missing) {
      const reason = row.titleStatus + '/' + row.summaryStatus;
      reasons[reason] = (reasons[reason] ?? 0) + 1;
      if (reasons[reason] <= samplesPerReason) missing.push(row);
    }
  }, {city, clock, readSources});
  assert.ok(slots.next().done && position === edition.events, 'PUBLIC_EDITION_PACKAGES_INCOMPLETE');
  assert.equal(counts.both + Object.values(reasons).reduce((sum, n) => sum + n, 0), edition.events);
  let status = 'incomplete';
  if (edition.events === 0) status = 'empty';
  else if (counts.both === edition.events) status = 'complete';
  const readingCoverage = {status, completeCards:counts.both, totalCards:edition.events};
  return {edition, selection:daily?'nf':'browse', day, geography, counts, readingCoverage, sourceSummaries, reasons, missing};
}

/** Apply only after the audit has verified every page and the official release. */
export function editionExitCode(requireComplete, coverageStatus, eventStatus) {
  if (eventStatus === 'absent-from-edition') return 2;
  if (requireComplete && coverageStatus !== 'complete') return 3;
  return 0;
}

async function main() {
  const [locale, cityId, ...extra] = process.argv.slice(2);
  const {daily, eventUrl, requireComplete} = editionOptions(extra);
  assert.ok(LOCALES.some(item => item.code === locale) && validNewsCityId(cityId),
    'Usage: node scripts/qa-edition-readings.mjs <reading-language> <GeoNames-city-id> [--daily] [--event-url <exact-https-original>] [--require-complete]');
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
  const readSources = cursor => publicJson('/api/news-page?' + new URLSearchParams({sources:cursor}), NEWS_MAX_RESPONSE_BYTES);
  const trace = eventUrl === null ? null : traceEditionEvent(eventUrl);
  const {missing, ...metrics} = await auditEdition(locale, city, catalog, readPage, Date.now, daily, {readSources, onEvent:trace?.onEvent});
  verifyProducerManifest(await readOfficialRelease(receipt.gitCommitSha), manifest);
  const event = trace?.result(metrics.edition.events);
  const result = {scope:'Public API and captured newsroom catalog, all pages, no provider or DOM measurement',
    gitCommitSha:receipt.gitCommitSha, manifestSha256:receipt.manifestSha256, cityId, country:city.countryCode, locale,
    catalogSha256:createHash('sha256').update(JSON.stringify(catalog)).digest('hex'), ...metrics, ...(event && {event})};
  const directory = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'dlkt-edition-readings-'));
  writeFileSync(join(directory,'review.json'), JSON.stringify({...result, samplesPerReason, missing}, null, 2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({...result, privateReviewDirectory:directory}));
  process.exitCode = editionExitCode(requireComplete, metrics.readingCoverage.status, event?.status);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
