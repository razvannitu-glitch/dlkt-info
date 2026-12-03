import {createHash} from 'node:crypto';
import {cardContent} from '../source/public/card-validation.js';
import {validNewsGlobalCard} from '../source/public/news-page-contracts.js';
import {editorialPlainText} from '../source/public/editorial-translation-contracts.js';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const LIVE_ICEO_ORIGIN = 'https://www.dlkt.info';
export const LIVE_ICEO_PATH = '/api/iceo';
export const LIVE_ICEO_MAX_AGE_MS = 10 * 60_000;
const FUTURE_SKEW_MS = 60_000;
const MAX_BYTES = 1_048_576;
const REQUEST_TIMEOUT_MS = 12_000;

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Read-only public health check. Source-check time and scheduled publication
 * time are separate facts: neither proves all cards were published today.
 * Ten minutes is an operational alert threshold, not the two-minute cadence.
 */
export function assessLiveIceo(sample, now = Date.now()) {
  if (!object(sample) || !object(sample.headers) || !Number.isFinite(now)) {
    throw new Error('DLKT_LIVE_ICEO_INPUT');
  }
  const failures = [];
  const check = (code, pass) => { if (!pass) failures.push(code); };
  const header = key => typeof sample.headers[key] === 'string' ? sample.headers[key] : '';
  const fresh = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
    && Date.parse(value) >= now - LIVE_ICEO_MAX_AGE_MS
    && Date.parse(value) <= now + FUTURE_SKEW_MS;
  let snapshot = null;
  try { snapshot = JSON.parse(sample.body); } catch { /* Block malformed public data. */ }
  const validSnapshot = object(snapshot) && snapshot.version === 'iceo-primary-mesh-1'
    && snapshot.product === 'dlkt-info' && ['ready', 'partial'].includes(snapshot.state)
    && Array.isArray(snapshot.sources) && Array.isArray(snapshot.cards);
  const sources = validSnapshot ? snapshot.sources : [];
  const cards = validSnapshot ? snapshot.cards : [];
  const revision = header('x-iceo-revision');
  const collection = header('x-iceo-collection-state');
  check('http-200', sample.status === 200 && sample.redirected !== true);
  check('json-response', /^application\/json\b/iu.test(header('content-type')) && validSnapshot);
  check('security-headers', header('x-content-type-options').toLowerCase() === 'nosniff'
    && header('set-cookie') === '');
  check('durable-revision', /^[1-9]\d{0,15}$/u.test(revision) && Number.isSafeInteger(Number(revision)));
  check('collection-state', collection === 'ready' || collection === 'refreshing');
  check('fresh-source-check', validSnapshot && fresh(snapshot.generatedAt)
    && header('x-iceo-source-checked-at') === snapshot.generatedAt);
  check('fresh-scheduled-publication', fresh(header('x-iceo-last-scheduled-success-at')));
  check('fresh-durable-readback', fresh(header('x-iceo-refreshed-at')));
  check('publication-order', Date.parse(header('x-iceo-last-scheduled-success-at'))
    >= Date.parse(header('x-iceo-source-checked-at')) - FUTURE_SKEW_MS);
  check('usable-card-catalog', cards.length > 0 && cards.length <= 5000 && sources.length > 0
    && sources.length <= 100 && sources.some(source => object(source)
      && ['verified', 'partial'].includes(source.state)));
  return Object.freeze({
    status: failures.length === 0 ? 'ICEO_LIVE_HEALTHY' : 'ICEO_LIVE_BLOCKED',
    checkedAt: new Date(now).toISOString(),
    revision: /^[1-9]\d{0,15}$/u.test(revision) ? Number(revision) : null,
    snapshotState: validSnapshot ? snapshot.state : null,
    sourceCheckedAt: validSnapshot ? snapshot.generatedAt : null,
    lastScheduledSuccessAt: header('x-iceo-last-scheduled-success-at') || null,
    cardCount: cards.length,
    publicationCount: cards.filter(card => object(card) && card.kind === 'publication').length,
    availableSourceCount: sources.filter(source => object(source)
      && ['verified', 'partial'].includes(source.state)).length,
    sourceCount: sources.length,
    failures: Object.freeze(failures),
  });
}

/**
 * Single credential-free GET, no URL parameters, no redirects or retries.
 * The monitor never invokes the authenticated acquisition route.
 */
export async function collectLiveIceo(fetcher = fetch) {
  const response = await fetcher(LIVE_ICEO_ORIGIN + LIVE_ICEO_PATH, {
    method: 'GET', redirect: 'manual', credentials: 'omit', cache: 'no-store',
    headers: {Accept: 'application/json'},
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const names = ['content-type', 'x-content-type-options', 'set-cookie',
    'x-iceo-revision', 'x-iceo-collection-state', 'x-iceo-source-checked-at',
    'x-iceo-last-scheduled-success-at', 'x-iceo-refreshed-at'];
  const headers = Object.fromEntries(names.map(name => [name, response.headers.get(name) ?? '']));
  if (response.status !== 200 || response.redirected) {
    await response.body?.cancel();
    return {status: response.status, redirected: response.redirected, headers, body: ''};
  }
  const length = response.headers.get('content-length');
  if (length !== null && (!/^\d+$/u.test(length) || Number(length) > MAX_BYTES)) {
    await response.body?.cancel();
    throw new Error('DLKT_LIVE_ICEO_RESPONSE_SIZE');
  }
  if (!response.body) throw new Error('DLKT_LIVE_ICEO_RESPONSE_EMPTY');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Error('DLKT_LIVE_ICEO_RESPONSE_SIZE');
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  return {status: response.status, redirected: response.redirected,
    headers, body: Buffer.concat(chunks).toString('utf8')};
}


const GLOBAL_VOICES_LICENSE = 'https://creativecommons.org/licenses/by/3.0/';
const GLOBAL_VOICES_SOURCE_IDS = new Set(['gv-world', 'gv-culture']);
const TITLE_OBSERVATION_MAX_BYTES = 16_384;
const TITLE_OBSERVATION_SCOPE = 'Observation only; no grant, transmission approval or publication authority.';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** A strict subset of the existing global-card/archive boundary; never an authorization. */
function globalVoicesTitleCandidate(card, now) {
  try {
    if (!validNewsGlobalCard(card, now) || card.sourceState !== 'verified'
      || card.publisher !== 'Global Voices' || card.sourceIds.length > 2
      || !card.sourceIds.every(id => GLOBAL_VOICES_SOURCE_IDS.has(id))
      || card.identity !== card.sourceUrl || card.deadline !== null || card.version !== null
      || card.licenseUrl !== GLOBAL_VOICES_LICENSE || !editorialPlainText(card.byline, 600)
      || !editorialPlainText(card.attribution, 4000) || !editorialPlainText(card.title, 4000)
      || Date.parse(card.observedAt) > now
      || Buffer.byteLength(JSON.stringify(card), 'utf8') > 32_768
      || digest(card.identity).slice(0, 24) !== card.id
      || digest(cardContent(card)) !== card.contentHash) return null;
    const url = new URL(card.sourceUrl);
    if (url.origin !== 'https://globalvoices.org' || url.href !== card.sourceUrl
      || url.username || url.password || url.port || url.search || url.hash
      || !url.pathname.startsWith('/20')) return null;
    const candidate = Object.freeze({
      reference: Object.freeze({
        kind: 'global', cardId: card.id, identity: card.identity,
        revision: card.contentHash, contentHash: card.contentHash,
        sourceUrl: card.sourceUrl, cityId: null,
      }),
      title: card.title, titleCodepoints: [...card.title].length,
      publisher: card.publisher, byline: card.byline, licenseUrl: card.licenseUrl,
      attribution: card.attribution, sourceIds: Object.freeze([...card.sourceIds]),
      sourceState: card.sourceState, publishedAt: card.date, observedAt: card.observedAt,
      sourceLanguageHint: 'en',
      sourceLanguageBasis: 'Reviewed English Global Voices feed; no item-language detection.',
      proposedTargetLanguage: 'ro', proposedFields: Object.freeze(['title']),
    });
    return Buffer.byteLength(JSON.stringify(candidate), 'utf8') <= TITLE_OBSERVATION_MAX_BYTES
      ? candidate : null;
  } catch {
    return null;
  }
}


/** A rejected record can expose one canonical public URL, never its identity or text. */
function publicGlobalVoicesUrl(value) {
  if (typeof value !== 'string' || value.length > 3000) return null;
  try {
    const url = new URL(value);
    return url.origin === 'https://globalvoices.org' && url.href === value
      && !url.username && !url.password && !url.port && !url.search && !url.hash
      && url.pathname.startsWith('/20') ? value : null;
  } catch { return null; }
}

/** Diagnostic precedence only. This function cannot admit a candidate. */
function globalVoicesRejection(card, now) {
  try {
    if (card.publisher !== 'Global Voices' || card.sourceIds.length > 2
      || !card.sourceIds.every(id => GLOBAL_VOICES_SOURCE_IDS.has(id))
      || card.identity !== card.sourceUrl || publicGlobalVoicesUrl(card.sourceUrl) === null)
      return 'provenance';
    if (card.licenseUrl !== GLOBAL_VOICES_LICENSE || !editorialPlainText(card.byline, 600)
      || !editorialPlainText(card.attribution, 4000)) return 'credits';
    const published = Date.parse(card.date), observed = Date.parse(card.observedAt);
    if (!Number.isFinite(published) || !Number.isFinite(observed) || published > now
      || published <= now - 86_400_000 || observed > now || observed <= now - 3_600_000)
      return 'time';
    if (!validNewsGlobalCard(card, now) || card.sourceState !== 'verified'
      || card.deadline !== null || card.version !== null || !editorialPlainText(card.title, 4000)
      || Buffer.byteLength(JSON.stringify(card), 'utf8') > 32_768) return 'schema';
    if (digest(card.identity).slice(0, 24) !== card.id || digest(cardContent(card)) !== card.contentHash)
      return 'hash';
    return 'schema'; // Includes the bounded-projection limit or repeated valid identity.
  } catch { return 'schema'; }
}

/**
 * Pure observation from the already collected sample. No additional read, source
 * acquisition, translation, grant or publication. Invalid/absent candidates do
 * not change the independent freshness assessment or its exit status.
 */
export function observeGlobalVoicesTitle(sample, now = Date.now()) {
  const result = (reason, candidate = null, diagnostics = null) => Object.freeze({
    version: 'dlkt-global-voices-title-observation-1',
    scope: TITLE_OBSERVATION_SCOPE, reason, candidate, diagnostics,
  });
  if (!object(sample) || !Number.isFinite(now) || typeof sample.body !== 'string'
    || Buffer.byteLength(sample.body, 'utf8') > MAX_BYTES) return result('INVALID_SAMPLE');
  try {
    if (assessLiveIceo(sample, now).status !== 'ICEO_LIVE_HEALTHY')
      return result('SNAPSHOT_NOT_HEALTHY');
    const snapshot = JSON.parse(sample.body), candidates = [], seen = new Set(), repeated = new Set();
    const diagnostics = {
      sourceStates: [...GLOBAL_VOICES_SOURCE_IDS].map(id => {
        const entries = snapshot.sources.filter(source => object(source) && source.id === id);
        const source = entries.length === 1 ? entries[0] : null;
        return {
          id, state: ['verified', 'partial', 'stale', 'unavailable'].includes(source?.state) ? source.state : null,
          error: typeof source?.error === 'string'
            ? [...source.error.slice(0, 640)].slice(0, 160).join('').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, ' ') : null,
        };
      }),
      matchedCards: 0, matchedCounts: {'gv-world': 0, 'gv-culture': 0},
      rejectedCounts: {schema: 0, credits: 0, provenance: 0, time: 0, hash: 0},
      rejectedExample: null,
    };
    const reject = (sourceUrl, reason) => {
      diagnostics.rejectedCounts[reason]++;
      const url = publicGlobalVoicesUrl(sourceUrl), previous = diagnostics.rejectedExample;
      if (url !== null && (previous === null || url < previous.sourceUrl
        || url === previous.sourceUrl && reason < previous.reason))
        diagnostics.rejectedExample = {sourceUrl: url, reason};
    };
    for (const card of snapshot.cards) {
      if (!object(card) || !Array.isArray(card.sourceIds)
        || !card.sourceIds.some(id => GLOBAL_VOICES_SOURCE_IDS.has(id))) continue;
      diagnostics.matchedCards++;
      for (const sourceId of GLOBAL_VOICES_SOURCE_IDS)
        if (card.sourceIds.includes(sourceId)) diagnostics.matchedCounts[sourceId]++;
      const candidate = globalVoicesTitleCandidate(card, now);
      if (candidate === null) { reject(card.sourceUrl, globalVoicesRejection(card, now)); continue; }
      const id = candidate.reference.cardId;
      if (seen.has(id)) repeated.add(id);
      seen.add(id); candidates.push(candidate);
    }
    // A repeated identity is not silently resolved to an arbitrary revision.
    const unique = candidates.filter(candidate => !repeated.has(candidate.reference.cardId));
    for (const candidate of candidates)
      if (repeated.has(candidate.reference.cardId)) reject(candidate.reference.sourceUrl, 'schema');
    unique.sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt)
      || (left.reference.cardId < right.reference.cardId ? -1
        : left.reference.cardId > right.reference.cardId ? 1 : 0));
    return unique.length === 0 ? result('NO_CURRENT_VALID_GLOBAL_VOICES_TITLE', null, diagnostics)
      : result('CANDIDATE_OBSERVED', unique[0], diagnostics);
  } catch {
    return result('INVALID_SAMPLE');
  }
}

const invoked = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (invoked) {
  try {
    const sample = await collectLiveIceo(), now = Date.now();
    const report = assessLiveIceo(sample, now);
    console.log('DLKT_ICEO_LIVE_READ_ONLY ' + JSON.stringify(report));
    console.log('DLKT_ICEO_GLOBAL_VOICES_TITLE_OBSERVATION ' + JSON.stringify(observeGlobalVoicesTitle(sample, now)));
    if (report.failures.length > 0) process.exitCode = 1;
  } catch (error) {
    const code = error instanceof Error
      && ['DLKT_LIVE_ICEO_RESPONSE_SIZE', 'DLKT_LIVE_ICEO_RESPONSE_EMPTY'].includes(error.message)
      ? error.message : 'DLKT_LIVE_ICEO_UNREACHABLE';
    console.error('DLKT_ICEO_LIVE_BLOCKED ' + code);
    process.exitCode = 1;
  }
}
