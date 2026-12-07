import type {Locale} from '../i18n/locale.js';
import type {NewsPageItem, NewsStorySource} from './news-page-contracts.js';

export interface EventBrief {
  readonly title: string;
  readonly summary: string;
  readonly credit: string;
  readonly revision: string;
}

interface ReviewedEvent {
  readonly evidenceSha256: string;
  readonly readings: Partial<Readonly<Record<Locale, EventBrief>>>;
}

// DLKT-authored copy. The digest covers the exact reviewed articles, independent
// of their display order and of unrelated changes elsewhere in a publisher feed.
// The source URLs and revisions are reproducible from worksite-fire-originals.json.
const reviewedEvents: ReadonlyMap<string, ReviewedEvent> = new Map([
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

const verified = new WeakMap<NewsPageItem, number>();

function articleEvidence(source: NewsStorySource): string {
  const fields = source.kind === 'local' ? source.card.news : source.card;
  const local = source.kind === 'local' ? source.card.news : undefined;
  return JSON.stringify([
    source.kind, source.card.id, source.card.sourceUrl, source.card.publisher, source.card.title,
    fields?.summary, fields?.byline, fields?.licenseUrl,
    source.kind === 'global' ? source.card.date : local?.publishedAt, local?.cityId, local?.sourceId,
    source.kind === 'global' ? source.card.contentHash : null,
  ]);
}

function evidenceExpiry(source: NewsStorySource): number {
  if (source.kind === 'global') {
    return Math.min(Date.parse(source.card.observedAt) + 3_600_000, Date.parse(source.card.date) + 86_400_000);
  }
  const article = source.card.news;
  return article ? Date.parse(article.validUntil) : NaN;
}

/** Only validated news-page originals reach this stage. No provider or network calls. */
export async function prepareReviewedEventBriefs(items: readonly NewsPageItem[], locale: Locale): Promise<void> {
  for (const item of items) {
    const story = item.story;
    if (story?.basis !== 'shared-event' || story.nextSourcesCursor !== null || story.sourceTotal !== 1 + story.related.length) continue;
    const record = reviewedEvents.get(story.key);
    if (!record?.readings[locale]) continue;
    verified.delete(item);
    const sources: readonly NewsStorySource[] = [item, ...story.related];
    const evidence = JSON.stringify(sources.map(articleEvidence).sort());
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(evidence));
      const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      if (hex === record.evidenceSha256) verified.set(item, Math.min(...sources.map(evidenceExpiry)));
    } catch {
      // A reader without WebCrypto can still read every original normally.
    }
  }
}

export function reviewedEventBrief(item: NewsPageItem, locale: Locale, asOf: number): EventBrief | null {
  const expiry = verified.get(item);
  if (!item.story || expiry === undefined || !Number.isFinite(asOf) || !(asOf < expiry)) return null;
  return reviewedEvents.get(item.story.key)?.readings[locale] ?? null;
}
