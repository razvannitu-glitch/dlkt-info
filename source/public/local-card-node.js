import { localCardLabel } from './local-contracts.js';
import { localNewsPublisherTerms, newsFeed } from './local-news-policy.js';
import { localReading, localReadingPreview, localCardCategory, forecastPresentation } from './local-presentation.js';
import { localReadingParagraph } from './local-reading-paragraph.js';
import { localEventCalendar } from './local-event-calendar.js';
import { weatherMotionNode } from './glance-weather-motion.js';
import { contextPhotoNode } from './card-photo-browser.js';
import { localCardPhotoReference } from './local-photo-reference.js';
import { getLocale, translate, cityLabel } from './i18n-browser.js';
const romanianKinds = { forecast: 'Vreme', transport: 'Transport', 'transport-notice': 'Transport', 'utility-notice': 'Termoficare si apa calda', event: 'Eveniment', 'municipal-news': 'Administratie', 'local-news': 'Stiri locale' };
const node = (tag, text = '', className = '') => { const n = document.createElement(tag); n.textContent = text; n.className = className; return n; };
const format = (time, zone, locale = 'en') => new Intl.DateTimeFormat(locale === 'ro' ? 'ro-RO' : 'en-GB', { timeZone: zone, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(time));
export function appendLocalNewsEvidence(details, news, city, locale) {
    const stamp = new Intl.DateTimeFormat(locale, {
        timeZone: city.timezone, year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    });
    const display = (value) => stamp.format(new Date(value));
    const evidence = node('a', translate('localNewsFeed'), 'source-link');
    evidence.href = news.documentUrl;
    evidence.target = '_blank';
    evidence.rel = 'noopener noreferrer';
    details.append(node('summary', translate('sourceDetails')), node('p', translate('localNewsScope', { city: cityLabel(city) }), 'card-boundary'), node('p', translate('published') + ' · ' + display(news.publishedAt), 'card-boundary'), node('p', translate('sourceChecked') + ' · ' + display(news.checkedAt), 'card-boundary'), node('p', translate('localNewsCheckUntil', { time: display(news.validUntil) }), 'card-boundary'), node('p', translate('localNewsCredit', { publisher: news.publisher }), 'card-boundary'), evidence, node('p', 'SHA-256 · ' + news.documentHash, 'card-boundary'));
    const termsUrl = localNewsPublisherTerms(news.sourceId);
    if (termsUrl) {
        const terms = node('a', translate('localNewsTerms'), 'source-link');
        terms.href = termsUrl;
        terms.target = '_blank';
        terms.rel = 'noopener noreferrer';
        details.append(terms);
    }
}
/** Shared local-card presentation: homepage and city view retain identical provenance. */
export function localCardNode(card, c, now = Date.now(), options = {}) {
    const locale = getLocale(), ro = locale === 'ro', reading = localReading(card, c, now, locale), a = node('article', '', 'info-card local-card');
    a.dataset.localId = card.id;
    if (card.kind === 'forecast')
        a.dataset.weatherRevision = JSON.stringify([card.checkedAt, card.sourceUpdatedAt, card.weatherSymbols ?? null]);
    if (card.news) {
        a.dataset.newsSourceId = card.news.sourceId;
        a.dataset.newsTopic = card.news.topic;
        a.dataset.publishedAt = card.news.publishedAt;
    }
    // Utility previews and the outage-only original headline view have independent layouts.
    const compact = options.compact === true && card.kind !== 'local-news';
    const headlineOnly = options.originalHeadlineOnly === true && card.kind === 'local-news';
    if (compact) {
        a.classList.add('local-utility');
        a.dataset.localKind = card.kind;
    }
    const kindLabel = card.kind === 'event' ? translate('localEventLabel') : card.kind === 'local-news' ? translate('localNewsLabel') : ro ? romanianKinds[card.kind] : localCardLabel(card);
    const head = node('header');
    head.append(node('span', kindLabel, 'card-topic'), node('span', cityLabel(c), 'card-index'));
    const body = node('div', '', 'card-content'), title = node('h3', reading.title);
    const originalLanguage = card.kind === 'local-news' && card.news ? newsFeed(card.news.sourceId)?.language ?? '' : '';
    const markOriginal = (element, field) => {
        element.dataset.editorialOriginalField = field;
        element.lang = originalLanguage;
        element.dir = 'auto';
        element.setAttribute('translate', 'no');
    };
    if (card.kind === 'local-news' && card.news?.title === reading.title)
        markOriginal(title, 'title');
    body.append(title);
    const expanded = compact ? node('div', '', 'local-reading-content') : body;
    if (card.kind === 'forecast')
        body.append(weatherMotionNode(card, now));
    const temperatureRange = forecastPresentation(card, locale);
    const preview = compact ? (localReadingPreview(card, c, locale) ?? reading.paragraphs[0] ?? null) : null;
    if (preview)
        body.append(localReadingParagraph(preview, 'card-context local-summary', temperatureRange));
    for (const p of reading.paragraphs)
        if (!headlineOnly && (!compact || p !== preview)) {
            const paragraph = localReadingParagraph(p, 'card-context', temperatureRange);
            if (card.kind === 'local-news' && card.news?.summary === p)
                markOriginal(paragraph, 'summary');
            expanded.append(paragraph);
        }
    if (reading.period)
        body.append(node('p', reading.period, 'card-date'));
    if (reading.nextStep)
        body.append(node('p', reading.nextStep, 'card-context'));
    const byline = card.news?.byline?.replace(/^By /u, '');
    const credit = node('p', (byline ? byline + ' · ' : '') + card.publisher, 'card-boundary');
    body.append(credit);
    const source = node('a', translate('openSource'), 'source-link');
    source.href = card.sourceUrl;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    if (headlineOnly) {
        body.append(source);
        a.dataset.editorialCategory = localCardCategory(card);
        a.append(head, body);
        return a;
    }
    const details = node('details', '', compact ? 'evidence local-reading' : 'evidence');
    if (card.kind === 'local-news' && card.news) {
        appendLocalNewsEvidence(details, card.news, c, locale);
    }
    else {
        const scope = ro && card.kind === 'forecast' ? 'Prognoza pentru centrul orasului, nu masuratori sau avertizari oficiale. Valorile prognozate se pot schimba.'
            : ro && card.kind === 'utility-notice' && c.id === '683506' ? 'Sinteza din evidenta oficiala CMTEB. Nu confirma ca imobilul tau este afectat. Orele de remediere sunt estimative.' : card.boundary;
        details.append(node('summary', card.kind === 'event' ? translate('sourceDetails') : compact ? (ro ? 'Detalii' : 'Details') : (ro ? 'Sursa si acoperire' : 'Source and coverage')));
        if (compact)
            details.append(expanded);
        details.append(node('p', (ro ? 'Sursa verificata: ' : 'Source checked ') + format(card.checkedAt, c.timezone, locale), 'card-boundary'), node('p', scope, 'card-boundary'), node('p', ro ? (card.kind === 'forecast' ? 'Prognoza valabila pana la ' + format(card.validTo, c.timezone, locale) + '.' : 'Verificarea sursei expira la ' + format(card.validTo, c.timezone, locale) + '. Nu este ora incheierii evenimentului.') : (card.kind === 'forecast' ? `Forecast period ends ${format(card.validTo, c.timezone)}.` : `Source check expires ${format(card.validTo, c.timezone)}. This is not the event end time.`), 'card-boundary'));
        if (card.sourceUpdatedAt)
            details.append(node('p', `${card.kind === 'forecast' ? 'Forecast issued' : 'Source updated'} ${format(card.sourceUpdatedAt, c.timezone)}`, 'card-date'));
        if (card.context) {
            details.append(node('p', card.context.when, 'card-boundary'), node('p', card.context.why, 'card-boundary'), node('p', card.context.action, 'card-boundary'));
            const evidence = node('a', 'Checked evidence document', 'source-link');
            evidence.href = card.context.documentUrl;
            evidence.target = '_blank';
            evidence.rel = 'noopener noreferrer';
            details.append(evidence, node('p', `Evidence SHA-256: ${card.context.documentHash}`, 'card-boundary'));
        }
        for (const fact of card.facts)
            details.append(node('p', fact, 'card-boundary'));
    }
    if (!compact)
        body.append(source);
    if (localEventCalendar(card, c, now)) {
        const calendar = node('button', ro ? 'Adauga in calendar' : 'Add to calendar', 'text-button');
        calendar.type = 'button';
        calendar.dataset.calendarEvent = card.id;
        const feedback = node('p', '', 'card-boundary');
        feedback.hidden = true;
        feedback.setAttribute('role', 'status');
        calendar.addEventListener('click', () => {
            const file = localEventCalendar(card, c, Date.now());
            feedback.hidden = false;
            if (!file) {
                calendar.disabled = true;
                feedback.textContent = 'Event details need a fresh check. Refresh local information or open the official source.';
                return;
            }
            let address = null;
            try {
                address = URL.createObjectURL(new Blob([file.content], { type: file.contentType }));
                const download = node('a');
                download.href = address;
                download.download = file.filename;
                download.hidden = true;
                document.body.append(download);
                try {
                    download.click();
                }
                finally {
                    download.remove();
                }
                feedback.textContent = 'Calendar file prepared. Open it in your calendar to add the event. Confirm the current schedule and admission with the organiser.';
            }
            catch {
                feedback.textContent = 'The calendar file could not be prepared. Open the official source for the event details.';
            }
            finally {
                if (address !== null) {
                    const resource = address;
                    setTimeout(() => URL.revokeObjectURL(resource), 1000);
                }
            }
        });
        body.append(calendar, feedback);
    }
    if (card.kind === 'forecast') {
        const license = node('a', 'MET Norway · CC BY 4.0');
        license.href = 'https://creativecommons.org/licenses/by/4.0/';
        license.target = '_blank';
        license.rel = 'noopener noreferrer';
        details.append(license);
    }
    const category = localCardCategory(card);
    a.dataset.editorialCategory = category;
    a.append(head);
    // Private readers can omit image requests; existing public cards retain their photos.
    const photo = options.photos === false ? null : contextPhotoNode({ title: reading.title, sourceUrl: card.sourceUrl, editorialCategory: category }, now, localCardPhotoReference(card, c.id, now));
    if (photo)
        a.append(photo);
    if (compact) {
        const actions = node('div', '', 'local-utility-actions');
        actions.append(source, details);
        a.append(body, actions);
    }
    else
        a.append(body, details);
    return a;
}
