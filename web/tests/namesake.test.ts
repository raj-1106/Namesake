import { afterEach, expect, test, vi } from "vitest";
import {
  buildAlertMessage,
  checkDisown,
  clientIpFrom,
  disownMemo,
  getMintReport,
  headlineDisown,
  recordDisown,
  searchName,
  SAMPLE_MINTS,
  verdict,
  type Disown,
} from "../app/lib/namesake";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// The API address is read when the module loads.
async function liveApi(response: () => Response) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.test");
  const fetch = vi.fn<typeof globalThis.fetch>(async () => response());
  vi.stubGlobal("fetch", fetch);
  return { api: await import("../app/lib/namesake"), fetch };
}

test("a sample disown check says only the verified coin is done", async () => {
  const check = async (mint: string) => checkDisown(mint, "wallet");

  expect(await check(SAMPLE_MINTS.none)).toEqual({
    data: { shown: true, reason: "ok", disowned: false },
    sample: true,
  });
  expect((await check(SAMPLE_MINTS.verified)).data.disowned).toBe(true);
});

test("a live disown check asks the API about this wallet", async () => {
  const data = { shown: false, reason: "no_match", disowned: false };
  const { api, fetch } = await liveApi(() => Response.json(data));

  expect(await api.checkDisown("mint", "wallet")).toEqual({
    data,
    sample: false,
  });
  expect(fetch.mock.calls[0][0]).toBe(
    "http://api.test/api/mints/mint/disown-check?wallet=wallet"
  );
});

test("a 429 is reported as rate_limited, with or without a body", async () => {
  const { api } = await liveApi(() => new Response("", { status: 429 }));

  await expect(api.getMintReport("mint")).rejects.toMatchObject({
    status: 429,
    code: "rate_limited",
  });
});

test("proxy headers are sent only with both a key and an address", async () => {
  const { api, fetch } = await liveApi(() => Response.json({}));
  const sent = () => fetch.mock.lastCall![1]!.headers;

  vi.stubEnv("NAMESAKE_PROXY_KEY", "");
  await api.getMintReport("mint", "203.0.113.7");
  expect(sent()).toEqual({});

  vi.stubEnv("NAMESAKE_PROXY_KEY", "key");
  await api.getMintReport("mint");
  expect(sent()).toEqual({});

  const headers = {
    "x-namesake-client-ip": "203.0.113.7",
    "x-namesake-proxy-key": "key",
  };
  await api.getMintReport("mint", "203.0.113.7");
  expect(sent()).toEqual(headers);
  await api.checkDisown("mint", "wallet", "203.0.113.7");
  expect(sent()).toEqual(headers);
});

test("clientIpFrom takes the first forwarded address, then x-real-ip", () => {
  const from = (headers: Record<string, string>) =>
    clientIpFrom(new Headers(headers));

  expect(
    from({
      "x-forwarded-for": " 203.0.113.7 , 10.0.0.1",
      "x-real-ip": "10.0.0.2",
    })
  ).toBe("203.0.113.7");
  expect(from({ "x-real-ip": "10.0.0.2" })).toBe("10.0.0.2");
  expect(from({})).toBeUndefined();
});

test("verdict covers the three sample mints", async () => {
  const verdictFor = async (mint: string) =>
    verdict((await getMintReport(mint)).data);

  expect(await verdictFor(SAMPLE_MINTS.verified)).toBe("verified_disown");
  expect(await verdictFor(SAMPLE_MINTS.unverified)).toBe("unverified_disown");
  expect(await verdictFor(SAMPLE_MINTS.none)).toBe("no_disown");
});

test("disownMemo names the mint", () => {
  expect(disownMemo("abc")).toBe("namesake:disown:abc");
});

test("a sample disown is recorded as unverified", async () => {
  const { data, sample } = await recordDisown("sig");

  expect(sample).toBe(true);
  expect(data.creator?.handleVerified).toBe(false);
});

test("headlineDisown prefers the newest verified, then the newest", () => {
  const disown = (blockTime: number, handleVerified: boolean) =>
    ({ blockTime, creator: { handleVerified } }) as Disown;
  const oldVerified = disown(1, true);
  const newVerified = disown(2, true);
  const oldUnverified = disown(3, false);
  const newUnverified = disown(4, false);

  expect(headlineDisown([oldUnverified, newUnverified])).toBe(newUnverified);
  expect(headlineDisown([newUnverified, oldVerified, newVerified])).toBe(
    newVerified
  );
  expect(headlineDisown([])).toBeUndefined();
});

test("searchName asks the API and keeps the query encoded", async () => {
  const data = { query: "a b", network: "solana", results: [] };
  const { api, fetch } = await liveApi(() => Response.json(data));

  expect(await api.searchName("a b")).toEqual({ data, sample: false });
  expect(fetch.mock.calls[0][0]).toBe("http://api.test/api/search?q=a%20b");
});

test.each([
  [400, "invalid_query"],
  [429, "rate_limited"],
  [502, "search_unavailable"],
])("a search %i becomes ApiError %s", async (status, code) => {
  const { api } = await liveApi(() =>
    Response.json({ error: { code, message: "no" } }, { status })
  );

  await expect(api.searchName("quell")).rejects.toMatchObject({ status, code });
});

test("sample search returns labelled, made-up coins and rejects short queries", async () => {
  const found = await searchName("quell");
  expect(found.sample).toBe(true);
  expect(found.data.results.length).toBeGreaterThan(0);
  expect(found.data.results.every((r) => r.name.startsWith("Sample"))).toBe(
    true
  );
  await expect(searchName("q")).rejects.toMatchObject({
    code: "invalid_query",
  });
});

test("buildAlertMessage builds the exact text the server checks", () => {
  expect(
    buildAlertMessage({
      site: "https://namesake.test",
      cluster: "mainnet-beta",
      wallet: "Wallet1",
      action: "link",
      nonce: "abc123",
      issuedAt: 1796436000,
    })
  ).toBe(
    [
      "Namesake alerts",
      "site: https://namesake.test",
      "cluster: mainnet-beta",
      "wallet: Wallet1",
      "action: link",
      "nonce: abc123",
      "issued: 1796436000",
    ].join("\n")
  );
});

test("alert client functions use the right method, path and body", async () => {
  const proof = { nonce: "n", issuedAt: 1, signature: "sig" };
  const { api, fetch } = await liveApi(() => Response.json({}));
  const last = () => fetch.mock.lastCall!;

  await api.requestAlertLink("w/1", proof);
  expect(last()[0]).toBe("http://api.test/api/creators/w%2F1/alert-link");
  expect(last()[1]).toMatchObject({
    method: "POST",
    body: JSON.stringify(proof),
  });

  await api.removeAlertLink("w", proof);
  expect(last()[0]).toBe("http://api.test/api/creators/w/alert-link");
  expect(last()[1]).toMatchObject({
    method: "DELETE",
    body: JSON.stringify(proof),
  });

  await api.getAlertStatus("w");
  expect(last()[0]).toBe("http://api.test/api/creators/w/alerts");
  expect(last()[1]).toMatchObject({ method: "GET", body: undefined });
});

test("alert errors keep their codes, and health passes the bot through", async () => {
  const { api } = await liveApi(() =>
    Response.json(
      { error: { code: "nonce_used", message: "used" } },
      { status: 409 }
    )
  );
  await expect(api.getAlertStatus("w")).rejects.toMatchObject({
    status: 409,
    code: "nonce_used",
  });

  const health = { cluster: "devnet", alerts: { botUsername: "NamesakeBot" } };
  const live = await liveApi(() => Response.json(health));
  expect(await live.api.getHealth()).toEqual(health);
});

test("verifyHandle posts the link to the wallet's verify-handle path", async () => {
  const { api, fetch } = await liveApi(() =>
    Response.json({ handleVerified: true })
  );
  expect(await api.verifyHandle("w/1", "https://x.com/a/status/1")).toEqual({
    handleVerified: true,
  });
  expect(fetch.mock.lastCall![0]).toBe(
    "http://api.test/api/creators/w%2F1/verify-handle"
  );
  expect(fetch.mock.lastCall![1]).toMatchObject({
    method: "POST",
    body: JSON.stringify({ tweetUrl: "https://x.com/a/status/1" }),
  });
});

test.each([
  [400, "invalid_tweet_url"],
  [404, "not_found"],
  [409, "handle_taken"],
  [422, "wallet_not_in_tweet"],
  [429, "rate_limited"],
  [502, "x_unavailable"],
])("verifyHandle keeps the %i code %s", async (status, code) => {
  const { api } = await liveApi(() =>
    Response.json({ error: { code, message: "m" } }, { status })
  );
  await expect(api.verifyHandle("w", "u")).rejects.toMatchObject({
    name: "ApiError",
    status,
    code,
  });
});

test("verifyHandle never pretends in sample mode", async () => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
  const api = await import("../app/lib/namesake");
  await expect(api.verifyHandle("w", "u")).rejects.toMatchObject({
    status: 503,
    code: "verification_unavailable",
  });
});
