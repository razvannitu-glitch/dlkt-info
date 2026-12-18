import {localeFromPreference,type Locale} from '../i18n/locale.js';
import {newsroomRevisionPayload,validPreparedEditorialReading,type PreparedEditorialReading,type NewsroomReading,type NewsroomReadings} from './newsroom-readings.js';
import type {City,LocalCard} from '../local/contracts.js';
import type {EvidenceCard} from './contracts.js';
import {isWithdrawnNewsUrl} from './news-sources.js';
import {immutableOriginalFields, validNewsGlobalCard, validNewsLocalCard, completeEditorialSourceMembership, newsEditionExpiry, type NewsPage, type NewsPageItem, type NewsStorySource} from './news-page-contracts.js';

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

// Database and local endpoint objects can have different property orders.
function immutableKey(source:NewsStorySource):string {
  return JSON.stringify(immutableOriginalFields(source),(_key,entry:unknown)=>
    entry!==null&&typeof entry==='object'&&!Array.isArray(entry)
      ?Object.fromEntries(Object.entries(entry).sort(([a],[b])=>a<b?-1:a>b?1:0)):entry);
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

async function textDigest(value:string):Promise<string> {
  const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function reviewedEvidenceDigest(sources: readonly NewsStorySource[]): Promise<string> {
  return textDigest(reviewedEvidencePayload(sources));
}

function completeSources(item: NewsPageItem): readonly NewsStorySource[] | null {
  const story = item.story;
  const sources=[item, ...(story?.related ?? [])];
  if(story&&(story.nextSourcesCursor!==null||!completeEditorialSourceMembership(story.basis,sources,story.sourceTotal)))return null;
  return sources;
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

/** The page carries the reviewed row, but both sides still bind its exact revision
 * and complete original evidence before presentation. Never accept a partially
 * disclosed story or a row copied from a different event, revision or locale. */
export async function verifyPreparedEditorialReading(item:NewsPageItem,locale:Locale,receipt:PreparedEditorialReading):Promise<VerifiedBrief|undefined> {
  const sources=completeSources(item),key=item.story?.key??item.key;
  if(!sources||!validPreparedEditorialReading(receipt,key,sources.map(source=>source.card.sourceUrl))||receipt.locale!==locale)return;
  try{
    const row=receipt.row,digest=await textDigest(newsroomRevisionPayload(row));
    if(row.revision!==locale+'-'+digest.slice(0,24))return;
    return await checkedBrief(item,locale,new Map([[key,row]]));
  }catch{return;}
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
  readonly transportLocale: Locale;
  readonly controller: AbortController;
  readonly expiresAt: number;
  attempts: number;
  retryTimer: ReturnType<typeof setTimeout> | undefined;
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
    private readonly changed: () => void, private readonly deadlineMs = 5000, private readonly retryDelayMs = 30_000) {
    if (!Number.isSafeInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > 5000) throw Error('NEWSROOM_DEADLINE_INVALID');
    if (!Number.isSafeInteger(retryDelayMs) || retryDelayMs < 1 || retryDelayMs > 30_000) throw Error('NEWSROOM_RETRY_INVALID');
  }

  reset(): void {
    const previous = this.edition;
    this.edition = null;
    if (previous) {
      clearTimeout(previous.retryTimer);
      previous.controller.abort();
    }
  }

  sync(page: NewsPage | null, items: readonly NewsPageItem[], locale?: Locale): ReadingsState {
    if (!page) { this.reset(); return 'unavailable'; }
    const readingLocale=locale??page.language;
    if(localeFromPreference(readingLocale)!==readingLocale)return 'unavailable';
    // Transport remains bound to its original signed edition. A selected
    // presentation locale uses its own verified catalog over those same items.
    // A degraded continuation can omit receipts while the prefix remains
    // fully attached. Inspect the complete visible edition, not just its
    // current page; keep verified prefix receipts across the fallback.
    const attached=readingLocale===page.language&&Array.isArray(page.items)&&page.items.every(item=>item.editorialReading!==undefined)
      &&items.every(item=>item.editorialReading!==undefined);
    const key = JSON.stringify([readingLocale,page.language, page.epoch, page.revision, page.generatedAt, page.startedAt, newsEditionExpiry(page),
      page.cityId, page.cityConfirmed, page.neighborhood, page.countryCode, page.period, page.filter, page.selection, page.sourceScope, page.day]);
    if (this.edition?.key !== key) {
      this.reset();
      const edition: EditionReadings = {key, locale: readingLocale, transportLocale: page.language, controller: new AbortController(), items,
        expiresAt: Date.parse(newsEditionExpiry(page)), attempts: 0, retryTimer: undefined,
        checked: new WeakSet(), verified: new WeakMap(), pendingBatches: 0, status: 'ready'};
      this.edition = edition;
    } else this.edition.items = items;
    // Only an omitted receipt (including a degraded modern page) or a
    // different presentation locale needs the prepared catalogue. Never
    // fetch a fallback for an explicit null; never restart the attempt for
    // each continuation or discard already verified attached readings.
    if(!attached&&this.edition.attempts===0){
      this.edition.status='pending';
      void this.loadEdition(this.edition);
    }
    this.verify(this.edition);
    return this.edition.pendingBatches>0?'pending':attached?'ready':this.edition.status;
  }

  readonly reading = (item: NewsPageItem, locale: Locale, asOf: number): EventBrief | null =>
    currentBrief(this.edition?.verified.get(item), locale, asOf);

  /** Refresh only the evidence of a verified singleton. The displayed text,
   * language, edition, original and order stay immutable. No new request. */
  private renewEvidence(item:NewsPageItem,fresh:NewsStorySource,now:number,city?:City):boolean {
    const edition=this.edition,prior=edition?.verified.get(item);
    if(!edition||!prior||prior.locale!==edition.locale||item.story||item.kind!==fresh.kind||
        !Number.isFinite(now)||!Number.isFinite(edition.expiresAt)||now>=edition.expiresAt||
        now>=prior.expiry||item.card.id!==fresh.card.id||isWithdrawnNewsUrl(fresh.card.sourceUrl))return false;
    const expires=evidenceExpiry(fresh);
    if(!Number.isFinite(expires)||expires<=prior.expiry)return false;
    if(fresh.kind==='local'){
      if(!city||!validNewsLocalCard(fresh.card,city.id,now,city)||Date.parse(fresh.card.checkedAt)>now)return false;
    }else if(!validNewsGlobalCard(fresh.card,now)||fresh.card.sourceState!=='verified'||Date.parse(fresh.card.observedAt)>now)return false;
    if(immutableKey(item)!==immutableKey(fresh))return false;
    edition.verified.set(item,{...prior,expiry:Math.min(edition.expiresAt,expires)});
    return true;
  }
  renewLocalEvidence(item:NewsPageItem,card:LocalCard,city:City,now:number):boolean {
    return this.renewEvidence(item,{kind:'local',card},now,city);
  }
  renewGlobalEvidence(item:NewsPageItem,card:EvidenceCard,now:number):boolean {
    return this.renewEvidence(item,{kind:'global',card},now);
  }

  /** A transient catalogue outage must not poison the current edition. One
   * bounded recovery uses the same public prepared-catalogue endpoint, never
   * a translation provider. Keep rendering originals while recovery waits.
   * Each attempt has its own cancellation fence; the edition owns its life. */
  private scheduleRecovery(edition: EditionReadings): void {
    if (this.edition !== edition || edition.controller.signal.aborted || edition.attempts !== 1 ||
        edition.retryTimer !== undefined || !Number.isFinite(edition.expiresAt) ||
        edition.expiresAt <= Date.now() + this.retryDelayMs + this.deadlineMs) return;
    edition.retryTimer = setTimeout(() => {
      edition.retryTimer = undefined;
      if (this.edition !== edition || edition.controller.signal.aborted ||
          edition.status !== 'unavailable' || edition.expiresAt <= Date.now() + this.deadlineMs) return;
      void this.loadEdition(edition);
    }, this.retryDelayMs);
  }

  private async loadEdition(edition: EditionReadings): Promise<void> {
    if (this.edition !== edition || edition.controller.signal.aborted || edition.attempts >= 2) return;
    edition.attempts++;
    const attempt = new AbortController();
    const abortAttempt = (): void => attempt.abort();
    edition.controller.signal.addEventListener('abort', abortAttempt, {once: true});
    // Cancellation must settle the view even if a transport ignores its AbortSignal.
    let cancelLoad: () => void = () => undefined;
    const cancelled = new Promise<never>((_resolve, reject) => {
      cancelLoad = () => reject(Error('NEWSROOM_LOAD_CANCELLED'));
      attempt.signal.addEventListener('abort', cancelLoad, {once: true});
    });
    const timeout = setTimeout(abortAttempt, this.deadlineMs);
    try {
      const catalog = await Promise.race([cancelled, this.load(edition.locale, attempt.signal)]);
      if (this.edition !== edition) return;
      attempt.signal.throwIfAborted();
      if (catalog.locale !== edition.locale) throw Error('NEWSROOM_LOCALE_INVALID');
      // A retry is never allowed to install a catalogue after the edition lease.
      if (edition.attempts > 1 && edition.expiresAt <= Date.now()) throw Error('NEWSROOM_EDITION_EXPIRED');
      edition.rows = new Map(catalog.rows.map(row => [row.key, row]));
      edition.status = 'ready';
    } catch {
      if (this.edition !== edition) return;
      edition.status = 'unavailable';
    } finally {
      clearTimeout(timeout);
      attempt.signal.removeEventListener('abort', cancelLoad);
      edition.controller.signal.removeEventListener('abort', abortAttempt);
      attempt.abort();
    }
    if (edition.status === 'ready') this.verify(edition);
    else this.scheduleRecovery(edition);
    this.changed();
  }

  private verify(edition: EditionReadings): void {
    const candidates: NewsPageItem[] = [];
    for (const item of edition.items) {
      const key = item.story?.key ?? item.key;
      if (edition.checked.has(item)) continue;
      if(edition.locale===edition.transportLocale&&item.editorialReading!==undefined){
        edition.checked.add(item);
        if(item.editorialReading!==null)candidates.push(item);
      }else if(edition.rows){
        edition.checked.add(item);
        if(edition.rows.has(key))candidates.push(item);
      }
      // An omitted receipt stays unchecked until a verified catalogue has
      // actually arrived. Attached receipts can settle while that read waits.
    }
    if (!candidates.length) return;
    edition.pendingBatches++;
    // A failed or hung verification is a missing reading, not a blocked feed.
    let accepting = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<void>(resolve => { timeout = setTimeout(resolve, this.deadlineMs); });
    const checked = Promise.allSettled(candidates.map(async item => {
      const value=edition.locale===edition.transportLocale&&item.editorialReading!==undefined
        ?item.editorialReading===null?undefined:await verifyPreparedEditorialReading(item,edition.locale,item.editorialReading)
        :await checkedBrief(item,edition.locale,edition.rows);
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
