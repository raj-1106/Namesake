import { isAddress } from "@solana/kit";
import { cluster } from "./cluster";

export type Cluster = "devnet" | "mainnet-beta";
export type EventType = "launchpad_new" | "launchpad_graduated" | "dex_new";

export interface Creator {
  wallet: string;
  name: string;
  tickers: string[];
  xHandle: string;
  handleVerified: boolean;
  createdAt: number;
}

export interface RegisterCreatorRequest {
  name: string;
  tickers: string[];
  xHandle: string;
  nonce: string;
  issuedAt: number;
  signature: string;
}

// The backend rebuilds this exact text to check the signature.
export function buildProfileMessage({
  site,
  cluster,
  wallet,
  name,
  tickers,
  xHandle,
  nonce,
  issuedAt,
}: Omit<RegisterCreatorRequest, "signature"> & {
  site: string;
  cluster: Cluster;
  wallet: string;
}): string {
  return [
    "Namesake profile",
    `site: ${site}`,
    `cluster: ${cluster}`,
    `wallet: ${wallet}`,
    `name: ${name}`,
    `tickers: ${tickers.join(",")}`,
    `x: ${xHandle}`,
    `nonce: ${nonce}`,
    `issued: ${issuedAt}`,
  ].join("\n");
}

export type AlertAction = "link" | "unlink";

// The backend rebuilds this exact text to check the signature.
export function buildAlertMessage({
  site,
  cluster,
  wallet,
  action,
  nonce,
  issuedAt,
}: {
  site: string;
  cluster: Cluster;
  wallet: string;
  action: AlertAction;
  nonce: string;
  issuedAt: number;
}): string {
  return [
    "Namesake alerts",
    `site: ${site}`,
    `cluster: ${cluster}`,
    `wallet: ${wallet}`,
    `action: ${action}`,
    `nonce: ${nonce}`,
    `issued: ${issuedAt}`,
  ].join("\n");
}

export interface AlertProof {
  nonce: string;
  issuedAt: number;
  signature: string;
}

export interface AlertLink {
  url: string;
  expiresAt: number;
}

export interface Health {
  cluster: Cluster;
  // Null or absent: alerts are switched off.
  alerts?: { botUsername: string } | null;
}

export interface SearchResult {
  mint: string;
  pool: string;
  name: string;
  symbol: string;
  poolCreatedAt: string | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  buys24h: number | null;
  sells24h: number | null;
  buyers24h: number | null;
}

export interface SearchResponse {
  query: string;
  network: "solana";
  results: SearchResult[];
}

export interface Enrichment {
  liquidityUsd: number | null;
  buyers24h: number | null;
  developerAddress: string | null;
  developerHoldingPct: number | null;
  twitterHandle: string | null;
  launchpad: string | null;
  // Top pool, last 24h.
  buys24h: number | null;
  sells24h: number | null;
  devSells7d: number | null;
  devSoldUsd7d: number | null;
  devLastSellTx: string | null;
  devLastSellAt: number | null; // unix seconds
  devSellsAtLeast: boolean;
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

export type DisownCheck = {
  shown: boolean;
  reason: "ok" | "no_profile" | "no_match" | "unavailable";
  disowned: boolean;
};

export interface Result<T> {
  data: T;
  sample: boolean;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  clientIp?: string
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body) headers["content-type"] = "application/json";
  // Server only: the key lets the API count the visitor's address, not ours.
  const proxyKey = process.env.NAMESAKE_PROXY_KEY;
  if (clientIp && proxyKey) {
    headers["x-namesake-client-ip"] = clientIp;
    headers["x-namesake-proxy-key"] = proxyKey;
  }
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    cache: "no-store",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const error = (await res.json().catch(() => null))?.error;
    throw new ApiError(
      res.status,
      error?.code ?? (res.status === 429 ? "rate_limited" : "unknown"),
      error?.message ?? `Request failed with status ${res.status}`
    );
  }
  return res.json();
}

const live = <T>(data: T): Result<T> => ({ data, sample: false });
const sample = <T>(data: T): Result<T> => ({ data, sample: true });

export async function getHealth(): Promise<Health> {
  if (!API_BASE_URL) return { cluster };
  return request<Health>("/api/health");
}

const creatorPath = (wallet: string) =>
  `/api/creators/${encodeURIComponent(wallet)}`;

export async function requestAlertLink(
  wallet: string,
  proof: AlertProof
): Promise<AlertLink> {
  if (!API_BASE_URL) {
    throw new ApiError(503, "alerts_disabled", "Alerts are off in sample mode");
  }
  return request<AlertLink>(`${creatorPath(wallet)}/alert-link`, "POST", proof);
}

export async function removeAlertLink(
  wallet: string,
  proof: AlertProof
): Promise<{ unlinked: number }> {
  if (!API_BASE_URL) return { unlinked: 0 };
  return request<{ unlinked: number }>(
    `${creatorPath(wallet)}/alert-link`,
    "DELETE",
    proof
  );
}

export async function getAlertStatus(
  wallet: string
): Promise<{ linkedChats: number }> {
  if (!API_BASE_URL) return { linkedChats: 0 };
  return request<{ linkedChats: number }>(`${creatorPath(wallet)}/alerts`);
}

export async function searchName(q: string): Promise<Result<SearchResponse>> {
  if (!API_BASE_URL) {
    const query = q.trim();
    if (query.length < 2) {
      throw new ApiError(400, "invalid_query", "Search needs 2 characters");
    }
    return sample({ query, network: "solana", results: SAMPLE_SEARCH });
  }
  return live(
    await request<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`)
  );
}

export async function registerCreator(
  wallet: string,
  body: RegisterCreatorRequest
): Promise<Result<Creator>> {
  if (!API_BASE_URL) {
    const { name, tickers, xHandle } = body;
    return sample({
      name,
      tickers,
      xHandle,
      wallet,
      handleVerified: false,
      createdAt: Math.floor(Date.now() / 1000),
    });
  }
  return live(
    await request<Creator>(
      `/api/creators/${encodeURIComponent(wallet)}`,
      "PUT",
      body
    )
  );
}

export async function getCreator(
  wallet: string
): Promise<Result<Creator | null>> {
  if (!API_BASE_URL) return sample(SAMPLE_CREATOR);
  try {
    return live(
      await request<Creator>(`/api/creators/${encodeURIComponent(wallet)}`)
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return live(null);
    throw error;
  }
}

export async function getMatches(wallet: string): Promise<Result<Match[]>> {
  if (!API_BASE_URL) return sample(SAMPLE_MATCHES);
  const { matches } = await request<{ matches: Match[] }>(
    `/api/creators/${encodeURIComponent(wallet)}/matches`
  );
  return live(matches);
}

export async function recordDisown(signature: string): Promise<Result<Disown>> {
  if (!API_BASE_URL) {
    // A signature alone does not say which mint, so sample mode picks one.
    return sample({
      ...VERIFIED_DISOWN,
      mint: SAMPLE_MINTS.none,
      memo: disownMemo(SAMPLE_MINTS.none),
      signature,
      blockTime: Math.floor(Date.now() / 1000),
      // A new record stays unverified until the handle is verified.
      creator: {
        name: SAMPLE_CREATOR.name,
        xHandle: SAMPLE_CREATOR.xHandle,
        handleVerified: false,
      },
    });
  }
  return live(await request<Disown>("/api/disowns", "POST", { signature }));
}

// The visitor's address as the host reports it.
// Trusting the first x-forwarded-for entry is safe only on Vercel, which overwrites it: https://vercel.com/docs/headers/request-headers
export function clientIpFrom(headers: Headers): string | undefined {
  return (
    headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    headers.get("x-real-ip")?.trim() ||
    undefined
  );
}

export async function getMintReport(
  mint: string,
  clientIp?: string
): Promise<Result<MintReport>> {
  if (!API_BASE_URL) {
    if (!isAddress(mint)) {
      throw new ApiError(400, "invalid_mint", "Not a valid mint address");
    }
    return sample(
      SAMPLE_REPORTS.find((r) => r.mint === mint) ?? {
        mint,
        name: null,
        symbol: null,
        seen: false,
        enrichment: null,
        disowns: [],
      }
    );
  }
  return live(
    await request<MintReport>(
      `/api/mints/${encodeURIComponent(mint)}`,
      "GET",
      undefined,
      clientIp
    )
  );
}

// Whether the public page would show this wallet's disown of the coin.
export async function checkDisown(
  mint: string,
  wallet: string,
  clientIp?: string
): Promise<Result<DisownCheck>> {
  if (!API_BASE_URL) {
    return sample({
      shown: true,
      reason: "ok",
      disowned: mint === SAMPLE_MINTS.verified,
    });
  }
  return live(
    await request<DisownCheck>(
      `/api/mints/${encodeURIComponent(mint)}/disown-check?wallet=${encodeURIComponent(wallet)}`,
      "GET",
      undefined,
      clientIp
    )
  );
}

export function disownMemo(mint: string): string {
  return `namesake:disown:${mint}`;
}

export type Verdict = "verified_disown" | "unverified_disown" | "no_disown";

export function verdict(r: MintReport): Verdict {
  if (r.disowns.some((d) => d.creator?.handleVerified)) {
    return "verified_disown";
  }
  return r.disowns.length > 0 ? "unverified_disown" : "no_disown";
}

// The newest verified disown, or the newest of all when none is verified.
export function headlineDisown(disowns: Disown[]): Disown | undefined {
  const newest = [...disowns].sort((a, b) => b.blockTime - a.blockTime);
  return newest.find((d) => d.creator?.handleVerified) ?? newest[0];
}

export function isSampleSignature(sig: string): boolean {
  return sig.startsWith("SAMPLE");
}

// Sample data: every name, handle, address and signature below is fictional.

export const SAMPLE_MINTS = {
  verified: "3eieWDNvDE4qcMyZXQfQXfHnC5q68WzwTGtV2vLeSkVa",
  unverified: "BpxmVQytz2X1HMpwYPMyka2M516tKmaMAefUcWWFUUYJ",
  none: "BpMSxjNKJdyZxVKZTjwgyhZcXzy4X4yeDhUiNvA28bCF",
};

const SAMPLE_CREATOR: Creator = {
  wallet: "8xdg7kaeBhYKMadPWgoubmTe9DHBPi2ML2cuhpeJYfF",
  name: "Mira Quell",
  tickers: ["MIRA", "QUELL"],
  xHandle: "mira_sample",
  handleVerified: true,
  createdAt: 1796256000,
};

const VERIFIED_DISOWN: Disown = {
  mint: SAMPLE_MINTS.verified,
  wallet: SAMPLE_CREATOR.wallet,
  signature: "SAMPLE_disown_verified",
  cluster,
  memo: disownMemo(SAMPLE_MINTS.verified),
  blockTime: 1796436000,
  creator: {
    name: SAMPLE_CREATOR.name,
    xHandle: SAMPLE_CREATOR.xHandle,
    handleVerified: true,
  },
};

const UNVERIFIED_DISOWN: Disown = {
  mint: SAMPLE_MINTS.unverified,
  wallet: "8RJvs4BbmW6p2PjFYyFv4aVpHhNVyGPKGCByAfZciLka",
  signature: "SAMPLE_disown_unverified",
  cluster,
  memo: disownMemo(SAMPLE_MINTS.unverified),
  blockTime: 1796439600,
  creator: {
    name: "Odo Varnish",
    xHandle: "odo_sample",
    handleVerified: false,
  },
};

const VERIFIED_ENRICHMENT: Enrichment = {
  liquidityUsd: 18432.5,
  buyers24h: 214,
  developerAddress: "AHhNdmNcB48MCfED3Re8hrMPLMUejuuvkJCGzEFu9dxA",
  developerHoldingPct: 12.4,
  twitterHandle: "mira_c_sample",
  launchpad: "Sample Launchpad",
  buys24h: 41,
  sells24h: 17,
  devSells7d: 2,
  devSoldUsd7d: 1240,
  devLastSellTx: "SAMPLE_dev_sell",
  devLastSellAt: 1796346000,
  devSellsAtLeast: false,
  fetchedAt: 1796432400,
};

const UNVERIFIED_ENRICHMENT: Enrichment = {
  liquidityUsd: 960,
  buyers24h: 7,
  developerAddress: "27xEaBv9gHRJjjcBhFptLSt1syyui7iQXrKbrCv5b2PT",
  developerHoldingPct: null,
  twitterHandle: null,
  launchpad: null,
  buys24h: 9,
  sells24h: 3,
  devSells7d: 0,
  devSoldUsd7d: null,
  devLastSellTx: null,
  devLastSellAt: null,
  devSellsAtLeast: false,
  fetchedAt: 1796432400,
};

const SAMPLE_REPORTS: MintReport[] = [
  {
    mint: SAMPLE_MINTS.verified,
    name: "Mira Quell",
    symbol: "MIRA",
    seen: true,
    enrichment: VERIFIED_ENRICHMENT,
    disowns: [VERIFIED_DISOWN],
  },
  {
    mint: SAMPLE_MINTS.unverified,
    name: "Odo Varnish",
    symbol: "ODO",
    seen: true,
    enrichment: UNVERIFIED_ENRICHMENT,
    disowns: [UNVERIFIED_DISOWN],
  },
  {
    mint: SAMPLE_MINTS.none,
    name: "Quell Club",
    symbol: "QUELL",
    seen: true,
    enrichment: null,
    disowns: [],
  },
];

const SAMPLE_MATCHES: Match[] = [
  {
    mint: SAMPLE_MINTS.none,
    term: "QUELL",
    eventType: "launchpad_new",
    name: "Quell Club",
    symbol: "QUELL",
    pool: null,
    createdAt: 1796443200,
    enrichment: null,
    disown: null,
  },
  {
    mint: SAMPLE_MINTS.verified,
    term: "Mira Quell",
    eventType: "launchpad_graduated",
    name: "Mira Quell",
    symbol: "MIRA",
    pool: "2NLeyFY37ELG3jYvQyWD5Byz8GbC4H8JeiYaW7hGT1gh",
    createdAt: 1796428800,
    enrichment: VERIFIED_ENRICHMENT,
    disown: VERIFIED_DISOWN,
  },
  {
    mint: "BNjReiHy8gcAL2wbSgCNDnot2SdPMWFdYNi75qpECCgZ",
    term: "MIRA",
    eventType: "dex_new",
    name: "Mira Moon",
    symbol: "MIRA",
    pool: null,
    createdAt: 1796425200,
    enrichment: UNVERIFIED_ENRICHMENT,
    disown: null,
  },
];

// Fictional coins, so sample search never points at anything real.
const SAMPLE_SEARCH: SearchResult[] = [
  {
    mint: SAMPLE_MINTS.verified,
    pool: "2NLeyFY37ELG3jYvQyWD5Byz8GbC4H8JeiYaW7hGT1gh",
    name: "Sample Coin One",
    symbol: "SAMP1",
    poolCreatedAt: "2026-11-30T12:00:00Z",
    liquidityUsd: 18432.5,
    volume24hUsd: 5200,
    buys24h: 41,
    sells24h: 17,
    buyers24h: 214,
  },
  {
    mint: SAMPLE_MINTS.none,
    pool: "2NLeyFY37ELG3jYvQyWD5Byz8GbC4H8JeiYaW7hGT1gh",
    name: "Sample Coin Two",
    symbol: "SAMP2",
    poolCreatedAt: null,
    liquidityUsd: null,
    volume24hUsd: null,
    buys24h: null,
    sells24h: null,
    buyers24h: null,
  },
];

export async function verifyHandle(
  wallet: string,
  tweetUrl: string
): Promise<{ handleVerified: true }> {
  if (!API_BASE_URL) {
    throw new ApiError(
      503,
      "verification_unavailable",
      "Verification is off in sample mode"
    );
  }
  return request<{ handleVerified: true }>(
    `${creatorPath(wallet)}/verify-handle`,
    "POST",
    { tweetUrl }
  );
}
