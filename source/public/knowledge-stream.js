import { selectKnowledgeCards, validateKnowledgeCatalog } from './knowledge.js';
/** Fixed interval retained for readers that use the original cadence. */
export const INLINE_KNOWLEDGE_INTERVAL = 12;
const NEWS_PER_KNOWLEDGE = INLINE_KNOWLEDGE_INTERVAL - 1;
const GENERAL_NEWS_GAPS = [7, 9, 11];
/** Local-only reading history; no device identifier, account token or network request. */
export const KNOWLEDGE_SEEN_KEY = 'dlkt-info-knowledge-seen-v1';
const KNOWLEDGE_ID = /^[a-z][a-z0-9-]{2,79}$/u;
export function readKnowledgeSeen(storage = () => localStorage) {
    try {
        const raw = storage().getItem(KNOWLEDGE_SEEN_KEY);
        if (raw === null || raw.length > 450_000)
            return new Set();
        const value = JSON.parse(raw);
        if (!Array.isArray(value) || value.length > 5000 || value.some(id => typeof id !== 'string' || !KNOWLEDGE_ID.test(id)))
            return new Set();
        return new Set(value);
    }
    catch {
        return new Set();
    }
}
export function writeKnowledgeSeen(seen, storage = () => localStorage) {
    if (seen.size > 5000 || [...seen].some(id => !KNOWLEDGE_ID.test(id)))
        return false;
    try {
        storage().setItem(KNOWLEDGE_SEEN_KEY, JSON.stringify([...seen]));
        return true;
    }
    catch {
        return false;
    }
}
function validContext(context) {
    return context !== null && typeof context === 'object' &&
        (context.countryCode === null || typeof context.countryCode === 'string' && /^[A-Z]{2}$/u.test(context.countryCode)) &&
        (context.cityId === null || typeof context.cityId === 'string' && context.cityId.length > 0 && context.cityId.length <= 80 && context.cityId.trim() === context.cityId) &&
        (context.timeZone === undefined || typeof context.timeZone === 'string' && context.timeZone.length <= 70);
}
/**
 * Geography belongs to the reviewed fact, never to its publisher.
 * A fact about another city in the selected country is only a country fallback;
 * its original geography label must still be shown by the renderer.
 * Explicitly reviewed cross-border discoveries can enter the global tier without
 * losing their actual origin. The format or publisher alone never grants this.
 */
export function selectInlineKnowledge(cards, context, now, seed) {
    if (!validContext(context))
        throw Error('INLINE_KNOWLEDGE_CONTEXT_INVALID');
    const tiers = { city: [], country: [], global: [] };
    for (const card of validateKnowledgeCatalog(cards)) {
        const geography = card.geography;
        if (geography === undefined) {
            tiers.global.push(card);
            continue;
        }
        if (context.countryCode === null || geography.countryCode !== context.countryCode) {
            if (card.distribution === 'cross-border')
                tiers.global.push(card);
            continue;
        }
        const scope = context.cityId !== null && geography.cityIds.includes(context.cityId) ? 'city' : 'country';
        tiers[scope].push(card);
    }
    const result = [];
    for (const scope of ['city', 'country', 'global']) {
        for (const card of selectKnowledgeCards(tiers[scope], 'all', now, seed, context.timeZone ?? 'UTC'))
            result.push({ card, scope });
    }
    // Format never overrides geographic relevance or the deterministic category rounds.
    return result;
}
/** Current eligibility applies even to an already exposed card in a reserved slot. */
export function isInlineKnowledgeCurrent(item, context, now) {
    return selectInlineKnowledge([item.card], context, now, 'reading-check').some(current => current.scope === item.scope);
}
/**
 * Append newly eligible editorial cards without changing an existing reading prefix.
 * Expired previous entries retain their reserved selection positions; the renderer
 * must hide them at their lifecycle boundary rather than move later cards forward.
 * History and existing identity suppress reappearance, including later revisions.
 */
export function appendEligibleKnowledge(existing, cards, context, now, seed, seen = new Set()) {
    validateKnowledgeCatalog(existing.map(item => item.card));
    if (existing.some(item => !['city', 'country', 'global'].includes(item.scope)))
        throw Error('INLINE_KNOWLEDGE_SCOPE_INVALID');
    if (seen.size > 5000 || [...seen].some(id => !KNOWLEDGE_ID.test(id)))
        throw Error('INLINE_KNOWLEDGE_HISTORY_INVALID');
    const eligible = selectInlineKnowledge(cards, context, now, seed), ids = new Set(existing.map(item => item.card.id));
    const result = [...existing];
    for (const item of eligible) {
        if (ids.has(item.card.id) || seen.has(item.card.id))
            continue;
        // Retain the catalogue's existing bounded capacity, without limiting news.
        if (result.length === 5000)
            break;
        result.push(item);
        ids.add(item.card.id);
    }
    return result.length === existing.length ? existing : Object.freeze(result);
}
/** Independent, explicitly non-news discovery. Select at most one eligible
 * card per reviewed format; retain the current session's cards while valid,
 * and never recycle previously exposed identities to fill a missing format.
 * The caller excludes the catalogue reserved for the dated news edition. */
export function selectIndependentKnowledge(cards, context, now, seed, seen = new Set(), existing = []) {
    if (seen.size > 5000 || [...seen].some(id => !KNOWLEDGE_ID.test(id)))
        throw Error('INLINE_KNOWLEDGE_HISTORY_INVALID');
    const eligible = selectInlineKnowledge(cards, context, now, seed);
    const byId = new Map(eligible.map(item => [item.card.id, item]));
    const selected = [], formats = new Set(), ids = new Set();
    const take = (item) => {
        const format = item.card.format ?? 'did-you-know';
        if (ids.has(item.card.id) || formats.has(format))
            return;
        ids.add(item.card.id);
        formats.add(format);
        selected.push(item);
    };
    for (const prior of existing) {
        const current = byId.get(prior.card.id);
        if (current && current.scope === prior.scope)
            take(current);
    }
    for (const item of eligible)
        if (!seen.has(item.card.id))
            take(item);
    return Object.freeze(selected);
}
/** One mixed reading without moving a published slot when a page or catalogue grows.
 * News keeps the server's sequence. Knowledge fills categories with no news in
 * that round; the last news of a category postpones its knowledge to the next.
 * No extra fetch, ranking estimate, source mutation or persistence is introduced. */
export class KnowledgeReadingOrder {
    context = '';
    entries = [];
    newsKeys = [];
    closedRounds = 0;
    assigned = new Set();
    withdrawn = new Set();
    waiting = [];
    present(context, news, rounds, knowledge, newsExhausted, excludedIds = new Set()) {
        if (typeof context !== 'string' || context.length > 4096 || news.length > 5000 || knowledge.length > 5000)
            throw Error('INLINE_READING_CONTEXT_INVALID');
        const keys = new Set(), ids = new Set();
        let end = 0;
        for (const item of news) {
            if (typeof item.key !== 'string' || !item.key || keys.has(item.key))
                throw Error('INLINE_NEWS_IDENTITY_INVALID');
            keys.add(item.key);
        }
        for (const [index, round] of rounds.entries()) {
            if (!Number.isSafeInteger(round.start) || !Number.isSafeInteger(round.end) || round.start !== end || round.end < round.start || round.end > news.length
                || typeof round.complete !== 'boolean' || index < rounds.length - 1 && !round.complete)
                throw Error('INLINE_READING_ROUND_INVALID');
            const categories = news.slice(round.start, round.end).map(item => item.category ?? 'other');
            if (new Set(categories).size !== categories.length || categories.length !== round.categories.length || categories.some((category, at) => category !== round.categories[at]))
                throw Error('INLINE_READING_ROUND_INVALID');
            end = round.end;
        }
        if (end !== news.length || newsExhausted && rounds.some(round => !round.complete))
            throw Error('INLINE_READING_ROUND_INVALID');
        for (const item of knowledge) {
            if (ids.has(item.card.id))
                throw Error('INLINE_KNOWLEDGE_DUPLICATE');
            ids.add(item.card.id);
        }
        if (context !== this.context) {
            this.context = context;
            this.entries = [];
            this.newsKeys = [];
            this.closedRounds = 0;
            this.assigned.clear();
            this.withdrawn.clear();
            this.waiting = [];
        }
        if (this.newsKeys.length > news.length || this.newsKeys.some((key, index) => key !== news[index]?.key) || this.closedRounds > rounds.length)
            throw Error('INLINE_NEWS_PREFIX_INVALID');
        // Newly admitted facts can join only the next unclosed round. Previous slots,
        // including later-expired facts, retain their positions and cannot be refilled.
        for (const item of knowledge)
            if (!this.assigned.has(item.card.id)) {
                if (this.assigned.size === 5000)
                    break;
                this.assigned.add(item.card.id);
                this.waiting.push(item);
            }
        for (const id of excludedIds)
            if (this.assigned.has(id))
                this.withdrawn.add(id);
        const appendFacts = (newsCategories) => {
            const used = new Set(newsCategories), remaining = [], selected = [];
            for (const item of this.waiting) {
                if (used.has(item.card.category)) {
                    remaining.push(item);
                    continue;
                }
                used.add(item.card.category);
                selected.push(item);
            }
            if (newsCategories.size === 0 && selected.length > 1) {
                const previous = this.entries.at(-1), category = previous?.kind === 'knowledge' ? previous.item.card.category : previous?.item.category ?? 'other';
                if (selected[0]?.card.category === category) {
                    const first = selected.shift();
                    if (first)
                        selected.push(first);
                }
            }
            for (const item of selected)
                this.entries.push({ kind: 'knowledge', item, afterNews: this.newsKeys.length });
            this.waiting = remaining;
        };
        for (let index = this.closedRounds; index < rounds.length; index++) {
            const round = rounds[index];
            for (let at = this.newsKeys.length; at < round.end; at++) {
                const item = news[at];
                this.entries.push({ kind: 'news', item });
                this.newsKeys.push(item.key);
            }
            if (!round.complete)
                break;
            appendFacts(new Set(round.categories));
            this.closedRounds = index + 1;
        }
        // With the news corpus checked exhausted, the remaining finite catalogue
        // continues in its own category rounds. It is not dropped or recycled.
        if (newsExhausted)
            while (this.waiting.length > 0)
                appendFacts(new Set());
        return Object.freeze(this.entries.filter(entry => entry.kind !== 'knowledge' || !this.withdrawn.has(entry.item.card.id)));
    }
}
/** Alternate available formats in the general feed. Within a format the
 * selection's existing city, country and global ranking remains intact. */
export function orderGeneralKnowledge(knowledge) {
    const formats = ['did-you-know', 'recipe', 'useful', 'on-this-day', 'elsewhere', 'care'];
    const groups = formats.map(format => knowledge.filter(item => (item.card.format ?? 'did-you-know') === format));
    const ordered = [];
    const longestGroup = Math.max(...groups.map(group => group.length));
    for (let rank = 0; rank < longestGroup; rank++) {
        for (const group of groups) {
            const item = group[rank];
            if (item !== undefined)
                ordered.push(item);
        }
    }
    return ordered;
}
/** General-interest editions insert one reviewed card after 7, 9, then 11
 * additional news stories. Page boundaries do not reset the sequence. */
export function interleaveGeneralKnowledge(news, knowledge, excludedIds = new Set()) {
    return interleaveAtGaps(news, knowledge, excludedIds, GENERAL_NEWS_GAPS);
}
/** Reserve each reached slot once, including empty slots. A later review or
 * additional page can introduce new cards without changing earlier positions. */
export class GeneralKnowledgeReadingOrder {
    context = null;
    slots = [];
    assigned = new Set();
    present(context, news, knowledge, seen = new Set()) {
        if (context !== this.context) {
            this.context = context;
            this.slots.length = 0;
            this.assigned.clear();
        }
        const current = new Map(knowledge.map(item => [item.card.id, item]));
        const available = knowledge.filter(item => !seen.has(item.card.id) && !this.assigned.has(item.card.id));
        let next = 0;
        return interleaveAtGaps(news, knowledge, new Set(), GENERAL_NEWS_GAPS, index => {
            if (index === this.slots.length) {
                const id = available[next++]?.card.id ?? null;
                this.slots.push(id);
                if (id !== null)
                    this.assigned.add(id);
            }
            const id = this.slots[index];
            return id == null ? undefined : current.get(id);
        });
    }
}
export function interleaveKnowledge(news, knowledge, excludedIds = new Set()) {
    return interleaveAtGaps(news, knowledge, excludedIds, [NEWS_PER_KNOWLEDGE]);
}
/** Project an append-only news prefix with the same ordered knowledge list.
 * An exhausted catalogue leaves the remaining news untouched. */
function interleaveAtGaps(news, knowledge, excludedIds, gaps, slot = index => knowledge[index]) {
    const newsKeys = new Set(), knowledgeIds = new Set();
    for (const item of news) {
        if (typeof item.key !== 'string' || !item.key || newsKeys.has(item.key))
            throw Error('INLINE_NEWS_IDENTITY_INVALID');
        newsKeys.add(item.key);
    }
    for (const item of knowledge) {
        if (knowledgeIds.has(item.card.id))
            throw Error('INLINE_KNOWLEDGE_DUPLICATE');
        knowledgeIds.add(item.card.id);
    }
    const result = [];
    let afterNews = 0, knowledgeIndex = 0, nextBoundary = gaps[0];
    for (const item of news) {
        result.push({ kind: 'news', item });
        afterNews++;
        if (afterNews !== nextBoundary)
            continue;
        const next = slot(knowledgeIndex);
        // A card moved to independent discovery keeps its reserved position, without duplication.
        knowledgeIndex++;
        nextBoundary += gaps[knowledgeIndex % gaps.length];
        if (next !== undefined && !excludedIds.has(next.card.id))
            result.push({ kind: 'knowledge', item: next, afterNews });
    }
    return result;
}
