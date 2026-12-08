// Adapted from Pre-sign Guard (src/coingecko/client.ts and normalize.ts), without its in-memory cache.
import type { TokenInfoData } from './types.ts';

export type TokenInfoResult =
  | { status: 'ok'; data: TokenInfoData }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

export type PoolsData = Pick<TokenInfoData, 'liquidityUsd' | 'buyers24h' | 'buys24h' | 'sells24h'>;

export type PoolsResult =
  | { status: 'ok'; data: PoolsData }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

export type WalletTradesData = Pick<
  TokenInfoData,
  'devSells7d' | 'devSoldUsd7d' | 'devLastSellTx' | 'devLastSellAt' | 'devSellsAtLeast'
>;

export type WalletTradesResult =
  | { status: 'ok'; data: WalletTradesData }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

export interface FetchTokenInfoOptions {
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  baseUrl?: string;
}

function parseNum(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

const count = (v: unknown): number | null => (typeof v === 'number' ? v : null);

export function normalizeTokenInfo(raw: any, fetchedAt: number): TokenInfoData {
  const a = raw?.data?.attributes;
  if (!a) throw new Error('token info: missing data.attributes');
  return {
    // These come from the pools endpoint.
    liquidityUsd: null,
    buyers24h: null,
    buys24h: null,
    sells24h: null,
    // These come from the wallet trades endpoint.
    devSells7d: null,
    devSoldUsd7d: null,
    devLastSellTx: null,
    devLastSellAt: null,
    devSellsAtLeast: false,
    developerAddress: str(a.developer_address),
    developerHoldingPct: parseNum(a.developer_holding_percentage), // 0-100
    twitterHandle: str(a.twitter_handle)?.replace(/^@+/, '') || null,
    launchpad: a.launchpad_details ? str(a.categories?.[0]) : null,
    fetchedAt,
    name: str(a.name),
    symbol: str(a.symbol),
  };
}

export function normalizeTokenPools(raw: any): PoolsData {
  const pools = raw?.data;
  if (!Array.isArray(pools)) throw new Error('token pools: data is not a list');
  const reserves = pools.map((p) => parseNum(p?.attributes?.reserve_in_usd)).filter((n) => n !== null);
  // Top pool only: summing would count a wallet once for every pool it bought from.
  const h24 = pools[0]?.attributes?.transactions?.h24;
  return {
    liquidityUsd: reserves.length ? reserves.reduce((sum, n) => sum + n, 0) : null,
    buyers24h: count(h24?.buyers),
    buys24h: count(h24?.buys),
    sells24h: count(h24?.sells),
  };
}

// Other CoinGecko ids carry a network prefix; the docs show none here, so accept both.
const bareAddress = (v: unknown): string | null => str(v)?.replace(/^solana_/, '') ?? null;

function normalizeWalletTrades(raw: any, developer: string, mint: string): WalletTradesData {
  const trades = raw?.data;
  if (!Array.isArray(trades)) throw new Error('wallet trades: data is not a list');
  // Not `kind`: the docs do not say which token it refers to.
  const sells = trades
    .map((t) => t?.attributes)
    .filter((a) => bareAddress(a?.from_token_address) === mint && a.tx_from_address === developer);
  const volumes = sells.map((a) => parseNum(a.volume_in_usd)).filter((n) => n !== null);
  const time = (a: any): number => Date.parse(a?.block_timestamp) || 0;
  const newest = sells.toSorted((a, b) => time(b) - time(a))[0];
  return {
    devSells7d: sells.length,
    // No partial sums: one unreadable volume leaves the total unknown.
    devSoldUsd7d: volumes.length && volumes.length === sells.length ? volumes.reduce((sum, n) => sum + n, 0) : null,
    devLastSellTx: str(newest?.tx_hash),
    devLastSellAt: time(newest) ? Math.floor(time(newest) / 1000) : null,
    devSellsAtLeast: raw.meta?.next_cursor != null,
  };
}

async function fetchOnchain<T>(
  path: string,
  normalize: (body: unknown) => T,
  opts: FetchTokenInfoOptions,
): Promise<{ status: 'ok'; data: T } | { status: 'not_found' } | { status: 'error'; message: string }> {
  const { apiKey, fetchImpl = fetch, timeoutMs = 5000, baseUrl = 'https://pro-api.coingecko.com/api/v3' } = opts;
  try {
    const res = await fetchImpl(`${baseUrl}/onchain/networks/solana/${path}`, {
      headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'error', message: `HTTP ${res.status}` };
    return { status: 'ok', data: normalize(await res.json()) };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'fetch failed';
    return { status: 'error', message: apiKey ? message.replaceAll(apiKey, '[redacted]') : message };
  }
}

export const fetchTokenInfo = (mint: string, opts: FetchTokenInfoOptions): Promise<TokenInfoResult> =>
  fetchOnchain(
    `tokens/${encodeURIComponent(mint)}/info`,
    (body) => normalizeTokenInfo(body, Math.floor(Date.now() / 1000)),
    opts,
  );

export const fetchTokenPools = (mint: string, opts: FetchTokenInfoOptions): Promise<PoolsResult> =>
  fetchOnchain(`tokens/${encodeURIComponent(mint)}/pools`, normalizeTokenPools, opts);

/** The developer wallet's trades of one mint, over the endpoint's default window (the last 7 days). */
export const fetchWalletTrades = (
  developer: string,
  mint: string,
  opts: FetchTokenInfoOptions,
): Promise<WalletTradesResult> =>
  fetchOnchain(
    `wallets/${encodeURIComponent(developer)}/trades?token=${encodeURIComponent(mint)}`,
    (body) => normalizeWalletTrades(body, developer, mint),
    opts,
  );
