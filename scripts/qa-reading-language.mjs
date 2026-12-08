import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {simplifiedEvidence,traditionalEvidence} from './qa-unihan-variants.mjs';
import {NEWS_SERVER_PAGE_SIZE, validNewsCityId, newsOriginalLanguage, eventReadingOriginal, newsPresentationCategory, newsReadingRevision, newsSourcePublisher} from '../source/public/news-page-contracts.js';
import {prepareReviewedEventBriefs, reviewedEventBrief, reviewedEvidenceDigest} from '../source/public/reviewed-event-briefs.js';
import {LOCALES} from '../source/public/i18n-locale.js';
import {confirmsFieldLanguage,confirmsPublisherFieldLanguage} from './qa-field-language.mjs';

const normalize = value => typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ') : '';
const successful = new Set(['source', 'reviewed', 'publisher']);
const signature = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function readingLocales(args) {
  const selected = args.length === 1 && args[0] === 'all' ? LOCALES.map(locale => locale.code) : args;
  if (selected.length < 2 || selected.length > LOCALES.length || new Set(selected).size !== selected.length
      || !selected.every(code => LOCALES.some(locale => locale.code === code)))
    throw Error('Expected all or at least two distinct supported language codes after --reading-languages');
  return [...selected, selected[0]];
}

export function readingJourneyOptions(args) {
  const rest = [...args];
  const index = rest.indexOf('--city');
  const cityId = index < 0 ? 'rotating' : rest.splice(index, 2)[1];
  if ((cityId !== 'rotating' && !validNewsCityId(cityId)) || rest.shift() !== '--reading-languages') throw Error('LIVE_READER_ARGUMENT');
  return {cityId, locales:readingLocales(rest)};
}

// Executed in the browser. Only the main face of the card is eligible; source details are separate.
export function readVisibleNews() {
  const root = document.querySelector('#discovery-cards');
  const visible = element => element && !element.closest('details,[hidden],[aria-hidden="true"]')
    && element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible';
  const cards = [...document.querySelectorAll('#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])')];
  return {
    locale: document.getElementById('reader-language')?.value,
    busy: root?.getAttribute('aria-busy'),
    newsroom: root?.dataset.newsroomReadings ?? null,
    cards: cards.map(card => {
      const elements = selector => [...card.querySelectorAll(selector)].filter(visible);
      const read = element => element ? {text: element.innerText, lang: element.lang} : null;
      const headings = elements('h3');
      const summaries = elements('[data-event-brief-field="summary"],[data-editorial-original-field="summary"],[data-publisher-reading-field="summary"]');
      const heading = headings.length === 1 ? headings[0] : null;
      const wording = heading?.querySelector('[data-editorial-original-field="title"],[data-publisher-reading-field="title"]');
      const publisherSource=elements('a[data-publisher-reading-source]')[0];
      const publisherLicense=elements('a[data-publisher-reading-license]')[0];
      const links = [...card.querySelectorAll('a.source-link[href],a.news-story-source-link[href]')]
        .filter(link => !link.matches('[data-publisher-reading-source]') && !link.closest('[data-news-updates],.local-card details.evidence')).map(link => link.href);
      return {
        key: card.dataset.newsStreamKey, title: read(heading), titleLang: wording?.lang ?? heading?.lang,
        summary: summaries.length === 1 ? read(summaries[0]) : null,
        reviewed: card.dataset.eventBriefRevision ?? null,
        publisher:card.dataset.readingFields==='publisher' && {
          url:publisherSource?.href, credit:publisherSource?.innerText, licenseUrl:publisherLicense?.href,
          title:heading?.matches('[data-publisher-reading-field="title"]') || Boolean(heading?.querySelector('[data-publisher-reading-field="title"]')),
          summary:summaries.length===1 && summaries[0].matches('[data-publisher-reading-field="summary"]'),
        },
        credit: elements('[data-event-brief-credit]')[0]?.innerText ?? '',
        sources: [...new Set(links)].sort(),
      };
    }),
  };
}

function nativeFieldStatus(text, sourceLanguage, locale, displayedLanguage = locale) {
  if (displayedLanguage===locale && confirmsFieldLanguage(text,locale))return 'source';
  if (!sourceLanguage) return 'unknown-source-language';
  if (sourceLanguage !== locale) return 'foreign-original';
  return displayedLanguage===locale?'source-language-unconfirmed':'unverified-language';
}

const require = createRequire(import.meta.url);
const chineseWords = new Intl.Segmenter('zh', {granularity:'word'});

// Only use this orthographic check on a current, source-bound reviewed brief. A
// script label or Han script by itself cannot distinguish Chinese from Japanese.
function confirmsReviewedChinese(text,locale) {
  const wanted = locale === 'zh-Hans' ? simplifiedEvidence : traditionalEvidence;
  const opposite = locale === 'zh-Hans' ? traditionalEvidence : simplifiedEvidence;
  const markers = new Set();
  for (const letter of text) {
    if (!/\p{L}/u.test(letter)) continue;
    if (!/\p{Unified_Ideograph}/u.test(letter) || opposite.has(letter)) return false;
    if (wanted.has(letter)) markers.add(letter);
  }
  if (markers.size < 2) return false;
  const words = [...chineseWords.segment(text)].filter(part => part.isWordLike && /\p{Unified_Ideograph}/u.test(part.segment));
  if (words.length < 3) return false;
  // Use the same offline model already loaded by the field check. Keep ambiguous
  // results and mixed-script names unconfirmed rather than guessing their prose.
  try {
    const candidates = require('tinyld/heavy').detectAll(text);
    return candidates.length === 1 && candidates[0].lang === 'zh';
  } catch {
    return false;
  }
}

function reviewedFieldStatus(text, locale) {
  // Matching the editorial record proves which wording was served. Check its language separately.
  const confirmed = locale === 'zh-Hans' || locale === 'zh-Hant'
    ? confirmsReviewedChinese(text,locale) : confirmsFieldLanguage(text,locale);
  return confirmed ? 'reviewed' : 'unverified-language';
}

/** Availability in the captured public API and catalog, without a translation-provider request. */
export function availableReadingField(expected, field, locale) {
  const brief = expected.brief;
  const publisher=expected.publisherReading;
  if(!brief && publisher?.locale===locale && confirmsPublisherFieldLanguage(publisher[field],locale))return 'publisher';
  const reading = brief ?? expected;
  const text = normalize(reading[field]);
  if (!text) return 'missing';
  if (field === 'summary' && text === normalize(reading.title)) return 'repeated-title';
  if (brief) return reviewedFieldStatus(text, locale);
  return nativeFieldStatus(expected[field], expected.language, locale);
}

function classify(field, row, expected, locale) {
  const observed = row?.[field];
  if (!normalize(observed?.text)) return 'missing';
  if (field === 'summary' && normalize(observed.text) === normalize(row.title?.text)) return 'repeated-title';
  const language = field === 'title' ? row.titleLang : observed.lang;
  const text = normalize(observed.text), original = normalize(expected[field]), brief = expected.brief;
  if (brief && row.reviewed === brief.revision && normalize(row.credit) === normalize(brief.credit)
      && text === normalize(brief[field]) && language === locale) return reviewedFieldStatus(text, locale);
  const publisher=expected.publisherReading,shown=row.publisher;
  if (publisher?.locale===locale && shown?.[field] && language===locale && text===normalize(publisher[field])
      && shown.url===publisher.url && shown.licenseUrl===publisher.licenseUrl && normalize(shown.credit)===normalize(publisher.credit)
      && confirmsPublisherFieldLanguage(observed.text,locale)) return 'publisher';
  if (original && text === original) return nativeFieldStatus(observed.text, expected.language, locale, language);
  // No provider reply is admitted by this read-only probe. Formatting, a locale attribute or a status
  // badge alone cannot authenticate a machine translation, a placeholder, or a missing excerpt.
  return 'unverified-copy';
}

export function assessReading(locale, expected, snapshot, eligibleEditionTotal=expected.length) {
  const byKey = new Map(snapshot.cards.map(row => [row.key, row]));
  const rows = expected.map(item => {
    const row = byKey.get(item.key);
    return {key:item.key, title:classify('title', row, item, locale), summary:classify('summary', row, item, locale),
      sourcesMatch: Boolean(row) && JSON.stringify(row.sources) === JSON.stringify(item.sources)};
  });
  const title = rows.filter(row => successful.has(row.title)).length;
  const summary = rows.filter(row => successful.has(row.summary)).length;
  const complete = rows.filter(row => successful.has(row.title) && successful.has(row.summary)).length;
  const sameOrder = expected.length === snapshot.cards.length && byKey.size === expected.length
    && new Set(expected.map(item => item.key)).size === expected.length
    && expected.every((item, index) => item.key === snapshot.cards[index].key);
  const expectedSampleSize=Math.min(NEWS_SERVER_PAGE_SIZE,eligibleEditionTotal);
  return {locale,total:expected.length,eligibleEditionTotal,expectedSampleSize,title,summary,complete,sameOrder,
    pass: expected.length > 0 && expected.length === expectedSampleSize && sameOrder && snapshot.locale === locale && complete === expected.length && rows.every(row => row.sourcesMatch),rows};
}

export async function expectedReadings(page, catalog, observedAt) {
  await prepareReviewedEventBriefs(page.items, page.language, 300, catalog);
  return page.items.map(item => {
    const sources = [item, ...(item.story?.related ?? [])];
    const original = eventReadingOriginal(item, page.language, page.countryCode);
    const text = original.kind === 'local' ? original.card.news : original.card;
    return {
      key:item.key, title:original.card.title, summary:text?.summary, language:newsOriginalLanguage(original),
      sources:[...new Set(sources.map(source => source.card.sourceUrl))].sort(),
      brief:reviewedEventBrief(item, page.language, observedAt ?? Date.now()),
      publisherReading:!item.story && original.kind==='global' && item.publisherReading?.locale===page.language &&
        item.publisherReading.originalId===original.card.id && item.publisherReading.originalRevision===original.card.contentHash
          ? item.publisherReading : undefined,
    };
  });
}

// Export only reproducible editorial work from the measured DOM. No publisher prose or pagination tokens.
export async function newsroomQueue(page, assessment, verifiedSourceGroups) {
  const missing=[];
  for (const [index,row] of assessment.rows.entries()) {
    if (successful.has(row.title) && successful.has(row.summary)) continue;
    const item=page.items[index];
    if (item.key !== row.key) throw Error('READING_QUEUE_ORDER_CHANGED');
    const sources=verifiedSourceGroups?.[index] ?? [item,...(item.story?.related??[])];
    // Only a grouping supported by the public reading renderer can receive an authoring digest.
    const complete=!item.story || item.story.basis==='shared-event' && item.story.nextSourcesCursor===null && sources.length===item.story.sourceTotal;
    missing.push({key:item.story?.key??item.key,url:item.card.sourceUrl,sourceUrls:sources.map(source=>source.card.sourceUrl),
      evidenceSha256:complete?await reviewedEvidenceDigest(sources):null,titleStatus:row.title,summaryStatus:row.summary});
  }
  return {locale:page.language,epoch:page.epoch,revision:page.revision,generatedAt:page.generatedAt,missing};
}

// A recent-period edition can shed expired stories while retaining its epoch and revision.
export function readingEditionEvidence(page) {
  const entries = object => Object.entries(object ?? {}).sort(([left],[right]) => left < right ? -1 : left > right ? 1 : 0);
  return signature([page.total,page.filteredTotal,page.articleTotal,entries(page.coverage),entries(page.counts),
    entries(page.primaryCounts ?? page.counts),entries(page.geographicPackages)]);
}

// The renderer may promote a native-language original into a limited preview or trim
// a preview to fit the byte budget. Only original evidence belongs to this identity.
export function readingPageIdentity(page) {
  const sourceGroups = [];
  const events = page.items.map(item => {
    const story = item.story;
    const stamps = [item,...(story?.related ?? [])].map(source => {
      const topic = source.kind === 'local' ? source.card.news?.topic : source.card.topic;
      return [signature(source.card.sourceUrl), signature([source.card.id,newsReadingRevision(source),newsSourcePublisher(source),topic])];
    });
    const primary = stamps[0];
    if (story) {
      stamps.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
      sourceGroups.push({key:story.key, partial:Boolean(story.nextSourcesCursor), originals:stamps});
    }
    return [item.key,story?.key ?? item.key,newsPresentationCategory(item),
      [...(story?.categories ?? (item.category ? [item.category] : []))].sort(),
      story?.basis ?? null,story?.sourceTotal ?? 1,primary];
  });
  return {identity:signature(events), sourceGroups, partialSourceGroups:sourceGroups.filter(group => group.partial).length};
}

function compareReadingSourceGroups(stages) {
  const seen = new Map();
  let status = 'same';
  for (const stage of stages) for (const group of stage.sourceGroups ?? []) {
    const members = group.originals.map(([key]) => key);
    const membership = signature(members);
    const prior = seen.get(group.key) ?? {revisions:new Map(), firstMembership:membership, complete:null};
    for (const [key, revision] of group.originals) {
      if ((prior.complete && !prior.complete.has(key)) || (prior.revisions.has(key) && prior.revisions.get(key) !== revision))
        return 'changed';
      prior.revisions.set(key,revision);
    }
    if (!group.partial) {
      // A complete view must include every original already seen in this event.
      if (prior.revisions.size !== members.length) return 'changed';
      prior.complete = new Set(members);
    }
    if (prior.firstMembership !== membership) status = 'inconclusive';
    seen.set(group.key,prior);
  }
  return status;
}

export function assessReadingJourney(stages) {
  const first = stages[0];
  const visited = stages.slice(0,-1).map(stage => stage.locale);
  const roundTrip = visited.length >= 2 && new Set(visited).size === visited.length
    && visited.every(code => LOCALES.some(locale => locale.code === code)) && first.locale === stages.at(-1).locale;
  const sameEdition = roundTrip && Boolean(first.editionEvidence) && stages.every(stage => stage.epoch === first.epoch
    && stage.revision === first.revision && stage.context === first.context && stage.editionEvidence === first.editionEvidence);
  const sameEvents = stages.every(stage => stage.identity === first.identity);
  const sources = sameEvents ? compareReadingSourceGroups(stages) : 'changed';
  const sameOrderAndSources = sameEdition && sources === 'same';
  let status='READING_ACCEPTED';
  if (!roundTrip) status='READING_NOT_MEASURED';
  else if (!sameEdition) status='READING_EDITION_CHANGED';
  else if (sources === 'changed' || stages.some(stage => stage.sameOrder === false || stage.rows?.some(row => !row.sourcesMatch))) status='READING_IDENTITIES_CHANGED';
  else if (sources === 'inconclusive') status='READING_SOURCE_PREVIEW_INCONCLUSIVE';
  else if (stages.some(stage => stage.total !== stage.expectedSampleSize)) status='READING_SAMPLE_INCOMPLETE';
  else if (!stages.every(stage => stage.pass === true)) status='READING_COVERAGE_INCOMPLETE';
  return {status,roundTrip,sameEdition,sameOrderAndSources,pass:status==='READING_ACCEPTED'};
}

// Use structured CDP arguments for catalog data, including names in non-Latin scripts.
export async function selectReadingCity(cdp, evaluate, pause, city) {
  const deadline = Date.now() + 18_000;
  let opened = false;
  while (Date.now() < deadline) {
    if (!opened && await evaluate(cdp, `(() => {
      if (!document.querySelector('#reader-language option')) return false;
      const chooser = document.getElementById('place-dialog'), query = document.getElementById('place-query');
      if (!chooser.open) {
        const trigger = document.getElementById('glance-city');
        if (!trigger?.getClientRects().length) return false;
        trigger.click();
      }
      if (!chooser.open) return false;
      query.focus();
      query.select();
      return document.activeElement === query;
    })()`)) {
      await cdp('Input.insertText', {text:city.name});
      opened = true;
    }
    if (opened) {
      const {result} = await cdp('Runtime.evaluate', {expression:'document'});
      try {
        const choice = await cdp('Runtime.callFunctionOn', {objectId:result.objectId, returnByValue:true,
          functionDeclaration: `function (id) {
            const button = [...this.querySelectorAll('#place-results button[data-city-id]')].find(el => el.dataset.cityId === id);
            if (!button) return false;
            button.click();
            return true;
          }`, arguments:[{value:city.id}]});
        if (choice.exceptionDetails) throw Error('READING_CITY_PICKER_FAILED');
        if (choice.result.value === true) return;
      } finally {
        await cdp('Runtime.releaseObject',{objectId:result.objectId});
      }
    }
    await pause(100);
  }
  throw Error('READING_CITY_PICKER_UNAVAILABLE');
}

export function readingJourneyPageMatches(page, locale, city, dailyHome=false) {
  return page?.language === locale && page.cityId === city.id && page.countryCode === city.countryCode
    && page.cityConfirmed === true && page.neighborhood === undefined && page.filter === 'all'
    && page.sourceScope === 'all' && page.period === (dailyHome?'today':'recent') && (page.selection ?? 'browse') === (dailyHome?'nf':'browse');
}

export async function observeReadingJourney({origin,cdp,traffic,evaluate,pause,city,locales,saveStage,dailyHome=false}) {
  const stages = [];
  try {
    for (const [index, locale] of locales.entries()) {
      const batch = traffic.next();
      if (index === 0) {
        await cdp('Page.navigate',{url: origin + '/?lang=' + encodeURIComponent(locale)});
        await selectReadingCity(cdp,evaluate,pause,city);
      }
      else {
        const changed = await evaluate(cdp, `(() => {
          const menu = document.getElementById('header-menu'), picker = document.getElementById('reader-language');
          if (!picker.getClientRects().length && menu?.getClientRects().length) menu.click();
          if (!picker.getClientRects().length) return false;
          picker.value=${JSON.stringify(locale)};
          picker.dispatchEvent(new Event('change',{bubbles:true}));
          if (menu?.getAttribute('aria-expanded') === 'true') menu.click();
          return picker.value === ${JSON.stringify(locale)};
        })()`);
        if (!changed) throw Error('READING_LANGUAGE_PICKER_UNAVAILABLE');
      }
      const deadline = Date.now() + 18_000;
      let page, expected, assessed, previousCatalog, receipt;
      while (Date.now() < deadline) {
        await traffic.settle();
        const entry = traffic.entries(batch).filter(entry => !entry.canceled && !entry.query.cursor).at(-1);
        const snapshot = await evaluate(cdp, '(' + readVisibleNews.toString() + ')()');
        if (readingJourneyPageMatches(entry?.readingPage,locale,city,dailyHome)
            && snapshot.locale === locale && snapshot.busy === 'false'
            && entry.readingPage.items.length && entry.readingPage.items.every((item,i) => item.key === snapshot.cards[i]?.key)
            && entry.readingPage.items.length === snapshot.cards.length) {
          const observed = traffic.readings(batch,locale);
          const catalog = observed?.catalog ?? (snapshot.newsroom === null ? undefined : null);
          if (page !== entry.readingPage || previousCatalog !== catalog) {
            page = entry.readingPage;
            previousCatalog = catalog;
            expected = await expectedReadings(page,previousCatalog);
          }
          assessed = assessReading(locale, expected, snapshot, page.filteredTotal);
          const published = new Set(previousCatalog?.rows.map(row=>row.revision));
          const applicable = expected.filter(item=>published.has(item.brief?.revision));
          const shown = new Set(assessed.rows.filter(row=>row.title==='reviewed' && row.summary==='reviewed').map(row=>row.key));
          receipt = {reader:snapshot.newsroom,status:observed?.status??null,error:observed?.error??null,
            rows:previousCatalog?.rows.length??null,applicable:applicable.length,shown:applicable.filter(item=>shown.has(item.key)).length};
          if (receipt.reader !== 'pending' && (receipt.reader !== 'ready' || previousCatalog)
              && receipt.shown === receipt.applicable) break;
        } else { page=undefined; }
        await pause(100);
      }
      if (!page) throw Error('READING_PUBLIC_PAGE_AND_DOM_NOT_MATCHED_' + locale);
      const delivered = receipt.reader !== 'pending' && (receipt.reader !== 'ready' || receipt.rows !== null)
        && receipt.shown === receipt.applicable;
      if(saveStage)await saveStage(page,await newsroomQueue(page,assessed));
      stages.push({...assessed,pass:assessed.pass && delivered,newsroom:receipt,epoch:page.epoch,revision:page.revision,generatedAt:page.generatedAt,
        cityId:page.cityId,countryCode:page.countryCode,filter:page.filter,period:page.period,sourceScope:page.sourceScope,
        context:signature([page.cityId,page.countryCode,page.sourceScope,page.period,page.filter,page.day]),
        editionEvidence:readingEditionEvidence(page),...readingPageIdentity(page)});
    }
  } catch(error) {
    return {status:'READING_NOT_MEASURED',pass:false,stages,unmeasuredLocale:locales[stages.length],error:String(error.message).slice(0,180)};
  }
  return {...assessReadingJourney(stages),stages};
}
