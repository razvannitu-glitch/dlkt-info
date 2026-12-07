import {devicePushCopy, notificationLocale} from './reminders-push-copy.js';

// The rest of the reader compiles against DOM rather than WebWorker lib definitions.
interface WorkerPushEvent extends Event {
  data?: {json(): unknown};
  waitUntil(job: Promise<unknown>): void;
}
interface WorkerClickEvent extends Event {
  notification: {close(): void};
  waitUntil(job: Promise<unknown>): void;
}
interface WalletWorker {
  navigator: {language: string};
  registration: {showNotification(title: string, options: NotificationOptions): Promise<void>};
  location: {origin: string};
  clients: {
    matchAll(options: {type: 'window'; includeUncontrolled: boolean}): Promise<readonly {url: string; focus(): Promise<unknown>}[]>;
    openWindow(url: string): Promise<unknown>;
  };
  addEventListener(type: 'push', callback: (event: WorkerPushEvent) => void): void;
  addEventListener(type: 'notificationclick', callback: (event: WorkerClickEvent) => void): void;
}

const worker = globalThis as unknown as WalletWorker;
worker.addEventListener('push', event => {
  let payload: unknown;
  try { payload = event.data?.json(); } catch { return; }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length !== 2 ||
      !('version' in payload) || payload.version !== 'wallet-push-v1' || !('tag' in payload) ||
      typeof payload.tag !== 'string' || !/^[0-9a-f]{32}$/u.test(payload.tag)) return;
  const locale = notificationLocale(worker.navigator.language);
  event.waitUntil(worker.registration.showNotification('DLKT INFO', {
    body: devicePushCopy[locale][7], lang: locale, icon: '/kate-head.png', tag: payload.tag,
  }));
});
worker.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const wallet = new URL('/wallet', worker.location.origin).href;
    const windows = await worker.clients.matchAll({type: 'window', includeUncontrolled: true});
    const open = windows.find(client => client.url === wallet);
    if (open) await open.focus();
    else await worker.clients.openWindow(wallet);
  })());
});
