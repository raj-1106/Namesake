import { getBase58Decoder } from "@solana/kit";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const signMessage = vi.fn();
const client = {
  wallet: {
    getState: () => ({ connected: { account: { address: "wallet" } } }),
    signMessage,
    subscribe: () => () => {},
  },
};
vi.mock("../app/lib/client-provider", () => ({
  useAppClient: () => client,
}));

const api = vi.hoisted(() => ({
  getHealth: vi.fn(),
  getAlertStatus: vi.fn(),
  requestAlertLink: vi.fn(),
  removeAlertLink: vi.fn(),
}));
vi.mock("../app/lib/namesake", async (importActual) => ({
  ...(await importActual<typeof import("../app/lib/namesake")>()),
  ...api,
}));

const ALERTS = { cluster: "devnet", alerts: { botUsername: "namesake_bot" } };
const SIGNATURE = new Uint8Array(64).fill(7);

async function open(apiBaseUrl = "http://api.test") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", apiBaseUrl);
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "devnet");
  const { AlertLink } = await import("../app/components/namesake/alert-link");
  const { SWRConfig } = await import("swr");
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <AlertLink wallet="wallet" />
    </SWRConfig>
  );
}

const signed = () => new TextDecoder().decode(signMessage.mock.calls[0][0]);

beforeEach(() => {
  vi.clearAllMocks();
  api.getHealth.mockResolvedValue(ALERTS);
  api.getAlertStatus.mockResolvedValue({ linkedChats: 0 });
  signMessage.mockResolvedValue(SIGNATURE);
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

test("hidden when alerts are off", async () => {
  api.getHealth.mockResolvedValue({ cluster: "devnet", alerts: null });
  const { container } = await open();
  await vi.waitFor(() => expect(api.getHealth).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(container.innerHTML).toBe("");
});

test("hidden in sample mode", async () => {
  const { container } = await open("");
  await new Promise((r) => setTimeout(r, 20));
  expect(api.getHealth).not.toHaveBeenCalled();
  expect(container.innerHTML).toBe("");
});

test("link flow signs the golden message and shows the Telegram link", async () => {
  api.requestAlertLink.mockResolvedValue({
    url: "https://t.me/namesake_bot?start=abc",
    expiresAt: 1,
  });
  await open();
  await screen.findByText("Not linked");
  fireEvent.click(screen.getByRole("button", { name: "Link Telegram" }));

  const open_ = await screen.findByRole("link", { name: "Open Telegram" });
  expect(open_.getAttribute("href")).toBe(
    "https://t.me/namesake_bot?start=abc"
  );
  expect(open_.getAttribute("target")).toBe("_blank");
  expect(open_.getAttribute("rel")).toBe("noopener noreferrer");
  screen.getByText("This link works once and expires in 15 minutes.");

  const [wallet, proof] = api.requestAlertLink.mock.calls[0];
  expect(wallet).toBe("wallet");
  expect(proof).toEqual({
    nonce: expect.stringMatching(/^[A-Za-z0-9]{32}$/),
    issuedAt: expect.any(Number),
    signature: getBase58Decoder().decode(SIGNATURE),
  });
  expect(signed()).toBe(
    `Namesake alerts\nsite: ${window.location.origin}\ncluster: devnet\nwallet: wallet\naction: link\nnonce: ${proof.nonce}\nissued: ${proof.issuedAt}`
  );
});

test("a cancelled wallet request says nothing changed", async () => {
  signMessage.mockRejectedValue(new Error("User rejected the request."));
  await open();
  await screen.findByText("Not linked");
  fireEvent.click(screen.getByRole("button", { name: "Link Telegram" }));
  await screen.findByText("You cancelled in your wallet. Nothing changed.");
  expect(api.requestAlertLink).not.toHaveBeenCalled();
});

test.each([
  ["stale_message", "Your clock looks off. Reload and try again."],
  ["nonce_used", "That request was already used. Try again."],
  ["rate_limited", "Too many tries. Wait a minute."],
  ["alerts_disabled", "Alerts are unavailable right now."],
  ["something_else", "Alerts are unavailable right now."],
])("error code %s", async (code, text) => {
  const { ApiError } = await import("../app/lib/namesake");
  api.requestAlertLink.mockRejectedValue(new ApiError(400, code, "server"));
  await open();
  await screen.findByText("Not linked");
  fireEvent.click(screen.getByRole("button", { name: "Link Telegram" }));
  await screen.findByText(text);
});

test("linked status offers Unlink, which signs the unlink message", async () => {
  api.getAlertStatus
    .mockResolvedValueOnce({ linkedChats: 1 })
    .mockResolvedValue({ linkedChats: 0 });
  api.removeAlertLink.mockResolvedValue({ unlinked: 1 });
  await open();
  await screen.findByText("Linked to 1 chat");
  fireEvent.click(screen.getByRole("button", { name: "Unlink" }));

  await screen.findByText("Not linked");
  const [wallet, proof] = api.removeAlertLink.mock.calls[0];
  expect(wallet).toBe("wallet");
  expect(signed()).toBe(
    `Namesake alerts\nsite: ${window.location.origin}\ncluster: devnet\nwallet: wallet\naction: unlink\nnonce: ${proof.nonce}\nissued: ${proof.issuedAt}`
  );
});

test("a status failure is shown, not left as Checking", async () => {
  api.getAlertStatus.mockRejectedValue(new Error("boom"));
  await open();
  await screen.findByText("Status unavailable. Reload to try again.");
});

test("polling and the Telegram link stop once a chat links", async () => {
  api.getAlertStatus.mockResolvedValue({ linkedChats: 0 });
  api.requestAlertLink.mockResolvedValue({
    url: "https://t.me/x",
    expiresAt: 1,
  });
  await open();
  await screen.findByText("Not linked");
  fireEvent.click(screen.getByRole("button", { name: "Link Telegram" }));
  await screen.findByRole("link", { name: "Open Telegram" });

  // Polls every 4 seconds while the link is pending.
  api.getAlertStatus.mockResolvedValue({ linkedChats: 1 });
  await screen.findByText("Linked to 1 chat", {}, { timeout: 6000 });
  expect(screen.queryByRole("link", { name: "Open Telegram" })).toBeNull();
  const calls = api.getAlertStatus.mock.calls.length;
  await new Promise((r) => setTimeout(r, 4500));
  expect(api.getAlertStatus.mock.calls.length).toBe(calls);
}, 15000);

test("another wallet does not inherit the Telegram link", async () => {
  api.requestAlertLink.mockResolvedValue({
    url: "https://t.me/x",
    expiresAt: 1,
  });
  const { AlertLink } = await import("../app/components/namesake/alert-link");
  const { SWRConfig } = await import("swr");
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.test");
  const view = (wallet: string) => (
    <SWRConfig value={{ provider: () => new Map() }}>
      <AlertLink key={wallet} wallet={wallet} />
    </SWRConfig>
  );
  await open();
  cleanup();
  const { rerender } = render(view("a"));
  await screen.findByText("Not linked");
  fireEvent.click(screen.getByRole("button", { name: "Link Telegram" }));
  await screen.findByRole("link", { name: "Open Telegram" });
  rerender(view("b"));
  await screen.findByText("Not linked");
  expect(screen.queryByRole("link", { name: "Open Telegram" })).toBeNull();
});
