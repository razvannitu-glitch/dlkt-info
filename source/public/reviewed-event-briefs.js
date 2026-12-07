// DLKT-authored copy. The digest covers the exact reviewed articles, independent
// of their display order and of unrelated changes elsewhere in a publisher feed.
// The source URLs and revisions are reproducible from worksite-fire-originals.json.
const reviewedEvents = new Map([
    ['story:b4e548d4b2067882d000e24ec772d33130f10901c15467684f16b6463e92e14d', {
            evidenceSha256: 'a1f5ad6cb138943464efff8b679ea37dae80b7ccd899d1a66afacafe63b0db71',
            readings: {
                fr: {
                    title: 'Les pompiers ont éteint un incendie sur un chantier du secteur 3 de Bucarest',
                    summary: 'Le 6 décembre, le feu a touché un immeuble en construction sur Drumul Gura Caliței. Les secours de Bucarest-Ilfov n’ont signalé aucune victime.',
                    credit: 'Synthèse DLKT',
                    revision: 'bucarest-2026-12-06-fr-1',
                },
            },
        }],
]);
let frenchOriginals;
let frenchRequest;
/** Start loading the public language batch alongside the edition request. */
export function preloadReviewedReadings(locale) {
    if (locale !== 'fr' || frenchRequest)
        return;
    frenchRequest = import('./reviewed-originals-fr.js').then(({ default: rows }) => {
        frenchOriginals = new Map(rows.map(row => [row.key, row]));
        return frenchOriginals;
    }).catch(() => { frenchRequest = undefined; return undefined; });
}
async function availableOriginals(locale, maxWaitMs) {
    if (locale !== 'fr' || frenchOriginals || maxWaitMs <= 0)
        return locale === 'fr' ? frenchOriginals : undefined;
    preloadReviewedReadings(locale);
    // Slow optional editorial assets must not consume the edition's reading lifetime.
    let timer;
    try {
        const deadline = new Promise(resolve => { timer = setTimeout(resolve, Math.min(maxWaitMs, 300)); });
        return await Promise.race([frenchRequest, deadline]);
    }
    finally {
        clearTimeout(timer);
    }
}
const verified = new WeakMap();
function articleEvidence(source) {
    const fields = source.kind === 'local' ? source.card.news : source.card;
    const local = source.kind === 'local' ? source.card.news : undefined;
    return JSON.stringify([
        source.kind, source.card.id, source.card.sourceUrl, source.card.publisher, source.card.title,
        fields?.summary, fields?.byline, fields?.licenseUrl,
        source.kind === 'global' ? source.card.date : local?.publishedAt, local?.cityId, local?.sourceId,
        source.kind === 'global' ? source.card.contentHash : null,
    ]);
}
function evidenceExpiry(source) {
    if (source.kind === 'global') {
        return Math.min(Date.parse(source.card.observedAt) + 3_600_000, Date.parse(source.card.date) + 86_400_000);
    }
    const article = source.card.news;
    return article ? Date.parse(article.validUntil) : NaN;
}
/**
 * Canonical evidence input shared by the reader and the newsroom batch tool.
 * Unsummarised articles have a distinct fingerprint from articles with an excerpt.
 */
export function reviewedEvidencePayload(sources) {
    return JSON.stringify(sources.map(articleEvidence).sort());
}
export async function reviewedEvidenceDigest(sources) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(reviewedEvidencePayload(sources)));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
/** Only validated news-page originals reach this stage. No translation provider is contacted. */
export async function prepareReviewedEventBriefs(items, locale, maxWaitMs = 300) {
    const originals = items.some(item => !item.story) ? await availableOriginals(locale, maxWaitMs) : undefined;
    for (const item of items) {
        verified.delete(item);
        const story = item.story;
        let expected;
        let brief;
        if (story) {
            if (story.basis !== 'shared-event' || story.nextSourcesCursor !== null || story.sourceTotal !== 1 + story.related.length)
                continue;
            const record = reviewedEvents.get(story.key);
            const reading = record?.readings[locale];
            if (!record || !reading)
                continue;
            expected = record.evidenceSha256;
            brief = reading;
        }
        else {
            const row = originals?.get(item.key);
            if (!row || row.url !== item.card.sourceUrl)
                continue;
            expected = row.evidenceSha256;
            brief = {
                title: row.title, summary: row.summary, revision: row.revision,
                credit: 'Synthèse DLKT · D’après ' + item.card.publisher,
                references: row.evidence.map(ref => ref.url).filter(url => url !== row.url),
            };
        }
        const sources = [item, ...(story?.related ?? [])];
        try {
            if (await reviewedEvidenceDigest(sources) === expected) {
                verified.set(item, { locale, brief, expiry: Math.min(...sources.map(evidenceExpiry)) });
            }
        }
        catch {
            // A reader without WebCrypto can still read every original normally.
        }
    }
}
export function reviewedEventBrief(item, locale, asOf) {
    const match = verified.get(item);
    return match?.locale === locale && Number.isFinite(asOf) && asOf < match.expiry ? match.brief : null;
}
