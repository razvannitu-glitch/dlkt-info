import {localNewsArticleExpiry} from '../local/news-policy.js';
import type {Locale} from '../i18n/locale.js';
import type {NewsroomReading, NewsroomReadings} from './newsroom-readings.js';
import type {NewsPage, NewsPageItem, NewsStorySource} from './news-page-contracts.js';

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
  return article ? localNewsArticleExpiry(article) : NaN;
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
const CATALOG_DEADLINE_MS = 5000;
const CATALOG_RETRY_MS = 30000;
interface PendingCatalog {
  readonly locale: Locale;
  readonly controller: AbortController;
  readonly startedAt: number;
  readonly result: Promise<NewsroomReadings | null>;
}
interface EditionReadings {
  readonly key: string;
  readonly locale: Locale;
  controller: AbortController;
  loadingCatalog: boolean;
  retryAt: number;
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
  private preloaded: PendingCatalog | null = null;
  constructor(private readonly load: (locale: Locale, signal: AbortSignal) => Promise<NewsroomReadings>,
    private readonly changed: () => void) {}

  reset(): void {
    this.edition?.controller.abort();
    this.edition = null;
    this.preloaded?.controller.abort();
    this.preloaded = null;
  }

  /** Start the selected catalog while the news page is still loading. Its rows
   * are never used before the exact edition and source evidence are checked. */
  private beginCatalog(locale: Locale): PendingCatalog {
    const controller = new AbortController();
    return {locale, controller, startedAt: Date.now(), result: this.requestCatalog(locale, controller)};
  }

  sync(page: NewsPage | null, items: readonly NewsPageItem[], requestedLocale?: Locale): ReadingsState {
    if (!page) {
      this.edition?.controller.abort();
      this.edition = null;
      if (!requestedLocale) { this.reset(); return 'unavailable'; }
      if (this.preloaded?.locale !== requestedLocale) {
        this.preloaded?.controller.abort();
        this.preloaded = this.beginCatalog(requestedLocale);
      }
      return 'unavailable';
    }
    const key = JSON.stringify([page.language, page.epoch, page.revision, page.generatedAt, page.startedAt, page.expiresAt,
      page.cityId, page.cityConfirmed, page.neighborhood, page.countryCode, page.period, page.filter, page.selection, page.sourceScope, page.day]);
    if (this.edition?.key !== key) {
      const preload = this.preloaded;
      this.preloaded = null;
      const prepared = preload?.locale === page.language && Date.now() - preload.startedAt <= CATALOG_DEADLINE_MS
        && !preload.controller.signal.aborted ? preload : null;
      if (preload && !prepared) preload.controller.abort();
      this.reset();
      const request = prepared ?? this.beginCatalog(page.language);
      const edition: EditionReadings = {key, locale: page.language, controller: request.controller, items,
        checked: new WeakSet(), verified: new WeakMap(), pendingBatches: 0, status: 'pending', loadingCatalog: true, retryAt: 0};
      this.edition = edition;
      void this.loadEdition(edition, request);
    } else {
      this.edition.items = items;
      if (this.edition.status === 'ready') this.verify(this.edition);
      else if (this.edition.status === 'unavailable' && !this.edition.loadingCatalog &&
          Date.now() >= this.edition.retryAt && Date.parse(page.expiresAt) > Date.now()) {
        // Retry only on an active, unexpired edition. Keep its originals
        // readable during recovery instead of re-entering the loading screen.
        const request = this.beginCatalog(page.language);
        this.edition.controller = request.controller;
        this.edition.loadingCatalog = true;
        void this.loadEdition(this.edition, request);
      }
    }
    return this.edition.pendingBatches > 0 ? 'pending' : this.edition.status;
  }

  readonly reading = (item: NewsPageItem, locale: Locale, asOf: number): EventBrief | null =>
    currentBrief(this.edition?.verified.get(item), locale, asOf);

  private async requestCatalog(locale: Locale, controller: AbortController): Promise<NewsroomReadings | null> {
    const timeout = setTimeout(() => controller.abort(), CATALOG_DEADLINE_MS);
    try {
      const catalog = await this.load(locale, controller.signal);
      controller.signal.throwIfAborted();
      if (catalog.locale !== locale) return null;
      return catalog;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async loadEdition(edition: EditionReadings, request: PendingCatalog): Promise<void> {
    const catalog = await request.result;
    if (this.edition !== edition || edition.controller !== request.controller) return;
    edition.loadingCatalog = false;
    if (catalog && !request.controller.signal.aborted) {
      edition.rows = new Map(catalog.rows.map(row => [row.key, row]));
      edition.status = 'ready';
      this.verify(edition);
    } else {
      edition.status = 'unavailable';
      edition.retryAt = Date.now() + CATALOG_RETRY_MS;
    }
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
    void Promise.all(candidates.map(async item => {
      const value = await checkedBrief(item, edition.locale, edition.rows);
      if (value) edition.verified.set(item, value);
    })).finally(() => {
      edition.pendingBatches--;
      if (this.edition === edition) this.changed();
    });
  }
}
