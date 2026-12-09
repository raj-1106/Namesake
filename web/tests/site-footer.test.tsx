import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { SiteFooter } from "../app/components/namesake/site-footer";

afterEach(cleanup);

test("the footer links around the site and credits CoinGecko", () => {
  const { container } = render(<SiteFooter />);
  const href = (name: string) =>
    screen.getByRole("link", { name }).getAttribute("href");

  expect(href("Check a coin")).toBe("/check");
  expect(href("For creators")).toBe("/creator");
  expect(href("How it works")).toBe("/#how-it-works");
  expect(href("What a disown proves")).toBe("/#what-a-disown-proves");
  expect(href("New coins and coin data from CoinGecko")).toBe(
    "https://www.coingecko.com/en/api"
  );
  screen.getByText("Respect the name.");
  expect(container.textContent).not.toContain("Nothing using your name");
});
