// Picks up disown memos signed in any wallet app: scans each creator wallet's recent signatures for the memo.
import { isAddress } from './base58.ts';
import type { Db } from './db.ts';
import type { VerifyResult } from './disown.ts';
import type { Cluster } from './types.ts';

const MEMO_MARK = 'namesake:disown:';
const SIGNATURES_PER_PAGE = 1000;
const PAGES_PER_WALLET = 3;
const VERIFIES_PER_WALLET = 3;
const RPC_CALLS_PER_PASS = 30;
const FAILURES_BEFORE_SKIP = 5;

export interface ChainSyncOptions {
  db: Db;
  cluster: Cluster;
  rpcUrl: string;
  verify: (signature: string) => Promise<VerifyResult>;
  record: (signature: string, result: Extract<VerifyResult, { ok: true }>) => void;
  now: () => number;
  /** Default 5 minutes. */
  intervalMs?: number;
  log: (message: string) => void;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

interface Listed {
  signature: string;
  err: unknown;
  memo?: string | null;
}

export function createChainSync(opts: ChainSyncOptions) {
  const { db, cluster, rpcUrl, verify, record, now, intervalMs = 5 * 60_000, log, fetchImpl = fetch, timeoutMs = 10_000 } = opts;
  let lastRunAt: string | null = null;
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let stopped = false;
  let calls = 0;
  const failures = new Map<string, number>(); // consecutive rpc_unavailable results per signature
  let offset = 0; // the wallet a pass starts with, so wallets past the call cap get their turn

  async function page(wallet: string, until: string | null, before: string | null): Promise<Listed[] | null> {
    calls++;
    try {
      const res = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getSignaturesForAddress',
          params: [wallet, { limit: SIGNATURES_PER_PAGE, commitment: 'finalized', ...(until ? { until } : {}), ...(before ? { before } : {}) }],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const body: any = await res.json();
      return body?.error || !Array.isArray(body?.result) ? null : body.result;
    } catch {
      return null; // the error text could carry the RPC URL, which holds a key
    }
  }

  /** Newest first, or null when a call failed. Truncated: the call cap ('cap') or the page limit ('gap') cut the listing short. */
  async function recent(wallet: string, until: string | null): Promise<{ found: Listed[]; truncated: 'cap' | 'gap' | null } | null> {
    const found: Listed[] = [];
    for (let i = 0; i < PAGES_PER_WALLET; i++) {
      if (stopped) return null;
      const listed = await page(wallet, until, found.at(-1)?.signature ?? null);
      if (!listed) return null;
      found.push(...listed);
      if (listed.length < SIGNATURES_PER_PAGE) break;
      if (i === PAGES_PER_WALLET - 1) return { found, truncated: 'gap' };
      if (calls >= RPC_CALLS_PER_PASS) return { found, truncated: 'cap' };
    }
    return { found, truncated: null };
  }

  /** True when this memo's mint is already disowned by the wallet, so a verify would only be ignored. */
  function known(wallet: string, signature: string, memo: string): boolean {
    if (db.getDisownBySignature(signature, cluster)) return true;
    const mint = /namesake:disown:([1-9A-HJ-NP-Za-km-z]+)/.exec(memo)?.[1];
    return !!mint && isAddress(mint) && !!db.getDisown(mint, wallet, cluster);
  }

  /** Returns false when the pass-wide call cap stopped it. */
  async function scan(wallet: string): Promise<boolean> {
    const listing = await recent(wallet, db.getChainCursor(wallet));
    if (stopped) return true;
    if (!listing) {
      log('Chain sync: could not list signatures for a wallet');
      return true;
    }
    // Cut short by the call cap: the middle of the history is unseen, so retry next pass with a full budget.
    if (listing.truncated === 'cap') return false;
    if (listing.truncated === 'gap') log('chain sync: wallet history gap');
    const { found } = listing;
    // Oldest first, so the cursor only passes signatures that were handled and a flood of memos cannot hide a real one.
    let handled: string | null = null;
    let verifies = 0;
    let capped = false;
    for (const { signature, err, memo } of [...found].reverse()) {
      if (err === null && typeof memo === 'string' && memo.includes(MEMO_MARK) && !known(wallet, signature, memo)) {
        if (calls >= RPC_CALLS_PER_PASS) capped = true;
        if (capped || verifies >= VERIFIES_PER_WALLET) break;
        verifies++;
        calls++;
        const result = await verify(signature);
        if (stopped) return true;
        if (result.ok) record(signature, result);
        else if (result.code === 'rpc_unavailable') {
          const failed = (failures.get(signature) ?? 0) + 1;
          if (failed < FAILURES_BEFORE_SKIP) {
            failures.set(signature, failed);
            break;
          }
          log('chain sync: giving up on a signature that keeps failing');
        }
        failures.delete(signature);
      }
      handled = signature;
    }
    if (handled) db.setChainCursor(wallet, handled);
    return !capped;
  }

  async function runOnce(): Promise<void> {
    if (running || stopped) return;
    running = true;
    calls = 0;
    try {
      const wallets = db.listCreators().map((c) => c.wallet);
      let scanned = 0;
      for (let i = 0; i < wallets.length && calls < RPC_CALLS_PER_PASS && !stopped; i++) {
        if (!(await scan(wallets[(offset + i) % wallets.length]))) break;
        scanned++;
      }
      if (wallets.length) offset = (offset + scanned) % wallets.length;
    } catch {
      log('Chain sync: pass failed');
    } finally {
      lastRunAt = new Date(now() * 1000).toISOString();
      running = false;
    }
  }

  return {
    start() {
      if (timer) return;
      const first = setTimeout(() => {
        void runOnce();
        timer = setInterval(() => void runOnce(), intervalMs);
        timer.unref();
      }, 10_000);
      first.unref();
      timer = first;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearInterval(timer);
      timer = undefined;
    },
    runOnce,
    lastRunAt: () => lastRunAt,
  };
}
