/** Public country context only: no profile, GPS permission or persisted city. */
async function readCountryHint(fetchImplementation, timeoutMs) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs);
    let reader;
    try {
        const response = await fetchImplementation('/api/places?hint=1', { credentials: 'omit', cache: 'no-store', redirect: 'error', priority: 'high',
            headers: { Accept: 'application/json' }, signal: controller.signal });
        if (!response.ok || !/^application\/json(?:\s*;|$)/iu.test(response.headers.get('content-type') ?? ''))
            return;
        const length = response.headers.get('content-length');
        if (length !== null && (!/^\d+$/u.test(length) || Number(length) > 16384))
            return;
        reader = response.body?.getReader();
        if (!reader)
            return;
        const decoder = new TextDecoder('utf-8', { fatal: true });
        let bytes = 0, body = '';
        for (;;) {
            const part = await reader.read();
            if (part.done)
                break;
            bytes += part.value.byteLength;
            if (bytes > 16384)
                return;
            body += decoder.decode(part.value, { stream: true });
        }
        body += decoder.decode();
        if (controller.signal.aborted)
            return;
        const value = JSON.parse(body);
        if (value === null || typeof value !== 'object' || Array.isArray(value))
            return;
        return value;
    }
    catch { /* A missing country hint leaves the existing browser/default language usable. */ }
    finally {
        controller.abort();
        if (reader) {
            void reader.cancel().catch(() => undefined);
            reader.releaseLock();
        }
        clearTimeout(timer);
    }
}
// The local reader, glance and daily modules all listen for the initial city.
// A fast cached network response can arrive before the later modules execute.
function readerModulesReady() {
    if (document.readyState === 'complete')
        return Promise.resolve();
    return new Promise(resolve => {
        function ready() {
            document.removeEventListener('DOMContentLoaded', ready);
            document.removeEventListener('readystatechange', afterLoad);
            resolve();
        }
        function afterLoad() { if (document.readyState === 'complete')
            ready(); }
        document.addEventListener('DOMContentLoaded', ready);
        document.addEventListener('readystatechange', afterLoad);
    });
}
const arrival = typeof document !== 'undefined' && document.getElementById('edition-location-hint')
    ? Promise.all([readCountryHint(fetch, 15000), readerModulesReady()]).then(([hint]) => hint) : null;
export async function initializeCountryLanguage(fetchImplementation = fetch, timeoutMs = 1800) {
    const hint = await (arrival ?? readCountryHint(fetchImplementation, timeoutMs));
    if (hint?.estimated === true && typeof hint.countryCode === 'string' && /^[A-Z]{2}$/u.test(hint.countryCode)) {
        const region = typeof hint.languageRegion === 'string' && /^[A-Z0-9]{1,3}$/u.test(hint.languageRegion) ? hint.languageRegion : null;
        document.dispatchEvent(new CustomEvent('dlkt:country-detected', { detail: { countryCode: hint.countryCode, estimated: true, ...(region ? { languageRegion: region } : {}) } }));
    }
    return hint;
}
