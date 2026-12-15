import { newsEditionExpiry, newsReadingRevision, validNewsPlanReferencesPage, NEWS_SOURCE_PAGE_SIZE } from './news-page-contracts.js';
import { fetchNewsPlanReferences, NewsStorySourcesError } from './news-continuation.js';
import { newsUnavailableMessages } from './news-unavailable-messages.js';
import { t } from './i18n-locale.js';
const CONTEXT_FIELDS = ['epoch', 'revision', 'generatedAt', 'startedAt', 'language', 'cityId', 'countryCode', 'period', 'filter', 'neighborhood'];
const sourceIdentity = (source) => JSON.stringify([source.kind, source.id, source.revision]);
/** Validate every member against the signed resolution receipt, including
 * originals beyond the first reference page. No partial append on failure. */
export function appendNewsPlanReferences(page, entry, previous, value, now, city, originalItem) {
    if (!validNewsPlanReferencesPage(value, now, city) || CONTEXT_FIELDS.some(key => value[key] !== page[key])
        || value.expiresAt !== newsEditionExpiry(page) || (value.cityConfirmed === true) !== (page.cityConfirmed === true)
        || value.sourceScope !== (page.sourceScope ?? 'edition') || JSON.stringify(value.day) !== JSON.stringify(page.day)
        || value.storyKey !== entry.storyKey || value.sourceTotal !== entry.sources.length || value.offset !== previous.length)
        return null;
    if (originalItem && (entry.outcome !== 'delivered' || entry.itemKey !== originalItem.key || entry.storyKey !== (originalItem.story?.key ?? originalItem.key)))
        return null;
    const known = originalItem ? [originalItem, ...(originalItem.story?.related ?? [])] : [];
    const next = [...previous, ...value.references], urls = new Set();
    if (next.length > entry.sources.length || value.nextCursor === null && next.length !== entry.sources.length)
        return null;
    for (const [index, source] of next.entries()) {
        const expected = entry.sources[index];
        if (!expected || sourceIdentity(source) !== sourceIdentity(expected) || urls.has(source.url))
            return null;
        urls.add(source.url);
        const original = known.find(value => value.kind === source.kind && value.card.id === source.id);
        if (original && (newsReadingRevision(original) !== source.revision || original.card.sourceUrl !== source.url || original.card.publisher !== source.publisher
            || (original.kind === 'global' ? original.card.date : original.card.news?.publishedAt) !== source.publishedAt))
            return null;
        if (entry.outcome === 'unavailable' && sourceIdentity(source) === sourceIdentity(entry.cause)
            && ['url', 'publisher', 'publishedAt', 'observedAt', 'expiresAt'].some(key => source[key] !== entry.cause[key]))
            return null;
    }
    return Object.freeze(next);
}
function referenceNode(doc, reference, locale, timeZone) {
    const row = doc.createElement('li'), link = doc.createElement('a');
    row.dataset.sourceId = reference.id;
    row.dataset.sourceRevision = reference.revision;
    row.dataset.referenceMode = 'historical-plan';
    link.className = 'news-story-source-link';
    link.href = reference.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = reference.publisher + ' · ' + new URL(reference.url).hostname;
    link.dir = 'auto';
    link.setAttribute('translate', 'no');
    row.append(link);
    const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });
    for (const [label, stamp] of [[t(locale, 'published'), reference.publishedAt], [t(locale, 'sourceChecked'), reference.observedAt]]) {
        const paragraph = doc.createElement('p'), time = doc.createElement('time');
        paragraph.className = 'privacy-note';
        time.dateTime = stamp;
        time.textContent = formatter.format(new Date(stamp));
        paragraph.append(doc.createTextNode(label + ' · '), time);
        row.append(paragraph);
    }
    const deadline = doc.createElement('p');
    deadline.className = 'privacy-note';
    deadline.textContent = t(locale, 'localNewsCheckUntil', { time: formatter.format(new Date(reference.expiresAt)) });
    row.append(deadline);
    return row;
}
/** Reconciliation in the homepage retains this node while its plan/entry/locale
 * is unchanged, so opened disclosures and loaded reference pages survive append. */
export function newsHistoricalSourceNode(doc, page, entry, locale, city, originalItem) {
    const details = doc.createElement('details'), summary = doc.createElement('summary'), note = doc.createElement('p'), cause = doc.createElement('ul'), list = doc.createElement('ol'), progress = doc.createElement('p'), more = doc.createElement('button'), status = doc.createElement('p');
    details.id = 'home-historical-source-' + page.epoch + '-' + Date.parse(page.startedAt) + '-' + entry.position;
    details.className = 'news-story-sources';
    details.dataset.planPosition = String(entry.position);
    if (entry.outcome === 'unavailable') {
        details.dataset.unavailablePosition = String(entry.position);
        details.dataset.unavailableReason = entry.cause.reason;
    }
    details.dataset.liveSignature = JSON.stringify([page.epoch, page.startedAt, page.language, page.filter, entry, locale]);
    const labels = newsUnavailableMessages(locale), timeZone = page.day?.timeZone ?? city?.timezone ?? 'UTC';
    summary.textContent = entry.outcome === 'unavailable' ? new Intl.NumberFormat(locale).format(entry.position + 1) + ' · ' + entry.cause.publisher : t(locale, 'sourceDetails') + ' · ' + new Intl.NumberFormat(locale).format(entry.sources.length);
    note.className = 'news-story-sources-note';
    note.textContent = labels[1];
    cause.className = list.className = 'news-story-sources-list';
    if (entry.outcome === 'unavailable')
        cause.append(referenceNode(doc, entry.cause, locale, timeZone));
    else
        cause.hidden = true;
    progress.className = 'news-story-sources-progress';
    more.className = 'news-story-sources-more';
    more.type = 'button';
    status.className = 'news-story-sources-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    let references = [], cursor = entry.sourceReferencesCursor, request = null, expired = false;
    const used = new Set();
    const update = () => {
        progress.textContent = t(locale, 'navSources') + ' · ' + new Intl.NumberFormat(locale).format(references.length) + ' / ' + new Intl.NumberFormat(locale).format(entry.sources.length);
        const remaining = entry.sources.length - references.length;
        more.hidden = cursor === null;
        more.disabled = expired;
        more.setAttribute('aria-disabled', String(expired || request !== null));
        more.textContent = request ? t(locale, 'lookupLoading') : t(locale, 'showMore', { count: Math.min(NEWS_SOURCE_PAGE_SIZE, remaining), remaining });
    };
    const load = async () => {
        if (!details.isConnected || !details.open || request || !cursor || expired)
            return;
        const currentCursor = cursor, controller = new AbortController();
        request = controller;
        details.setAttribute('aria-busy', 'true');
        status.textContent = '';
        update();
        try {
            if (Date.parse(newsEditionExpiry(page)) <= Date.now())
                throw new NewsStorySourcesError('expired');
            const value = await fetchNewsPlanReferences(currentCursor, controller.signal, city);
            if (request !== controller || !details.isConnected || !details.open)
                return;
            const next = appendNewsPlanReferences(page, entry, references, value, Date.now(), city, originalItem);
            if (!next || used.has(currentCursor) || value.nextCursor !== null && used.has(value.nextCursor))
                throw new NewsStorySourcesError('unavailable');
            const additions = next.slice(references.length).map(source => referenceNode(doc, source, locale, timeZone)), focused = doc.activeElement === more;
            list.append(...additions);
            references = next;
            cursor = value.nextCursor;
            used.add(currentCursor);
            if (entry.outcome === 'unavailable')
                cause.hidden = references.some(source => sourceIdentity(source) === sourceIdentity(entry.cause));
            if (focused)
                additions[0]?.querySelector('a')?.focus();
        }
        catch (error) {
            if (!details.isConnected || !details.open)
                return;
            expired = error instanceof NewsStorySourcesError && error.code === 'expired';
            status.textContent = t(locale, expired ? 'storyEditionCheckExpired' : 'refreshUnavailable');
        }
        finally {
            if (request === controller) {
                request = null;
                details.removeAttribute('aria-busy');
                update();
            }
        }
    };
    details.addEventListener('toggle', () => { if (details.open && references.length === 0)
        void load();
    else if (!details.open)
        request?.abort(); });
    more.addEventListener('click', () => { void load(); });
    details.append(summary, note, cause, list, progress, more, status);
    update();
    return details;
}
export function newsUnavailableSourceNode(doc, page, entry, locale, city) {
    const node = newsHistoricalSourceNode(doc, page, entry, locale, city);
    node.id = 'home-unavailable-source-' + entry.position;
    node.classList.add('selection-details', 'discovery-section-label');
    return node;
}
