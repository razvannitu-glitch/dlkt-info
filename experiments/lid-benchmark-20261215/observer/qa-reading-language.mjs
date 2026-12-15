import {createHash} from 'node:crypto';
import {NEWS_SERVER_PAGE_SIZE, validNewsCityId, newsOriginalLanguage, eventReadingOriginal, newsPresentationCategory, newsReadingRevision, newsSourcePublisher} from '../source/public/news-page-contracts.js';
import * as reviewedReadings from '../source/public/reviewed-event-briefs.js';
import * as pageContracts from '../source/public/news-page-contracts.js';
import * as translationContracts from '../source/public/editorial-translation-contracts.js';
const {prepareReviewedEventBriefs,reviewedEventBrief,reviewedEvidenceDigest}=reviewedReadings;
import {LOCALES} from '../source/public/i18n-locale.js';
import {compactObservationEvidence,observedLanguageEvidence} from './qa-field-language.mjs';

const normalize = value => typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ') : '';
const successful = new Set(['source', 'reviewed', 'publisher', 'prepared']);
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
    recovery: root?.dataset.newsRecovery ?? null,
    context: {
      selection:root?.dataset.newsSelection ?? null,sourceScope:root?.dataset.sourceScope ?? null,
      filter:root?.dataset.newsSelection==='browse'&&document.getElementById('home-news-category')?.value==='complete'
        ?'all':document.getElementById('home-news-category')?.value ?? null,
      period:document.getElementById('home-news-period')?.value ?? null,
      day:document.getElementById('glance-date')?.dateTime ?? null,
      timeZone:document.getElementById('glance-date')?.dataset.timezone ?? null,
    },
    cards: cards.map(card => {
      const elements = selector => [...card.querySelectorAll(selector)].filter(visible);
      const read = element => element ? {text: element.innerText, lang: element.lang} : null;
      const headings = elements('h3');
      const summaries = elements('[data-event-brief-field="summary"],[data-editorial-original-field="summary"],[data-publisher-reading-field="summary"]');
      const heading = headings.length === 1 ? headings[0] : null;
      const wording = heading?.querySelector('[data-editorial-original-field="title"],[data-publisher-reading-field="title"]');
      const publisherSource=elements('a[data-publisher-reading-source]')[0];
      const publisherLicense=elements('a[data-publisher-reading-license]')[0];
      const attribution=elements('[data-editorial-reading-attribution]')[0];
      const badge=attribution?.querySelector('a[href="https://translate.google.com/"] img[alt="Google Translate"]');
      const notice=attribution?.querySelector('a[href$="/translation-notice.html"]');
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
        machine:{status:card.dataset.editorialReadingStatus,fields:card.dataset.readingFields,
          title:card.dataset.readingTitle,summary:card.dataset.readingSummary,
          attribution:Boolean(visible(badge)&&badge.complete&&badge.naturalWidth>0&&visible(notice)&&new URL(notice.href).origin===location.origin)},
        credit: elements('[data-event-brief-credit]')[0]?.innerText ?? '',
        sources: [...new Set(links)].sort(),
      };
    }),
  };
}

function nativeFieldStatus(text, sourceLanguage, locale, displayedLanguage = locale, evidence=compactObservationEvidence(locale)) {
  if (displayedLanguage===locale && evidence.field(text))return 'source';
  if (!sourceLanguage) return 'unknown-source-language';
  if (sourceLanguage !== locale) return 'foreign-original';
  return displayedLanguage===locale?'source-language-unconfirmed':'unverified-language';
}

/** Validate captured API evidence, not a DOM flag or a mocked provider response.
 * Legacy releases without the exact contract cannot certify prepared delivery.
 * This proves read-only delivery of an existing receipt, not new provider
 * execution or independent review of the publisher's rights. */
export function verifiedPreparedReading(item,page,at,evidence=compactObservationEvidence(page.language)) {
  const receipt=item?.preparedTranslation;
  if(!receipt||!Number.isFinite(at)||typeof pageContracts.newsTranslationContext!=='function'
    ||typeof pageContracts.newsSourceEvidenceEpoch!=='function'||typeof translationContracts.validPreparedTranslationReading!=='function')return null;
  try {
    const source=eventReadingOriginal(item,page.language,page.countryCode);
    const context=pageContracts.newsTranslationContext(source,pageContracts.newsSourceEvidenceEpoch(source,page),page.language);
    if(!context||!translationContracts.validPreparedTranslationReading(receipt,context,at))return null;
    const binding=context.contentBinding,expiry=Date.parse(receipt.reading.expiresAt),pageExpiry=Date.parse(page.expiresAt);
    if(!binding||!Number.isFinite(pageExpiry)||expiry>pageExpiry||expiry>at+300000)return null;
    const digest='hash' in binding?binding.hash:createHash('sha256').update(binding.localPayload,'utf8').digest('hex');
    if(digest!==receipt.contentHash)return null;
    const {fields,outcomes,sourceLanguages}=receipt.reading;
    if(!evidence.field(fields.title)||!evidence.field(fields.summary))return null;
    return Object.freeze({locale:page.language,expiry,fields:Object.freeze({...fields}),outcomes:Object.freeze({...outcomes}),sourceLanguages:Object.freeze({...sourceLanguages})});
  }catch{return null;}
}

/** Availability in the captured public API and catalog, without a translation-provider request. */
export function availableReadingField(expected, field, locale, at=Date.now(),evidence=compactObservationEvidence(locale)) {
  if (expected.brief && (!evidence.expanded||evidence.field(expected.brief[field]))) return 'reviewed';
  const publisher=expected.publisherReading;
  if(publisher?.locale===locale && evidence.publisher(publisher[field]))return 'publisher';
  if(expected.prepared?.locale===locale&&expected.prepared.expiry>at&&(!evidence.expanded||evidence.field(expected.prepared.fields[field])))return 'prepared';
  const text = normalize(expected[field]);
  if (!text) return 'missing';
  if (field === 'summary' && text === normalize(expected.title)) return 'repeated-title';
  return nativeFieldStatus(expected[field], expected.language, locale,locale,evidence);
}

function classify(field, row, expected, locale, at,evidence) {
  const observed = row?.[field];
  if (!normalize(observed?.text)) return 'missing';
  if (field === 'summary' && normalize(observed.text) === normalize(row.title?.text)) return 'repeated-title';
  const language = field === 'title' ? row.titleLang : observed.lang;
  const text = normalize(observed.text), original = normalize(expected[field]), brief = expected.brief;
  if (brief && row.reviewed === brief.revision && normalize(row.credit) === normalize(brief.credit)
      && text === normalize(brief[field]) && language === locale && (!evidence.expanded||evidence.field(observed.text))) return 'reviewed';
  const publisher=expected.publisherReading,shown=row.publisher;
  if (publisher?.locale===locale && shown?.[field] && language===locale && text===normalize(publisher[field])
      && shown.url===publisher.url && shown.licenseUrl===publisher.licenseUrl && normalize(shown.credit)===normalize(publisher.credit)
      && evidence.publisher(observed.text)) return 'publisher';
  if (original && text === original) return nativeFieldStatus(observed.text, expected.language, locale, language,evidence);
  const prepared=expected.prepared,machine=row.machine;
  if(prepared?.locale===locale&&prepared.expiry>at&&prepared.outcomes[field]==='translated'
    &&text===normalize(prepared.fields[field])&&language===locale+'-x-mtfrom-'+prepared.sourceLanguages[field]
    &&machine?.status==='ready'&&machine.fields==='translated'&&machine[field]==='translated'&&machine.attribution===true
    &&evidence.field(observed.text))return 'prepared';
  // Unbound provider wording, labels and synthetic responses are not proof.
  return 'unverified-copy';
}

export function assessReading(locale, expected, snapshot, eligibleEditionTotal=expected.length,at=Date.now(),evidence=compactObservationEvidence(locale)) {
  const byKey = new Map(snapshot.cards.map(row => [row.key, row]));
  const rows = expected.map(item => {
    const row = byKey.get(item.key);
    return {key:item.key, title:classify('title', row, item, locale,at,evidence), summary:classify('summary', row, item, locale,at,evidence),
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

/** Validate the actual DOM independently even when the API claims a matching language. */
export async function assessObservedReading(locale,expected,snapshot,eligibleEditionTotal=expected.length,at=Date.now()){
  const evidence=await observedLanguageEvidence(locale,snapshot.cards.flatMap(row=>[row.title?.text,row.summary?.text]));
  return assessReading(locale,expected,snapshot,eligibleEditionTotal,at,evidence);
}
/** The offline edition audit must apply the same independent evidence to exact API fields. */
export async function observedAvailableReadingFields(expected,locale,at=Date.now()){
  const evidence=await observedLanguageEvidence(locale,[expected.title,expected.summary,expected.brief?.title,expected.brief?.summary,
    expected.publisherReading?.title,expected.publisherReading?.summary,expected.prepared?.fields.title,expected.prepared?.fields.summary]);
  return {title:availableReadingField(expected,'title',locale,at,evidence),summary:availableReadingField(expected,'summary',locale,at,evidence)};
}
export async function expectedReadings(page, catalog, observedAt, presentationLocale=page.language) {
  const at=observedAt??Date.now();
  if(!LOCALES.some(locale=>locale.code===presentationLocale))throw Error('READING_LOCALE_INVALID');
  // Public assets are restored to the exact deployed release by the live QA
  // workflow. Legacy releases may not export the attached-receipt verifier.
  const sameLocale=presentationLocale===page.language;
  const legacy=page.items.filter(item=>!sameLocale||!Object.hasOwn(item,'editorialReading'));
  if(legacy.length)await prepareReviewedEventBriefs(legacy,presentationLocale,300,sameLocale?catalog:catalog??null);
  return Promise.all(page.items.map(async item => {
    const sources = [item, ...(item.story?.related ?? [])];
    const original = eventReadingOriginal(item, presentationLocale, page.countryCode);
    const text = original.kind === 'local' ? original.card.news : original.card;
    let brief=null;
    if(!sameLocale||!Object.hasOwn(item,'editorialReading'))brief=reviewedEventBrief(item,presentationLocale,at);
    else if(item.editorialReading!==null&&typeof reviewedReadings.verifyPreparedEditorialReading==='function'){
      const checked=await reviewedReadings.verifyPreparedEditorialReading(item,presentationLocale,item.editorialReading);
      if(checked&&Number.isFinite(at)&&checked.expiry>at){
        const evidence=await observedLanguageEvidence(presentationLocale,[checked.brief.title,checked.brief.summary]);
        if(evidence.field(checked.brief.title)&&evidence.field(checked.brief.summary))brief=checked.brief;
      }
    }
    if(brief&&(!sameLocale||compactObservationEvidence(presentationLocale).expanded)){
      const evidence=await observedLanguageEvidence(presentationLocale,[brief.title,brief.summary]);
      if(!evidence.field(brief.title)||!evidence.field(brief.summary))brief=null;
    }
    const fields=item.preparedTranslation?.reading?.fields;
    const preparedEvidence=sameLocale&&fields?await observedLanguageEvidence(presentationLocale,[fields.title,fields.summary]):compactObservationEvidence(presentationLocale);
    return {
      key:item.key, title:original.card.title, summary:text?.summary, language:newsOriginalLanguage(original),
      prepared:sameLocale?verifiedPreparedReading(item,page,at,preparedEvidence):null,
      sources:[...new Set(sources.map(source => source.card.sourceUrl))].sort(),
      brief,
      publisherReading:!item.story && original.kind==='global' && item.publisherReading?.locale===presentationLocale &&
        item.publisherReading.originalId===original.card.id && item.publisherReading.originalRevision===original.card.contentHash
          ? item.publisherReading : undefined,
    };
  }));
}

/** Separate missing source material from a language or rendering gap. Counts
 * exact admitted input code points, not a quotation, grant, price, or dispatch.
 * A policy marker is only a way to screen a source, never rights approval. */
export function readingPreparationInput(original, page, locale) {
  const title=original.kind==='local'?original.card.news?.title:original.card.title;
  const summary=original.kind==='local'?original.card.news?.summary:original.card.summary;
  const titlePresent=Boolean(normalize(title)),summaryPresent=Boolean(normalize(summary));
  const distinctSummary=titlePresent&&summaryPresent&&normalize(title.normalize('NFC'))!==normalize(summary.normalize('NFC'));
  const context=typeof pageContracts.newsTranslationContext==='function'&&typeof pageContracts.newsSourceEvidenceEpoch==='function'
    ?pageContracts.newsTranslationContext(original,pageContracts.newsSourceEvidenceEpoch(original,page),locale):null;
  const exact=context?.originalFields;
  // Do not infer input from a generated fallback or a language label.
  const completeInput=Boolean(exact&&distinctSummary&&exact.title===title&&exact.summary===summary);
  return {
    originalId:original.card.id,originalRevision:newsReadingRevision(original)??null,
    originalLanguage:newsOriginalLanguage(original),
    sourceFields:{title:titlePresent,summary:summaryPresent,distinctSummary},
    inputCodepoints:completeInput?[...exact.title].length+[...exact.summary].length:null,
    articlePolicy:context?.query.articlePolicy??null,
    // These are observations of the admitted source and existing reader, not
    // eligibility to transmit text. Rights are evaluated only by the registry.
    sourceStatus:!titlePresent?'source-title-missing':!summaryPresent?'source-summary-missing':
      !distinctSummary?'summary-repeats-title':!completeInput?'translation-reference-unavailable':'complete-input'
  };
}

// Export only reproducible editorial work from the measured DOM. No publisher prose or pagination tokens.
export async function newsroomQueue(page, assessment, verifiedSourceGroups, presentationLocale=page.language) {
  const missing=[];
  for (const [index,row] of assessment.rows.entries()) {
    if (successful.has(row.title) && successful.has(row.summary)) continue;
    const item=page.items[index];
    if (item.key !== row.key) throw Error('READING_QUEUE_ORDER_CHANGED');
    const sources=verifiedSourceGroups?.[index] ?? [item,...(item.story?.related??[])];
    // Only a grouping supported by the public reading renderer can receive an authoring digest.
    const complete=!item.story || item.story.basis==='shared-event' && item.story.nextSourcesCursor===null && sources.length===item.story.sourceTotal;
    const original=eventReadingOriginal(item,presentationLocale,page.countryCode);
    const preparation=readingPreparationInput(original,page,presentationLocale);
    missing.push({key:item.story?.key??item.key,url:item.card.sourceUrl,sourceUrls:sources.map(source=>source.card.sourceUrl),
      evidenceSha256:complete?await reviewedEvidenceDigest(sources):null,titleStatus:row.title,summaryStatus:row.summary,preparation});
  }
  const sourceStatusCounts={};
  for(const entry of missing){const status=entry.preparation.sourceStatus;sourceStatusCounts[status]=(sourceStatusCounts[status]??0)+1;}
  return {locale:presentationLocale,epoch:page.epoch,revision:page.revision,generatedAt:page.generatedAt,sourceStatusCounts,missing};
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

/** A language switch may retain its signed all-source page. Any new request
 * must stand on its own evidence, including failed or cancelled requests. */
export function readingJourneyEntry(entries, retained, locale, city, snapshot, dailyHome=false, at=Date.now()) {
  if(entries.length){
    const entry=entries.filter(entry=>!entry.canceled&&!entry.query.cursor).at(-1);
    return entry?.status===200&&!entry.error&&readingJourneyPageMatches(entry.readingPage,locale,city,dailyHome)?entry:null;
  }
  const entry=retained?.entry,page=entry?.readingPage,context=snapshot.context;
  if(!page||entry.status!==200||entry.error||entry.canceled||signature(page)!==retained.pageDigest
    ||!readingJourneyPageMatches(page,page.language,city,dailyHome)||entry.query.lang!==page.language
    ||!Number.isFinite(at)||!(Date.parse(page.editionExpiresAt??page.expiresAt)>at)
    ||snapshot.locale!==locale||snapshot.busy!=='false'
    ||context?.selection!==(page.selection??'browse')||context?.sourceScope!==page.sourceScope
    ||context?.filter!==page.filter||context?.period!==page.period
    ||dailyHome&&(context?.day!==page.day?.date||context?.timeZone!==page.day?.timeZone)
    ||snapshot.cards.length!==page.items.length)return null;
  for(const [index,item] of page.items.entries()){
    const row=snapshot.cards[index],sources=[...new Set([item,...(item.story?.related??[])].map(source=>source.card.sourceUrl))].sort();
    if(row.key!==item.key||JSON.stringify(row.sources)!==JSON.stringify(sources))return null;
  }
  return entry;
}

/** Last polling evidence only. Never copy a URL, cursor, publisher field or raw error. */
export function readingJourneyRejectionEvidence(entries, retained, locale, city, snapshot, dailyHome=false, elapsedMs=0) {
  const knownLocale=value=>LOCALES.some(item=>item.code===value)?value:null;
  const cityId=value=>typeof value==='string'&&validNewsCityId(value)?value:null;
  const country=value=>typeof value==='string'&&/^[A-Z]{2}$/u.test(value)?value:null;
  const integer=value=>Number.isSafeInteger(value)&&value>=0?value:null;
  const publicKey=value=>typeof value!=='string'?null:/^article:[a-f0-9]{24}$/u.test(value)?value:'sha256:'+createHash('sha256').update(value,'utf8').digest('hex');
  const requestId=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9:_.-]{0,179}$/u.test(value)?value:null;
  const initial=entries.filter(entry=>!entry.query?.cursor),selected=initial.filter(entry=>!entry.canceled).at(-1);
  const entry=entries.length?selected??initial.at(-1)??entries.at(-1):retained?.entry;
  const page=entry?.readingPage,items=Array.isArray(page?.items)?page.items:[],cards=Array.isArray(snapshot?.cards)?snapshot.cards:[];
  const mismatchFields=page?[
    ['language',page.language===(entries.length?locale:page.language)],['cityId',page.cityId===city.id],['countryCode',page.countryCode===city.countryCode],
    ['cityConfirmed',page.cityConfirmed===true],['neighborhood',page.neighborhood===undefined],['filter',page.filter==='all'],
    ['sourceScope',page.sourceScope==='all'],['period',page.period===(dailyHome?'today':'recent')],['selection',(page.selection??'browse')===(dailyHome?'nf':'browse')],
  ].filter(([,matches])=>!matches).map(([field])=>field):[];
  let firstDifference=null;
  if(page)for(let index=0;index<Math.max(items.length,cards.length);index++){
    if(index>=items.length||index>=cards.length||items[index].key!==cards[index].key){
      firstDifference={index,expectedKey:publicKey(items[index]?.key),observedKey:publicKey(cards[index]?.key)};break;
    }
  }
  let reason='matched';
  if(!entry||entries.length&&!selected)reason='no-candidate';
  else if(entry.status==null&&entry.error==='LIVE_BROWSE_TRANSPORT_FAILED')reason='transport-failure';
  else if(entry.status===null||entry.status===undefined)reason='request-pending';
  else if(entry.status!==200)reason='http-failure';
  else if(entry.canceled||entry.error)reason='response-rejected';
  else if(!page)reason='page-missing';
  else if(!readingJourneyPageMatches(page,entries.length?locale:page.language,city,dailyHome))reason='page-context-mismatch';
  else if(snapshot?.locale!==locale)reason='dom-locale-mismatch';
  else if(snapshot?.busy!=='false')reason='dom-busy';
  else if(!items.length)reason='page-empty';
  else if(items.length!==cards.length)reason='card-count-mismatch';
  else if(firstDifference)reason='card-order-mismatch';
  else if(!entries.length&&!readingJourneyEntry(entries,retained,locale,city,snapshot,dailyHome))reason='retained-evidence-rejected';
  const errorCodes=['canceled','LIVE_BROWSE_TRANSPORT_FAILED','LIVE_BROWSE_CITY_NOT_OBSERVED','LIVE_BROWSE_PAGE_INVALID'];
  return {
    reason,elapsedMs:integer(Math.floor(elapsedMs)),
    expected:{locale:knownLocale(locale),cityId:cityId(city?.id),countryCode:country(city?.countryCode)},
    // The current DOM has no canonical city-ID attribute. Observed IDs below come from the request/page.
    dom:{locale:knownLocale(snapshot?.locale),busy:['true','false'].includes(snapshot?.busy)?snapshot.busy:null,cardCount:cards.length},
    candidate:entry?{
      kind:entries.length?'request':'retained',status:Number.isInteger(entry.status)&&entry.status>=100&&entry.status<=599?entry.status:null,
      canceled:entry.canceled===true,errorCode:entry.error?(errorCodes.includes(entry.error)?entry.error:'RESPONSE_REJECTED'):null,
      publicErrorCode:entry.transientFailure==='NEWS_CORPUS_UNAVAILABLE'?'NEWS_CORPUS_UNAVAILABLE':null,
      request:{locale:knownLocale(entry.query?.lang),cityId:cityId(entry.query?.city),countryCode:country(entry.query?.country),hasCursor:Object.hasOwn(entry.query??{},'cursor')},
      page:page?{locale:knownLocale(page.language),cityId:cityId(page.cityId),countryCode:country(page.countryCode),itemCount:items.length}:null,
      requestId:requestId(entry.responseMetadata?.vercelRequestId),dispatchedAt:integer(entry.dispatchedAt),responseAt:integer(entry.responseAt),completedAt:integer(entry.completedAt),
    }:null,
    firstDifference,mismatchFields,
  };
}

function readingRecoveryContextMatches(entry,locale,city,dailyHome) {
  const query=entry.query??{};
  return !dailyHome&&entry.method==='GET'&&entry.uniqueQuery===true&&!Object.hasOwn(query,'cursor')
    &&query.lang===locale&&query.city===city.id&&query.country===city.countryCode&&query.cityConfirmed==='1'
    &&query.neighborhood===undefined&&query.category==='all'&&query.sourceScope==='all'&&query.period==='recent'&&(query.selection??'browse')==='browse';
}

/** Host observation timing and bounded public evidence, never HTTP latency or raw transport data. */
function readingObservationEvidence(entries,state,deadline,startedAt,observedAt,firstMatchedAfterMs,locale,city,dailyHome) {
  const {witness,inStage,action,contextMatches,proof}=state,extension=deadline.recovery;
  const integer=value=>Number.isSafeInteger(value)&&value>=0?value:null;
  const failed=proof?.failed??(extension&&witness&&['reason','failedAt','requestNumber','actionStartedAt'].every(key=>extension[key]===witness[key])?action[witness.requestNumber-1]:null);
  const history=inStage?action:entries;
  return {
    startedAt,elapsedMs:Math.max(0,observedAt-startedAt),firstMatchedAfterMs,
    recovery:{
      witness:witness?{reason:witness.reason,delayMs:witness.delayMs,failedAt:witness.failedAt,phase:witness.phase,requestNumber:witness.requestNumber,actionStartedAt:witness.actionStartedAt}:null,
      extension:extension?{reason:extension.reason,failedAt:extension.failedAt,requestNumber:extension.requestNumber,actionStartedAt:extension.actionStartedAt,
        clientActionLimitMs:extension.clientActionLimitMs,renderAllowanceMs:extension.renderAllowanceMs,deadlineAt:deadline.at}:null,
      contextMatches,proved:Boolean(proof),
    },
    requestScope:inStage?'action':'stage',requestCount:history.length,omittedRequests:Math.max(0,history.length-3),
    requests:history.slice(-3).map(entry=>({
      ...readingJourneyRejectionEvidence([entry],null,locale,city,{cards:[]},dailyHome).candidate,
      method:['GET','HEAD'].includes(entry.method)?entry.method:entry.method==null?null:'OTHER',uniqueQuery:entry.uniqueQuery===true,
      failedAt:integer(entry.failedAt),retryAfterSeconds:Number.isInteger(entry.responseMetadata?.retryAfterSeconds)&&entry.responseMetadata.retryAfterSeconds>=0&&entry.responseMetadata.retryAfterSeconds<=30?entry.responseMetadata.retryAfterSeconds:null,
      hasValidatedPage:Boolean(entry.page),sameRequestAsFailure:failed&&typeof entry.requestUrl==='string'&&typeof failed.requestUrl==='string'?entry.requestUrl===failed.requestUrl:null,
    })),
  };
}

export async function observeReadingJourney({origin,cdp,traffic,evaluate,pause,city,locales,saveStage,dailyHome=false,recoveryPolicy=null}) {
  const stages = [];
  let retained=null,rejection=null;
  try {
    for (const [index, locale] of locales.entries()) {
      rejection=null;
      const stageStartedAt=Date.now();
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
      const observationStartedAt=Date.now();let deadline={at:observationStartedAt+18_000,recovery:null};
      let page, expected, assessed, previousCatalog, receipt,matchedEntry,observation=null,firstMatchedAfterMs=null;
      while (Date.now() < deadline.at) {
        await traffic.settle();
        const snapshot = await evaluate(cdp, '(' + readVisibleNews.toString() + ')()');
        const entries=traffic.entries(batch),entry=readingJourneyEntry(entries,retained,locale,city,snapshot,dailyHome);
        const observedAt=Date.now(),witness=recoveryPolicy?.readWitness(snapshot.recovery)??null;
        const inStage=Boolean(witness&&witness.actionStartedAt>=stageStartedAt&&witness.actionStartedAt<=observedAt);
        const action=inStage?entries.filter(item=>!Number.isFinite(item.dispatchedAt)||item.dispatchedAt>=witness.actionStartedAt):entries;
        const contextMatches=inStage&&action.length>0&&action.every(item=>readingRecoveryContextMatches(item,locale,city,dailyHome))
          &&(deadline.recovery===null||witness.actionStartedAt===deadline.recovery.actionStartedAt);
        if(contextMatches)deadline=recoveryPolicy.extendDeadline(deadline,entries,witness,true);
        const attempt=contextMatches?recoveryPolicy.matchRecovery(entries,witness,true):null;
        const proof=attempt?.accepted===entry&&(deadline.recovery===null||attempt.actionStart===deadline.recovery.actionStartedAt)?attempt:null;
        const recoveryReady=deadline.recovery===null||proof!==null;
        const withinDeadline=observedAt<deadline.at;
        const matches=Boolean(entry
            &&snapshot.locale===locale&&snapshot.busy==='false'
            &&entry.readingPage.items.length&&entry.readingPage.items.every((item,i)=>item.key===snapshot.cards[i]?.key)
            &&entry.readingPage.items.length===snapshot.cards.length);
        if(matches&&recoveryReady&&withinDeadline&&firstMatchedAfterMs===null)firstMatchedAfterMs=Math.max(0,observedAt-observationStartedAt);
        try{rejection=readingJourneyRejectionEvidence(entries,retained,locale,city,snapshot,dailyHome,Date.now()-observationStartedAt);}
        catch{rejection=null;}
        try{observation=readingObservationEvidence(entries,{witness,inStage,action,contextMatches,proof},deadline,observationStartedAt,observedAt,firstMatchedAfterMs,locale,city,dailyHome);}
        catch{observation=null;}
        if(rejection)rejection={...rejection,...(matches&&!withinDeadline?{reason:'observation-deadline-exceeded'}:matches&&!recoveryReady?{reason:'recovery-unproved'}:{}),observation};
        if (matches&&recoveryReady&&withinDeadline) {
          const observed = traffic.readings(batch,locale);
          const attached=entry.readingPage.language===locale&&['2','3'].includes(entry.query.readingFields)&&entry.readingPage.items.every(item=>Object.hasOwn(item,'editorialReading'));
          const attachedRows=attached?entry.readingPage.items.flatMap(item=>item.editorialReading===null?[]:[item.editorialReading.row]):null;
          const catalog=attached?null:observed?.catalog??(entry.readingPage.language===locale&&snapshot.newsroom===null?undefined:null);
          if (page !== entry.readingPage || previousCatalog !== catalog) {
            page = entry.readingPage;
            previousCatalog = catalog;
            expected = await expectedReadings(page,previousCatalog,undefined,locale);
          }
          matchedEntry=entry;
          assessed = await assessObservedReading(locale, expected, snapshot, page.filteredTotal);
          const published = new Set((attachedRows??previousCatalog?.rows??[]).map(row=>row.revision));
          const applicable = expected.filter(item=>published.has(item.brief?.revision));
          const shown = new Set(assessed.rows.filter(row=>row.title==='reviewed' && row.summary==='reviewed').map(row=>row.key));
          const preparedRows=expected.filter(item=>item.prepared!==null);
          const preparedShown=preparedRows.filter(item=>{const row=assessed.rows.find(value=>value.key===item.key);return row&&successful.has(row.title)&&successful.has(row.summary);}).length;
          receipt = {prepared:{attached:page.items.filter(item=>item.preparedTranslation!==undefined).length,verified:preparedRows.length,shown:preparedShown},
            reader:snapshot.newsroom,mode:attached?'attached':'catalogue',status:attached?entry.status:observed?.status??null,
            error:attached?entry.error:observed?.error??null,rows:attachedRows?.length??previousCatalog?.rows.length??null,
            invalid:attached?attachedRows.length-applicable.length:0,
            applicable:applicable.length,shown:applicable.filter(item=>shown.has(item.key)).length};
          if (receipt.reader !== 'pending' && (attached?receipt.reader==='ready':receipt.reader!=='ready'||previousCatalog)
              &&receipt.invalid===0&&receipt.shown===receipt.applicable&&receipt.prepared.shown===receipt.prepared.verified) break;
        } else { page=undefined; }
        await pause(100);
      }
      if (!page) {
        if(rejection){const elapsedMs=Math.max(0,Date.now()-observationStartedAt);rejection={...rejection,elapsedMs,
          observation:rejection.observation?{...rejection.observation,elapsedMs}:null};}
        throw Error('READING_PUBLIC_PAGE_AND_DOM_NOT_MATCHED_' + locale);
      }
      const delivered = receipt.reader !== 'pending' && (receipt.mode==='attached'?receipt.reader==='ready':receipt.reader!=='ready'||receipt.rows!==null)
        &&receipt.invalid===0&&receipt.shown===receipt.applicable;
      if(saveStage)await saveStage(page,await newsroomQueue(page,assessed,undefined,locale));
      stages.push({...assessed,pass:assessed.pass && delivered,newsroom:receipt,epoch:page.epoch,revision:page.revision,generatedAt:page.generatedAt,
        observation,
        transportLocale:page.language,retainedTransport:matchedEntry===retained?.entry,
        cityId:page.cityId,countryCode:page.countryCode,filter:page.filter,period:page.period,sourceScope:page.sourceScope,
        context:signature([page.cityId,page.countryCode,page.sourceScope,page.period,page.filter,page.day]),
        editionEvidence:readingEditionEvidence(page),...readingPageIdentity(page)});
      retained={entry:matchedEntry,pageDigest:signature(page)};
    }
  } catch(error) {
    return {status:'READING_NOT_MEASURED',pass:false,stages,unmeasuredLocale:locales[stages.length],error:String(error.message).slice(0,180),rejection};
  }
  return {...assessReadingJourney(stages),stages};
}
