import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ connection: async () => {} }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const SIGNATURE = "5kSigExample1111111111111111111111111111111111111";

function expected(endpoint: string) {
  return `curl -s ${endpoint} -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getTransaction","params":["${SIGNATURE}",{"encoding":"jsonParsed","maxSupportedTransactionVersion":1}]}'`;
}

async function renderMint(cluster: string, live: boolean) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", live ? "http://api.test" : "");
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", cluster);
  const { default: MintPage } = await import("../app/mint/[mint]/page");
  const { SAMPLE_MINTS } = await import("../app/lib/namesake");
  const mint = SAMPLE_MINTS.unverified;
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
            wallet: "WalletAddr1111111111111111111111111111111111",
            signature: SIGNATURE,
            cluster,
            memo: `namesake:disown:${mint}`,
            blockTime: 1_700_000_000,
            creator: { name: "Odo", xHandle: "odo", handleVerified: false },
          },
        ],
      })
    );
  }
  render(await MintPage({ params: Promise.resolve({ mint }) }));
}

test.each([
  ["mainnet-beta", "https://api.mainnet-beta.solana.com"],
  ["devnet", "https://api.devnet.solana.com"],
])(
  "a live disown on %s shows the exact check command",
  async (cluster, url) => {
    await renderMint(cluster, true);
    screen.getByText("Check this yourself");
    expect(document.querySelector("pre")?.textContent).toBe(expected(url));
    screen.getByText(/meta\.err/);
  }
);

test("the check block is hidden in sample mode", async () => {
  await renderMint("mainnet-beta", false);
  expect(screen.queryByText("Check this yourself")).toBeNull();
  expect(document.querySelector("pre")).toBeNull();
});

test("the copy button writes the exact command to the clipboard", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await renderMint("mainnet-beta", true);
  fireEvent.click(screen.getByRole("button", { name: "Copy check command" }));
  expect(writeText).toHaveBeenCalledWith(
    expected("https://api.mainnet-beta.solana.com")
  );
  await screen.findByText("Copied");
});
