import {localeFromPreference, type Locale} from '../i18n/locale.js';

/** Data-only editorial snapshot. A row can be displayed only after its source digest and expiry are verified. */
export interface NewsroomReading {
  readonly key: string;
  readonly url: string;
  readonly evidenceSha256: string;
  readonly revision: string;
  readonly title: string;
  readonly summary: string;
  readonly evidence: readonly {readonly url: string; readonly note: string}[];
}
export interface NewsroomReadings {
  readonly version: 1;
  readonly locale: Locale;
  readonly rows: readonly NewsroomReading[];
}

/** Stable authoring payload; the digest also binds published text and cited references to the row revision. */
export function newsroomRevisionPayload(row: Pick<NewsroomReading,'key'|'evidenceSha256'|'title'|'summary'|'evidence'>): string {
  return JSON.stringify({key:row.key, digest:row.evidenceSha256, title:row.title, summary:row.summary,
    evidence:row.evidence.map(({url,note}) => ({url,note}))});
}

export const NEWSROOM_MAX_BYTES = 1_048_576;
const rowKeys = ['key','url','evidenceSha256','revision','title','summary','evidence'];
const identity = /^(?:article:[a-f0-9]{24}|local:local-news:[1-9]\d{0,11}:[a-z0-9-]{1,80}:[a-f0-9]{24}|story:[a-f0-9]{64})$/u;
const exact = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const text = (value: unknown, limit: number): value is string => typeof value === 'string'
  && value.length > 0 && value.length <= limit && value.trim() === value && !/[\u0000-\u001f\u007f]/u.test(value);
function httpsUrl(value: unknown): value is string {
  if (!text(value, 3000) || /[\s\\]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && url.href === value;
  } catch { return false; }
}
function validRow(value: unknown, locale: Locale): value is NewsroomReading {
  if (!exact(value, rowKeys) || typeof value.key !== 'string' || !identity.test(value.key)
    || !httpsUrl(value.url) || new URL(value.url).hash || typeof value.evidenceSha256 !== 'string'
    || !/^[a-f0-9]{64}$/u.test(value.evidenceSha256) || typeof value.revision !== 'string'
    || !value.revision.startsWith(locale + '-') || !/^[a-f0-9]{24}$/u.test(value.revision.slice(locale.length + 1))
    || !text(value.title, 300) || !text(value.summary, 1000)
    || value.title.replace(/\s+/gu,' ') === value.summary.replace(/\s+/gu,' ')
    || !Array.isArray(value.evidence) || !value.evidence.length || value.evidence.length > 32) return false;
  const urls = new Set<string>();
  for (const entry of value.evidence) {
    if (!exact(entry, ['url','note']) || !httpsUrl(entry.url) || !text(entry.note, 400) || urls.has(entry.url)) return false;
    urls.add(entry.url);
  }
  return urls.has(value.url);
}
export function parseNewsroomReadings(value: unknown, locale: Locale): NewsroomReadings | null {
  if (!localeFromPreference(locale) || !exact(value, ['version','locale','rows']) || value.version !== 1
    || value.locale !== locale || !Array.isArray(value.rows) || value.rows.length > 2048) return null;
  const keys = new Set<string>();
  const rows: NewsroomReading[] = [];
  for (const row of value.rows) {
    if (!validRow(row, locale) || keys.has(row.key)) return null;
    keys.add(row.key);
    rows.push(row);
  }
  return {version: 1, locale, rows};
}

/** Negotiated editorial projection. Null is an explicit preparation deficit;
 * omission belongs only to older wire representations. Neither carries new rights. */
export interface PreparedEditorialReading {
 readonly locale:Locale;
 readonly row:NewsroomReading;
}
export function validPreparedEditorialReading(value:unknown,key:string,urls:readonly string[]):value is PreparedEditorialReading {
 if(!exact(value,['locale','row'])||typeof value.locale!=='string')return false;
 const locale=localeFromPreference(value.locale);
 if(locale===null||locale!==value.locale||!validRow(value.row,locale)||value.row.key!==key)return false;
 const row=value.row,refs=new Set(row.evidence.map(entry=>entry.url));
 return urls.length>0&&urls.includes(row.url)&&urls.every(url=>refs.has(url));
}
