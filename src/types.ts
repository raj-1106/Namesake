// API contract shapes, mirrored by web/app/lib/namesake.ts. Times are unix seconds.
import type { TokenEvent } from './listener.ts';

export type Cluster = 'devnet' | 'mainnet-beta';
export type EventType = TokenEvent['type'];

export interface Creator {
  wallet: string;
  name: string;
  tickers: string[];
  xHandle: string;
  handleVerified: boolean;
  createdAt: number;
}

export interface Enrichment {
  liquidityUsd: number | null;
  buyers24h: number | null;
  buys24h: number | null;
  sells24h: number | null;
  // Developer wallet sells of this mint in the last 7 days; null when unknown.
  devSells7d: number | null;
  devSoldUsd7d: number | null;
  devLastSellTx: string | null;
  devLastSellAt: number | null;
  devSellsAtLeast: boolean; // there were more pages, so devSells7d is a lower bound
  developerAddress: string | null;
  developerHoldingPct: number | null;
  twitterHandle: string | null;
  launchpad: string | null;
  fetchedAt: number;
}

export interface DisownCreator {
  name: string;
  xHandle: string;
  handleVerified: boolean;
}

export interface Disown {
  mint: string;
  wallet: string;
  signature: string;
  cluster: Cluster;
  memo: string;
  blockTime: number;
  creator: DisownCreator | null;
}

export interface Match {
  mint: string;
  term: string;
  eventType: EventType;
  name: string | null;
  symbol: string | null;
  pool: string | null;
  createdAt: number;
  enrichment: Enrichment | null;
  disown: Disown | null;
}

export interface MintReport {
  mint: string;
  name: string | null;
  symbol: string | null;
  seen: boolean;
  enrichment: Enrichment | null;
  disowns: Disown[];
}

export type TokenInfoData = Enrichment & { name: string | null; symbol: string | null };
