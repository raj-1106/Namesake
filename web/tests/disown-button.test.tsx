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

const SHOWN = { shown: true, reason: "ok", disowned: false };

// Answers the health and disown-check requests.
function stubApi(check: object = SHOWN, status = 200, cluster = "devnet") {
  vi.stubGlobal("fetch", async (url: string) =>
    url.includes("/disown-check")
      ? Response.json(check, { status })
      : Response.json({ cluster })
  );
}

const enabled = () =>
  vi.waitFor(() => expect(button("Sign and record").disabled).toBe(false));

async function openPanel(apiBaseUrl: string, handleVerified = false) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", apiBaseUrl);
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "devnet");
  const { DisownButton } =
    await import("../app/components/namesake/disown-button");
  render(
    <DisownButton
      mint="mint"
      disown={null}
      creator={{ ...CREATOR, handleVerified }}
    />
  );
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
  await vi.waitFor(() =>
    expect(button("Simulate signing (sample)").disabled).toBe(false)
  );
  fireEvent.click(button("Simulate signing (sample)"));

  await screen.findByText(
    "Said. Disowned. (Simulated: nothing was signed or sent.)"
  );
  expect(screen.queryByRole("link")).toBeNull();
  expect(signTransaction).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("a server on another cluster turns signing off", async () => {
  stubApi(SHOWN, 200, "mainnet-beta");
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
  stubApi();
  await openPanel("http://api.test");

  await enabled();
  expect(screen.queryByRole("alert")).toBeNull();
  screen.getByText(/only as an unverified claim/);
  screen.getByText(/marked Unverified until we check your wallet/);
});

test("a verified creator is not told they are unverified", async () => {
  stubApi();
  await openPanel("http://api.test", true);

  await enabled();
  screen.getByText(/in the main result/);
  expect(screen.queryByText(/unverified/i)).toBeNull();
});

test.each([
  ["no_match", 200, /don't match your profile/, "link", "Edit your profile"],
  ["no_profile", 200, /no saved profile/, "link", "Save your name"],
  ["unavailable", 200, /can't confirm right now/, "button", "Check again"],
  ["rate_limited", 429, /Too many checks/, "button", "Check again"],
])("%s blocks signing", async (reason, status, message, role, name) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  stubApi(
    status === 200
      ? { shown: false, reason, disowned: false }
      : { error: { code: reason, message: "slow down" } },
    status
  );
  await openPanel("http://api.test");

  const text = await screen.findByText(message);
  screen.getByRole(role, { name });
  const sign = button("Sign and record");
  expect(sign.disabled).toBe(true);
  expect(sign.getAttribute("aria-describedby")).toBe(text.id);
});

test("check again asks again and can turn signing on", async () => {
  stubApi({ shown: false, reason: "unavailable", disowned: false });
  await openPanel("http://api.test");
  await screen.findByText(/can't confirm right now/);

  stubApi();
  fireEvent.click(button("Check again"));

  await enabled();
});

test("an already recorded disown offers only Close", async () => {
  stubApi({ ...SHOWN, disowned: true });
  await openPanel("http://api.test");

  await screen.findByText(/Already recorded/);
  expect(screen.queryByRole("button", { name: "Sign and record" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  fireEvent.click(button("Close"));

  button("Disown this mint");
});

test("an empty wallet is told why, and is not asked to sign", async () => {
  stubApi();
  Object.assign(client, {
    rpc: { getBalance: () => ({ send: async () => ({ value: BigInt(0) }) }) },
  });
  await openPanel("http://api.test");

  await enabled();
  fireEvent.click(button("Sign and record"));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "needs about 0.001 SOL on Solana devnet"
  );
  screen.getByRole("link", { name: "faucet.solana.com" });
  expect(signTransaction).not.toHaveBeenCalled();
});

test("an unconfirmed disown by address can be closed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
  const namesake = await import("../app/lib/namesake");
  // A server error leaves it unknown whether the disown will be recorded.
  vi.spyOn(namesake, "recordDisown").mockRejectedValue(new Error("down"));
  const { DisownByAddress } =
    await import("../app/components/namesake/disown-by-address");
  render(<DisownByAddress creator={CREATOR} />);
  const input = screen.getByLabelText(
    "Coin address (Solana)"
  ) as HTMLInputElement;

  fireEvent.change(input, { target: { value: namesake.SAMPLE_MINTS.none } });
  fireEvent.click(button("Check and disown"));
  await vi.waitFor(() =>
    expect(button("Simulate signing (sample)").disabled).toBe(false)
  );
  fireEvent.click(button("Simulate signing (sample)"));
  await screen.findByText(/Sent, but not confirmed yet/);
  fireEvent.click(
    button("Close (don't disown this coin again until the transaction shows)")
  );

  expect(screen.queryByText(/not confirmed yet/)).toBeNull();
  expect(input.readOnly).toBe(false);
  expect(document.activeElement).toBe(input);
});

test("disown by address validates, locks, cancels and records", async () => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
  const { DisownByAddress } =
    await import("../app/components/namesake/disown-by-address");
  const { SAMPLE_MINTS } = await import("../app/lib/namesake");
  render(<DisownByAddress creator={CREATOR} />);
  const input = screen.getByLabelText(
    "Coin address (Solana)"
  ) as HTMLInputElement;
  const submit = () => fireEvent.click(button("Check and disown"));

  submit();
  expect(screen.getByRole("alert").textContent).toBe(
    "Paste a coin address first."
  );
  expect(document.activeElement).toBe(input);

  fireEvent.change(input, { target: { value: "nope" } });
  submit();
  expect(screen.getByRole("alert").textContent).not.toContain("first");
  expect(input.getAttribute("aria-invalid")).toBe("true");

  fireEvent.change(input, { target: { value: ` ${SAMPLE_MINTS.none} ` } });
  submit();
  const title = screen.getByText("Say this coin is not yours?");
  expect(document.activeElement).toBe(title);
  expect(input.readOnly).toBe(true);
  expect(button("Check and disown").disabled).toBe(true);

  fireEvent.keyDown(title, { key: "Escape" });
  expect(screen.queryByText("Say this coin is not yours?")).toBeNull();
  expect(screen.queryByRole("button", { name: "Disown this mint" })).toBeNull();
  expect(input.readOnly).toBe(false);
  expect(document.activeElement).toBe(input);

  submit();
  await vi.waitFor(() =>
    expect(button("Simulate signing (sample)").disabled).toBe(false)
  );
  fireEvent.click(button("Simulate signing (sample)"));
  await screen.findByRole("button", { name: "Disown another coin" });
  fireEvent.click(button("Disown another coin"));

  expect(input.value).toBe("");
  expect(document.activeElement).toBe(input);
});
