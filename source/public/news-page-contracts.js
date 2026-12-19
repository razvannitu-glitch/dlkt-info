import { pageItemEventTier, validCatalogCity, validNewsNeighborhood } from './news-event-geography.js';
import { validPreparedEditorialReading } from './newsroom-readings.js';
import { ARTICLE_TEXT_POLICY, editorialLocalContentPayload, editorialPlainText, validEditorialTranslationQuery, validPreparedTranslationReading, editorialObject } from './editorial-translation-contracts.js';
import { cardContent, validCard, safeLink } from './card-validation.js';
import { finiteEditionKeys } from './news-edition-order.js';
import { PUBLIC_TOPICS } from './topics.js';
import { validNewsOrderEvidence } from './news-order-evidence.js';
import { NEWS_CATEGORIES, isNewsCategoryId, newsCategory } from './news-taxonomy.js';
import { sourceLanguage, newsLanguageMatches, sourceEditionCountryCode, publisherForNewsUrl } from './news-sources.js';
import { localeFromPreference } from './i18n-locale.js';
import { validCity } from './local-contracts.js';
import { newsFeed, newsSourceForUrl, validLocalNewsArticle, NEWS_WINDOW_MS, NEWS_TOPIC_LABELS } from './local-news-policy.js';
import { newsPublishedInDay, validNewsDayWindow, validNewsPeriod } from './news-day.js';
export { validNewsNeighborhood } from './news-event-geography.js';
export const validNewsSelection = (value) => value === 'nf' || value === 'browse';
export const validNewsSourceScope = (value) => value === 'edition' || value === 'all';
export const NEWS_PAGE_VERSION = 'dlkt-news-page-5';
export const NEWS_STORY_SOURCES_VERSION = 'dlkt-news-sources-1';
export const NEWS_RESOLUTION_VERSION = 'dlkt-news-resolution-1';
export const NEWS_PLAN_REFERENCES_VERSION = 'dlkt-news-references-1';
export const NEWS_SERVER_PAGE_SIZE = 20, NEWS_SOURCE_PAGE_SIZE = 20, NEWS_STORY_PREVIEW_SIZE = 3, NEWS_MAX_RESPONSE_BYTES = 1_572_864;
export const NEWS_GEOGRAPHIC_GENERATION = 21;
export const NEWS_RECENT_WINDOW_MS = 86400000;
export const NEWS_GENERATION_HEADER = 'X-DLKT-Edition-Generation';
/** One wire capability for Home, Explore and the independent public audit. */
export const NEWS_READING_HEADERS = Object.freeze({ Accept: 'application/json', 'X-DLKT-Edition-Pairs': '1' });
/** Only observation times may differ on a rechecked original. Shared by
 * the signed server plan and the browser reading the same cited article. */
export function immutableOriginalFields(source) {
    if (source.kind === 'global') {
        const { observedAt: _observed, ...card } = source.card;
        return card;
    }
    const { checkedAt: _checked, validFrom: _from, validTo: _to, news, ...card } = source.card;
    if (!news)
        return null;
    const { checkedAt: _articleChecked, validUntil: _until, ...article } = news;
    return { ...card, news: article };
}
/** Editorial synthesis of a complete story is allowed for established events,
 * or narrowly for two checked editions of the very same BBC article. Matching
 * headlines alone are insufficient. Keep both originals and their full digest;
 * neither a publisher alias, normalized title nor partial source set is proof. */
export function completeEditorialSourceMembership(basis, sources, sourceTotal) {
    if (sources.length !== sourceTotal || sourceTotal < 2)
        return false;
    if (basis === 'shared-event')
        return true;
    if (basis !== 'matching-headlines' || sourceTotal !== 2)
        return false;
    const left = sources[0], right = sources[1];
    if (left?.kind !== 'global' || right?.kind !== 'global')
        return false;
    const [a, b] = [left.card, right.card];
    const alias = (card) => {
        if (card.kind !== 'publication' || card.sourceState !== 'verified' || card.publisher !== 'BBC' || card.identity !== card.sourceUrl
            || publisherForNewsUrl(card.sourceUrl)?.id !== 'bbc' || card.dateLabel !== 'Published')
            return null;
        return /^https:\/\/www\.bbc\.(com|co\.uk)\/news\/articles\/(c[a-z0-9]{12})$/u.exec(card.sourceUrl);
    };
    const x = alias(a), y = alias(b);
    return x !== null && y !== null && x[1] !== y[1] && x[2] === y[2] && a.id !== b.id
        && a.title.trim().length > 0 && a.title === b.title && Number.isFinite(Date.parse(a.date)) && a.date === b.date
        && a.summary === b.summary && a.byline === b.byline && a.licenseUrl === b.licenseUrl;
}
/** Canonical publication identity shared by finite selection and complete reading rounds. */
export function newsPublisherReference(kind, url, publisher) {
    if (typeof publisher !== 'string' || !publisher.trim())
        return null;
    if (kind === 'local') {
        const feed = newsSourceForUrl(url);
        if (!feed || feed.publisher !== publisher)
            return null;
    }
    else {
        if (safeLink(url) === null)
            return null;
        publisher = publisherForNewsUrl(url)?.label ?? publisher;
    }
    return publisher.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ') || null;
}
export function newsSourcePublisher(item) {
    if (item.kind === 'local') {
        const article = item.card.news, feed = newsSourceForUrl(item.card.sourceUrl);
        if (!article || !feed || article.url !== item.card.sourceUrl || feed.id !== article.sourceId || feed.cityId !== article.cityId
            || feed.publisher !== article.publisher || item.card.publisher !== article.publisher)
            return null;
    }
    return newsPublisherReference(item.kind, item.card.sourceUrl, item.card.publisher);
}
/** A story reserves all cited publications and topics, including originals on its source continuation. */
export function newsCitationKeys(sources) {
    const keys = new Set();
    for (const source of sources) {
        const publisher = newsSourcePublisher(source), topic = source.kind === 'global' ? source.card.topic : source.card.news?.topic;
        if (!publisher || !topic)
            return null;
        keys.add('publisher:' + publisher);
        keys.add('topic:' + topic);
    }
    return [...keys].sort();
}
export function newsSelectionIdentity(item, story = item.story?.key ?? item.key, citationKeys = item.story?.citationKeys ?? (item.story ? newsCitationKeys([item, ...item.story.related]) : []), category = newsPresentationCategory(item)) {
    const topic = item.kind === 'global' ? item.card.topic : item.card.news?.topic;
    const publisher = newsSourcePublisher(item);
    return publisher && topic?.trim() && citationKeys ? Object.freeze({ category: category ?? 'other', topic, publisher, story, citationKeys }) : null;
}
/** Shared exact source reference for page delivery and reader projection. */
export function newsTranslationContext(source, epoch, targetLanguage) {
    let query, title, summary, contentBinding;
    if (source.kind === 'global') {
        const card = source.card;
        if (card.kind !== 'publication' || card.dateLabel !== 'Published')
            return null;
        const marked = card.sourceIds.length === 1 && card.sourceIds[0] === '360-news' && card.version?.startsWith(ARTICLE_TEXT_POLICY + ':');
        query = { id: card.id, revision: card.contentHash, cityId: null, epoch, targetLanguage, ...(marked ? { articlePolicy: ARTICLE_TEXT_POLICY } : {}) };
        title = card.title;
        summary = card.summary;
        contentBinding = { hash: card.contentHash };
    }
    else {
        const article = source.card.news;
        if (!article || source.card.kind !== 'local-news' || source.card.id !== article.id)
            return null;
        query = { id: article.id, revision: article.documentHash, cityId: article.cityId, epoch, targetLanguage };
        title = article.title;
        summary = article.summary;
        contentBinding = { localPayload: editorialLocalContentPayload(article) };
    }
    if (!validEditorialTranslationQuery(query) || !editorialPlainText(title, 4000) || summary !== undefined && !editorialPlainText(summary, 1000))
        return null;
    return Object.freeze({ query: Object.freeze(query), originalFields: Object.freeze({ title, ...(summary === undefined ? {} : { summary }) }), contentBinding: Object.freeze(contentBinding) });
}
export function newsReadingRevision(source) {
    return source.kind === 'global' ? source.card.contentHash : source.card.news?.documentHash;
}
export function nativeOriginalReadingPayload(source) {
    if (source.kind === 'global')
        return JSON.stringify(['dlkt-native-original-reading-v1', 'global', source.card.id,
            source.card.contentHash, cardContent(source.card), source.card.sourceIds, source.card.attribution]);
    const article = source.card.news;
    return article ? JSON.stringify(['dlkt-native-original-reading-v1', 'local', source.card.id, source.card.title,
        source.card.sourceUrl, source.card.publisher, editorialLocalContentPayload(article)]) : null;
}
export const COMMISSION_READING_LICENSE = 'https://creativecommons.org/licenses/by/4.0/';
const commissionLocales = new Set(['de', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ro']);
export function commissionReadingLocale(locale) { return commissionLocales.has(locale); }
const commissionPrefix = 'https://ec.europa.eu/commission/presscorner/detail/';
export function commissionDocumentId(url, locale) {
    const prefix = commissionPrefix + locale + '/';
    if (!url.startsWith(prefix))
        return null;
    const documentId = url.slice(prefix.length);
    return /^[a-z]{2,12}_[0-9]{2}_[0-9]{1,8}$/u.test(documentId) ? documentId : null;
}
function validPublisherReading(reading, source) {
    if (reading === undefined)
        return true;
    if (source.kind !== 'global' || !object(reading) || !exact(reading, ['locale', 'title', 'summary', 'url', 'originalId', 'originalRevision', 'credit', 'licenseUrl']))
        return false;
    const { card } = source;
    const id = commissionDocumentId(card.sourceUrl, 'en');
    return id !== null && card.sourceState === 'verified' && card.sourceIds.length === 1 && card.sourceIds[0] === 'ec-press' && card.publisher === 'European Commission' && card.licenseUrl === COMMISSION_READING_LICENSE &&
        typeof reading.locale === 'string' && commissionReadingLocale(reading.locale) && typeof reading.url === 'string' && commissionDocumentId(reading.url, reading.locale) === id &&
        reading.originalId === card.id && reading.originalRevision === card.contentHash && reading.credit === card.publisher && reading.licenseUrl === card.licenseUrl &&
        typeof reading.title === 'string' && reading.title.trim() === reading.title && reading.title.length > 0 && reading.title.length <= 300 &&
        typeof reading.summary === 'string' && reading.summary.trim() === reading.summary && reading.summary.length > 0 && reading.summary.length <= 1000 && reading.summary !== reading.title &&
        !/[\u0000-\u001f\u007f]/u.test(reading.title + reading.summary);
}
export function newsPresentationCategory(item, filter = 'all') {
    if (filter !== 'all')
        return filter === 'other' ? null : filter;
    return item.category ?? item.story?.categories?.[0] ?? null;
}
function namedStoryCategories(item) {
    return item.story?.categories ?? (item.category === null ? [] : [item.category]);
}
const CITY_READING_TIERS = ['local', 'national', 'international'];
export const NEWS_GEOGRAPHIC_SCOPES = ['neighborhood', ...CITY_READING_TIERS];
function validGeographicPackages(value, coverage) {
    const scopes = coverage.neighborhood === undefined ? CITY_READING_TIERS : NEWS_GEOGRAPHIC_SCOPES;
    if (!object(value) || !exact(value, scopes))
        return false;
    const total = Object.values(coverage).reduce((sum, count) => sum + Number(count), 0);
    const roundTotals = [];
    for (const scope of scopes) {
        const visits = value[scope];
        if (!Array.isArray(visits) || visits.length > total || visits.at(-1) === 0)
            return false;
        let scopedTotal = 0;
        for (const [round, length] of visits.entries()) {
            if (!integer(length, NEWS_CATEGORIES.length + 1))
                return false;
            scopedTotal += length;
            roundTotals[round] = (roundTotals[round] ?? 0) + length;
        }
        if (scopedTotal !== coverage[scope])
            return false;
    }
    return roundTotals.every(length => length > 0 && length <= NEWS_CATEGORIES.length + 1);
}
export function* geographicPackageSlots(packages) {
    const rounds = Math.max(...NEWS_GEOGRAPHIC_SCOPES.map(scope => packages[scope]?.length ?? 0));
    for (let round = 0; round < rounds; round++)
        for (const scope of NEWS_GEOGRAPHIC_SCOPES) {
            const length = packages[scope]?.[round] ?? 0;
            for (let index = 0; index < length; index++)
                yield { scope, round };
        }
}
export function* geographicPackageTiers(packages) {
    for (const slot of geographicPackageSlots(packages))
        yield slot.scope;
}
/** One slot per available coverage tier per round, in increasing geographic scope. */
export function* geographicReadingTiers(coverage) {
    const tiers = CITY_READING_TIERS;
    const counts = tiers.map(tier => coverage[tier]);
    if (counts.some(count => !Number.isSafeInteger(count) || count < 0) || counts.reduce((sum, count) => sum + count, 0) > 5000)
        throw Error('NEWS_COVERAGE_INVALID');
    const rounds = Math.max(...counts);
    for (let round = 0; round < rounds; round++) {
        for (const tier of tiers)
            if (round < coverage[tier])
                yield tier;
    }
}
/** Geography can order verified public coverage for a known area without confirming a reader's location. */
export function geographicHomeAvailable(filter, cityId, countryCode, allowWorld = false) {
    return validNewsStreamFilter(filter) && (typeof cityId === 'string' || typeof countryCode === 'string' || allowWorld && cityId === null && countryCode == null);
}
/** Only checked article-place references identify city news. National coverage is publisher-edition provenance. */
export function newsCoverageTier(source, countryCode) {
    if (source.kind === 'local')
        return 'local';
    return countryCode !== null && sourceEditionCountryCode(source.card) === countryCode ? 'national' : 'international';
}
/** Every planned position reserves its primary category and all cited topics
 * and publishers until its geographic round ends. Filtered-out positions leave
 * gaps, and historically unavailable positions still reserve their identities. */
export function validGeographicResolutionDiversity(entries, packages) {
    const slots = geographicPackageSlots(packages), used = new Set();
    let position = -1, round = -1;
    for (const entry of entries) {
        if (!Number.isSafeInteger(entry.editionPosition) || entry.editionPosition <= position)
            return false;
        let slot;
        while (position < entry.editionPosition) {
            const next = slots.next();
            if (next.done)
                return false;
            slot = next.value;
            position++;
        }
        if (!slot || slot.scope !== entry.scope)
            return false;
        if (slot.round !== round) {
            round = slot.round;
            used.clear();
        }
        const reserved = ['category:' + entry.primaryCategory, ...entry.citationKeys];
        if (reserved.some(key => used.has(key)))
            return false;
        for (const key of reserved)
            used.add(key);
    }
    return true;
}
/** Browse projections retain edition context; ordinals and the page cursor belong to the original batch. */
export function newsBrowseProjection(page, items) {
    const { geographicPositions: _positions, resolution: _resolution, ...edition } = page;
    return Object.freeze({ ...edition, items: Object.freeze(items), nextCursor: null });
}
/** A cursor's order lease is independent of the current page's evidence deadline. */
export function newsEditionExpiry(page) { return page.editionExpiresAt ?? page.expiresAt; }
/** The page epoch identifies its immutable order, not a later source check.
 * A source actually reobserved after that epoch must resolve its exact
 * ID/revision across committed corpora, never falsely claim the old receipt. */
export function newsSourceEvidenceEpoch(source, page) {
    if (!page)
        return null;
    const observed = Date.parse(source.kind === 'global' ? source.card.observedAt : source.card.checkedAt);
    return page.editionExpiresAt !== undefined && observed > Date.parse(page.generatedAt) ? null : page.epoch ?? null;
}
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const fields = (value, required, optional = []) => required.every(key => Object.hasOwn(value, key)) && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
const integer = (value, max = 5000) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
const timestamp = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const bounded = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);
/** Shape only; the server additionally requires membership in the canonical country catalog. */
export const validNewsCountryCode = (value) => typeof value === 'string' && /^[A-Z]{2}$/u.test(value) && value !== 'ZZ';
export const validNewsCityId = (value) => typeof value === 'string' && /^[1-9]\d{0,11}$/u.test(value);
export const validNewsEpochId = (value) => typeof value === 'string' && /^[1-9]\d{0,15}$/u.test(value) && Number.isSafeInteger(Number(value));
export const validNewsStreamFilter = (value) => value === 'all' || value === 'other' || isNewsCategoryId(value);
const GLOBAL_REQUIRED = ['id', 'identity', 'title', 'topic', 'kind', 'sourceUrl', 'publisher', 'sourceIds', 'date', 'dateLabel', 'observedAt', 'contentHash', 'boundary', 'deadline', 'version', 'attribution', 'sourceState'];
const GLOBAL_OPTIONAL = ['summary', 'byline', 'licenseUrl', 'context', 'articleSubject'];
const LOCAL_REQUIRED = ['id', 'kind', 'title', 'text', 'publisher', 'sourceUrl', 'sourceUpdatedAt', 'checkedAt', 'validFrom', 'validTo', 'facts', 'boundary', 'context', 'news'];
const NEWS_REQUIRED = ['id', 'sourceId', 'title', 'publisher', 'url', 'publishedAt', 'checkedAt', 'validUntil', 'topic', 'cityId', 'geographyBasis', 'geoAnchors', 'documentHash', 'documentUrl', 'attribution'];
const CONTEXT_REQUIRED = ['section', 'place', 'when', 'why', 'action', 'sourceDate', 'startsAt', 'status', 'documentHash', 'documentUrl'];
/** Exact public field allowlist; server persistence also verifies the cryptographic record identity. */
export function validNewsGlobalCard(value, now) {
    if (!Number.isFinite(now) || !object(value) || !fields(value, GLOBAL_REQUIRED, GLOBAL_OPTIONAL) || !validCard(value)
        || value.kind !== 'publication' || value.dateLabel !== 'Published' || value.sourceState === 'stale' || value.sourceIds.length === 0 || value.sourceIds.length > 100
        || new Set(value.sourceIds).size !== value.sourceIds.length)
        return false;
    const published = Date.parse(value.date), observed = Date.parse(value.observedAt);
    return published <= now && published > now - 86400000 && observed <= now + 300000 && observed > now - 3600000;
}
/** Local article metadata is validated against the existing reviewed city/source policy. */
export function validNewsLocalCard(value, cityId, now, city, originCountry) {
    if (!object(value) || !fields(value, LOCAL_REQUIRED, ['originCity']))
        return false;
    if (city) {
        if (value.originCity !== undefined)
            return false;
    }
    else {
        const origin = value.originCity;
        if (originCountry === undefined || !object(origin) || !exact(origin, ['id', 'name', 'countryCode', 'country', 'region', 'lat', 'lon', 'timezone'])
            || !validCity(origin) || originCountry !== null && origin.countryCode !== originCountry)
            return false;
        city = origin;
    }
    if (!validCity(city) || city.id !== cityId || !object(value.news) || !fields(value.news, NEWS_REQUIRED, ['summary', 'byline', 'licenseUrl'])
        || !validLocalNewsArticle(value.news, city, now) || !object(value.context) || !exact(value.context, CONTEXT_REQUIRED))
        return false;
    const article = value.news, context = value.context;
    return value.kind === 'local-news' && value.id === article.id && value.title === article.title
        && value.text === (article.summary ?? 'Read the publisher report for the complete details.')
        && value.publisher === article.publisher && value.sourceUrl === article.url && value.sourceUpdatedAt === null
        && value.checkedAt === article.checkedAt && value.validFrom === article.checkedAt && value.validTo === article.validUntil
        && Array.isArray(value.facts) && value.facts.length === 0 && bounded(value.boundary, 1000)
        && context.section === 'context' && context.status === 'publisher-announcement' && context.place === city.name
        && context.when === 'Published ' + article.publishedAt && bounded(context.why, 1000) && bounded(context.action, 1000)
        && context.sourceDate === article.publishedAt.slice(0, 10) && context.startsAt === null
        && context.documentHash === article.documentHash && context.documentUrl === article.documentUrl;
}
const STORY_KEY = /^story:[a-f0-9]{64}$/u;
const CURSOR = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u;
const cursor = (value) => bounded(value, 2048) && CURSOR.test(value);
export function validNewsStorySource(value, now, city, originCountry) {
    if (!object(value) || !exact(value, ['kind', 'card']))
        return false;
    if (value.kind === 'global')
        return validNewsGlobalCard(value.card, now);
    return value.kind === 'local' && object(value.card) && object(value.card.news) && validNewsCityId(value.card.news.cityId)
        && validNewsLocalCard(value.card, value.card.news.cityId, now, city, originCountry);
}
function distinctSources(sources) {
    const ids = new Set(), urls = new Set(), identities = new Set();
    for (const source of sources) {
        const identity = source.kind === 'global' ? source.card.identity : source.card.sourceUrl;
        if (ids.has(source.card.id) || urls.has(source.card.sourceUrl) || identities.has(identity))
            return false;
        ids.add(source.card.id);
        urls.add(source.card.sourceUrl);
        identities.add(identity);
    }
    return true;
}
function orderMatchesOriginal(evidence, sources) {
    const source = sources.find(item => item.card.id === evidence.sourceId);
    if (!source)
        return false;
    const published = source.kind === 'global' ? source.card.date : source.card.news?.publishedAt;
    return typeof published === 'string' && Number.isFinite(Date.parse(published)) && evidence.localReference === (source.kind === 'local')
        && evidence.publishedAt === new Date(published).toISOString()
        && (!evidence.frontpage || source.kind === 'global' && source.card.sourceIds.includes('editorial-frontpage'));
}
export function validStoryCategories(named, originals, sourceTotal) {
    if (!Array.isArray(named) || named.length > NEWS_CATEGORIES.length || !named.every(isNewsCategoryId) || new Set(named).size !== named.length)
        return false;
    const evidenced = new Set(originals.map(source => newsCategory(source.card)).filter(isNewsCategoryId));
    return [...evidenced].every(category => named.includes(category)) && named.length - evidenced.size <= sourceTotal - originals.length;
}
function validNativeReading(reading, sources) {
    return reading === undefined || reading === null || object(reading) && fields(reading, ['locale', 'sourceId', 'revision'], ['field']) && (reading.field === undefined || reading.field === 'title' || reading.field === 'summary')
        && localeFromPreference(reading.locale) !== null && sources.some(source => source.card.id === reading.sourceId
        && typeof reading.revision === 'string' && newsReadingRevision(source) === reading.revision && (reading.field === 'title' || Boolean((source.kind === 'global' ? source.card.summary : source.card.news?.summary)?.trim())));
}
function validNativeOriginalReading(reading, source) {
    if (!object(reading) || !exact(reading, ['locale', 'sourceId', 'revision', 'fields', 'payload'])
        || typeof reading.locale !== 'string' || localeFromPreference(reading.locale) !== reading.locale
        || reading.sourceId !== source.card.id || typeof reading.revision !== 'string' || reading.revision !== newsReadingRevision(source)
        || typeof reading.payload !== 'string' || reading.payload !== nativeOriginalReadingPayload(source)
        || !Array.isArray(reading.fields) || !(reading.fields.length === 1 && (reading.fields[0] === 'title' || reading.fields[0] === 'summary')
        || reading.fields.length === 2 && reading.fields[0] === 'title' && reading.fields[1] === 'summary'))
        return false;
    const hint = newsOriginalLanguage(source);
    if (hint === null ? reading.fields.length !== 2 : !newsLanguageMatches(hint, reading.locale))
        return false;
    const title = source.card.title, summary = source.kind === 'global' ? source.card.summary : source.card.news?.summary;
    const normalized = (value) => value.normalize('NFC').trim().replace(/\s+/gu, ' ');
    return (!reading.fields.includes('title') || Boolean(title.trim()))
        && (!reading.fields.includes('summary') || typeof summary === 'string' && Boolean(summary.trim()) && normalized(summary) !== normalized(title));
}
function validNativeOriginalReadings(value, sources) {
    if (value === undefined)
        return true;
    if (!Array.isArray(value) || value.length > sources.length)
        return false;
    const seen = new Set();
    for (const reading of value) {
        if (!object(reading) || typeof reading.sourceId !== 'string' || seen.has(reading.sourceId))
            return false;
        const source = sources.find(original => original.card.id === reading.sourceId);
        if (!source || !validNativeOriginalReading(reading, source))
            return false;
        seen.add(reading.sourceId);
    }
    return true;
}
function auxiliaryNativeReading(item, source, locale) {
    if (!item?.nativeOriginalReadings?.length)
        return;
    const admitted = [item, ...(item.story?.related ?? [])].find(original => original.kind === source.kind && original.card.id === source.card.id);
    if (!admitted || nativeOriginalReadingPayload(admitted) !== nativeOriginalReadingPayload(source))
        return;
    return item.nativeOriginalReadings.find(reading => reading.locale === locale && validNativeOriginalReading(reading, source));
}
export function confirmedReadingFields(item, source, locale) {
    const proof = item?.story?.nativeReading ?? item?.nativeReading;
    if (proof?.locale === locale && proof.sourceId === source.card.id && proof.revision === newsReadingRevision(source))
        return proof.field ?? 'both';
    const auxiliary = auxiliaryNativeReading(item, source, locale);
    return auxiliary ? auxiliary.fields.length === 2 ? 'both' : auxiliary.fields[0] : null;
}
export function validNewsPageItem(value, now, city, packages = false, originCountry) {
    if (!object(value) || !fields(value, ['kind', 'key', 'category', 'card'], ['story', 'nf', 'catalogCity', 'nativeReading', 'nativeOriginalReadings', 'publisherReading', 'editorialReading', 'preparedTranslation']) || value.catalogCity !== undefined && (!packages || !validCatalogCity(value.catalogCity)) || (value.category !== null && !isNewsCategoryId(value.category))
        || value.nf !== undefined && !validNewsOrderEvidence(value.nf))
        return false;
    const primary = { kind: value.kind, card: value.card };
    if (!validNewsStorySource(primary, now, city, originCountry))
        return false;
    const primaryValid = primary.kind === 'global' ? value.key === 'article:' + primary.card.id && value.category === newsCategory(primary.card)
        : value.key === 'local:' + primary.card.id && value.category === newsCategory(primary.card);
    if (!validPublisherReading(value.publisherReading, primary) || value.publisherReading !== undefined && value.story !== undefined)
        return false;
    if (!primaryValid || !validNativeReading(value.nativeReading, [primary]) || value.story !== undefined && value.nativeReading !== undefined)
        return false;
    const editorial = value.editorialReading;
    const translation = value.preparedTranslation;
    const translationMatches = (sources) => {
        if (translation === undefined)
            return true;
        if (!editorialObject(translation) || !editorialObject(translation.reading) || !validEditorialTranslationQuery(translation.reading.query))
            return false;
        const query = translation.reading.query;
        return sources.some(source => { const context = newsTranslationContext(source, query.epoch, query.targetLanguage); return context !== null && validPreparedTranslationReading(translation, context, 0); });
    };
    if (value.story === undefined)
        return (editorial === undefined || editorial === null || validPreparedEditorialReading(editorial, primary.kind === 'global' ? 'article:' + primary.card.id : 'local:' + primary.card.id, [primary.card.sourceUrl]))
            && validNativeOriginalReadings(value.nativeOriginalReadings, [primary]) && translationMatches([primary]) && (value.nf === undefined || orderMatchesOriginal(value.nf, [primary]));
    const story = value.story;
    if (!object(story) || !fields(story, ['key', 'basis', 'related', 'sourceTotal', 'nextSourcesCursor'], ['categories', 'nativeReading', 'citationKeys']) || typeof story.key !== 'string' || !STORY_KEY.test(story.key)
        || typeof story.basis !== 'string' || !['matching-headlines', 'shared-event'].includes(story.basis) || !integer(story.sourceTotal) || story.sourceTotal < 2
        || !Array.isArray(story.related) || story.related.length > NEWS_STORY_PREVIEW_SIZE + Number(packages) || story.related.length >= story.sourceTotal
        || (story.nextSourcesCursor !== null && !cursor(story.nextSourcesCursor))
        || (story.nextSourcesCursor === null) !== (story.related.length + 1 === story.sourceTotal))
        return false;
    const originals = [primary];
    for (const source of story.related) {
        if (!validNewsStorySource(source, now, city, originCountry))
            return false;
        originals.push(source);
    }
    if (story.citationKeys !== undefined) {
        const keys = story.citationKeys, visible = newsCitationKeys(originals);
        if (!visible || !Array.isArray(keys) || keys.length > visible.length + 2 * (story.sourceTotal - originals.length)
            || !keys.every((key, index) => typeof key === 'string' && key.length <= 320 && (index === 0 || key > keys[index - 1])
                && (key.startsWith('topic:') ? PUBLIC_TOPICS.includes(key.slice('topic:'.length)) :
                    key.startsWith('publisher:') && key.length > 'publisher:'.length && key.slice('publisher:'.length) === key.slice('publisher:'.length).normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')))
            || !visible.every(key => keys.includes(key)))
            return false;
    }
    if (!validNativeReading(story.nativeReading, originals) || !validNativeOriginalReadings(value.nativeOriginalReadings, originals))
        return false;
    if (editorial !== undefined && editorial !== null && (story.nextSourcesCursor !== null || !completeEditorialSourceMembership(story.basis, originals, story.sourceTotal) || !validPreparedEditorialReading(editorial, story.key, originals.map(source => source.card.sourceUrl))))
        return false;
    if (story.categories !== undefined && !validStoryCategories(story.categories, originals, story.sourceTotal))
        return false;
    return translationMatches(originals) && distinctSources(originals) && (value.nf === undefined || orderMatchesOriginal(value.nf, originals));
}
/** Reviewed original language only; an unknown source is never labelled with the interface locale. */
export function newsOriginalLanguage(source) {
    if (source.kind === 'global')
        return sourceLanguage(source.card);
    const sourceId = source.card.news?.sourceId;
    return sourceId ? newsFeed(sourceId)?.language ?? null : null;
}
/**
 * Select an already verified source from this story using its reviewed publication edition.
 * Keep the category and geographic tier of the ranked primary, including the exact city for local reports.
 */
export function readingOriginal(primary, related, language, countryCode) {
    if (newsLanguageMatches(newsOriginalLanguage(primary), language))
        return primary;
    const tier = newsCoverageTier(primary, countryCode);
    return related.find(source => {
        if (source.kind !== primary.kind || !newsLanguageMatches(newsOriginalLanguage(source), language) || newsCategory(source.card) !== primary.category)
            return false;
        return source.kind === 'local'
            ? primary.kind === 'local' && source.card.news?.cityId === primary.card.news?.cityId
            : newsCoverageTier(source, countryCode) === tier;
    }) ?? primary;
}
/** Pick a single attributed report for an established event. Reading never moves the event in the edition. */
export function eventReadingOriginal(item, language, countryCode, story = item.story) {
    if (!story)
        return item;
    // Keep the original transport's chosen report. A different selected locale
    // can use only an independently confirmed original from this same preview.
    if (story.nativeReading?.locale !== language && item.nativeOriginalReadings?.length) {
        let winner, quality = 0;
        for (const source of [item, ...story.related]) {
            const proof = auxiliaryNativeReading(item, source, language);
            const next = proof?.fields.length === 2 ? 3 : proof?.fields[0] === 'title' ? 2 : proof?.fields[0] === 'summary' ? 1 : 0;
            if (next > quality) {
                winner = source;
                quality = next;
            }
        }
        if (winner)
            return winner;
    }
    if (story.nativeReading !== undefined) {
        const reading = story.nativeReading;
        return reading?.locale === language ? [item, ...story.related].find(source => source.card.id === reading.sourceId && newsReadingRevision(source) === reading.revision) ?? item : item;
    }
    if (story.basis !== 'shared-event')
        return readingOriginal(item, story.related, language, countryCode);
    const originals = [item, ...story.related];
    const native = originals.filter(source => newsLanguageMatches(newsOriginalLanguage(source), language));
    return native.find(source => {
        const summary = source.kind === 'local' ? source.card.news?.summary : source.card.summary;
        return Boolean(summary?.trim() && summary.trim() !== source.card.title.trim());
    }) ?? native[0] ?? item;
}
function validEditionLease(value) {
    if (value.positionLease !== undefined && value.positionLease !== true)
        return false;
    if (value.editionExpiresAt === undefined)
        return value.positionLease === undefined;
    const anchor = value.positionLease === true ? value.startedAt : value.generatedAt;
    return value.selection !== 'nf' && timestamp(value.editionExpiresAt) && timestamp(value.expiresAt) && timestamp(value.generatedAt)
        && timestamp(anchor)
        && Date.parse(value.editionExpiresAt) >= Date.parse(value.expiresAt)
        && Date.parse(value.editionExpiresAt) <= Date.parse(anchor) + 3600000
        && (value.period === 'recent' || object(value.day) && timestamp(value.day.end) && Date.parse(value.editionExpiresAt) <= Date.parse(value.day.end));
}
function sourceInContext(source, language, cityId, expiresAt, day, sourceScope = 'edition', originCountry) {
    if (source.kind === 'global')
        return (sourceScope === 'all' || newsLanguageMatches(sourceLanguage(source.card), language))
            && (day === null || newsPublishedInDay(source.card.date, day))
            && Date.parse(expiresAt) <= Math.min(Date.parse(source.card.observedAt) + 3600000, Date.parse(source.card.date) + NEWS_RECENT_WINDOW_MS);
    const article = source.card.news;
    return article !== undefined && (article.cityId === cityId || cityId === null && originCountry !== undefined && sourceScope === 'all'
        && source.card.originCity?.id === article.cityId && (originCountry === null || source.card.originCity.countryCode === originCountry))
        && (sourceScope === 'all' || newsLanguageMatches(newsFeed(article.sourceId)?.language ?? null, language))
        && (day === null || newsPublishedInDay(article.publishedAt, day))
        && Date.parse(expiresAt) <= Math.min(Date.parse(article.validUntil), Date.parse(article.publishedAt) + (day === null ? NEWS_RECENT_WINDOW_MS : NEWS_WINDOW_MS + 1));
}
const sourceIdentityKey = (source) => source.kind + ':' + source.id;
function validSourceIdentity(value) {
    return object(value) && exact(value, ['kind', 'id', 'revision']) && typeof value.revision === 'string' && /^[a-f0-9]{64}$/u.test(value.revision)
        && typeof value.id === 'string' && (value.kind === 'global' ? /^[a-f0-9]{24}$/u.test(value.id)
        : value.kind === 'local' && value.id.length <= 100 && /^local-news:[1-9]\d{0,11}:[a-z0-9-]+:[a-f0-9]{24}$/u.test(value.id));
}
function validPlanReference(value, startedAt, now, extra = []) {
    if (!object(value) || !exact(value, ['kind', 'id', 'revision', 'url', 'publisher', 'publishedAt', 'observedAt', 'expiresAt', ...extra])
        || !validSourceIdentity({ kind: value.kind, id: value.id, revision: value.revision })
        || !bounded(value.url, 3000) || !bounded(value.publisher, 300)
        || !timestamp(value.publishedAt) || !timestamp(value.observedAt) || !timestamp(value.expiresAt))
        return false;
    const feed = value.kind === 'local' ? newsSourceForUrl(value.url) : undefined;
    if (value.kind === 'local' ? (!feed || feed.publisher !== value.publisher || String(value.id).split(':')[1] !== feed.cityId) : safeLink(value.url) !== value.url)
        return false;
    return Date.parse(value.publishedAt) <= Date.parse(startedAt) + (value.kind === 'local' ? 300000 : 0) && Date.parse(value.observedAt) <= now + 300000
        && Date.parse(value.expiresAt) > Date.parse(startedAt) && Date.parse(value.expiresAt) > Date.parse(value.observedAt);
}
function validResolutionCause(value, page, checkedAt) {
    if (!object(value))
        return false;
    const reason = value.reason, extra = reason === 'evidence-expired' ? ['reason'] : reason === 'not-in-current-corpus' ? ['reason', 'witness']
        : reason === 'original-changed' ? ['reason', 'witness', 'originalImmutableDigest', 'currentImmutableDigest'] : null;
    if (!extra || !validPlanReference(value, page.startedAt, checkedAt, extra))
        return false;
    if (reason === 'evidence-expired')
        return Date.parse(value.expiresAt) <= checkedAt;
    const witness = value.witness;
    if (!object(witness) || !exact(witness, ['epoch', 'revision', 'generatedAt']) || !validNewsEpochId(witness.epoch) || !integer(witness.revision, Number.MAX_SAFE_INTEGER)
        || witness.revision <= page.revision || !timestamp(witness.generatedAt) || Date.parse(witness.generatedAt) <= Date.parse(page.generatedAt)
        || Date.parse(witness.generatedAt) > checkedAt + 5000)
        return false;
    return reason === 'not-in-current-corpus' || typeof value.originalImmutableDigest === 'string' && /^[a-f0-9]{64}$/u.test(value.originalImmutableDigest)
        && typeof value.currentImmutableDigest === 'string' && /^[a-f0-9]{64}$/u.test(value.currentImmutableDigest) && value.originalImmutableDigest !== value.currentImmutableDigest;
}
const resolutionCategory = (value) => value === 'other' || isNewsCategoryId(value);
function validResolutionCitations(value, sourceTotal) {
    return Array.isArray(value) && value.length >= 2 && value.length <= 2 * sourceTotal && value.every((key, index) => typeof key === 'string' && key.length <= 320
        && (index === 0 || key > value[index - 1]) && (key.startsWith('topic:') ? (PUBLIC_TOPICS.includes(key.slice(6)) || Object.hasOwn(NEWS_TOPIC_LABELS, key.slice(6)))
        : key.startsWith('publisher:') && key.length > 10 && key.slice(10) === key.slice(10).normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')));
}
/** These records describe every planned position; a missing current original never becomes a current card. */
function validPageResolution(value, page, now, city) {
    if (!object(value) || !fields(value, ['version', 'from', 'to', 'checkedAt', 'entries'], ['nextEntryBytes']) || value.version !== NEWS_RESOLUTION_VERSION
        || page.positionLease !== true || page.editionExpiresAt === undefined || page.selection === 'nf' || !timestamp(value.checkedAt) || Date.parse(value.checkedAt) > now + 5000
        || Date.parse(value.checkedAt) < Date.parse(page.startedAt) || Date.parse(value.checkedAt) >= Date.parse(page.editionExpiresAt)
        || !integer(value.from, page.filteredTotal) || !integer(value.to, page.filteredTotal) || value.to < value.from
        || !Array.isArray(value.entries) || value.entries.length !== value.to - value.from || value.entries.length > NEWS_SERVER_PAGE_SIZE
        || (page.filteredTotal === 0 ? value.from !== 0 || value.to !== 0 : value.entries.length === 0)
        || (page.nextCursor === null) !== (value.to === page.filteredTotal))
        return false;
    if (value.nextEntryBytes !== undefined && (!integer(value.nextEntryBytes, 4 * NEWS_MAX_RESPONSE_BYTES) || value.nextEntryBytes === 0
        || page.nextCursor === null || value.entries.length >= NEWS_SERVER_PAGE_SIZE
        || new TextEncoder().encode(JSON.stringify(page)).length + value.nextEntryBytes <= NEWS_MAX_RESPONSE_BYTES))
        return false;
    const entries = value.entries, keys = new Set(), stories = new Set(), sources = new Set();
    const slots = page.geographicPackages ? Array.from(geographicPackageSlots(page.geographicPackages)) : null;
    let itemIndex = 0, previousPosition = -1;
    for (const [index, entry] of entries.entries()) {
        if (!object(entry) || !exact(entry, ['position', 'editionPosition', 'key', 'storyKey', 'primaryCategory', 'categories', 'scope', 'citationKeys', 'sources', 'sourceReferencesCursor', 'outcome',
            ...(entry.outcome === 'delivered' ? ['itemKey'] : entry.outcome === 'unavailable' ? ['cause'] : [])])
            || entry.position !== value.from + index || !integer(entry.editionPosition, page.total - 1) || entry.editionPosition <= previousPosition
            || !bounded(entry.key, 150) || !bounded(entry.storyKey, 70) || !STORY_KEY.test(entry.storyKey) || keys.has(entry.key) || stories.has(entry.storyKey)
            || !resolutionCategory(entry.primaryCategory) || !Array.isArray(entry.categories) || entry.categories.length === 0
            || entry.categories.length > NEWS_CATEGORIES.length || !entry.categories.every(resolutionCategory) || new Set(entry.categories).size !== entry.categories.length
            || entry.categories.includes('other') && entry.categories.length !== 1 || !entry.categories.includes(entry.primaryCategory)
            || page.filter !== 'all' && !entry.categories.includes(page.filter)
            || !NEWS_GEOGRAPHIC_SCOPES.includes(entry.scope) || Number(page.coverage[entry.scope] ?? 0) === 0
            || !Array.isArray(entry.sources) || entry.sources.length === 0 || entry.sources.length > 5000 || !entry.sources.every(validSourceIdentity)
            || !validResolutionCitations(entry.citationKeys, entry.sources.length) || !cursor(entry.sourceReferencesCursor))
            return false;
        if ((page.filter === 'all' || page.filteredTotal === page.total) && entry.editionPosition !== entry.position
            || slots && slots[entry.editionPosition]?.scope !== entry.scope)
            return false;
        const identities = entry.sources, primary = identities[0];
        if (entry.key !== (primary.kind === 'global' ? 'article:' : 'local:') + primary.id)
            return false;
        for (const source of identities) {
            const key = sourceIdentityKey(source);
            if (sources.has(key) || source.kind === 'local' && source.id.split(':')[1] !== page.cityId)
                return false;
            sources.add(key);
        }
        keys.add(entry.key);
        stories.add(entry.storyKey);
        previousPosition = entry.editionPosition;
        if (entry.outcome === 'unavailable') {
            const cause = entry.cause;
            if (!validResolutionCause(cause, page, Date.parse(value.checkedAt))
                || !identities.some(source => source.kind === cause.kind && source.id === cause.id && source.revision === cause.revision))
                return false;
            continue;
        }
        if (entry.outcome !== 'delivered' || entry.itemKey !== entry.key)
            return false;
        const item = page.items[itemIndex++];
        if (!item || item.key !== entry.itemKey || item.story && item.story.key !== entry.storyKey
            || (item.story?.sourceTotal ?? 1) !== identities.length || entry.primaryCategory !== (newsPresentationCategory(item) ?? 'other'))
            return false;
        const categories = namedStoryCategories(item), facets = categories.length ? categories : ['other'], declaredCategories = entry.categories;
        if (facets.length !== declaredCategories.length || facets.some(category => !declaredCategories.includes(category)))
            return false;
        const visible = [item, ...(item.story?.related ?? [])], citations = newsCitationKeys(visible), declaredCitations = entry.citationKeys;
        if (!citations || citations.some(key => !declaredCitations.includes(key))
            || visible.length === identities.length && citations.length !== declaredCitations.length
            || visible.some(source => !identities.some(identity => identity.kind === source.kind && identity.id === source.card.id && identity.revision === newsReadingRevision(source))))
            return false;
        if (page.geographicPositions && page.geographicPositions[itemIndex - 1] !== entry.editionPosition)
            return false;
        const tier = page.geographicPackages === undefined ? newsCoverageTier(item, page.countryCode) : pageItemEventTier(item, city ?? null, page.countryCode, page.neighborhood);
        if (tier !== entry.scope)
            return false;
    }
    return itemIndex === page.items.length && sources.size <= page.articleTotal
        && (!page.geographicPackages || validGeographicResolutionDiversity(entries, page.geographicPackages));
}
/** Browser-safe boundary. Context continuity and cross-page duplicates are checked by the reader controller. */
export function validNewsPage(value, now = Date.now(), city) {
    const resolved = object(value) && value.resolution !== undefined;
    if (!Number.isFinite(now) || !object(value) || !fields(value, ['version', 'epoch', 'revision', 'generatedAt', 'startedAt', 'expiresAt', 'language', 'cityId', 'countryCode', 'coverage', 'period', 'day', 'filter', 'items', 'total', 'articleTotal', 'filteredTotal', 'counts', 'nextCursor'], ['sourceScope', 'selection', 'cityConfirmed', 'neighborhood', 'primaryCounts', 'geographicPositions', 'geographicPackages', 'editionExpiresAt', 'positionLease', 'resolution', 'explore'])
        || !validEditionLease(value)
        || value.neighborhood !== undefined && (!validNewsNeighborhood(value.neighborhood, city) || value.cityConfirmed !== true)
        || value.cityConfirmed !== undefined && typeof value.cityConfirmed !== 'boolean' || value.cityConfirmed === true && (value.cityId === null || city === undefined)
        || value.sourceScope !== undefined && !validNewsSourceScope(value.sourceScope)
        || value.selection !== undefined && !validNewsSelection(value.selection) || value.selection === 'nf' && value.filter !== 'all'
        || value.version !== NEWS_PAGE_VERSION || !validNewsPeriod(value.period) || !validNewsEpochId(value.epoch) || !integer(value.revision, Number.MAX_SAFE_INTEGER) || value.revision === 0
        || !timestamp(value.generatedAt) || !timestamp(value.startedAt) || !timestamp(value.expiresAt) || Date.parse(value.generatedAt) > now + 5000
        || Date.parse(value.startedAt) > now + 5000 || Date.parse(value.startedAt) < Date.parse(value.generatedAt) - 5000 || Date.parse(value.expiresAt) <= Date.parse(value.startedAt) || Date.parse(value.expiresAt) <= now
        || Date.parse(value.expiresAt) > Date.parse(value.positionLease === true ? value.startedAt : value.generatedAt) + 3600000 || Date.parse(value.expiresAt) <= Date.parse(value.generatedAt)
        || localeFromPreference(value.language) === null || (value.cityId !== null && !validNewsCityId(value.cityId)) || !validNewsStreamFilter(value.filter)
        || (value.countryCode !== null && !validNewsCountryCode(value.countryCode))
        || value.cityId !== null && value.countryCode === null
        || city !== undefined && (!validCity(city) || value.cityId !== city.id || value.countryCode !== city.countryCode)
        || !object(value.coverage) || !exact(value.coverage, value.neighborhood === undefined ? CITY_READING_TIERS : NEWS_GEOGRAPHIC_SCOPES) || !Object.values(value.coverage).every(count => integer(count))
        || Number(value.coverage.neighborhood ?? 0) + Number(value.coverage.national) + Number(value.coverage.local) + Number(value.coverage.international) !== value.total
        || value.countryCode === null && value.coverage.national !== 0 || value.cityId === null && value.coverage.local !== 0
        || !integer(value.total) || !integer(value.articleTotal) || value.articleTotal < value.total || value.total === 0 && value.articleTotal !== 0 || !integer(value.filteredTotal) || value.filteredTotal > value.total
        || !object(value.counts) || !exact(value.counts, ['other', ...NEWS_CATEGORIES.map(category => category.id)]) || !Object.values(value.counts).every(count => integer(count))
        || value.filteredTotal !== (value.filter === 'all' ? value.total : value.counts[value.filter])
        || !Array.isArray(value.items) || value.items.length > NEWS_SERVER_PAGE_SIZE || value.items.length > value.filteredTotal
        || (value.nextCursor !== null && (!cursor(value.nextCursor) || !resolved && value.items.length === 0))
        || (value.filteredTotal === 0 && (value.items.length !== 0 || value.nextCursor !== null)))
        return false;
    const coverage = value.coverage;
    if (value.explore !== undefined && (value.explore !== true || value.sourceScope !== 'all' || value.selection === 'nf' || value.neighborhood !== undefined || value.positionLease !== undefined || resolved
        || value.cityId !== null && city === undefined || value.geographicPackages === undefined
        || coverage.local !== (value.cityId !== null ? value.total : 0) || coverage.national !== (value.cityId === null && value.countryCode !== null ? value.total : 0) || coverage.international !== (value.cityId === null && value.countryCode === null ? value.total : 0)))
        return false;
    if (value.neighborhood !== undefined && value.geographicPackages === undefined)
        return false;
    if (value.geographicPackages !== undefined && !validGeographicPackages(value.geographicPackages, coverage))
        return false;
    const positions = value.geographicPositions, totalCount = value.total;
    if (positions !== undefined && (value.filter === 'all' || value.filteredTotal === totalCount || !Array.isArray(positions)
        || positions.length !== value.items.length || positions.some((position, index) => !integer(position, totalCount - 1) || index > 0 && position <= positions[index - 1])))
        return false;
    // A short nonterminal browse page is legal only when another maximum-size story could exceed the wire limit.
    // Four verified originals at <=32 KiB each, plus the bounded story metadata and signed cursor.
    const deliveredOrResolved = resolved && object(value.resolution) && Array.isArray(value.resolution.entries) ? value.resolution.entries.length : value.items.length;
    if (value.nextCursor !== null && deliveredOrResolved < NEWS_SERVER_PAGE_SIZE) {
        if (resolved) {
            if (!object(value.resolution) || value.resolution.nextEntryBytes === undefined)
                return false;
        }
        else {
            const maxStoryBytes = (1 + NEWS_STORY_PREVIEW_SIZE + Number(value.geographicPackages !== undefined)) * 32_768 + 8_192;
            const size = new TextEncoder().encode(JSON.stringify(value)).length;
            if (size <= NEWS_MAX_RESPONSE_BYTES - maxStoryBytes || size > NEWS_MAX_RESPONSE_BYTES)
                return false;
        }
    }
    const counts = value.counts, total = value.total, facets = Object.values(counts).reduce((sum, count) => sum + Number(count), 0);
    if (facets < total || facets > value.articleTotal || NEWS_CATEGORIES.some(category => Number(counts[category.id]) + Number(counts.other) > total))
        return false;
    const primaryCounts = value.primaryCounts ?? counts;
    if (!object(primaryCounts) || !exact(primaryCounts, Object.keys(counts)) || !Object.entries(primaryCounts).every(([category, count]) => integer(count) && count <= Number(counts[category]))
        || Number(primaryCounts.other) !== Number(counts.other) || Object.values(primaryCounts).reduce((sum, count) => sum + Number(count), 0) !== total)
        return false;
    if (value.period === 'recent') {
        if (value.day !== null)
            return false;
    }
    else if (value.cityId !== null && city === undefined || !validNewsDayWindow(value.day, Date.parse(value.startedAt), city?.timezone ?? 'UTC')
        || Date.parse(value.expiresAt) > Date.parse(value.day.end))
        return false;
    const day = value.period === 'today' ? value.day : null;
    const originCountry = value.explore === true && value.cityId === null ? value.countryCode : undefined;
    const language = value.language, keys = new Set(), stories = new Set(), ids = new Set(), urls = new Set(), identities = new Set();
    if (value.selection === 'nf' && (value.total > NEWS_CATEGORIES.length + 1 || value.nextCursor !== null || value.items.length !== value.total))
        return false;
    const selected = new Set();
    const observed = { neighborhood: 0, national: 0, local: 0, international: 0 }, facetsSeen = new Map(), primariesSeen = new Map();
    let declaredSources = 0;
    for (const item of value.items) {
        if (!validNewsPageItem(item, now, city, value.geographicPackages !== undefined, originCountry) || item.editorialReading && item.editorialReading.locale !== value.language || item.publisherReading && item.publisherReading.locale !== value.language || item.nativeReading && item.nativeReading.locale !== value.language || item.story?.nativeReading && item.story.nativeReading.locale !== value.language || item.nf === undefined || item.nf.relevance >= 8 && value.cityConfirmed !== true)
            return false;
        if (item.preparedTranslation) {
            const source = eventReadingOriginal(item, language, value.countryCode);
            const context = newsTranslationContext(source, newsSourceEvidenceEpoch(source, { epoch: value.epoch, generatedAt: value.generatedAt, ...(typeof value.editionExpiresAt === 'string' ? { editionExpiresAt: value.editionExpiresAt } : {}) }), language);
            // Expiration affects the optional projection, not the original edition.
            if (!context || !validPreparedTranslationReading(item.preparedTranslation, context, 0) || Date.parse(item.preparedTranslation.reading.expiresAt) > Date.parse(value.expiresAt))
                return false;
        }
        const named = namedStoryCategories(item), members = named.length ? named : ['other'];
        if (value.filter !== 'all' && !members.includes(value.filter))
            return false;
        if (isNewsCategoryId(value.filter) && value.filter !== item.category && !item.story?.related.some(source => newsCategory(source.card) === value.filter))
            return false;
        const primaryCategory = newsPresentationCategory(item) ?? 'other';
        primariesSeen.set(primaryCategory, (primariesSeen.get(primaryCategory) ?? 0) + 1);
        for (const category of members)
            facetsSeen.set(category, (facetsSeen.get(category) ?? 0) + 1);
        if (keys.has(item.key) || item.story && stories.has(item.story.key))
            return false;
        keys.add(item.key);
        if (item.story)
            stories.add(item.story.key);
        if (value.selection === 'nf') {
            if (item.story?.nextSourcesCursor && !item.story.citationKeys)
                return false;
            const identity = newsSelectionIdentity(item, item.story?.key ?? item.key);
            if (identity === null)
                return false;
            const keys = finiteEditionKeys(identity);
            if (keys.some(key => selected.has(key)))
                return false;
            for (const key of keys)
                selected.add(key);
        }
        declaredSources += item.story?.sourceTotal ?? 1;
        const primary = item.kind === 'global' ? { kind: 'global', card: item.card } : { kind: 'local', card: item.card };
        for (const source of [primary, ...(item.story?.related ?? [])]) {
            const identity = source.kind === 'global' ? source.card.identity : source.card.sourceUrl;
            if (ids.has(source.card.id) || urls.has(source.card.sourceUrl) || identities.has(identity)
                || !sourceInContext(source, language, value.cityId, value.expiresAt, day, value.sourceScope, originCountry))
                return false;
            ids.add(source.card.id);
            urls.add(source.card.sourceUrl);
            identities.add(identity);
        }
        const country = value.countryCode;
        const tier = value.geographicPackages === undefined ? newsCoverageTier(primary, country) : pageItemEventTier(item, city ?? null, country, value.neighborhood);
        if (tier === null)
            return false;
        observed[tier]++;
    }
    if (resolved) {
        if (!validPageResolution(value.resolution, value, now, city))
            return false;
        declaredSources = 0;
        facetsSeen.clear();
        primariesSeen.clear();
        observed.neighborhood = 0;
        observed.local = 0;
        observed.national = 0;
        observed.international = 0;
        for (const entry of value.resolution.entries) {
            declaredSources += entry.sources.length;
            observed[entry.scope]++;
            primariesSeen.set(entry.primaryCategory, (primariesSeen.get(entry.primaryCategory) ?? 0) + 1);
            for (const category of entry.categories)
                facetsSeen.set(category, (facetsSeen.get(category) ?? 0) + 1);
        }
    }
    const complete = deliveredOrResolved === total;
    if (Object.keys(counts).some(category => (facetsSeen.get(category) ?? 0) > Number(counts[category]) || (primariesSeen.get(category) ?? 0) > Number(primaryCounts[category])
        || complete && (facetsSeen.get(category) ?? 0) !== Number(counts[category])))
        return false;
    return declaredSources <= value.articleTotal && (!complete || declaredSources === value.articleTotal) && observed.neighborhood <= Number(value.coverage.neighborhood ?? 0) && observed.national <= Number(value.coverage.national) && observed.local <= Number(value.coverage.local) && observed.international <= Number(value.coverage.international);
}
export function validNewsPlanReferencesPage(value, now = Date.now(), city) {
    if (!Number.isFinite(now) || !object(value) || !fields(value, ['version', 'mode', 'epoch', 'revision', 'generatedAt', 'startedAt', 'expiresAt', 'language', 'cityId', 'countryCode', 'sourceScope', 'period', 'day', 'filter', 'storyKey', 'sourceTotal', 'offset', 'references', 'nextCursor'], ['cityConfirmed', 'neighborhood'])
        || value.version !== NEWS_PLAN_REFERENCES_VERSION || value.mode !== 'historical-plan' || !validNewsEpochId(value.epoch) || !integer(value.revision, Number.MAX_SAFE_INTEGER) || value.revision === 0
        || !timestamp(value.generatedAt) || !timestamp(value.startedAt) || !timestamp(value.expiresAt) || Date.parse(value.generatedAt) > now + 5000 || Date.parse(value.startedAt) > now + 5000
        || Date.parse(value.startedAt) < Date.parse(value.generatedAt) - 5000 || Date.parse(value.expiresAt) <= Date.parse(value.startedAt) || Date.parse(value.expiresAt) <= now
        || Date.parse(value.expiresAt) > Date.parse(value.startedAt) + 3600000 || localeFromPreference(value.language) === null || !validNewsSourceScope(value.sourceScope)
        || value.cityId !== null && !validNewsCityId(value.cityId) || value.countryCode !== null && !validNewsCountryCode(value.countryCode) || value.cityId !== null && value.countryCode === null
        || city !== undefined && (!validCity(city) || value.cityId !== city.id || value.countryCode !== city.countryCode)
        || value.cityConfirmed !== undefined && typeof value.cityConfirmed !== 'boolean' || value.cityConfirmed === true && (value.cityId === null || city === undefined)
        || value.neighborhood !== undefined && (!validNewsNeighborhood(value.neighborhood, city) || value.cityConfirmed !== true)
        || !validNewsPeriod(value.period) || !validNewsStreamFilter(value.filter) || !bounded(value.storyKey, 70) || !STORY_KEY.test(value.storyKey)
        || !integer(value.sourceTotal) || value.sourceTotal < 1 || !integer(value.offset) || value.offset >= value.sourceTotal
        || !Array.isArray(value.references) || value.references.length < 1 || value.references.length > NEWS_SOURCE_PAGE_SIZE || value.offset + value.references.length > value.sourceTotal
        || value.nextCursor !== null && !cursor(value.nextCursor) || (value.nextCursor === null) !== (value.offset + value.references.length === value.sourceTotal))
        return false;
    if (value.period === 'recent') {
        if (value.day !== null)
            return false;
    }
    else if (value.cityId !== null && city === undefined || !validNewsDayWindow(value.day, Date.parse(value.startedAt), city?.timezone ?? 'UTC') || Date.parse(value.expiresAt) > Date.parse(value.day.end))
        return false;
    const ids = new Set(), urls = new Set();
    for (const reference of value.references) {
        if (!validPlanReference(reference, value.startedAt, now) || reference.kind === 'local' && reference.id.split(':')[1] !== value.cityId)
            return false;
        const key = sourceIdentityKey(reference);
        if (ids.has(key) || urls.has(reference.url))
            return false;
        ids.add(key);
        urls.add(reference.url);
    }
    return true;
}
export function validNewsStorySourcesPage(value, now = Date.now(), city) {
    if (!Number.isFinite(now) || !object(value) || !fields(value, ['version', 'epoch', 'revision', 'generatedAt', 'startedAt', 'expiresAt', 'language', 'cityId', 'countryCode', 'period', 'day', 'filter', 'storyKey', 'sourceTotal', 'offset', 'sources', 'nextCursor'], ['sourceScope', 'selection', 'cityConfirmed', 'neighborhood', 'editionExpiresAt', 'positionLease', 'explore'])
        || value.explore !== undefined && (value.explore !== true || value.sourceScope !== 'all' || value.selection === 'nf' || value.neighborhood !== undefined || value.positionLease !== undefined)
        || !validEditionLease(value)
        || value.neighborhood !== undefined && (!validNewsNeighborhood(value.neighborhood, city) || value.cityConfirmed !== true)
        || value.cityConfirmed !== undefined && typeof value.cityConfirmed !== 'boolean' || value.cityConfirmed === true && (value.cityId === null || city === undefined)
        || value.sourceScope !== undefined && !validNewsSourceScope(value.sourceScope)
        || value.selection !== undefined && !validNewsSelection(value.selection) || value.selection === 'nf' && value.filter !== 'all'
        || value.version !== NEWS_STORY_SOURCES_VERSION || !validNewsPeriod(value.period) || !validNewsEpochId(value.epoch) || !integer(value.revision, Number.MAX_SAFE_INTEGER) || value.revision === 0
        || !timestamp(value.generatedAt) || !timestamp(value.startedAt) || !timestamp(value.expiresAt) || Date.parse(value.generatedAt) > now + 5000
        || Date.parse(value.startedAt) > now + 5000 || Date.parse(value.startedAt) < Date.parse(value.generatedAt) - 5000 || Date.parse(value.expiresAt) <= Date.parse(value.startedAt) || Date.parse(value.expiresAt) <= now
        || Date.parse(value.expiresAt) > Date.parse(value.positionLease === true ? value.startedAt : value.generatedAt) + 3600000 || Date.parse(value.expiresAt) <= Date.parse(value.generatedAt)
        || localeFromPreference(value.language) === null || (value.cityId !== null && !validNewsCityId(value.cityId)) || !validNewsStreamFilter(value.filter)
        || (value.countryCode !== null && !validNewsCountryCode(value.countryCode))
        || value.cityId !== null && (value.countryCode === null || city === undefined) || city !== undefined && (!validCity(city) || value.cityId !== city.id || value.countryCode !== city.countryCode)
        || typeof value.storyKey !== 'string' || !STORY_KEY.test(value.storyKey) || !integer(value.sourceTotal) || value.sourceTotal < 2
        || !integer(value.offset) || value.offset < 1 || value.offset >= value.sourceTotal || !Array.isArray(value.sources) || value.sources.length < 1 || value.sources.length > NEWS_SOURCE_PAGE_SIZE
        || value.offset + value.sources.length > value.sourceTotal || (value.nextCursor !== null && !cursor(value.nextCursor))
        || (value.nextCursor === null) !== (value.offset + value.sources.length === value.sourceTotal))
        return false;
    if (value.period === 'recent') {
        if (value.day !== null)
            return false;
    }
    else if (value.cityId !== null && city === undefined || !validNewsDayWindow(value.day, Date.parse(value.startedAt), city?.timezone ?? 'UTC')
        || Date.parse(value.expiresAt) > Date.parse(value.day.end))
        return false;
    const day = value.period === 'today' ? value.day : null, sources = [];
    const originCountry = value.explore === true && value.cityId === null ? value.countryCode : undefined;
    for (const source of value.sources) {
        if (!validNewsStorySource(source, now, city, originCountry) || !sourceInContext(source, value.language, value.cityId, value.expiresAt, day, value.sourceScope, originCountry))
            return false;
        sources.push(source);
    }
    return distinctSources(sources);
}
