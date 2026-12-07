import { getLocale } from './i18n-browser.js';
import { EMPTY_REMINDER_BOOK, parseReminderBook, previewReminder, removeReminderCase, upsertReminderCase } from './personal-reminders.js';
import { reminderEnglish, reminderRomanian } from './personal-reminders-copy.js';
import { additionalReminderCopy } from './personal-reminders-languages.js';
import { upcomingReminderGroups } from './personal-reminders-agenda.js';
import { button, dateNode, editCase, editHours, editRule, element, labelNode, reminderKinds, times } from './personal-reminders-form.js';
const VERSION = 'wallet-reminders-v1';
const USABLE_REVISION = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const MAX_RESPONSE_BYTES = 65_536;
class ReminderHttpError extends Error {
    status;
    constructor(status) {
        super('REMINDER_HTTP_ERROR');
        this.status = status;
    }
}
function parseSnapshot(raw) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || !('version' in raw) || raw.version !== VERSION ||
        !('value' in raw) || !('revision' in raw) || Object.keys(raw).length !== 3 ||
        (raw.revision !== null && (typeof raw.revision !== 'string' || !USABLE_REVISION.test(raw.revision))))
        throw Error('REMINDER_RESPONSE_INVALID');
    const value = parseReminderBook(raw.value);
    if (raw.revision === null && JSON.stringify(value) !== JSON.stringify(parseReminderBook(EMPTY_REMINDER_BOOK)))
        throw Error('REMINDER_RESPONSE_INVALID');
    return { revision: raw.revision, value };
}
async function readSnapshot(response) {
    if (!response.ok) {
        await response.body?.cancel();
        throw new ReminderHttpError(response.status);
    }
    if (!/^application\/json(?:\s*;|$)/iu.test(response.headers.get('Content-Type') ?? '') || Number(response.headers.get('Content-Length')) > MAX_RESPONSE_BYTES) {
        await response.body?.cancel();
        throw Error('REMINDER_RESPONSE_INVALID');
    }
    const reader = response.body?.getReader();
    if (!reader)
        throw Error('REMINDER_RESPONSE_INVALID');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0, body = '';
    try {
        while (true) {
            const part = await reader.read();
            if (part.done)
                break;
            size += part.value.byteLength;
            if (size > MAX_RESPONSE_BYTES) {
                await reader.cancel();
                throw Error('REMINDER_RESPONSE_INVALID');
            }
            body += decoder.decode(part.value, { stream: true });
        }
        body += decoder.decode();
    }
    finally {
        reader.releaseLock();
    }
    return parseSnapshot(JSON.parse(body));
}
async function request(owner, signal, put) {
    return readSnapshot(await fetch('/api/wallet', {
        method: put ? 'PUT' : 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-DLKT-Info-Request': VERSION, 'X-DLKT-Info-Owner': owner },
        ...(put ? { body: JSON.stringify(put) } : {}),
    }));
}
export function createReminderPanel(host, requireOwner, onOwnerLost) {
    let owner = null, zone = 'UTC', opened = false, version = 0, active = null, current = null;
    const translate = (key) => {
        const locale = getLocale();
        return locale === 'ro' ? reminderRomanian[key] : locale === 'en' ? reminderEnglish[key] : additionalReminderCopy(locale, key) ?? reminderEnglish[key];
    };
    const node = (tag, key) => labelNode(tag, key, translate);
    const action = (key, fn, primary = false) => button(key, translate, fn, primary);
    const body = element('div'), status = element('p');
    status.id = 'reminder-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    body.id = 'reminder-content';
    function message(key) {
        if (key) {
            status.dataset.reminderCopy = key;
            status.textContent = translate(key);
        }
        else {
            delete status.dataset.reminderCopy;
            status.textContent = '';
        }
    }
    function cancel() {
        version++;
        active?.abort();
        active = null;
        current = null;
        body.replaceChildren();
        message(null);
        host.setAttribute('aria-busy', 'false');
    }
    function clear() {
        cancel();
        opened = false;
        owner = null;
        host.hidden = true;
        host.replaceChildren();
    }
    function refreshLanguage() {
        if (!owner)
            return;
        host.lang = getLocale();
        for (const text of host.querySelectorAll('[data-reminder-copy]')) {
            const key = text.dataset.reminderCopy;
            if (key && Object.prototype.hasOwnProperty.call(reminderEnglish, key))
                text.textContent = translate(key);
        }
    }
    function header() {
        host.replaceChildren();
        host.lang = getLocale();
        host.hidden = false;
        const head = node('h2', 'heading');
        head.id = 'reminder-heading';
        host.setAttribute('aria-labelledby', head.id);
        const toggle = action(opened ? 'close' : 'open', () => {
            if (opened) {
                cancel();
                opened = false;
                header();
            }
            else {
                opened = true;
                header();
                void synchronize();
            }
        });
        toggle.id = 'reminder-toggle';
        toggle.setAttribute('aria-expanded', String(opened));
        toggle.setAttribute('aria-controls', body.id);
        body.hidden = !opened;
        host.append(head, toggle, status, body);
        if (opened) {
            const note = node('p', 'previewOnly');
            note.className = 'privacy-note';
            head.after(note);
            const timezone = node('span', 'fromZone');
            const noteZone = element('p');
            noteZone.append(timezone, ' · ', zone);
            note.after(noteZone);
        }
    }
    function valid(ticket, id) {
        return owner === id && version === ticket && opened && !document.hidden && document.hasFocus();
    }
    async function synchronize(next) {
        const id = owner, expected = current?.revision ?? null;
        if (!id || !opened || active || document.hidden || !document.hasFocus() || (next !== undefined && !current))
            return;
        cancel();
        const ticket = version, controller = new AbortController();
        active = controller;
        const timeout = window.setTimeout(() => controller.abort(), 25_000);
        let checkingOwner = false;
        host.setAttribute('aria-busy', 'true');
        message(next ? 'saving' : 'loading');
        try {
            let receipt = null;
            if (next) {
                receipt = await request(id, controller.signal, { expectedRevision: expected, value: next });
                if (!valid(ticket, id))
                    return;
                controller.signal.throwIfAborted();
                if (!receipt.revision || receipt.revision === expected || JSON.stringify(receipt.value) !== JSON.stringify(next))
                    throw Error('REMINDER_UNCONFIRMED');
            }
            const result = await request(id, controller.signal);
            if (!valid(ticket, id))
                return;
            controller.signal.throwIfAborted();
            if (receipt && (result.revision !== receipt.revision || JSON.stringify(result.value) !== JSON.stringify(receipt.value)))
                throw new ReminderHttpError(409);
            checkingOwner = true;
            await requireOwner(id, controller.signal);
            checkingOwner = false;
            if (!valid(ticket, id))
                return;
            controller.signal.throwIfAborted();
            current = result;
            render();
            message(next ? 'saved' : null);
        }
        catch (error) {
            if (!valid(ticket, id))
                return;
            if (error instanceof ReminderHttpError && error.status === 409) {
                // A stale revision and a changed session both use 409 on this endpoint.
                // Keep the Wallet visible only after a fresh same-owner readback.
                try {
                    await requireOwner(id, controller.signal);
                    controller.signal.throwIfAborted();
                }
                catch {
                    if (valid(ticket, id)) {
                        clear();
                        onOwnerLost();
                    }
                    return;
                }
                if (!valid(ticket, id))
                    return;
            }
            else if (checkingOwner || error instanceof ReminderHttpError && (error.status === 401 || error.status === 403)) {
                clear();
                onOwnerLost();
                return;
            }
            current = null;
            body.replaceChildren(action('retry', () => void synchronize()));
            message(error instanceof ReminderHttpError && error.status === 409 ? 'conflict' : next ? 'unconfirmed' : 'unavailable');
        }
        finally {
            window.clearTimeout(timeout);
            if (ticket === version && active === controller) {
                active = null;
                host.setAttribute('aria-busy', 'false');
            }
        }
    }
    function ruleSummary(rule) {
        const summary = element('p');
        summary.append(node('span', rule.mode));
        if (rule.overlapLeadMinutes != null) {
            summary.append(' · ', node('span', 'overlapLead'), ' ', String(rule.overlapLeadMinutes));
        }
        else
            for (const offset of rule.offsetsMinutes) {
                summary.append(' · ');
                if (offset !== 0)
                    summary.append(String(Math.abs(offset)), ' ', node('span', 'minutes'), ' ');
                summary.append(node('span', offset < 0 ? 'before' : offset > 0 ? 'after' : 'at'));
            }
        if (rule.minRefundCents !== null)
            summary.append(' · ', node('span', 'minimum'), ' ', (rule.minRefundCents / 100).toFixed(2));
        if (rule.actionableOnly)
            summary.append(' · ', node('span', 'actionableOnly'));
        return summary;
    }
    function report(error) {
        const code = error instanceof Error ? error.message : '';
        message(code === 'REMINDER_LOCAL_TIME_MISSING' ? 'missingTime' : code === 'REMINDER_LOCAL_TIME_AMBIGUOUS' ? 'ambiguousTime' : 'invalid');
    }
    function render() {
        const snapshot = current, id = owner, ticket = version;
        if (!snapshot || !id || !valid(ticket, id))
            return;
        const book = snapshot.value;
        body.replaceChildren();
        const agenda = element('section');
        agenda.id = 'reminder-agenda';
        agenda.append(node('h3', 'upcoming'));
        const groups = upcomingReminderGroups(book, zone, new Date());
        if (!groups.length) {
            agenda.append(node('p', 'zero'));
        }
        else {
            const list = element('ol');
            for (const group of groups.slice(0, 5)) {
                const row = element('li');
                row.append(dateNode(group.at, zone), ' · ', node('span', group.mode));
                for (const item of group.cases) {
                    const title = element('bdi', item.title);
                    row.append(' · ', title);
                }
                list.append(row);
            }
            agenda.append(list);
        }
        body.append(agenda, node('h3', 'rules'));
        function screen(form) {
            message(null);
            body.replaceChildren(form, action('cancel', () => { message(null); render(); }));
        }
        function stage(candidate, description) {
            if (!valid(ticket, id) || current !== snapshot)
                return;
            const normalized = parseReminderBook(candidate), previous = Array.from(body.childNodes);
            message('confirm');
            body.replaceChildren(element('h3', description));
            if (book.digestAt !== normalized.digestAt || JSON.stringify(book.quiet) !== JSON.stringify(normalized.quiet)) {
                const hours = node('span', 'summaryAt');
                body.append(hours, ' ', normalized.digestAt, ' · ', node('span', 'quiet'));
                body.append(normalized.quiet ? ' ' + normalized.quiet.start + '–' + normalized.quiet.end : ' —');
            }
            for (const kind of reminderKinds) {
                if (JSON.stringify(book.rules[kind]) !== JSON.stringify(normalized.rules[kind]))
                    body.append(ruleSummary(normalized.rules[kind]));
            }
            const now = new Date();
            for (const item of normalized.cases) {
                const old = book.cases.find(other => other.id === item.id);
                const changed = !old || JSON.stringify(old) !== JSON.stringify(item)
                    || JSON.stringify(previewReminder(book, old, zone, now)) !== JSON.stringify(previewReminder(normalized, item, zone, now));
                if (changed) {
                    const entry = element('div');
                    entry.dataset.reminderImpact = item.id;
                    entry.append(element('strong', item.title), ' · ', dateNode(item.dueAt, zone), times(normalized, item, zone, translate));
                    body.append(entry);
                }
            }
            body.append(action('save', () => void synchronize(normalized), true), action('discard', () => { message(null); body.replaceChildren(...previous); refreshLanguage(); }));
        }
        for (const kind of reminderKinds) {
            const entry = element('div');
            entry.className = 'device-options';
            const edit = action('edit', () => screen(editRule(book, kind, translate, stage, report)));
            edit.id = 'reminder-rule-' + kind;
            entry.append(node('strong', kind), ruleSummary(book.rules[kind]), edit);
            body.append(entry);
        }
        const hours = action('edit', () => screen(editHours(book, translate, stage, report)));
        hours.id = 'reminder-edit-hours';
        const timePrefs = element('div');
        timePrefs.append(node('strong', 'quiet'), ' ', book.quiet ? book.quiet.start + '–' + book.quiet.end : '—', ' · ', node('span', 'summaryAt'), ' ', book.digestAt, ' ', hours);
        body.append(timePrefs, node('h3', 'cases'));
        if (!book.cases.length)
            body.append(node('p', 'empty'));
        for (const item of book.cases) {
            const card = element('article');
            card.className = 'device-options';
            card.dataset.reminderId = item.id;
            const title = element('h4', item.title);
            title.dir = 'auto';
            card.append(title, node('span', item.kind), ' · ', dateNode(item.dueAt, zone));
            if (item.resolved)
                card.append(' · ', node('strong', 'resolved'));
            card.append(times(book, item, zone, translate));
            const controls = element('div');
            controls.className = 'memory-controls';
            controls.append(action('edit', () => screen(editCase(book, item.kind, item, zone, translate, stage, report))), action(item.resolved ? 'reopen' : 'resolve', () => stage(upsertReminderCase(book, { ...item, resolved: !item.resolved }), translate(item.resolved ? 'reopen' : 'resolve') + ' · ' + item.title)), action('remove', () => stage(removeReminderCase(book, item.id), translate('remove') + ' · ' + item.title)));
            card.append(controls);
            body.append(card);
        }
        if (book.cases.length >= 24) {
            body.append(node('p', 'casesLimit'));
            return;
        }
        const newCases = element('fieldset');
        newCases.append(node('legend', 'add'));
        for (const kind of reminderKinds) {
            const add = action(kind, () => screen(editCase(book, kind, null, zone, translate, stage, report)));
            add.id = 'reminder-add-' + kind;
            newCases.append(add);
        }
        body.append(newCases);
    }
    return { clear, refreshLanguage, show(id, timezone) {
            if (owner === id && zone === timezone)
                return;
            clear();
            owner = id;
            zone = timezone;
            header();
        } };
}
