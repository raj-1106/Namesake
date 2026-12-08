import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MEMO_PROGRAM_IDS, parseDisownTx, rpcUrlFor, verifyDisown } from '../src/disown.ts';

const MINT = 'C2K27731JhWeypJ8UgiKaf5D7jFn8mHdoVtcvuvJpump';
const WALLET = '8xdg7kaeBhYKMadPWgoubmTe9DHBPi2ML2cuhpeJYfF';
const MEMO = `namesake:disown:${MINT}`;
const SYSTEM = '11111111111111111111111111111111';

function encodeBase58(text: string): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = BigInt('0x' + Buffer.from(text).toString('hex'));
  let out = '';
  for (; n > 0n; n /= 58n) out = alphabet[Number(n % 58n)] + out;
  return out;
}

const memoIx = (text: string, programId: string = MEMO_PROGRAM_IDS[0]) => ({ programId, parsed: text });

const tx = (instructions: unknown[] = [memoIx(MEMO)]) => ({
  blockTime: 1796600000 as number | null,
  meta: { err: null as unknown, innerInstructions: [] as unknown[] },
  transaction: { message: { accountKeys: [{ pubkey: WALLET, signer: true }], instructions } },
});

const accepted = { ok: true, mint: MINT, wallet: WALLET, memo: MEMO, blockTime: 1796600000 };
const notADisown = { ok: false, status: 422, code: 'not_a_disown' };

test('accepts a disown memo from each memo program, alongside other instructions', () => {
  assert.deepEqual(MEMO_PROGRAM_IDS, [
    'Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH',
    'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
    'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
  ]);
  for (const id of MEMO_PROGRAM_IDS) {
    assert.deepEqual(parseDisownTx(tx([{ programId: SYSTEM, parsed: { type: 'transfer' } }, memoIx(MEMO, id)])), accepted);
  }
});

test('falls back to base58 instruction data when the memo is not parsed', () => {
  assert.deepEqual(parseDisownTx(tx([{ programId: MEMO_PROGRAM_IDS[0], data: encodeBase58(MEMO), accounts: [] }])), accepted);
});

test('rejects anything that is not a successful, signed, top-level disown', () => {
  assert.deepEqual(parseDisownTx(null), { ok: false, status: 404, code: 'tx_not_found' });

  const failed = tx();
  failed.meta.err = { InstructionError: [0, 'Custom'] };
  assert.deepEqual(parseDisownTx(failed), notADisown);

  for (const instructions of [
    [],
    [memoIx(MEMO, SYSTEM)],
    [memoIx(`namesake:claim:${MINT}`)],
    [memoIx('namesake:disown:not-a-mint')],
    [memoIx(`${MEMO} `)],
    [{ programId: MEMO_PROGRAM_IDS[0], data: '0OIl' }],
  ]) {
    assert.deepEqual(parseDisownTx(tx(instructions)), notADisown, JSON.stringify(instructions));
  }

  const inner = tx([]);
  inner.meta.innerInstructions = [{ index: 0, instructions: [memoIx(MEMO)] }];
  assert.deepEqual(parseDisownTx(inner), notADisown);

  const unsigned = tx();
  unsigned.transaction.message.accountKeys[0].signer = false;
  assert.deepEqual(parseDisownTx(unsigned), notADisown);
});

test('rejects a malformed transaction without throwing', () => {
  const message = tx().transaction.message;
  for (const transaction of [
    undefined,
    null,
    {},
    { message: null },
    { message: {} },
    { message: { ...message, instructions: undefined } },
    { message: { ...message, instructions: {} } },
    { message: { ...message, instructions: [null] } },
    { message: { ...message, accountKeys: undefined } },
    { message: { ...message, accountKeys: [] } },
    { message: { ...message, accountKeys: [{ signer: true }] } },
  ]) {
    assert.deepEqual(parseDisownTx({ meta: { err: null }, transaction }), notADisown, JSON.stringify(transaction));
  }
});

test('passes a null blockTime through', () => {
  const result = tx();
  result.blockTime = null;
  assert.deepEqual(parseDisownTx(result), { ...accepted, blockTime: null });
});

test('picks the RPC URL for the cluster unless overridden', () => {
  assert.equal(rpcUrlFor('devnet'), 'https://api.devnet.solana.com');
  assert.equal(rpcUrlFor('mainnet-beta', ''), 'https://api.mainnet-beta.solana.com');
  assert.equal(rpcUrlFor('devnet', 'http://rpc.local'), 'http://rpc.local');
});

test('asks the RPC for the transaction', async () => {
  const calls: [string, RequestInit][] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return Response.json({ jsonrpc: '2.0', id: 1, result: tx() });
  }) as unknown as typeof fetch;

  assert.deepEqual(await verifyDisown('sig', { rpcUrl: 'http://rpc.local', fetchImpl }), accepted);
  assert.equal(calls[0][0], 'http://rpc.local');
  assert.equal(calls[0][1].method, 'POST');
  assert.equal(
    calls[0][1].body,
    '{"jsonrpc":"2.0","id":1,"method":"getTransaction","params":["sig",{"encoding":"jsonParsed","maxSupportedTransactionVersion":1,"commitment":"confirmed"}]}',
  );
});

test('reports RPC failures as rpc_unavailable', async () => {
  const failures: (() => Promise<Response>)[] = [
    async () => new Response('slow down', { status: 429 }),
    async () => new Response('down', { status: 503 }),
    async () => Response.json({ jsonrpc: '2.0', id: 1, error: { code: -32005, message: 'unhealthy' } }),
    async () => new Response('<html>'),
    async () => {
      throw new TypeError('fetch failed');
    },
  ];
  for (const failure of failures) {
    assert.deepEqual(await verifyDisown('sig', { rpcUrl: 'http://rpc.local', fetchImpl: failure as typeof fetch }), {
      ok: false,
      status: 503,
      code: 'rpc_unavailable',
    });
  }
});
