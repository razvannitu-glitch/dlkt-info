import { parseNewsroomReadings, NEWSROOM_MAX_BYTES } from './newsroom-readings.js';
import { pageItemEventTier } from './news-event-geography.js';
import { validNewsNeighborhood } from './local-edition-area.js';
import { validNewsCursor, validNewsPage, validNewsStorySourcesPage, validNewsCountryCode, newsPresentationCategory, eventReadingOriginal, newsSelectionIdentity, geographicHomeAvailable, geographicPackageSlots, newsBrowseProjection, NEWS_MAX_RESPONSE_BYTES } from './news-page-contracts.js';
import { validCity } from './local-contracts.js';
import { currentNewsDayWindow } from './news-day.js';
import { readingCard } from './reader.js';
import { editorialCategory } from './editorial-categories.js';
import { compareNewsOrderPriority, compareNewsOrderStable } from './news-order-evidence.js';
import { planGeographicSlots } from './news-geographic-packages.js';
import { selectFiniteNewsEdition, finiteEditionKeys } from './news-edition-order.js';
import { storyThreadKey, romanianIncidentRecord, romanianLocalIncidentRecord, romanianIncidentThreadKey, printedLocalIncidentPlace } from './story-grouping.js';
const contextKey = (context, day) => JSON.stringify([context.language, context.cityId, context.neighborhood ?? null, context.cityConfirmed === true, context.geographicHome === true, context.city?.countryCode ?? context.countryCode ?? null, context.city?.timezone ?? 'UTC', context.filter, context.period ?? 'recent', context.sourceScope ?? 'edition', context.selection ?? 'browse', day?.date ?? null]);
const MAX_PAGE_BYTES = NEWS_MAX_RESPONSE_BYTES;
async function jsonBody(response, signal, limit = MAX_PAGE_BYTES) {
    if (!(response.headers.get('content-type') ?? '').toLowerCase().includes('application/json'))
        throw Error('NEWS_PAGE_INVALID');
    const length = response.headers.get('content-length');
    if (length !== null && (!/^\d+$/u.test(length) || Number(length) > limit))
        throw Error('NEWS_PAGE_INVALID');
    const reader = response.body?.getReader();
    if (!reader)
        throw Error('NEWS_PAGE_INVALID');
    const chunks = [];
    let size = 0;
    const cancel = () => { void reader.cancel().catch(() => undefined); };
    signal.addEventListener('abort', cancel, { once: true });
    try {
        for (;;) {
            signal.throwIfAborted();
            const entry = await reader.read();
            if (entry.done)
                break;
            size += entry.value.byteLength;
            if (size > limit) {
                await reader.cancel();
                throw Error('NEWS_PAGE_INVALID');
            }
            chunks.push(entry.value);
        }
        signal.throwIfAborted();
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.byteLength;
        }
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    }
    finally {
        signal.removeEventListener('abort', cancel);
        reader.releaseLock();
    }
}
export async function fetchNewsroomReadings(locale, signal, fetcher = fetch) {
    const query = new URLSearchParams({ view: 'readings', lang: locale });
    const response = await fetcher('/api/news-page?' + query.toString(), { method: 'GET', credentials: 'omit', redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json' }, signal });
    if (!response.ok) {
        await response.body?.cancel();
        throw Error('NEWSROOM_UNAVAILABLE');
    }
    const catalog = parseNewsroomReadings(await jsonBody(response, signal, NEWSROOM_MAX_BYTES), locale);
    if (!catalog)
        throw Error('NEWSROOM_INVALID');
    return catalog;
}
function itemIdentity(item) {
    return item.kind === 'global' ? [item.card.id, item.card.identity, item.card.sourceUrl] : [item.card.id, item.card.sourceUrl, item.card.sourceUrl];
}
/** Reading memory is bounded like one corpus; aliases cannot grow without limit across refreshes. */
export const NEWS_READING_MAX_ITEMS = 5000;
export const NEWS_READING_MAX_KEYS = NEWS_READING_MAX_ITEMS * 8;
export const NEWS_REFRESH_MAX_PAGES = 3;
function originals(item) {
    const primary = item.kind === 'global' ? { kind: 'global', card: item.card } : { kind: 'local', card: item.card };
    return [primary, ...(item.story?.related ?? [])];
}
function completeIncidentThread(original) {
    if (original.kind === 'global')
        return romanianIncidentThreadKey(romanianIncidentRecord(original.card));
    const article = original.card.news;
    return original.card.kind === 'local-news' && article !== undefined && printedLocalIncidentPlace(article.title, article.geoAnchors)
        ? romanianIncidentThreadKey(romanianLocalIncidentRecord(article)) : null;
}
function originalReadingKeys(original) {
    const [id, identity, url] = itemIdentity(original), keys = ['id:' + id, 'identity:' + identity, 'url:' + url];
    // A singleton has no API story summary. Complete local and global identities
    // retain the same conservative event alias across publisher changes.
    const thread = original.kind === 'global' ? storyThreadKey(original.card) : completeIncidentThread(original);
    if (thread !== null)
        keys.push('thread:' + thread);
    return keys;
}
function readingKeys(item) {
    const keys = ['item:' + item.key], sources = originals(item), complete = sources.map(completeIncidentThread);
    if (item.story)
        keys.push('story:' + item.story.key);
    const incidents = [...new Set(complete.filter((thread) => thread !== null))], incident = incidents.length === 1 ? incidents[0] : null;
    const partialAliases = [];
    for (const [index, original] of sources.entries()) {
        const aliases = originalReadingKeys(original);
        keys.push(...aliases);
        if (incident !== null && complete[index] === null)
            partialAliases.push(...aliases);
    }
    if (incident !== null && complete[0] === null)
        partialAliases.push('item:' + item.key);
    return { aliases: keys, incident, partialAliases };
}
const incidentBound = (alias) => 'incident-bound:' + alias;
const incidentBinding = (incident, alias) => 'incident-binding:' + JSON.stringify([incident, alias]);
function eligibleReadingAlias(seen, reading, alias) {
    return seen.has(alias) && (reading.incident === null || !seen.has(incidentBound(alias))
        || seen.has(incidentBinding(reading.incident, alias)));
}
function knownReadingKeys(seen, reading) {
    return reading.aliases.some(alias => eligibleReadingAlias(seen, reading, alias));
}
function retainReadingKeys(seen, reading) {
    for (const alias of reading.aliases)
        seen.add(alias);
    // A missing detail may resolve differently in another edition. Its known URL,
    // ID or headline cannot carry reading memory into another explicit incident.
    // Retain one owner per partial alias; later retargets cannot grow a relation set.
    if (reading.incident !== null)
        for (const alias of reading.partialAliases)
            if (!seen.has(incidentBound(alias))) {
                seen.add(incidentBound(alias));
                seen.add(incidentBinding(reading.incident, alias));
            }
}
const NO_READING_UPDATES = Object.freeze([]);
function originalIdentity(source) {
    return source.kind === 'global' ? source.card.identity : source.card.sourceUrl;
}
/** Dates, check hashes and alternate URLs alone do not add publisher information. */
function originalInformation(source) {
    const card = source.card;
    return source.kind === 'global'
        ? JSON.stringify([card.publisher, card.title, source.card.summary ?? null, source.card.byline ?? null, source.card.licenseUrl ?? null])
        : JSON.stringify([card.publisher, card.title, source.card.news?.summary ?? source.card.text, source.card.news?.byline ?? null, source.card.news?.licenseUrl ?? null]);
}
/** Use only explicit event anchors already recognized by grouping. The wrapper's
 * publication window and a penalty's excerpt are not a different incident. */
function explicitReadingIncident(source) {
    const thread = source.kind === 'global' ? storyThreadKey(source.card) : completeIncidentThread(source);
    if (thread === null)
        return null;
    const wrapped = JSON.parse(thread);
    if (!Array.isArray(wrapped))
        return null;
    const anchor = wrapped[1] === 'window' && typeof wrapped[2] === 'string' ? JSON.parse(wrapped[2]) : wrapped;
    if (!Array.isArray(anchor))
        return null;
    if (anchor[1] === 'ro-explicit-incident')
        return JSON.stringify(anchor);
    if (anchor[1] === 'reported-penalty')
        return JSON.stringify(anchor.slice(0, -1));
    return null;
}
function readingOwner(owners, seen, reading) {
    let owner = null;
    for (const alias of reading.aliases) {
        if (!eligibleReadingAlias(seen, reading, alias))
            continue;
        const found = owners.get(alias);
        if (found === undefined || found === null)
            return null;
        if (owner !== null && found !== owner)
            return null;
        owner = found;
    }
    if (owner === null)
        return null;
    // A partial original reused for a different explicit incident cannot enrich
    // either owner merely because the new group also has a complete headline.
    for (const alias of reading.aliases)
        if (owners.has(alias) && owners.get(alias) !== owner)
            return null;
    return owner;
}
function retainReadingOwner(owners, seen, reading, owner) {
    for (const alias of reading.aliases) {
        const prior = owners.get(alias);
        // A new explicit incident may legitimately retain the same partial original.
        // Mark that ownership ambiguous without changing the existing dedup binding.
        if (owner !== null && prior !== undefined && prior !== owner) {
            owners.set(alias, null);
            continue;
        }
        if (!owners.has(alias) && eligibleReadingAlias(seen, reading, alias))
            owners.set(alias, owner);
    }
}
/** Commit displayed originals and separately checked updates to reading memory.
 * A validated buffered original remains edition-local until it is emitted. */
function acceptReadingEntry(draft, entry) {
    const { item, edition } = entry, { seen, owners, novelty, updates, currentSources } = draft;
    let updateUnits = draft.updateUnits;
    const reading = readingKeys(item), known = knownReadingKeys(seen, reading), owner = known ? readingOwner(owners, seen, reading) : item.key;
    if (!known)
        draft.additions.push(entry);
    let currentInformation = true;
    if (owner !== null) {
        const priorNovelty = novelty.get(owner), signatures = new Map(priorNovelty?.signatures), information = new Set([...signatures.values()].map(value => value.signature)), changes = [];
        const sources = originals(item), sourceTotal = item.story?.sourceTotal ?? 1;
        const incidents = [...new Set(sources.map(explicitReadingIncident).filter((incident) => incident !== null))];
        // A stable original URL can be repurposed to a separately printed event.
        // Preserve legacy prefix suppression, but never attach it to this owner.
        if (priorNovelty !== undefined && (incidents.length > 1 || priorNovelty.incident !== null && incidents.some(incident => incident !== priorNovelty.incident)))
            currentInformation = false;
        for (const source of sources) {
            if (!currentInformation)
                break;
            const identity = originalIdentity(source), signature = originalInformation(source), previous = signatures.get(identity);
            const checkedAt = Date.parse(source.kind === 'global' ? source.card.observedAt : source.card.checkedAt);
            // A newer edition can still contain an older source snapshot. It must
            // not undo a newer checked correction, nor teach aliases from that copy.
            if (previous !== undefined && previous.signature !== signature && checkedAt <= previous.checkedAt) {
                currentInformation = false;
                break;
            }
            // Same publisher/content at an alternate URL is learned for future
            // association, without pretending it is another substantive report.
            if (priorNovelty !== undefined && previous?.signature !== signature && (previous !== undefined || !information.has(signature)))
                changes.push(source);
            if (previous === undefined || checkedAt >= previous.checkedAt)
                signatures.set(identity, Object.freeze({ signature, checkedAt }));
            information.add(signature);
        }
        if (currentInformation) {
            const sourceCountIncreased = priorNovelty !== undefined && sourceTotal > priorNovelty.sourceTotal;
            if (known && (changes.length > 0 || sourceCountIncreased)) {
                const update = Object.freeze({ item, edition, changes: Object.freeze(changes), sourceCountIncreased });
                updates.set(owner, Object.freeze([...(updates.get(owner) ?? NO_READING_UPDATES), update]));
                // Shared reading budget: a change costs one record plus each retained
                // preview original. No hidden unbounded history sits behind the cards.
                updateUnits += 1 + sources.length;
            }
            novelty.set(owner, Object.freeze({ signatures, sourceTotal: Math.max(priorNovelty?.sourceTotal ?? 0, sourceTotal), incident: priorNovelty?.incident ?? (incidents.length === 1 ? incidents[0] : null) }));
            const priorSources = currentSources.get(owner);
            if (priorSources === undefined || Date.parse(edition.generatedAt) >= Date.parse(priorSources.edition.generatedAt)) {
                currentSources.set(owner, Object.freeze({ item, edition }));
            }
        }
    }
    if (currentInformation) {
        retainReadingKeys(seen, reading);
        retainReadingOwner(owners, seen, reading, owner);
    }
    draft.updateUnits = updateUnits;
    return !known;
}
const entryCategory = (entry) => newsPresentationCategory(entry.item, entry.edition.filter) ?? 'other';
function compareReadingHeads(a, b) {
    const left = a.item.nf, right = b.item.nf;
    // Page 5 validation requires the shared descriptor; there is no invented runtime score.
    if (left === undefined || right === undefined)
        throw Error('NEWS_PAGE_INVALID');
    const first = a.item.story?.key ?? a.item.key, second = b.item.story?.key ?? b.item.key;
    return compareNewsOrderPriority(left, right) || compareNewsOrderStable(left, right) || (first < second ? -1 : first > second ? 1 : 0);
}
/** Recompose only a not-yet-displayed tail. Unscanned categories are never guessed empty. */
function emitReadingRounds(draft, queued, rounds, unscanned, baseLength, recompose, visibleTail) {
    const buckets = new Map(), aliases = new Map();
    const positions = new Map(), consumed = new Set();
    for (const [index, entry] of queued.entries()) {
        const category = entryCategory(entry), bucket = buckets.get(category) ?? { entries: [], index: 0 };
        bucket.entries.push(entry);
        buckets.set(category, bucket);
        aliases.set(entry, readingKeys(entry.item));
        positions.set(entry, index);
    }
    // Only category heads are reconsidered. Every queued alias is parsed once,
    // and a consumed entry advances one queue rather than rescanning the corpus.
    for (;;) {
        const heads = new Map();
        for (const [category, bucket] of buckets) {
            while (bucket.index < bucket.entries.length) {
                const entry = bucket.entries[bucket.index], reading = aliases.get(entry);
                if (!knownReadingKeys(draft.seen, reading)) {
                    heads.set(category, entry);
                    break;
                }
                bucket.index++;
                consumed.add(entry);
                acceptReadingEntry(draft, entry);
            }
        }
        const possible = new Set([...heads.keys(), ...[...unscanned].filter(([, count]) => count > 0).map(([category]) => category)]);
        let round = rounds.at(-1);
        if (round && !round.complete) {
            const used = new Set(round.categories);
            if ([...possible].every(category => used.has(category)))
                round.complete = true;
        }
        if (heads.size === 0)
            break;
        if (!round || round.complete) {
            const at = baseLength + draft.additions.length;
            round = { start: at, end: at, categories: [], complete: false };
            rounds.push(round);
        }
        const used = new Set(round.categories), available = [...possible].filter(category => !used.has(category));
        if (recompose && available.some(category => !heads.has(category)))
            break;
        let candidates = available.flatMap(category => { const head = heads.get(category); return head ? [head] : []; });
        if (recompose && used.size === 0 && candidates.length > 1) {
            const previous = round.start === baseLength && draft.additions.length === 0 ? visibleTail ?? rounds.at(-2)?.categories.at(-1) : rounds.at(-2)?.categories.at(-1);
            candidates = candidates.filter(entry => entryCategory(entry) !== previous);
        }
        const entry = recompose ? candidates.sort(compareReadingHeads)[0]
            : [...heads.values()].sort((a, b) => positions.get(a) - positions.get(b))[0];
        if (entry === undefined)
            break;
        const category = entryCategory(entry);
        if (used.has(category))
            throw Error('NEWS_PAGE_INVALID');
        buckets.get(category).index++;
        consumed.add(entry);
        if (acceptReadingEntry(draft, entry)) {
            round.categories.push(category);
            round.end = baseLength + draft.additions.length;
        }
    }
    const pending = queued.filter(entry => !consumed.has(entry));
    queued.splice(0, queued.length, ...pending);
}
function completeIdentityKeys(item) {
    if (item.story && !item.story.citationKeys && item.story.sourceTotal > 1 + item.story.related.length)
        return null;
    const identity = newsSelectionIdentity(item);
    return identity ? finiteEditionKeys(identity) : null;
}
/** Follow the server's rounds across scopes and pages, including when earlier
 * cards of a fresh edition are already visible in the retained reading. */
function emitGeographicReading(draft, queued, rounds, baseLength, exhausted, boundaries) {
    for (const entry of queued) {
        const boundary = boundaries.get(entry.item.key);
        if (!boundary)
            throw Error('NEWS_PAGE_INVALID');
        let round = rounds.at(-1);
        if (round && boundary.starts)
            round.complete = true;
        if (acceptReadingEntry(draft, entry)) {
            const category = entryCategory(entry), index = baseLength + draft.additions.length - 1;
            // A category filter can project two differently classified primaries onto the same label.
            if (!round || round.complete || round.categories.includes(category)) {
                if (round)
                    round.complete = true;
                round = { start: index, end: index, categories: [], complete: false };
                rounds.push(round);
            }
            round.categories.push(category);
            round.end = index + 1;
        }
        if (round && boundary.ends)
            round.complete = true;
    }
    queued.length = 0;
    const final = rounds.at(-1);
    if (exhausted && final)
        final.complete = true;
}
/** Replan complete rounds from this verified response against the last actual displayed event.
 * Keep fragments that straddle a signed page boundary in their original order and round. */
function emitRenewedGeographicReading(draft, queued, rounds, baseLength, exhausted, boundaries, tail) {
    const first = queued.findIndex(entry => boundaries.get(entry.item.key)?.starts === true);
    let end = queued.length;
    while (end > 0 && !boundaries.get(queued[end - 1].item.key)?.ends)
        end--;
    if (first < 0 || first >= end) {
        emitGeographicReading(draft, queued, rounds, baseLength, exhausted, boundaries);
        return;
    }
    const leading = queued.slice(0, first), window = queued.slice(first, end), trailing = queued.slice(end);
    emitGeographicReading(draft, leading, rounds, baseLength, false, boundaries);
    const previous = completeIdentityKeys(draft.additions.at(-1)?.item ?? tail);
    const slots = window.flatMap(entry => {
        const slot = boundaries.get(entry.item.key), keys = completeIdentityKeys(entry.item);
        return slot && keys ? [{ item: entry, scope: slot.scope, round: slot.round, keys }] : [];
    });
    if (previous && slots.length === window.length) {
        const unseen = slots.filter(({ item: entry }) => {
            if (!knownReadingKeys(draft.seen, readingKeys(entry.item)))
                return true;
            acceptReadingEntry(draft, entry);
            return false;
        });
        const planned = planGeographicSlots(unseen, new Set(previous));
        for (const [index, slot] of planned.entries())
            boundaries.set(slot.item.item.key, { round: slot.round, scope: slot.scope,
                starts: planned[index - 1]?.round !== slot.round, ends: planned[index + 1]?.round !== slot.round });
        emitGeographicReading(draft, planned.map(slot => slot.item), rounds, baseLength, false, boundaries);
    }
    else
        emitGeographicReading(draft, window, rounds, baseLength, false, boundaries);
    emitGeographicReading(draft, trailing, rounds, baseLength, exhausted, boundaries);
    queued.length = 0;
}
/** Finite NF keeps every displayed identity reserved across refresh and recovery. */
function emitFiniteReading(draft, queued, rounds, previous, geographicHome) {
    const entries = new Map(queued.map(entry => [entry.item, entry]));
    const compare = (a, b) => {
        if (a.nf === undefined || b.nf === undefined)
            throw Error('NEWS_PAGE_INVALID');
        return compareNewsOrderPriority(a.nf, b.nf);
    };
    const stable = (a, b) => {
        if (a.nf === undefined || b.nf === undefined)
            throw Error('NEWS_PAGE_INVALID');
        const left = a.story?.key ?? a.key, right = b.story?.key ?? b.key;
        return compareNewsOrderStable(a.nf, b.nf) || (left < right ? -1 : left > right ? 1 : 0);
    };
    // A retained card can gain additional cited originals after it was first displayed.
    // Reserve those identities as well, even after the current edition loses the group.
    const updatedKeys = new Set();
    for (const item of previous) {
        const current = draft.currentSources.get(item.key), updates = draft.updates.get(item.key) ?? NO_READING_UPDATES;
        for (const entry of current ? [...updates, current] : updates) {
            if (entry.item === item)
                continue;
            const identity = newsSelectionIdentity(entry.item);
            if (identity)
                for (const key of finiteEditionKeys(identity))
                    updatedKeys.add(key);
        }
    }
    const eligible = queued.map(entry => entry.item).filter(item => {
        const identity = newsSelectionIdentity(item);
        return identity !== null && !finiteEditionKeys(identity).some(key => updatedKeys.has(key));
    });
    const selected = selectFiniteNewsEdition(eligible, {
        identity: item => newsSelectionIdentity(item), comparePriority: compare, compareStable: stable,
    }, previous);
    // The finite selection reserves identities globally; present its accepted entries in Home's geographic order.
    const accepted = new Set(selected);
    const visible = geographicHome ? queued.map(entry => entry.item).filter(item => accepted.has(item)) : selected;
    for (const item of visible) {
        const entry = entries.get(item);
        if (entry === undefined)
            throw Error('NEWS_PAGE_INVALID');
        acceptReadingEntry(draft, entry);
    }
    // A conflicting candidate cannot become eligible without a new reading context.
    queued.splice(0);
    const items = [...previous, ...draft.additions.map(entry => entry.item)];
    rounds.splice(0, rounds.length, ...(items.length ? [{ start: 0, end: items.length, categories: items.map(item => item.category ?? 'other'), complete: true }] : []));
}
/** Fresh editions are validated independently; an explicit refresh preserves the reading prefix. */
export class NewsContinuation {
    fetcher;
    clock;
    changed;
    context = null;
    key = '';
    generation = 0;
    dayWindow = null;
    page = null;
    activePage = null;
    activeItems = [];
    items = [];
    unseen = [];
    rounds = [];
    readingId = 0;
    visibleTailCategory = null;
    seen = new Set();
    owners = new Map();
    novelty = new Map();
    updates = new Map();
    currentSources = new Map();
    updateUnits = 0;
    itemEditions = new Map();
    usedCursors = new Set();
    retainedCount = 0;
    manualContinuation = false;
    limitReached = false;
    freshStart = false;
    expandedDailyReading = false;
    supportsDailyOrder = true;
    dailyStartCursor = null;
    languageReplay = null;
    restoredDepth = null;
    loading = false;
    error = null;
    controller = null;
    pending = null;
    constructor(fetcher = fetch, clock = Date.now, changed = () => { }) {
        this.fetcher = fetcher;
        this.clock = clock;
        this.changed = changed;
    }
    dayChanged(at) {
        return this.dayWindow !== null && (at < Date.parse(this.dayWindow.start) || at >= Date.parse(this.dayWindow.end));
    }
    view() {
        // A prior calendar day's reading is never exposed as Today's edition, even before a new fetch starts.
        if (this.dayChanged(this.clock()))
            return Object.freeze({ page: null, items: Object.freeze([]), loading: false, error: null, initialized: false, activeReceivedCount: 0, retainedCount: 0, queuedCount: 0, readingId: this.readingId, rounds: Object.freeze([]), newsExhausted: false, manualContinuation: false, limitReached: false, canContinue: false, canExpand: false });
        const expired = this.error === 'expired' || this.activePage !== null && Date.parse(this.activePage.expiresAt) <= this.clock();
        // Localized fields can change the byte boundary of a transport page. Reveal
        // only the previously read prefix until the next deliberate continuation.
        const depth = this.restoredDepth;
        const items = depth === null ? this.items : Object.freeze(this.items.slice(0, depth));
        const rounds = depth === null ? this.rounds : Object.freeze(this.rounds.filter(round => round.start < depth).map(round => round.end <= depth ? round :
            Object.freeze({ ...round, end: depth, complete: false, categories: Object.freeze(round.categories.slice(0, depth - round.start)) })));
        return Object.freeze({ page: this.page, items, loading: this.loading,
            error: this.error ?? (expired ? 'expired' : null),
            initialized: this.context !== null, activeReceivedCount: this.activeItems.length, retainedCount: this.retainedCount, queuedCount: this.unseen.length + this.items.length - items.length, readingId: this.readingId, rounds,
            newsExhausted: depth === null && !expired && this.error === null && this.activePage !== null && this.activePage.nextCursor === null && this.unseen.length === 0,
            manualContinuation: this.manualContinuation, limitReached: this.limitReached && (depth === null || expired),
            canExpand: !this.expandedDailyReading && !this.loading && !this.limitReached && (this.error === null || this.error === 'expired')
                && this.context?.geographicHome === true && this.context.filter === 'all' && this.activePage?.selection === 'nf'
                && this.activePage.nextCursor === null && this.items.length > 0,
            canContinue: this.context !== null && (depth !== null && !expired || !this.limitReached && (expired || this.unseen.length > 0 || this.activePage?.nextCursor !== null)) });
    }
    /** The browser reports the actual mixed-feed frontier, including knowledge cards. */
    setVisibleTailCategory(category) {
        if (category !== null && (this.page === null || !Object.hasOwn(this.page.counts, category)))
            throw Error('NEWS_READING_CATEGORY_INVALID');
        this.visibleTailCategory = category;
    }
    /** The original validated edition context, never the latest edition's source cursor context. */
    editionFor(key) { return this.itemEditions.get(key) ?? null; }
    /** Only meaningful checked changes; each keeps its own edition and source times. */
    updatesFor(key) { return this.updates.get(key) ?? NO_READING_UPDATES; }
    /** Fresh source access is independent of a change's historical receipt and notice. */
    currentSourcesFor(key) { return this.currentSources.get(key) ?? null; }
    targetForLanguageChange(context, day) {
        if (!this.context || context.sourceScope !== 'all' || (context.selection !== 'nf' && context.selection !== 'browse') || this.context.language === context.language
            || contextKey({ ...context, language: this.context.language }, day) !== this.key)
            return null;
        if (this.languageReplay)
            return this.languageReplay;
        const first = this.items[0], opening = first && this.itemEditions.get(first.key), browse = this.page;
        if (!opening || !browse || browse.selection === 'nf' || this.retainedCount > 0
            || opening.epoch !== browse.epoch || opening.revision !== browse.revision)
            return null;
        if (context.selection === 'nf' ? (!this.expandedDailyReading || opening.selection !== 'nf') : (this.expandedDailyReading || opening.selection === 'nf'))
            return null;
        const visible = this.restoredDepth === null ? this.items : this.items.slice(0, this.restoredDepth);
        return { epoch: opening.epoch, revision: opening.revision, total: browse.total, articleTotal: browse.articleTotal,
            keys: visible.map(item => item.key), pageBudget: 2 + this.usedCursors.size };
    }
    start(context, restart = false) {
        if (context.geographicHome !== undefined && typeof context.geographicHome !== 'boolean' || context.geographicHome === true && !geographicHomeAvailable(context.filter, context.cityId, context.city?.countryCode ?? context.countryCode, true)
            || context.neighborhood !== undefined && (context.cityConfirmed !== true || context.geographicHome !== true || !validNewsNeighborhood(context.neighborhood))
            || context.cityConfirmed !== undefined && typeof context.cityConfirmed !== 'boolean' || context.cityConfirmed === true && (context.cityId === null || context.city === undefined)
            || context.countryCode !== undefined && context.countryCode !== null && !validNewsCountryCode(context.countryCode)
            || context.city !== undefined && (!validCity(context.city) || context.city.id !== context.cityId
                || context.countryCode !== undefined && context.countryCode !== null && context.countryCode !== context.city.countryCode))
            return Promise.reject(Error('NEWS_CONTEXT_INVALID'));
        if (context.city && context.neighborhood !== undefined && !validNewsNeighborhood(context.neighborhood, context.city)) {
            const { neighborhood: _parentLabel, ...cityEdition } = context;
            context = cityEdition;
        }
        const day = context.period === 'today' ? currentNewsDayWindow(this.clock(), context.city?.timezone ?? 'UTC', this.dayWindow) : null;
        const rollover = this.dayWindow !== null && day !== null && this.dayWindow.date !== day.date;
        const key = contextKey(context, day), same = this.key === key && this.context !== null;
        if (same && !restart)
            return this.pending ?? Promise.resolve();
        const replay = !restart && !same ? this.targetForLanguageChange(context, day) : null;
        this.languageReplay = replay;
        this.restoredDepth = null;
        this.dailyStartCursor = null;
        this.controller?.abort();
        this.generation++;
        this.context = Object.freeze({ ...context, sourceScope: context.sourceScope ?? 'edition', selection: context.selection ?? 'browse' });
        this.key = key;
        this.dayWindow = day;
        if (!same) {
            this.expandedDailyReading = false;
            this.page = null;
            this.items = Object.freeze([]);
            this.rounds = Object.freeze([]);
            if (!replay)
                this.readingId++;
            this.visibleTailCategory = null;
            this.seen.clear();
            this.itemEditions.clear();
            this.owners.clear();
            this.novelty.clear();
            this.updates.clear();
            this.currentSources.clear();
            this.updateUnits = 0;
            this.limitReached = false;
        }
        this.retainedCount = same ? this.items.length : 0;
        this.activePage = null;
        this.activeItems = Object.freeze([]);
        this.unseen = Object.freeze([]);
        this.usedCursors.clear();
        this.freshStart = restart || rollover;
        this.loading = false;
        this.error = null;
        this.pending = null;
        this.manualContinuation = false;
        return this.next();
    }
    /** Continue the daily opening in the full collection, retaining its event aliases,
     * original source receipts, reading ID and closed rounds. The next request starts
     * a new browse cursor chain; an NF cursor must never enter that chain. */
    expandDailyReading() {
        if (!this.view().canExpand)
            return this.pending ?? Promise.resolve();
        this.expandedDailyReading = true;
        this.activePage = null;
        this.activeItems = Object.freeze([]);
        this.usedCursors.clear();
        return this.next(true);
    }
    /** An explicit NF refresh replaces the finite edition only after a complete valid response. */
    refreshFiniteEdition() {
        const context = this.context;
        if (context === null || context.selection !== 'nf' || this.expandedDailyReading)
            return Promise.resolve();
        this.controller?.abort();
        const generation = ++this.generation, key = this.key;
        const staged = new NewsContinuation(this.fetcher, this.clock);
        this.loading = true;
        this.error = null;
        this.manualContinuation = false;
        // The staged reader uses the same timeout, transport bounds and closed NF page contract.
        const loading = staged.start(context, true);
        this.controller = staged.controller;
        const job = (async () => {
            try {
                await loading;
                if (generation !== this.generation || key !== this.key)
                    return;
                const value = staged.view(), page = value.page;
                if (value.error !== null || page === null || page.selection !== 'nf' || page.nextCursor !== null
                    || page.items.length !== page.total || page.total > Object.keys(page.counts).length
                    || value.queuedCount !== 0 || !value.newsExhausted) {
                    this.error = value.error ?? 'invalid';
                    return;
                }
                // Move the validated edition as one unit. No changed event exposes a half-replaced prefix.
                this.context = staged.context;
                this.key = staged.key;
                this.dayWindow = staged.dayWindow;
                this.dailyStartCursor = staged.dailyStartCursor;
                this.page = staged.page;
                this.activePage = staged.activePage;
                this.activeItems = staged.activeItems;
                this.items = staged.items;
                this.unseen = staged.unseen;
                this.rounds = staged.rounds;
                this.readingId++;
                this.visibleTailCategory = null;
                this.seen = staged.seen;
                this.itemEditions = staged.itemEditions;
                this.owners = staged.owners;
                this.novelty = staged.novelty;
                this.updates = staged.updates;
                this.currentSources = staged.currentSources;
                this.updateUnits = staged.updateUnits;
                this.usedCursors = staged.usedCursors;
                this.retainedCount = 0;
                this.limitReached = staged.limitReached;
                this.freshStart = false;
                this.error = null;
            }
            catch {
                if (generation === this.generation && key === this.key)
                    this.error = 'unavailable';
            }
            finally {
                if (generation === this.generation) {
                    this.loading = false;
                    this.pending = null;
                    this.controller = null;
                    this.changed();
                }
            }
        })();
        this.pending = job;
        this.changed();
        return job;
    }
    /** Only the explicit reading-limit action discards same-context reading memory. */
    reset() {
        const context = this.context;
        if (context === null)
            return Promise.resolve();
        this.key = '';
        return this.start(context, true);
    }
    async next(recoverExpired = false) {
        // Midnight changes the context, not merely the cursor; reset all previous-day aliases and evidence.
        if (this.context !== null && this.dayChanged(this.clock()))
            return this.start(this.context, true);
        if (this.loading)
            return this.pending ?? Promise.resolve();
        if (!this.context)
            return;
        const expired = this.error === 'expired' || this.activePage !== null && Date.parse(this.activePage.expiresAt) <= this.clock();
        if (this.restoredDepth !== null && !expired) {
            this.restoredDepth = null;
            this.changed();
            return;
        }
        if (this.limitReached)
            return;
        if (expired && !recoverExpired) {
            this.error = 'expired';
            this.changed();
            return;
        }
        if (!expired && this.activePage?.nextCursor === null)
            return;
        const generation = this.generation;
        const requested = this.context;
        const controller = new AbortController();
        this.controller = controller;
        this.loading = true;
        this.error = null;
        this.manualContinuation = false;
        let recovered = false;
        const recover = () => {
            if (!recoverExpired || recovered || generation !== this.generation)
                return false;
            recovered = true;
            this.dailyStartCursor = null;
            this.retainedCount = this.items.length;
            this.activePage = null;
            this.activeItems = Object.freeze([]);
            this.unseen = Object.freeze([]);
            this.usedCursors.clear();
            this.freshStart = true;
            return true;
        };
        if (expired)
            recover();
        // One bounded action, even when its first pages contain only previously shown reports.
        const timeout = setTimeout(() => controller.abort(), 12_000);
        const job = (async () => {
            try {
                // A language switch may revisit only the pages that the reader already
                // requested. The same timeout and cancellation generation span the replay.
                const maxPages = this.languageReplay?.pageBudget ?? NEWS_REFRESH_MAX_PAGES;
                for (let scanned = 0; scanned < maxPages; scanned++) {
                    const context = this.expandedDailyReading ? { ...requested, selection: 'browse' } : requested;
                    if (this.activePage && Date.parse(this.activePage.expiresAt) <= this.clock() && !recover()) {
                        this.error = 'expired';
                        this.manualContinuation = true;
                        return;
                    }
                    const afterDaily = this.expandedDailyReading && this.supportsDailyOrder;
                    const startingCursor = afterDaily && !this.activePage ? this.dailyStartCursor : null;
                    const cursor = this.activePage?.nextCursor ?? startingCursor;
                    if (cursor !== null && this.usedCursors.has(cursor))
                        throw Error('NEWS_PAGE_INVALID');
                    const query = new URLSearchParams({ lang: context.language, category: context.filter, period: context.period ?? 'recent', sourceScope: context.sourceScope ?? 'edition' });
                    query.set('readingFields', '1');
                    if (context.selection === 'nf')
                        query.set('selection', 'nf');
                    if (afterDaily)
                        query.set('afterDaily', '1');
                    if (context.neighborhood !== undefined)
                        query.set('neighborhood', context.neighborhood);
                    if (context.cityConfirmed === true)
                        query.set('cityConfirmed', '1');
                    if (context.geographicHome === true)
                        query.set('geographicHome', '3');
                    if (context.cityId !== null)
                        query.set('city', context.cityId);
                    if (context.countryCode !== undefined && context.countryCode !== null)
                        query.set('country', context.countryCode);
                    if (cursor !== null)
                        query.set('cursor', cursor);
                    const fetcher = this.fetcher;
                    const response = await fetcher('/api/news-page?' + query.toString(), { method: 'GET', credentials: 'omit', cache: cursor === null && !this.freshStart ? 'default' : 'no-store',
                        headers: { Accept: 'application/json' }, signal: controller.signal });
                    if (generation !== this.generation) {
                        await response.body?.cancel();
                        return;
                    }
                    // A pre-upgrade API explicitly rejects the new query. Its ordinary browse chain remains readable.
                    if (response.status === 400 && afterDaily && cursor === null) {
                        const reason = await jsonBody(response, controller.signal, 256);
                        if (generation !== this.generation)
                            return;
                        if (typeof reason === 'object' && reason !== null && Object.keys(reason).length === 1 && 'error' in reason && reason.error === 'NEWS_PAGE_QUERY_INVALID') {
                            this.supportsDailyOrder = false;
                            continue;
                        }
                        throw Error('NEWS_PAGE_INVALID');
                    }
                    if (response.status === 400 && startingCursor !== null) {
                        await response.body?.cancel();
                        throw Error('NEWS_PAGE_INVALID');
                    }
                    if (response.status === 410 || response.status === 400 && cursor !== null) {
                        await response.body?.cancel();
                        if (generation !== this.generation)
                            return;
                        if (recover())
                            continue;
                        this.error = 'expired';
                        this.manualContinuation = true;
                        return;
                    }
                    if (!response.ok) {
                        await response.body?.cancel();
                        throw Error('NEWS_PAGE_UNAVAILABLE');
                    }
                    const value = await jsonBody(response, controller.signal);
                    if (generation !== this.generation)
                        return;
                    // An expired response is never accepted. At most one fresh cursor can be
                    // attempted within this same generation, timeout and three-request budget.
                    const validationNow = this.clock();
                    if (typeof value === 'object' && value !== null && 'expiresAt' in value && typeof value.expiresAt === 'string' && Date.parse(value.expiresAt) <= validationNow) {
                        if (recover())
                            continue;
                        this.error = 'expired';
                        this.manualContinuation = true;
                        return;
                    }
                    if (!validNewsPage(value, validationNow, context.city) || value.language !== context.language || value.cityId !== context.cityId || value.neighborhood !== context.neighborhood || (value.cityConfirmed === true) !== (context.cityConfirmed === true) || value.countryCode !== (context.city?.countryCode ?? context.countryCode ?? null) || value.filter !== context.filter || value.period !== (context.period ?? 'recent') || (value.sourceScope ?? 'edition') !== (context.sourceScope ?? 'edition') || (value.selection ?? 'browse') !== (context.selection ?? 'browse'))
                        throw Error('NEWS_PAGE_INVALID');
                    if ((value.afterDaily === true) !== afterDaily)
                        throw Error('NEWS_PAGE_INVALID');
                    const offeredCursor = response.headers.get('X-DLKT-After-Daily-Cursor');
                    if (offeredCursor !== null && (value.selection !== 'nf' || !context.geographicHome || !validNewsCursor(offeredCursor)))
                        throw Error('NEWS_PAGE_INVALID');
                    if (startingCursor !== null && (!this.page || value.epoch !== this.page.epoch || value.revision !== this.page.revision
                        || value.generatedAt !== this.page.generatedAt || value.startedAt !== this.page.startedAt))
                        throw Error('NEWS_PAGE_INVALID');
                    if (afterDaily && this.retainedCount === 0 && this.items.length) {
                        const opening = this.itemEditions.get(this.items[0].key);
                        if (opening?.selection === 'nf' && opening.epoch === value.epoch && opening.revision === value.revision) {
                            // The canonical opening can span a byte-limited page. Compare before accepting any new events.
                            const offset = this.activeItems.length;
                            if (value.total < opening.items.length || value.items.some((item, index) => offset + index < opening.items.length && item.key !== opening.items[offset + index].key))
                                throw Error('NEWS_PAGE_INVALID');
                        }
                    }
                    if (controller.signal.aborted)
                        throw Error('NEWS_PAGE_UNAVAILABLE');
                    if (this.dayWindow !== null && (value.day?.date !== this.dayWindow.date || value.day.timeZone !== this.dayWindow.timeZone || this.dayChanged(this.clock())))
                        throw Error('NEWS_PAGE_INVALID');
                    if (Date.parse(value.expiresAt) <= this.clock()) {
                        if (recover())
                            continue;
                        this.error = 'expired';
                        this.manualContinuation = true;
                        return;
                    }
                    const replay = this.languageReplay;
                    const sameReplayEdition = replay !== null && value.epoch === replay.epoch && value.revision === replay.revision;
                    if (replay && !sameReplayEdition) {
                        this.languageReplay = null;
                        this.readingId++;
                        // A newer first browse page cannot restore this opening's old position.
                        // Keep the freshly localized opening available for a new scroll gesture.
                        if (context.selection === 'browse' && this.page?.selection === 'nf') {
                            this.expandedDailyReading = false;
                            this.activePage = this.page;
                            this.activeItems = this.page.items;
                            return;
                        }
                        if (context.selection === 'browse' && this.page !== null) {
                            this.error = 'expired';
                            this.manualContinuation = true;
                            return;
                        }
                    }
                    const geographicHome = context.geographicHome === true;
                    const boundaries = new Map();
                    if (geographicHome) {
                        const positions = value.geographicPositions;
                        const needsPositions = value.filter !== 'all' && value.filteredTotal !== value.total;
                        if (needsPositions !== (positions !== undefined))
                            throw Error('NEWS_PAGE_INVALID');
                        const previous = this.activePage?.geographicPositions?.at(-1) ?? -1;
                        if (positions?.[0] !== undefined && positions[0] <= previous)
                            throw Error('NEWS_PAGE_INVALID');
                        if (!value.geographicPackages)
                            throw Error('NEWS_PAGE_INVALID');
                        const slots = Array.from(geographicPackageSlots(value.geographicPackages));
                        let previousRound = slots[positions ? previous : this.activeItems.length - 1]?.round;
                        for (const [index, item] of value.items.entries()) {
                            const position = positions?.[index] ?? this.activeItems.length + index;
                            const slot = slots[position];
                            if (!slot || slot.scope !== pageItemEventTier(item, context.city ?? null, value.countryCode, value.neighborhood))
                                throw Error('NEWS_PAGE_INVALID');
                            boundaries.set(item.key, { round: slot.round, scope: slot.scope, starts: slot.round !== previousRound, ends: slot.round !== slots[position + 1]?.round });
                            previousRound = slot.round;
                        }
                    }
                    const prior = this.activePage;
                    if (prior && (value.epoch !== prior.epoch || value.revision !== prior.revision || value.generatedAt !== prior.generatedAt || value.startedAt !== prior.startedAt
                        || value.period !== prior.period || value.neighborhood !== prior.neighborhood || value.coverage.neighborhood !== prior.coverage.neighborhood || (value.cityConfirmed === true) !== (prior.cityConfirmed === true) || (value.sourceScope ?? 'edition') !== (prior.sourceScope ?? 'edition') || (value.selection ?? 'browse') !== (prior.selection ?? 'browse') || JSON.stringify(value.day) !== JSON.stringify(prior.day)
                        || value.expiresAt !== prior.expiresAt || value.total !== prior.total || value.articleTotal !== prior.articleTotal || value.filteredTotal !== prior.filteredTotal || value.countryCode !== prior.countryCode
                        || JSON.stringify(value.geographicPackages) !== JSON.stringify(prior.geographicPackages)
                        || value.coverage.national !== prior.coverage.national || value.coverage.local !== prior.coverage.local || value.coverage.international !== prior.coverage.international
                        || Object.keys(prior.counts).some(key => value.counts[key] !== prior.counts[key] || (value.primaryCounts ?? value.counts)[key] !== (prior.primaryCounts ?? prior.counts)[key])))
                        throw Error('NEWS_PAGE_INVALID');
                    if (value.nextCursor !== null && (value.nextCursor === cursor || this.usedCursors.has(value.nextCursor) || value.items.length === 0))
                        throw Error('NEWS_PAGE_INVALID');
                    const ids = new Set(), identities = new Set(), urls = new Set(), keys = new Set(), stories = new Set();
                    const activeItems = Object.freeze([...this.activeItems, ...value.items]);
                    for (const item of activeItems) {
                        if (keys.has(item.key) || item.story && stories.has(item.story.key))
                            throw Error('NEWS_PAGE_INVALID');
                        keys.add(item.key);
                        if (item.story)
                            stories.add(item.story.key);
                        for (const original of originals(item)) {
                            const [id, identity, url] = itemIdentity(original);
                            if (ids.has(id) || identities.has(identity) || urls.has(url))
                                throw Error('NEWS_PAGE_INVALID');
                            ids.add(id);
                            identities.add(identity);
                            urls.add(url);
                        }
                    }
                    if (activeItems.length > value.filteredTotal || value.nextCursor === null && activeItems.length !== value.filteredTotal)
                        throw Error('NEWS_PAGE_INVALID');
                    if (value.nextCursor === null && value.filteredTotal === value.total && activeItems.reduce((sum, item) => sum + (item.story?.sourceTotal ?? 1), 0) !== value.articleTotal)
                        throw Error('NEWS_PAGE_INVALID');
                    // Stage aliases, ownership and updates together: invalid/late/over-budget
                    // pages cannot partially change the reading or its separately checked changes.
                    const draft = { seen: new Set(this.seen), owners: new Map(this.owners), novelty: new Map(this.novelty),
                        updates: new Map(this.updates), currentSources: new Map(this.currentSources), additions: [], updateUnits: this.updateUnits };
                    const queued = [...this.unseen], rounds = this.rounds.map(round => ({ ...round, categories: [...round.categories] }));
                    // Browsing stores only an envelope. A finite NF page has at most18 items and is shared
                    // by its source contexts so every source disclosure can validate the complete NF contract.
                    const edition = context.selection === 'nf' ? Object.freeze(value) : newsBrowseProjection(value, []);
                    for (const item of value.items) {
                        const entry = Object.freeze({ item, edition });
                        if ((!geographicHome || context.selection === 'nf') && knownReadingKeys(draft.seen, readingKeys(item)))
                            acceptReadingEntry(draft, entry);
                        else
                            queued.push(entry);
                    }
                    const unscanned = value.filter === 'all' ? new Map(Object.entries(value.primaryCounts ?? value.counts)) : new Map([[value.filter, value.filteredTotal]]);
                    for (const item of activeItems) {
                        const category = newsPresentationCategory(item, value.filter) ?? 'other';
                        unscanned.set(category, (unscanned.get(category) ?? 0) - 1);
                    }
                    if ([...unscanned.values()].some(count => count < 0))
                        throw Error('NEWS_PAGE_INVALID');
                    if (context.selection === 'nf')
                        emitFiniteReading(draft, queued, rounds, this.items, geographicHome);
                    else if (geographicHome) {
                        const tail = this.expandedDailyReading ? this.items.at(-1) : undefined, opening = tail && this.itemEditions.get(tail.key);
                        const renewed = this.retainedCount > 0 || opening?.selection === 'nf' && (opening.epoch !== value.epoch || opening.revision !== value.revision);
                        if (afterDaily && tail && renewed)
                            emitRenewedGeographicReading(draft, queued, rounds, this.items.length, value.nextCursor === null, boundaries, tail);
                        else
                            emitGeographicReading(draft, queued, rounds, this.items.length, value.nextCursor === null, boundaries);
                    }
                    else
                        emitReadingRounds(draft, queued, rounds, unscanned, this.items.length, this.retainedCount > 0, this.visibleTailCategory);
                    const reserved = new Set(draft.seen);
                    for (const entry of queued)
                        retainReadingKeys(reserved, readingKeys(entry.item));
                    // A matching prefix cannot authenticate a shorter same-edition collection.
                    // Keep the last validated page and cursor so an explicit retry can restore it.
                    if (sameReplayEdition && replay && context.selection === 'browse' && (value.total !== replay.total || value.articleTotal !== replay.articleTotal ||
                        value.nextCursor === null && this.items.length + draft.additions.length < replay.keys.length)) {
                        this.readingId++;
                        this.manualContinuation = true;
                        throw Error('NEWS_PAGE_INVALID');
                    }
                    if (this.items.length + draft.additions.length + queued.length + draft.updateUnits > NEWS_READING_MAX_ITEMS || reserved.size > NEWS_READING_MAX_KEYS) {
                        this.limitReached = true;
                        if (this.languageReplay) {
                            this.languageReplay = null;
                            this.readingId++;
                        }
                        return;
                    }
                    if (this.expandedDailyReading && this.page?.selection === 'nf' && (this.page.epoch !== value.epoch || this.page.revision !== value.revision)) {
                        this.retainedCount = this.items.length;
                    }
                    if (sameReplayEdition && replay && draft.additions.some(({ item }, index) => {
                        const expected = replay.keys[this.items.length + index];
                        return expected !== undefined && expected !== item.key;
                    })) {
                        this.languageReplay = null;
                        this.readingId++;
                        // A different opening can be read normally. A mismatched continuation
                        // must not be presented as the previously read sequence.
                        if (context.selection !== 'nf') {
                            this.manualContinuation = true;
                            if (requested.selection === 'browse')
                                throw Error('NEWS_PAGE_INVALID');
                            return;
                        }
                    }
                    for (const entry of draft.additions)
                        this.itemEditions.set(entry.item.key, entry.edition);
                    this.seen = draft.seen;
                    this.owners = draft.owners;
                    this.novelty = draft.novelty;
                    this.updates = draft.updates;
                    this.currentSources = draft.currentSources;
                    this.updateUnits = draft.updateUnits;
                    const additions = draft.additions.map(entry => entry.item);
                    this.items = Object.freeze([...this.items, ...additions]);
                    this.unseen = Object.freeze(queued);
                    this.rounds = Object.freeze(rounds.map(round => Object.freeze({ ...round, categories: Object.freeze(round.categories) })));
                    this.dailyStartCursor = offeredCursor;
                    this.activeItems = activeItems;
                    this.activePage = value;
                    this.page = value;
                    this.freshStart = false;
                    if (cursor !== null && startingCursor === null)
                        this.usedCursors.add(cursor);
                    this.limitReached = this.items.length + this.unseen.length + this.updateUnits >= NEWS_READING_MAX_ITEMS || reserved.size >= NEWS_READING_MAX_KEYS;
                    if (this.languageReplay) {
                        const target = this.languageReplay;
                        if (context.selection === 'nf' && this.items.length < target.keys.length) {
                            this.expandedDailyReading = true;
                            this.activePage = null;
                            this.activeItems = Object.freeze([]);
                            this.usedCursors.clear();
                            continue;
                        }
                        if (this.items.length < target.keys.length) {
                            if (!this.limitReached)
                                continue;
                            this.languageReplay = null;
                            this.readingId++;
                            return;
                        }
                        this.restoredDepth = this.items.length > target.keys.length ? target.keys.length : null;
                        this.languageReplay = null;
                    }
                    if (additions.length > 0 || value.nextCursor === null || this.limitReached) {
                        if (recovered && additions.length === 0)
                            this.manualContinuation = true;
                        return;
                    }
                    if (scanned + 1 === NEWS_REFRESH_MAX_PAGES)
                        this.manualContinuation = true;
                }
                this.manualContinuation = true;
            }
            catch (error) {
                if (generation === this.generation)
                    this.error = error instanceof Error && error.message === 'NEWS_PAGE_INVALID' ? 'invalid' : 'unavailable';
            }
            finally {
                clearTimeout(timeout);
                if (generation === this.generation) {
                    this.loading = false;
                    this.pending = null;
                    this.controller = null;
                    this.changed();
                }
            }
        })();
        this.pending = job;
        this.changed();
        return job;
    }
}
export class NewsStorySourcesError extends Error {
    code;
    constructor(code) {
        super(code);
        this.code = code;
        this.name = 'NewsStorySourcesError';
    }
}
/** Bounded anonymous transport; the caller additionally checks edition, story, offset and prior identities. */
export async function fetchNewsStorySources(cursor, signal, city, fetcher = fetch, clock = Date.now) {
    if (typeof cursor !== 'string' || cursor.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u.test(cursor) || signal.aborted)
        throw new NewsStorySourcesError('unavailable');
    const controller = new AbortController(), abort = () => controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, 12_000);
    try {
        const response = await fetcher('/api/news-page?' + new URLSearchParams({ sources: cursor }).toString(), { method: 'GET', credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' }, signal: controller.signal });
        if (response.status === 410) {
            await response.body?.cancel();
            throw new NewsStorySourcesError('expired');
        }
        if (!response.ok) {
            await response.body?.cancel();
            throw new NewsStorySourcesError('unavailable');
        }
        const value = await jsonBody(response, controller.signal);
        if (!validNewsStorySourcesPage(value, clock(), city) || value.nextCursor === cursor)
            throw new NewsStorySourcesError('unavailable');
        return value;
    }
    catch (error) {
        if (error instanceof NewsStorySourcesError)
            throw error;
        throw new NewsStorySourcesError('unavailable');
    }
    finally {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
    }
}
function readingSource(item, edition) {
    return edition && item.story ? eventReadingOriginal(item, edition.language, edition.countryCode) : item;
}
/** Convert views only; the server already fixed categories and sequence for the entire edition. */
export function continuationItems(items, now, edition) {
    return items.map(item => {
        const selected = readingSource(item, edition), presentation = newsPresentationCategory(item, edition?.filter);
        if (selected.kind === 'local')
            return { kind: 'local', card: selected.card, key: item.key, category: presentation,
                url: selected.card.sourceUrl, publisher: selected.card.publisher, publishedAt: selected.card.news.publishedAt, ...(item.story ? { story: item.story } : {}) };
        const card = selected.card, category = editorialCategory(card);
        const related = item.story ? [item, ...item.story.related].flatMap(source => source.kind === 'global' && source.card.id !== card.id ? [source.card] : []) : [];
        return { kind: 'global', key: item.key, category: presentation, url: card.sourceUrl, publisher: card.publisher, publishedAt: card.date, ...(item.story ? { story: item.story } : {}),
            view: { ...readingCard(card, now, related), reason: 'Original report in this checked news edition.', localMatch: false, grouping: item.story?.basis ?? 'single',
                storyKey: item.story?.key ?? 'article:' + card.identity, ...(category === null ? {} : { category }) } };
    });
}
