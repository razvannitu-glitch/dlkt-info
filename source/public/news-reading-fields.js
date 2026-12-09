import { newsReadingRevision } from './news-page-contracts.js';
import { t } from './i18n-locale.js';
const nativeReadings = new Map();
function nativeKey(source, locale) {
    return JSON.stringify([locale, source.kind, source.card.id, source.card.sourceUrl, newsReadingRevision(source), source.card.title,
        source.kind === 'global' ? source.card.summary : source.card.news?.summary]);
}
/** A source receipt only describes these exact fields. It cannot authorize translation or refresh saved news. */
export function presentSourceReading(card, source, locale, proof) {
    const key = nativeKey(source, locale);
    if (proof) {
        nativeReadings.delete(key);
        nativeReadings.set(key, proof);
        if (nativeReadings.size > 256)
            nativeReadings.delete(nativeReadings.keys().next().value);
    }
    else if (proof === null)
        nativeReadings.delete(key);
    const fields = proof === undefined ? nativeReadings.get(key) : proof;
    if (fields !== undefined) {
        presentOriginalReading(card, locale, fields, source);
        return;
    }
    // Separate saved and local-source readers can open without an edition receipt, including offline.
    // Keep their original wording and link reachable, with explicit publisher attribution.
    const title = card.querySelector('h3');
    if (title) {
        const label = card.ownerDocument.createElement('p');
        label.className = 'card-date';
        label.textContent = t(locale, 'originalTitle') + ' · ' + source.card.publisher;
        title.before(label);
        card.dataset.sourceOriginal = 'true';
    }
}
/** Keep eligible source text readable even while localized copy is incomplete. An original is not a translation receipt. */
export function presentOriginalReading(card, locale, native = null, source) {
    const doc = card.ownerDocument, content = card.querySelector('.card-content'), original = card.querySelector('h3');
    if (!content || !original || card.dataset.readingFields)
        return;
    const originalSummary = content.querySelector('[data-editorial-original-field="summary"]');
    const titleText = source?.card.title ?? original.textContent ?? '';
    const rawSummary = source === undefined ? originalSummary?.textContent ?? '' : source.kind === 'global' ? source.card.summary ?? '' : source.card.news?.summary ?? '';
    const normalize = (text) => text.trim().replace(/\s+/gu, ' ');
    const summaryText = normalize(rawSummary) !== normalize(titleText) ? rawSummary : '';
    const titleConfirmed = Boolean(titleText.trim()) && (native === 'title' || native === 'both');
    const summaryConfirmed = Boolean(summaryText.trim()) && (native === 'summary' || native === 'both');
    const complete = titleConfirmed && summaryConfirmed;
    card.dataset.readingTitle = titleConfirmed ? 'original' : 'unavailable';
    card.dataset.readingSummary = summaryConfirmed ? 'original' : 'unavailable';
    let evidence = card.querySelector(':scope > .evidence');
    if (!evidence) {
        evidence = doc.createElement('details');
        evidence.className = 'evidence';
        const label = doc.createElement('summary');
        label.textContent = t(locale, 'sourceDetails');
        evidence.append(label);
        card.append(evidence);
    }
    const heading = doc.createElement('h3'), summary = doc.createElement('p');
    const originalAnchor = original.querySelector('a[href]');
    const leaf = originalAnchor ? originalAnchor.cloneNode(false) : heading;
    if (leaf !== heading)
        heading.append(leaf);
    leaf.textContent = titleText;
    summary.className = 'card-context';
    summary.textContent = summaryText;
    if (!complete)
        card.dataset.readingGuard = 'true';
    else
        delete card.dataset.readingGuard;
    for (const [element, field] of [[leaf, 'title'], [summary, 'summary']]) {
        element.dataset.editorialOriginalField = field;
        element.dataset.readingField = field;
        element.lang = (field === 'title' ? titleConfirmed : summaryConfirmed) ? locale : 'und';
        element.dir = 'auto';
        element.setAttribute('translate', 'no');
    }
    original.replaceWith(heading);
    const wording = Array.from(content.querySelectorAll(':scope > .card-context'));
    if (heading.parentElement === content)
        heading.after(summary);
    else
        content.prepend(summary);
    evidence.append(original, ...wording);
    if (source && !titleConfirmed) {
        const note = doc.createElement('span');
        note.className = 'privacy-note';
        note.dataset.readingOriginalNote = 'true';
        note.textContent = t(locale, 'originalTitle');
        note.lang = locale;
        card.append(note);
    }
    card.dataset.readingFields = complete ? 'original' : 'unavailable';
}
/** The publisher's own localized edition remains attributed to its publisher and links to that exact edition. */
export function presentPublisherReading(card, reading) {
    presentOriginalReading(card, reading.locale);
    const content = card.querySelector('.card-content');
    const title = card.querySelector('[data-reading-field="title"]'), summary = card.querySelector('[data-reading-field="summary"]');
    if (!title || !summary || !content)
        return;
    for (const [element, field] of [[title, 'title'], [summary, 'summary']]) {
        element.textContent = reading[field];
        element.lang = reading.locale;
        element.dataset.publisherReadingField = field;
        delete element.dataset.editorialOriginalField;
        delete element.dataset.readingField;
    }
    if (title.tagName === 'A')
        title.setAttribute('href', reading.url);
    const doc = card.ownerDocument, credit = doc.createElement('p'), source = doc.createElement('a'), license = doc.createElement('a');
    credit.className = 'card-boundary';
    source.className = 'source-link';
    source.textContent = reading.credit;
    source.href = reading.url;
    source.dataset.publisherReadingSource = 'true';
    license.href = reading.licenseUrl;
    license.textContent = 'CC BY 4.0';
    license.dataset.publisherReadingLicense = 'true';
    for (const link of [source, license]) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
    }
    credit.append(source, doc.createTextNode(' · '), license);
    summary.after(credit);
    card.dataset.readingTitle = 'publisher';
    card.dataset.readingSummary = 'publisher';
    card.dataset.readingFields = 'publisher';
    delete card.dataset.readingGuard;
}
