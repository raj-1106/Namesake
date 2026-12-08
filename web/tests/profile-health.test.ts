import { afterEach, expect, test, vi } from "vitest";

async function load(apiBaseUrl: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", apiBaseUrl);
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "devnet");
  return import("../app/lib/namesake");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("buildProfileMessage matches the contract vector", async () => {
  const { buildProfileMessage } = await load("");

  expect(
    buildProfileMessage({
      site: "http://localhost:3000",
      cluster: "devnet",
      wallet: "So11111111111111111111111111111111111111112",
      name: "Mira Quell",
      tickers: ["MQUELL", "$MIRA"],
      xHandle: "@mira_q",
      nonce: "abcdefghijklmnop",
      issuedAt: 1796600000,
    })
  ).toBe(
    "Namesake profile\nsite: http://localhost:3000\ncluster: devnet\nwallet: So11111111111111111111111111111111111111112\nname: Mira Quell\ntickers: MQUELL,$MIRA\nx: @mira_q\nnonce: abcdefghijklmnop\nissued: 1796600000"
  );
});

test("getHealth in sample mode returns the web cluster without fetching", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const { getHealth } = await load("");

  expect(await getHealth()).toEqual({ cluster: "devnet" });
  expect(fetch).not.toHaveBeenCalled();
});

test("getHealth in live mode asks the server without caching", async () => {
  const fetch = vi.fn(async () => Response.json({ cluster: "mainnet-beta" }));
  vi.stubGlobal("fetch", fetch);
  const { getHealth } = await load("http://api.test");

  expect(await getHealth()).toEqual({ cluster: "mainnet-beta" });
  expect(fetch).toHaveBeenCalledWith(
    "http://api.test/api/health",
    expect.objectContaining({ method: "GET", cache: "no-store" })
  );
});
