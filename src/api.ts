import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import { isAddress, isSignature } from './base58.ts';
import type { SearchResult, SearchResultList } from './coingecko.ts';
import type { Db } from './db.ts';
import type { VerifyResult } from './disown.ts';
import { createBucket } from './enrich.ts';
import type { Enricher } from './enrich.ts';
import type { StreamStatus } from './listener.ts';
import { matches, normalize } from './match.ts';
import { buildProfileMessage, verifyAlert, verifyProfileSignature } from './profile-auth.ts';
import { botLink, hashCode, newCode } from './telegram.ts';
import { containsWallet, fetchTweet as fetchTweetFromX, XEmbedError } from './x-embed.ts';
import type { Tweet } from './x-embed.ts';
import type { Cluster, Creator, Enrichment, Match, MintReport, TokenInfoData } from './types.ts';

const MAX_BODY_BYTES = 8 * 1024;
// Seconds a tx_not_found answer is repeated without asking the RPC again.
const NOT_FOUND_TTL = 5;
// Seconds a signed profile message may differ from the server clock, and how long its nonce is kept.
const MAX_MESSAGE_AGE = 300;
const NONCE_TTL = 600;
// Milliseconds without a frame after which the stream is no longer reported live.
const STREAM_LIVE_MS = 120_000;
// At this many addresses, those idle long enough to have a full bucket again are forgotten, else the least recently used.
const MAX_IP_BUCKETS = 1000;
// Seconds a search answer is kept, and how many answers at most.
const SEARCH_TTL = 60;
const MAX_SEARCH_CACHE = 500;
const MAX_SEARCH_RESULTS = 20;
// Seconds a Telegram link code works.
const ALERT_CODE_TTL = 900;

const VERIFY_MESSAGES = {
  tx_not_found: 'Transaction not found',
  not_a_disown: 'Transaction is not a disown',
  rpc_unavailable: 'Solana RPC is unavailable, try again',
};

/** Stores a verified disown; shared by the endpoint and the chain sync. */
export function storeDisown(db: Db, cluster: Cluster, signature: string, result: Extract<VerifyResult, { ok: true }>, nowSec: number) {
  const { mint, wallet, memo, blockTime } = result;
  return db.insertDisown({ mint, wallet, memo, signature, cluster, blockTime: blockTime ?? nowSec });
}

export interface ServerOptions {
  db: Db;
  enricher: Enricher;
  verifyDisown: (signature: string) => Promise<VerifyResult>;
  cluster: Cluster;
  webOrigin: string;
  onCreatorChange: (creator: Creator) => void;
  now: () => number;
  rpcCallsPerMin: number;
  /** Profile changes allowed per client address. */
  profilePutsPerMin?: number;
  /** Reverse proxies in front of the server whose X-Forwarded-For entries are trusted. */
  trustProxyHops?: number;
  streamStatus?: () => StreamStatus;
  /** ISO time of the last finished chain sync pass, null before the first. */
  chainSyncLastRunAt?: () => string | null;
  /** Lookups of uncached mints allowed per client address. */
  publicLookupsPerIpPerMin?: number;
  /** Shared with the web server, which may then name the client address its lookups are for. */
  proxyKey?: string;
  /** CoinGecko pool search; without it GET /api/search answers 502. */
  searchPools?: (query: string) => Promise<SearchResultList>;
  /** Searches allowed per client address. */
  searchesPerIpPerMin?: number;
  /** CoinGecko searches allowed in all; answers from the cache are not counted. */
  searchCallsPerMin?: number;
  /** Telegram bot the alert links point to; without it the alert routes answer 503. */
  alerts?: { botUsername: string };
  /** Reads a tweet through X's oEmbed; tests replace it. */
  fetchTweet?: (canonicalUrl: string) => Promise<Tweet>;
}

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const notFound = () => new HttpError(404, 'not_found', 'Not found');
const invalidBody = (message: string) => new HttpError(400, 'invalid_body', message);
const verifyError = (status: number, code: keyof typeof VERIFY_MESSAGES) =>
  new HttpError(status, code, VERIFY_MESSAGES[code]);
// A shorter term would match far too many tokens.
const tooShort = (term: string) => [...normalize(term)].length < 2;

async function readJson(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  // An oversized body is still drained, so the client can read the error.
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) throw invalidBody('Body is too large');
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw invalidBody('Body is not valid JSON');
  }
}

function parseProfile(body: any): Pick<Creator, 'name' | 'tickers' | 'xHandle'> {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (name.length < 1 || name.length > 64) throw invalidBody('name must be 1-64 characters');
  // U+200C and U+200D are needed by some scripts. The Hangul fillers count as letters but show nothing.
  if (
    !/^[\p{L}\p{M}\p{N}\p{Zs}\p{P}\p{S}\u200C\u200D]+$/u.test(name) ||
    /[\u115F\u1160\u3164\uFFA0]/u.test(name) ||
    !/[\p{L}\p{N}]/u.test(name)
  ) {
    throw invalidBody('name must contain a letter or digit and no control or invisible characters');
  }
  if (tooShort(name)) throw invalidBody('name must have at least 2 letters or digits');

  if (!Array.isArray(body.tickers) || body.tickers.length > 10) throw invalidBody('tickers must be a list of up to 10');
  const tickers = body.tickers.map((t: unknown) => {
    const ticker = typeof t === 'string' ? t.trim().replace(/^\$+/, '').trim() : '';
    if (ticker.length < 1 || ticker.length > 16) throw invalidBody('each ticker must be 1-16 characters');
    if (!/^[\p{L}\p{N}]+$/u.test(ticker)) throw invalidBody('each ticker must be letters and digits only');
    if (tooShort(ticker)) throw invalidBody('each ticker must have at least 2 letters or digits');
    return ticker;
  });

  const xHandle = typeof body.xHandle === 'string' ? body.xHandle.trim().replace(/^@+/, '').trim() : '';
  if (!/^[A-Za-z0-9_]{1,15}$/.test(xHandle)) throw invalidBody('xHandle must be 1-15 letters, digits or _');

  return { name, tickers, xHandle };
}

function parseAuth(body: any): { nonce: string; issuedAt: number; signature: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalidBody('Body must be a JSON object');
  const { nonce, issuedAt, signature } = body;
  if (typeof nonce !== 'string' || !/^[A-Za-z0-9]{16,64}$/.test(nonce)) {
    throw invalidBody('nonce must be 16-64 letters or digits');
  }
  if (!Number.isSafeInteger(issuedAt)) throw invalidBody('issuedAt must be an integer unix time in seconds');
  if (typeof signature !== 'string' || !isSignature(signature)) {
    throw invalidBody('signature must be a base58 ed25519 signature');
  }
  return { nonce, issuedAt, signature };
}

// Rows cached before these keys existed lack them.
const ENRICHMENT_DEFAULTS: Partial<Enrichment> = {
  buys24h: null,
  sells24h: null,
  devSells7d: null,
  devSoldUsd7d: null,
  devLastSellTx: null,
  devLastSellAt: null,
  devSellsAtLeast: false,
};

function toEnrichment(data: TokenInfoData | null): Enrichment | null {
  if (!data) return null;
  const { name, symbol, ...enrichment } = data;
  return { ...ENRICHMENT_DEFAULTS, ...enrichment };
}

function address(value: string): string {
  if (!isAddress(value)) throw new HttpError(400, 'invalid_address', 'Not a valid Solana address');
  return value;
}

const TWEET_HOSTS = new Set(['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com', 'mobile.x.com']);

/** The post id of an x.com link; the handle in the link is not trusted and not returned. */
function tweetId(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !TWEET_HOSTS.has(url.hostname)) return null;
    return /^\/(?:i\/web|[A-Za-z0-9_]{1,15})\/status\/(\d{1,25})\/?$/.exec(url.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

const sha256 = (value: string) => createHash('sha256').update(value).digest();

/** An Origin header has no trailing slash, so the configured one must not either. */
export const trimOrigin = (origin: string): string => origin.replace(/\/+$/, '');

export function createServer(opts: ServerOptions): Server {
  const { db, enricher, verifyDisown, cluster, webOrigin, onCreatorChange, now, rpcCallsPerMin, profilePutsPerMin = 10, trustProxyHops = 0, streamStatus, chainSyncLastRunAt, publicLookupsPerIpPerMin = 2, proxyKey, searchPools, searchesPerIpPerMin = 5, searchCallsPerMin = 10, alerts, fetchTweet = fetchTweetFromX } = opts;
  const takeRpcCall = createBucket(rpcCallsPerMin, now);
  const notFoundUntil = new Map<string, number>(); // signature -> expiry

  // Each trusted proxy appends one entry, so anything further left is whatever the client sent.
  function clientIp(req: IncomingMessage): string {
    const forwarded = trustProxyHops > 0 ? req.headers['x-forwarded-for'] : undefined;
    const entries = forwarded ? String(forwarded).split(',') : [];
    return entries[entries.length - trustProxyHops]?.trim() || (req.socket.remoteAddress ?? '');
  }

  function ipLimiter(perMin: number): (ip: string) => boolean {
    const buckets = new Map<string, { take: () => boolean; seen: number }>(); // client address -> bucket
    return (ip) => {
      let bucket = buckets.get(ip);
      if (!bucket) {
        if (buckets.size >= MAX_IP_BUCKETS) {
          for (const [key, { seen }] of buckets) if (now() - seen >= 60) buckets.delete(key);
          if (buckets.size >= MAX_IP_BUCKETS) buckets.delete(buckets.keys().next().value!);
        }
        bucket = { take: createBucket(perMin, now), seen: now() };
      }
      // Re-inserted on each use, so the first key is the least recently used.
      buckets.delete(ip);
      buckets.set(ip, bucket);
      bucket.seen = now();
      return bucket.take();
    };
  }
  const takePut = ipLimiter(profilePutsPerMin);
  const takeLookup = ipLimiter(publicLookupsPerIpPerMin);
  const takeSearchIp = ipLimiter(searchesPerIpPerMin);
  const takeSearchCall = createBucket(searchCallsPerMin, now);
  const searchCache = new Map<string, { results: SearchResult[]; expires: number }>(); // normalized query -> answer

  // The web server looks mints up for its visitors, so with the shared key their address is counted, not its own.
  function lookupIp(req: IncomingMessage): string {
    const trusted =
      proxyKey !== undefined &&
      timingSafeEqual(sha256(String(req.headers['x-namesake-proxy-key'] ?? '')), sha256(proxyKey));
    return (trusted && String(req.headers['x-namesake-client-ip'] ?? '').trim()) || clientIp(req);
  }

  // Only a lookup that may call CoinGecko counts against the address.
  function limitLookup(req: IncomingMessage, mint: string): void {
    if (!enricher.fresh(mint) && !takeLookup(lookupIp(req))) {
      throw new HttpError(429, 'rate_limited', 'Too many coin lookups, try again in a minute');
    }
  }

  // Coins already using a name; only those whose name or symbol matches, or whose mint is what was asked for.
  async function search(req: IncomingMessage, url: URL): Promise<SearchResult[]> {
    const q = (url.searchParams.get('q') ?? '').trim();
    if ([...q].length > 64 || /\p{Cc}/u.test(q) || tooShort(q)) {
      throw new HttpError(400, 'invalid_query', 'q must be 2-64 characters without control characters');
    }
    if (!takeSearchIp(lookupIp(req))) throw new HttpError(429, 'rate_limited', 'Too many searches, try again in a minute');
    const key = isAddress(q) ? q : normalize(q);
    const cached = searchCache.get(key);
    if (cached && cached.expires > now()) return cached.results;
    if (!takeSearchCall()) throw new HttpError(429, 'rate_limited', 'Search is busy, try again in a minute');
    const found = await searchPools?.(q);
    if (found?.status !== 'ok') throw new HttpError(502, 'search_unavailable', 'Search is unavailable, try again');
    const results = found.data
      .filter((r) => matches(q, r.name, r.symbol) || (isAddress(q) && q === r.mint))
      .slice(0, MAX_SEARCH_RESULTS);
    if (searchCache.size >= MAX_SEARCH_CACHE) {
      for (const [k, { expires }] of searchCache) if (expires <= now()) searchCache.delete(k);
      if (searchCache.size >= MAX_SEARCH_CACHE) searchCache.delete(searchCache.keys().next().value!);
    }
    searchCache.set(key, { results, expires: now() + SEARCH_TTL });
    return results;
  }

  function requireCreator(wallet: string): Creator {
    const creator = db.getCreator(wallet);
    if (!creator) throw notFound();
    return creator;
  }

  function creatorMatches(creator: Creator): Match[] {
    const watched = new Set([creator.name, ...creator.tickers, creator.xHandle].map(normalize));
    const byMint = new Map<string, Match>();
    for (const row of db.listMatches() as any[]) {
      if (byMint.has(row.mint) || !watched.has(normalize(row.term))) continue;
      byMint.set(row.mint, {
        mint: row.mint,
        term: row.term,
        eventType: row.event_type,
        name: row.name,
        symbol: row.symbol,
        pool: row.pool,
        createdAt: row.created_at,
        enrichment: toEnrichment(enricher.cached(row.mint)),
        disown: db.getDisown(row.mint, creator.wallet, cluster),
      });
    }
    return [...byMint.values()];
  }

  // Anyone can send the memo, so a disown is shown only if its wallet watches something this coin uses.
  function concernsCoin(wallet: string, mint: string, names: [string | null, string | null][], twitterHandle: string | null) {
    const creator = db.getCreator(wallet);
    if (!creator) return false;
    const terms = [creator.name, ...creator.tickers, creator.xHandle].filter((term) => !tooShort(term));
    return (
      terms.some((term) => names.some(([name, symbol]) => matches(term, name, symbol))) ||
      twitterHandle?.toLowerCase() === creator.xHandle.toLowerCase() ||
      db.matchTerms(mint).some((found) => terms.some((term) => normalize(term) === normalize(found)))
    );
  }

  async function mintReport(req: IncomingMessage, mint: string): Promise<MintReport> {
    limitLookup(req, mint);
    const info = await enricher.get(mint);
    const match: any = db.getMatchByMint(mint);
    return {
      mint,
      name: match?.name ?? info?.name ?? null,
      symbol: match?.symbol ?? info?.symbol ?? null,
      seen: match !== undefined,
      enrichment: toEnrichment(info),
      disowns: db.listDisowns(mint, cluster).filter((disown) =>
        concernsCoin(
          disown.wallet,
          mint,
          [[match?.name ?? null, match?.symbol ?? null], [info?.name ?? null, info?.symbol ?? null]],
          info?.twitterHandle ?? null,
        ),
      ),
    };
  }

  // Whether mintReport would show this wallet's disown of the coin, fetching only if what is stored cannot tell.
  async function disownCheck(req: IncomingMessage, mint: string, wallet: string) {
    const answer = (reason: 'ok' | 'no_profile' | 'no_match' | 'unavailable') => ({
      shown: reason === 'ok',
      reason,
      disowned: db.getDisown(mint, wallet, cluster) !== null,
    });
    if (!db.getCreator(wallet)) return answer('no_profile');
    const match: any = db.getMatchByMint(mint);
    const stored: [string | null, string | null] = [match?.name ?? null, match?.symbol ?? null];
    if (concernsCoin(wallet, mint, [stored], null)) return answer('ok');
    limitLookup(req, mint);
    const info = await enricher.get(mint);
    if (!info) return answer('unavailable');
    return answer(concernsCoin(wallet, mint, [stored, [info.name, info.symbol]], info.twitterHandle) ? 'ok' : 'no_match');
  }

  function health() {
    const { subscribed, lastMessageAt } = streamStatus?.() ?? { subscribed: false, lastMessageAt: null };
    const live = subscribed && lastMessageAt !== null && now() * 1000 - lastMessageAt <= STREAM_LIVE_MS;
    return {
      cluster,
      stream: { live, lastMessageAt: lastMessageAt === null ? null : new Date(lastMessageAt).toISOString() },
      alerts: alerts ? { botUsername: alerts.botUsername } : null,
      chainSync: { lastRunAt: chainSyncLastRunAt?.() ?? null },
    };
  }

  // Signed like a profile change, so it shares that rate limit and the nonce table.
  async function alertLink(req: IncomingMessage, wallet: string, action: 'link' | 'unlink'): Promise<[number, unknown]> {
    if (!alerts) throw new HttpError(503, 'alerts_disabled', 'Alerts are not enabled');
    requireCreator(address(wallet));
    if (!takePut(clientIp(req))) throw new HttpError(429, 'rate_limited', 'Too many requests, try again in a minute');
    const { nonce, issuedAt, signature } = parseAuth(await readJson(req));
    const verdict = verifyAlert({ site: webOrigin, cluster, wallet, action, nonce, issuedAt }, signature, now());
    if (verdict === 'stale') throw new HttpError(401, 'stale_message', 'The signed message has expired, sign again');
    if (verdict === 'bad_signature') throw new HttpError(401, 'bad_signature', 'The signature does not match this wallet and action');
    if (!db.useNonce(wallet, nonce, issuedAt + NONCE_TTL, now())) {
      throw new HttpError(409, 'nonce_used', 'This signed message was already used, sign again');
    }
    if (action === 'unlink') {
      db.removeAlertCodesForWallet(wallet);
      return [200, { unlinked: db.removeAlertChatsForWallet(wallet) }];
    }
    const code = newCode();
    db.createAlertCode(hashCode(code), wallet, now() + ALERT_CODE_TTL, now());
    return [201, { url: botLink(alerts.botUsername, code), expiresAt: now() + ALERT_CODE_TTL }];
  }

  // The tweet is the proof, so no signature: it must come from the profile's handle and name the wallet.
  async function verifyHandle(req: IncomingMessage, wallet: string): Promise<[number, unknown]> {
    if (!takePut(clientIp(req))) throw new HttpError(429, 'rate_limited', 'Too many requests, try again in a minute');
    address(wallet);
    const body = await readJson(req);
    const tweetUrl = body?.tweetUrl;
    if (typeof body !== 'object' || Array.isArray(body) || typeof tweetUrl !== 'string' || tweetUrl.length > 300) {
      throw invalidBody('tweetUrl must be a string of up to 300 characters');
    }
    const creator = requireCreator(wallet);
    if (creator.handleVerified) return [200, { handleVerified: true }];

    const id = tweetId(tweetUrl);
    if (!id) throw new HttpError(400, 'invalid_tweet_url', 'tweetUrl must be a link to a post on x.com');
    let tweet: Tweet;
    try {
      tweet = await fetchTweet(`https://x.com/i/status/${id}`);
    } catch (e) {
      if (e instanceof XEmbedError && e.kind === 'unavailable') {
        throw new HttpError(422, 'tweet_unavailable', 'The post was deleted, is protected or was not found');
      }
      throw new HttpError(502, 'x_unavailable', 'X is unavailable, try again');
    }
    if (tweet.authorHandle.toLowerCase() !== creator.xHandle.toLowerCase()) {
      throw new HttpError(422, 'author_mismatch', 'The post was not written by the X handle of this profile');
    }
    if (!containsWallet(tweet.text, wallet)) {
      throw new HttpError(422, 'wallet_not_in_tweet', 'The post does not contain this wallet address');
    }
    if (db.handleTaken(wallet, creator.xHandle)) {
      throw new HttpError(409, 'handle_taken', 'Another wallet is already verified for this handle; contact the team');
    }
    if (!db.verifyHandle(wallet, creator.xHandle, creator.name)) {
      throw new HttpError(409, 'profile_changed', 'The profile changed meanwhile, try again');
    }
    onCreatorChange(db.getCreator(wallet)!);
    return [200, { handleVerified: true }];
  }

  async function recordDisown(signature: unknown): Promise<[number, unknown]> {
    if (typeof signature !== 'string' || !isSignature(signature)) {
      throw new HttpError(400, 'invalid_signature', 'Not a valid transaction signature');
    }
    const stored = db.getDisownBySignature(signature, cluster);
    if (stored) return [200, stored];
    if (now() < (notFoundUntil.get(signature) ?? 0)) throw verifyError(404, 'tx_not_found');
    if (!takeRpcCall()) throw verifyError(503, 'rpc_unavailable');

    const result = await verifyDisown(signature);
    if (!result.ok) {
      if (result.code === 'tx_not_found') {
        for (const [key, expiry] of notFoundUntil) if (expiry <= now()) notFoundUntil.delete(key);
        notFoundUntil.set(signature, now() + NOT_FOUND_TTL);
      }
      throw verifyError(result.status, result.code);
    }
    const { disown, created } = storeDisown(db, cluster, signature, result, now());
    return [created ? 201 : 200, disown];
  }

  async function route(req: IncomingMessage): Promise<[number, unknown]> {
    const { method } = req;
    const path = req.url!.split('?')[0];

    if (method === 'GET' && path === '/api/health') return [200, health()];
    if (method === 'POST' && path === '/api/disowns') return recordDisown((await readJson(req))?.signature);

    const creatorPath = /^\/api\/creators\/([^/]+)(\/matches|\/alerts|\/alert-link|\/verify-handle)?$/.exec(path);
    if (creatorPath) {
      const [, wallet, suffix] = creatorPath;
      if (suffix === '/verify-handle') {
        if (method !== 'POST') throw notFound();
        return verifyHandle(req, wallet);
      }
      if (method === 'GET' && suffix === '/alert-link') throw notFound();
      if (method === 'GET' && suffix === '/alerts') {
        if (!alerts) throw new HttpError(503, 'alerts_disabled', 'Alerts are not enabled');
        requireCreator(address(wallet));
        return [200, { linkedChats: db.alertChatCount(wallet) }];
      }
      if (method === 'GET') {
        const creator = requireCreator(address(wallet));
        return [200, suffix ? { matches: creatorMatches(creator) } : creator];
      }
      if (suffix === '/alert-link' && (method === 'POST' || method === 'DELETE')) {
        return alertLink(req, wallet, method === 'POST' ? 'link' : 'unlink');
      }
      if (method === 'PUT' && !suffix) {
        if (!takePut(clientIp(req))) {
          throw new HttpError(429, 'rate_limited', 'Too many profile changes, try again in a minute');
        }
        address(wallet);
        const body = await readJson(req);
        const profile = parseProfile(body);
        const { nonce, issuedAt, signature } = parseAuth(body);
        if (Math.abs(now() - issuedAt) > MAX_MESSAGE_AGE) {
          throw new HttpError(401, 'stale_message', 'The signed message has expired, sign again');
        }
        const { name, tickers, xHandle } = body; // as sent, not as stored
        const message = buildProfileMessage({ site: webOrigin, cluster, wallet, name, tickers, xHandle, nonce, issuedAt });
        if (!verifyProfileSignature(wallet, message, signature)) {
          throw new HttpError(401, 'bad_signature', 'The signature does not match this wallet and profile');
        }
        if (!db.useNonce(wallet, nonce, issuedAt + NONCE_TTL, now())) {
          throw new HttpError(409, 'nonce_used', 'This signed message was already used, sign again');
        }
        // Checked after the body is read, so no other request can run between this and the write.
        if (db.getCreator(wallet)?.handleVerified) {
          throw new HttpError(409, 'creator_locked', 'This profile is verified. Ask the Namesake team to change it.');
        }
        const creator = db.upsertCreator({ wallet, ...profile }, now());
        onCreatorChange(creator);
        return [200, creator];
      }
    }

    const mintPath = /^\/api\/mints\/([^/]+)$/.exec(path);
    if (method === 'GET' && mintPath) return [200, await mintReport(req, address(mintPath[1]))];

    const checkPath = /^\/api\/mints\/([^/]+)\/disown-check$/.exec(path);
    if (method === 'GET' && checkPath) {
      const mint = address(checkPath[1]);
      const wallet = new URL(req.url!, 'http://x').searchParams.get('wallet') ?? '';
      return [200, await disownCheck(req, mint, address(wallet))];
    }

    if (method === 'GET' && path === '/api/search') {
      const url = new URL(req.url!, 'http://x');
      const results = await search(req, url);
      return [200, { query: url.searchParams.get('q')!.trim(), network: 'solana', results }];
    }

    throw notFound();
  }

  return createHttpServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', webOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();

    let status: number;
    let body: unknown;
    try {
      [status, body] = await route(req);
    } catch (e) {
      const known = e instanceof HttpError;
      if (!known) console.error(e);
      status = known ? e.status : 500;
      body = { error: known ? { code: e.code, message: e.message } : { code: 'internal', message: 'Internal error' } };
    }
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
}
