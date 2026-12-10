import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

test("the check page shows both kinds of result, labelled as made up", async () => {
  const { default: CheckPage } = await import("../app/check/page");
  render(<CheckPage />);

  const examples = screen.getByTestId("example-results");
  expect(examples.textContent).toContain(
    "Made up. Nothing here is a real coin."
  );
  expect(examples.textContent).toContain("No one has disowned this coin.");
  expect(examples.textContent).toContain("We haven't confirmed who.");
  screen.getByText(/see if someone has publicly said it isn.t theirs/);
  screen.getByText(/A name can be copied by anyone/);
  screen.getByRole("heading", { name: "Search by name" });
  expect(
    screen
      .getByRole("link", { name: "Open the real example →" })
      .getAttribute("href")
  ).toBe("/mint/76htLDkYf8psiHh8M115AyR43V8BpCrc6MiWxrvMpump");
  expect(
    screen.getByRole("link", { name: "Watch my name →" }).getAttribute("href")
  ).toBe("/creator");
  expect(
    examples.querySelector("svg.text-green-600, [class*='teal']")
  ).toBeNull();
});
