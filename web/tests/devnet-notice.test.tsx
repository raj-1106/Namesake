import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

async function load(cluster: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", cluster);
  const { DevnetNotice } =
    await import("../app/components/namesake/devnet-notice");
  return DevnetNotice;
}

test("the notice shows on devnet", async () => {
  const DevnetNotice = await load("devnet");
  render(<DevnetNotice>Devnet test</DevnetNotice>);
  expect(screen.getByTestId("devnet-notice").textContent).toBe("Devnet test");
});

test("the notice renders nothing on mainnet-beta", async () => {
  const DevnetNotice = await load("mainnet-beta");
  const { container } = render(<DevnetNotice>Devnet test</DevnetNotice>);
  expect(screen.queryByTestId("devnet-notice")).toBeNull();
  expect(container.innerHTML).toBe("");
});

test.each([
  ["devnet", true],
  ["mainnet-beta", false],
])("the landing page on %s", async (cluster, expected) => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", cluster);
  const { default: Home } = await import("../app/page");
  render(<Home />);

  expect(screen.queryByTestId("devnet-notice") !== null).toBe(expected);
  screen.getByRole("heading", { name: "Namesake" });
  screen.getByText(/Someone launched a coin with your name/);
  expect(
    screen
      .getAllByRole("link", { name: "Watch my name" })[0]
      .getAttribute("href")
  ).toBe("/creator");
  expect(document.getElementById("how-it-works")).not.toBeNull();
  expect(document.getElementById("what-a-disown-proves")).not.toBeNull();
  expect(
    screen.getAllByText("Namesake does not tell you whether a coin is safe.")
  ).toHaveLength(1);

  const example = screen.getByTestId("made-up-example").textContent ?? "";
  expect(example).toContain("Example with made-up names");
  expect(example).toContain("namesake:disown:");
  expect(example).toContain("Unverified");
  expect(example).not.toContain("says this coin is not theirs");
  expect(example).not.toMatch(/\d+\s*(followers|users|fans)/i);
});
