import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import type { TestContext } from 'node:test';
import { createServer } from '../src/api.ts';
import type { ServerOptions } from '../src/api.ts';
import { normalizeTokenInfo } from '../src/coingecko.ts';
import type { SearchResult, SearchResultList, TokenInfoResult } from '../src/coingecko.ts';
import { openDb } from '../src/db.ts';
import type { VerifyResult } from '../src/disown.ts';
import { createEnricher } from '../src/enrich.ts';
import type { Creator } from '../src/types.ts';
import { XEmbedError } from '../src/x-embed.ts';
import type { Tweet } from '../src/x-embed.ts';
import { hashCode } from '../src/telegram.ts';
import { createSigner } from './sign.ts';

const MINT = 'C2K27731JhWeypJ8UgiKaf5D7jFn8mHdoVtcvuvJpump';
const OTHER_MINT = '3eieWDNvDE4qcMyZXQfQXfHnC5q68WzwTGtV2vLeSkVa';
const signers = Array.from({ length: 5 }, createSigner);
const [signer, locked, signerB, signerC, signerD] = signers;
const WALLET = signer.wallet;
const WALLET_2 = '8RJvs4BbmW6p2PjFYyFv4aVpHhNVyGPKGCByAfZciLka';
const SIG = '1'.repeat(64);
const SIG_2 = '1'.repeat(63) + '2';
const fixture = JSON.parse(readFileSync(new URL(`./fixtures/coingecko-info-${MINT}.json`, import.meta.url), 'utf8'));
const profile = { name: 'Mira Quell', tickers: ['MIRA'], xHandle: 'mira' };

const db = openDb(':memory:');
let fetches = 0;
const infos = new Map<string, TokenInfoResult>(); // mints answered with something other than the fixture
const enricher = createEnricher({
  db,
  fetchInfo: async (mint) => {
    fetches++;
    return infos.get(mint) ?? { status: 'ok', data: normalizeTokenInfo(fixture, 500) };
  },
  fetchPools: async () => ({ status: 'not_found' }),
  fetchTrades: async () => ({ status: 'not_found' }),
  now: () => 1000,
  callsPerMin: 30,
});
const verified: VerifyResult = { ok: true, mint: MINT, wallet: WALLET, memo: `namesake:disown:${MINT}`, blockTime: null };
let verification: VerifyResult = verified;
let verifications = 0;
const changes: Creator[] = [];
const options: ServerOptions = {
  db,
  enricher,
  verifyDisown: async () => {
    verifications++;
    return verification;
  },
  cluster: 'devnet',
  webOrigin: 'http://web.local',
  onCreatorChange: (c) => changes.push(c),
  now: () => 1000,
  rpcCallsPerMin: 1000,
  profilePutsPerMin: 1000,
  publicLookupsPerIpPerMin: 1000,
};
const server = createServer(options);
let base = '';

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
  db.close();
});

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, body: (await res.json()) as any };
}

// Objects are signed by the wallet's key; strings and unknown wallets are sent as they are.
function put(body: unknown, wallet = WALLET) {
  const key = signers.find((s) => s.wallet === wallet);
  return call('PUT', `/api/creators/${wallet}`, key && typeof body === 'object' ? key.profileBody(body, 1000) : body);
}

function assertError(res: { status: number; body: any }, status: number, code: string) {
  assert.equal(res.status, status);
  assert.equal(res.body.error.code, code);
  assert.equal(typeof res.body.error.message, 'string');
}

test('health reports the cluster with CORS headers', async () => {
  const res = await call('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { cluster: 'devnet', stream: { live: false, lastMessageAt: null }, alerts: null, chainSync: { lastRunAt: null } });
  assert.equal(res.headers.get('access-control-allow-origin'), 'http://web.local');
});

async function health(t: TestContext, streamStatus: ServerOptions['streamStatus']) {
  const other = createServer({ ...options, streamStatus });
  other.listen(0, '127.0.0.1');
  await once(other, 'listening');
  t.after(() => {
    other.closeAllConnections();
    other.close();
  });
  return (await fetch(`http://127.0.0.1:${(other.address() as AddressInfo).port}/api/health`)).json();
}

// The server clock is at 1000 seconds; the stream's is in milliseconds.
test('health reports the stream live while its last frame is at most 120s old', async (t) => {
  assert.deepEqual(await health(t, () => ({ subscribed: true, lastMessageAt: 880_000 })), {
    cluster: 'devnet',
    stream: { live: true, lastMessageAt: '1970-01-01T00:14:40.000Z' },
    alerts: null,
    chainSync: { lastRunAt: null },
  });
});

test('health reports a stale, unsubscribed or silent stream as not live', async (t) => {
  assert.deepEqual(await health(t, () => ({ subscribed: true, lastMessageAt: 879_999 })), {
    cluster: 'devnet',
    stream: { live: false, lastMessageAt: '1970-01-01T00:14:39.999Z' },
    alerts: null,
    chainSync: { lastRunAt: null },
  });
  assert.equal(((await health(t, () => ({ subscribed: false, lastMessageAt: 1_000_000 }))) as any).stream.live, false);
  assert.deepEqual(((await health(t, () => ({ subscribed: true, lastMessageAt: null }))) as any).stream, {
    live: false,
    lastMessageAt: null,
  });
});

test('answers a CORS preflight', async () => {
  const res = await fetch(`${base}/api/creators/${WALLET}`, { method: 'OPTIONS' });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), 'http://web.local');
  assert.equal(res.headers.get('access-control-allow-methods'), 'GET, PUT, POST, DELETE, OPTIONS');
  assert.equal(res.headers.get('access-control-allow-headers'), 'Content-Type');
});

test('rejects invalid wallets, unknown creators and unknown routes', async () => {
  assertError(await put(profile, 'nope'), 400, 'invalid_address');
  assertError(await call('GET', '/api/creators/nope'), 400, 'invalid_address');
  assertError(await call('GET', '/api/creators/nope/matches'), 400, 'invalid_address');
  assertError(await call('GET', `/api/creators/${WALLET_2}`), 404, 'not_found');
  assertError(await call('GET', `/api/creators/${WALLET_2}/matches`), 404, 'not_found');
  assertError(await call('GET', '/api/nothing'), 404, 'not_found');
  assertError(await call('DELETE', `/api/creators/${WALLET}`), 404, 'not_found');
  assertError(await call('GET', '//'), 404, 'not_found');
});

test('enforces every PUT validation rule', async () => {
  const invalid: unknown[] = [
    'not json',
    'null',
    '[]',
    { ...profile, name: undefined },
    { ...profile, name: '   ' },
    { ...profile, name: 'x'.repeat(65) },
    { ...profile, name: 5 },
    { ...profile, tickers: 'MIRA' },
    { ...profile, tickers: Array(11).fill('A') },
    { ...profile, tickers: [1] },
    { ...profile, tickers: ['$'] },
    { ...profile, tickers: ['x'.repeat(17)] },
    { ...profile, xHandle: undefined },
    { ...profile, xHandle: '@' },
    { ...profile, xHandle: 'has space' },
    { ...profile, xHandle: 'x'.repeat(16) },
    { ...profile, padding: 'x'.repeat(8 * 1024) },
  ];
  for (const body of invalid) assertError(await put(body), 400, 'invalid_body');
  assert.equal(changes.length, 0);
});

test('registers a creator, normalizing input and ignoring handleVerified', async () => {
  const res = await put({ name: '  Mira Quell ', tickers: [' $MIRA '], xHandle: '@mira', handleVerified: true });
  assert.equal(res.status, 200);
  const creator = { wallet: WALLET, ...profile, handleVerified: false, createdAt: 1000 };
  assert.deepEqual(res.body, creator);
  assert.deepEqual(changes.at(-1), creator);
  assert.deepEqual((await call('GET', `/api/creators/${WALLET}`)).body, creator);
});

test('refuses any change to a verified creator', async () => {
  const wallet = locked.wallet;
  await put(profile, wallet);
  assert.equal((await put({ ...profile, name: 'Before' }, wallet)).status, 200); // unverified can still change
  db.verifyHandle(wallet, 'mira', 'Before');
  const stored = db.getCreator(wallet);
  const count = changes.length;

  for (const body of [{ ...profile, name: 'Other' }, { ...profile, tickers: ['XY'] }, { ...profile, xHandle: 'other' }]) {
    const res = await put(body, wallet);
    assertError(res, 409, 'creator_locked');
    assert.equal(res.body.error.message, 'This profile is verified. Ask the Namesake team to change it.');
  }
  assert.deepEqual(db.getCreator(wallet), stored);
  assert.equal(stored?.handleVerified, true);
  assert.equal(changes.length, count);
});

test('trims again after stripping $ and @', async () => {
  const res = await put({ ...profile, tickers: ['$ XY'], xHandle: ' @ mira ' }, signerB.wallet);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.tickers, ['XY']);
  assert.equal(res.body.xHandle, 'mira');
});

test('rejects names with invisible characters or no letter or digit', async () => {
  for (const name of ['\u200B', '\u202E', '\0', '\n', 'Mi\u200Bra', 'Mira\u202E', 'Mi\0ra', 'Mi\nra', 'Mi\uE000', 'Mi\u{E0080}', 'Mi\uD800', '!!!']) {
    assertError(await put({ ...profile, name }, signerC.wallet), 400, 'invalid_body');
  }
});

test('rejects names outside the allowed characters', async () => {
  const fillers = ['\u3164', '\u115F', '\u1160', '\uFFA0'];
  const names = ['\u3164\u3164', 'Mi\u2028ra', 'Mi\u2029ra', ...fillers.map((f) => `Mi${f}ra`)];
  for (const name of names) {
    assertError(await put({ ...profile, name }, signerC.wallet), 400, 'invalid_body');
  }
});

test('accepts names in any script, including joiners', async () => {
  for (const name of ['\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', 'Jos\u00E9', 'Jose\u0301', '\u5C71\u7530', 'Mi\u200Dra', 'Dr. O\u2019Neil $ 2']) {
    const res = await put({ ...profile, name }, signerD.wallet);
    assert.equal(res.status, 200, name);
    assert.equal(res.body.name, name);
  }
});

test('rejects tickers holding anything but letters and digits', async () => {
  for (const ticker of ['\u202EX', 'A\u0000B', 'A B', '$ $X', 'A$B', 'MI-RA']) {
    assertError(await put({ ...profile, tickers: [ticker] }, signerC.wallet), 400, 'invalid_body');
  }
});

test('rejects names and tickers that normalize to fewer than 2 characters', async () => {
  const wallet = signerC.wallet;
  for (const body of [
    { ...profile, tickers: ['X'] },
    { ...profile, tickers: ['MIRA', '$a'] },
    { ...profile, name: 'X' },
    { ...profile, name: 'X !!' },
  ]) {
    assertError(await put(body, wallet), 400, 'invalid_body');
  }
});

test('rejects a bad signature and passes verification failures through', async () => {
  assertError(await call('POST', '/api/disowns', 'not json'), 400, 'invalid_body');
  for (const body of [{}, { signature: 'abc' }, { signature: 5 }, 'null']) {
    assertError(await call('POST', '/api/disowns', body), 400, 'invalid_signature');
  }
  assert.equal(verifications, 0);
  for (const [status, code] of [
    [404, 'tx_not_found'],
    [422, 'not_a_disown'],
    [503, 'rpc_unavailable'],
  ] as const) {
    verification = { ok: false, status, code };
    const signature = code === 'tx_not_found' ? '1'.repeat(63) + '3' : SIG;
    assertError(await call('POST', '/api/disowns', { signature }), status, code);
  }
  verification = verified;
});

test('records a disown once', async () => {
  const first = await call('POST', '/api/disowns', { signature: SIG });
  assert.equal(first.status, 201);
  assert.deepEqual(first.body, {
    mint: MINT,
    wallet: WALLET,
    signature: SIG,
    cluster: 'devnet',
    memo: `namesake:disown:${MINT}`,
    blockTime: 1000, // the RPC had no block time, so the server clock is used
    creator: { name: 'Mira Quell', xHandle: 'mira', handleVerified: false },
  });

  const calls = verifications;
  const repeat = await call('POST', '/api/disowns', { signature: SIG });
  assert.equal(repeat.status, 200);
  assert.deepEqual(repeat.body, first.body);
  assert.equal(verifications, calls);

  const second = await call('POST', '/api/disowns', { signature: SIG_2 });
  assert.equal(second.status, 200);
  assert.equal(second.body.signature, SIG);
});

test("lists a creator's matches, newest first, from cache only", async () => {
  const event = { type: 'launchpad_new' as const, mint: MINT, name: 'EB$', symbol: 'EB$', pool: null, timestamp: 10 };
  db.saveMatch('mira', event);
  db.saveMatch('M1RA QUELL', { ...event, timestamp: 11, type: 'dex_new' }); // same mint, second term
  db.saveMatch('mira quell', { ...event, mint: OTHER_MINT, timestamp: 20 });
  db.saveMatch('unrelated', { ...event, mint: WALLET_2, timestamp: 30 });

  const res = await call('GET', `/api/creators/${WALLET}/matches`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.matches.map((m: any) => m.mint), [OTHER_MINT, MINT]);
  assert.equal(res.body.matches[0].disown, null);
  assert.equal(res.body.matches[0].enrichment, null);
  assert.equal(res.body.matches[1].disown.signature, SIG);
  assert.equal(fetches, 0);

  await enricher.get(OTHER_MINT);
  const [newest] = (await call('GET', `/api/creators/${WALLET}/matches`)).body.matches;
  const { name, symbol, ...enrichment } = normalizeTokenInfo(fixture, 500);
  assert.deepEqual(newest, {
    mint: OTHER_MINT,
    term: 'mira quell',
    eventType: 'launchpad_new',
    name: 'EB$',
    symbol: 'EB$',
    pool: null,
    createdAt: 20,
    enrichment,
    disown: null,
  });
  assert.equal(fetches, 1);
});

test("includes matches saved under the creator's X handle", async () => {
  await put({ ...profile, xHandle: 'mq_official' }, signerB.wallet);
  const mint = signerB.wallet; // any address, unused by the other tests
  db.saveMatch('MQ_Official', { type: 'dex_new', mint, name: 'Zzz', symbol: 'ZZ', pool: null, timestamp: 5 });
  const res = await call('GET', `/api/creators/${signerB.wallet}/matches`);
  assert.ok(res.body.matches.some((m: any) => m.mint === mint && m.term === 'MQ_Official'));
});

test('reports seen and unseen mints, enriching on demand', async () => {
  assertError(await call('GET', '/api/mints/nope'), 400, 'invalid_address');

  const unseen = 'BpMSxjNKJdyZxVKZTjwgyhZcXzy4X4yeDhUiNvA28bCF';
  const before = fetches;
  const res = await call('GET', `/api/mints/${unseen}`);
  const { name, symbol, ...enrichment } = normalizeTokenInfo(fixture, 500);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { mint: unseen, name: 'EB$', symbol: 'EB$', seen: false, enrichment, disowns: [] });
  assert.equal(fetches, before + 1);

  db.insertDisown({ mint: MINT, wallet: WALLET_2, signature: SIG_2, memo: 'm', blockTime: 2000, cluster: 'devnet' });
  const seen = (await call('GET', `/api/mints/${MINT}`)).body;
  assert.equal(seen.seen, true);
  assert.deepEqual(seen.disowns.map((d: any) => d.wallet), [WALLET]); // WALLET_2 has no profile
});

test('shows a disown only when its wallet watches something the coin uses', async () => {
  const shown = async () => (await call('GET', `/api/mints/${MINT}`)).body.disowns.map((d: any) => d.wallet);
  const register = (name: string, tickers: string[], xHandle: string) =>
    db.upsertCreator({ wallet: WALLET_2, name, tickers, xHandle }, 1000);

  register('Nobody Else', ['NOPE'], 'nobody_else'); // a profile, but nothing to do with this coin
  assert.deepEqual(await shown(), [WALLET]);
  register('EB$', [], 'nobody_else'); // the coin's name
  assert.deepEqual(await shown(), [WALLET_2, WALLET]);
  register('Nobody Else', ['EB$'], 'nobody_else'); // its ticker
  assert.deepEqual(await shown(), [WALLET_2, WALLET]);
});

test('fills the keys an old cached row lacks', async () => {
  const mint = signerC.wallet; // any address, unused by the other tests
  const old = {
    liquidityUsd: 5,
    buyers24h: 2,
    developerAddress: null,
    developerHoldingPct: 1,
    twitterHandle: null,
    launchpad: null,
    fetchedAt: 1000,
  };
  db.putEnrichmentRow(mint, { status: 'ok', data: { ...old, name: 'Old', symbol: 'OLD' } as any, fetchedAt: 1000 });
  db.saveMatch('mira', { type: 'dex_new', mint, name: 'Old', symbol: 'OLD', pool: null, timestamp: 40 });
  const enrichment = {
    ...old,
    buys24h: null,
    sells24h: null,
    devSells7d: null,
    devSoldUsd7d: null,
    devLastSellTx: null,
    devLastSellAt: null,
    devSellsAtLeast: false,
  };

  assert.deepEqual((await call('GET', `/api/mints/${mint}`)).body.enrichment, enrichment);
  const { matches } = (await call('GET', `/api/creators/${WALLET}/matches`)).body;
  assert.deepEqual(matches.find((m: any) => m.mint === mint).enrichment, enrichment);
});

// A creator and coins of their own, so the other tests' data cannot make a check pass.
const checker = createSigner().wallet;
const anyMint = () => createSigner().wallet;
const check = (mint: string, wallet = checker) => call('GET', `/api/mints/${mint}/disown-check?wallet=${wallet}`);
const info = (name: string, symbol: string, twitterHandle: string | null): TokenInfoResult => ({
  status: 'ok',
  data: { ...normalizeTokenInfo(fixture, 500), name, symbol, twitterHandle },
});
const registerChecker = () =>
  db.upsertCreator({ wallet: checker, name: 'Quorra Vance', tickers: ['QVNC'], xHandle: 'quorra_v' }, 1000);
const answer = (reason: string, disowned = false) => ({ shown: reason === 'ok', reason, disowned });

test('disown-check rejects an invalid mint or wallet', async () => {
  assertError(await check('nope'), 400, 'invalid_address');
  assertError(await check(MINT, 'nope'), 400, 'invalid_address');
  assertError(await call('GET', `/api/mints/${MINT}/disown-check`), 400, 'invalid_address');
});

test('disown-check answers no_profile without a fetch', async () => {
  const count = fetches;
  const res = await check(anyMint(), anyMint());
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, answer('no_profile'));
  assert.equal(fetches, count);
});

test('disown-check answers ok from the stored match without a fetch', async () => {
  registerChecker();
  const byTerm = anyMint();
  db.saveMatch('quorra vance', { type: 'dex_new', mint: byTerm, name: 'Zzz', symbol: 'ZZ', pool: null, timestamp: 1 });
  const byName = anyMint();
  db.saveMatch('other', { type: 'dex_new', mint: byName, name: 'Zzz', symbol: 'QVNC', pool: null, timestamp: 1 });
  const count = fetches;
  assert.deepEqual((await check(byTerm)).body, answer('ok'));
  assert.deepEqual((await check(byName)).body, answer('ok'));
  assert.equal(fetches, count);
});

test('disown-check judges an unmatched coin by what CoinGecko says of it', async () => {
  registerChecker();
  const byName = anyMint();
  infos.set(byName, info('Quorra Vance', 'ZZ', null));
  const byHandle = anyMint();
  infos.set(byHandle, info('Zzz', 'ZZ', 'Quorra_V'));
  const unrelated = anyMint();
  infos.set(unrelated, info('Zzz', 'ZZ', 'someone'));
  const failing = anyMint();
  infos.set(failing, { status: 'error', message: 'down' });
  const count = fetches;
  assert.deepEqual((await check(byName)).body, answer('ok'));
  assert.deepEqual((await check(byHandle)).body, answer('ok'));
  assert.deepEqual((await check(unrelated)).body, answer('no_match'));
  assert.deepEqual((await check(failing)).body, answer('unavailable'));
  assert.equal(fetches, count + 4);
});

test('disown-check reports a recorded disown, and agrees with the mint report on showing it', async () => {
  registerChecker();
  const fitting = anyMint();
  infos.set(fitting, info('Quorra Vance', 'ZZ', null));
  const unrelated = anyMint();
  infos.set(unrelated, info('Zzz', 'ZZ', null));
  for (const [mint, last, reason, shown] of [
    [fitting, '4', 'ok', [checker]],
    [unrelated, '5', 'no_match', []],
  ] as const) {
    verification = { ...verified, mint, wallet: checker, memo: `namesake:disown:${mint}` };
    assert.equal((await call('POST', '/api/disowns', { signature: '1'.repeat(63) + last })).status, 201);
    assert.deepEqual((await check(mint)).body, answer(reason, true));
    assert.deepEqual((await call('GET', `/api/mints/${mint}`)).body.disowns.map((d: any) => d.wallet), shown);
  }
  verification = verified;
});

test('hides internal errors', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(db, 'getCreator', () => {
    throw new Error('secret detail');
  });
  const res = await call('GET', `/api/creators/${WALLET}`);
  assert.deepEqual(res.body, { error: { code: 'internal', message: 'Internal error' } });
  assert.equal(res.status, 500);
});

const hit = (mint: string, name: string, symbol: string, liquidityUsd: number | null): SearchResult => ({
  mint,
  pool: `pool-${mint}`,
  name,
  symbol,
  poolCreatedAt: null,
  liquidityUsd,
  volume24hUsd: null,
  buys24h: null,
  sells24h: null,
  buyers24h: null,
});

// A server of its own with search wired to a fake; `searched` records the queries that reached it.
async function searching(t: TestContext, reply: SearchResultList | (() => Promise<SearchResultList>), extra: Partial<ServerOptions> = {}) {
  const searched: string[] = [];
  const other = createServer({
    ...options,
    searchPools: async (query) => {
      searched.push(query);
      return typeof reply === 'function' ? reply() : reply;
    },
    ...extra,
  });
  other.listen(0, '127.0.0.1');
  await once(other, 'listening');
  t.after(() => {
    other.closeAllConnections();
    other.close();
  });
  const url = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
  const get = async (q: string, headers: Record<string, string> = {}) => {
    const res = await fetch(`${url}/api/search?q=${encodeURIComponent(q)}`, { headers });
    return { status: res.status, body: (await res.json()) as any };
  };
  return { get, searched };
}

test('search rejects an empty, short, long or control-character query', async (t) => {
  const { get, searched } = await searching(t, { status: 'ok', data: [] });
  for (const q of ['', ' a ', '$', 'x'.repeat(65), 'mi\nra']) assertError(await get(q), 400, 'invalid_query');
  assert.deepEqual(searched, []);
});

test('search answers an empty list when nothing is found', async (t) => {
  const { get } = await searching(t, { status: 'ok', data: [] });
  assert.deepEqual((await get(' mira ')).body, { query: 'mira', network: 'solana', results: [] });
});

test('search keeps results matching by name or symbol, or whose mint is the query, and drops the rest', async (t) => {
  const data = [
    hit(OTHER_MINT, 'Other', 'OTH', 9),
    hit('A1', 'Mira Coin', 'XYZ', 5),
    hit('A2', 'Zed', 'MIRA', 7),
    hit(MINT, 'Unrelated', 'UNR', 1),
  ];
  const { get } = await searching(t, { status: 'ok', data });
  assert.deepEqual((await get('mira')).body.results.map((r: any) => r.mint), ['A1', 'A2']);
  assert.deepEqual((await get(MINT)).body.results.map((r: any) => r.mint), [MINT]);
});

test('search lists at most 20, keeping the order it is given', async (t) => {
  const data = Array.from({ length: 25 }, (_, i) => hit(`M${24 - i}`, 'Mira', 'MIRA', 24 - i));
  const { get } = await searching(t, { status: 'ok', data });
  const results = (await get('mira')).body.results;
  assert.equal(results.length, 20);
  assert.equal(results[0].mint, 'M24');
});

test('search answers 502 when CoinGecko fails, without the key, and does not cache the failure', async (t) => {
  let reply: SearchResultList = { status: 'error', message: 'HTTP 500' };
  const { get, searched } = await searching(t, async () => reply);
  const failed = await get('mira');
  assertError(failed, 502, 'search_unavailable');
  assert.ok(!JSON.stringify(failed.body).includes('HTTP 500'));
  reply = { status: 'ok', data: [hit('A1', 'Mira', 'MIRA', 1)] };
  assert.equal((await get('mira')).body.results.length, 1);
  assert.equal(searched.length, 2);
});

test('search answers a repeated query from its cache, without the CoinGecko budget', async (t) => {
  const { get, searched } = await searching(t, { status: 'ok', data: [] }, { searchCallsPerMin: 1 });
  assert.equal((await get('mira')).status, 200);
  assert.equal((await get(' $MIRA ')).status, 200);
  assert.deepEqual(searched, ['mira']);
  assertError(await get('other'), 429, 'rate_limited');
});

test('search limits each client address, the proxy key naming the visitor', async (t) => {
  const { get } = await searching(t, { status: 'ok', data: [] }, { searchesPerIpPerMin: 5, searchCallsPerMin: 100, proxyKey: 'k' });
  for (let i = 0; i < 5; i++) assert.equal((await get(`mira${i}`)).status, 200);
  assertError(await get('mira5'), 429, 'rate_limited');
  const visitor = { 'x-namesake-proxy-key': 'k', 'x-namesake-client-ip': '9.9.9.9' };
  assert.equal((await get('mira6', visitor)).status, 200);
});

// A server of its own with alerts on (or off), so rate limits are separate.
async function alerting(t: TestContext, extra: Partial<ServerOptions> = { alerts: { botUsername: 'NamesakeBot' } }) {
  const other = createServer({ ...options, ...extra });
  other.listen(0, '127.0.0.1');
  await once(other, 'listening');
  t.after(() => {
    other.closeAllConnections();
    other.close();
  });
  const url = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
  return async (method: string, path: string, body?: unknown) => {
    const res = await fetch(url + path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, headers: res.headers, body: (await res.json()) as any };
  };
}

const alertPath = (wallet: string, suffix = 'alert-link') => `/api/creators/${wallet}/${suffix}`;

test('alert-link answers a t.me link whose code is stored only as a hash', async (t) => {
  const send = await alerting(t);
  assert.equal((await put(profile, signerD.wallet)).status, 200);
  const res = await send('POST', alertPath(signerD.wallet), signerD.alertBody('link', 1000));
  assert.equal(res.status, 201);
  assert.equal(res.body.expiresAt, 1900);
  const code = new URL(res.body.url).searchParams.get('start')!;
  assert.equal(res.body.url, `https://t.me/NamesakeBot?start=${code}`);
  assert.equal(db.consumeAlertCode(hashCode(code), 1000), signerD.wallet);
});

test('alert-link rejects bad, profile-signed and stale signatures and a replayed nonce', async (t) => {
  const send = await alerting(t);
  const path = alertPath(signerD.wallet);
  const good = signerD.alertBody('link', 1000);
  assertError(await send('POST', path, { ...good, signature: signerB.alertBody('link', 1000).signature }), 401, 'bad_signature');
  const { nonce, issuedAt, signature } = signerD.profileBody(profile, 1000);
  assertError(await send('POST', path, { nonce, issuedAt, signature }), 401, 'bad_signature');
  assertError(await send('POST', path, signerD.alertBody('link', 1000 - 301)), 401, 'stale_message');
  assertError(await send('POST', path, signerD.alertBody('unlink', 1000, good.nonce)), 401, 'bad_signature');
  assert.equal((await send('POST', path, good)).status, 201);
  assertError(await send('POST', path, good), 409, 'nonce_used');
  assertError(await send('POST', path, { ...good, nonce: 'short' }), 400, 'invalid_body');
});

test('alert routes answer 404 for a wallet without a profile', async (t) => {
  const send = await alerting(t);
  const stranger = createSigner();
  const body = stranger.alertBody('link', 1000);
  assertError(await send('POST', alertPath(stranger.wallet), body), 404, 'not_found');
  assertError(await send('GET', alertPath(stranger.wallet, 'alerts')), 404, 'not_found');
});

test('alert routes answer 503 and health shows no alerts when no bot is configured', async (t) => {
  const send = await alerting(t, {});
  const body = signerD.alertBody('link', 1000);
  assertError(await send('POST', alertPath(signerD.wallet), body), 503, 'alerts_disabled');
  assertError(await send('DELETE', alertPath(signerD.wallet), body), 503, 'alerts_disabled');
  assertError(await send('GET', alertPath(signerD.wallet, 'alerts')), 503, 'alerts_disabled');
  assert.equal((await send('GET', '/api/health')).body.alerts, null);
});

test('health names the bot when alerts are on', async (t) => {
  const send = await alerting(t);
  assert.deepEqual((await send('GET', '/api/health')).body.alerts, { botUsername: 'NamesakeBot' });
});

test('alert-link DELETE unlinks every chat and alerts counts what is left', async (t) => {
  const send = await alerting(t);
  db.addAlertChat(signerD.wallet, '111');
  db.addAlertChat(signerD.wallet, '222');
  assert.deepEqual((await send('GET', alertPath(signerD.wallet, 'alerts'))).body, { linkedChats: 2 });
  const res = await send('DELETE', alertPath(signerD.wallet), signerD.alertBody('unlink', 1000));
  assert.deepEqual([res.status, res.body], [200, { unlinked: 2 }]);
  assert.deepEqual((await send('GET', alertPath(signerD.wallet, 'alerts'))).body, { linkedChats: 0 });
});

test('alert-link shares the profile rate limit', async (t) => {
  const send = await alerting(t, { alerts: { botUsername: 'B' }, profilePutsPerMin: 2 });
  for (let i = 0; i < 2; i++) assert.equal((await send('POST', alertPath(signerD.wallet), signerD.alertBody('link', 1000))).status, 201);
  assertError(await send('POST', alertPath(signerD.wallet), signerD.alertBody('link', 1000)), 429, 'rate_limited');
});

test('CORS preflight allows DELETE with the same headers as PUT', async () => {
  const res = await fetch(base + alertPath(WALLET), { method: 'OPTIONS' });
  assert.equal(res.status, 204);
  assert.match(res.headers.get('access-control-allow-methods')!, /DELETE/);
  assert.equal(res.headers.get('access-control-allow-headers'), 'Content-Type');
});

test('creator suffixes other than matches and alerts are not served as matches', async () => {
  assertError(await call('GET', alertPath(WALLET)), 404, 'not_found');
  assertError(await call('GET', alertPath(WALLET, 'other')), 404, 'not_found');
  assert.equal(Array.isArray((await call('GET', alertPath(WALLET, 'matches'))).body.matches), true);
});

test('alert routes answer 400 for a body that is not an object', async (t) => {
  const send = await alerting(t);
  for (const body of [null, 5, [], 'x']) {
    for (const method of ['POST', 'DELETE']) assertError(await send(method, alertPath(signerD.wallet), body), 400, 'invalid_body');
  }
});

test('search keys the cache on the raw text of an address, not its normal form', async (t) => {
  const other = OTHER_MINT.replace('3eie', '3Eie');
  const { get, searched } = await searching(t, { status: 'ok', data: [hit(OTHER_MINT, 'Other', 'OTH', 1)] });
  assert.equal((await get(OTHER_MINT)).body.query, OTHER_MINT);
  assert.equal((await get(other)).body.query, other);
  assert.deepEqual(searched, [OTHER_MINT, other]);
  await get('Mira');
  await get('mira');
  assert.equal(searched.length, 3);
});

test('unlink revokes outstanding link codes', async (t) => {
  const send = await alerting(t);
  db.createAlertCode('stale-code', signerD.wallet, 5000);
  db.createAlertCode('other-wallet', WALLET_2, 5000);
  assert.equal((await send('DELETE', alertPath(signerD.wallet), signerD.alertBody('unlink', 1000))).status, 200);
  assert.equal(db.consumeAlertCode('stale-code', 1000), null);
  assert.equal(db.consumeAlertCode('other-wallet', 1000), WALLET_2);
});

// verify-handle: its own database and server, with X replaced by a fake.
async function verifying(t: TestContext, over: Partial<ServerOptions> = {}) {
  const vdb = openDb(':memory:');
  const hooks: Creator[] = [];
  let asked: string[] = [];
  let answer: Tweet | Error = { authorHandle: 'mira', tweetId: '123', text: '' };
  const other = createServer({
    ...options,
    db: vdb,
    onCreatorChange: (c) => hooks.push(c),
    fetchTweet: async (url) => {
      asked.push(url);
      if (answer instanceof Error) throw answer;
      return answer;
    },
    ...over,
  });
  other.listen(0, '127.0.0.1');
  await once(other, 'listening');
  t.after(() => {
    other.closeAllConnections();
    other.close();
    vdb.close();
  });
  const origin = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
  const send = async (method: string, wallet: string, body?: unknown) => {
    const res = await fetch(`${origin}/api/creators/${wallet}/verify-handle`, {
      method,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const signer = createSigner();
  const wallet = signer.wallet;
  vdb.upsertCreator({ wallet, ...profile }, 1);
  return {
    vdb, wallet, signer, origin, hooks, asked, send,
    tweets: (tweet: Tweet | Error) => void (answer = tweet),
    verify: (tweetUrl = 'https://x.com/mira/status/123') => send('POST', wallet, { tweetUrl }),
  };
}
const tweetOf = (wallet: string, over: Partial<Tweet> = {}): Tweet => ({
  authorHandle: 'Mira', tweetId: '123', text: `my wallet ${wallet}`, ...over,
});

test('verify-handle marks the profile verified when the tweet comes from its handle and names the wallet', async (t) => {
  const v = await verifying(t);
  v.tweets(tweetOf(v.wallet));
  const res = await v.verify('https://x.com/mira/status/123?s=20#top');
  assert.deepEqual([res.status, res.body], [200, { handleVerified: true }]);
  assert.deepEqual(v.asked, ['https://x.com/i/status/123']);
  assert.equal(v.vdb.getCreator(v.wallet)?.handleVerified, true);
  assert.deepEqual(v.hooks.map((c) => [c.wallet, c.handleVerified]), [[v.wallet, true]]);
});

test('verify-handle is idempotent and does not ask X again', async (t) => {
  const v = await verifying(t);
  v.vdb.verifyHandle(v.wallet, 'mira', profile.name);
  const res = await v.verify('not even a url');
  assert.deepEqual([res.status, res.body], [200, { handleVerified: true }]);
  assert.deepEqual(v.asked, []);
});

test('verify-handle rejects bad wallets, unknown profiles and bad bodies', async (t) => {
  const v = await verifying(t);
  assertError(await v.send('POST', 'nope', { tweetUrl: 'x' }), 400, 'invalid_address');
  assertError(await v.send('POST', WALLET_2, { tweetUrl: 'https://x.com/a/status/1' }), 404, 'not_found');
  for (const body of ['null', '5', '[]', '{}', '{"tweetUrl":5}', 'nope', { tweetUrl: 'h'.repeat(301) }]) {
    assertError(await v.send('POST', v.wallet, body), 400, 'invalid_body');
  }
  assert.deepEqual(v.asked, []);
});

test('verify-handle accepts only https x.com post links', async (t) => {
  const v = await verifying(t);
  for (const url of [
    'https://evil.com/mira/status/123', 'https://x.com.evil.com/mira/status/123', 'http://x.com/mira/status/123',
    'https://x.com/mira', 'https://x.com/mira/status/', 'https://x.com/mira/status/abc', 'https://x.com/mira/status/1' + '2'.repeat(25),
    'https://x.com/a/b/status/1', 'javascript:alert(1)', 'mira', '',
  ]) {
    assertError(await v.verify(url), 400, 'invalid_tweet_url');
  }
  assert.deepEqual(v.asked, []);
  v.tweets(tweetOf(v.wallet));
  for (const url of [
    'https://x.com/i/status/123', 'https://x.com/i/web/status/123', 'https://twitter.com/mira/status/123',
    'https://mobile.twitter.com/mira/status/123', 'https://www.x.com/mira/status/123/', 'https://mobile.x.com/mira/status/123',
  ]) {
    v.vdb.upsertCreator({ wallet: v.wallet, ...profile, name: 'Mira Quell ' + url.length }, 2); // unverifies again
    assert.equal((await v.verify(url)).status, 200, url);
  }
});

test('verify-handle ignores the handle typed in the link and trusts the author X reports', async (t) => {
  const v = await verifying(t);
  v.tweets(tweetOf(v.wallet));
  assert.equal((await v.verify('https://x.com/someoneelse/status/123')).status, 200);
});

test('verify-handle refuses a tweet by another author or without the wallet', async (t) => {
  const v = await verifying(t);
  v.tweets(tweetOf(v.wallet, { authorHandle: 'other' }));
  assertError(await v.verify(), 422, 'author_mismatch');
  v.tweets(tweetOf(v.wallet, { text: 'no wallet' }));
  assertError(await v.verify(), 422, 'wallet_not_in_tweet');
  v.tweets(tweetOf(v.wallet, { text: `${v.wallet}x` }));
  assertError(await v.verify(), 422, 'wallet_not_in_tweet');
  assert.equal(v.vdb.getCreator(v.wallet)?.handleVerified, false);
});

test('verify-handle maps X failures without echoing them', async (t) => {
  const v = await verifying(t);
  v.tweets(new XEmbedError('unavailable'));
  const gone = await v.verify();
  assertError(gone, 422, 'tweet_unavailable');
  v.tweets(new XEmbedError('upstream'));
  assertError(await v.verify(), 502, 'x_unavailable');
  v.tweets(new Error('secret upstream detail'));
  const down = await v.verify();
  assertError(down, 502, 'x_unavailable');
  assert.ok(!JSON.stringify(down.body).includes('secret'));
});

test('verify-handle answers 409 handle_taken when another wallet is verified for the handle', async (t) => {
  const v = await verifying(t);
  const other = createSigner().wallet;
  v.vdb.upsertCreator({ wallet: other, ...profile, xHandle: 'MIRA' }, 1);
  v.vdb.verifyHandle(other, 'mira', profile.name);
  v.tweets(tweetOf(v.wallet));
  assertError(await v.verify(), 409, 'handle_taken');
  assert.equal(v.vdb.getCreator(v.wallet)?.handleVerified, false);
  assert.deepEqual(v.hooks, []);
});

test('verify-handle answers 409 profile_changed when the profile changes during the lookup', async (t) => {
  let v!: Awaited<ReturnType<typeof verifying>>;
  v = await verifying(t, {
    fetchTweet: async () => {
      v.vdb.upsertCreator({ wallet: v.wallet, ...profile, name: 'Changed Name' }, 2);
      return tweetOf(v.wallet);
    },
  });
  assertError(await v.verify(), 409, 'profile_changed');
});

test('verify-handle is rate limited per address and only answers POST', async (t) => {
  const v = await verifying(t, { profilePutsPerMin: 1 });
  v.tweets(tweetOf(v.wallet, { text: 'no wallet' }));
  assertError(await v.verify(), 422, 'wallet_not_in_tweet');
  assertError(await v.verify(), 429, 'rate_limited');
  const w = await verifying(t);
  for (const method of ['GET', 'PUT', 'DELETE']) assertError(await w.send(method, w.wallet), 404, 'not_found');
});

test('a profile change still resets verification, and a verified profile is then locked', async (t) => {
  const v = await verifying(t);
  const edit = (body: any) =>
    fetch(`${v.origin}/api/creators/${v.signer.wallet}`, {
      method: 'PUT',
      body: JSON.stringify(v.signer.profileBody(body, 1000)),
    }).then(async (res) => ({ status: res.status, body: (await res.json()) as any }));
  assert.equal((await edit(profile)).status, 200);
  v.tweets(tweetOf(v.signer.wallet));
  assert.equal((await v.send('POST', v.signer.wallet, { tweetUrl: 'https://x.com/i/status/123' })).status, 200);
  assertError(await edit({ ...profile, tickers: ['NEW'] }), 409, 'creator_locked');
  assert.equal(v.vdb.getCreator(v.signer.wallet)?.handleVerified, true);
  // Verified before a change that bypasses the lock (the manual script path) resets it.
  assert.equal(v.vdb.upsertCreator({ wallet: v.signer.wallet, ...profile, tickers: ['NEW'] }, 2).handleVerified, false);
});
