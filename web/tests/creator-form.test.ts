import { expect, test } from "vitest";
import { parseHandle, parseTickers } from "../app/lib/creator-form";

test("parseHandle strips @ and applies the handle rule", () => {
  expect(parseHandle(" @mira_sample ")).toBe("mira_sample");
  expect(parseHandle("not a handle")).toBeNull();
  expect(parseHandle("a".repeat(16))).toBeNull();
});

test("parseTickers strips $ and empties, and enforces limits", () => {
  expect(parseTickers("MQUELL, $MIRA, ,")).toEqual(["MQUELL", "MIRA"]);
  expect(parseTickers("")).toEqual([]);
  expect(parseTickers("A".repeat(17))).toBeNull();
  expect(parseTickers(Array(11).fill("A").join(","))).toBeNull();
});
