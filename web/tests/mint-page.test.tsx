import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ connection: async () => {} }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

async function renderMint(
  cluster: string,
  which: "verified" | "unverified",
  live = false
) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", live ? "http://api.test" : "");
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", cluster);
  const { default: MintPage } = await import("../app/mint/[mint]/page");
  const { SAMPLE_MINTS } = await import("../app/lib/namesake");
  const mint = SAMPLE_MINTS[which];
  if (live) {
    vi.stubGlobal("fetch", async () =>
      Response.json({
        mint,
        name: "Odo Varnish",
        symbol: "ODO",
        seen: true,
        enrichment: null,
        disowns: [
          {
            mint,
            wallet: "wallet",
            signature: "sig",
            cluster,
            memo: "memo",
            blockTime: 1_700_000_000,
            creator: { name: "Odo", xHandle: "odo", handleVerified: false },
          },
        ],
      })
    );
  }
  render(await MintPage({ params: Promise.resolve({ mint }) }));
}

test.each(["devnet", "mainnet-beta"])(
  "the coin page in sample mode on %s has no devnet notice",
  async (cluster) => {
    await renderMint(cluster, "unverified");
    expect(screen.queryByTestId("devnet-notice")).toBeNull();
  }
);

test.each([
  ["devnet", true],
  ["mainnet-beta", false],
])("the coin page on %s", async (cluster, notice) => {
  await renderMint(cluster, "unverified", true);
  expect(screen.queryByTestId("devnet-notice") !== null).toBe(notice);
  screen.getByRole("heading", {
    name: "Someone says this coin isn't theirs. We haven't confirmed who.",
  });
  expect(
    screen.getAllByText("Namesake does not tell you whether a coin is safe.")
  ).toHaveLength(1);
});

test("a verified disown is headed by the X handle, and the name is marked as not checked", async () => {
  await renderMint("mainnet-beta", "verified");
  screen.getByRole("heading", {
    name: "@mira_sample says this coin is not theirs",
  });
  screen.getByText(
    /The name they gave is “Mira Quell”\. We have not checked the name\./
  );
  expect(document.body.textContent).not.toContain("by our team");
  screen.getByText("Name given");
});

test("a verified disown says whether the coin lists the same X account", async () => {
  await renderMint("mainnet-beta", "verified");
  screen.getByText(
    /This coin lists (the same|a different) X account|lists no X account/
  );
});
