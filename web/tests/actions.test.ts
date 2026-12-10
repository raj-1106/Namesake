// @vitest-environment node
import {
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
} from "@solana/kit";
import { MEMO_PROGRAM_ADDRESS } from "@solana-program/memo";
import { afterEach, expect, test, vi } from "vitest";
import * as actionsJson from "../app/actions.json/route";
import * as recordedAction from "../app/api/actions/mint/[mint]/recorded/route";
import * as mintAction from "../app/api/actions/mint/[mint]/route";
import * as namesake from "../app/lib/namesake";

const mode = vi.hoisted(() => ({ sample: true }));
vi.mock("../app/lib/cluster", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../app/lib/cluster")>()),
  get sampleMode() {
    return mode.sample;
  },
}));

const { SAMPLE_MINTS } = namesake;
const UNKNOWN_MINT = "So11111111111111111111111111111111111111112";

afterEach(() => {
  mode.sample = true;
  vi.useRealTimers();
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

async function expectAction(mint: string, disabled = true) {
  const res = await get(mint);
  expect(res.status).toBe(200);
  expectHeaders(res);
  const body = await res.json();
  expect(body).toMatchObject({
    type: "action",
    icon: "https://example.test/blink-icon.svg",
    disabled,
    links: {
      actions: [
        {
          type: "transaction",
          href: `/api/actions/mint/${mint}`,
          label: "Creators: disown this coin",
        },
      ],
    },
  });
  expectNoReassurance(`${body.title} ${body.label} ${body.description}`);
  return body;
}

test.each([
  [
    SAMPLE_MINTS.verified,
    "Namesake: $MIRA Mira Quell",
    "Disowned by @mira_sample (sample)",
    "@mira_sample says this coin is not theirs. We checked that this wallet was posted from that X account. We have not checked the name they gave (Mira Quell). This does not mean the coin is safe. Sample data.",
  ],
  [
    SAMPLE_MINTS.unverified,
    "Namesake: $ODO Odo Varnish",
    "No verified disown (sample)",
    "We have no disown for this coin from a wallet we have confirmed. 1 unverified claim (wallet not confirmed). This does not mean it is safe or endorsed. Sample data.",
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

  const { description } = await expectAction(SAMPLE_MINTS.verified, false);

  expect(description).toContain(
    "Transaction: https://explorer.solana.com/tx/realSig?cluster=devnet"
  );
  expect(description).not.toContain("Sample data.");
  expect(description).toContain("Data from CoinGecko.");
});

test("an unverified claim stays out of the label, title and links", async () => {
  const { data } = await namesake.getMintReport(SAMPLE_MINTS.unverified);
  vi.spyOn(namesake, "getMintReport").mockResolvedValue({
    sample: false,
    data: { ...data, disowns: [{ ...data.disowns[0], signature: "realSig" }] },
  });

  const body = await expectAction(SAMPLE_MINTS.unverified, false);

  expect(body.label).toBe("No verified disown");
  expect(body.title).toBe("Namesake: $ODO Odo Varnish");
  expect(`${body.label} ${body.title}`).not.toMatch(/claim|unverified/i);
  expect(body.description).not.toContain("Transaction:");
});

test("GET passes the visitor IP to the report lookup", async () => {
  const report = vi.spyOn(namesake, "getMintReport");

  await mintAction.GET(
    new Request(`https://example.test/api/actions/mint/${UNKNOWN_MINT}`, {
      headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" },
    }),
    { params: Promise.resolve({ mint: UNKNOWN_MINT }) }
  );

  expect(report).toHaveBeenCalledWith(UNKNOWN_MINT, "203.0.113.7");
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

const ACCOUNT = "8RJvs4BbmW6p2PjFYyFv4aVpHhNVyGPKGCByAfZciLka";
const SIGNATURE = "1".repeat(64);
const MINT = SAMPLE_MINTS.none;

const request = (body: object) =>
  new Request(`https://example.test/api/actions/mint/${MINT}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
const post = (account: string) =>
  mintAction.POST(request({ account }), {
    params: Promise.resolve({ mint: MINT }),
  });
const recorded = (signature = SIGNATURE) =>
  recordedAction.POST(request({ account: ACCOUNT, signature }), {
    params: Promise.resolve({ mint: MINT }),
  });

function mockCheck(data: Partial<namesake.DisownCheck>) {
  mode.sample = false;
  return vi.spyOn(namesake, "checkDisown").mockResolvedValue({
    sample: false,
    data: { shown: true, reason: "ok", disowned: false, ...data },
  });
}

async function expectRefusal(res: Response, status: number, message: RegExp) {
  expect(res.status).toBe(status);
  expectHeaders(res);
  const body = await res.json();
  expect(Object.keys(body)).toEqual(["message"]);
  expect(body.message).toMatch(message);
}

test("POST rejects a bad account", async () => {
  const check = mockCheck({});

  await expectRefusal(await post("nope"), 400, /wallet address/);
  expect(check).not.toHaveBeenCalled();
});

test("POST builds nothing in sample mode", async () => {
  await expectRefusal(await post(ACCOUNT), 403, /sample/i);
});

test.each([
  [{ shown: false, reason: "no_match" as const }, /don't match your profile/],
  [
    { shown: false, reason: "no_profile" as const },
    /https:\/\/example\.test\/creator/,
  ],
  [{ shown: false, reason: "unavailable" as const }, /can't confirm/],
  [{ disowned: true }, /already disowned/],
])("POST refuses %j", async (data, message) => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  mockCheck(data);

  await expectRefusal(await post(ACCOUNT), 403, message);
});

test.each([
  [new namesake.ApiError(429, "rate_limited", "slow down"), 429],
  [new Error("down"), 503],
])("POST answers a failed check (%s) with %i", async (error, status) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockCheck({}).mockRejectedValue(error);

  await expectRefusal(await post(ACCOUNT), status, /again/);
});

test("POST returns the unsigned disown memo transaction", async () => {
  const check = mockCheck({});
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({
      jsonrpc: "2.0",
      id: "1",
      result: {
        context: { slot: 1 },
        value: { blockhash: UNKNOWN_MINT, lastValidBlockHeight: 100 },
      },
    })
  );

  const res = await post(ACCOUNT);

  expect(res.status).toBe(200);
  expectHeaders(res);
  const body = await res.json();
  expect(body).toMatchObject({
    type: "transaction",
    message: `Sign to say this coin is not yours. This records: namesake:disown:${MINT}`,
    links: {
      next: { type: "post", href: `/api/actions/mint/${MINT}/recorded` },
    },
  });
  expect(check).toHaveBeenCalledWith(MINT, ACCOUNT, undefined);
  const { messageBytes, signatures } = getTransactionDecoder().decode(
    getBase64Encoder().encode(body.transaction)
  );
  expect(signatures).toEqual({ [ACCOUNT]: null });
  const message = getCompiledTransactionMessageDecoder().decode(messageBytes);
  if (message.version !== 0) throw new Error("not a version 0 message");
  expect(message.staticAccounts[0]).toBe(ACCOUNT);
  expect(message.instructions).toHaveLength(1);
  const [memo] = message.instructions;
  expect(message.staticAccounts[memo.programAddressIndex]).toBe(
    MEMO_PROGRAM_ADDRESS
  );
  expect(MEMO_PROGRAM_ADDRESS).toMatch(/^Memo4c2p/);
  expect(memo.accountIndices).toEqual([0]);
  expect(new TextDecoder().decode(new Uint8Array(memo.data!))).toBe(
    namesake.disownMemo(MINT)
  );
});

test.each([
  ["an unreachable", /can't reach Namesake/],
  ["another-network", /different Solana network.*Nothing was signed/],
])("POST builds nothing for %s server", async (kind, message) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockCheck({});
  const health = vi.spyOn(namesake, "getHealth");
  if (kind === "an unreachable") health.mockRejectedValue(new Error("down"));
  else health.mockResolvedValue({ cluster: "mainnet-beta" });
  const fetch = vi.spyOn(globalThis, "fetch");

  await expectRefusal(await post(ACCOUNT), 503, message);
  expect(fetch).not.toHaveBeenCalled();
});

test("the callback rejects a bad coin address", async () => {
  mode.sample = false;
  const record = vi.spyOn(namesake, "recordDisown");

  const res = await recordedAction.POST(request({ signature: SIGNATURE }), {
    params: Promise.resolve({ mint: "not-a-mint" }),
  });

  await expectRefusal(res, 400, /coin address/);
  expect(record).not.toHaveBeenCalled();
});

test("the callback never claims a record in sample mode", async () => {
  const record = vi.spyOn(namesake, "recordDisown");

  await expectRefusal(await recorded(), 403, /Nothing was recorded/);
  expect(record).not.toHaveBeenCalled();
});

test("the callback rejects a bad signature", async () => {
  mode.sample = false;

  await expectRefusal(await recorded("nope"), 400, /signature/);
});

async function disownResult(mint = MINT) {
  const { data } = await namesake.getMintReport(SAMPLE_MINTS.unverified);
  return { sample: false, data: { ...data.disowns[0], mint } };
}

const notFound = () =>
  new namesake.ApiError(404, "tx_not_found", "Transaction not found yet");

test("the callback retries, then reports the record", async () => {
  mode.sample = false;
  const record = vi
    .spyOn(namesake, "recordDisown")
    .mockRejectedValueOnce(notFound())
    .mockResolvedValue(await disownResult());
  vi.useFakeTimers();

  const pending = recorded();
  await vi.advanceTimersByTimeAsync(2000);
  const res = await pending;

  expect(record).toHaveBeenCalledTimes(2);
  expect(res.status).toBe(200);
  expectHeaders(res);
  const body = await res.json();
  expect(body).toMatchObject({
    type: "completed",
    icon: "https://example.test/blink-icon.svg",
    title: "Namesake: disown recorded",
    label: "Disown recorded",
  });
  expect(body.description).toContain("back from Solana");
  expect(body.description).toContain("Unverified until we check your wallet");
  expect(body.description).toContain("@odo_sample");
  expect(body.description).toContain(
    `https://explorer.solana.com/tx/${SIGNATURE}?cluster=devnet`
  );
});

test("the callback never claims this coin for another coin's disown", async () => {
  mode.sample = false;
  vi.spyOn(namesake, "recordDisown").mockResolvedValue(
    await disownResult(UNKNOWN_MINT)
  );

  const res = await recorded();

  expect(res.status).toBe(200);
  expectHeaders(res);
  const body = await res.json();
  expect(body).toMatchObject({
    type: "completed",
    title: "Namesake: different coin",
    label: "Different coin recorded",
  });
  expect(body.description).toContain(
    `a disown for a different coin, ${UNKNOWN_MINT}, not for this one`
  );
  expect(body.description).not.toContain("back from Solana");
});

test("the callback admits when it could not record", async () => {
  mode.sample = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  const record = vi
    .spyOn(namesake, "recordDisown")
    .mockRejectedValue(notFound());
  vi.useFakeTimers();

  const pending = recorded();
  await vi.advanceTimersByTimeAsync(6000);
  const body = await (await pending).json();

  expect(record).toHaveBeenCalledTimes(4);
  expect(body).toMatchObject({ type: "completed", label: "Not recorded yet" });
  expect(body.description).toContain("couldn't record it yet");
});

test("the callback passes on a refusal from the API", async () => {
  mode.sample = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(namesake, "recordDisown").mockRejectedValue(
    new namesake.ApiError(422, "not_a_disown", "Transaction is not a disown")
  );

  await expectRefusal(await recorded(), 422, /not a disown/);
});

test("OPTIONS on the callback sends the headers", () => {
  const res = recordedAction.OPTIONS();

  expect(res.status).toBe(204);
  expectHeaders(res);
});
