import type { PoolsResult, TokenInfoResult, WalletTradesResult } from './coingecko.ts';
import type { Db, EnrichmentRow } from './db.ts';
import type { TokenInfoData } from './types.ts';

// Seconds a cached result is served before it is fetched again.
// incomplete: found, but with no liquidity yet, as happens for brand-new coins.
const TTL = { ok: 900, not_found: 600, error: 120, incomplete: 120 };

/** Token bucket holding up to perMin calls; take() is false when it is empty. now() is in seconds. */
export function createBucket(perMin: number, now: () => number): () => boolean {
  let tokens = perMin;
  let last = now();
  return () => {
    const time = now();
    tokens = Math.min(perMin, tokens + ((time - last) * perMin) / 60);
    last = time;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}

export interface EnricherOptions {
  db: Db;
  fetchInfo: (mint: string) => Promise<TokenInfoResult>;
  fetchPools: (mint: string) => Promise<PoolsResult>;
  fetchTrades: (developer: string, mint: string) => Promise<WalletTradesResult>;
  now: () => number;
  callsPerMin: number;
  /** Pass one map to several enrichers so they never fetch the same mint twice at once. */
  inFlight?: Map<string, Promise<TokenInfoData | null>>;
}

export function createEnricher({ db, fetchInfo, fetchPools, fetchTrades, now, callsPerMin, inFlight = new Map() }: EnricherOptions) {
  const take = createBucket(callsPerMin, now);
  const cached = (mint: string): TokenInfoData | null => db.getEnrichmentRow(mint)?.data ?? null;
  const isFresh = (row: EnrichmentRow, maxAge = Infinity): boolean => {
    const ttl = row.status === 'ok' && row.data?.liquidityUsd == null ? TTL.incomplete : TTL[row.status];
    return now() - row.fetchedAt < Math.min(ttl, maxAge);
  };

  /** The info data with the pool figures added, none if there are no pools, or the previous ones if they cannot be fetched now. */
  async function withPools(mint: string, info: TokenInfoData, previous: TokenInfoData | null): Promise<TokenInfoData> {
    const pools = take() ? await fetchPools(mint) : null;
    if (pools?.status === 'ok') return { ...info, ...pools.data };
    const reason = !pools ? 'rate limit' : pools.status === 'error' ? pools.message : pools.status;
    console.log(`No pool data for ${mint}: ${reason}`);
    const kept = pools?.status === 'not_found' ? null : previous;
    return {
      ...info,
      liquidityUsd: kept?.liquidityUsd ?? null,
      buyers24h: kept?.buyers24h ?? null,
      buys24h: kept?.buys24h ?? null,
      sells24h: kept?.sells24h ?? null,
    };
  }

  /** Adds the developer's sells; none without a developer or trades, the previous ones if they cannot be fetched now. */
  async function withDevSells(mint: string, info: TokenInfoData, previous: TokenInfoData | null): Promise<TokenInfoData> {
    if (!info.developerAddress) return info;
    const trades = take() ? await fetchTrades(info.developerAddress, mint) : null;
    if (trades?.status === 'ok') return { ...info, ...trades.data };
    const reason = !trades ? 'rate limit' : trades.status === 'error' ? trades.message : trades.status;
    console.log(`No developer trade data for ${mint}: ${reason}`);
    // Sells belong to one developer, so another's are not carried over.
    const kept =
      trades?.status !== 'not_found' && previous?.developerAddress === info.developerAddress ? previous : null;
    return {
      ...info,
      devSells7d: kept?.devSells7d ?? null,
      devSoldUsd7d: kept?.devSoldUsd7d ?? null,
      devLastSellTx: kept?.devLastSellTx ?? null,
      devLastSellAt: kept?.devLastSellAt ?? null,
      devSellsAtLeast: kept?.devSellsAtLeast ?? false,
    };
  }

  async function refresh(mint: string, previous: TokenInfoData | null): Promise<TokenInfoData | null> {
    const result = await fetchInfo(mint);
    const data =
      result.status === 'ok'
        ? await withDevSells(mint, await withPools(mint, result.data, previous), previous)
        : result.status === 'error'
          ? previous
          : null;
    db.putEnrichmentRow(mint, { status: result.status, data, fetchedAt: now() });
    return data;
  }

  return {
    cached,
    /** True if get() would answer from the cache. */
    fresh(mint: string): boolean {
      const row = db.getEnrichmentRow(mint);
      return row !== null && isFresh(row);
    },
    /** maxAge (seconds) fetches again sooner than the TTL would. */
    async get(mint: string, maxAge = Infinity): Promise<TokenInfoData | null> {
      const row = db.getEnrichmentRow(mint);
      const previous = row?.data ?? null;
      if (row && isFresh(row, maxAge)) return previous;
      let pending = inFlight.get(mint);
      if (!pending) {
        if (!take()) return previous;
        pending = refresh(mint, previous).finally(() => inFlight.delete(mint));
        inFlight.set(mint, pending);
      }
      return pending;
    },
  };
}

export type Enricher = ReturnType<typeof createEnricher>;
