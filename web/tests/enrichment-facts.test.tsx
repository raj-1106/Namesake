import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EnrichmentFacts } from "../app/components/namesake/enrichment-facts";
import type { Enrichment } from "../app/lib/namesake";

const BASE: Enrichment = {
  liquidityUsd: null,
  buyers24h: null,
  developerAddress: null,
  developerHoldingPct: null,
  twitterHandle: null,
  launchpad: null,
  buys24h: null,
  sells24h: null,
  devSells7d: null,
  devSoldUsd7d: null,
  devLastSellTx: null,
  devLastSellAt: null,
  devSellsAtLeast: false,
  fetchedAt: 0,
};

const row = (label: string, fields: Partial<Enrichment> = {}) => {
  render(<EnrichmentFacts enrichment={{ ...BASE, ...fields }} />);
  return screen.getByText(label).nextElementSibling!;
};
const trades = "Trades (24h, main pool)";
const devSales = "Developer wallet sales (7 days)";

afterEach(cleanup);

test("says when the figures were checked", () => {
  render(<EnrichmentFacts enrichment={{ ...BASE, fetchedAt: 1796432400 }} />);
  expect(screen.getByText(/^Checked .+ UTC\./)).toBeTruthy();
});

test("trades row shows buys and sells", () => {
  expect(row(trades, { buys24h: 41, sells24h: 17 }).textContent).toBe(
    "41 buys · 17 sells"
  );
});

test("trades row without data", () => {
  expect(row(trades).textContent).toBe("not available");
});

test("dev sales without data", () => {
  expect(row(devSales).textContent).toBe("not available");
});

test("data saved without the new keys renders as not available", () => {
  const old = {
    liquidityUsd: null,
    buyers24h: null,
    developerAddress: null,
    developerHoldingPct: null,
    twitterHandle: null,
    launchpad: null,
    fetchedAt: 0,
  } as Enrichment;
  render(<EnrichmentFacts enrichment={old} />);
  for (const label of [trades, devSales]) {
    expect(screen.getByText(label).nextElementSibling!.textContent).toBe(
      "not available"
    );
  }
});

test("no dev sales in a partial check is not 'None found'", () => {
  const text = row(devSales, {
    devSells7d: 0,
    devSellsAtLeast: true,
  }).textContent;
  expect(text).toBe(
    "Not fully checkedThere were too many trades to check them all."
  );
});

test("no dev sales found says what was checked", () => {
  const text = row(devSales, { devSells7d: 0 }).textContent;
  expect(text).toContain("None found");
  expect(text).toContain("Sales from other wallets would not show here.");
});

const sold = (): Partial<Enrichment> => ({
  devSells7d: 2,
  devSoldUsd7d: 1240,
  devLastSellTx: "abc123",
  devLastSellAt: Math.floor(Date.now() / 1000) - 7200,
});

test("partial check shows '+' and 'at least', not the latest sale", () => {
  const cell = row(devSales, { ...sold(), devSellsAtLeast: true });
  expect(cell.textContent).toContain("2+ sales · at least $1,240.00");
  expect(cell.textContent).not.toContain("about");
  expect(cell.textContent).not.toContain("Latest:");
  expect(screen.queryByRole("link", { name: /view/i })).toBeNull();
});

test("dev sales say what was checked", () => {
  for (const devSellsAtLeast of [false, true]) {
    expect(row(devSales, { ...sold(), devSellsAtLeast }).textContent).toContain(
      "From the developer wallet listed by CoinGecko only. Sales from other wallets would not show here."
    );
    cleanup();
  }
});

test("dev sales with value and a mainnet link", () => {
  const cell = row(devSales, sold());
  expect(cell.textContent).toContain("2 sales · about $1,240.00");
  expect(cell.textContent).toContain("Latest: 2 hours ago");
  expect(screen.getByRole("link", { name: /view/i }).getAttribute("href")).toBe(
    "https://explorer.solana.com/tx/abc123"
  );
});

test("dev sales without a value, with a sample transaction", () => {
  const cell = row(devSales, {
    devSells7d: 3,
    devLastSellTx: "SAMPLE_dev_sell",
  });
  expect(cell.textContent).toContain("3 sales");
  expect(cell.textContent).not.toContain("about");
  expect(cell.textContent).toContain("sample transaction");
  expect(screen.queryByRole("link", { name: /view/i })).toBeNull();
});
