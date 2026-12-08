import { getLocale } from './i18n-browser.js';
import { parseReminderBook, previewReminder, setReminderRule, upsertReminderCase, wallTimeToUtc } from './personal-reminders.js';
import { deviceInstallGuidance } from './personal-reminders-push.js';
export const reminderKinds = ['parking', 'refund', 'file'];
const modes = ['profile', 'digest', 'alert'];
const quickOffsets = { at: [0], lead15: [-15], lead60: [-60], leadDay: [-1440], lead15AndDue: [-15, 0] };
export function element(tag, text = '') {
    const node = document.createElement(tag);
    if (text)
        node.textContent = text;
    return node;
}
export function labelNode(tag, key, t) {
    const node = element(tag, t(key));
    node.dataset.reminderCopy = key;
    return node;
}
export function button(key, t, act, primary = false) {
    const node = labelNode('button', key, t);
    node.type = 'button';
    node.className = primary ? 'primary' : 'secondary';
    node.addEventListener('click', act);
    return node;
}
function field(label, control, t) {
    const wrap = element('label');
    wrap.className = 'field';
    wrap.append(labelNode('span', label, t), control);
    return wrap;
}
function input(id, type, value = '') {
    const node = element('input');
    node.id = 'reminder-' + id;
    node.type = type;
    node.value = value;
    return node;
}
function check(id, value) {
    const node = input(id, 'checkbox');
    node.checked = value;
    return node;
}
function numeric(id, value, min, max, step = 1) {
    const node = input(id, 'number', value);
    node.min = String(min);
    node.max = String(max);
    node.step = String(step);
    return node;
}
function options(id, choices, current, text, t) {
    const node = element('select');
    node.id = 'reminder-' + id;
    for (const key of choices) {
        const option = labelNode('option', text(key), t);
        option.value = key;
        node.append(option);
    }
    node.value = current;
    return node;
}
function cents(value) {
    if (value.value === '')
        return null;
    if (!value.validity.valid || !Number.isFinite(value.valueAsNumber))
        throw new Error('REMINDER_BOOK_INVALID');
    return Math.round(value.valueAsNumber * 100);
}
function money(value) { return value === null ? '' : String(value / 100); }
export function localDateTime(utc, timezone) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(utc));
    const part = (key) => parts.find(item => item.type === key)?.value ?? '';
    return part('year') + '-' + part('month') + '-' + part('day') + 'T' + part('hour') + ':' + part('minute');
}
export function updateDate(node, timezone, locale, now = new Date()) {
    const instant = new Date(node.dateTime);
    const today = localDateTime(now.toISOString(), timezone).slice(0, 10);
    const date = localDateTime(node.dateTime, timezone).slice(0, 10);
    const dayOffset = (Date.parse(date) - Date.parse(today)) / 86_400_000;
    const day = Math.abs(dayOffset) <= 1
        ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(dayOffset, 'day')
        : new Intl.DateTimeFormat(locale, { timeZone: timezone, dateStyle: 'medium' }).format(instant);
    const hour = new Intl.DateTimeFormat(locale, { timeZone: timezone, hour: '2-digit', minute: '2-digit' }).format(instant);
    node.textContent = hour + ' · ' + day;
}
export function dateNode(iso, timezone) {
    const node = element('time');
    node.dateTime = iso;
    updateDate(node, timezone, getLocale());
    return node;
}
export function channelLabel(item, mode, deviceActive) {
    if (!item.phone || mode === 'profile')
        return 'profile';
    return deviceActive ? 'onPhone' : 'deviceOff';
}
export function nextDeviceOccurrence(book, item, timezone, now = new Date()) {
    return previewReminder(book, item, timezone, now).find(row => row.mode !== 'profile');
}
export function times(book, item, timezone, t, deviceActive = false) {
    const region = element('div');
    region.dataset.reminderPreview = '';
    const rows = previewReminder(book, item, timezone, new Date());
    if (!rows.length) {
        region.append(labelNode('p', 'noTimes', t));
        return region;
    }
    region.append(labelNode('strong', 'upcoming', t));
    const list = element('ul');
    for (const row of rows) {
        const line = element('li');
        line.append(dateNode(row.at, timezone), ' · ', labelNode('span', channelLabel(item, row.mode, deviceActive), t));
        if (row.reason === 'quiet')
            line.append(' · ', labelNode('span', 'quietLabel', t));
        if (row.reason === 'overlap')
            line.append(' · ', labelNode('span', 'overlap', t));
        list.append(line);
    }
    region.append(list);
    return region;
}
function ruleFields(kind, current, t, includeOverlap = true, onTimingChange) {
    const box = element('fieldset');
    const mode = options('mode', modes, current.mode, key => key, t);
    box.append(field('mode', mode, t));
    const timing = element('fieldset');
    timing.append(labelNode('legend', 'timing', t));
    const rows = element('div');
    timing.append(rows);
    const add = button('addTime', t, () => { appendOffset(0); onTimingChange?.(); });
    const readers = new Map();
    let counter = 0;
    function appendOffset(offset) {
        if (readers.size >= 3)
            return;
        const row = element('div');
        row.className = 'memory-controls';
        const ident = 'offset-' + (++counter);
        const direction = options(ident + '-when', ['before', 'at', 'after'], offset < 0 ? 'before' : offset > 0 ? 'after' : 'at', key => key, t);
        const unit = Math.abs(offset) > 0 && offset % 1440 === 0 ? 'days' : Math.abs(offset) > 0 && offset % 60 === 0 ? 'hours' : 'minutes';
        const factors = { minutes: 1, hours: 60, days: 1440 };
        const count = numeric(ident + '-count', String(offset === 0 ? 1 : Math.abs(offset) / factors[unit]), 1, 43200);
        const units = options(ident + '-unit', ['minutes', 'hours', 'days'], unit, key => key, t);
        const countField = field('interval', count, t), unitField = field('unit', units, t);
        const sync = () => {
            countField.hidden = unitField.hidden = direction.value === 'at';
            count.disabled = units.disabled = direction.value === 'at';
            count.required = !count.disabled;
            count.max = String(43200 / factors[units.value]);
        };
        direction.addEventListener('change', sync);
        units.addEventListener('change', sync);
        row.append(field('timing', direction, t), countField, unitField, button('removeTime', t, () => {
            row.remove();
            readers.delete(row);
            add.disabled = false;
            onTimingChange?.();
        }));
        readers.set(row, () => direction.value === 'at' ? 0 : (direction.value === 'before' ? -1 : 1) * count.valueAsNumber * factors[units.value]);
        rows.append(row);
        add.disabled = readers.size >= 3;
        sync();
    }
    for (const offset of current.offsetsMinutes)
        appendOffset(offset);
    timing.append(add);
    box.append(timing);
    const minimum = numeric('threshold', money(current.minRefundCents), 0, 1_000_000, 0.01);
    if (kind === 'refund')
        box.append(field('minimum', minimum, t));
    const actionableOnly = check('actionable-only', current.actionableOnly);
    if (kind === 'file')
        box.append(field('actionableOnly', actionableOnly, t));
    const overlap = check('overlap-only', includeOverlap && current.overlapLeadMinutes != null);
    const lead = numeric('overlap-lead', String(current.overlapLeadMinutes ?? 10), 0, 1440);
    if (kind === 'parking' && includeOverlap) {
        const leadField = field('overlapLead', lead, t);
        const sync = () => {
            leadField.hidden = !overlap.checked;
            lead.disabled = !overlap.checked;
            lead.required = overlap.checked;
            timing.hidden = timing.disabled = overlap.checked;
        };
        overlap.addEventListener('change', sync);
        box.append(field('overlapOnly', overlap, t), leadField);
        sync();
    }
    const readOffsets = () => kind === 'parking' && overlap.checked
        ? current.offsetsMinutes : [...readers.values()].map(read => read());
    return { fieldset: box, mode, readOffsets,
        setOffsets(offsets, inherited) {
            rows.replaceChildren();
            readers.clear();
            add.disabled = false;
            for (const offset of offsets)
                appendOffset(offset);
            if (inherited) {
                mode.value = inherited.mode;
                minimum.value = money(inherited.minRefundCents);
                actionableOnly.checked = inherited.actionableOnly;
            }
        },
        matchesPolicy(rule) {
            return mode.value === rule.mode && (kind !== 'file' || actionableOnly.checked === rule.actionableOnly)
                && (kind !== 'refund' || minimum.validity.valid && cents(minimum) === rule.minRefundCents);
        },
        read: () => ({
            mode: mode.value, offsetsMinutes: readOffsets(),
            minRefundCents: kind === 'refund' ? cents(minimum) : null, actionableOnly: kind === 'file' && actionableOnly.checked,
            overlapLeadMinutes: kind === 'parking' && overlap.checked ? lead.valueAsNumber : null,
        }),
    };
}
function saveForm(form, label, t, submit, report) {
    const save = labelNode('button', label, t);
    save.type = 'submit';
    save.className = 'primary';
    form.append(save);
    form.addEventListener('submit', event => {
        event.preventDefault();
        if (!form.reportValidity())
            return;
        try {
            submit();
        }
        catch (error) {
            report(error);
        }
    });
    return save;
}
export function editRule(book, kind, t, stage, report) {
    const form = element('form'), controls = ruleFields(kind, book.rules[kind], t);
    form.append(labelNode('h3', kind, t), controls.fieldset);
    saveForm(form, 'saveRule', t, () => stage(setReminderRule(book, kind, controls.read()), t(kind)), report);
    return form;
}
export function editHours(book, t, stage, report) {
    const form = element('form'), quiet = check('quiet', book.quiet !== null);
    const start = input('quiet-start', 'time', book.quiet?.start ?? '22:00'), end = input('quiet-end', 'time', book.quiet?.end ?? '07:00');
    const quietTimes = element('fieldset');
    quietTimes.append(field('quietStart', start, t), field('quietEnd', end, t));
    const sync = () => { quietTimes.hidden = quietTimes.disabled = !quiet.checked; };
    quiet.addEventListener('change', sync);
    sync();
    const digest = input('digest-at', 'time', book.digestAt);
    digest.required = start.required = end.required = true;
    form.append(field('summaryAt', digest, t), field('quiet', quiet, t), quietTimes);
    saveForm(form, 'saveHours', t, () => stage(parseReminderBook({ ...book, quiet: quiet.checked ? { start: start.value, end: end.value } : null, digestAt: digest.value }), t('quiet')), report);
    return form;
}
export function editCase(book, kind, existing, timezone, t, stage, report, save, deviceActive = false, pushAvailable = deviceActive, preferPhone = false) {
    const form = element('form');
    form.id = 'reminder-case-form';
    const due = input('deadline', 'datetime-local', existing ? localDateTime(existing.dueAt, timezone) : '');
    due.required = true;
    const title = input('title', 'text', existing?.title ?? '');
    title.maxLength = 160;
    const id = existing?.id ?? crypto.randomUUID();
    const effective = existing?.override ?? book.rules[kind];
    const amount = numeric('amount', money(existing?.amountCents ?? null), 0, 1_000_000, 0.01);
    const actionable = check('actionable', existing?.actionable ?? false);
    const chooseOverride = options('case-rule', ['useDefault', 'override'], existing?.override ? 'override' : 'useDefault', key => key, t);
    const controls = ruleFields(kind, effective, t, false, refreshPreview);
    const syncRule = () => { controls.fieldset.hidden = controls.fieldset.disabled = chooseOverride.value !== 'override'; };
    syncRule();
    const quietException = check('quiet-exception', existing?.allowDuringQuiet ?? false);
    const remember = check('remember-rule', false);
    const phone = input('phone', 'radio'), profile = input('profile', 'radio');
    phone.name = profile.name = 'reminder-delivery-' + id;
    phone.disabled = !pushAvailable && !deviceActive;
    phone.checked = existing?.phone === true || preferPhone && !phone.disabled;
    profile.checked = !phone.checked;
    let selectedDevice = preferPhone;
    const delivery = element('fieldset');
    delivery.id = 'reminder-delivery';
    delivery.className = 'reminder-delivery';
    delivery.append(labelNode('legend', 'deliveryChoice', t));
    for (const [key, control] of [['profile', profile], ['deviceAlerts', phone]]) {
        const label = element('label');
        label.append(control, labelNode('span', key, t));
        delivery.append(label);
    }
    const setupHint = element('p');
    setupHint.className = 'privacy-note';
    const installHint = element('p');
    installHint.className = 'privacy-note';
    const details = element('details');
    details.append(labelNode('summary', 'adjust', t));
    form.append(labelNode('h3', kind, t));
    if (kind !== 'parking')
        form.append(field(kind === 'refund' ? 'refundName' : 'fileName', title, t));
    form.append(field(kind === 'parking' ? 'parkingDue' : 'deadline', due, t));
    const quickTimes = element('div');
    quickTimes.className = 'reminder-quick-times';
    const quickLabels = [];
    if (kind === 'parking') {
        for (const minutes of [15, 30, 60]) {
            const choice = element('button');
            choice.type = 'button';
            choice.className = 'secondary';
            quickLabels.push(() => {
                const unit = minutes === 60 ? 'hour' : 'minute';
                choice.textContent = new Intl.NumberFormat(getLocale(), { style: 'unit', unit, unitDisplay: 'short', signDisplay: 'always' }).format(minutes === 60 ? 1 : minutes);
            });
            choice.addEventListener('click', () => {
                due.value = localDateTime(new Date(Date.now() + minutes * 60_000).toISOString(), timezone);
                refreshPreview();
            });
            quickTimes.append(choice);
        }
        quickLabels.forEach(update => update());
        form.append(quickTimes);
    }
    if (kind === 'refund')
        form.append(field('amount', amount, t));
    phone.addEventListener('change', () => {
        if (phone.checked) {
            profile.checked = false;
            selectedDevice = true;
            if (chooseOverride.value === 'override' && controls.mode.value === 'profile')
                controls.mode.value = 'alert';
        }
        refreshPreview();
    });
    profile.addEventListener('change', () => {
        if (profile.checked) {
            phone.checked = false;
            selectedDevice = false;
        }
        refreshPreview();
    });
    controls.mode.addEventListener('change', () => {
        if (controls.mode.value === 'profile') {
            profile.checked = true;
            phone.checked = false;
            selectedDevice = false;
        }
    });
    const timingChoices = ['keepTiming', 'at', 'lead15', 'lead60', 'leadDay'];
    if (kind === 'parking')
        timingChoices.push('lead15AndDue');
    const when = options('when', timingChoices, 'keepTiming', key => key, t);
    form.append(field('whenChoice', when, t), delivery, setupHint, installHint);
    if (kind === 'file')
        form.append(field('actionable', actionable, t));
    if (kind === 'parking')
        details.append(field('title', title, t));
    const overlap = check('overlap-only', effective.overlapLeadMinutes != null);
    const lead = numeric('overlap-lead', String(effective.overlapLeadMinutes ?? 10), 0, 1440);
    const from = input('appointment-start', 'datetime-local', existing?.busy ? localDateTime(existing.busy.startAt, timezone) : '');
    const until = input('appointment-end', 'datetime-local', existing?.busy ? localDateTime(existing.busy.endAt, timezone) : '');
    // Keep the separately saved appointment when a previous case temporarily disables overlap warnings.
    const hasAppointment = check('busy', existing?.busy != null);
    const period = element('fieldset');
    const dateAppointment = field('comparison', hasAppointment, t);
    function syncOverlap() {
        dateAppointment.hidden = overlap.checked;
        period.hidden = period.disabled = !overlap.checked && !hasAppointment.checked;
        lead.disabled = !overlap.checked;
        from.required = until.required = hasAppointment.checked || Boolean(from.value || until.value);
    }
    if (kind === 'parking') {
        lead.required = true;
        period.append(field('appointmentStart', from, t), field('appointmentEnd', until, t), field('overlapLead', lead, t));
        overlap.addEventListener('change', syncOverlap);
        hasAppointment.addEventListener('change', syncOverlap);
        from.addEventListener('input', syncOverlap);
        until.addEventListener('input', syncOverlap);
        details.append(field('overlapOnly', overlap, t), dateAppointment, period);
        syncOverlap();
    }
    function setOverlap(minutes) {
        if (overlap.checked && (from.value || until.value))
            hasAppointment.checked = true;
        overlap.checked = minutes != null;
        if (minutes != null)
            lead.value = String(minutes);
        syncOverlap();
    }
    let customOverlap = effective.overlapLeadMinutes;
    chooseOverride.addEventListener('change', () => {
        if (chooseOverride.value === 'useDefault') {
            customOverlap = overlap.checked ? lead.valueAsNumber : null;
            setOverlap(book.rules[kind].overlapLeadMinutes);
        }
        else
            setOverlap(customOverlap);
        syncRule();
        refreshPreview();
    });
    function applyTiming(choice) {
        const inherited = chooseOverride.value === 'useDefault' ? book.rules[kind] : undefined;
        const original = choice === 'keepTiming';
        controls.setOffsets(original ? effective.offsetsMinutes : quickOffsets[choice], inherited);
        setOverlap(original ? effective.overlapLeadMinutes : null);
        chooseOverride.value = original && !existing?.override && controls.matchesPolicy(effective) ? 'useDefault' : 'override';
        syncRule();
        refreshPreview();
    }
    when.addEventListener('change', () => applyTiming(when.value));
    details.append(field('rules', chooseOverride, t), controls.fieldset);
    if (book.quiet || existing?.allowDuringQuiet)
        details.append(field('allowQuiet', quietException, t));
    details.append(field('rememberRule', remember, t));
    function values() {
        const chosen = chooseOverride.value === 'override' ? controls.read() : book.rules[kind];
        const optIn = phone.checked && (deviceActive || existing?.phone === true);
        const mode = phone.checked && chosen.mode === 'profile' ? 'alert' : chosen.mode;
        const rule = { ...chosen, mode, overlapLeadMinutes: kind === 'parking' && overlap.checked ? lead.valueAsNumber : null };
        const useDefault = chooseOverride.value === 'useDefault' && rule.mode === book.rules[kind].mode && rule.overlapLeadMinutes === book.rules[kind].overlapLeadMinutes;
        const base = remember.checked ? setReminderRule(book, kind, rule) : book;
        const item = { id, kind, ...(optIn && rule.mode !== 'profile' ? { phone: true } : {}), title: title.value.trim() || t(kind), dueAt: wallTimeToUtc(due.value, timezone),
            resolved: existing?.resolved ?? false, amountCents: kind === 'refund' ? cents(amount) : null, actionable: kind === 'file' && actionable.checked,
            override: remember.checked || useDefault ? null : rule, allowDuringQuiet: quietException.checked,
            busy: kind === 'parking' && (hasAppointment.checked || overlap.checked && Boolean(from.value || until.value))
                ? { startAt: wallTimeToUtc(from.value, timezone), endAt: wallTimeToUtc(until.value, timezone) } : null };
        return { item, candidate: upsertReminderCase(base, item) };
    }
    const preview = element('div');
    preview.id = 'reminder-live-preview';
    preview.setAttribute('aria-live', 'polite');
    const fixTime = button('atDeadline', t, () => {
        remember.checked = false;
        applyTiming('at');
        controls.mode.value = 'alert';
        refreshPreview();
    });
    fixTime.id = 'reminder-at-deadline';
    const zoneNote = element('small');
    zoneNote.append(labelNode('span', 'fromZone', t), ' · ', timezone);
    details.append(zoneNote);
    form.append(preview, fixTime, details);
    const needsSetup = () => phone.checked && pushAvailable && !deviceActive && (!existing?.phone || selectedDevice);
    const submit = saveForm(form, 'saveCase', t, () => {
        const { item, candidate } = values();
        if (phone.checked && !nextDeviceOccurrence(candidate, item, timezone)) {
            refreshPreview();
            return;
        }
        const setup = needsSetup();
        if (remember.checked && JSON.stringify(candidate.rules[kind]) !== JSON.stringify(book.rules[kind]))
            stage(candidate, item.title, id, setup);
        else
            save(candidate, id, setup);
    }, report);
    function refreshPreview() {
        const offsets = chooseOverride.value === 'useDefault' ? book.rules[kind].offsetsMinutes : controls.readOffsets();
        when.value = timingChoices.find(choice => choice !== 'keepTiming' && !overlap.checked
            && offsets.length === quickOffsets[choice].length && quickOffsets[choice].every(n => offsets.includes(n))) ?? 'keepTiming';
        const setup = needsSetup();
        const keepOtherDevice = phone.checked && !deviceActive && !setup;
        const key = setup ? 'saveThenEnable' : keepOtherDevice ? 'saveCase' : phone.checked ? 'saveWithAlert' : 'saveProfileOnly';
        submit.dataset.reminderCopy = key;
        submit.textContent = t(key);
        setupHint.hidden = !setup;
        if (setup)
            setupHint.replaceChildren(labelNode('span', 'setupAfterSave', t));
        const install = setup ? deviceInstallGuidance() : null;
        installHint.hidden = !install;
        installHint.textContent = install ?? '';
        preview.replaceChildren();
        fixTime.hidden = true;
        submit.disabled = false;
        if (!due.value || !form.checkValidity())
            return;
        try {
            const { item, candidate } = values();
            const deviceTimes = phone.checked ? previewReminder(candidate, item, timezone, new Date()).filter(row => row.mode !== 'profile') : [];
            if (phone.checked && !deviceTimes.length) {
                preview.append(labelNode('p', 'noTimes', t));
                submit.disabled = true;
                const current = item.override ?? candidate.rules[kind];
                const deadlineRule = { ...current, mode: 'alert', offsetsMinutes: [0], overlapLeadMinutes: null };
                fixTime.hidden = !nextDeviceOccurrence(candidate, { ...item, override: deadlineRule }, timezone);
            }
            else if (setup) {
                preview.append(labelNode('strong', deviceTimes[0]?.mode === 'digest' ? 'digest' : 'upcoming', t));
                for (const row of deviceTimes)
                    preview.append(dateNode(row.at, timezone));
            }
            else {
                preview.append(times(candidate, item, timezone, t, deviceActive));
            }
        }
        catch { /* Incomplete input is reported on submit. */ }
    }
    form.addEventListener('dlkt-reminder-language', () => { quickLabels.forEach(update => update()); refreshPreview(); });
    form.addEventListener('dlkt-device-state', event => {
        if (!(event instanceof CustomEvent) || typeof event.detail !== 'boolean')
            return;
        deviceActive = event.detail;
        phone.disabled = !deviceActive && !pushAvailable;
        refreshPreview();
    });
    form.addEventListener('input', event => { if (event.target !== when && event.target !== chooseOverride)
        refreshPreview(); });
    form.addEventListener('change', refreshPreview);
    refreshPreview();
    return form;
}
