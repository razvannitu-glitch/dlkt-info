import {createHash} from 'node:crypto';
import {cardContent} from '../source/public/card-validation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {assessLiveIceo, collectLiveIceo, observeGlobalVoicesTitle, LIVE_ICEO_ORIGIN, LIVE_ICEO_PATH,
  LIVE_ICEO_MAX_AGE_MS} from '../scripts/verify-iceo-live.mjs';

const NOW = Date.parse('2026-11-23T18:45:00.000Z');
const time = age => new Date(NOW - age).toISOString();
const fixture = () => {
  const generatedAt = time(50_000);
  return {
    status: 200, redirected: false,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'set-cookie': '',
      'x-iceo-revision': '1426',
      'x-iceo-collection-state': 'ready',
      'x-iceo-source-checked-at': generatedAt,
      'x-iceo-last-scheduled-success-at': time(30_000),
      'x-iceo-refreshed-at': time(30_000),
    },
    body: JSON.stringify({
      version: 'iceo-primary-mesh-1', product: 'dlkt-info',
      state: 'partial', generatedAt,
      sources: [{state: 'verified'}, {state: 'unavailable'}],
      cards: [{kind: 'publication'}, {kind: 'legal-document'}],
    }),
  };
};

test('partial source coverage is valid when a distinct scheduled publication is fresh', () => {
  const result = assessLiveIceo(fixture(), NOW);
  assert.equal(result.status, 'ICEO_LIVE_HEALTHY');
  assert.deepEqual(result.failures, []);
  assert.equal(result.revision, 1426);
  assert.equal(result.cardCount, 2);
  assert.equal(result.publicationCount, 1);
  assert.equal(result.availableSourceCount, 1);
});

test('successful HTTP response cannot mask a stopped scheduler', () => {
  const data = fixture();
  data.headers['x-iceo-last-scheduled-success-at'] = time(LIVE_ICEO_MAX_AGE_MS + 1);
  const result = assessLiveIceo(data, NOW);
  assert.equal(result.status, 'ICEO_LIVE_BLOCKED');
  assert.ok(result.failures.includes('fresh-scheduled-publication'));
});

test('old generated data cannot borrow freshness from a new successful receipt', () => {
  const data = fixture();
  const body = JSON.parse(data.body);
  body.generatedAt = time(LIVE_ICEO_MAX_AGE_MS + 1);
  data.body = JSON.stringify(body);
  data.headers['x-iceo-source-checked-at'] = body.generatedAt;
  assert.ok(assessLiveIceo(data, NOW).failures.includes('fresh-source-check'));
});

test('future timestamps, broken readback and a delayed collection fail closed', () => {
  const data = fixture();
  data.headers['x-iceo-refreshed-at'] = time(-120_000);
  data.headers['x-iceo-collection-state'] = 'delayed';
  const failures = assessLiveIceo(data, NOW).failures;
  assert.ok(failures.includes('fresh-durable-readback'));
  assert.ok(failures.includes('collection-state'));
});

test('a broken API must not pass as healthy due to a recent date alone', () => {
  const data = fixture();
  data.status = 503;
  data.headers['content-type'] = 'text/html';
  data.body = '{"error":"ICEO_TEMPORARILY_UNAVAILABLE"}';
  const failures = assessLiveIceo(data, NOW).failures;
  assert.ok(failures.includes('http-200'));
  assert.ok(failures.includes('json-response'));
  data.status = 200;
  data.body = JSON.stringify({...JSON.parse(fixture().body), state: 'unavailable'});
  assert.ok(assessLiveIceo(data, NOW).failures.includes('usable-card-catalog'));
  assert.ok(assessLiveIceo(data, NOW).failures.includes('json-response'));
});

test('missing cards, missing headers and unexpected cookies are rejected', () => {
  const data = fixture();
  data.body = JSON.stringify({...JSON.parse(data.body), cards: []});
  delete data.headers['x-iceo-revision'];
  data.headers['set-cookie'] = 'session=unexpected';
  const failures = assessLiveIceo(data, NOW).failures;
  for (const check of ['durable-revision', 'usable-card-catalog', 'security-headers'])
    assert.ok(failures.includes(check), check);
});

test('network read is exact-origin, query-free, read-only and not a refresh trigger', async () => {
  const sample = fixture();
  let requests = 0;
  const fetcher = async (url, options) => {
    requests++;
    assert.equal(url, LIVE_ICEO_ORIGIN + LIVE_ICEO_PATH);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.deepEqual(options.headers, {Accept: 'application/json'});
    assert.equal(url.includes('?'), false);
    const response = new Response(sample.body, {headers: sample.headers});
    return response;
  };
  const received = await collectLiveIceo(fetcher);
  assert.equal(requests, 1);
  assert.equal(assessLiveIceo(received, NOW).status, 'ICEO_LIVE_HEALTHY');
});

test('large responses and external redirects cannot be trusted', async () => {
  await assert.rejects(collectLiveIceo(async () =>
    new Response('x', {headers: {'content-length': '2000000'}})), /DLKT_LIVE_ICEO_RESPONSE_SIZE/);
  const sample = await collectLiveIceo(async () =>
    new Response(null, {status: 302, headers: {location: 'https://example.com/'}}));
  assert.equal(sample.status, 302);
  assert.ok(assessLiveIceo(sample, NOW).failures.includes('http-200'));
});

test('invalid monitor input cannot be misreported as a pass', () => {
  assert.throws(() => assessLiveIceo(null, NOW), /DLKT_LIVE_ICEO_INPUT/);
  assert.throws(() => assessLiveIceo(fixture(), NaN), /DLKT_LIVE_ICEO_INPUT/);
});

const rehashCard = card => {
  card.id = createHash('sha256').update(JSON.stringify(card.identity)).digest('hex').slice(0, 24);
  card.contentHash = createHash('sha256').update(JSON.stringify(cardContent(card))).digest('hex');
  return card;
};
const globalVoicesCard = (slug = 'controlled-title', published = NOW - 10_000) => {
  const url = 'https://globalvoices.org/2026/11/23/' + slug + '/';
  return rehashCard({
    id: '', identity: url, title: 'Controlled English title 🌍',
    topic: 'world', kind: 'publication', sourceUrl: url, publisher: 'Global Voices',
    sourceIds: ['gv-world'], date: new Date(published).toISOString(), dateLabel: 'Published',
    observedAt: time(20_000), contentHash: '', boundary: 'Synthetic observation fixture only.',
    deadline: null, version: null,
    attribution: 'Source: Global Voices. Controlled fixture attribution; no real article is claimed.',
    sourceState: 'verified', summary: 'Synthetic excerpt that must not enter the observation.',
    byline: 'Controlled fixture author', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
  });
};
const withCards = cards => {
  const sample = fixture(), snapshot = JSON.parse(sample.body);
  snapshot.cards = cards; sample.body = JSON.stringify(snapshot); return sample;
};

test('title observation retains the exact validated reference and credits without authority or excerpts', () => {
  const card = globalVoicesCard(), sample = withCards([card]), original = JSON.stringify(sample);
  const observation = observeGlobalVoicesTitle(sample, NOW);
  assert.equal(observation.reason, 'CANDIDATE_OBSERVED');
  assert.match(observation.scope, /Observation only; no grant/);
  assert.deepEqual(observation.candidate.reference, {
    kind: 'global', cardId: card.id, identity: card.identity, revision: card.contentHash,
    contentHash: card.contentHash, sourceUrl: card.sourceUrl, cityId: null,
  });
  assert.equal(observation.candidate.title, card.title);
  assert.equal(observation.candidate.titleCodepoints, 26);
  assert.equal(observation.candidate.byline, card.byline);
  assert.equal(observation.candidate.licenseUrl, card.licenseUrl);
  assert.equal(observation.candidate.attribution, card.attribution);
  assert.deepEqual(observation.candidate.sourceIds, card.sourceIds);
  assert.deepEqual(observation.candidate.proposedFields, ['title']);
  assert.equal(observation.candidate.proposedTargetLanguage, 'ro');
  assert.match(observation.candidate.sourceLanguageBasis, /no item-language detection/);
  for (const forbidden of ['summary', 'grant', 'decisionId', 'transmissionApproved', 'publicationApproved'])
    assert.equal(Object.hasOwn(observation.candidate, forbidden), false, forbidden);
  assert.equal(JSON.stringify(sample), original);
  assert.ok(Buffer.byteLength(JSON.stringify(observation), 'utf8') < 16_384);
});

test('selection is deterministic, favors the newest eligible publication and accepts the culture feed', () => {
  const older = globalVoicesCard('older', NOW - 30_000);
  const newest = globalVoicesCard('newest', NOW - 5000);
  newest.sourceIds = ['gv-culture']; newest.topic = 'culture'; rehashCard(newest);
  assert.equal(observeGlobalVoicesTitle(withCards([older, newest]), NOW).candidate.reference.cardId, newest.id);
  assert.deepEqual(observeGlobalVoicesTitle(withCards([newest, older]), NOW),
    observeGlobalVoicesTitle(withCards([older, newest]), NOW));
  const tie = globalVoicesCard('tie', NOW - 5000);
  const expected = [newest.id, tie.id].sort()[0];
  assert.equal(observeGlobalVoicesTitle(withCards([tie, newest]), NOW).candidate.reference.cardId, expected);
  assert.deepEqual(observeGlobalVoicesTitle(withCards([tie, newest]), NOW),
    observeGlobalVoicesTitle(withCards([newest, tie]), NOW));
});

test('foreign publisher, source, origin or missing credits cannot become a Global Voices candidate', () => {
  const changes = [
    card => { card.publisher = 'Other publisher'; },
    card => { card.sourceIds = ['news-unclassified']; },
    card => { card.sourceIds = ['gv-world', 'news-unclassified']; },
    card => { card.sourceUrl = card.identity = 'https://www.theguardian.com/world/2026/nov/23/controlled'; },
    card => { card.sourceUrl = card.identity = 'https://globalvoices.org/2026/11/23/controlled/?tracking=1'; },
    card => { delete card.byline; },
    card => { card.licenseUrl = 'https://creativecommons.org/licenses/by/4.0/'; },
    card => { card.sourceState = 'partial'; },
  ];
  for (const [index, change] of changes.entries()) {
    const card = globalVoicesCard(); change(card); rehashCard(card);
    const sample = withCards([card]), result = observeGlobalVoicesTitle(sample, NOW);
    assert.equal(result.candidate, null, 'negative case ' + index);
    assert.equal(result.reason, 'NO_CURRENT_VALID_GLOBAL_VOICES_TITLE');
    assert.equal(assessLiveIceo(sample, NOW).status, 'ICEO_LIVE_HEALTHY');
  }
});

test('expired or future publications and source observations are not pilot candidates', () => {
  const changes = [
    card => { card.date = time(86_400_000); },
    card => { card.date = time(-1); },
    card => { card.observedAt = time(3_600_000); },
    card => { card.observedAt = time(-1); },
  ];
  for (const change of changes) {
    const card = globalVoicesCard(); change(card); rehashCard(card);
    assert.equal(observeGlobalVoicesTitle(withCards([card]), NOW).candidate, null);
  }
  const barelyCurrent = globalVoicesCard('inside-window', NOW - 86_400_000 + 1);
  barelyCurrent.observedAt = time(3_600_000 - 1);
  assert.equal(observeGlobalVoicesTitle(withCards([rehashCard(barelyCurrent)]), NOW).reason, 'CANDIDATE_OBSERVED');
});

test('forged hashes, extra fields and non-plain or oversized titles are rejected', () => {
  const cases = [
    () => ({...globalVoicesCard(), contentHash: '0'.repeat(64)}),
    () => ({...globalVoicesCard(), id: '0'.repeat(24)}),
    () => ({...globalVoicesCard(), authority: true}),
    () => rehashCard({...globalVoicesCard(), title: '<script>not plain text</script>'}),
    () => rehashCard({...globalVoicesCard(), title: 'unsafe\u202etext'}),
    () => rehashCard({...globalVoicesCard(), title: 'x'.repeat(4001)}),
    () => rehashCard({...globalVoicesCard(), byline: 'Author\nInjected'}),
  ];
  for (const [index, make] of cases.entries())
    assert.equal(observeGlobalVoicesTitle(withCards([make()]), NOW).candidate, null, 'invalid case ' + index);
});

test('conflicting repeated identities are excluded instead of choosing a revision', () => {
  const first = globalVoicesCard(), second = rehashCard({...first, title: 'A different controlled title'});
  assert.equal(first.id, second.id);
  assert.notEqual(first.contentHash, second.contentHash);
  assert.equal(observeGlobalVoicesTitle(withCards([first, second]), NOW).candidate, null);
  assert.deepEqual(observeGlobalVoicesTitle(withCards([first, second]), NOW),
    observeGlobalVoicesTitle(withCards([second, first]), NOW));
});

test('missing candidates leave the existing monitor contract intact and unhealthy input yields no candidate', () => {
  const sample = fixture(), before = assessLiveIceo(sample, NOW);
  assert.deepEqual(observeGlobalVoicesTitle(sample, NOW), {
    version: 'dlkt-global-voices-title-observation-1',
    scope: 'Observation only; no grant, transmission approval or publication authority.',
    reason: 'NO_CURRENT_VALID_GLOBAL_VOICES_TITLE', candidate: null,
    diagnostics: {
      sourceStates: [{id: 'gv-world', state: null, error: null}, {id: 'gv-culture', state: null, error: null}],
      matchedCards: 0, matchedCounts: {'gv-world': 0, 'gv-culture': 0},
      rejectedCounts: {schema: 0, credits: 0, provenance: 0, time: 0, hash: 0}, rejectedExample: null,
    },
  });
  assert.deepEqual(assessLiveIceo(sample, NOW), before);
  const broken = withCards([globalVoicesCard()]); broken.status = 503;
  assert.equal(observeGlobalVoicesTitle(broken, NOW).reason, 'SNAPSHOT_NOT_HEALTHY');
  assert.equal(observeGlobalVoicesTitle(broken, NOW).candidate, null);
  assert.equal(observeGlobalVoicesTitle(null, NOW).reason, 'INVALID_SAMPLE');
  assert.equal(observeGlobalVoicesTitle(sample, NaN).reason, 'INVALID_SAMPLE');
  assert.equal(observeGlobalVoicesTitle({...sample, body: 'x'.repeat(1_048_577)}, NOW).reason, 'INVALID_SAMPLE');
});

test('freshness report and title observation reuse one collected response', async () => {
  const source = withCards([globalVoicesCard()]); let requests = 0;
  const sample = await collectLiveIceo(async (url, options) => {
    requests++; assert.equal(url, LIVE_ICEO_ORIGIN + LIVE_ICEO_PATH);
    assert.equal(options.method, 'GET'); assert.equal(options.credentials, 'omit');
    return new Response(source.body, {headers: source.headers});
  });
  assert.equal(assessLiveIceo(sample, NOW).status, 'ICEO_LIVE_HEALTHY');
  assert.equal(observeGlobalVoicesTitle(sample, NOW).reason, 'CANDIDATE_OBSERVED');
  assert.equal(requests, 1);
});


test('diagnostics identify only the two actual feed states and bound the existing public error field', () => {
  const card = globalVoicesCard('diagnostic-credits'); delete card.byline; rehashCard(card);
  const sample = withCards([card]), snapshot = JSON.parse(sample.body);
  snapshot.sources.push(
    {id: 'gv-world', state: 'unavailable', error: 'PUBLIC_FAILURE\n' + 'x'.repeat(2000), token: 'DO_NOT_EXPORT_PRIVATE_FIELD'},
    {id: 'gv-culture', state: 'partial', error: null},
    {id: 'other-source', state: 'unavailable', error: 'UNRELATED_FAILURE'},
  );
  sample.body = JSON.stringify(snapshot);
  const original = JSON.stringify(sample), result = observeGlobalVoicesTitle(sample, NOW), diagnostic = result.diagnostics;
  assert.equal(result.candidate, null);
  assert.deepEqual(diagnostic.sourceStates.map(source => [source.id, source.state]),
    [['gv-world', 'unavailable'], ['gv-culture', 'partial']]);
  assert.ok([...diagnostic.sourceStates[0].error].length <= 160);
  assert.equal(diagnostic.sourceStates[0].error.includes('\n'), false);
  assert.equal(diagnostic.matchedCards, 1);
  assert.deepEqual(diagnostic.matchedCounts, {'gv-world': 1, 'gv-culture': 0});
  assert.equal(diagnostic.rejectedCounts.credits, 1);
  assert.deepEqual(diagnostic.rejectedExample, {sourceUrl: card.sourceUrl, reason: 'credits'});
  assert.deepEqual(Object.keys(diagnostic.rejectedExample).sort(), ['reason', 'sourceUrl']);
  const output = JSON.stringify(diagnostic);
  for (const omitted of [card.title, card.summary, card.id, card.contentHash, 'DO_NOT_EXPORT_PRIVATE_FIELD', 'UNRELATED_FAILURE'])
    assert.equal(output.includes(omitted), false, omitted);
  assert.equal(JSON.stringify(sample), original);
  assert.equal(assessLiveIceo(sample, NOW).status, 'ICEO_LIVE_HEALTHY');
});

test('bounded rejection diagnostics cannot admit schema, credit, provenance, time or hash failures', () => {
  const cards = [
    {...globalVoicesCard('diagnostic-schema'), authority: true},
    rehashCard({...globalVoicesCard('diagnostic-credits'), byline: ''}),
    {...globalVoicesCard('diagnostic-provenance'), sourceIds: ['gv-world', 'news-unclassified']},
    {...globalVoicesCard('diagnostic-time'), observedAt: time(3_600_000)},
    {...globalVoicesCard('diagnostic-hash'), contentHash: '0'.repeat(64)},
  ];
  const first = observeGlobalVoicesTitle(withCards(cards), NOW);
  const reversed = observeGlobalVoicesTitle(withCards([...cards].reverse()), NOW);
  assert.equal(first.candidate, null);
  assert.equal(first.reason, 'NO_CURRENT_VALID_GLOBAL_VOICES_TITLE');
  assert.equal(first.diagnostics.matchedCards, 5);
  assert.deepEqual(first.diagnostics.rejectedCounts, {schema: 1, credits: 1, provenance: 1, time: 1, hash: 1});
  assert.deepEqual(first, reversed);
  assert.ok(Buffer.byteLength(JSON.stringify(first.diagnostics), 'utf8') < 5000);
});

test('foreign URLs are not copied into diagnostics and unrelated unavailable sources do not label Global Voices', () => {
  const card = globalVoicesCard('foreign');
  card.sourceUrl = card.identity = 'https://www.theguardian.com/world/2026/nov/23/controlled'; rehashCard(card);
  const sample = withCards([card]), snapshot = JSON.parse(sample.body);
  snapshot.sources.push({id: 'eff-digital', state: 'unavailable', error: 'UNRELATED_FAILURE'});
  sample.body = JSON.stringify(snapshot);
  const result = observeGlobalVoicesTitle(sample, NOW);
  assert.equal(result.candidate, null);
  assert.equal(result.diagnostics.rejectedCounts.provenance, 1);
  assert.equal(result.diagnostics.rejectedExample, null);
  assert.deepEqual(result.diagnostics.sourceStates,
    [{id: 'gv-world', state: null, error: null}, {id: 'gv-culture', state: null, error: null}]);
  assert.equal(JSON.stringify(result.diagnostics).includes('theguardian.com'), false);
});
