import {isRecord, isUuid} from '../data/guards.js';
import {validTime} from '../daily/contracts.js';

export type ReminderKind = 'parking' | 'refund' | 'file';
export type ReminderMode = 'profile' | 'digest' | 'alert';
export interface ReminderRule {
  readonly mode: ReminderMode;
  readonly offsetsMinutes: readonly number[];
  readonly minRefundCents: number | null;
  readonly actionableOnly: boolean;
  /** For parking, replace ordinary offsets with a single warning before a conflicting appointment. */
  readonly overlapLeadMinutes?: number | null;
}
export interface ReminderCase {
  readonly id: string;
  readonly kind: ReminderKind;
  readonly title: string;
  readonly dueAt: string;
  readonly resolved: boolean;
  readonly amountCents: number | null;
  readonly actionable: boolean;
  readonly override: ReminderRule | null;
  readonly allowDuringQuiet: boolean;
  /** An explicit opt-in for this case. Older cases are in-profile only. */
  readonly phone?: true;
  readonly busy?: {readonly startAt: string; readonly endAt: string} | null;
}
export interface ReminderBook {
  readonly version: 1;
  readonly rules: Readonly<Record<ReminderKind, ReminderRule>>;
  readonly quiet: {readonly start: string; readonly end: string} | null;
  readonly digestAt: string;
  readonly cases: readonly ReminderCase[];
}
export interface ReminderOccurrence {
  readonly at: string;
  readonly mode: ReminderMode;
  readonly reason: 'scheduled' | 'overlap' | 'quiet';
}

const minute = 60_000;
const day = 86_400_000;
function invalid(): never { throw new Error('REMINDER_BOOK_INVALID'); }
function fields(value: unknown, keys: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (!isRecord(value) || !keys.every(key => Object.hasOwn(value, key))
    || Object.keys(value).some(key => !keys.includes(key) && !optional.includes(key))) invalid();
  return value;
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}
function money(value: unknown): number | null {
  if (value !== null && !integer(value, 0, 100_000_000)) invalid();
  return value;
}
function time(value: unknown): string {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value)) invalid();
  return value;
}
function instant(value: unknown): string {
  if (!validTime(value)) invalid();
  return new Date(value).toISOString();
}
function parseRule(input: unknown, kind: ReminderKind): ReminderRule {
  const v = fields(input, ['mode', 'offsetsMinutes', 'minRefundCents', 'actionableOnly'], ['overlapLeadMinutes']);
  if (v.mode !== 'profile' && v.mode !== 'digest' && v.mode !== 'alert') invalid();
  if (!Array.isArray(v.offsetsMinutes) || !integer(v.offsetsMinutes.length, 1, 3)) invalid();
  const offsets = Array.from(v.offsetsMinutes, (offset: unknown) => {
    if (!integer(offset, -43_200, 43_200)) invalid();
    return offset;
  });
  if (new Set(offsets).size !== offsets.length) invalid();
  const threshold = money(v.minRefundCents);
  const lead = v.overlapLeadMinutes ?? null;
  if (threshold !== null && kind !== 'refund' || typeof v.actionableOnly !== 'boolean'
    || v.actionableOnly && kind !== 'file' || lead !== null && (kind !== 'parking' || !integer(lead, 0, 1440))) invalid();
  return Object.freeze({mode: v.mode, offsetsMinutes: Object.freeze(offsets.sort((a,b) => a-b)),
    minRefundCents: threshold, actionableOnly: v.actionableOnly, overlapLeadMinutes: lead});
}
function parseCase(input: unknown): ReminderCase {
  const v = fields(input, ['id', 'kind', 'title', 'dueAt', 'resolved', 'amountCents', 'actionable', 'override', 'allowDuringQuiet'], ['busy', 'phone']);
  if (Object.hasOwn(v, 'phone') && v.phone !== true) invalid();
  if (!isUuid(v.id) || v.kind !== 'parking' && v.kind !== 'refund' && v.kind !== 'file') invalid();
  if (typeof v.title !== 'string' || v.title.length > 320 || /[\p{Cc}\p{Cf}]/u.test(v.title)) invalid();
  const title = v.title.trim().normalize('NFC');
  if (!title || [...title].length > 80 || typeof v.resolved !== 'boolean'
    || typeof v.actionable !== 'boolean' || typeof v.allowDuringQuiet !== 'boolean') invalid();
  const amount = money(v.amountCents);
  if (amount !== null && v.kind !== 'refund') invalid();
  let busy = null;
  if (v.busy != null) {
    const span = fields(v.busy, ['startAt', 'endAt']);
    const startAt = instant(span.startAt), endAt = instant(span.endAt);
    if (v.kind !== 'parking' || startAt >= endAt) invalid();
    busy = Object.freeze({startAt, endAt});
  }
  return Object.freeze({id: v.id.toLowerCase(), kind: v.kind, title, dueAt: instant(v.dueAt), resolved: v.resolved,
    amountCents: amount, actionable: v.actionable, override: v.override === null ? null : parseRule(v.override, v.kind),
    allowDuringQuiet: v.allowDuringQuiet, busy, ...(v.phone === true ? {phone: true as const} : {})});
}
export function parseReminderBook(input: unknown): ReminderBook {
  const v = fields(input, ['version', 'rules', 'quiet', 'digestAt', 'cases']);
  if (v.version !== 1 || !Array.isArray(v.cases) || v.cases.length > 24) invalid();
  const rules = fields(v.rules, ['parking', 'refund', 'file']);
  const cases = Array.from(v.cases, parseCase);
  if (new Set(cases.map(item => item.id)).size !== cases.length) invalid();
  let quiet = null;
  if (v.quiet !== null) {
    const range = fields(v.quiet, ['start', 'end']);
    const start = time(range.start), end = time(range.end);
    if (start === end) invalid();
    quiet = Object.freeze({start, end});
  }
  return Object.freeze({version: 1, rules: Object.freeze({parking: parseRule(rules.parking, 'parking'),
    refund: parseRule(rules.refund, 'refund'), file: parseRule(rules.file, 'file')}),
    quiet, digestAt: time(v.digestAt), cases: Object.freeze(cases)});
}
const profileRule = {mode: 'profile', offsetsMinutes: [0], minRefundCents: null, actionableOnly: false};
export const EMPTY_REMINDER_BOOK = parseReminderBook({version: 1, digestAt: '18:00', quiet: null,
  rules: {parking: {...profileRule, offsetsMinutes: [-15, 0]}, refund: profileRule, file: profileRule}, cases: []});

export function setReminderRule(book: ReminderBook, kind: ReminderKind, rule: ReminderRule): ReminderBook {
  return parseReminderBook({...book, rules: {...book.rules, [kind]: rule}});
}
export function upsertReminderCase(book: ReminderBook, input: ReminderCase): ReminderBook {
  const item = parseCase(input);
  const cases = [...book.cases];
  const index = cases.findIndex(existing => existing.id === item.id);
  if (index === -1) cases.push(item); else cases[index] = item;
  return parseReminderBook({...book, cases});
}
export function removeReminderCase(book: ReminderBook, id: string): ReminderBook {
  if (!isUuid(id)) invalid();
  return parseReminderBook({...book, cases: book.cases.filter(item => item.id !== id.toLowerCase())});
}

// Civil dates are formatted with an explicit calendar, Latin digits and a 00..23 hour cycle.
function clock(timezone: string): Intl.DateTimeFormat {
  if (typeof timezone !== 'string' || !timezone || timezone.length > 80) invalid();
  try {
    return new Intl.DateTimeFormat('en-GB', {timeZone: timezone, calendar: 'iso8601', numberingSystem: 'latn',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  } catch { return invalid(); }
}
function wallMinute(at: number, formatter: Intl.DateTimeFormat): string {
  const p = Object.fromEntries(formatter.formatToParts(at).map(part => [part.type, part.value]));
  return `${p.year?.padStart(4, '0')}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function wallMatches(local: string, formatter: Intl.DateTimeFormat): {matches: number[]; guesses: number[]} {
  const utc = Date.parse(local + ':00.000Z');
  // Both sides of a transition are sampled, including non-hour changes and dateline jumps.
  const guesses = new Set<number>();
  for (const delta of [-2 * day, 0, 2 * day]) {
    const sample = utc + delta;
    const offset = Date.parse(wallMinute(sample, formatter) + ':00.000Z') - sample;
    guesses.add(utc - offset);
  }
  const sorted = [...guesses].sort((a,b) => a-b);
  return {matches: sorted.filter(at => wallMinute(at, formatter) === local), guesses: sorted};
}
export function wallTimeToUtc(local: string, timezone: string): string {
  if (typeof local !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(local) || !validTime(local + ':00.000Z')) invalid();
  const {matches} = wallMatches(local, clock(timezone));
  if (matches.length === 0) throw new Error('REMINDER_LOCAL_TIME_MISSING');
  if (matches.length > 1) throw new Error('REMINDER_LOCAL_TIME_AMBIGUOUS');
  return new Date(matches[0]!).toISOString();
}
function digestSlot(start: number, target: string, formatter: Intl.DateTimeFormat): number {
  const firstDate = wallMinute(start, formatter).slice(0, 10);
  // One digest per local date. A skipped clock time moves to the first real minute after the gap.
  for (let days = 0; days < 4; days++) {
    const date = new Date(Date.parse(firstDate + 'T00:00:00Z') + days * day).toISOString().slice(0, 10);
    const local = date + 'T' + target;
    const {matches, guesses} = wallMatches(local, formatter);
    let at = matches[0];
    if (at === undefined) {
      const end = guesses[guesses.length - 1]!;
      for (let cursor = guesses[0]!; cursor <= end; cursor += minute) {
        const shown = wallMinute(cursor, formatter);
        if (shown.startsWith(date) && shown >= local) { at = cursor; break; }
      }
    }
    if (at !== undefined && at >= start) return at;
  }
  return invalid();
}
function isQuiet(at: number, quiet: NonNullable<ReminderBook['quiet']>, formatter: Intl.DateTimeFormat): boolean {
  const local = wallMinute(at, formatter).slice(-5);
  return quiet.start < quiet.end ? local >= quiet.start && local < quiet.end : local >= quiet.start || local < quiet.end;
}

/** Preview only. No timers, sends, inferred payment, or external account access. */
export function previewReminder(book: ReminderBook, item: ReminderCase, timezone: string, now: Date): ReminderOccurrence[] {
  const cutoff = now.getTime();
  if (!Number.isFinite(cutoff)) invalid();
  const effective = item.override ?? book.rules[item.kind];
  if (item.resolved || effective.actionableOnly && !item.actionable
    || effective.minRefundCents !== null && (item.amountCents === null || item.amountCents < effective.minRefundCents)) return [];
  const formatter = clock(timezone);
  const due = Date.parse(item.dueAt);
  const lead = effective.overlapLeadMinutes;
  let reason: 'scheduled' | 'overlap' = 'scheduled';
  let times: number[];
  if (lead != null) {
    if (!item.busy || due < Date.parse(item.busy.startAt) || due >= Date.parse(item.busy.endAt)) return [];
    times = [Date.parse(item.busy.startAt) - lead * minute];
    reason = 'overlap';
  } else {
    times = effective.offsetsMinutes.map(offset => due + offset * minute);
  }
  // Offsets can converge on the same digest. Expired slots never replay on the next app visit.
  const occurrences = new Map<number, ReminderOccurrence>();
  for (const trigger of times) {
    const at = effective.mode === 'digest' ? digestSlot(trigger, book.digestAt, formatter) : trigger;
    if (at < cutoff || occurrences.has(at)) continue;
    const muted = effective.mode !== 'profile' && !item.allowDuringQuiet && book.quiet !== null && isQuiet(at, book.quiet, formatter);
    occurrences.set(at, {at: new Date(at).toISOString(), mode: muted ? 'profile' : effective.mode, reason: muted ? 'quiet' : reason});
  }
  return [...occurrences.values()].sort((a,b) => a.at.localeCompare(b.at));
}
