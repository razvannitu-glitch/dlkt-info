import { devicePushCopy, notificationLocale } from './personal-reminders-push-copy.js';
const worker = globalThis;
worker.addEventListener('push', event => {
    let payload;
    try {
        payload = event.data?.json();
    }
    catch {
        return;
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length !== 2 ||
        !('version' in payload) || payload.version !== 'wallet-push-v1' || !('tag' in payload) ||
        typeof payload.tag !== 'string' || !/^[0-9a-f]{32}$/u.test(payload.tag))
        return;
    const locale = notificationLocale(worker.navigator.language);
    event.waitUntil(worker.registration.showNotification('DLKT INFO', {
        body: devicePushCopy[locale][7], lang: locale, icon: '/kate-head.png', tag: payload.tag,
    }));
});
worker.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil((async () => {
        const wallet = new URL('/wallet', worker.location.origin).href;
        const windows = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const open = windows.find(client => client.url === wallet);
        if (open)
            await open.focus();
        else
            await worker.clients.openWindow(wallet);
    })());
});
