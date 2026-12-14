import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storeDisown } from '../src/api.ts';
import { createChainSync } from '../src/chain-sync.ts';
import { openDb } from '../src/db.ts';
import type { VerifyResult } from '../src/disown.ts';

const MINT = 'C2K27731JhWeypJ8UgiKaf5D7jFn8mHdoVtcvuvJpump';
const WALLET = '8RJvs4BbmW6p2PjFYyFv4aVpHhNVyGPKGCByAfZciLka';
const OTHER = '3eieWDNvDE4qcMyZXQfQXfHnC5q68WzwTGtV2vLeSkVa';
const sig = (n: number) => String(n).padStart(64, '0');
const memo = `[${MINT.length + 16}] namesake:disown:${MINT}`;
const hit = (n: number) => ({ signature: sig(n), err: null, memo });
const plain = (n: number) => ({ signature: sig(n), err: null, memo: null as string | null });
const ok: VerifyResult = { ok: true, mint: MINT, wallet: WALLET, memo: `namesake:disown:${MINT}`, blockTime: 500 };
const rejected: VerifyResult = { ok: false, status: 422, code: 'not_a_disown' };
const unavailable: VerifyResult = { ok: false, status: 503, code: 'rpc_unavailable' };

/** `listed` holds each wallet's signatures newest first; the fake RPC honours limit, before and until. */
function setup(listed: Record<string, any[] | 'fail'>, verdict: (signature: string) => VerifyResult = () => ok, wallets = [WALLET], onRequest = () => {}) {
  const db = openDb(':memory:');
  for (const [i, wallet] of wallets.entries()) {
    db.upsertCreator({ wallet, name: `Creator ${i}`, tickers: ['MIRA'], xHandle: `creator${i}` }, 1 + i);
  }
  const requests: any[] = [];
  const verified: string[] = [];
  const logs: string[] = [];
  const fetchImpl = (async (_url: string, init: any) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    onRequest();
    const [wallet, { limit, before, until }] = body.params;
    const all = listed[wallet] ?? (wallet in listed ? 'fail' : []);
    if (all === 'fail') return new Response('nope', { status: 500 });
    let items: any[] = all;
    if (before) items = items.slice(items.findIndex((s) => s.signature === before) + 1);
    if (until) items = items.slice(0, items.findIndex((s) => s.signature === until));
    return Response.json({ jsonrpc: '2.0', id: 1, result: items.slice(0, limit) });
  }) as unknown as typeof fetch;
  const sync = createChainSync({
    db,
    cluster: 'devnet',
    rpcUrl: 'https://rpc.invalid/?api-key=SECRET',
    verify: async (signature) => {
      verified.push(signature);
      return verdict(signature);
    },
    record: (signature, result) => storeDisown(db, 'devnet', signature, result, 1000),
    now: () => 1000,
    log: (m) => logs.push(m),
    fetchImpl,
  });
  return { db, sync, requests, verified, logs };
}

test('records a new memo signature like a disown submitted through the site', async () => {
  const { db, sync, requests } = setup({ [WALLET]: [hit(2)] });
  await sync.runOnce();
  assert.equal(db.getDisown(MINT, WALLET, 'devnet')?.signature, sig(2));
  assert.deepEqual(requests[0].params, [WALLET, { limit: 1000, commitment: 'finalized' }]);
  assert.equal(sync.lastRunAt(), '1970-01-01T00:16:40.000Z');
});

test('ignores signatures without the memo and failed transactions', async () => {
  const { db, sync, verified } = setup({
    [WALLET]: [
      { signature: sig(4), err: { InstructionError: [0, 'x'] }, memo },
      { signature: sig(3), err: null, memo: '[5] hello' },
      plain(2),
    ],
  });
  await sync.runOnce();
  assert.deepEqual(verified, []);
  assert.equal(db.getDisown(MINT, WALLET, 'devnet'), null);
  assert.equal(db.getChainCursor(WALLET), sig(4)); // nothing to check, so all of it is handled
});

test('a second pass does not verify the same signature again, and the cursor advances', async () => {
  const { db, sync, verified, requests } = setup({ [WALLET]: [hit(3)] });
  await sync.runOnce();
  assert.equal(db.getChainCursor(WALLET), sig(3));
  await sync.runOnce();
  assert.deepEqual(verified, [sig(3)]);
  assert.deepEqual(requests[1].params[1], { limit: 1000, commitment: 'finalized', until: sig(3) });
});

test('an RPC failure leaves the cursor untouched and does not throw', async () => {
  const { db, sync, logs } = setup({ [WALLET]: 'fail' });
  db.setChainCursor(WALLET, sig(5));
  await sync.runOnce();
  assert.equal(db.getChainCursor(WALLET), sig(5));
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes('SECRET') && !logs[0].includes('rpc.invalid'));
});

test('a wallet without a profile is not scanned', async () => {
  const { sync, requests } = setup({ [OTHER]: [hit(2)] });
  await sync.runOnce();
  assert.deepEqual(requests.map((r) => r.params[0]), [WALLET]);
});

test('at the cap of 3 verifies the cursor stays at the last handled signature and the next pass does the rest', async () => {
  const { db, sync, verified } = setup({ [WALLET]: [hit(9), hit(8), hit(7), hit(6), hit(5)] }, () => rejected);
  await sync.runOnce();
  assert.deepEqual(verified, [sig(5), sig(6), sig(7)]);
  assert.equal(db.getChainCursor(WALLET), sig(7));
  await sync.runOnce();
  assert.deepEqual(verified.slice(3), [sig(8), sig(9)]);
  assert.equal(db.getChainCursor(WALLET), sig(9));
});

test('three hostile memos ahead of a real disown cannot keep it from being recorded', async () => {
  const hostile = new Set([sig(2), sig(3), sig(4)]);
  const { db, sync } = setup({ [WALLET]: [hit(5), hit(4), hit(3), hit(2)] }, (s) => (hostile.has(s) ? rejected : ok));
  await sync.runOnce();
  assert.equal(db.getDisown(MINT, WALLET, 'devnet'), null);
  await sync.runOnce();
  assert.equal(db.getDisown(MINT, WALLET, 'devnet')?.signature, sig(5));
});

test('a verify that cannot reach the RPC is not passed over, but earlier signatures are', async () => {
  const { db, sync, verified } = setup({ [WALLET]: [hit(4), hit(3), hit(2)] }, (s) => (s === sig(3) ? unavailable : rejected));
  await sync.runOnce();
  assert.deepEqual(verified, [sig(2), sig(3)]);
  assert.equal(db.getChainCursor(WALLET), sig(2));
});

test('more than 1000 new signatures are read in pages', async () => {
  const all = Array.from({ length: 1001 }, (_, i) => plain(1001 - i));
  all[1000] = hit(1); // the oldest, on the second page
  const { db, sync, requests } = setup({ [WALLET]: all });
  await sync.runOnce();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].params[1].before, sig(2));
  assert.equal(db.getDisown(MINT, WALLET, 'devnet')?.signature, sig(1));
  assert.equal(db.getChainCursor(WALLET), sig(1001));
});

test('every wallet is scanned over several passes although a pass makes at most 30 calls', async () => {
  const wallets = Array.from({ length: 35 }, (_, i) => `W${i}`.padEnd(44, 'x'));
  const { sync, requests } = setup({}, () => ok, wallets);
  const scanned = new Set<string>();
  for (let pass = 0; pass < 2; pass++) {
    requests.length = 0;
    await sync.runOnce();
    assert.ok(requests.length <= 30);
    for (const r of requests) scanned.add(r.params[0]);
  }
  assert.equal(scanned.size, 35);
});

test('stop() keeps a running pass from touching the database', async () => {
  let stop = () => {};
  const { db, sync } = setup({ [WALLET]: [hit(2)] }, () => {
    stop();
    return rejected;
  });
  stop = sync.stop;
  await sync.runOnce();
  assert.equal(db.getChainCursor(WALLET), null);
});

test('a listing cut short by the call cap leaves the cursor alone and the next pass recovers everything', async () => {
  const others = Array.from({ length: 29 }, (_, i) => `W${i}`.padEnd(44, 'x'));
  const all = Array.from({ length: 1001 }, (_, i) => plain(1001 - i));
  all[1000] = hit(1);
  const { db, sync } = setup({ [WALLET]: all }, () => ok, [...others, WALLET]);
  await sync.runOnce(); // 29 calls for the others, then the first page of the big wallet is the 30th
  assert.equal(db.getChainCursor(WALLET), null);
  assert.equal(db.getDisown(MINT, WALLET, 'devnet'), null);
  await sync.runOnce(); // the big wallet goes first
  assert.equal(db.getDisown(MINT, WALLET, 'devnet')?.signature, sig(1));
  assert.equal(db.getChainCursor(WALLET), sig(1001));
});

test('more than 3 full pages are accepted with a logged gap', async () => {
  const all = Array.from({ length: 3001 }, (_, i) => plain(3001 - i));
  const { db, sync, logs, requests } = setup({ [WALLET]: all });
  await sync.runOnce();
  assert.equal(requests.length, 3);
  assert.deepEqual(logs, ['chain sync: wallet history gap']);
  assert.equal(db.getChainCursor(WALLET), sig(3001));
});

test('a signature that fails 5 times in a row is passed over', async () => {
  const { db, sync, verified, logs } = setup({ [WALLET]: [hit(3), hit(2)] }, (s) => (s === sig(2) ? unavailable : rejected));
  for (let pass = 0; pass < 4; pass++) await sync.runOnce();
  assert.equal(db.getChainCursor(WALLET), null);
  await sync.runOnce();
  assert.deepEqual(verified, [sig(2), sig(2), sig(2), sig(2), sig(2), sig(3)]);
  assert.equal(db.getChainCursor(WALLET), sig(3));
  assert.deepEqual(logs, ['chain sync: giving up on a signature that keeps failing']);
});

test('stop() between pages ends the listing', async () => {
  const all = Array.from({ length: 2500 }, (_, i) => plain(2500 - i));
  let stop = () => {};
  const { db, sync, requests } = setup({ [WALLET]: all }, () => ok, [WALLET], () => stop());
  stop = sync.stop;
  await sync.runOnce();
  assert.equal(requests.length, 1);
  assert.equal(db.getChainCursor(WALLET), null);
});
