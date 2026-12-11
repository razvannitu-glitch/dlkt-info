import { newsIdentityOverlap } from './news-edition-order.js';
import { NEWS_GEOGRAPHIC_SCOPES } from './news-page-contracts.js';
/** Stories in an identity profile always have the same eligibility. Only its first remaining
 * ranked story needs comparison, including in a long single-topic or single-publisher tail. */
class ScopeQueue {
    profiles = new Map();
    ranked = [];
    first = 0;
    add(item, keys) {
        const identity = JSON.stringify(keys);
        const profile = this.profiles.get(identity) ?? { candidates: [], next: 0 };
        this.profiles.set(identity, profile);
        const candidate = { item, keys, rank: this.ranked.length };
        profile.candidates.push(candidate);
        this.ranked.push({ candidate, profile });
    }
    take(reserved, previous) {
        const head = this.ranked[this.first];
        if (!head)
            return undefined;
        let best, bestScore = Infinity, bestRank = Infinity;
        if (head.candidate.keys.every(key => !reserved.has(key)) && newsIdentityOverlap(head.candidate.keys, previous) === 0)
            best = head.profile;
        else
            for (const profile of this.profiles.values()) {
                const candidate = profile.candidates[profile.next];
                if (candidate.keys.some(key => reserved.has(key)))
                    continue;
                const score = newsIdentityOverlap(candidate.keys, previous);
                if (score < bestScore || score === bestScore && candidate.rank < bestRank) {
                    best = profile;
                    bestScore = score;
                    bestRank = candidate.rank;
                }
            }
        if (!best)
            return undefined;
        const chosen = best.candidates[best.next++];
        if (best.next === best.candidates.length)
            this.profiles.delete(JSON.stringify(chosen.keys));
        while (this.first < this.ranked.length) {
            const { candidate, profile } = this.ranked[this.first];
            if (profile.candidates[profile.next]?.rank === candidate.rank)
                break;
            this.first++;
        }
        return chosen;
    }
}
/** Reassign complete, unseen geographic slots only. A scope retains its capacity and
 * priority. A slot that cannot fit in its round carries forward to the next one.
 * The preceding visible card seeds the first choice without entering the new inventory. */
export function planGeographicSlots(slots, previous) {
    const queues = new Map(), schedule = new Map();
    for (const { item, scope, round, keys } of slots) {
        const pool = queues.get(scope) ?? new ScopeQueue();
        pool.add(item, keys);
        queues.set(scope, pool);
        const demands = schedule.get(round) ?? new Map();
        demands.set(scope, (demands.get(scope) ?? 0) + 1);
        schedule.set(round, demands);
    }
    const scopes = NEWS_GEOGRAPHIC_SCOPES.filter(scope => queues.has(scope));
    if (scopes.length !== queues.size)
        throw Error('NEWS_GEOGRAPHIC_SCOPE_INVALID');
    const rounds = [...schedule.values()], deferred = new Map(), planned = [];
    let prior = previous;
    for (let round = 0; planned.length < slots.length; round++) {
        const reserved = new Set();
        for (const scope of scopes) {
            const demand = (rounds[round]?.get(scope) ?? 0) + (deferred.get(scope) ?? 0);
            let count = 0;
            while (count < demand) {
                const candidate = queues.get(scope).take(reserved, prior);
                if (!candidate)
                    break;
                planned.push({ item: candidate.item, scope, round });
                prior = new Set(candidate.keys);
                for (const key of candidate.keys)
                    reserved.add(key);
                count++;
            }
            deferred.set(scope, demand - count);
        }
    }
    return planned;
}
/** First-fit ranked visits establish how many slots each geographic scope receives in each
 * round. Resolve those slots against every remaining story in that scope. A slot that no
 * longer fits carries forward, without changing scope or losing the original. */
export function geographicHomePackages(tiers, identity, opening = []) {
    const scopes = NEWS_GEOGRAPHIC_SCOPES.filter(scope => tiers[scope] !== undefined);
    const openingSet = new Set(opening), openingScope = new Map();
    const tierItems = new Map(scopes.map(scope => [scope, tiers[scope].filter(group => {
            if (!openingSet.has(group))
                return true;
            openingScope.set(group, scope);
            return false;
        })]));
    const rounds = [];
    const firstFree = new Map();
    const depth = Math.max(0, ...[...tierItems.values()].map(queue => queue.length));
    for (let rank = 0; rank < depth; rank++)
        for (const scope of scopes) {
            const item = tierItems.get(scope)[rank];
            if (item === undefined)
                continue;
            const keys = identity(item);
            let index = 0;
            for (const key of keys)
                index = Math.max(index, firstFree.get(key) ?? 0);
            while (index < rounds.length && keys.some(key => rounds[index].reserved.has(key)))
                index++;
            const round = rounds[index] ?? { reserved: new Set(), stories: new Map() };
            rounds[index] = round;
            const packageStories = round.stories.get(scope) ?? [];
            packageStories.push({ item, keys });
            round.stories.set(scope, packageStories);
            for (const key of keys) {
                round.reserved.add(key);
                if (index !== (firstFree.get(key) ?? 0))
                    continue;
                let next = index + 1;
                while (rounds[next]?.reserved.has(key))
                    next++;
                firstFree.set(key, next);
            }
        }
    const slots = rounds.flatMap((round, index) => scopes.flatMap(scope => (round.stories.get(scope) ?? []).map(entry => ({ ...entry, scope, round: index }))));
    const prefix = scopes.flatMap(scope => opening.filter(group => openingScope.get(group) === scope).map(item => ({ item, scope, round: 0 })));
    const previous = prefix.length ? new Set(identity(prefix[prefix.length - 1].item)) : new Set();
    const planned = planGeographicSlots(slots, previous);
    const packages = { local: [], national: [], international: [], ...(tiers.neighborhood ? { neighborhood: [] } : {}) };
    const items = [];
    const append = (entry, round) => {
        const lengths = packages[entry.scope];
        while (lengths.length <= round)
            lengths.push(0);
        lengths[round] = lengths[round] + 1;
        items.push(entry.item);
    };
    for (const entry of prefix)
        append(entry, 0);
    for (const entry of planned)
        append(entry, entry.round + Number(prefix.length > 0));
    return { items: Object.freeze(items), geographicPackages: packages };
}
