import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const signTransaction = vi.fn();
const state = {
  connected: { account: { address: "wallet" }, signer: {} },
};
const client = {
  signTransaction,
  wallet: { getState: () => state, subscribe: () => () => {} },
};
vi.mock("../app/lib/client-provider", () => ({
  useAppClient: () => client,
}));

const CREATOR = {
  wallet: "wallet",
  name: "Mira Quell",
  tickers: ["MIRA"],
  xHandle: "mira_sample",
  handleVerified: false,
  createdAt: 0,
};

async function openPanel(apiBaseUrl: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", apiBaseUrl);
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "devnet");
  const { DisownButton } =
    await import("../app/components/namesake/disown-button");
  render(<DisownButton mint="mint" disown={null} creator={CREATOR} />);
  fireEvent.click(screen.getByRole("button", { name: "Disown this mint" }));
}

const button = (name: string) =>
  screen.getByRole("button", { name }) as HTMLButtonElement;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("sample mode simulates signing and never touches the wallet", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await openPanel("");

  screen.getByText(/nothing is signed or sent/);
  expect(screen.queryByText(/network fee|Network:/)).toBeNull();
  fireEvent.click(button("Simulate signing (sample)"));

  await screen.findByText(
    "Said. Disowned. (Simulated: nothing was signed or sent.)"
  );
  expect(screen.queryByRole("link")).toBeNull();
  expect(signTransaction).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("a server on another cluster turns signing off", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ cluster: "mainnet-beta" })
  );
  await openPanel("http://api.test");

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Signing is off: the server checks mainnet-beta but this app uses devnet."
  );
  expect(button("Sign and record").disabled).toBe(true);
});

test("an unreachable server turns signing off", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("offline");
  });
  await openPanel("http://api.test");

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Signing is off: couldn't reach the Namesake server."
  );
  expect(button("Sign and record").disabled).toBe(true);
});

test("a server on the same cluster leaves signing on", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ cluster: "devnet" }));
  await openPanel("http://api.test");

  await vi.waitFor(() =>
    expect(button("Sign and record").disabled).toBe(false)
  );
  expect(screen.queryByRole("alert")).toBeNull();
});

test("an empty wallet is told why, and is not asked to sign", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ cluster: "devnet" }));
  Object.assign(client, {
    rpc: { getBalance: () => ({ send: async () => ({ value: BigInt(0) }) }) },
  });
  await openPanel("http://api.test");

  await vi.waitFor(() =>
    expect(button("Sign and record").disabled).toBe(false)
  );
  fireEvent.click(button("Sign and record"));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "needs about 0.001 SOL on Solana devnet"
  );
  screen.getByRole("link", { name: "faucet.solana.com" });
  expect(signTransaction).not.toHaveBeenCalled();
});
