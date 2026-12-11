import type {Locale} from '../i18n/locale.js';
import type {NewsroomReading, NewsroomReadings} from './newsroom-readings.js';
import {newsEditionExpiry, type NewsPage, type NewsPageItem, type NewsStorySource} from './news-page-contracts.js';

export interface EventBrief {
  readonly title: string;
  readonly summary: string;
  readonly credit: string;
  readonly revision: string;
  readonly references?: readonly string[];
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

type OriginalIndex = ReadonlyMap<string, NewsroomReading>;
let frenchOriginals: OriginalIndex | undefined;
let frenchRequest: Promise<OriginalIndex | undefined> | undefined;

/** Start loading the public language batch alongside the edition request. */
export function preloadReviewedReadings(locale: string): void {
  if (locale !== 'fr' || frenchRequest) return;
  frenchRequest = import('./reviewed-originals-fr.js').then(({default: rows}) => {
    frenchOriginals = new Map(rows.map(row => [row.key, row]));
    return frenchOriginals;
  }).catch(() => { frenchRequest = undefined; return undefined; });
}

async function availableOriginals(locale: Locale, maxWaitMs: number): Promise<OriginalIndex | undefined> {
  if (locale !== 'fr' || frenchOriginals || maxWaitMs <= 0) return locale === 'fr' ? frenchOriginals : undefined;
  preloadReviewedReadings(locale);
  // Slow optional editorial assets must not consume the edition's reading lifetime.
  let timer: ReturnType<typeof setTimeout> | number | undefined;
  try {
    const deadline = new Promise<undefined>(resolve => { timer = setTimeout(resolve, Math.min(maxWaitMs, 300)); });
    return await Promise.race([frenchRequest, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

interface VerifiedBrief { readonly locale: Locale; readonly brief: EventBrief; readonly expiry: number }
type BriefStore = WeakMap<NewsPageItem, VerifiedBrief>;
const verified: BriefStore = new WeakMap();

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

/**
 * Canonical evidence input shared by the reader and the newsroom batch tool.
 * Unsummarised articles have a distinct fingerprint from articles with an excerpt.
 */
export function reviewedEvidencePayload(sources: readonly NewsStorySource[]): string {
  return JSON.stringify(sources.map(articleEvidence).sort());
}

export async function reviewedEvidenceDigest(sources: readonly NewsStorySource[]): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(reviewedEvidencePayload(sources)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function completeSources(item: NewsPageItem): readonly NewsStorySource[] | null {
  const story = item.story;
  if (story && (story.basis !== 'shared-event' || story.nextSourcesCursor !== null || story.sourceTotal !== 1 + story.related.length)) return null;
  return [item, ...(story?.related ?? [])];
}

async function checkedBrief(item: NewsPageItem, locale: Locale, newsroom?: OriginalIndex, bundled?: OriginalIndex): Promise<VerifiedBrief | undefined> {
  const key = item.story?.key ?? item.key;
  const active = newsroom?.get(key);
  const original = newsroom || item.story ? undefined : bundled?.get(key);
  const event = !newsroom && item.story ? reviewedEvents.get(key) : undefined;
  const eventBrief = event?.readings[locale];
  if (!active && !original && !eventBrief) return;
  const sources = completeSources(item);
  if (!sources) return;
  try {
    const digest = await reviewedEvidenceDigest(sources);
    const expiry = Math.min(...sources.map(evidenceExpiry));
    for (const row of [active, original]) {
      if (!row || row.evidenceSha256 !== digest || !sources.some(source => source.card.sourceUrl === row.url)) continue;
      const references = new Set(row.evidence.map(ref => ref.url));
      if (sources.some(source => !references.has(source.card.sourceUrl))) continue;
      const credit = item.story ? 'DLKT' : locale === 'fr' ? 'Synthèse DLKT · D’après ' + item.card.publisher : 'DLKT · ' + item.card.publisher;
      return {locale, expiry, brief: {title: row.title, summary: row.summary, revision: row.revision, credit,
        references: row.evidence.map(ref => ref.url).filter(url => !sources.some(source => source.card.sourceUrl === url))}};
    }
    if (event && eventBrief && digest === event.evidenceSha256) return {locale, expiry, brief: eventBrief};
  } catch {
    // A reader without WebCrypto can still access the original reports.
  }
}

/** Only validated news-page originals reach this stage. No translation provider is contacted. */
export async function prepareReviewedEventBriefs(items: readonly NewsPageItem[], locale: Locale, maxWaitMs = 300, catalog?: NewsroomReadings | null): Promise<void> {
  // Omitting the catalog explicitly selects the legacy bundled fixtures. A current
  // reader with an unavailable catalog has no approved copy to present.
  const rows = catalog === undefined ? undefined : new Map((catalog?.locale === locale ? catalog.rows : []).map(row => [row.key, row]));
  const bundled = !rows && items.some(item => !item.story) ? await availableOriginals(locale, maxWaitMs) : undefined;
  await Promise.all(items.map(async item => {
    const value = await checkedBrief(item, locale, rows, bundled);
    if (value) verified.set(item, value);
    else verified.delete(item);
  }));
}

function currentBrief(match: VerifiedBrief | undefined, locale: Locale, asOf: number): EventBrief | null {
  return match?.locale === locale && Number.isFinite(asOf) && asOf < match.expiry ? match.brief : null;
}
export function reviewedEventBrief(item: NewsPageItem, locale: Locale, asOf: number): EventBrief | null {
  return currentBrief(verified.get(item), locale, asOf);
}

type ReadingsState = 'pending' | 'ready' | 'unavailable';
interface EditionReadings {
  readonly key: string;
  readonly locale: Locale;
  readonly controller: AbortController;
  readonly checked: WeakSet<NewsPageItem>;
  readonly verified: BriefStore;
  items: readonly NewsPageItem[];
  rows?: OriginalIndex;
  pendingBatches: number;
  status: ReadingsState;
}

/** The catalog is editorial presentation only. The page owns order, membership and original URLs. */
export class NewsroomEditionReadings {
  private edition: EditionReadings | null = null;
  constructor(private readonly load: (locale: Locale, signal: AbortSignal) => Promise<NewsroomReadings>,
    private readonly changed: () => void, private readonly deadlineMs = 5000) {
    if (!Number.isSafeInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > 5000) throw Error('NEWSROOM_DEADLINE_INVALID');
  }

  reset(): void {
    this.edition?.controller.abort();
    this.edition = null;
  }

  sync(page: NewsPage | null, items: readonly NewsPageItem[]): ReadingsState {
    if (!page) { this.reset(); return 'unavailable'; }
    const key = JSON.stringify([page.language, page.epoch, page.revision, page.generatedAt, page.startedAt, newsEditionExpiry(page),
      page.cityId, page.cityConfirmed, page.neighborhood, page.countryCode, page.period, page.filter, page.selection, page.sourceScope, page.day]);
    if (this.edition?.key !== key) {
      this.reset();
      const edition: EditionReadings = {key, locale: page.language, controller: new AbortController(), items,
        checked: new WeakSet(), verified: new WeakMap(), pendingBatches: 0, status: 'pending'};
      this.edition = edition;
      void this.loadEdition(edition);
    } else {
      this.edition.items = items;
      if (this.edition.status === 'ready') this.verify(this.edition);
    }
    return this.edition.pendingBatches > 0 ? 'pending' : this.edition.status;
  }

  readonly reading = (item: NewsPageItem, locale: Locale, asOf: number): EventBrief | null =>
    currentBrief(this.edition?.verified.get(item), locale, asOf);

  private async loadEdition(edition: EditionReadings): Promise<void> {
    // Cancellation must settle the view even if a transport ignores its AbortSignal.
    let cancelLoad: () => void = () => undefined;
    const cancelled = new Promise<never>((_resolve, reject) => {
      cancelLoad = () => reject(Error('NEWSROOM_LOAD_CANCELLED'));
      edition.controller.signal.addEventListener('abort', cancelLoad, {once: true});
    });
    const timeout = setTimeout(() => edition.controller.abort(), this.deadlineMs);
    try {
      const catalog = await Promise.race([cancelled, this.load(edition.locale, edition.controller.signal)]);
      if (this.edition !== edition) return;
      edition.controller.signal.throwIfAborted();
      if (catalog.locale !== edition.locale) throw Error('NEWSROOM_LOCALE_INVALID');
      edition.rows = new Map(catalog.rows.map(row => [row.key, row]));
      edition.status = 'ready';
    } catch {
      if (this.edition !== edition) return;
      edition.status = 'unavailable';
    } finally {
      clearTimeout(timeout);
      edition.controller.signal.removeEventListener('abort', cancelLoad);
    }
    if (edition.status === 'ready') this.verify(edition);
    this.changed();
  }

  private verify(edition: EditionReadings): void {
    const candidates: NewsPageItem[] = [];
    for (const item of edition.items) {
      const key = item.story?.key ?? item.key;
      if (edition.checked.has(item)) continue;
      edition.checked.add(item);
      if (edition.rows?.has(key)) candidates.push(item);
    }
    if (!candidates.length) return;
    edition.pendingBatches++;
    // A failed or hung verification is a missing reading, not a blocked feed.
    let accepting = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<void>(resolve => { timeout = setTimeout(resolve, this.deadlineMs); });
    const checked = Promise.allSettled(candidates.map(async item => {
      const value = await checkedBrief(item, edition.locale, edition.rows);
      if (value && accepting && this.edition === edition && !edition.controller.signal.aborted) edition.verified.set(item, value);
    }));
    void Promise.race([checked, deadline]).finally(() => {
      accepting = false;
      clearTimeout(timeout);
      edition.pendingBatches--;
      if (this.edition === edition) this.changed();
    });
  }
}
