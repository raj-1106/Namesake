import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const api = vi.hoisted(() => ({ verifyHandle: vi.fn() }));
vi.mock("../app/lib/namesake", async (importActual) => ({
  ...(await importActual<typeof import("../app/lib/namesake")>()),
  ...api,
}));

const WALLET = "Wallet1111";
const POST = `My Namesake wallet: ${WALLET}`;

async function open(
  props: { verified?: boolean; onVerified?: () => void } = {},
  apiBaseUrl = "http://api.test"
) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", apiBaseUrl);
  const { VerifyHandle } =
    await import("../app/components/namesake/verify-handle");
  const { ApiError } = await import("../app/lib/namesake");
  const view = render(
    <VerifyHandle wallet={WALLET} handle="mira_q" verified={false} {...props} />
  );
  return { ...view, ApiError };
}

const box = () => screen.getByLabelText("Link to your post");
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

test("hidden in sample mode", async () => {
  const { container } = await open({}, "");
  expect(container.innerHTML).toBe("");
});

test("a verified creator sees one neutral line and no form", async () => {
  await open({ verified: true });
  screen.getByText("Your X handle @mira_q is verified.");
  expect(screen.queryByLabelText("Link to your post")).toBeNull();
});

test("shows the post text, a copy button and a Post on X link", async () => {
  await open();
  screen.getByText("Verify your X handle");
  screen.getByText(POST);
  expect(box().getAttribute("placeholder")).toBe(
    "https://x.com/mira_q/status/..."
  );
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  const copy = screen.getByRole("button", { name: "Copy post text" });
  expect(copy.textContent).toBe("Copy");
  fireEvent.click(copy);
  await screen.findByText("Copied");
  expect(writeText).toHaveBeenCalledWith(POST);

  const link = screen.getByRole("link", { name: "Post on X" });
  expect(link.getAttribute("href")).toBe(
    `https://x.com/intent/tweet?text=${encodeURIComponent(POST)}`
  );
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
});

test("a trimmed link is sent, then the card flips and onVerified runs", async () => {
  api.verifyHandle.mockResolvedValue({ handleVerified: true });
  const onVerified = vi.fn();
  await open({ onVerified });
  fireEvent.change(box(), {
    target: { value: "  https://x.com/mira_q/status/1  " },
  });
  submit();
  await screen.findByText("Your X handle @mira_q is verified.");
  expect(api.verifyHandle).toHaveBeenCalledWith(
    WALLET,
    "https://x.com/mira_q/status/1"
  );
  expect(onVerified).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText("Link to your post")).toBeNull();
});

test.each([
  ["invalid_tweet_url", "That is not a link to a post on X."],
  [
    "tweet_unavailable",
    "We could not read that post. It may be deleted or from a protected account.",
  ],
  [
    "author_mismatch",
    "That post is from a different account. Post from @mira_q.",
  ],
  [
    "wallet_not_in_tweet",
    "That post does not contain this wallet address. Copy the address exactly.",
  ],
  [
    "handle_taken",
    "Another wallet is already verified for this handle. Contact the team.",
  ],
  ["profile_changed", "Your profile changed. Reload and try again."],
  ["rate_limited", "Too many tries. Wait a minute."],
  ["x_unavailable", "X could not be reached. Try again in a few minutes."],
  ["something_else", "Verification failed. Try again."],
])("error %s shows its message", async (code, text) => {
  const onVerified = vi.fn();
  const { ApiError } = await open({ onVerified });
  api.verifyHandle.mockRejectedValue(new ApiError(422, code, "server"));
  fireEvent.change(box(), { target: { value: "https://x.com/a/status/1" } });
  submit();
  const message = await screen.findByText(text);
  expect(message.getAttribute("role")).toBe("status");
  expect(onVerified).not.toHaveBeenCalled();
  expect(
    (screen.getByRole("button", { name: "Verify" }) as HTMLButtonElement)
      .disabled
  ).toBe(false);
});

test("no second request while one is running", async () => {
  let finish!: () => void;
  api.verifyHandle.mockReturnValue(
    new Promise((resolve) => {
      finish = () => resolve({ handleVerified: true });
    })
  );
  await open();
  fireEvent.change(box(), { target: { value: "https://x.com/a/status/1" } });
  submit();
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: "Verify" }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
  );
  submit();
  fireEvent.submit(box().closest("form")!);
  expect(api.verifyHandle).toHaveBeenCalledTimes(1);
  finish();
  await screen.findByText("Your X handle @mira_q is verified.");
});
