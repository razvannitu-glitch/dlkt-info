import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {handleWallet} from '../.build/api/wallet.js';
import {EMPTY_REMINDER_BOOK} from '../.build/src/personal/reminders.js';
import {REMINDER_WALLET_VERSION, REMINDER_WALLET_MAX_BYTES} from '../.build/src/wallet/reminder-store.js';
import {WALLET_PROFILE_VERSION, WALLET_PROFILE_MAX_BYTES, parseWalletSnapshot} from '../.build/src/wallet/contracts.js';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const REV = '33333333-3333-4333-8333-333333333333';
const token = (sub = USER, role = 'authenticated') => [
  Buffer.from(JSON.stringify({alg: 'HS256', typ: 'JWT'})).toString('base64url'),
  Buffer.from(JSON.stringify({sub, role})).toString('base64url'),
  'testSignatureOnly00000000',
].join('.');
const TOKEN = token();
const profile = {displayName: 'Razvan', locale: 'ro-RO', timezone: 'Europe/Bucharest', briefingTime: '08:30', interests: ['technology'], personalPriority: 'personal-first', cityId: '683506', localNeeds: ['weather', 'utilities']};
const {cityId: _legacyCity, localNeeds: _legacyNeeds, ...legacyProfile} = profile;
const state = {version: WALLET_PROFILE_VERSION, revision: REV, updatedAt: '2026-11-18T12:00:00.000Z', value: profile};
const env = {NODE_ENV: 'production', DLKT_INFO_ACCOUNT_BRIDGE_ENABLED: '1', DLKT_INFO_AUTH_EMAIL_READY: '1', DLKT_INFO_SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst', DLKT_INFO_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', DLKT_INFO_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'x'.repeat(30), DLKT_INFO_DATA_FOUNDATION_READY: '1', DLKT_INFO_AUTH_ENABLED: '1'};
const provisioning = {configured: true, schemaVerified: true, capabilities: {auth: true, persistence: true}};
const response = value => new Response(JSON.stringify(value), {headers: {'content-type': 'application/json'}});
const row = value => ({owner_id: USER, memory_key: 'wallet-profile-v1', memory_type: 'preference', state: value});

function request(method = 'GET', body, headers = {}, raw) {
  const req = Readable.from(raw !== undefined ? [Buffer.from(raw)] : body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  req.method = method;
  req.url = '/api/wallet';
  req.headers = {host: 'www.dlkt.info', origin: 'https://www.dlkt.info', 'x-forwarded-proto': 'https', 'x-dlkt-info-request': 'wallet-v1', 'content-type': 'application/json', cookie: `__Host-dlkt_info_at=${TOKEN}`, ...headers};
  return req;
}

function result() {
  return {statusCode: 0, headers: {}, body: null, setHeader(key, value) {this.headers[key] = value;}, end(value) {this.body = JSON.parse(value);}};
}

async function run(req, dependencies = {}) {
  const res = result();
  await handleWallet(req, res, dependencies);
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(res.headers.Vary, 'Cookie, Origin');
  return res;
}

function authenticated(storage) {
  return async (url, init) => {
    if (String(url).endsWith('/auth/v1/user')) {
      assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN);
      return response({id: USER, email: 'reader@example.test'});
    }
    return storage(url, init);
  };
}

const pilotEnv = {...env, DLKT_INFO_REMINDERS_PREVIEW: 'all'};

function reminderRequest(method, body, headers = {}) {
  return request(method, body, {'x-dlkt-info-request': REMINDER_WALLET_VERSION, 'x-dlkt-info-owner': USER, ...headers});
}

test('private reminder book creates, rereads, edits and deletes its exact revision independently of the profile', async () => {
  let stored = null;
  const dependencies = {environment: pilotEnv, provisioning, fetch: authenticated(async (url, init) => {
    const query = new URL(url);
    assert.equal(query.pathname, '/rest/v1/dlkt_info_user_memory');
    assert.equal(query.searchParams.get('owner_id'), 'eq.' + USER);
    assert.equal(query.searchParams.get('memory_key'), 'eq.' + REMINDER_WALLET_VERSION);
    assert.equal(query.searchParams.get('memory_type'), 'eq.preference');
    assert.equal(init.headers.apikey, env.DLKT_INFO_SUPABASE_PUBLISHABLE_KEY);
    assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN);
    if (init.method === 'POST') {
      if (stored) return new Response('{}', {status: 409});
      stored = JSON.parse(init.body);
      assert.equal(stored.memory_key, REMINDER_WALLET_VERSION);
      assert.equal(stored.owner_id, USER);
    } else if (init.method !== 'GET') {
      if (!stored || query.searchParams.get('state->>revision') !== 'eq.' + stored.state.revision) return response([]);
      if (init.method === 'DELETE') {
        const removed = stored;
        stored = null;
        return response([removed]);
      }
      assert.equal(init.method, 'PATCH');
      stored = {...stored, state: JSON.parse(init.body).state};
    }
    return response(stored ? [stored] : []);
  })};
  const empty = {version: REMINDER_WALLET_VERSION, revision: null, value: EMPTY_REMINDER_BOOK};
  assert.deepEqual((await run(reminderRequest('GET'), dependencies)).body, empty);
  const edited = {...EMPTY_REMINDER_BOOK, digestAt: '11:02'};
  const create = () => run(reminderRequest('PUT', {expectedRevision: null, value: edited}), dependencies);
  const created = await create();
  assert.equal(created.statusCode, 200);
  assert.deepEqual(created.body.value, edited);
  assert.equal((await create()).statusCode, 409);
  assert.deepEqual((await run(reminderRequest('GET'), dependencies)).body, created.body);
  const revision = created.body.revision;
  const save = expectedRevision => run(reminderRequest('PUT', {expectedRevision, value: EMPTY_REMINDER_BOOK}), dependencies);
  const updated = await save(revision);
  assert.equal(updated.statusCode, 200);
  assert.deepEqual(updated.body.value, EMPTY_REMINDER_BOOK);
  assert.notEqual(updated.body.revision, revision);
  assert.equal((await save(revision)).statusCode, 409);
  const remove = expectedRevision => run(reminderRequest('DELETE', {expectedRevision}), dependencies);
  assert.equal((await remove(revision)).statusCode, 409);
  assert.deepEqual((await remove(updated.body.revision)).body, empty);
  assert.deepEqual((await run(reminderRequest('GET'), dependencies)).body, empty);
});

test('reminder reads and writes require the verified owner, same origin, enabled account and a bounded body', async () => {
  let storageCalls = 0;
  const dependencies = {environment: pilotEnv, provisioning, fetch: authenticated(async () => {
    storageCalls++;
    throw Error('unexpected storage access');
  })};
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const body = method === 'GET' ? undefined : {expectedRevision: REV, value: EMPTY_REMINDER_BOOK};
    const anon = await run(reminderRequest(method, body, {cookie: ''}), dependencies);
    assert.equal(anon.statusCode, 401);
    assert.equal((await run(reminderRequest(method, body, {'x-dlkt-info-owner': undefined}), dependencies)).statusCode, 400);
    assert.equal((await run(reminderRequest(method, body, {'x-dlkt-info-owner': OTHER}), dependencies)).statusCode, 409);
    assert.equal((await run(reminderRequest(method, body, {origin: 'https://other.example'}), dependencies)).statusCode, 403);
    assert.equal((await run(reminderRequest(method, body), {...dependencies, environment: {}})).statusCode, 503);
  }
  assert.equal((await run(reminderRequest('PUT', {expectedRevision: '*', value: EMPTY_REMINDER_BOOK}), dependencies)).statusCode, 400);
  assert.equal((await run(reminderRequest('PUT', {expectedRevision: null, value: {...EMPTY_REMINDER_BOOK, extra: true}}), dependencies)).statusCode, 400);
  assert.equal((await run(reminderRequest('PUT', {expectedRevision: null, value: {}, owner_id: OTHER}), dependencies)).statusCode, 400);
  assert.equal((await run(reminderRequest('PUT', {expectedRevision: null, value: 'a'.repeat(REMINDER_WALLET_MAX_BYTES)}), dependencies)).statusCode, 413);
  assert.equal(storageCalls, 0);
});

test('reminder readback rejects different owners, profile rows, invalid books and unconfirmed writes', async () => {
  const dependencies = provide => ({environment: pilotEnv, provisioning, fetch: authenticated(provide)});
  const valid = {owner_id: USER, memory_key: REMINDER_WALLET_VERSION, memory_type: 'preference',
    state: {...state, version: REMINDER_WALLET_VERSION, value: EMPTY_REMINDER_BOOK}};
  for (const invalid of [{...valid, owner_id: OTHER}, row(state), {...valid, state: {...valid.state, value: {}}}]) {
    const res = await run(reminderRequest('GET'), dependencies(async () => response([invalid])));
    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.body, {error: 'WALLET_UPSTREAM_UNAVAILABLE'});
  }
  const changed = await run(reminderRequest('PUT', {expectedRevision: REV, value: EMPTY_REMINDER_BOOK}), dependencies(async () => response([valid])));
  assert.equal(changed.statusCode, 502);
  assert.deepEqual(changed.body, {error: 'WALLET_UPSTREAM_UNAVAILABLE'});
});

test('preview access is fail-closed and is advertised only on successful normal Wallet responses', async () => {
  const header = 'X-DLKT-Reminder-Preview';
  const ownerHeader = {'x-dlkt-info-owner': USER};
  const scenarios = [
    [{}, false],
    [{DLKT_INFO_REMINDERS_PREVIEW: '1'}, false],
    [{DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS: OTHER}, false],
    [{DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS: USER + ',invalid'}, false],
    [{DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS: USER + ','}, false],
    [{DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS: USER + ', ' + OTHER}, false],
    [{DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS: Array(51).fill(USER).join(',')}, false],
    [{DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS: USER + ',' + 'x'.repeat(4096)}, false],
    [{DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS: OTHER + ',' + USER}, true],
    [{DLKT_INFO_REMINDERS_PREVIEW: 'all'}, true],
  ];
  for (const [flags, allowed] of scenarios) {
    let storageCalls = 0;
    const deps = {environment: {...env, ...flags}, provisioning, fetch: authenticated(async (_url, init) => {
      storageCalls++;
      if (init.method === 'PATCH') return response([row(JSON.parse(init.body).state)]);
      if (init.method === 'DELETE') return response([row(state)]);
      return response([]);
    })};
    for (const [method, body] of [['GET', undefined], ['PUT', {expectedRevision: REV, value: profile}], ['DELETE', {expectedRevision: REV}]]) {
      const res = await run(request(method, body, ownerHeader), deps);
      assert.equal(res.statusCode, 200);
      assert.equal(res.headers[header], allowed ? '1' : undefined);
      assert.equal(parseWalletSnapshot(res.body).account, 'signed-in');
    }
    assert.equal(storageCalls, 3);
    if (allowed) {
      const res = await run(reminderRequest('GET'), deps);
      assert.equal(res.statusCode, 200); assert.equal(res.headers[header], undefined);
      assert.equal(storageCalls, 4);
    } else {
      for (const method of ['GET', 'PUT', 'DELETE']) {
        const req = reminderRequest(method, {}, {'x-dlkt-reminder-preview':'1'});
        req[Symbol.asyncIterator] = () => {throw new Error('ineligible reader body must remain unread');};
        const res = await run(req, deps);
        assert.equal(res.statusCode, 403); assert.deepEqual(res.body, {error:'WALLET_FORBIDDEN'});
        assert.equal(res.headers[header], undefined);
      }
      assert.equal(storageCalls, 3);
    }
  }
});

test('preview availability stays private across missing sessions, changed owners, origin rejection and failed storage', async () => {
  const header = 'X-DLKT-Reminder-Preview';
  const deny = async () => {throw Error('unexpected storage access');};
  const deps = {environment: pilotEnv, provisioning, fetch: authenticated(deny)};
  for (const [headers, status] of [[{cookie:''}, 200], [{'x-dlkt-info-owner':OTHER}, 409],
    [{'x-dlkt-info-owner':'invalid'}, 400], [{origin:'https://other.example'}, 403]]) {
    const res = await run(request('GET', undefined, headers), deps);
    assert.equal(res.statusCode, status); assert.equal(res.headers[header], undefined);
  }
  const anon = await run(reminderRequest('GET', undefined, {cookie:''}), deps);
  assert.equal(anon.statusCode, 401); assert.equal(anon.headers[header], undefined);
  const failed = await run(request('GET', undefined, {'x-dlkt-info-owner':USER}), {
    ...deps, fetch: authenticated(async () => new Response(null, {status:401})),
  });
  assert.equal(failed.statusCode,401); assert.equal(failed.headers[header],undefined);
});

test('unconfigured wallet GET is an honest unavailable snapshot without I/O or PII', async () => {
  let calls = 0;
  const res = await run(request(), {environment: {}, fetch: async () => {calls++; throw new Error('forbidden network');}});
  assert.equal(res.statusCode, 200);
  assert.equal(parseWalletSnapshot(res.body).account, 'unavailable');
  assert.equal(res.body.profile, null);
  assert.deepEqual(res.body.activity, {state: 'unavailable', events: [], checkedAt: null});
  assert.equal(JSON.stringify(res.body).includes(USER), false);
  assert.equal(JSON.stringify(res.body).includes(profile.displayName), false);
  assert.equal(calls, 0);
});

test('closed account, email and schema gates cannot be bypassed by wallet', async () => {
  for (const dependencies of [
    {environment: {...env, DLKT_INFO_ACCOUNT_BRIDGE_ENABLED: '0'}, provisioning},
    {environment: {...env, DLKT_INFO_AUTH_EMAIL_READY: '0'}, provisioning},
    {environment: env, provisioning: {...provisioning, schemaVerified: false}},
    {environment: env, provisioning: {...provisioning, capabilities: {auth: true, persistence: false}}},
  ]) {
    let calls = 0;
    const res = await run(request(), {...dependencies, fetch: async () => {calls++; throw new Error('forbidden network');}});
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.account, 'unavailable');
    assert.equal(calls, 0);
  }
});

test('disabled wallet writes do not consume private body or call identity/storage', async () => {
  for (const method of ['PUT', 'DELETE']) {
    let bodyReads = 0, calls = 0;
    const req = Readable.from((async function* () {bodyReads++; yield Buffer.from(JSON.stringify({value: profile}));})());
    const template = request(method); req.method = method; req.url = template.url; req.headers = template.headers;
    const res = await run(req, {environment: {}, fetch: async () => {calls++; throw new Error('forbidden network');}});
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.error, 'WALLET_UNAVAILABLE');
    assert.equal(bodyReads, 0);
    assert.equal(calls, 0);
  }
});

test('signed-out GET returns a private empty snapshot and mutations require authentication', async () => {
  let calls = 0;
  const dependencies = {environment: env, provisioning, fetch: async () => {calls++; throw new Error('forbidden network');}};
  const res = await run(request('GET', undefined, {cookie: ''}), dependencies);
  assert.equal(res.statusCode, 200);
  assert.equal(parseWalletSnapshot(res.body).account, 'signed-out');
  assert.equal(res.body.profile, null);
  for (const method of ['PUT', 'DELETE']) {
    const denied = await run(request(method, {expectedRevision: REV, value: profile}, {cookie: ''}), dependencies);
    assert.equal(denied.statusCode, 401);
    assert.equal(denied.body.error, 'AUTHENTICATION_REQUIRED');
  }
  assert.equal(calls, 0);
});

test('expired session without refresh cannot fetch wallet profile', async () => {
  let calls = 0;
  const res = await run(request(), {environment: env, provisioning, fetch: async url => {
    calls++; assert.equal(String(url).endsWith('/auth/v1/user'), true);
    return new Response('{}', {status: 401, headers: {'content-type': 'application/json'}});
  }});
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.account, 'signed-out');
  assert.equal(calls, 1);
  assert.equal(res.headers['Set-Cookie'].every(cookie => cookie.includes('Max-Age=0')), true);
});

test('wallet resolves verified session ownership and exposes no session or email fields', async () => {
  let storageReads = 0;
  const res = await run(request('GET', undefined, {'x-dlkt-info-owner': USER}), {environment: env, provisioning, fetch: authenticated(async (url, init) => {
    storageReads++;
    assert.equal(new URL(url).searchParams.get('owner_id'), 'eq.' + USER);
    assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN);
    return response([row(state)]);
  })});
  assert.equal(res.statusCode, 200);
  assert.equal(parseWalletSnapshot(res.body).account, 'signed-in');
  assert.deepEqual(res.body.profile, state);
  assert.equal(storageReads, 1);
  assert.equal(JSON.stringify(res.body).includes(TOKEN), false);
  assert.equal(JSON.stringify(res.body).includes('reader@example.test'), false);
});

test('same-origin marker, allowed host, fetch metadata and no-query guard run before I/O', async () => {
  let calls = 0;
  const dependencies = {environment: env, provisioning, fetch: async () => {calls++; throw new Error('forbidden network');}};
  const requests = [
    request('GET', undefined, {origin: 'https://evil.example'}),
    request('GET', undefined, {origin: 'https://www.dlkt.info/path'}),
    request('GET', undefined, {host: 'evil.example', origin: 'https://evil.example'}),
    request('GET', undefined, {'x-dlkt-info-request': 'account-v1'}),
    request('GET', undefined, {'sec-fetch-site': 'cross-site'}),
  ];
  for (const req of requests) assert.equal((await run(req, dependencies)).statusCode, 403);
  for (const url of ['/api/wallet?owner_id=' + OTHER, '/api/wallet#profile']) {
    const req = request(); req.url = url;
    const res = await run(req, dependencies);
    assert.equal(res.statusCode, 400); assert.equal(res.body.error, 'QUERY_NOT_ALLOWED');
  }
  assert.equal((await run(request('POST', profile), dependencies)).statusCode, 405);
  assert.equal(calls, 0);
});

test('wallet create and update persist only profile preferences then return honest snapshots', async () => {
  for (const revision of [null, REV]) {
    let writes = 0;
    const res = await run(request('PUT', {expectedRevision: revision, value: profile}, {'x-dlkt-info-owner': USER}), {environment: env, provisioning, fetch: authenticated(async (url, init) => {
      writes++;
      assert.equal(init.method, revision === null ? 'POST' : 'PATCH');
      assert.equal(new URL(url).searchParams.get('state->>revision'), revision === null ? null : 'eq.' + REV);
      const body = JSON.parse(init.body);
      assert.deepEqual(body.state.value, profile);
      assert.equal('accessToken' in body, false);
      return response([revision === null ? body : row(body.state)]);
    })});
    assert.equal(res.statusCode, 200);
    assert.equal(writes, 1);
    assert.deepEqual(parseWalletSnapshot(res.body).profile.value, profile);
    assert.equal(res.body.activity.state, 'not-connected');
    assert.equal(res.body.providers.every(provider => provider.status === 'unavailable' && !provider.connectionAvailable), true);
  }
});

test('wallet delete removes the exact owned revision and returns no cached profile', async () => {
  const res = await run(request('DELETE', {expectedRevision: REV}, {'x-dlkt-info-owner': USER}), {environment: env, provisioning, fetch: authenticated(async (url, init) => {
    assert.equal(init.method, 'DELETE');
    assert.equal(new URL(url).searchParams.get('state->>revision'), 'eq.' + REV);
    return response([row(state)]);
  })});
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.account, 'signed-in');
  assert.equal(res.body.profile, null);
});

test('owner, provider, unknown and invalid fields cannot enter wallet storage', async () => {
  let writes = 0;
  const dependencies = {environment: env, provisioning, fetch: authenticated(async () => {writes++; throw new Error('forbidden write');})};
  for (const body of [
    {expectedRevision: null, value: profile, owner_id: OTHER},
    {expectedRevision: null, value: {...profile, owner_id: OTHER}},
    {expectedRevision: null, value: {...profile, connectedAccounts: ['gmail']}},
    {expectedRevision: '*', value: profile},
    {value: profile}, {expectedRevision: null},
    {expectedRevision: null, value: {...profile, timezone: 'not/a-zone'}},
    {expectedRevision: null, value: {...profile, interests: ['technology', 'technology']}},
    {expectedRevision: null, value: {...profile, cityId: 'Bucharest'}},
    {expectedRevision: null, value: {...profile, localNeeds: ['weather', 'weather']}},
    {expectedRevision: null, value: {...profile, localNeeds: ['unknown']}},
    {expectedRevision: null, value: {...profile, localNeeds: [null]}},
    null, [],
  ]) assert.equal((await run(request('PUT', body), dependencies)).statusCode, 400);
  for (const body of [{expectedRevision: null}, {expectedRevision: REV, owner_id: USER}, {expectedRevision: REV, value: profile}, {}]) {
    assert.equal((await run(request('DELETE', body), dependencies)).statusCode, 400);
  }
  assert.equal(writes, 0);
});

test('wallet request JSON type, empty/malformed body and 16KiB stream cap are enforced', async () => {
  let writes = 0;
  const dependencies = {environment: env, provisioning, fetch: authenticated(async () => {writes++; throw new Error('forbidden write');})};
  assert.equal((await run(request('PUT', {expectedRevision: null, value: profile}, {'content-type': 'text/plain'}), dependencies)).statusCode, 415);
  assert.equal((await run(request('PUT'), dependencies)).statusCode, 400);
  assert.equal((await run(request('PUT', undefined, {}, '{'), dependencies)).statusCode, 400);
  assert.equal((await run(request('PUT', undefined, {}, ' '.repeat(WALLET_PROFILE_MAX_BYTES + 1)), dependencies)).statusCode, 413);
  assert.equal(writes, 0);
});

test('revision conflicts cannot be reported as successful updates or deletions', async () => {
  const dependencies = {environment: env, provisioning, fetch: authenticated(async () => response([]))};
  for (const [method, body] of [['PUT', {expectedRevision: REV, value: profile}], ['DELETE', {expectedRevision: REV}]]) {
    const res = await run(request(method, body), dependencies);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.error, 'WALLET_CONFLICT');
  }
});

test('upstream corruption or foreign owner data is a sanitized failure with no private payload', async () => {
  for (const upstream of [
    () => response([{...row(state), owner_id: OTHER}]),
    () => response([row({...state, value: {...profile, accessToken: TOKEN}})]),
    () => new Response('{', {headers: {'content-type': 'application/json'}}),
    () => new Response('upstream private detail', {status: 500}),
  ]) {
    const res = await run(request(), {environment: env, provisioning, fetch: authenticated(async () => upstream())});
    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.body, {error: 'WALLET_UPSTREAM_UNAVAILABLE'});
  }
});

test('an admin JWT or secret key cannot become a wallet data credential', async () => {
  let writes = 0;
  const res = await run(request('GET', undefined, {cookie: `__Host-dlkt_info_at=${token(USER, 'service_role')}`}), {
    environment: env, provisioning, fetch: async url => {
      if (String(url).endsWith('/auth/v1/user')) return response({id: USER, email: 'reader@example.test'});
      writes++; throw new Error('forbidden write');
    },
  });
  assert.equal(res.statusCode, 401);
  const secret = await run(request(), {environment: {...env, DLKT_INFO_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_' + 'x'.repeat(30)}, provisioning, fetch: async () => {writes++; throw new Error('forbidden network');}});
  assert.equal(secret.body.account, 'unavailable');
  assert.equal(writes, 0);
});


test('legacy stored profiles restore as v2 without write or inferred local preferences', async () => {
  let storageReads = 0;
  const legacy = {...state, version: 'dlkt-info-wallet-profile-1', value: legacyProfile};
  const res = await run(request(), {environment: env, provisioning, fetch: authenticated(async (_url, init) => {
    storageReads++;
    assert.equal(init.method, 'GET');
    return response([row(legacy)]);
  })});
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.profile, {...state, value: {...legacyProfile, cityId: null, localNeeds: []}});
  assert.equal(storageReads, 1);
});

test('cached legacy writers cannot silently erase v2 city and needs', async () => {
  let storageCalls = 0;
  const deps = {environment: env, provisioning, fetch: authenticated(async () => {storageCalls++; throw new Error('must not write');})};
  for (const expectedRevision of [null, REV]) {
    const res = await run(request('PUT', {expectedRevision, value: legacyProfile}), deps);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, {error: 'WALLET_PROFILE_INVALID'});
  }
  assert.equal(storageCalls, 0);
});

test('v2 PUT can explicitly clear city and local needs while retaining interests', async () => {
  const cleared = {...profile, cityId: null, localNeeds: []};
  const res = await run(request('PUT', {expectedRevision: REV, value: cleared}, {'x-dlkt-info-owner': USER}), {
    environment: env, provisioning, fetch: authenticated(async (url, init) => {
      assert.equal(init.method, 'PATCH');
      assert.equal(new URL(url).searchParams.get('state->>revision'), 'eq.' + REV);
      const body = JSON.parse(init.body);
      assert.equal(body.state.version, 'dlkt-info-wallet-profile-2');
      assert.deepEqual(body.state.value, cleared);
      return response([row(body.state)]);
    }),
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.profile.value, cleared);
});

test('expected owner header is a single UUID and invalid values are rejected before body or identity I/O', async () => {
  let calls = 0, bodyReads = 0;
  const deps = {environment: env, provisioning, fetch: async () => {calls++; throw new Error('must not call');}};
  for (const owner of ['', '*', ' ' + USER, USER + ',' + OTHER, [USER], [USER, OTHER]]) {
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const req = Readable.from((async function* () {bodyReads++; yield Buffer.from('{}');})());
      const template = request(method, undefined, {'x-dlkt-info-owner': owner});
      req.method = method; req.url = template.url; req.headers = template.headers;
      const res = await run(req, deps);
      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.body, {error: 'WALLET_OWNER_INVALID'});
    }
  }
  assert.equal(calls, 0);
  assert.equal(bodyReads, 0);
});

test('silent account A to B cookie changes cannot retarget owner-bound reads, creates, updates or deletes', async () => {
  let identityCalls = 0, storageCalls = 0, bodyReads = 0;
  const otherToken = token(OTHER);
  const deps = {environment: env, provisioning, fetch: async (url, init) => {
    if (String(url).endsWith('/auth/v1/user')) {
      identityCalls++;
      assert.equal(init.headers.Authorization, 'Bearer ' + otherToken);
      return response({id: OTHER, email: 'other@example.test'});
    }
    storageCalls++; throw new Error('must not access storage');
  }};
  for (const [method, body] of [
    ['GET', null],
    ['PUT', {expectedRevision: null, value: profile}],
    ['PUT', {expectedRevision: REV, value: profile}],
    ['DELETE', {expectedRevision: REV}],
  ]) {
    const req = Readable.from((async function* () {bodyReads++; yield Buffer.from(JSON.stringify(body));})());
    const template = request(method, undefined, {'x-dlkt-info-owner': USER, cookie: '__Host-dlkt_info_at=' + otherToken});
    req.method = method; req.url = template.url; req.headers = template.headers;
    const res = await run(req, deps);
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body, {error: 'WALLET_OWNER_CHANGED'});
    assert.equal(JSON.stringify(res.body).includes(USER), false);
    assert.equal(JSON.stringify(res.body).includes(OTHER), false);
  }
  assert.equal(identityCalls, 4);
  assert.equal(storageCalls, 0);
  assert.equal(bodyReads, 0);
});

test('16KiB request bound counts UTF-8 bytes across streamed chunks before profile parsing', async () => {
  const raw = JSON.stringify({expectedRevision: null, value: {...profile, displayName: '界'.repeat(6_000)}});
  const bytes = Buffer.from(raw);
  assert.equal(raw.length < WALLET_PROFILE_MAX_BYTES, true);
  assert.equal(bytes.byteLength > WALLET_PROFILE_MAX_BYTES, true);
  const chunks = [];
  for (let offset = 0; offset < bytes.byteLength; offset += 2_048) chunks.push(bytes.subarray(offset, offset + 2_048));
  const req = Readable.from(chunks), template = request('PUT', undefined, {'x-dlkt-info-owner': USER});
  req.method = template.method; req.url = template.url; req.headers = template.headers;
  let writes = 0;
  const res = await run(req, {environment: env, provisioning, fetch: authenticated(async () => {writes++; throw new Error('must not write');})});
  assert.equal(res.statusCode, 413);
  assert.deepEqual(res.body, {error: 'BODY_TOO_LARGE'});
  assert.equal(writes, 0);
});
