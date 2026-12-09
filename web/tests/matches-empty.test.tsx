import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("../app/components/wallet-button", () => ({
  WalletButton: () => null,
}));
vi.mock("../app/components/namesake/disown-by-address", () => ({
  DisownByAddress: () => null,
}));
const state = { connected: { account: { address: "wallet" } } };
vi.mock("../app/lib/client-provider", () => ({
  useAppClient: () => ({
    wallet: { getState: () => state, subscribe: () => () => {} },
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test.each([
  ["a", "Watching: Mira, MIRA"],
  ["ab", "Watching: Mira, MIRA, @ab"],
])("the Watching line for handle %s", async (xHandle, watching) => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.test");
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(
      url.endsWith("/matches")
        ? { matches: [] }
        : {
            wallet: "wallet",
            name: "Mira",
            tickers: ["MIRA"],
            xHandle,
            handleVerified: false,
            createdAt: 0,
          }
    )
  );
  const { default: Page } = await import("../app/creator/matches/page");
  const { SWRConfig } = await import("swr");
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Page />
    </SWRConfig>
  );

  await screen.findByTestId("empty-matches");
  expect(screen.getByText(/^Watching:/).textContent).toBe(watching);
});

test("no matches explains what is matched and links to disown by address", async () => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.test");
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(
      url.endsWith("/matches")
        ? { matches: [] }
        : {
            wallet: "wallet",
            name: "Mira",
            tickers: ["MIRA"],
            xHandle: "mira_q",
            handleVerified: false,
            createdAt: 0,
          }
    )
  );
  const { default: Page } = await import("../app/creator/matches/page");
  const { SWRConfig } = await import("swr");
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Page />
    </SWRConfig>
  );

  const empty = await screen.findByTestId("empty-matches");
  expect(empty.textContent).toContain(
    "We only match coins launched after you signed up"
  );
  expect(
    screen.getByRole("link", { name: "Disown by address" }).getAttribute("href")
  ).toBe("#disown-by-address");
  screen.getByText(/Watching: Mira, MIRA, @mira_q/);
  expect(
    screen.queryByText("Namesake does not tell you whether a coin is safe.")
  ).toBeNull();
});
