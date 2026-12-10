import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { NameSearch } from "../app/components/namesake/name-search";
import { ApiError, searchName, type SearchResult } from "../app/lib/namesake";

vi.mock("../app/lib/namesake", async (original) => ({
  ...(await original<typeof import("../app/lib/namesake")>()),
  searchName: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.mocked(searchName).mockReset();
});

const MINT = "3eieWDNvDE4qcMyZXQfQXfHnC5q68WzwTGtV2vLeSkVa";
const coin: SearchResult = {
  mint: MINT,
  pool: "pool",
  name: "Sample Coin One",
  symbol: "SAMP1",
  poolCreatedAt: null,
  liquidityUsd: 1500,
  volume24hUsd: null,
  buys24h: null,
  sells24h: null,
  buyers24h: 12,
};

function search(text: string) {
  render(<NameSearch />);
  fireEvent.change(screen.getByLabelText("Coin or creator name"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
}

const answer = (results: SearchResult[], sample = false) =>
  vi.mocked(searchName).mockResolvedValue({
    data: { query: "q", network: "solana", results },
    sample,
  });

test("a query under 2 characters is rejected without calling the API", async () => {
  search(" a ");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "at least 2"
  );
  expect(searchName).not.toHaveBeenCalled();
});

test("results link to the coin page and carry the fixed note", async () => {
  answer([coin]);
  search("sample");

  const link = await screen.findByRole("link", { name: /Sample Coin One/ });
  expect(link.getAttribute("href")).toBe(`/mint/${MINT}`);
  expect(link.textContent).toContain("$SAMP1");
  expect(link.textContent).toContain("$1,500.00");
  expect(link.textContent).toContain("12 buyers in 24h");
  expect(screen.getByText(/Namesake does not judge safety/).textContent).toBe(
    "Coins that use this name. Namesake does not judge safety. Only coins listed on CoinGecko are shown. Mainnet."
  );
  expect(screen.queryByText("Sample data")).toBeNull();
});

test("no results shows the empty state", async () => {
  answer([]);
  search("nothing");
  await screen.findByText(/No coins found with this name on CoinGecko/);
});

test("sample results are labelled", async () => {
  answer([coin], true);
  search("sample");
  await screen.findByText("Sample data");
});

test.each([
  ["rate_limited", "Too many searches just now. Wait a minute."],
  [
    "search_unavailable",
    "Search is unavailable right now. Try again in a few minutes.",
  ],
])("%s shows its message", async (code, text) => {
  vi.mocked(searchName).mockRejectedValue(new ApiError(502, code, "x"));
  search("sample");
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(text)
  );
});
