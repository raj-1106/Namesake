// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import * as actionsJson from "../app/actions.json/route";
import * as mintAction from "../app/api/actions/mint/[mint]/route";
import * as namesake from "../app/lib/namesake";

const { SAMPLE_MINTS } = namesake;
const UNKNOWN_MINT = "So11111111111111111111111111111111111111112";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const get = (mint: string) =>
  mintAction.GET(new Request(`https://example.test/api/actions/mint/${mint}`), {
    params: Promise.resolve({ mint }),
  });

function expectHeaders(res: Response) {
  expect(Object.fromEntries(res.headers)).toMatchObject({
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
    "access-control-allow-headers":
      "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
    "access-control-expose-headers": "X-Action-Version, X-Blockchain-Ids",
    "x-action-version": "2.4",
    "x-blockchain-ids": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  });
}

// "safe" and "endorsed" may only appear negated.
function expectNoReassurance(text: string) {
  const rest = text
    .replace("does not mean the coin is safe", "")
    .replace("does not mean it is safe or endorsed", "");
  expect(rest).not.toMatch(/safe|endorse/i);
}

async function expectAction(mint: string) {
  const res = await get(mint);
  expect(res.status).toBe(200);
  expectHeaders(res);
  const body = await res.json();
  expect(body).toMatchObject({
    type: "action",
    icon: "https://example.test/blink-icon.svg",
    disabled: true,
  });
  expect(body).not.toHaveProperty("links");
  expectNoReassurance(`${body.title} ${body.label} ${body.description}`);
  return body;
}

test.each([
  [
    SAMPLE_MINTS.verified,
    "Namesake: $MIRA Mira Quell",
    "Disowned by Mira Quell (sample)",
    "Mira Quell (@mira_sample) says this coin is not theirs. Their wallet is linked to their X account, checked by hand. This does not mean the coin is safe. Sample data.",
  ],
  [
    SAMPLE_MINTS.unverified,
    "Namesake: $ODO Odo Varnish",
    "Unverified disown claim (sample)",
    "A wallet says this coin is not Odo Varnish's. Not confirmed, so treat it as a claim. Sample data.",
  ],
  [
    SAMPLE_MINTS.none,
    "Namesake: $QUELL Quell Club",
    "No disown recorded (sample)",
    "No one has disowned this coin on Namesake. That does not mean it is safe or endorsed. Sample data.",
  ],
  [
    UNKNOWN_MINT,
    "Namesake: Unnamed coin",
    "Not checked (sample)",
    "We haven't checked this coin. This demo only knows made-up sample coins. Sample data.",
  ],
])("GET describes %s", async (mint, title, label, description) => {
  expect(await expectAction(mint)).toMatchObject({ title, label, description });
});

test("a real disown signature is linked", async () => {
  const { data } = await namesake.getMintReport(SAMPLE_MINTS.verified);
  vi.spyOn(namesake, "getMintReport").mockResolvedValue({
    sample: false,
    data: { ...data, disowns: [{ ...data.disowns[0], signature: "realSig" }] },
  });

  const { description } = await expectAction(SAMPLE_MINTS.verified);

  expect(description).toContain(
    "Transaction: https://explorer.solana.com/tx/realSig?cluster=devnet"
  );
  expect(description).not.toContain("Sample data.");
  expect(description).toContain("Data from CoinGecko.");
});

test.each([
  ["https://namesake.example//", "https://namesake.example/blink-icon.svg"],
  ["", "https://example.test/blink-icon.svg"],
])("icon base with NEXT_PUBLIC_SITE_URL=%j", async (siteUrl, icon) => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", siteUrl);

  const res = await get(SAMPLE_MINTS.none);

  expect(await res.json()).toMatchObject({ icon });
});

test.each([
  ["not-a-mint", 400, "That is not a Solana coin address."],
  [UNKNOWN_MINT, 502, "Couldn't check this coin right now."],
])("GET %s fails with %i", async (mint, status, message) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const report = vi
    .spyOn(namesake, "getMintReport")
    .mockRejectedValue(new Error("down"));

  const res = await get(mint);

  expect(res.status).toBe(status);
  expectHeaders(res);
  expect(await res.json()).toEqual({ message });
  expect(report).toHaveBeenCalledTimes(status === 400 ? 0 : 1);
});

test("OPTIONS on the mint action sends the headers", () => {
  const res = mintAction.OPTIONS();

  expect(res.status).toBe(204);
  expectHeaders(res);
});

test("actions.json serves the rules and headers", async () => {
  const res = actionsJson.GET();

  expect(res.status).toBe(200);
  expectHeaders(res);
  expect(await res.json()).toEqual({
    rules: [
      { pathPattern: "/mint/*", apiPath: "/api/actions/mint/*" },
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ],
  });
  const options = actionsJson.OPTIONS();
  expect(options.status).toBe(204);
  expectHeaders(options);
});
