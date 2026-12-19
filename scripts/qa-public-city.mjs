import assert from 'node:assert/strict';
import {validCity} from '../source/public/local-contracts.js';
import {NEWS_READING_HEADERS,validNewsCityId} from '../source/public/news-page-contracts.js';

const official = 'https://www.dlkt.info';

export async function publicGet(path, options) {
  const response = await fetch(new URL(path, official), {method:'GET', credentials:'omit', redirect:'error',
    cache:'no-store', headers:{Accept:'application/json'}, signal:AbortSignal.timeout(15_000), ...options});
  if (!response.ok) {
    await response.body?.cancel();
    throw Error('PUBLIC_EDITION_HTTP_' + response.status);
  }
  return response;
}

export async function publicJson(path, limit) {
  // The reader opts into complete-source pair receipts. Without that signal,
  // the server intentionally suppresses them for older tabs.
  const url = new URL(path, official);
  const pairs = url.origin === official && url.pathname === '/api/news-page' && ['3','4'].includes(url.searchParams.get('readingFields'));
  const response = await publicGet(path, pairs ? {headers:NEWS_READING_HEADERS} : undefined);
  const chunks = [];
  let size = 0;
  assert.match(response.headers.get('content-type') ?? '', /^application\/json(?:;|$)/iu);
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    assert.ok(size <= limit, 'PUBLIC_EDITION_SIZE');
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks)));
}

export async function publicCity(id, readJson = publicJson) {
  assert.ok(validNewsCityId(id), 'PUBLIC_CITY_ID');
  const places = await readJson('/api/places?' + new URLSearchParams({id}), 16_384);
  const city = places?.cities?.[0];
  assert.ok(places?.cities?.length === 1 && validCity(city) && city.id === id, 'PUBLIC_CITY_UNKNOWN');
  return city;
}
