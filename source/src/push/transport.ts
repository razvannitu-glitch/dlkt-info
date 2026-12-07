import {createECDH, createHash, ECDH} from 'node:crypto';
import {generateRequestDetails} from 'web-push';
import type {Environment} from '../account/http.js';
import {isRecord} from '../data/guards.js';

export interface PushSubscriptionRecord {
  readonly endpoint: string;
  readonly keys: {readonly p256dh: string; readonly auth: string};
}
export type PushOutcome = 'accepted' | 'expired' | 'rejected' | 'unknown';
export interface PushTransport {
  readonly publicKey: string;
  send(subscription: PushSubscriptionRecord, tag: string): Promise<PushOutcome>;
}

const PROVIDER_HOSTS = new Set(['web.push.apple.com', 'fcm.googleapis.com',
  'fcm-push.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com']);

function keyBytes(value: unknown, bytes: number): Buffer {
  if (typeof value !== 'string' || value.length !== Math.ceil(bytes * 4 / 3) || !/^[A-Za-z0-9_-]+$/u.test(value)) {
    throw new Error('PUSH_KEY_INVALID');
  }
  const key = Buffer.from(value, 'base64url');
  if (key.length !== bytes || key.toString('base64url') !== value) throw new Error('PUSH_KEY_INVALID');
  return key;
}

export function parsePushSubscription(value: unknown): PushSubscriptionRecord {
  if (!isRecord(value) || Object.keys(value).some(k => !['endpoint', 'expirationTime', 'keys'].includes(k))
      || (value.expirationTime != null && !(typeof value.expirationTime === 'number' && Number.isSafeInteger(value.expirationTime) && value.expirationTime > 0))
      || typeof value.endpoint !== 'string' || value.endpoint.length > 2400
      || !/^[\x21-\x7e]+$/u.test(value.endpoint) || !isRecord(value.keys)
      || Object.keys(value.keys).sort().join(',') !== 'auth,p256dh') throw new Error('PUSH_SUBSCRIPTION_INVALID');
  const url = new URL(value.endpoint);
  const supported = PROVIDER_HOSTS.has(url.hostname) || /^(?:[a-z0-9-]+\.)+notify\.windows\.com$/u.test(url.hostname)
    || /^(?:[a-z0-9-]+\.)+push\.apple\.com$/u.test(url.hostname);
  if (url.protocol !== 'https:' || !supported || url.port || url.username || url.password || url.hash
      || url.href !== value.endpoint || (url.pathname === '/' && !url.search)) throw new Error('PUSH_ENDPOINT_INVALID');
  const point = keyBytes(value.keys.p256dh, 65);
  if (point[0] !== 4) throw new Error('PUSH_KEY_INVALID');
  ECDH.convertKey(point, 'prime256v1');
  const auth = keyBytes(value.keys.auth, 16);
  return {endpoint: url.href, keys: {p256dh: point.toString('base64url'), auth: auth.toString('base64url')}};
}

export function createPushTransport(env: Environment, request: typeof fetch = fetch): PushTransport | null {
  const publicKey = env.DLKT_INFO_PUSH_VAPID_PUBLIC_KEY;
  const privateKey = env.DLKT_INFO_PUSH_VAPID_PRIVATE_KEY;
  const subject = env.DLKT_INFO_PUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject || subject.length > 254
      || !(/^mailto:[^\s@?#<>]+@[^\s@?#<>]+\.[^\s@?#<>]+$/iu.test(subject) || subject === 'https://www.dlkt.info/')) return null;
  try {
    const signer = createECDH('prime256v1');
    signer.setPrivateKey(keyBytes(privateKey, 32));
    if (!signer.getPublicKey().equals(keyBytes(publicKey, 65))) return null;
  } catch { return null; }

  return {
    publicKey,
    async send(input, tag) {
      if (!/^[a-f0-9]{32}$/u.test(tag)) return 'rejected';
      let subscription: PushSubscriptionRecord;
      let headers: Headers;
      let body: Uint8Array<ArrayBuffer>;
      try {
        subscription = parsePushSubscription(input);
        const encrypted = generateRequestDetails(subscription, JSON.stringify({version: 'wallet-push-v1', tag}), {
          TTL: 60, urgency: 'normal', contentEncoding: 'aes128gcm',
          topic: createHash('sha256').update(tag).digest('base64url').slice(0,32),
          vapidDetails: {subject, publicKey, privateKey},
        });
        headers = new Headers();
        for (const [name, val] of Object.entries(encrypted.headers)) headers.set(name, String(val));
        body = new Uint8Array(encrypted.body);
      } catch { return 'rejected'; }

      try {
        const response = await request(subscription.endpoint, {method: 'POST', headers, body, redirect: 'manual',
          credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(5000)});
        await response.body?.cancel().catch(() => undefined);
        if (response.status === 201 || response.status === 202) return 'accepted';
        if (response.status === 404 || response.status === 410) return 'expired';
        if (!response.status || response.status === 408 || response.status === 429 || response.status >= 500) return 'unknown';
        return 'rejected';
      } catch { return 'unknown'; }
    },
  };
}
