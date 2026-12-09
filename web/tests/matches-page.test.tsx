import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("../app/components/wallet-button", () => ({
  WalletButton: () => null,
}));
vi.mock("../app/components/namesake/disown-by-address", () => ({
  DisownByAddress: () => null,
}));
vi.mock("../app/components/namesake/match-card", () => ({
  MatchCard: ({ matches }: { matches: { mint: string }[] }) => (
    <p>{matches[0].mint}</p>
  ),
}));
const state = { connected: { account: { address: "wallet" } } };
vi.mock("../app/lib/client-provider", () => ({
  useAppClient: () => ({
    wallet: { getState: () => state, subscribe: () => () => {} },
  }),
}));

const CREATOR = {
  wallet: "wallet",
  name: "Mira",
  tickers: ["MIRA"],
  xHandle: "mira_q",
  handleVerified: false,
  createdAt: 0,
};

// 25 coins: the first 12 match DOGE, the rest PEPE.
const MATCHES = Array.from({ length: 25 }, (_, i) => ({
  mint: `coin${String(i).padStart(2, "0")}`,
  term: i < 12 ? "DOGE" : "PEPE",
  eventType: "launchpad_new",
  name: null,
  symbol: null,
  pool: null,
  createdAt: 0,
  enrichment: null,
  disown: null,
}));

async function open() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.test");
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "devnet");
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(url.endsWith("/matches") ? { matches: MATCHES } : CREATOR)
  );
  window.scrollTo = vi.fn();
  const { default: Page } = await import("../app/creator/matches/page");
  const { SWRConfig } = await import("swr");
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Page />
    </SWRConfig>
  );
  await screen.findAllByText("Page 1 of 3");
}

const coins = () => screen.getAllByText(/^coin\d+$/).map((e) => e.textContent);

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("shows ten coins at a time and pages through them", async () => {
  await open();
  expect(coins()).toHaveLength(10);
  screen.getByText("25 coins, showing 1–10");

  fireEvent.click(screen.getAllByRole("button", { name: "Next" })[0]);
  await screen.findAllByText("Page 2 of 3");
  expect(coins()[0]).toBe("coin10");

  fireEvent.click(screen.getAllByRole("button", { name: "Next" })[0]);
  await screen.findAllByText("Page 3 of 3");
  expect(coins()).toHaveLength(5);
  expect(
    (screen.getAllByRole("button", { name: "Next" })[0] as HTMLButtonElement)
      .disabled
  ).toBe(true);
});

test("a term filter narrows the list and starts again at page 1", async () => {
  await open();
  fireEvent.click(screen.getAllByRole("button", { name: "Next" })[0]);
  await screen.findAllByText("Page 2 of 3");

  fireEvent.click(screen.getByRole("button", { name: "DOGE (12)" }));
  await screen.findAllByText("Page 1 of 2");
  expect(coins()).toHaveLength(10);
  expect(coins().every((c) => Number(c!.slice(4)) < 12)).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "All (25)" }));
  await screen.findAllByText("Page 1 of 3");
});

test("search finds a coin by its address and says when nothing matches", async () => {
  await open();
  const box = screen.getByLabelText("Search by coin name or address");

  fireEvent.change(box, { target: { value: "COIN07" } });
  await vi.waitFor(() => expect(coins()).toEqual(["coin07"]));
  expect(screen.queryByText(/Page 1 of/)).toBeNull();

  fireEvent.change(box, { target: { value: "zzz" } });
  await screen.findByText("No coins match this search.");
});
