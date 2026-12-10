import { getBase58Decoder } from "@solana/kit";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
}));
vi.mock("../app/components/wallet-button", () => ({
  WalletButton: () => null,
}));

const signMessage = vi.fn();
const account = { address: "wallet", features: [] as string[] };
const state = { connected: { account } };
const listeners = new Set<() => void>();
const client = {
  wallet: {
    getState: () => state,
    signMessage,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  },
};
vi.mock("../app/lib/client-provider", () => ({
  useAppClient: () => client,
}));

const noProfile = () =>
  Response.json(
    { error: { code: "not_found", message: "No profile." } },
    { status: 404 }
  );

async function open(apiBaseUrl: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", apiBaseUrl);
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "devnet");
  const { default: CreatorPage } = await import("../app/creator/page");
  // A fresh cache, so one test's profile is not served to the next.
  const { SWRConfig } = await import("swr");
  const view = (visit: number) => (
    <SWRConfig value={{ provider: () => new Map() }}>
      <CreatorPage key={visit} />
    </SWRConfig>
  );
  const { rerender } = render(view(1));
  // Remounts the page and keeps the cache, as client-side navigation does.
  return () => rerender(view(2));
}

async function submit(apiBaseUrl: string) {
  await open(apiBaseUrl);
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type("Your name", " Mira Quell ");
  type("Tickers", "MQUELL, $MIRA");
  type("Your X handle", "@mira_q");
  fireEvent.click(
    screen.getByRole("button", { name: "Save and see my matches" })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  account.features = ["solana:signMessage"];
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("sample mode saves without asking the wallet to sign", async () => {
  account.features = [];
  await submit("");

  screen.getByText("Simulated signature (sample)");
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/creator/matches"));
  expect(signMessage).not.toHaveBeenCalled();
});

test("live mode signs the same values it sends", async () => {
  const bytes = new Uint8Array(64).fill(7);
  signMessage.mockResolvedValue(bytes);
  const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) =>
    init?.method === "PUT" ? Response.json({}) : noProfile()
  );
  vi.stubGlobal("fetch", fetch);
  await submit("http://api.test");

  await vi.waitFor(() => expect(push).toHaveBeenCalled());
  const [url, init] = fetch.mock.calls.find(([, i]) => i?.method === "PUT")!;
  const body = JSON.parse(init!.body as string);
  expect(url).toBe("http://api.test/api/creators/wallet");
  expect(init!.method).toBe("PUT");
  expect(body).toEqual({
    name: "Mira Quell",
    tickers: ["MQUELL", "MIRA"],
    xHandle: "mira_q",
    nonce: expect.stringMatching(/^[A-Za-z0-9]{32}$/),
    issuedAt: expect.any(Number),
    signature: getBase58Decoder().decode(bytes),
  });
  expect(new TextDecoder().decode(signMessage.mock.calls[0][0])).toBe(
    `Namesake profile\nsite: ${window.location.origin}\ncluster: devnet\nwallet: wallet\nname: Mira Quell\ntickers: MQUELL,MIRA\nx: mira_q\nnonce: ${body.nonce}\nissued: ${body.issuedAt}`
  );
});

test("a wallet without message signing is refused", async () => {
  account.features = [];
  await submit("http://api.test");

  await screen.findByText(
    "Your wallet can't sign messages. Try another wallet."
  );
  expect(signMessage).not.toHaveBeenCalled();
});

test("a rejected signature saves nothing", async () => {
  signMessage.mockRejectedValue(new Error("User rejected the request."));
  const fetch = vi.fn<typeof globalThis.fetch>(async () => noProfile());
  vi.stubGlobal("fetch", fetch);
  await submit("http://api.test");

  await screen.findByText("You cancelled in your wallet. Nothing was saved.");
  expect(fetch.mock.calls.filter(([, i]) => i?.method === "PUT")).toEqual([]);
});

test("a server refusal shows the server message", async () => {
  signMessage.mockResolvedValue(new Uint8Array(64));
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) =>
    init?.method === "PUT"
      ? Response.json(
          {
            error: {
              code: "creator_locked",
              message: "This profile is locked.",
            },
          },
          { status: 409 }
        )
      : noProfile()
  );
  await submit("http://api.test");

  await screen.findByText("This profile is locked.");
  expect(push).not.toHaveBeenCalled();
});

const SAVED = {
  wallet: "wallet",
  name: "Mira Quell",
  tickers: ["MQUELL", "MIRA"],
  xHandle: "mira_q",
  handleVerified: false,
  createdAt: 0,
};

test("a saved profile goes straight to its matches", async () => {
  vi.stubGlobal("fetch", async () => Response.json(SAVED));
  await open("http://api.test");

  await vi.waitFor(() =>
    expect(replace).toHaveBeenCalledWith("/creator/matches")
  );
});

test("editing fills the form with the saved profile", async () => {
  window.history.replaceState(null, "", "/creator?edit");
  vi.stubGlobal("fetch", async () => Response.json(SAVED));
  await open("http://api.test");

  await screen.findByDisplayValue("Mira Quell");
  screen.getByDisplayValue("MQUELL, MIRA");
  screen.getByDisplayValue("mira_q");
  expect(replace).not.toHaveBeenCalled();
  window.history.replaceState(null, "", "/");
});

test("editing right after the redirect still fills the form", async () => {
  vi.stubGlobal("fetch", async () => Response.json(SAVED));
  const remount = await open("http://api.test");
  await vi.waitFor(() => expect(replace).toHaveBeenCalled());

  window.history.replaceState(null, "", "/creator?edit");
  remount();

  await screen.findByDisplayValue("Mira Quell");
  window.history.replaceState(null, "", "/");
});

test("switching wallets does not carry one profile into another", async () => {
  window.history.replaceState(null, "", "/creator?edit");
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/wallet") ? Response.json(SAVED) : noProfile()
  );
  await open("http://api.test");
  await screen.findByDisplayValue("Mira Quell");

  state.connected = { account: { ...account, address: "other" } };
  act(() => listeners.forEach((listener) => listener()));

  await vi.waitFor(() =>
    expect(screen.queryByDisplayValue("Mira Quell")).toBeNull()
  );
  expect(screen.queryByDisplayValue("mira_q")).toBeNull();
  state.connected = { account };
  window.history.replaceState(null, "", "/");
});

test.each([
  ["devnet", true],
  ["mainnet-beta", false],
])("the devnet notice on %s", async (cluster, expected) => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", cluster);
  const { default: CreatorPage } = await import("../app/creator/page");
  const { SWRConfig } = await import("swr");
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <CreatorPage />
    </SWRConfig>
  );

  expect(screen.queryByTestId("devnet-notice") !== null).toBe(expected);
  if (expected) {
    expect(
      screen
        .getByRole("link", { name: "faucet.solana.com" })
        .getAttribute("href")
    ).toBe("https://faucet.solana.com");
  }
  screen.getByText(/open your matches page, post this wallet's address from @/);
  screen.getByText(/The check is automatic\./);
  expect(screen.queryByRole("link", { name: "@LathigraRaj" })).toBeNull();
});
