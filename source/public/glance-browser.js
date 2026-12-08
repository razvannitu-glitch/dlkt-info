import { currentCountryHint } from './local-startup.js';
import { DEFAULT_PREFERENCES, CURRENCIES, FX_HOME, FX_SOURCE, GLANCE_VERSION, object, validFx, validGlance, validPreferences, eligiblePublication } from './glance-contracts.js';
import { currentLocalCards, forecastPresentation, glanceCalendarDate, glanceReferenceDate, glanceForecastPeriod, quoteCurrency, nextGlanceDelay, localDay } from './glance-presentation.js';
import { currentLocalSnapshot, validCity } from './local-contracts.js';
import { localReading, transportNoticeBoundary, transportNoticeReason } from './local-presentation.js';
import { localReadingParagraph } from './local-reading-paragraph.js';
import { readPreferences, savePreferences, clearPreferences } from './glance-preferences.js';
import { glanceMessages } from './glance-messages.js';
import { weatherMotionNode, updateWeatherMotion } from './glance-weather-motion.js';
import { getLocale, countryLabel, cityLabel, translate } from './i18n-browser.js';
import { NewsTicker } from './glance-ticker.js';
import { selectHomeLanguage } from './home-local.js';
const get = (id) => { const n = document.getElementById(id); if (!n)
    throw Error('GLANCE_ELEMENT_MISSING'); return n; };
const node = (tag, text = '', className = '') => { const n = document.createElement(tag); n.textContent = text; n.className = className; return n; };
function isGlanceMessageKey(copy, key) {
    return key !== undefined && Object.hasOwn(copy, key);
}
export function setupGlance() {
    const root = get('today-glance'), custom = get('glance-customize'), detail = get('glance-detail'), body = get('glance-detail-body'), status = get('glance-status'), refresh = get('glance-refresh');
    const list = get('glance-list'), read = get('glance-read');
    let detailReturn = null;
    // The reserved ribbon stays empty; ordinary source links use the context dialog.
    const ticker = new NewsTicker(root, kind => { if (kind === 'key') {
        if (!list.open)
            list.showModal();
        return;
    } openSignal(kind); });
    const weatherMotion = weatherMotionNode(null, Date.now(), true);
    get('glance-weather').append(weatherMotion);
    let preferences = readPreferences(() => localStorage), snapshot = null, city = null, local = null, estimatedCity = false, busy = false, localBusy = false, localTicket = 0, attempted = false, timer, opened = null;
    let estimatedCountry = null;
    let statusMessage = null, saveMessage = null;
    let displayedLanguage = null;
    let browserZone = 'UTC';
    try {
        browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
    catch { /* UTC remains explicit. */ }
    const zone = () => city?.timezone ?? browserZone;
    const date = (value, withTime = false) => /^\d{4}-\d{2}-\d{2}$/u.test(value) ? glanceReferenceDate(value, getLocale()) : new Intl.DateTimeFormat(getLocale(), { timeZone: zone(), day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' } : {}) }).format(new Date(value));
    function link(text, url) { const a = node('a', text, 'source-link'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
    function tile(id, title, note) { get(id + '-value').textContent = title; get(id + '-note').textContent = note; }
    const quote = () => preferences.currency === 'auto' ? quoteCurrency(city?.countryCode ?? estimatedCountry ?? undefined) : preferences.currency;
    function localDetail(card) {
        const locale = getLocale(), copy = glanceMessages[locale];
        const notice = card.kind === 'transport-notice' && Boolean(card.facts[2]) && Boolean(city);
        const reading = city && (card.kind === 'forecast' || notice) ? localReading(card, city, Date.now(), locale) : null;
        const range = forecastPresentation(card, locale);
        if (notice)
            body.append(node('p', card.title));
        for (const text of reading?.paragraphs ?? [card.text])
            body.append(localReadingParagraph(text, '', range));
        body.append(node('p', copy.checked + ' ' + date(card.checkedAt, true) + '. ' + copy.validUntil + ' ' + date(card.validTo, true) + '.', 'privacy-note'), node('p', card.kind === 'forecast' ? copy.weatherBoundary : transportNoticeBoundary(card, locale), 'privacy-note'));
        if (card.sourceUpdatedAt)
            body.append(node('p', copy.issued + ' ' + date(card.sourceUpdatedAt, true) + '.', 'privacy-note'));
        if (card.context) {
            const context = card.context;
            if (notice && reading) {
                body.append(node('p', translate('published') + ' · ' + date(context.sourceDate)), node('p', reading.period ?? context.when));
                const lines = card.facts[1]?.match(/^Affected lines: (.+)$/u)?.[1];
                if (!lines || context.place !== 'Palma · ' + lines || !reading.paragraphs[0]?.includes(lines) || !reading.paragraphs[0]?.includes('Palma'))
                    body.append(node('p', context.place));
                body.append(node('p', transportNoticeReason(context.why, locale)));
                const standardAction = 'Open the complete operator notice and check your line and stop before travelling.';
                body.append(node('p', context.action === standardAction ? reading.nextStep ?? context.action : context.action));
            }
            else
                body.append(node('p', context.when), node('p', context.place), node('p', context.why));
        }
        body.append(link(copy.open + ' ' + card.publisher, card.sourceUrl));
        if (card.kind === 'forecast')
            body.append(node('p', copy.weatherAttribution, 'privacy-note'), link(copy.licence, 'https://creativecommons.org/licenses/by/4.0/'));
    }
    function renderDetail() {
        if (!opened)
            return;
        const now = Date.now(), cards = currentLocalCards(local, city, now), locale = getLocale(), copy = glanceMessages[locale];
        body.replaceChildren();
        const title = get('glance-detail-title');
        if (opened === 'weather') {
            const card = cards.find(c => c.kind === 'forecast');
            title.textContent = card && city ? localReading(card, city, now, locale).title : city ? copy.weatherIn + ' ' + cityLabel(city) : copy.yourWeather;
            if (card) {
                body.append(weatherMotionNode(card, now));
                localDetail(card);
            }
            else
                body.append(node('p', city ? copy.noForecast : copy.chooseForecast));
        }
        if (opened === 'forex') {
            title.textContent = copy.forex;
            const fx = snapshot?.forex, q = quote();
            if (fx && q !== null && validFx(fx, now) && fx.rates[q] !== undefined) {
                const n = fx.rates[q], previous = fx.previousRates[q];
                body.append(node('p', '1 EUR = ' + new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(n) + '\u00a0' + q), node('p', copy.referenceDate + ' ' + date(fx.date) + '. ' + copy.checked + ' ' + date(fx.checkedAt, true) + '.', 'privacy-note'));
                if (previous !== undefined && fx.previousDate)
                    body.append(node('p', copy.change + ' ' + new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / previous - 1) + ' ' + copy.against + ' ' + date(fx.previousDate) + ', ' + copy.calculated + '.'));
                body.append(node('p', copy.fxBoundary, 'privacy-note'), link(copy.openEcb, FX_HOME), link(copy.ecbXml, FX_SOURCE));
            }
            else
                body.append(node('p', q === null ? ((city || estimatedCountry) ? copy.fxUnsupported : copy.fxChooseCity) : copy.fxUnavailable));
        }
        if (opened === 'notice') {
            title.textContent = copy.localHeadsUp;
            const card = cards.find(c => c.kind === 'transport-notice');
            if (card)
                localDetail(card);
            else
                body.append(node('p', copy.noticeExpired));
        }
    }
    function render() {
        const now = Date.now(), cards = currentLocalCards(local, city, now), locale = getLocale(), copy = glanceMessages[locale];
        if (displayedLanguage !== locale) {
            for (const label of document.querySelectorAll('[data-glance-label]')) {
                const key = label.dataset.glanceLabel;
                if (isGlanceMessageKey(copy, key))
                    label.textContent = key === 'listNote' ? copy.listNote + ' ' + copy.notLive + '.' : copy[key];
            }
            for (const control of document.querySelectorAll('[data-glance-aria]')) {
                const key = control.dataset.glanceAria;
                if (isGlanceMessageKey(copy, key))
                    control.setAttribute('aria-label', copy[key]);
            }
            displayedLanguage = locale;
        }
        const sourceText = statusMessage === null ? '' : copy[statusMessage], saveText = saveMessage === null ? '' : copy[saveMessage], saveStatus = get('glance-save-status');
        if (status.textContent !== sourceText)
            status.textContent = sourceText;
        if (saveStatus.textContent !== saveText)
            saveStatus.textContent = saveText;
        const calendar = get('glance-date');
        calendar.textContent = glanceCalendarDate(now, zone(), locale);
        calendar.dataset.compactDate = new Intl.DateTimeFormat(locale, { timeZone: zone(), day: 'numeric', month: 'short' }).format(now);
        calendar.dateTime = localDay(now, zone());
        calendar.title = calendar.textContent + ' · ' + zone() + (city ? '' : ' · ' + copy.deviceTime);
        get('glance-title').textContent = translate('navToday');
        get('glance-city-label').textContent = city ? cityLabel(city) : translate('chooseCity');
        get('glance-city').setAttribute('aria-label', city ? translate('changeCity') + ': ' + cityLabel(city) + ', ' + countryLabel(city.countryCode, city.country) : translate('chooseCity'));
        get('glance-zone').textContent = city ? countryLabel(city.countryCode, city.country) + (estimatedCity ? ' · ' + copy.approximate : '') : estimatedCountry ? countryLabel(estimatedCountry) + ' · ' + copy.approximate : '';
        root.dataset.locationBasis = city ? (estimatedCity ? 'estimated-city' : 'selected-city') : estimatedCountry ? 'estimated-country' : 'unresolved';
        calendar.dataset.timezone = zone();
        get('glance-weather').hidden = !preferences.weather;
        get('glance-forex').hidden = !preferences.forex;
        const weatherTitle = get('glance-weather').querySelector('.glance-label'), forexTitle = get('glance-forex').querySelector('.glance-label');
        if (weatherTitle)
            weatherTitle.textContent = copy.yourWeather + ' ↗';
        if (forexTitle)
            forexTitle.textContent = copy.forex + ' ↗';
        const automaticCurrency = get('glance-currency').querySelector('option');
        if (automaticCurrency)
            automaticCurrency.textContent = copy.autoCurrency;
        const forecast = cards.find(c => c.kind === 'forecast'), forecastDisplay = forecast ? forecastPresentation(forecast, locale) : null, range = forecastDisplay?.text ?? null;
        updateWeatherMotion(weatherMotion, forecast ?? null, now);
        const forecastPeriod = forecast ? glanceForecastPeriod(forecast.validFrom, forecast.validTo, zone(), locale) : '';
        tile('glance-weather', city ? range ?? (localBusy ? copy.checkingForecast : copy.unavailable) : translate('chooseCity'), forecast ? copy.forecast + ' · ' + (city ? cityLabel(city) : '') + ' · ' + forecastPeriod + ' · ' + copy.cityCentre : city ? localBusy ? copy.checkingSource : copy.refreshSource : copy.chooseForecast);
        const fx = snapshot?.forex, q = quote();
        const n = fx && q !== null && validFx(fx, now) ? fx.rates[q] : undefined;
        tile('glance-forex', n !== undefined ? '1 EUR = ' + new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(n) + '\u00a0' + q : q === null ? copy.fxNotCovered : busy ? copy.checkingSources : copy.unavailable, n !== undefined && fx ? copy.ecbReference + ' · ' + date(fx.date) : q === null ? ((city || estimatedCountry) ? copy.fxUnsupported : copy.fxChooseCity) : copy.notLive);
        const notice = cards.find(c => c.kind === 'transport-notice'), headsup = get('glance-headsup');
        headsup.hidden = !notice;
        headsup.textContent = notice ? copy.localHeadsUp + ' · ' + notice.title : '';
        const weatherQuick = get('glance-weather-quick'), forexQuick = get('glance-forex-quick');
        const weatherHidden = !preferences.weather || !forecast || !range, forexHidden = !preferences.forex || (n === undefined && !((city || estimatedCountry) && q === null));
        // Preserve keyboard position before an expired or unavailable utility leaves the toolbar.
        if (document.activeElement === weatherQuick && weatherHidden || document.activeElement === forexQuick && forexHidden)
            get('glance-city').focus({ preventScroll: true });
        const weatherLabel = copy.weather;
        weatherQuick.hidden = weatherHidden;
        weatherQuick.replaceChildren(node('span', weatherLabel + ' ', 'glance-weather-label'));
        const weatherValue = node('span', '', 'glance-utility-value');
        if (forecastDisplay) {
            const minimum = node('bdi', forecastDisplay.minimum, 'glance-temperature');
            minimum.dir = 'ltr';
            weatherValue.append(minimum);
            if (forecastDisplay.minimum !== forecastDisplay.maximum) {
                const end = node('span', '', 'glance-range-end'), maximum = node('bdi', forecastDisplay.maximum, 'glance-temperature');
                maximum.dir = 'ltr';
                end.append(node('span', ' … ', 'glance-range-separator'), maximum);
                weatherValue.append(end);
            }
        }
        weatherQuick.append(weatherValue, node('small', forecast ? 'MET · ' + new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format((Date.parse(forecast.validTo) - Date.parse(forecast.validFrom)) / 3600000) + ' h' : '', 'glance-utility-meta'));
        weatherQuick.title = get('glance-weather-note').textContent ?? '';
        weatherQuick.setAttribute('aria-label', weatherLabel + ' ' + (range ?? '') + ' · ' + weatherQuick.title);
        forexQuick.hidden = forexHidden;
        forexQuick.replaceChildren(node('span', copy.forex + ' ', 'glance-forex-label'));
        const forexValue = node('span', '', 'glance-utility-value');
        if (n !== undefined) {
            const currency = node('bdi', new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(n) + '\u00a0' + q, 'glance-currency');
            currency.dir = 'ltr';
            forexValue.append(node('span', '1\u00a0€ = '), currency);
        }
        if (n === undefined)
            forexValue.textContent = copy.fxNotCovered;
        forexQuick.append(forexValue, node('small', n !== undefined && fx ? (locale === 'ro' || locale === 'it' ? 'BCE' : 'ECB') + ' · ' + glanceReferenceDate(fx.date, locale, true) : copy.notLive, 'glance-utility-meta'));
        forexQuick.title = get('glance-forex-note').textContent ?? '';
        forexQuick.setAttribute('aria-label', forexQuick.textContent + ' · ' + forexQuick.title);
        get('glance-read-label').textContent = copy.sourcesPreferences;
        read.setAttribute('aria-label', copy.infoSettings);
        read.title = read.getAttribute('aria-label') ?? '';
        // Source links remain available in the context dialog. Ordinary reports are
        // read once in the main feed, not repeated in a moving announcement band.
        const seenSources = new Set();
        const newsLinks = get('glance-news-sources');
        newsLinks.replaceChildren();
        function addNews(title, publisher, url) {
            if (seenSources.has(url) || seenSources.size >= 12)
                return;
            seenSources.add(url);
            const anchor = link(title, url);
            anchor.classList.add('glance-news-link');
            anchor.setAttribute('aria-label', publisher + ': ' + title);
            newsLinks.append(anchor);
        }
        for (const card of selectHomeLanguage(local, city, now, locale).cards)
            if (card.kind === 'local-news') {
                addNews(card.title, card.publisher, card.sourceUrl);
            }
        for (const publication of snapshot?.publications ?? []) {
            if (!eligiblePublication(publication, now))
                continue;
            addNews(publication.title, publication.publisher, publication.sourceUrl);
        }
        newsLinks.hidden = newsLinks.childElementCount === 0;
        const ribbon = get('glance-ribbon');
        ribbon.hidden = true;
        ribbon.setAttribute('aria-hidden', 'true');
        ticker.update([]);
        get('glance-empty').hidden = preferences.weather || preferences.forex;
        refresh.disabled = busy || localBusy;
        if (detail.open)
            renderDetail();
        clearTimeout(timer);
        if (document.visibilityState === 'visible')
            timer = setTimeout(render, nextGlanceDelay(cards, [], fx ?? null, now));
    }
    async function load() {
        if (busy)
            return;
        busy = true;
        attempted = true;
        refresh.disabled = true;
        statusMessage = 'checkingSources';
        render();
        try {
            const r = await fetch('/api/glance', { method: 'GET', credentials: 'omit', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
            if (!r.ok)
                throw Error('GLANCE_REQUEST_FAILED');
            const text = await r.text();
            if (text.length > 150000)
                throw Error('GLANCE_TOO_LARGE');
            const data = JSON.parse(text);
            if (!validGlance(data, Date.now()))
                throw Error('GLANCE_INVALID');
            snapshot = data;
            statusMessage = !data.forex && preferences.forex ? 'fxError' : null;
        }
        catch {
            snapshot = null;
            statusMessage = 'sourceError';
        }
        finally {
            busy = false;
            render();
        }
    }
    async function refreshCity() {
        if (!city || localBusy)
            return;
        const requested = city, ticket = ++localTicket;
        localBusy = true;
        render();
        try {
            const r = await fetch('/api/local?city=' + encodeURIComponent(requested.id), { credentials: 'omit', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
            if (!r.ok)
                throw Error('GLANCE_LOCAL_FAILED');
            const text = await r.text();
            if (text.length > 150000)
                throw Error('GLANCE_LOCAL_TOO_LARGE');
            const value = JSON.parse(text);
            if (ticket !== localTicket || city?.id !== requested.id)
                return;
            local = currentLocalSnapshot(value, requested, Date.now()) ? value : null;
        }
        catch {
            if (ticket === localTicket && city?.id === requested.id)
                local = null;
        }
        finally {
            if (ticket === localTicket) {
                localBusy = false;
                render();
            }
        }
    }
    function populate() { get('glance-show-weather').checked = preferences.weather; get('glance-show-forex').checked = preferences.forex; get('glance-currency').value = preferences.currency; saveMessage = null; get('glance-save-status').textContent = ''; }
    function openSignal(kind) { detailReturn = list.open ? get('glance-city') : document.activeElement instanceof HTMLElement ? document.activeElement : get('glance-city'); if (list.open)
        list.close(); if (kind === 'weather' && !city) {
        get('entry-show-city').click();
        return;
    } opened = kind; renderDetail(); detail.showModal(); }
    const currencies = get('glance-currency');
    currencies.append(new Option(glanceMessages[getLocale()].autoCurrency, 'auto'));
    for (const c of CURRENCIES)
        currencies.append(new Option(`EUR / ${c}`, c));
    get('glance-customize-open').addEventListener('click', () => { if (list.open)
        list.close(); populate(); custom.showModal(); });
    custom.addEventListener('close', () => get('glance-city').focus());
    get('glance-customize-close').addEventListener('click', () => custom.close());
    get('glance-detail-close').addEventListener('click', () => detail.close());
    detail.addEventListener('close', () => { opened = null; (detailReturn?.isConnected && !detailReturn.hidden ? detailReturn : get('glance-city')).focus(); detailReturn = null; });
    read.addEventListener('click', () => list.showModal());
    get('glance-list-close').addEventListener('click', () => list.close());
    get('glance-preferences').addEventListener('submit', e => { e.preventDefault(); const next = { version: GLANCE_VERSION, weather: get('glance-show-weather').checked, forex: get('glance-show-forex').checked, keyThing: false, currency: currencies.value }; if (!validPreferences(next))
        return; preferences = next; saveMessage = savePreferences(preferences, () => localStorage) ? 'saved' : 'visitOnly'; render(); if (!attempted && preferences.forex)
        void load(); });
    refresh.addEventListener('click', () => { void refreshCity(); void load(); });
    get('glance-city').addEventListener('click', () => get('choose-place').click());
    for (const [id, kind] of [['glance-weather', 'weather'], ['glance-forex', 'forex'], ['glance-weather-quick', 'weather'], ['glance-forex-quick', 'forex'], ['glance-headsup', 'notice']])
        get(id).addEventListener('click', () => openSignal(kind));
    document.addEventListener('dlkt:country-detected', event => {
        if (!(event instanceof CustomEvent))
            return;
        const country = currentCountryHint(event.detail, city);
        if (country === null || country === estimatedCountry)
            return;
        estimatedCountry = country;
        render();
    });
    document.addEventListener('dlkt:city-selected', event => { if (event instanceof CustomEvent && object(event.detail) && validCity(event.detail.city)) {
        if (event.detail.restored === true && document.body.dataset.entryView === 'daily' && city)
            return;
        ++localTicket;
        localBusy = true;
        city = event.detail.city;
        estimatedCity = event.detail.estimated === true;
        local = null;
        render();
    } });
    document.addEventListener('dlkt:local-snapshot', event => {
        if (!(event instanceof CustomEvent) || !object(event.detail) || !validCity(event.detail.city))
            return;
        const c = event.detail.city, dailySelection = event.detail.origin === 'daily' && document.body.dataset.entryView === 'daily';
        const geographyChanged = city !== null && (city.id !== c.id || city.countryCode !== c.countryCode || city.lat !== c.lat || city.lon !== c.lon || city.timezone !== c.timezone);
        // A source response cannot change the selected place. The active daily view may explicitly select its own city.
        if (geographyChanged && !dailySelection)
            return;
        ++localTicket;
        localBusy = false;
        if (!city || geographyChanged)
            estimatedCity = false;
        city = c;
        local = currentLocalSnapshot(event.detail.snapshot, c, Date.now()) ? event.detail.snapshot : null;
        render();
    });
    document.addEventListener('dlkt:daily-cleared', () => { preferences = { ...DEFAULT_PREFERENCES }; clearPreferences(() => localStorage); render(); });
    document.addEventListener('dlkt:language-changed', render);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible')
        render();
    else
        clearTimeout(timer); });
    window.addEventListener('pageshow', render);
    root.hidden = false;
    render();
    if (preferences.forex)
        void load();
}
if (typeof document !== 'undefined')
    setupGlance();
