import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fetchSearchPools, fetchTokenInfo, fetchTokenPools, fetchWalletTrades, normalizeTokenInfo } from '../src/coingecko.ts';

const MINT = 'C2K27731JhWeypJ8UgiKaf5D7jFn8mHdoVtcvuvJpump';
const fixture = readFileSync(new URL(`./fixtures/coingecko-info-${MINT}.json`, import.meta.url), 'utf8');
const KEY = 'test-key-123';

const responding = (status: number, body: string) => (async () => new Response(body, { status })) as typeof fetch;

test('normalizes the recorded token info', () => {
  assert.deepEqual(normalizeTokenInfo(JSON.parse(fixture), 42), {
    liquidityUsd: null,
    buyers24h: null,
    buys24h: null,
    sells24h: null,
    devSells7d: null,
    devSoldUsd7d: null,
    devLastSellTx: null,
    devLastSellAt: null,
    devSellsAtLeast: false,
    developerAddress: 'EQYDAdxhwQVbTAA1TuHcdSm5XgprbGpL3bEoaZLR3j2',
    developerHoldingPct: 0.11,
    twitterHandle: null,
    launchpad: 'Pump Fun',
    fetchedAt: 42,
    name: 'EB$',
    symbol: 'EB$',
  });
});

test('strips @ from the handle and reports no launchpad without launchpad details', () => {
  const info = normalizeTokenInfo({ data: { attributes: { twitter_handle: '@mira', categories: ['Meme'] } } }, 1);
  assert.equal(info.twitterHandle, 'mira');
  assert.equal(info.launchpad, null);
  assert.equal(info.developerHoldingPct, null);
  assert.equal(info.name, null);
});

test('requests the token info endpoint with the key header', async () => {
  const calls: [string, RequestInit][] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return new Response(fixture);
  }) as unknown as typeof fetch;

  const result = await fetchTokenInfo(MINT, { apiKey: KEY, fetchImpl });
  assert.equal(result.status, 'ok');
  assert.equal(result.status === 'ok' && result.data.name, 'EB$');
  assert.equal(calls[0][0], `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${MINT}/info`);
  assert.equal(new Headers(calls[0][1].headers).get('x-cg-pro-api-key'), KEY);
});

test('maps 404 to not_found and other failures to error without leaking the key', async () => {
  assert.deepEqual(await fetchTokenInfo(MINT, { apiKey: KEY, fetchImpl: responding(404, '{}') }), { status: 'not_found' });

  const failures = [
    responding(429, '{}'),
    responding(500, KEY),
    responding(200, 'not json'),
    responding(200, '{"data":[]}'),
    (async () => {
      throw new TypeError(`bad header ${KEY}`);
    }) as typeof fetch,
  ];
  for (const fetchImpl of failures) {
    const result = await fetchTokenInfo(MINT, { apiKey: KEY, fetchImpl });
    assert.equal(result.status, 'error');
    assert.ok(!JSON.stringify(result).includes(KEY));
  }
});

test('times out a hanging request', async () => {
  const keepAlive = setTimeout(() => {}, 1000); // AbortSignal.timeout does not hold the event loop open
  const fetchImpl = ((_url: string, init: RequestInit) =>
    new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))) as unknown as typeof fetch;
  const result = await fetchTokenInfo(MINT, { apiKey: KEY, fetchImpl, timeoutMs: 10 });
  clearTimeout(keepAlive);
  assert.equal(result.status, 'error');
});

const poolsFixture = readFileSync(new URL(`./fixtures/coingecko-pools-${MINT}.json`, import.meta.url), 'utf8');

test('requests the token pools endpoint and reads the recorded response', async () => {
  const calls: [string, RequestInit][] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return new Response(poolsFixture);
  }) as unknown as typeof fetch;

  const result = await fetchTokenPools(MINT, { apiKey: KEY, fetchImpl });
  assert.deepEqual(result, { status: 'ok', data: { liquidityUsd: 1442.1029, buyers24h: 3, buys24h: 5, sells24h: 3 } });
  assert.equal(calls[0][0], `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${MINT}/pools`);
  assert.equal(new Headers(calls[0][1].headers).get('x-cg-pro-api-key'), KEY);
});

test('sums liquidity over pools and takes buyers from the top pool only', async () => {
  const pool = (reserve: unknown, buyers: unknown) => ({
    attributes: { reserve_in_usd: reserve, transactions: { h24: { buyers } } },
  });
  for (const [pools, liquidityUsd, buyers24h] of [
    [[pool('10.5', 4), pool('2', 9), pool(null, 1)], 12.5, 4],
    [[pool(null, '4'), pool('x', 9)], null, null],
    [[{ attributes: {} }], null, null],
    [[], null, null],
  ] as const) {
    const result = await fetchTokenPools(MINT, { apiKey: KEY, fetchImpl: responding(200, JSON.stringify({ data: pools })) });
    assert.deepEqual(result, { status: 'ok', data: { liquidityUsd, buyers24h, buys24h: null, sells24h: null } });
  }
});

test('maps pools failures like token info failures', async () => {
  assert.deepEqual(await fetchTokenPools(MINT, { apiKey: KEY, fetchImpl: responding(404, '{}') }), { status: 'not_found' });
  const failures = [
    responding(429, '{}'),
    responding(200, 'not json'),
    responding(200, '{"data":{}}'),
    (async () => {
      throw new TypeError(`bad header ${KEY}`);
    }) as typeof fetch,
  ];
  for (const fetchImpl of failures) {
    const result = await fetchTokenPools(MINT, { apiKey: KEY, fetchImpl });
    assert.equal(result.status, 'error');
    assert.ok(!JSON.stringify(result).includes(KEY));
  }
});

// SYNTHETIC: built to the shape documented at https://docs.coingecko.com/reference/wallet-trades.md.
// No recorded fixture exists, so these tests do not prove the live response looks like this.
const DEV = 'EQYDAdxhwQVbTAA1TuHcdSm5XgprbGpL3bEoaZLR3j2';
const SOL = 'So11111111111111111111111111111111111111112';
const trade = (tx_hash: string, block_timestamp: string, volume_in_usd: unknown, over: object = {}) => ({
  attributes: {
    tx_hash,
    tx_from_address: DEV,
    block_timestamp,
    kind: 'sell',
    volume_in_usd,
    from_token_address: MINT,
    to_token_address: SOL,
    ...over,
  },
});
const walletTrades = (data: unknown[], next_cursor: string | null = null) =>
  fetchWalletTrades(DEV, MINT, { apiKey: KEY, fetchImpl: responding(200, JSON.stringify({ data, meta: { next_cursor } })) });

test('requests the wallet trades endpoint for the mint with the key header only', async () => {
  const calls: [string, RequestInit][] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return new Response('{"data":[],"meta":{"next_cursor":null}}');
  }) as unknown as typeof fetch;

  await fetchWalletTrades(DEV, MINT, { apiKey: KEY, fetchImpl });
  assert.equal(calls[0][0], `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/wallets/${DEV}/trades?token=${MINT}`);
  assert.equal(new Headers(calls[0][1].headers).get('x-cg-pro-api-key'), KEY);
});

test('counts only the developer wallet selling the mint and reports the newest sell', async () => {
  const result = await walletTrades([
    trade('older', '2026-12-05T10:00:00Z', '10.5'),
    trade('other-wallet', '2026-12-07T10:00:00Z', '100', { tx_from_address: 'someone-else' }),
    trade('dev-buy', '2026-12-07T11:00:00Z', '200', { from_token_address: SOL, to_token_address: MINT }),
    trade('newest', '2026-12-06T10:00:00Z', 2),
  ]);
  assert.deepEqual(result, {
    status: 'ok',
    data: {
      devSells7d: 2,
      devSoldUsd7d: 12.5,
      devLastSellTx: 'newest',
      devLastSellAt: Date.UTC(2026, 11, 6, 10) / 1000,
      devSellsAtLeast: false,
    },
  });
});

test('keeps the sell count when no volume parses and marks it a lower bound when there are more pages', async () => {
  const result = await walletTrades([trade('a', '2026-12-05T10:00:00Z', null)], 'next-page');
  assert.equal(result.status, 'ok');
  assert.ok(result.status === 'ok');
  assert.deepEqual([result.data.devSells7d, result.data.devSoldUsd7d, result.data.devSellsAtLeast], [1, null, true]);
});

test('matches a token address carrying the solana_ prefix', async () => {
  const result = await walletTrades([trade('a', '2026-12-05T10:00:00Z', '3', { from_token_address: `solana_${MINT}` })]);
  assert.ok(result.status === 'ok');
  assert.deepEqual([result.data.devSells7d, result.data.devSoldUsd7d], [1, 3]);
});

test('reports no sold total when any sell volume does not parse', async () => {
  const result = await walletTrades([trade('a', '2026-12-05T10:00:00Z', '10'), trade('b', '2026-12-06T10:00:00Z', 'x')]);
  assert.ok(result.status === 'ok');
  assert.deepEqual([result.data.devSells7d, result.data.devSoldUsd7d], [2, null]);
});

test('reports zero sells for an empty response', async () => {
  assert.deepEqual(await walletTrades([]), {
    status: 'ok',
    data: { devSells7d: 0, devSoldUsd7d: null, devLastSellTx: null, devLastSellAt: null, devSellsAtLeast: false },
  });
});

test('maps wallet trades failures like token info failures', async () => {
  const call = (fetchImpl: typeof fetch) => fetchWalletTrades(DEV, MINT, { apiKey: KEY, fetchImpl });
  assert.deepEqual(await call(responding(404, '{}')), { status: 'not_found' });
  const failures = [
    responding(429, '{}'),
    responding(200, 'not json'),
    responding(200, '{"data":{}}'),
    (async () => {
      throw new TypeError(`bad header ${KEY}`);
    }) as typeof fetch,
  ];
  for (const fetchImpl of failures) {
    const result = await call(fetchImpl);
    assert.equal(result.status, 'error');
    assert.ok(!JSON.stringify(result).includes(KEY));
  }
});

const pool = (address: string, base: string, reserve: string | null, h24 = { buys: 5, sells: 2, buyers: 3, sellers: 1 }) => ({
  id: `solana_${address}`,
  attributes: {
    address,
    name: 'X / SOL',
    pool_created_at: '2026-01-01T00:00:00Z',
    reserve_in_usd: reserve,
    volume_usd: { h24: '1234.5' },
    transactions: { h24 },
  },
  relationships: { base_token: { data: { id: `solana_${base}`, type: 'token' } } },
});
const token = (mint: string, name: string, symbol: string) => ({
  id: `solana_${mint}`,
  type: 'token',
  attributes: { name, symbol, address: mint },
});
const search = (data: unknown[], included: unknown[]) => JSON.stringify({ data, included });

test('search requests the search pools endpoint with the key header', async () => {
  const calls: [string, RequestInit][] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return new Response(search([], []));
  }) as unknown as typeof fetch;
  assert.deepEqual(await fetchSearchPools('mira q', { apiKey: KEY, fetchImpl }), { status: 'ok', data: [] });
  assert.equal(
    calls[0][0],
    'https://pro-api.coingecko.com/api/v3/onchain/search/pools?query=mira%20q&network=solana&include=base_token',
  );
  assert.equal(new Headers(calls[0][1].headers).get('x-cg-pro-api-key'), KEY);
});

test('search merges pools of one mint into the most liquid, sorts by liquidity and parses strings', async () => {
  const body = search(
    [pool('p1', 'A', '100.5'), pool('p2', 'A', '900'), pool('p3', 'B', '2000'), pool('p4', 'C', null), pool('p5', 'Z', '5')],
    [token('A', 'Mira', 'MIRA'), token('B', 'Mira Two', 'MR2'), token('C', 'Mira Three', 'MR3')],
  );
  const result = await fetchSearchPools('mira', { apiKey: KEY, fetchImpl: responding(200, body) });
  assert.equal(result.status, 'ok');
  const data = result.status === 'ok' ? result.data : [];
  assert.deepEqual(data.map((r) => [r.mint, r.pool, r.liquidityUsd]), [['B', 'p3', 2000], ['A', 'p2', 900], ['C', 'p4', null]]);
  assert.deepEqual(data[1], {
    mint: 'A',
    pool: 'p2',
    name: 'Mira',
    symbol: 'MIRA',
    poolCreatedAt: '2026-01-01T00:00:00Z',
    liquidityUsd: 900,
    volume24hUsd: 1234.5,
    buys24h: 5,
    sells24h: 2,
    buyers24h: 3,
  });
});

test('search maps failures and bad JSON to error without leaking the key', async () => {
  for (const fetchImpl of [responding(500, KEY), responding(404, '{}'), responding(200, 'not json'), responding(200, '{}')]) {
    const result = await fetchSearchPools('mira', { apiKey: KEY, fetchImpl });
    assert.equal(result.status, 'error');
    assert.ok(!JSON.stringify(result).includes(KEY));
  }
  const failing = (async () => {
    throw new Error(`connect failed for ${KEY}`);
  }) as typeof fetch;
  const result = await fetchSearchPools('mira', { apiKey: KEY, fetchImpl: failing });
  assert.deepEqual(result, { status: 'error', message: 'connect failed for [redacted]' });
});

test('search times out on a fetch that never resolves', async () => {
  const hanging = ((_url: string, init: RequestInit) =>
    new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))) as unknown as typeof fetch;
  const result = await fetchSearchPools('mira', { apiKey: KEY, fetchImpl: hanging, timeoutMs: 20 });
  assert.equal(result.status, 'error');
});
