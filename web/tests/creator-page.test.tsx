import { getBase58Decoder } from "@solana/kit";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("../app/components/wallet-button", () => ({
  WalletButton: () => null,
}));

const signMessage = vi.fn();
const account = { address: "wallet", features: [] as string[] };
const state = { connected: { account } };
const client = {
  wallet: {
    getState: () => state,
    signMessage,
    subscribe: () => () => {},
  },
};
vi.mock("../app/lib/client-provider", () => ({
  useAppClient: () => client,
}));

async function submit(apiBaseUrl: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", apiBaseUrl);
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "devnet");
  const { default: CreatorPage } = await import("../app/creator/page");
  render(<CreatorPage />);
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type("Your name", " Mira Quell ");
  type("Ticker variants", "MQUELL, $MIRA");
  type("X handle", "@mira_q");
  fireEvent.click(screen.getByRole("button", { name: "Show matches" }));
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
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({}));
  vi.stubGlobal("fetch", fetch);
  await submit("http://api.test");

  await vi.waitFor(() => expect(push).toHaveBeenCalled());
  const [url, init] = fetch.mock.calls[0];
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
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await submit("http://api.test");

  await screen.findByText("You cancelled in your wallet. Nothing was saved.");
  expect(fetch).not.toHaveBeenCalled();
});

test("a server refusal shows the server message", async () => {
  signMessage.mockResolvedValue(new Uint8Array(64));
  vi.stubGlobal("fetch", async () =>
    Response.json(
      { error: { code: "creator_locked", message: "This profile is locked." } },
      { status: 409 }
    )
  );
  await submit("http://api.test");

  await screen.findByText("This profile is locked.");
  expect(push).not.toHaveBeenCalled();
});
