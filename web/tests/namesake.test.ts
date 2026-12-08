import { expect, test } from "vitest";
import {
  disownMemo,
  getMintReport,
  headlineDisown,
  recordDisown,
  SAMPLE_MINTS,
  verdict,
  type Disown,
} from "../app/lib/namesake";

test("verdict covers the three sample mints", async () => {
  const verdictFor = async (mint: string) =>
    verdict((await getMintReport(mint)).data);

  expect(await verdictFor(SAMPLE_MINTS.verified)).toBe("verified_disown");
  expect(await verdictFor(SAMPLE_MINTS.unverified)).toBe("unverified_disown");
  expect(await verdictFor(SAMPLE_MINTS.none)).toBe("no_disown");
});

test("disownMemo names the mint", () => {
  expect(disownMemo("abc")).toBe("namesake:disown:abc");
});

test("a sample disown is recorded as unverified", async () => {
  const { data, sample } = await recordDisown("sig");

  expect(sample).toBe(true);
  expect(data.creator?.handleVerified).toBe(false);
});

test("headlineDisown prefers the newest verified, then the newest", () => {
  const disown = (blockTime: number, handleVerified: boolean) =>
    ({ blockTime, creator: { handleVerified } }) as Disown;
  const oldVerified = disown(1, true);
  const newVerified = disown(2, true);
  const oldUnverified = disown(3, false);
  const newUnverified = disown(4, false);

  expect(headlineDisown([oldUnverified, newUnverified])).toBe(newUnverified);
  expect(headlineDisown([newUnverified, oldVerified, newVerified])).toBe(
    newVerified
  );
  expect(headlineDisown([])).toBeUndefined();
});
