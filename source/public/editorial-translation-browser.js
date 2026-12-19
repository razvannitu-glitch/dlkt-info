import { LOCALES } from './i18n-locale.js';
import { editorialTranslationMessages } from './i18n-editorial-translation-messages.js';
import { EDITORIAL_TRANSLATION_FIELDS, EDITORIAL_TRANSLATION_MARKER, EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES, EDITORIAL_ORIGINAL_CONTENT_HEADER, editorialHash, EditorialTranslationError, editorialExact, editorialInstant, editorialObject, editorialPlainText, editorialTranslationFailure, editorialTranslationUrl, sameEditorialQuery, validEditorialTranslationQuery, validEditorialTranslationReply, matchesEditorialOriginal, preparedTranslationShape, validPreparedTranslationReading, } from './editorial-translation-contracts.js';
const idle = (query) => Object.freeze({ status: 'idle', query, reply: null });
const scheduleDefault = (callback, delay) => {
    const timer = setTimeout(callback, delay);
    return () => clearTimeout(timer);
};
function contextCopy(value) {
    if (!editorialObject(value) || !editorialExact(value, ['query', 'originalFields', ...(Object.hasOwn(value, 'contentBinding') ? ['contentBinding'] : [])]) || !validEditorialTranslationQuery(value.query) || !editorialObject(value.originalFields))
        throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
    const names = Object.keys(value.originalFields);
    if (names.length === 0 || names.length > 2 || names.some(name => name !== 'title' && name !== 'summary')
        || EDITORIAL_TRANSLATION_FIELDS.some(field => Object.hasOwn(value.originalFields, field) && !editorialPlainText(value.originalFields[field], field === 'title' ? 4000 : 1000)))
        throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
    const binding = value.contentBinding;
    if (Object.hasOwn(value, 'contentBinding') && (!editorialObject(binding) ||
        !('hash' in binding && editorialExact(binding, ['hash']) && editorialHash(binding.hash) && value.query.cityId === null && binding.hash === value.query.revision
            || 'localPayload' in binding && editorialExact(binding, ['localPayload']) && typeof binding.localPayload === 'string' && binding.localPayload.length > 0 && binding.localPayload.length <= 32768 && value.query.cityId !== null)))
        throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
    return Object.freeze({ query: Object.freeze({ ...value.query }), originalFields: Object.freeze({ ...value.originalFields }),
        ...(binding === undefined ? {} : { contentBinding: Object.freeze({ ...binding }) }) });
}
async function localContentHash(payload) {
    if (!globalThis.crypto?.subtle)
        throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');
    const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
}
async function responseJson(response, signal) {
    if (!/^application\/json(?:\s*;|$)/iu.test(response.headers.get('content-type') ?? '')) {
        void response.body?.cancel().catch(() => undefined);
        throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
    }
    const length = response.headers.get('content-length');
    if (length !== null && (!/^\d+$/u.test(length) || Number(length) > EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES)) {
        void response.body?.cancel().catch(() => undefined);
        throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
    }
    const reader = response.body?.getReader();
    if (!reader)
        throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
    const chunks = [];
    let bytes = 0;
    const abort = () => { void reader.cancel().catch(() => undefined); };
    signal.addEventListener('abort', abort, { once: true });
    try {
        for (;;) {
            if (signal.aborted)
                throw new EditorialTranslationError('TRANSLATION_TIMEOUT');
            const part = await reader.read();
            if (part.done)
                break;
            bytes += part.value.byteLength;
            if (bytes > EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES) {
                await reader.cancel();
                throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
            }
            chunks.push(part.value);
        }
        if (signal.aborted)
            throw new EditorialTranslationError('TRANSLATION_TIMEOUT');
        const body = new Uint8Array(bytes);
        let offset = 0;
        for (const chunk of chunks) {
            body.set(chunk, offset);
            offset += chunk.byteLength;
        }
        try {
            return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
        }
        catch {
            throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
        }
    }
    finally {
        signal.removeEventListener('abort', abort);
        reader.releaseLock();
    }
}
const successfulReply = (reply) => reply.status === 'translated' || reply.status === 'original' || reply.status === 'reviewed';
/** A view-scoped request owner. It never writes original news records, locale preferences, or persistent caches. */
export function createEditorialTranslationController(options = {}) {
    const enabled = options.enabled === true, fetcher = options.fetcher ?? fetch, clock = options.now ?? Date.now, schedule = options.schedule ?? scheduleDefault;
    let context = null, state = idle(null), generation = 0, disposed = false;
    let running = null, abort = null, cancelExpiry = null;
    const listeners = new Set();
    const emit = (next) => {
        state = Object.freeze(next);
        for (const listener of listeners) {
            try {
                listener(state);
            }
            catch { /* One observer cannot corrupt another view or the original. */ }
        }
    };
    const invalidate = () => { generation += 1; abort?.abort(); abort = null; running = null; cancelExpiry?.(); cancelExpiry = null; };
    const controller = {
        get state() { return state; },
        setContext(value) {
            if (disposed)
                return;
            const next = value === null ? null : contextCopy(value);
            invalidate();
            context = next;
            emit(idle(next?.query ?? null));
        },
        showOriginal() { if (disposed)
            return; invalidate(); emit(idle(context?.query ?? null)); },
        subscribe(listener) { if (disposed)
            return () => undefined; listeners.add(listener); listener(state); return () => { listeners.delete(listener); }; },
        dispose() { if (disposed)
            return; disposed = true; invalidate(); context = null; listeners.clear(); state = idle(null); },
        load(prepared) {
            if (disposed || context === null)
                return Promise.resolve();
            if (running !== null)
                return running;
            invalidate();
            const source = context, token = generation, requestAbort = new AbortController();
            abort = requestAbort;
            if (!enabled) {
                emit({ status: 'unavailable', query: source.query, reply: editorialTranslationFailure('TRANSLATION_DISABLED') });
                return Promise.resolve();
            }
            emit({ status: 'loading', query: source.query, reply: null });
            const current = () => !disposed && generation === token && context !== null && sameEditorialQuery(context.query, source.query) && !requestAbort.signal.aborted;
            const work = (async () => {
                let cancelTimeout;
                try {
                    const timeout = new Promise((_resolve, reject) => {
                        cancelTimeout = schedule(() => { requestAbort.abort(); reject(new EditorialTranslationError('TRANSLATION_TIMEOUT')); }, 45000);
                    });
                    const fetchReply = (async () => {
                        const binding = source.contentBinding;
                        const contentHash = binding === undefined ? undefined : 'hash' in binding ? binding.hash : await localContentHash(binding.localPayload);
                        if (!current())
                            throw new EditorialTranslationError('TRANSLATION_TIMEOUT');
                        if (prepared !== undefined) {
                            if (contentHash !== prepared.contentHash || !validPreparedTranslationReading(prepared, source, clock()) || editorialInstant(prepared.reading.expiresAt) > clock() + 300000)
                                throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
                            return prepared.reading;
                        }
                        const response = await fetcher(editorialTranslationUrl(source.query), { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
                            headers: { Accept: 'application/json', 'x-dlkt-info-request': EDITORIAL_TRANSLATION_MARKER,
                                ...(contentHash === undefined ? {} : { [EDITORIAL_ORIGINAL_CONTENT_HEADER]: contentHash }) }, signal: requestAbort.signal });
                        if (!current()) {
                            void response.body?.cancel().catch(() => undefined);
                            throw new EditorialTranslationError('TRANSLATION_TIMEOUT');
                        }
                        const value = await responseJson(response, requestAbort.signal), now = clock();
                        if (!validEditorialTranslationReply(value, source.query, now)
                            || value.status === 'pending' && response.status !== 202
                            || value.status === 'unavailable' && ![400, 403, 429, 503].includes(response.status)
                            || successfulReply(value) && (response.status !== 200
                                || editorialInstant(value.expiresAt) > now + 300000))
                            throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
                        if (successfulReply(value) && !matchesEditorialOriginal(value, source))
                            throw new EditorialTranslationError('TRANSLATION_OUTPUT_REJECTED');
                        return value;
                    })();
                    const reply = await Promise.race([fetchReply, timeout]);
                    if (!current())
                        return;
                    if (!successfulReply(reply))
                        emit({ status: reply.status, query: source.query, reply });
                    else {
                        if (editorialInstant(reply.expiresAt) <= clock()) {
                            emit({ status: 'expired', query: source.query, reply: null });
                            return;
                        }
                        const frozen = Object.freeze({ ...reply, query: Object.freeze({ ...reply.query }), fields: Object.freeze({ ...reply.fields }),
                            outcomes: Object.freeze({ ...reply.outcomes }), sourceLanguages: Object.freeze({ ...reply.sourceLanguages }) });
                        const shape = preparedTranslationShape(source.originalFields);
                        const complete = shape !== null && frozen.fields.title !== undefined && (shape === 'headline' ? frozen.fields.summary === undefined : frozen.fields.summary !== undefined);
                        emit({ status: 'ready', query: source.query, reply: frozen, complete });
                        if (current())
                            cancelExpiry = schedule(() => { if (current())
                                emit({ status: 'expired', query: source.query, reply: null }); }, Math.max(0, editorialInstant(reply.expiresAt) - clock()));
                    }
                }
                catch (error) {
                    requestAbort.abort();
                    // Context cancellation is silent; an active timeout or network failure keeps the original readable.
                    if (disposed || generation !== token)
                        return;
                    const code = error instanceof EditorialTranslationError ? error.code : 'TRANSLATION_PROVIDER_UNAVAILABLE';
                    emit({ status: 'unavailable', query: source.query, reply: editorialTranslationFailure(code) });
                }
                finally {
                    cancelTimeout?.();
                    if (generation === token) {
                        running = null;
                        abort = null;
                    }
                }
            })();
            running = work;
            return work;
        },
    };
    return Object.freeze(controller);
}
const localTranslationBadgeUrl = (value) => typeof value === 'string'
    && /^\/[a-z0-9][a-z0-9/_-]*\.(?:png|svg)$/u.test(value) && !value.includes('//');
export function validEditorialTranslationBranding(value) {
    return value !== null && localTranslationBadgeUrl(value.badgeUrl) && localTranslationBadgeUrl(value.nightBadgeUrl)
        && /^\/[a-z0-9][a-z0-9/_-]*(?:\.html)?(?:#[a-z0-9-]+)?$/u.test(value.noticeUrl) && !value.noticeUrl.includes('//');
}
/** Mount only in a dedicated sibling container. Disposal leaves the original card/source/attribution untouched. */
export function mountEditorialTranslationView(container, controller, options) {
    const document = container.ownerDocument, messages = editorialTranslationMessages(options.locale), locale = LOCALES.find(value => value.code === options.locale);
    if (!locale)
        throw new EditorialTranslationError('TRANSLATION_INVALID_REQUEST');
    const root = document.createElement('section'), status = document.createElement('p'), result = document.createElement('div'), actions = document.createElement('div');
    const translate = document.createElement('button'), original = document.createElement('button');
    root.setAttribute('data-editorial-translation', '');
    root.lang = options.locale;
    root.dir = locale.direction;
    status.tabIndex = -1;
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    result.setAttribute('aria-live', 'polite');
    translate.type = 'button';
    translate.className = 'text-button';
    translate.textContent = messages.translate;
    original.type = 'button';
    original.className = 'text-button';
    original.textContent = messages.showOriginal;
    actions.append(translate, original);
    root.append(status, result, actions);
    container.append(root);
    const brandingReady = validEditorialTranslationBranding(options.branding);
    let currentBadge = null;
    const updateBadge = () => {
        if (currentBadge === null || !validEditorialTranslationBranding(options.branding))
            return;
        const source = document.documentElement.dataset.readerTheme === 'night' ? options.branding.nightBadgeUrl : options.branding.badgeUrl;
        if (currentBadge.getAttribute('src') !== source)
            currentBadge.src = source;
    };
    document.addEventListener('dlkt:theme-changed', updateBadge);
    const load = () => { if (brandingReady)
        void controller.load(); }, restore = () => { controller.showOriginal(); translate.focus({ preventScroll: true }); };
    translate.addEventListener('click', load);
    original.addEventListener('click', restore);
    const focusTranslation = (displaced) => {
        if (displaced && !translate.disabled && !translate.hidden)
            translate.focus({ preventScroll: true });
    };
    const unsubscribe = controller.subscribe(state => {
        // A focused retry button loses native focus as soon as it becomes disabled.
        // Keep focus in the dialog through the request, unless the reader moves it.
        if (state.status === 'loading' && document.activeElement === translate)
            status.focus({ preventScroll: true });
        const displaced = result.contains(document.activeElement) || (state.status !== 'ready' && original.contains(document.activeElement))
            || (state.status !== 'loading' && document.activeElement === status);
        try {
            currentBadge = null;
            result.replaceChildren();
            root.setAttribute('aria-busy', String(state.status === 'loading'));
            translate.disabled = !brandingReady || state.query === null || state.status === 'loading' || state.reply?.status === 'unavailable' && state.reply.code === 'TRANSLATION_DISABLED';
            original.hidden = state.status !== 'ready';
            status.textContent = !brandingReady ? messages.unavailable : state.status === 'loading' ? messages.loading
                : state.status === 'pending' ? messages.pending : state.status === 'unavailable' || state.status === 'expired' ? messages.unavailable : '';
            const reply = state.reply;
            if (state.status !== 'ready' || reply === null || !successfulReply(reply))
                return;
            if (reply.status === 'original') {
                status.textContent = state.complete ? messages.alreadyOriginal : messages.unavailable;
                return;
            }
            if (!validEditorialTranslationBranding(options.branding)) {
                status.textContent = messages.unavailable;
                return;
            }
            status.textContent = reply.status === 'reviewed' ? messages.reviewed : messages.machine;
            for (const field of EDITORIAL_TRANSLATION_FIELDS) {
                const text = reply.fields[field], source = reply.sourceLanguages[field];
                if (text === undefined || source === undefined)
                    continue;
                const element = document.createElement(field === 'title' ? 'h2' : 'p');
                element.textContent = text;
                element.setAttribute('data-editorial-field', field);
                element.setAttribute('translate', 'no');
                element.lang = reply.outcomes[field] === 'translated' ? reply.query.targetLanguage + '-x-mtfrom-' + source : source;
                element.dir = reply.outcomes[field] === 'translated' ? (LOCALES.find(value => value.code === reply.query.targetLanguage)?.direction ?? 'auto') : 'auto';
                if (field === 'title') {
                    const header = document.createElement('div'), heading = document.createElement('div');
                    header.className = 'dialog-header';
                    heading.append(element);
                    header.append(heading);
                    result.append(header);
                }
                else
                    result.append(element);
            }
            const attribution = document.createElement('a'), badge = document.createElement('img'), notice = document.createElement('a');
            attribution.href = 'https://translate.google.com/';
            attribution.rel = 'noopener noreferrer';
            badge.alt = 'Google Translate';
            currentBadge = badge;
            updateBadge();
            badge.addEventListener('error', () => {
                if (currentBadge !== badge || controller.state.reply !== reply)
                    return;
                const displaced = result.contains(document.activeElement);
                currentBadge = null;
                result.replaceChildren();
                status.textContent = messages.unavailable;
                focusTranslation(displaced);
            }, { once: true });
            attribution.append(badge);
            notice.href = options.branding.noticeUrl;
            notice.textContent = messages.details;
            result.append(attribution, document.createTextNode(' '), notice);
        }
        finally {
            focusTranslation(displaced);
        }
    });
    return () => { unsubscribe(); document.removeEventListener('dlkt:theme-changed', updateBadge); currentBadge = null; translate.removeEventListener('click', load); original.removeEventListener('click', restore); root.remove(); };
}
