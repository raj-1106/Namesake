import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { createServer } from '../src/api.ts';
import { openDb } from '../src/db.ts';
import type { VerifyResult } from '../src/disown.ts';
import { createEnricher } from '../src/enrich.ts';

const signature = (last: string) => '1'.repeat(63) + last;
const notFound: VerifyResult = { ok: false, status: 404, code: 'tx_not_found' };

async function setup(t: TestContext, rpcCallsPerMin: number) {
  const state = { time: 1000, calls: 0, result: notFound as VerifyResult };
  const db = openDb(':memory:');
  const now = () => state.time;
  const server = createServer({
    db,
    enricher: createEnricher({
      db,
      fetchInfo: async () => ({ status: 'not_found' }),
      fetchPools: async () => ({ status: 'not_found' }),
      fetchTrades: async () => ({ status: 'not_found' }),
      now,
      callsPerMin: 1,
    }),
    verifyDisown: async () => {
      state.calls++;
      return state.result;
    },
    cluster: 'devnet',
    webOrigin: 'http://web.local',
    onCreatorChange: () => {},
    now,
    rpcCallsPerMin,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
    db.close();
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/disowns`;
  const post = async (sig: string) => {
    const res = await fetch(url, { method: 'POST', body: JSON.stringify({ signature: sig }) });
    const body = (await res.json()) as any;
    return [res.status, body.error?.code ?? body.signature];
  };
  return { state, db, post };
}

test('answers 503 without calling the RPC once the budget is spent', async (t) => {
  const { state, post } = await setup(t, 2);
  await post(signature('2'));
  await post(signature('3'));
  assert.deepEqual(await post(signature('4')), [503, 'rpc_unavailable']);
  assert.equal(state.calls, 2);

  state.time += 30; // refills one call
  assert.deepEqual(await post(signature('4')), [404, 'tx_not_found']);
  assert.equal(state.calls, 3);
});

test('remembers tx_not_found per signature for 5 seconds', async (t) => {
  const { state, post } = await setup(t, 60);
  assert.deepEqual(await post(signature('2')), [404, 'tx_not_found']);
  state.time += 4;
  assert.deepEqual(await post(signature('2')), [404, 'tx_not_found']);
  assert.equal(state.calls, 1);
  await post(signature('3')); // another signature is looked up
  assert.equal(state.calls, 2);

  state.time += 1;
  await post(signature('2'));
  assert.equal(state.calls, 3);
});

test('does not remember RPC failures', async (t) => {
  const { state, post } = await setup(t, 60);
  state.result = { ok: false, status: 503, code: 'rpc_unavailable' };
  await post(signature('2'));
  await post(signature('2'));
  assert.equal(state.calls, 2);
});

test('does not return a disown stored for another cluster', async (t) => {
  const { state, db, post } = await setup(t, 60);
  const sig = signature('2');
  db.insertDisown({ mint: 'm', wallet: 'w', signature: sig, memo: 'x', blockTime: 1, cluster: 'mainnet-beta' });
  assert.deepEqual(await post(sig), [404, 'tx_not_found']);
  assert.equal(state.calls, 1);
});
