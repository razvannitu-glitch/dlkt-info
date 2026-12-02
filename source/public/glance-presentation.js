import { selectHomeLocal, selectHomeLanguage } from './home-local.js';
import { sourceLanguage, newsLanguageMatches } from './news-sources.js';
import { eligiblePublication, isoDay } from './glance-contracts.js';
export function localDay(now, timeZone) { return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now); }
/** A missing country or unsupported local currency is unknown, never an implied USD preference. */
export function quoteCurrency(country) { const map = { US: 'USD', RO: 'RON', GB: 'GBP', CH: 'CHF', LI: 'CHF', JP: 'JPY', CA: 'CAD', AU: 'AUD', CZ: 'CZK', PL: 'PLN', HU: 'HUF', SE: 'SEK', NO: 'NOK', DK: 'DKK' }; return country && /^[A-Z]{2}$/u.test(country) ? map[country] ?? null : null; }
/** ECB reference dates are publisher calendar dates, not instants in the reader's timezone. */
export function glanceReferenceDate(day, locale, compact = false) {
    if (!isoDay(day))
        throw Error('GLANCE_REFERENCE_DATE_INVALID');
    return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'short', ...(compact ? {} : { year: 'numeric' }) }).format(new Date(day + 'T00:00:00Z'));
}
/** Forecast hours belong to the selected city; crossing midnight keeps both calendar dates. */
export function glanceForecastPeriod(from, to, timeZone, locale) {
    const start = Date.parse(from), end = Date.parse(to);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
        throw Error('GLANCE_FORECAST_PERIOD_INVALID');
    const differentDay = localDay(start, timeZone) !== localDay(end, timeZone);
    const format = new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit', ...(differentDay ? { day: 'numeric', month: 'short' } : {}) });
    return format.format(start) + '–' + format.format(end);
}
export function currentLocalCards(snapshot, city, now) { return !snapshot || !city || snapshot.city.id !== city.id || snapshot.city.countryCode !== city.countryCode || snapshot.city.lat !== city.lat || snapshot.city.lon !== city.lon || snapshot.city.timezone !== city.timezone || Date.parse(snapshot.checkedAt) > now + 5000 ? [] : snapshot.cards.filter(c => Date.parse(c.checkedAt) <= now + 5000 && Date.parse(c.validTo) > now && Date.parse(c.checkedAt) >= now - (c.kind === 'forecast' || c.kind === 'transport' ? 18 * 3600000 : 300000)); }
/** Display the complete weekday in the selected city's calendar. */
export function glanceCalendarDate(now, timeZone, locale) {
    const parts = new Intl.DateTimeFormat(locale, { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(now);
    return parts.map(part => part.type === 'weekday' ? part.value.replace(/^\p{L}/u, letter => letter.toLocaleUpperCase(locale)) : part.value).join('');
}
export { forecastPresentation, forecastRange } from './local-presentation.js';
/** Re-project at expiry without polling sources; the calendar also advances in an open tab. */
export function nextGlanceDelay(cards, publications, fx, now) {
    const boundaries = [...cards.map(c => Date.parse(c.validTo)), ...cards.flatMap(c => c.context?.startsAt ? [Date.parse(c.context.startsAt)] : []), ...publications.flatMap(c => [Date.parse(c.date) + 7 * 86400000, Date.parse(c.observedAt) + 6 * 3600000]), ...(fx ? [Date.parse(fx.date) + 7 * 86400000, Date.parse(fx.checkedAt) + 6 * 3600000] : [])].filter(t => t > now);
    return Math.min(30000, ...boundaries.map(t => Math.max(25, t - now + 10)));
}
export function keyThing(publications, local, city, topics, now, timeZone, language) {
    const localSelection = language === undefined ? selectHomeLocal(local, city, now) : selectHomeLanguage(local, city, now, language);
    const news = localSelection.cards.find(card => card.kind === 'local-news');
    if (news)
        return { kind: 'local-news', title: news.title, reason: 'A recent report selected from the connected city publishers.', news };
    const event = currentLocalCards(local, city, now).filter(c => c.kind === 'event' && c.context?.startsAt && Date.parse(c.context.startsAt) > now && localDay(Date.parse(c.context.startsAt), timeZone) === localDay(now, timeZone)).sort((a, b) => Date.parse(a.context?.startsAt ?? '') - Date.parse(b.context?.startsAt ?? ''))[0];
    if (event)
        return { kind: 'event', title: event.title, reason: 'Upcoming today in your selected city, from the connected municipal listings.', event };
    if (city && !topics.length)
        return null;
    // The optional reader projection requires reviewed language provenance; unknown never means English.
    const candidates = publications.filter(c => eligiblePublication(c, now) && (language === undefined || newsLanguageMatches(sourceLanguage(c), language)) && (!city || topics.includes(c.topic)) && (c.topic !== 'health' || city?.countryCode === 'US' || topics.includes('health')) && (c.topic !== 'public-affairs' || city?.countryCode === 'GB' || topics.includes('public-affairs'))).sort((a, b) => Number(topics.includes(b.topic)) - Number(topics.includes(a.topic)) || Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id));
    const p = candidates[0];
    return p ? { kind: 'publication', title: p.title, reason: topics.includes(p.topic) ? 'A recent publication from one of your selected topics.' : p.topic === 'health' ? 'A recent US FDA announcement, relevant to the selected country.' : p.topic === 'public-affairs' ? 'A recent UK government announcement, relevant to the selected country.' : `A recent ${p.topic === 'environment' ? 'Earth science' : 'science'} publication from the connected publishers.`, publication: p } : null;
}
