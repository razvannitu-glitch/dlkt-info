import { DEVICE_BINDING_KEY as STORAGE } from './personal-device-session.js';
import { getLocale } from './i18n-browser.js';
import { devicePilotCopy, devicePushCopy } from './personal-reminders-push-copy.js';
const VERSION = 'wallet-push-v1';
const SCOPE = '/wallet';
const WORKER = '/dlkt-notification-worker.js';
const ID = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/iu;
function binding() {
    try {
        const data = JSON.parse(localStorage.getItem(STORAGE) ?? 'null');
        if (data && typeof data === 'object' && 'owner' in data && typeof data.owner === 'string' &&
            'deviceId' in data && typeof data.deviceId === 'string' && ID.test(data.deviceId) &&
            'endpointHash' in data && typeof data.endpointHash === 'string' && /^[a-f0-9]{64}$/u.test(data.endpointHash)) {
            return { owner: data.owner, deviceId: data.deviceId, endpointHash: data.endpointHash,
                ...('pendingRemoval' in data && data.pendingRemoval === true ? { pendingRemoval: true } : {}) };
        }
    }
    catch { /* A privacy setting may disable storage. */ }
    return null;
}
export function hasPhoneBinding(owner) {
    return binding()?.owner === owner;
}
function forget(saved) {
    if (binding()?.deviceId === saved.deviceId)
        localStorage.removeItem(STORAGE);
}
async function fingerprint(endpoint) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
function keyBytes(value) {
    if (!/^[A-Za-z0-9_-]{87}$/u.test(value))
        throw Error('PUSH_KEY');
    const bytes = Uint8Array.from(atob(value.replace(/-/gu, '+').replace(/_/gu, '/') + '='), c => c.charCodeAt(0));
    if (bytes.length !== 65 || bytes[0] !== 4)
        throw Error('PUSH_KEY');
    return bytes;
}
function keyMatches(subscription, key) {
    const actual = subscription.options.applicationServerKey;
    return actual !== null && actual.byteLength === key.length &&
        new Uint8Array(actual).every((byte, index) => byte === key[index]);
}
export function deviceInstallGuidance() {
    return capabilities() === 'install' ? devicePushCopy[getLocale()][4] : null;
}
function capabilities() {
    const apple = /iPad|iPhone|iPod/u.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches ||
        ('standalone' in navigator && navigator.standalone === true);
    if (apple && !standalone)
        return 'install';
    return window.isSecureContext && typeof Notification !== 'undefined' && 'serviceWorker' in navigator &&
        typeof PushManager !== 'undefined' && typeof ServiceWorkerRegistration !== 'undefined' &&
        typeof ServiceWorkerRegistration.prototype.showNotification === 'function' ? 'off' : 'unsupported';
}
async function request(owner, method, signal, deviceId, payload) {
    const timeout = new AbortController();
    const abort = () => timeout.abort();
    const timer = setTimeout(abort, 8000);
    if (signal.aborted)
        abort();
    else
        signal.addEventListener('abort', abort, { once: true });
    try {
        return await requestStatus(owner, method, timeout.signal, deviceId, payload);
    }
    finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
    }
}
async function requestStatus(owner, method, signal, deviceId, payload) {
    const headers = { 'X-DLKT-Info-Request': VERSION, 'X-DLKT-Info-Owner': owner, Accept: 'application/json' };
    if (deviceId)
        headers['X-DLKT-Push-Device'] = deviceId;
    if (payload)
        headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/wallet', { method, headers, signal, cache: 'no-store', credentials: 'same-origin',
        redirect: 'error', ...(payload ? { body: JSON.stringify(payload) } : {}) });
    if (!response.ok || !/^application\/json(?:;|$)/iu.test(response.headers.get('Content-Type') ?? '')) {
        await response.body?.cancel();
        throw Error('PUSH_SERVER_UNAVAILABLE');
    }
    const data = await response.json();
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== VERSION ||
        !('available' in data) || typeof data.available !== 'boolean' || !('enabled' in data) || typeof data.enabled !== 'boolean' ||
        !('publicKey' in data) || (data.available ? typeof data.publicKey !== 'string' : data.publicKey !== null))
        throw Error('PUSH_PROTOCOL');
    if (typeof data.publicKey === 'string')
        keyBytes(data.publicKey);
    if ('ended' in data && (typeof data.ended !== 'boolean' || (data.ended && (data.available || data.enabled))))
        throw Error('PUSH_PROTOCOL');
    return { available: data.available, enabled: data.enabled, ended: 'ended' in data && data.ended === true,
        publicKey: typeof data.publicKey === 'string' ? data.publicKey : null };
}
async function ownRegistration() {
    if (!('serviceWorker' in navigator))
        return null;
    const registration = await navigator.serviceWorker.getRegistration(SCOPE);
    const script = registration?.active ?? registration?.installing ?? registration?.waiting;
    return registration?.scope === new URL(SCOPE, location.origin).href && script?.scriptURL === new URL(WORKER, location.origin).href
        ? registration : null;
}
async function activate() {
    const registration = await navigator.serviceWorker.register(WORKER, { scope: SCOPE, type: 'module', updateViaCache: 'none' });
    if (registration.active)
        return registration;
    const worker = registration.installing ?? registration.waiting;
    if (!worker)
        throw Error('PUSH_WORKER_UNAVAILABLE');
    await new Promise((resolve, reject) => {
        const finish = () => {
            clearTimeout(timer);
            worker.removeEventListener('statechange', observe);
            if (worker.state === 'activated')
                resolve();
            else
                reject(Error('PUSH_WORKER_UNAVAILABLE'));
        };
        const observe = () => {
            if (worker.state === 'activated' || worker.state === 'redundant')
                finish();
        };
        const timer = setTimeout(finish, 12_000);
        worker.addEventListener('statechange', observe);
        observe();
    });
    return registration;
}
async function localUnsubscribe(saved) {
    if (!('serviceWorker' in navigator))
        throw Error('PUSH_WORKER_UNAVAILABLE');
    const reg = await ownRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub && await fingerprint(sub.endpoint) === saved.endpointHash) {
        if (!await sub.unsubscribe() && await reg?.pushManager.getSubscription())
            throw Error('PUSH_UNSUBSCRIBE');
    }
}
async function removeDevice(saved, signal) {
    const [local, remote] = await Promise.allSettled([localUnsubscribe(saved),
        request(saved.owner, 'DELETE', signal, saved.deviceId, { deviceId: saved.deviceId })]);
    if (local.status !== 'fulfilled')
        throw Error('PUSH_REVOKE');
    if (remote.status !== 'fulfilled' || remote.value.enabled) {
        if (binding()?.deviceId === saved.deviceId)
            localStorage.setItem(STORAGE, JSON.stringify({ ...saved, pendingRemoval: true }));
        return 'pending';
    }
    forget(saved);
    return 'removed';
}
// Kept across panel disposal (e.g. an iOS permission prompt blurs the tab).
// Each session change is checked again server-side before an enrollment is written.
const enrolling = new Map();
const leaving = new Set();
async function runEnrollment(owner, key, check) {
    const current = enrolling.get(owner);
    if (current)
        return current;
    // Must call from the click handler before the first await, including on iOS.
    const permission = Notification.permission === 'default'
        ? Notification.requestPermission() : Promise.resolve(Notification.permission);
    const task = (async () => {
        const answer = await permission;
        if (answer !== 'granted' || leaving.has(owner))
            return answer;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 25_000);
        let created = null;
        let recorded = false;
        try {
            await check(owner, controller.signal);
            const reg = await activate();
            const bytes = keyBytes(key);
            let sub = await reg.pushManager.getSubscription();
            const previous = binding();
            if (sub && (!previous || previous.owner !== owner || !keyMatches(sub, bytes))) {
                if (!await sub.unsubscribe())
                    throw Error('PUSH_REPLACE');
                sub = null;
            }
            if (!sub) {
                sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
                created = sub;
            }
            const serialized = sub.toJSON();
            const p256dh = serialized.keys?.p256dh, auth = serialized.keys?.auth;
            if (!p256dh || !auth)
                throw Error('PUSH_SUBSCRIPTION');
            const endpointHash = await fingerprint(sub.endpoint);
            const deviceId = previous?.owner === owner ? previous.deviceId : crypto.randomUUID();
            const saved = { owner, deviceId, endpointHash };
            await check(owner, controller.signal);
            controller.signal.throwIfAborted();
            if (leaving.has(owner))
                throw Error('PUSH_SIGNED_OUT');
            // Record the identity first so even an ambiguous write can be revoked on this device.
            localStorage.setItem(STORAGE, JSON.stringify(saved));
            recorded = true;
            const result = await request(owner, 'PUT', controller.signal, deviceId, {
                deviceId, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                subscription: { endpoint: sub.endpoint, keys: { p256dh, auth } },
            });
            if (!result.available || !result.enabled || result.publicKey !== key)
                throw Error('PUSH_CONFIRM');
            return answer;
        }
        catch (error) {
            if (created && !recorded)
                await created.unsubscribe().catch(() => false);
            throw error;
        }
        finally {
            clearTimeout(timeout);
        }
    })().finally(() => { if (enrolling.get(owner) === task)
        enrolling.delete(owner); });
    enrolling.set(owner, task);
    return task;
}
export async function clearPhonePushOnSignOut(owner) {
    leaving.add(owner);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_000);
    try {
        const saved = binding();
        if (saved?.owner === owner) {
            await Promise.race([
                removeDevice(saved, controller.signal),
                new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(Error('PUSH_TIMEOUT')), { once: true })),
            ]);
        }
    }
    catch { /* Signing out must remain possible when the device or the network is unavailable. */ }
    finally {
        clearTimeout(timer);
    }
}
export function mountPushControls(host, owner, requireOwner, onState = () => { }, advertised = true) {
    let expiryTimer = null;
    let timerUsed = false, caseSetup = false;
    let alive = true, busy = false, generation = 0, view = 'checking', publicKey = null;
    const status = document.createElement('p');
    status.className = 'privacy-note';
    status.setAttribute('role', 'status');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.id = 'reminder-device-push';
    const controller = new AbortController();
    function paint() {
        const locale = getLocale(), copy = devicePushCopy[locale], pilot = devicePilotCopy[locale];
        const messages = {
            checking: '', off: pilot[0], on: caseSetup ? copy[2] : pilot[0] + ' ' + copy[2], denied: copy[3], dismissed: pilot[3],
            install: copy[4], unsupported: copy[5], retry: '', cleanup: copy[5], pending: pilot[2], ended: pilot[1],
        };
        status.textContent = messages[view];
        status.hidden = !status.textContent;
        button.hidden = !['off', 'on', 'retry', 'cleanup', 'pending', 'dismissed'].includes(view) || (caseSetup && view === 'on');
        button.disabled = busy;
        button.textContent = view === 'on' || view === 'cleanup' ? copy[1] : view === 'retry' || view === 'pending' || view === 'dismissed' ? copy[6] : copy[0];
        host.hidden = view === 'checking';
    }
    function show(next) {
        if (!alive)
            return;
        view = next;
        onState(view === 'on');
        paint();
        if (next === 'on' && !timerUsed) {
            timerUsed = true;
            // One status readback for a foreground pilot. A subsequent visit checks status afresh.
            expiryTimer = setTimeout(() => { expiryTimer = null; void refresh(); }, 300_000);
        }
    }
    async function refresh(dismissed = false) {
        const ticket = ++generation;
        try {
            const supported = capabilities();
            if (supported !== 'off' && !hasPhoneBinding(owner)) {
                show(supported);
                return;
            }
            const pending = enrolling.get(owner);
            if (pending && await pending === 'default')
                dismissed = true;
            if (!alive || ticket !== generation)
                return;
            const saved = binding();
            const known = saved?.owner === owner ? saved : null;
            if (known?.pendingRemoval) {
                show('pending');
                return;
            }
            if (!advertised && !known) {
                show('unsupported');
                return;
            }
            const remote = await request(owner, 'GET', controller.signal, known?.deviceId);
            if (!alive || ticket !== generation)
                return;
            publicKey = remote.publicKey;
            if (remote.ended) {
                if (known) {
                    // Only a definitive, same-owner expiry can clean up automatically; transient outages never do.
                    await requireOwner(owner, controller.signal);
                    if (!alive || ticket !== generation)
                        return;
                    const outcome = await removeDevice(known, controller.signal);
                    if (alive && ticket === generation)
                        show(outcome === 'removed' ? 'ended' : 'pending');
                }
                else
                    show('ended');
                return;
            }
            if (!advertised || !remote.available || !publicKey || supported !== 'off') {
                show(known ? 'cleanup' : 'unsupported');
                return;
            }
            if (Notification.permission === 'denied') {
                show(known ? 'cleanup' : 'denied');
                return;
            }
            const registration = await ownRegistration();
            const subscription = await registration?.pushManager.getSubscription();
            const active = remote.enabled && known !== null && !!subscription &&
                Notification.permission === 'granted' && keyMatches(subscription, keyBytes(publicKey)) &&
                known.endpointHash === await fingerprint(subscription.endpoint);
            if (alive && ticket === generation)
                show(active ? 'on' : dismissed && Notification.permission === 'default' ? 'dismissed' : 'off');
        }
        catch {
            if (alive && ticket === generation)
                show(hasPhoneBinding(owner) ? 'cleanup' : 'retry');
        }
    }
    button.addEventListener('click', () => {
        if (busy || !alive || button.hidden)
            return;
        busy = true;
        paint();
        let operation;
        if (view === 'on' || view === 'cleanup' || view === 'pending') {
            const saved = binding();
            operation = saved?.owner === owner ? removeDevice(saved, controller.signal) : Promise.resolve();
        }
        else if ((view === 'off' || view === 'dismissed') && publicKey) {
            leaving.delete(owner);
            operation = runEnrollment(owner, publicKey, requireOwner);
        }
        else
            operation = Promise.resolve();
        void operation.then(answer => refresh(answer === 'default'), () => show('retry')).finally(() => { busy = false; if (alive)
            paint(); });
    });
    host.replaceChildren(status, button);
    paint();
    void refresh();
    return {
        clear() { alive = false; generation++; if (expiryTimer !== null)
            clearTimeout(expiryTimer); controller.abort(); host.replaceChildren(); host.hidden = true; },
        refreshLanguage() { if (alive)
            paint(); },
        setCaseSetup(value) { caseSetup = value; if (alive)
            paint(); },
    };
}
