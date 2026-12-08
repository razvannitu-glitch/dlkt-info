import { hasPhoneBinding, mountPushControls } from './personal-reminders-push.js';
import { getLocale } from './i18n-browser.js';
import { EMPTY_REMINDER_BOOK, parseReminderBook, previewReminder, removeReminderCase, upsertReminderCase } from './personal-reminders.js';
import { reminderEnglish, reminderRomanian } from './personal-reminders-copy.js';
import { additionalReminderCopy } from './personal-reminders-languages.js';
import { upcomingReminderGroups } from './personal-reminders-agenda.js';
import { button, channelLabel, dateNode, editCase, editHours, editRule, element, labelNode, nextDeviceOccurrence, reminderKinds, times, updateDate } from './personal-reminders-form.js';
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
    let owner = null, zone = 'UTC', pushAvailable = false, deviceActive = false, version = 0, active = null, current = null;
    let overviewVisible = false;
    let timelineTimer;
    let visibleTimeline = null;
    function stopTimeline() {
        window.clearTimeout(timelineTimer);
        timelineTimer = undefined;
        visibleTimeline = null;
    }
    let setupCaseId = null;
    let push = null;
    const deviceHost = element('div');
    deviceHost.id = 'reminder-device';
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
        stopTimeline();
        overviewVisible = false;
        setupCaseId = null;
        version++;
        active?.abort();
        active = null;
        current = null;
        body.replaceChildren();
        message(null);
        host.setAttribute('aria-busy', 'false');
    }
    function clear() {
        owner = null;
        cancel();
        push?.clear();
        push = null;
        deviceActive = false;
        pushAvailable = false;
        deviceHost.replaceChildren();
        host.hidden = true;
        host.replaceChildren();
    }
    function formatAmount(cents) {
        return new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'EUR' }).format(cents / 100);
    }
    function appendAmount(parent, item) {
        if (item.kind !== 'refund' || item.amountCents === null)
            return;
        const amount = element('bdi', formatAmount(item.amountCents));
        amount.className = 'reminder-amount';
        amount.dataset.reminderCents = String(item.amountCents);
        parent.append(' · ', amount);
    }
    function refreshLanguage() {
        if (!owner)
            return;
        host.lang = getLocale();
        push?.refreshLanguage();
        for (const time of host.querySelectorAll('time[datetime]'))
            updateDate(time, zone, getLocale());
        for (const amount of host.querySelectorAll('[data-reminder-cents]')) {
            amount.textContent = formatAmount(Number(amount.dataset.reminderCents));
        }
        for (const text of host.querySelectorAll('[data-reminder-copy]')) {
            const key = text.dataset.reminderCopy;
            if (key && Object.prototype.hasOwnProperty.call(reminderEnglish, key))
                text.textContent = translate(key);
        }
        host.querySelector('#reminder-case-form')?.dispatchEvent(new Event('dlkt-reminder-language'));
    }
    function header() {
        host.replaceChildren();
        host.lang = getLocale();
        host.hidden = false;
        host.classList.add('reminder-panel');
        const head = node('h2', 'trackHeading');
        head.id = 'reminder-heading';
        host.setAttribute('aria-labelledby', head.id);
        host.append(head, status, body);
    }
    function valid(ticket, id) {
        return owner === id && version === ticket && !document.hidden && document.hasFocus();
    }
    async function synchronize(next, caseId, needsSetup = false) {
        const id = owner, expected = current?.revision ?? null;
        const wasOpen = caseId !== undefined && current?.value.cases.some(item => item.id === caseId && !item.resolved);
        if (!id || active || document.hidden || !document.hasFocus() || (next !== undefined && !current))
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
            const savedCase = caseId ? result.value.cases.find(item => item.id === caseId) : undefined;
            current = result;
            setupCaseId = needsSetup && savedCase && pushAvailable ? savedCase.id : null;
            render();
            message(next ? (savedCase && !savedCase.phone ? 'savedProfileOnly' : 'saved') : null);
            if (wasOpen && savedCase?.resolved) {
                message(null);
                const reopen = action('reopen', () => {
                    if (current !== result || !valid(ticket, id))
                        return;
                    void synchronize(upsertReminderCase(result.value, { ...savedCase, resolved: false }));
                });
                status.append(element('bdi', savedCase.title), ' · ', node('span', 'resolved'), ' ', reopen);
            }
            else if (savedCase?.phone && deviceActive) {
                const nextAlert = nextDeviceOccurrence(result.value, savedCase, zone);
                if (nextAlert) {
                    message(null);
                    status.append(node('span', 'savedDeviceAlert'), ' · ', dateNode(nextAlert.at, zone));
                }
            }
            if (next) {
                const heading = host.querySelector('h2');
                if (heading) {
                    heading.tabIndex = -1;
                    heading.focus({ preventScroll: true });
                    heading.scrollIntoView?.({ block: 'nearest' });
                }
            }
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
        stopTimeline();
        overviewVisible = true;
        function editItem(kind, item, preferPhone = false) {
            setupCaseId = null;
            screen(editCase(book, kind, item, zone, translate, stage, report, (candidate, caseId, needsSetup) => void synchronize(candidate, caseId, needsSetup), deviceActive, pushAvailable, preferPhone));
        }
        function enableCase(item) {
            if (!id || !valid(ticket, id) || snapshot !== current || !pushAvailable || item.resolved)
                return;
            if (!deviceActive) {
                setupCaseId = item.id;
                message(null);
                render();
                const heading = body.querySelector('#reminder-setup h3');
                if (heading) {
                    heading.tabIndex = -1;
                    heading.focus();
                }
                return;
            }
            const rule = item.override ?? book.rules[item.kind];
            const optedIn = { ...item, phone: true,
                override: rule.mode === 'profile' ? { ...rule, mode: 'alert' } : item.override };
            const candidate = upsertReminderCase(book, optedIn);
            if (!nextDeviceOccurrence(candidate, optedIn, zone)) {
                editItem(item.kind, item, true);
                return;
            }
            void synchronize(candidate, item.id);
        }
        function enableButton(item, primary = false) {
            const enable = action('resumeAlert', () => enableCase(item), primary);
            enable.dataset.resumeReminder = item.id;
            return enable;
        }
        const setup = setupCaseId ? book.cases.find(item => item.id === setupCaseId && !item.resolved) : undefined;
        push?.setCaseSetup(!!setup);
        if (setup) {
            const section = element('section');
            section.id = 'reminder-setup';
            section.className = 'reminder-setup';
            section.append(element('h3', setup.title), dateNode(setup.dueAt, zone));
            section.append(deviceHost);
            if (deviceActive) {
                const enable = enableButton(setup, true);
                enable.id = 'reminder-resume';
                section.append(enable);
            }
            const back = action('trackHeading', () => { setupCaseId = null; message(null); render(); });
            back.className = 'reminder-back';
            section.append(back);
            body.append(section);
            return;
        }
        function resolveItem(item) {
            const key = item.resolved ? 'reopen' : 'resolve';
            stage(upsertReminderCase(book, { ...item, resolved: !item.resolved }), translate(key) + ' · ' + item.title);
        }
        function finishItem(item) {
            if (!id || !valid(ticket, id) || current !== snapshot || item.resolved)
                return;
            void synchronize(upsertReminderCase(book, { ...item, resolved: true }), item.id);
        }
        const chronological = [...book.cases].sort((left, right) => left.dueAt.localeCompare(right.dueAt));
        const openCases = chronological.filter(item => !item.resolved);
        const needsDevice = (item) => pushAvailable && !item.phone && !item.resolved && Date.parse(item.dueAt) > Date.now();
        function caseAction(item) {
            if (item.kind === 'refund')
                return action('refundReceived', () => finishItem(item));
            return action(item.kind === 'parking' ? 'parkingTime' : 'edit', () => editItem(item.kind, item));
        }
        function appendActions(line, item, showCaseAction) {
            const controls = element('div');
            controls.className = 'reminder-actions';
            if (showCaseAction)
                controls.append(caseAction(item));
            if (needsDevice(item))
                controls.append(enableButton(item));
            if (controls.childNodes.length)
                line.append(controls);
        }
        const timeline = element('div');
        timeline.className = 'reminder-timeline';
        let waitingForFocus = false;
        timeline.addEventListener('focusout', event => {
            if (!waitingForFocus || visibleTimeline !== timeline || (event.relatedTarget instanceof Node && timeline.contains(event.relatedTarget)))
                return;
            waitingForFocus = false;
            timelineTimer = window.setTimeout(refreshTimeline, 0);
        });
        function refreshTimeline() {
            if (visibleTimeline !== timeline || !overviewVisible || setupCaseId || snapshot !== current || !id || !valid(ticket, id))
                return;
            window.clearTimeout(timelineTimer);
            timelineTimer = undefined;
            const now = new Date(), cutoff = now.toISOString();
            const next = upcomingReminderGroups(book, zone, now, true)[0];
            const upcoming = openCases.find(item => item.dueAt > cutoff);
            const scheduled = new Set(next?.cases.map(item => item.id));
            const sections = [];
            if (next) {
                const agenda = element('section');
                agenda.id = 'reminder-agenda';
                agenda.className = 'reminder-next';
                agenda.append(node('h3', 'nextAlert'), dateNode(next.at, zone));
                for (const item of next.cases) {
                    const line = element('div');
                    line.className = 'reminder-due-item';
                    line.append(element('bdi', item.title));
                    appendAmount(line, item);
                    line.append(' · ', node('span', channelLabel(item, next.mode, deviceActive)));
                    if ((item.override ?? book.rules[item.kind]).overlapLeadMinutes != null)
                        line.append(' · ', node('span', 'overlap'));
                    if (item.dueAt !== next.at) {
                        const due = element('div');
                        due.className = 'reminder-context';
                        due.append(node('span', 'deadline'), ' · ', dateNode(item.dueAt, zone));
                        line.append(due);
                    }
                    appendActions(line, item, next.cases.length === 1);
                    agenda.append(line);
                }
                sections.push({ at: next.at, section: agenda });
            }
            if (upcoming && !scheduled.has(upcoming.id)) {
                const deadline = element('section');
                deadline.id = 'reminder-next-deadline';
                deadline.className = 'reminder-next';
                deadline.append(node('h3', 'nextDeadline'), dateNode(upcoming.dueAt, zone));
                const line = element('div');
                line.className = 'reminder-due-item';
                line.append(element('bdi', upcoming.title));
                appendAmount(line, upcoming);
                appendActions(line, upcoming, true);
                deadline.append(line);
                sections.push({ at: upcoming.dueAt, section: deadline });
            }
            const items = sections.sort((a, b) => a.at.localeCompare(b.at)).map(row => row.section);
            // A missed parking session is history. An overdue refund or file can still need attention.
            const overdue = openCases.filter(item => item.kind !== 'parking' && item.dueAt <= cutoff && !scheduled.has(item.id)).reverse().slice(0, 2);
            if (overdue.length) {
                const section = element('section');
                section.id = 'reminder-overdue';
                section.append(node('h3', 'dueFollowUp'));
                for (const item of overdue) {
                    const line = element('div');
                    line.className = 'reminder-followup';
                    line.dataset.followupId = item.id;
                    const title = element('strong');
                    title.append(element('bdi', item.title));
                    appendAmount(title, item);
                    line.append(title, dateNode(item.dueAt, zone), action(item.kind === 'refund' ? 'refundReceived' : 'resolve', () => finishItem(item)));
                    section.append(line);
                }
                items.push(section);
            }
            timeline.replaceChildren(...items);
            timeline.hidden = items.length === 0;
            const nextChange = [next?.at, upcoming?.dueAt].filter((at) => !!at).sort()[0];
            if (nextChange) {
                // Refresh the visible dates locally. No delivery, account read or user action occurs here.
                const delay = Math.min(2_147_000_000, Math.max(1, Date.parse(nextChange) - now.getTime() + 1));
                timelineTimer = window.setTimeout(() => {
                    if (document.activeElement && timeline.contains(document.activeElement)) {
                        waitingForFocus = true;
                    }
                    else
                        refreshTimeline();
                }, delay);
            }
        }
        if (openCases.length) {
            visibleTimeline = timeline;
            body.append(timeline);
            refreshTimeline();
        }
        const start = element('div');
        start.id = 'reminder-start';
        if (book.cases.length < 24) {
            const label = node('h3', 'chooseKind');
            const choices = element('div');
            choices.className = 'reminder-choices';
            const labels = { parking: 'startParking', refund: 'startRefund', file: 'startFile' };
            const symbols = { parking: 'P', refund: '↩︎', file: '◷' };
            for (const kind of reminderKinds) {
                const add = element('button');
                add.type = 'button';
                add.id = 'reminder-add-' + kind;
                const symbol = element('span', symbols[kind]);
                symbol.className = 'reminder-symbol';
                symbol.setAttribute('aria-hidden', 'true');
                const arrow = element('span', '›');
                arrow.className = 'reminder-arrow';
                arrow.setAttribute('aria-hidden', 'true');
                add.append(symbol, node('span', labels[kind]), arrow);
                add.addEventListener('click', () => editItem(kind, null));
                choices.append(add);
            }
            start.append(label, choices);
        }
        else
            start.append(node('p', 'casesLimit'));
        body.append(start);
        function screen(form) {
            stopTimeline();
            overviewVisible = false;
            message(null);
            body.replaceChildren(form, action('cancel', () => { message(null); render(); }));
            const heading = form.querySelector('h3');
            if (heading) {
                heading.tabIndex = -1;
                heading.focus();
            }
        }
        function stage(candidate, description, caseId, needsSetup = false) {
            if (!valid(ticket, id) || current !== snapshot)
                return;
            const normalized = parseReminderBook(candidate), previous = Array.from(body.childNodes);
            const wasOverview = overviewVisible;
            stopTimeline();
            overviewVisible = false;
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
                    entry.append(element('strong', item.title), ' · ', dateNode(item.dueAt, zone), times(normalized, item, zone, translate, deviceActive));
                    body.append(entry);
                }
            }
            body.append(action('save', () => void synchronize(normalized, caseId, needsSetup), true), action('discard', () => { message(null); if (wasOverview) {
                render();
                return;
            } body.replaceChildren(...previous); refreshLanguage(); }));
        }
        const preferences = element('details');
        preferences.id = 'reminder-preferences';
        preferences.append(node('summary', 'preferences'));
        for (const kind of reminderKinds) {
            const entry = element('div');
            entry.className = 'device-options';
            const edit = action('edit', () => screen(editRule(book, kind, translate, stage, report)));
            edit.id = 'reminder-rule-' + kind;
            entry.append(node('strong', kind), ruleSummary(book.rules[kind]), edit);
            preferences.append(entry);
        }
        const hours = action('edit', () => screen(editHours(book, translate, stage, report)));
        hours.id = 'reminder-edit-hours';
        const timePrefs = element('div');
        timePrefs.append(node('strong', 'quiet'), ' ', book.quiet ? book.quiet.start + '–' + book.quiet.end : '—', ' · ', node('span', 'summaryAt'), ' ', book.digestAt, ' ', hours);
        preferences.append(timePrefs);
        if (!pushAvailable) {
            const preview = node('small', 'previewOnly');
            preview.className = 'privacy-note';
            preferences.append(preview);
        }
        const cases = element('details');
        cases.id = 'reminder-cases';
        cases.append(node('summary', 'seeAllTracked'));
        for (const item of [...openCases, ...chronological.filter(item => item.resolved)]) {
            const card = element('article');
            card.className = 'device-options';
            card.dataset.reminderId = item.id;
            const title = element('h4', item.title);
            title.dir = 'auto';
            appendAmount(title, item);
            card.append(title, node('span', item.kind), ' · ', dateNode(item.dueAt, zone));
            if (item.resolved)
                card.append(' · ', node('strong', 'resolved'));
            card.append(times(book, item, zone, translate, deviceActive));
            const controls = element('div');
            controls.className = 'memory-controls';
            if (needsDevice(item))
                controls.append(enableButton(item));
            controls.append(action('edit', () => editItem(item.kind, item)), action(item.resolved ? 'reopen' : 'resolve', () => resolveItem(item)), action('remove', () => stage(removeReminderCase(book, item.id), translate('remove') + ' · ' + item.title)));
            card.append(controls);
            cases.append(card);
        }
        if (book.cases.length)
            body.append(cases);
        body.append(preferences);
        if (pushAvailable || hasPhoneBinding(id))
            preferences.append(deviceHost);
    }
    return { clear, refreshLanguage, show(id, timezone, enablePush = false) {
            if (owner === id && zone === timezone && pushAvailable === enablePush)
                return;
            clear();
            owner = id;
            zone = timezone;
            pushAvailable = enablePush;
            header();
            if (enablePush || hasPhoneBinding(id)) {
                push = mountPushControls(deviceHost, id, requireOwner, activeOnDevice => {
                    if (owner !== id)
                        return;
                    deviceActive = activeOnDevice;
                    if (current && overviewVisible)
                        render();
                    else
                        body.querySelector('#reminder-case-form')?.dispatchEvent(new CustomEvent('dlkt-device-state', { detail: activeOnDevice }));
                }, enablePush);
            }
            void synchronize();
        } };
}
