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
import {NEWS_MAX_RESPONSE_BYTES, geographicPackageSlots, newsEditionExpiry, validNewsCityId, validNewsPage} from '../source/public/news-page-contracts.js';
import {readOfficialRelease, verifyNewsroomRevisions, verifyProducerManifest} from './qa-live-reader.mjs';
import {availableReadingStatus, availableReadingField, expectedReadings, newsroomQueue} from './qa-reading-language.mjs';
import {editionOptions, traceEditionEvent} from './qa-event-trace.mjs';
import {appendNewsReadingResolution, EMPTY_NEWS_RESOLUTION} from '../source/public/news-reading-resolution.js';
import {newsEditionPageQuery, normalizeNewsEditionContext} from '../source/public/news-edition-context.js';
import {READING_CAPTURE_VERSION, READING_CAPTURE_MAX_PAGES, READING_CAPTURE_MAX_BYTES, readingCaptureHeader,
  assertCapturedMembership, validateReadingEditionCapture} from './reading-edition-capture.mjs';

// Keep a small, ordered private sample for every observed pair of field outcomes.
const samplesPerReason = 3;

async function completeOriginals(page, item, city, clock, readSources, reserveResponse, recordResponse) {
  let sources = [{kind:item.kind, card:item.card}, ...(item.story?.related ?? [])];
  const receipts = [];
  if (item.story?.nextSourcesCursor) {
    assert.equal(typeof readSources, 'function', 'PUBLIC_EDITION_SOURCE_READER_REQUIRED');
    let state = createNewsStorySourcesState(item, page, clock(), city);
    assert.ok(state, 'PUBLIC_EDITION_STORY_SOURCES');
    while (state.nextCursor !== null) {
      assert.ok(Date.parse(page.expiresAt) > clock(), 'PUBLIC_EDITION_INVALID_OR_EXPIRED');
      reserveResponse();
      const cursor = state.nextCursor, next = await readSources(cursor), receivedAt = clock();
      const receipt = {cursor, receivedAt, page:structuredClone(next)};
      recordResponse(receipt); receipts.push(receipt);
      state = appendNewsStorySources(state, next, receivedAt, city);
      assert.ok(state, 'PUBLIC_EDITION_STORY_SOURCES');
    }
    sources = state.sources;
  }
  assertCapturedMembership(page, item, sources);
  return {sources, receipts};
}

/** Each page comes from the preceding signed cursor. Partial captures never become coverage reports. */
export async function walkReadingEdition(readPage, visitPage, {city, clock = Date.now, readSources, onPageReceipt} = {}) {
  let cursor = null, header, pages = 0, responses = 0, bytes = 0, ledger = EMPTY_NEWS_RESOLUTION;
  const cursors = new Set(), events = new Set(), urls = new Set(), ids = new Set(), identities = new Set();
  const reserveResponse = () => {
    assert.ok(responses < READING_CAPTURE_MAX_PAGES, 'PUBLIC_EDITION_CAPTURE_LIMIT'); responses++;
  };
  // Account for the small receipt/group envelope as each response arrives.
  // The final writer checks the exact serialized size, including its newline.
  const recordResponse = response => {
    bytes += Buffer.byteLength(JSON.stringify(response)) + 256;
    assert.ok(bytes <= READING_CAPTURE_MAX_BYTES, 'PUBLIC_EDITION_CAPTURE_LIMIT');
  };
  do {
    reserveResponse();
    const page = await readPage(cursor), receivedAt = clock();
    const {items, nextCursor} = page, metadata = readingCaptureHeader(page);
    const receipt = {cursor, receivedAt, page:structuredClone(page), sources:[]};
    recordResponse(receipt);
    if (page.positionLease === true) {
      assert.ok(validNewsPage(page, receivedAt, city), 'PUBLIC_EDITION_INVALID_OR_EXPIRED');
      ledger = appendNewsReadingResolution(ledger, page);
    }
    if (!header) header = metadata;
    assert.deepEqual(metadata, header, 'PUBLIC_EDITION_CHANGED');
    assert.ok(page.filteredTotal === page.total && page.total <= NEWS_READING_MAX_ITEMS, 'PUBLIC_EDITION_TOTAL');
    const pageSources = [];
    for (const item of items) {
      const key = item.story?.key ?? item.key;
      assert.ok(!events.has(key), 'PUBLIC_EDITION_DUPLICATE_EVENT');
      events.add(key);
      const {sources, receipts} = await completeOriginals(page, item, city, clock, readSources, reserveResponse, recordResponse);
      if (receipts.length) receipt.sources.push({itemKey:item.key, pages:receipts});
      for (const {kind, card} of sources) {
        const identity = kind === 'global' ? card.identity : card.sourceUrl;
        assert.ok(!urls.has(card.sourceUrl) && !ids.has(card.id) && !identities.has(identity), 'PUBLIC_EDITION_DUPLICATE_ORIGINAL');
        urls.add(card.sourceUrl);
        ids.add(card.id);
        identities.add(identity);
      }
      pageSources.push(sources);
    }
    const resolved = page.positionLease === true ? ledger.entries.length : events.size;
    assert.ok(resolved <= page.total && urls.size <= page.articleTotal, 'PUBLIC_EDITION_OVERFLOW');
    if (nextCursor !== null) {
      assert.ok((page.positionLease === true || items.length) && resolved < page.total && !cursors.has(nextCursor), 'PUBLIC_EDITION_BAD_CURSOR');
      cursors.add(nextCursor);
    }
    await visitPage(page, pageSources);
    await onPageReceipt?.(receipt);
    cursor = nextCursor;
    pages++;
  } while (cursor !== null);
  const eventTotal = header.positionLease === true ? ledger.entries.length : events.size;
  const originals = header.positionLease === true ? ledger.sourceCount : urls.size;
  assert.equal(eventTotal, header.total, 'PUBLIC_EDITION_INCOMPLETE');
  assert.equal(originals, header.articleTotal, 'PUBLIC_EDITION_ORIGINALS_INCOMPLETE');
  assert.ok(Date.parse(newsEditionExpiry(header)) > clock(), 'PUBLIC_EDITION_INVALID_OR_EXPIRED');
  return {epoch:header.epoch, revision:header.revision, generatedAt:header.generatedAt, startedAt:header.startedAt,
    expiresAt:header.expiresAt, pages, events:eventTotal, originals, deliveredEvents:events.size, deliveredOriginals:urls.size,
    unavailableEvents:ledger.unavailable.length, unavailableOriginals:ledger.unavailable.reduce((sum, entry) => sum + entry.sources.length, 0)};
}

export async function auditEdition(locale, city, catalog, readPage, clock = Date.now, daily = false, {readSources, onEvent, onPageReceipt} = {}) {
  const counts = {titles:0, summaries:0, both:0, reviewed:0, publisher:0, prepared:0, native:0};
  const reasons = {}, missing = [], unavailable = [];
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
    const observedAt = clock();
    const expected = await expectedReadings(page, catalog, observedAt);
    const rows = [], pageSlots = new Map();
    if (page.positionLease === true) {
      for (const entry of page.resolution.entries) {
        const nextSlot = slots.next();
        assert.ok(!nextSlot.done && nextSlot.value.scope === entry.scope, 'PUBLIC_EDITION_PACKAGE_MISMATCH');
        position++;
        if (entry.outcome === 'delivered') pageSlots.set(entry.itemKey, {slot:nextSlot.value, position});
        else {
          unavailable.push(entry);
          reasons['source-unavailable/source-unavailable'] = (reasons['source-unavailable/source-unavailable'] ?? 0) + 1;
        }
      }
    }
    for (const [index, reading] of expected.entries()) {
      const item = page.items[index], sources = pageSources[index];
      const resolvedSlot = pageSlots.get(item.key), nextSlot = resolvedSlot ? {done:false, value:resolvedSlot.slot} : slots.next();
      assert.ok(!nextSlot.done && nextSlot.value.scope === pageItemEventTier(item, city, page.countryCode, page.neighborhood),
        'PUBLIC_EDITION_PACKAGE_MISMATCH');
      const slot = nextSlot.value;
      if (!resolvedSlot) position++;
      const eventPosition = resolvedSlot?.position ?? position;
      if (item.story?.nextSourcesCursor) {
        const completeTier = newsEventTier(sources, city, page.countryCode, page.neighborhood);
        // A server-resolved domestic city may supply the only evidence for a national assignment.
        const catalogNational = item.catalogCity && slot.scope === 'national' && completeTier === 'international';
        assert.ok(completeTier === slot.scope || catalogNational, 'PUBLIC_EDITION_PACKAGE_MISMATCH');
      }
      const anySummary = sources.some(({card,kind}) => {
        const summary = (kind === 'local' ? card.news : card)?.summary?.trim();
        return summary && summary !== card.title.trim();
      });
      if (anySummary) sourceSummaries.present++;
      else sourceSummaries.absent++;
      const title = availableReadingField(reading,'title',locale,observedAt), summary = availableReadingField(reading,'summary',locale,observedAt);
      if (availableReadingStatus(title)) counts.titles++;
      if (availableReadingStatus(summary)) counts.summaries++;
      if (availableReadingStatus(title) && availableReadingStatus(summary)) {
        counts.both++;
        if (title==='reviewed') counts.reviewed++;
        else if (title==='publisher') counts.publisher++;
        else if (title==='prepared' || summary==='prepared') counts.prepared++;
        else counts.native++;
      }
      rows.push({key:item.key, title, summary});
      await onEvent?.({page, item, index, position:eventPosition, slot, sources, reading, titleStatus:title, summaryStatus:summary});
    }
    const queue = await newsroomQueue(page, {rows}, pageSources);
    for (const row of queue.missing) {
      const reason = row.titleStatus + '/' + row.summaryStatus;
      reasons[reason] = (reasons[reason] ?? 0) + 1;
      if (reasons[reason] <= samplesPerReason) missing.push(row);
    }
  }, {city, clock, readSources, onPageReceipt});
  assert.ok(slots.next().done && position === edition.events, 'PUBLIC_EDITION_PACKAGES_INCOMPLETE');
  assert.equal(counts.both + Object.values(reasons).reduce((sum, n) => sum + n, 0), edition.events);
  let status = 'incomplete';
  if (edition.events === 0) status = 'empty';
  else if (counts.both === edition.events) status = 'complete';
  const readingCoverage = {status, completeCards:counts.both, totalCards:edition.events};
  return {edition, selection:daily?'nf':'browse', day, geography, counts, readingCoverage, sourceSummaries, reasons, missing, unavailable};
}

/** Apply only after the audit has verified every page and the official release. */
export function editionExitCode(requireComplete, coverageStatus, eventStatus) {
  if (eventStatus === 'absent-from-edition' || eventStatus === 'unresolved-in-edition') return 2;
  if (requireComplete && coverageStatus !== 'complete') return 3;
  return 0;
}

/** Only a fully validated capture can be published for offline authoring. */
export function writeEditionCapture(directory, capture) {
  validateReadingEditionCapture(capture);
  const path = join(directory, 'capture.json');
  writeFileSync(path, JSON.stringify(capture)+'\n', {mode:0o600, flag:'wx'});
  return path;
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
  const context = normalizeNewsEditionContext({language:locale, cityId, city, countryCode:city.countryCode, cityConfirmed:true,
    geographicHome:true, filter:'all', period:daily?'today':'recent', sourceScope:'all', selection:daily?'nf':'browse',
    ...(daily?{}:{pageLease:true, positionLease:true})});
  assert.ok(context, 'PUBLIC_EDITION_CONTEXT');
  const request = newsEditionPageQuery(context, null).toString();
  const readPage = cursor => publicJson('/api/news-page?' + newsEditionPageQuery(context, cursor), NEWS_MAX_RESPONSE_BYTES);
  const readSources = cursor => publicJson('/api/news-page?' + new URLSearchParams({sources:cursor}), NEWS_MAX_RESPONSE_BYTES);
  const trace = eventUrl === null ? null : traceEditionEvent(eventUrl);
  const pages = [];
  const {missing, unavailable, ...metrics} = await auditEdition(locale, city, catalog, readPage, Date.now, daily,
    {readSources, onEvent:trace?.onEvent, onPageReceipt:record => pages.push(record)});
  verifyProducerManifest(await readOfficialRelease(receipt.gitCommitSha), manifest);
  const traced = trace?.result(metrics.edition.deliveredEvents);
  const event = traced?.status === 'absent-from-edition' && metrics.edition.unavailableEvents > 0
    ? {status:'unresolved-in-edition', reason:'source-unavailable', unavailableEvents:metrics.edition.unavailableEvents} : traced;
  const capture = {version:READING_CAPTURE_VERSION, release:{gitCommitSha:receipt.gitCommitSha, manifestSha256:receipt.manifestSha256},
    request, city, pages};
  const result = {scope:'Public API and captured newsroom catalog, all pages, no provider or DOM measurement',
    gitCommitSha:receipt.gitCommitSha, manifestSha256:receipt.manifestSha256, cityId, country:city.countryCode, locale,
    catalogSha256:createHash('sha256').update(JSON.stringify(catalog)).digest('hex'), ...metrics, ...(event && {event})};
  const directory = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'dlkt-edition-readings-'));
  const capturePath = writeEditionCapture(directory, capture);
  writeFileSync(join(directory,'review.json'), JSON.stringify({...result, samplesPerReason, missing, unavailable,
    captureSha256:createHash('sha256').update(readFileSync(capturePath)).digest('hex')}, null, 2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({...result, privateReviewDirectory:directory, capturePath}));
  process.exitCode = editionExitCode(requireComplete, metrics.readingCoverage.status, event?.status);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
