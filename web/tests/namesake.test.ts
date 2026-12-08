import { afterEach, expect, test, vi } from "vitest";
import {
  checkDisown,
  clientIpFrom,
  disownMemo,
  getMintReport,
  headlineDisown,
  recordDisown,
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
