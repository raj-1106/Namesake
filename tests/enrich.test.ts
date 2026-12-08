import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PoolsResult, TokenInfoResult, WalletTradesResult } from '../src/coingecko.ts';
import { openDb } from '../src/db.ts';
import { createBucket, createEnricher } from '../src/enrich.ts';
import type { TokenInfoData } from '../src/types.ts';

const data: TokenInfoData = {
  liquidityUsd: null,
  buyers24h: null,
  buys24h: null,
  sells24h: null,
  devSells7d: null,
  devSoldUsd7d: null,
  devLastSellTx: null,
  devLastSellAt: null,
  devSellsAtLeast: false,
  developerAddress: 'dev',
  developerHoldingPct: 1,
  twitterHandle: null,
  launchpad: null,
  fetchedAt: 1000,
  name: 'Mira',
  symbol: 'MIRA',
};

function setup(callsPerMin = 30) {
  const state = {
    time: 1000,
    calls: 0,
    poolCalls: 0,
    tradeCalls: [] as string[][],
    result: { status: 'ok', data } as TokenInfoResult,
    pools: { status: 'ok', data: { liquidityUsd: null, buyers24h: null, buys24h: null, sells24h: null } } as PoolsResult,
    trades: { status: 'not_found' } as WalletTradesResult,
  };
  const db = openDb(':memory:');
  const enricher = createEnricher({
    db,
    fetchInfo: async () => {
      state.calls++;
      return state.result;
    },
    fetchPools: async () => {
      state.poolCalls++;
      return state.pools;
    },
    fetchTrades: async (developer, mint) => {
      state.tradeCalls.push([developer, mint]);
      return state.trades;
    },
    now: () => state.time,
    callsPerMin,
  });
  return { state, db, enricher };
}

test('bucket allows a burst of perMin calls and refills over time', () => {
  let time = 0;
  const take = createBucket(2, () => time);
  assert.deepEqual([take(), take(), take()], [true, true, false]);
  time = 29;
  assert.equal(take(), false);
  time = 30;
  assert.deepEqual([take(), take()], [true, false]);
  time = 3600;
  assert.deepEqual([take(), take(), take()], [true, true, false]);
});

test('caches each status for its own TTL', async () => {
  for (const [result, ttl] of [
    [{ status: 'ok', data }, 900],
    [{ status: 'not_found' }, 600],
    [{ status: 'error', message: 'HTTP 500' }, 120],
  ] as const) {
    const { state, enricher } = setup();
    state.result = result;
    state.pools = pools;
    const expected = result.status === 'ok' ? merged : null;
    assert.deepEqual(await enricher.get('m'), expected);
    state.time += ttl - 1;
    assert.deepEqual(await enricher.get('m'), expected);
    assert.equal(state.calls, 1, result.status);
    state.time += 1;
    await enricher.get('m');
    assert.equal(state.calls, 2, result.status);
  }
});

test('fetches a result without liquidity again after 2 minutes, or sooner when asked', async () => {
  const { state, enricher } = setup();
  await enricher.get('m');
  state.time += 119;
  await enricher.get('m');
  assert.equal(state.calls, 1);
  state.time += 1;
  state.pools = pools;
  assert.deepEqual(await enricher.get('m'), merged);

  state.time += 60;
  await enricher.get('m');
  assert.equal(state.calls, 2);
  await enricher.get('m', 60);
  assert.equal(state.calls, 3);
});

test('keeps the last good data through an error and drops it on not_found', async () => {
  const { state, db, enricher } = setup();
  assert.equal(enricher.cached('m'), null);
  await enricher.get('m');

  state.time += 900;
  state.result = { status: 'error', message: 'timeout' };
  assert.deepEqual(await enricher.get('m'), data);
  assert.deepEqual(db.getEnrichmentRow('m'), { status: 'error', data, fetchedAt: 1900 });
  assert.deepEqual(enricher.cached('m'), data);

  state.time += 120;
  state.result = { status: 'not_found' };
  assert.equal(await enricher.get('m'), null);
  assert.equal(enricher.cached('m'), null);
  assert.equal(state.calls, 3);
});

test('makes no call and leaves the row alone when the bucket is empty', async () => {
  const { state, db, enricher } = setup(1);
  await enricher.get('a');
  assert.equal(await enricher.get('b'), null);
  assert.equal(db.getEnrichmentRow('b'), null);

  state.time += 900; // refills one token
  await enricher.get('b');
  const before = db.getEnrichmentRow('a');
  assert.deepEqual(await enricher.get('a'), data);
  assert.deepEqual(db.getEnrichmentRow('a'), before);
  assert.equal(state.calls, 2);
});

test('shares one in-flight fetch per mint', async () => {
  const { state, enricher } = setup(1);
  const results = await Promise.all([enricher.get('m'), enricher.get('m')]);
  assert.deepEqual(results, [data, data]);
  assert.equal(state.calls, 1);
});

test('enrichers keep separate buckets and share in-flight fetches', async () => {
  const db = openDb(':memory:');
  let calls = 0;
  const options = {
    db,
    fetchInfo: async (): Promise<TokenInfoResult> => {
      calls++;
      return { status: 'ok', data };
    },
    fetchPools: async (): Promise<PoolsResult> => ({ status: 'not_found' }),
    fetchTrades: async (): Promise<WalletTradesResult> => ({ status: 'not_found' }),
    now: () => 1000,
    callsPerMin: 1,
    inFlight: new Map<string, Promise<TokenInfoData | null>>(),
  };
  const listener = createEnricher(options);
  const onDemand = createEnricher(options);

  await onDemand.get('a');
  assert.equal(await onDemand.get('b'), null); // its bucket is now empty
  assert.deepEqual(await listener.get('b'), data);
  assert.equal(calls, 2);

  const fresh = { ...options, callsPerMin: 5 };
  const results = await Promise.all([createEnricher(fresh).get('c'), createEnricher(fresh).get('c')]);
  assert.deepEqual(results, [data, data]);
  assert.equal(calls, 3);
});

const pools: PoolsResult = { status: 'ok', data: { liquidityUsd: 1442.1029, buyers24h: 3, buys24h: 5, sells24h: 3 } };
const merged = { ...data, liquidityUsd: 1442.1029, buyers24h: 3, buys24h: 5, sells24h: 3 };

test('adds liquidity and buyers from the pools call, cached under the same TTL', async () => {
  const { state, db, enricher } = setup();
  state.pools = pools;
  const results = await Promise.all([enricher.get('m'), enricher.get('m')]);
  assert.deepEqual(results, [merged, merged]);
  assert.deepEqual(db.getEnrichmentRow('m'), { status: 'ok', data: merged, fetchedAt: 1000 });
  state.time += 899;
  await enricher.get('m');
  assert.deepEqual([state.calls, state.poolCalls], [1, 1]);
});

test('skips the pools call unless the info call succeeds', async () => {
  for (const result of [{ status: 'not_found' }, { status: 'error', message: 'HTTP 500' }] as const) {
    const { state, enricher } = setup();
    state.result = result;
    await enricher.get('m');
    assert.deepEqual([state.calls, state.poolCalls], [1, 0]);
  }
});

test('stores ok without liquidity or buyers when the pools call fails', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const { state, db, enricher } = setup();
  state.pools = { status: 'error', message: 'HTTP 429' };
  assert.deepEqual(await enricher.get('m'), data);
  assert.deepEqual(db.getEnrichmentRow('m'), { status: 'ok', data, fetchedAt: 1000 });
  assert.equal(state.poolCalls, 1);
  assert.match(String(log.mock.calls[0].arguments[0]), /HTTP 429/);
});

test('takes one bucket token per HTTP call', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { state, db, enricher } = setup(4);
  state.pools = pools;
  assert.deepEqual(await enricher.get('a'), merged); // three tokens
  assert.deepEqual(await enricher.get('b'), data); // the last token, none left for pools or trades
  assert.deepEqual([state.calls, state.poolCalls, state.tradeCalls.length], [2, 1, 1]);
  assert.equal(db.getEnrichmentRow('b')?.status, 'ok');
  assert.equal(await enricher.get('c'), null);
  assert.deepEqual([state.calls, state.poolCalls], [2, 1]);
});

test('keeps the previous liquidity and buyers when a later pools call fails or is skipped', async (t) => {
  t.mock.method(console, 'log', () => {});
  for (const failure of [{ status: 'error', message: 'HTTP 429' }, 'no token'] as const) {
    const { state, db, enricher } = setup();
    state.pools = pools;
    await enricher.get('m');
    state.time += 900;
    let later = enricher;
    if (failure === 'no token') {
      // A bucket of 1 gives its only token to the info call.
      later = createEnricher({
        db,
        fetchInfo: async () => state.result,
        fetchPools: async () => assert.fail('pools was called'),
        fetchTrades: async () => assert.fail('trades was called'),
        now: () => state.time,
        callsPerMin: 1,
      });
    } else {
      state.pools = failure;
    }
    assert.deepEqual(await later.get('m'), merged);
    assert.deepEqual(db.getEnrichmentRow('m'), { status: 'ok', data: merged, fetchedAt: 1900 });
  }
});

test('clears liquidity and buyers when a later pools call finds none', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { state, db, enricher } = setup();
  state.pools = pools;
  await enricher.get('m');
  state.time += 900;
  state.pools = { status: 'not_found' };
  assert.deepEqual(await enricher.get('m'), data);
  assert.deepEqual(db.getEnrichmentRow('m'), { status: 'ok', data, fetchedAt: 1900 });
});

// SYNTHETIC wallet-trades values: the response shape is from the CoinGecko docs and no fixture exists.
const dev = { devSells7d: 2, devSoldUsd7d: 12.5, devLastSellTx: 'tx', devLastSellAt: 900, devSellsAtLeast: true };
const trades: WalletTradesResult = { status: 'ok', data: dev };

test('adds developer sells from one wallet trades call, one bucket token per call', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { state, db, enricher } = setup(3);
  state.pools = pools;
  state.trades = trades;
  assert.deepEqual(await enricher.get('m'), { ...merged, ...dev });
  assert.deepEqual(db.getEnrichmentRow('m')?.data, { ...merged, ...dev });
  assert.deepEqual([state.calls, state.poolCalls, state.tradeCalls], [1, 1, [['dev', 'm']]]);
  assert.equal(await enricher.get('other'), null); // all three tokens are spent
});

test('keeps the previous developer sells when the trades call fails or is skipped', async (t) => {
  t.mock.method(console, 'log', () => {});
  for (const failure of ['error', 'no token'] as const) {
    const { state, db, enricher } = setup();
    state.trades = trades;
    await enricher.get('m');
    state.time += 900;
    let later = enricher;
    if (failure === 'no token') {
      // A bucket of 2 gives its tokens to the info and pools calls.
      later = createEnricher({
        db,
        fetchInfo: async () => state.result,
        fetchPools: async () => state.pools,
        fetchTrades: async () => assert.fail('trades was called'),
        now: () => state.time,
        callsPerMin: 2,
      });
    } else {
      state.trades = { status: 'error', message: 'HTTP 429' };
    }
    assert.deepEqual(await later.get('m'), { ...data, ...dev }, failure);
  }
});

test('clears developer sells when the trades call finds nothing or there is no developer address', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { state, enricher } = setup();
  state.trades = trades;
  await enricher.get('m');
  state.time += 900;
  state.trades = { status: 'not_found' };
  assert.deepEqual(await enricher.get('m'), data);

  state.time += 900;
  state.trades = trades;
  await enricher.get('m');
  state.time += 900;
  state.result = { status: 'ok', data: { ...data, developerAddress: null } };
  assert.deepEqual(await enricher.get('m'), { ...data, developerAddress: null });
  assert.equal(state.tradeCalls.length, 3);
});

test('drops the previous developer sells when the developer changes and the trades call fails', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { state, enricher } = setup();
  state.trades = trades;
  await enricher.get('m');
  state.time += 900;
  state.result = { status: 'ok', data: { ...data, developerAddress: 'dev2' } };
  state.trades = { status: 'error', message: 'HTTP 429' };
  assert.deepEqual(await enricher.get('m'), { ...data, developerAddress: 'dev2' });
});
