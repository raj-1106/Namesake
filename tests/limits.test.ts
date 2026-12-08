import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { createServer } from '../src/api.ts';
import { openDb } from '../src/db.ts';
import type { VerifyResult } from '../src/disown.ts';
import { createEnricher } from '../src/enrich.ts';
import { createSigner } from './sign.ts';

const signature = (last: string) => '1'.repeat(63) + last;
const notFound: VerifyResult = { ok: false, status: 404, code: 'tx_not_found' };

async function setup(t: TestContext, rpcCallsPerMin: number) {
  const state = { time: 1000, calls: 0, result: notFound as VerifyResult };
  const db = openDb(':memory:');
  const now = () => state.time;
  const server = createServer({
    db,
    enricher: createEnricher({
      db,
      fetchInfo: async () => ({ status: 'not_found' }),
      fetchPools: async () => ({ status: 'not_found' }),
      fetchTrades: async () => ({ status: 'not_found' }),
      now,
      callsPerMin: 1,
    }),
    verifyDisown: async () => {
      state.calls++;
      return state.result;
    },
    cluster: 'devnet',
    webOrigin: 'http://web.local',
    onCreatorChange: () => {},
    now,
    rpcCallsPerMin,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
    db.close();
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/disowns`;
  const post = async (sig: string) => {
    const res = await fetch(url, { method: 'POST', body: JSON.stringify({ signature: sig }) });
    const body = (await res.json()) as any;
    return [res.status, body.error?.code ?? body.signature];
  };
  return { state, db, post };
}

test('answers 503 without calling the RPC once the budget is spent', async (t) => {
  const { state, post } = await setup(t, 2);
  await post(signature('2'));
  await post(signature('3'));
  assert.deepEqual(await post(signature('4')), [503, 'rpc_unavailable']);
  assert.equal(state.calls, 2);

  state.time += 30; // refills one call
  assert.deepEqual(await post(signature('4')), [404, 'tx_not_found']);
  assert.equal(state.calls, 3);
});

test('remembers tx_not_found per signature for 5 seconds', async (t) => {
  const { state, post } = await setup(t, 60);
  assert.deepEqual(await post(signature('2')), [404, 'tx_not_found']);
  state.time += 4;
  assert.deepEqual(await post(signature('2')), [404, 'tx_not_found']);
  assert.equal(state.calls, 1);
  await post(signature('3')); // another signature is looked up
  assert.equal(state.calls, 2);

  state.time += 1;
  await post(signature('2'));
  assert.equal(state.calls, 3);
});

test('does not remember RPC failures', async (t) => {
  const { state, post } = await setup(t, 60);
  state.result = { ok: false, status: 503, code: 'rpc_unavailable' };
  await post(signature('2'));
  await post(signature('2'));
  assert.equal(state.calls, 2);
});

test('does not return a disown stored for another cluster', async (t) => {
  const { state, db, post } = await setup(t, 60);
  const sig = signature('2');
  db.insertDisown({ mint: 'm', wallet: 'w', signature: sig, memo: 'x', blockTime: 1, cluster: 'mainnet-beta' });
  assert.deepEqual(await post(sig), [404, 'tx_not_found']);
  assert.equal(state.calls, 1);
});

async function lookupSetup(t: TestContext, options: { publicLookupsPerIpPerMin?: number; proxyKey?: string } = {}) {
  const state = { time: 1000, fetches: 0 };
  const db = openDb(':memory:');
  const now = () => state.time;
  const server = createServer({
    db,
    enricher: createEnricher({
      db,
      fetchInfo: async () => {
        state.fetches++;
        return { status: 'not_found' };
      },
      fetchPools: async () => ({ status: 'not_found' }),
      fetchTrades: async () => ({ status: 'not_found' }),
      now,
      callsPerMin: 100,
    }),
    verifyDisown: async () => notFound,
    cluster: 'devnet',
    webOrigin: 'http://web.local',
    onCreatorChange: () => {},
    now,
    rpcCallsPerMin: 60,
    ...options,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = async (path: string, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, { headers });
    const body = (await res.json()) as any;
    return [res.status, body.error?.code ?? 'ok'];
  };
  /** Looks up a mint, a new one unless given. */
  const lookup = (headers?: Record<string, string>, mint = createSigner().wallet) => get(`/api/mints/${mint}`, headers);
  return { state, db, get, lookup };
}

const OK = [200, 'ok'];
const LIMITED = [429, 'rate_limited'];
const from = (ip: string, key = 'proxy-secret') => ({ 'x-namesake-proxy-key': key, 'x-namesake-client-ip': ip });

test('allows 2 uncached lookups per address a minute; cached ones never count', async (t) => {
  const { state, lookup } = await lookupSetup(t);
  const mint = createSigner().wallet;
  assert.deepEqual(await lookup({}, mint), OK);
  for (let i = 0; i < 5; i++) assert.deepEqual(await lookup({}, mint), OK);
  assert.deepEqual(await lookup(), OK);
  assert.deepEqual(await lookup(), LIMITED);
  assert.deepEqual(await lookup({}, mint), OK);
  assert.equal(state.fetches, 2);

  state.time += 600; // the cached answer has expired and the bucket is full again
  await lookup();
  await lookup();
  assert.deepEqual(await lookup({}, mint), LIMITED);
});

test('disown-check shares the lookup limit, and only when it has to fetch', async (t) => {
  const { state, db, get, lookup } = await lookupSetup(t, { publicLookupsPerIpPerMin: 1 });
  const wallet = createSigner().wallet;
  const check = (mint = createSigner().wallet) => get(`/api/mints/${mint}/disown-check?wallet=${wallet}`);
  const cached = createSigner().wallet;
  assert.deepEqual(await lookup({}, cached), OK);
  assert.deepEqual(await check(), OK); // no profile, so nothing to fetch
  db.upsertCreator({ wallet, name: 'Mira Quell', tickers: ['MIRA'], xHandle: 'mira' }, 1000);
  assert.deepEqual(await check(), LIMITED);
  assert.deepEqual(await check(cached), OK);
  const matched = createSigner().wallet;
  db.saveMatch('mira', { type: 'dex_new', mint: matched, name: 'Zzz', symbol: 'ZZ', pool: null, timestamp: 1 });
  assert.deepEqual(await check(matched), OK);
  assert.equal(state.fetches, 1);
});

test("uses the proxy's client address only with the right key, each with its own limit", async (t) => {
  const { lookup } = await lookupSetup(t, { publicLookupsPerIpPerMin: 1, proxyKey: 'proxy-secret' });
  assert.deepEqual(await lookup(from('203.0.113.1')), OK);
  assert.deepEqual(await lookup(from('203.0.113.1')), LIMITED);
  assert.deepEqual(await lookup(from('203.0.113.2')), OK);

  // A wrong or missing key counts against the socket address.
  assert.deepEqual(await lookup(from('203.0.113.3', 'wrong')), OK);
  assert.deepEqual(await lookup(from('203.0.113.4', 'wrong')), LIMITED);
  assert.deepEqual(await lookup({ 'x-namesake-client-ip': '203.0.113.5' }), LIMITED);
  assert.deepEqual(await lookup(from('')), LIMITED); // so does an empty address
});

test('ignores the client address header when no proxy key is configured', async (t) => {
  const { lookup } = await lookupSetup(t, { publicLookupsPerIpPerMin: 1 });
  assert.deepEqual(await lookup(from('203.0.113.1', '')), OK);
  assert.deepEqual(await lookup(from('203.0.113.2', '')), LIMITED);
});
