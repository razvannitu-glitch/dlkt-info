// @ts-check
import assert from 'node:assert/strict';
import {eventReadingOriginal, newsPresentationCategory, newsReadingRevision, newsSourcePublisher} from '../source/public/news-page-contracts.js';
import {explainEvidenceSubject, explainNewsSubject, NEWS_TAXONOMY_VERSION} from '../source/public/news-taxonomy.js';

/** @import {NewsPage, NewsPageItem, NewsStorySource} from '../source/src/iceo/news-page-contracts.js' */
/** @typedef {{page:NewsPage, item:NewsPageItem, position:number, slot:{scope:string, round:number}, sources:readonly NewsStorySource[], reading:{brief?:{revision:string}|null, publisherReading?:{url:string}|false}, titleStatus:string, summaryStatus:string}} EventObservation */

/** @param {string[]} args */
export function editionOptions(args) {
  let daily = false;
  let requireComplete = false;
  /** @type {string|null} */
  let eventUrl = null;
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (flag === '--daily' && !daily) {
      daily = true;
    } else if (flag === '--require-complete' && !requireComplete) {
      requireComplete = true;
    } else if (flag === '--event-url' && eventUrl === null) {
      const value = args[++index];
      const url = value && URL.canParse(value) ? new URL(value) : null;
      assert.ok(value && value.length <= 3000 && value.startsWith('https://') && url?.protocol === 'https:' && !url.username && !url.password
        && !url.port && !value.includes('#') && !/[\s\\\u0000-\u001f\u007f]/u.test(value), 'EXPECTED_EXACT_HTTPS_ORIGINAL_URL');
      eventUrl = value;
    } else {
      throw Error('Usage: <reading-language> <GeoNames-city-id> [--daily] [--event-url <exact-https-original>] [--require-complete]');
    }
  }
  return {daily, eventUrl, requireComplete};
}

/** @param {NewsStorySource} source */
function originalRecord(source) {
  const {card} = source;
  const article = source.kind === 'global' ? source.card : source.card.news;
  assert.ok(article, 'EVENT_TRACE_ORIGINAL');
  const classification = source.kind === 'global' ? explainEvidenceSubject(source.card)
    : explainNewsSubject(article.title, card.sourceUrl);
  const publisherKey = newsSourcePublisher(source);
  assert.ok(publisherKey, 'EVENT_TRACE_PUBLISHER');
  return {id:card.id, url:card.sourceUrl, revision:newsReadingRevision(source), publisher:card.publisher, publisherKey,
    topic:article.topic,
    category:classification.classification?.category ?? null, classificationReason:classification.reason};
}

/** @param {EventObservation} event */
function matchedEvent({page, item, position, slot, sources, reading, titleStatus, summaryStatus}) {
  const originals = sources.map(originalRecord);
  const nativeOriginal = eventReadingOriginal(item, page.language, page.countryCode);
  return {status:'found', eventKey:item.story?.key ?? item.key, representativeUrl:item.card.sourceUrl,
    position, round:slot.round + 1, geographicPackage:slot.scope, catalogCityWitness:item.catalogCity ?? null,
    groupingBasis:item.story?.basis ?? null, taxonomyVersion:NEWS_TAXONOMY_VERSION,
    displayedCategory:newsPresentationCategory(item) ?? 'other',
    orderEvidence:item.nf ?? null, originalCount:originals.length,
    publisherCount:new Set(originals.map(source => source.publisherKey)).size, originals,
    reading:{locale:page.language, titleStatus, summaryStatus, nativeCandidateId:nativeOriginal.card.id,
      nativeCandidateRevision:newsReadingRevision(nativeOriginal), reviewedRevision:reading.brief?.revision ?? null,
      publisherReadingUrl:reading.publisherReading ? reading.publisherReading.url : null}};
}

/** The URL is only compared with validated edition originals; it is never requested.
 * @param {string} url */
export function traceEditionEvent(url) {
  let observed = 0;
  /** @type {ReturnType<typeof matchedEvent>|undefined} */
  let match;
  return {
    /** @param {EventObservation} event */
    onEvent(event) {
      observed++;
      if (event.sources.some(source => source.card.sourceUrl === url)) {
        assert.ok(!match, 'EVENT_TRACE_MULTIPLE_MATCHES');
        match = matchedEvent(event);
      }
    },
    /** Call only after the full edition and both official release receipts were verified.
     * @param {number} expectedEvents */
    result(expectedEvents) {
      assert.ok(observed === expectedEvents, 'EVENT_TRACE_INCOMPLETE');
      return match ? {...match, matchedOriginalUrl:url} : {status:'absent-from-edition'};
    },
  };
}
