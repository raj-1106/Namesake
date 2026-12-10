import assert from 'node:assert/strict';
import crypto, { createPublicKey, verify } from 'node:crypto';
import { once } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { createServer } from '../src/api.ts';
import { decodeBase58 } from '../src/base58.ts';
import { openDb } from '../src/db.ts';
import { createEnricher } from '../src/enrich.ts';
import { buildAlertMessage, buildProfileMessage, verifyAlert, verifyProfileSignature } from '../src/profile-auth.ts';
import { createSigner, encodeBase58 } from './sign.ts';

const profile = { name: 'Mira Quell', tickers: ['MQUELL', '$MIRA'], xHandle: '@mira_q' };

async function setup(t: TestContext, limits: { profilePutsPerMin?: number; trustProxyHops?: number } = { profilePutsPerMin: 1000 }) {
  const state = { time: 1000 };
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
    verifyDisown: async () => ({ ok: false, status: 404, code: 'tx_not_found' }),
    cluster: 'devnet',
    webOrigin: 'http://web.local',
    onCreatorChange: () => {},
    now,
    rpcCallsPerMin: 1,
    ...limits,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const put = async (wallet: string, body: unknown, forwardedFor?: string) => {
    const res = await fetch(`${base}/api/creators/${wallet}`, {
      method: 'PUT',
      body: JSON.stringify(body),
      headers: forwardedFor === undefined ? {} : { 'x-forwarded-for': forwardedFor },
    });
    const json = (await res.json()) as any;
    return [res.status, json.error?.code ?? json.name];
  };
  return { state, db, put };
}

test('builds the message of the shared test vector', () => {
  const message = buildProfileMessage({
    site: 'http://localhost:3000',
    cluster: 'devnet',
    wallet: 'So11111111111111111111111111111111111111112',
    name: 'Mira Quell',
    tickers: ['MQUELL', '$MIRA'],
    xHandle: '@mira_q',
    nonce: 'abcdefghijklmnop',
    issuedAt: 1796600000,
  });
  assert.equal(
    message,
    'Namesake profile\nsite: http://localhost:3000\ncluster: devnet\nwallet: So11111111111111111111111111111111111111112\nname: Mira Quell\ntickers: MQUELL,$MIRA\nx: @mira_q\nnonce: abcdefghijklmnop\nissued: 1796600000',
  );
});

test('the test base58 encoder round-trips, including leading zeros', () => {
  for (const bytes of [new Uint8Array(32), new Uint8Array([0, 0, 1, 255]), new Uint8Array(64).fill(255)]) {
    assert.deepEqual(decodeBase58(encodeBase58(bytes)), bytes);
  }
});

test('accepts a profile signed by its wallet, over the fields as sent', async (t) => {
  const { put } = await setup(t);
  const signer = createSigner();
  const untrimmed = { ...profile, name: '  Mira Quell ' };
  assert.deepEqual(await put(signer.wallet, signer.profileBody(untrimmed, 1000)), [200, 'Mira Quell']);
});

test('rejects fields changed after signing and signatures from another wallet', async (t) => {
  const { db, put } = await setup(t);
  const signer = createSigner();
  const body = signer.profileBody(profile, 1000);
  for (const tampered of [
    { ...body, name: 'Other Name' },
    { ...body, name: 'Mira Quell ' },
    { ...body, tickers: ['MQUELL'] },
    { ...body, xHandle: 'mira_q' },
    { ...body, nonce: 'abcdefghijklmnop' },
    { ...body, issuedAt: 1001 },
    createSigner().profileBody(profile, 1000),
  ]) {
    assert.deepEqual(await put(signer.wallet, tampered), [401, 'bad_signature']);
  }
  assert.equal(db.getCreator(signer.wallet), null);
  // A rejected request does not use up the nonce.
  assert.deepEqual(await put(signer.wallet, body), [200, 'Mira Quell']);
});

test('rejects a signature made for another site or cluster', async (t) => {
  const { db, put } = await setup(t);
  const signer = createSigner();
  for (const deployment of [
    { site: 'http://other.local', cluster: 'devnet' },
    { site: 'http://web.local', cluster: 'mainnet-beta' },
  ]) {
    const body = signer.profileBody(profile, 1000, undefined, deployment);
    assert.deepEqual(await put(signer.wallet, body), [401, 'bad_signature'], JSON.stringify(deployment));
  }
  assert.equal(db.getCreator(signer.wallet), null);
});

test('rejects messages more than 300 seconds old or ahead', async (t) => {
  const { put } = await setup(t);
  const signer = createSigner();
  for (const issuedAt of [1000 - 301, 1000 + 301]) {
    assert.deepEqual(await put(signer.wallet, signer.profileBody(profile, issuedAt)), [401, 'stale_message']);
  }
  for (const issuedAt of [1000 - 300, 1000 + 300]) {
    assert.deepEqual(await put(signer.wallet, signer.profileBody(profile, issuedAt)), [200, 'Mira Quell']);
  }
});

test('accepts a nonce once per wallet and forgets it after it expires', async (t) => {
  const { state, db, put } = await setup(t);
  const signer = createSigner();
  const nonce = 'abcdefghijklmnop';
  const body = signer.profileBody(profile, 1000, nonce);
  assert.equal((await put(signer.wallet, body))[0], 200);
  assert.deepEqual(await put(signer.wallet, body), [409, 'nonce_used']);
  assert.deepEqual(await put(signer.wallet, signer.profileBody(profile, 1001, nonce)), [409, 'nonce_used']);

  const other = createSigner();
  assert.equal((await put(other.wallet, other.profileBody(profile, 1000, nonce)))[0], 200);

  state.time = 1600; // the first rows expire at 1000 + 600
  assert.equal((await put(signer.wallet, signer.profileBody(profile, 1600, nonce)))[0], 200);
  assert.equal(db.useNonce(other.wallet, nonce, 2200, 1600), true); // pruned by that insert
});

test('checks the nonce before the verified lock', async (t) => {
  const { db, put } = await setup(t);
  const signer = createSigner();
  const body = signer.profileBody(profile, 1000);
  await put(signer.wallet, body);
  db.verifyHandle(signer.wallet, 'mira_q', 'Mira Quell');
  assert.deepEqual(await put(signer.wallet, body), [409, 'nonce_used']);
  assert.deepEqual(await put(signer.wallet, signer.profileBody(profile, 1000)), [409, 'creator_locked']);
});

test('rejects missing or malformed signing fields', async (t) => {
  const { put } = await setup(t);
  const signer = createSigner();
  const body = signer.profileBody(profile, 1000);
  for (const invalid of [
    profile,
    { ...body, nonce: undefined },
    { ...body, nonce: 'a'.repeat(15) },
    { ...body, nonce: 'a'.repeat(65) },
    { ...body, nonce: 'abcdefgh-jklmnop' },
    { ...body, nonce: 1234567890123456 },
    { ...body, issuedAt: undefined },
    { ...body, issuedAt: '1000' },
    { ...body, issuedAt: 1000.5 },
    { ...body, signature: undefined },
    { ...body, signature: 'abc' },
    { ...body, signature: 5 },
  ]) {
    assert.deepEqual(await put(signer.wallet, invalid), [400, 'invalid_body'], JSON.stringify(invalid));
  }
});

test('answers bad_signature, not 500, when the crypto library throws', async (t) => {
  const { put } = await setup(t);
  const signer = createSigner();
  const body = signer.profileBody(profile, 1000);
  // Node 24 does not throw for an invalid curve point, so the throw is stubbed.
  for (const method of ['createPublicKey', 'verify'] as const) {
    const stub = t.mock.method(crypto, method, () => {
      throw new Error('invalid point');
    });
    syncBuiltinESMExports();
    try {
      assert.deepEqual(await put(signer.wallet, body), [401, 'bad_signature'], method);
    } finally {
      stub.mock.restore();
      syncBuiltinESMExports();
    }
  }
});

// R = the identity point and S = 0: valid for a small-order key without any private key.
const forged = Buffer.alloc(64);
forged[0] = 1;

const acceptedByNode = (key: Uint8Array, message: string) => {
  const x = Buffer.from(key).toString('base64url');
  const publicKey = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
  return verify(null, Buffer.from(message), publicKey, forged);
};

test('rejects a forged signature for the all-zero wallet', async (t) => {
  const { db, put } = await setup(t);
  const wallet = '1'.repeat(32);
  const fields = { site: 'http://web.local', cluster: 'devnet' as const, wallet, ...profile, issuedAt: 1000 };
  let nonce = '';
  for (let i = 0; i < 200; i++) {
    nonce = String(i).padStart(16, 'f');
    if (acceptedByNode(new Uint8Array(32), buildProfileMessage({ ...fields, nonce }))) break;
  }
  if (!acceptedByNode(new Uint8Array(32), buildProfileMessage({ ...fields, nonce }))) {
    return t.skip('this Node rejects the forgery itself');
  }
  const body = { ...profile, nonce, issuedAt: 1000, signature: encodeBase58(forged) };
  assert.deepEqual(await put(wallet, body), [401, 'bad_signature']);
  assert.equal(db.getCreator(wallet), null);
});

test('rejects every encoding of a small-order public key', () => {
  for (const y of [
    '00'.repeat(32),
    `01${'00'.repeat(31)}`,
    `ec${'ff'.repeat(30)}7f`,
    `ed${'ff'.repeat(30)}7f`,
    `ee${'ff'.repeat(30)}7f`,
    '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
    'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
  ]) {
    for (const signBit of [0, 0x80]) {
      const key = Buffer.from(y, 'hex');
      key[31] |= signBit;
      for (let i = 0; i < 64; i++) {
        assert.equal(verifyProfileSignature(encodeBase58(key), `m${i}`, encodeBase58(forged)), false, key.toString('hex'));
      }
    }
  }
});

test('limits profile changes to 10 a minute per address', async (t) => {
  const { state, put } = await setup(t, {});
  const signer = createSigner();
  const change = () => put(signer.wallet, signer.profileBody(profile, state.time));
  for (let i = 0; i < 10; i++) assert.equal((await change())[0], 200);
  assert.deepEqual(await change(), [429, 'rate_limited']);
  state.time += 6; // refills one
  assert.equal((await change())[0], 200);
  assert.deepEqual(await change(), [429, 'rate_limited']);
});

// An invalid wallet is answered right after the rate limit, so 400 means allowed and 429 means limited.
async function limited(t: TestContext, trustProxyHops?: number) {
  const { put } = await setup(t, { profilePutsPerMin: 1, trustProxyHops });
  return async (forwardedFor?: string) => (await put('nope', {}, forwardedFor))[0];
}

test('ignores X-Forwarded-For unless a proxy is trusted', async (t) => {
  for (const hops of [undefined, 0]) {
    const status = await limited(t, hops);
    assert.equal(await status('203.0.113.1'), 400);
    assert.equal(await status('203.0.113.2'), 429);
  }
});

test('with one trusted proxy, limits by the last X-Forwarded-For entry', async (t) => {
  const status = await limited(t, 1);
  assert.equal(await status('203.0.113.1'), 400);
  assert.equal(await status('203.0.113.2'), 400);
  assert.equal(await status('203.0.113.1'), 429);
  assert.equal(await status('198.51.100.7, 203.0.113.1'), 429); // spoofed left entries
  assert.equal(await status('198.51.100.8,  203.0.113.2 '), 429);
});

test('with two trusted proxies, takes the second entry from the right or the socket address', async (t) => {
  const status = await limited(t, 2);
  assert.equal(await status('203.0.113.1, 10.0.0.1'), 400);
  assert.equal(await status('198.51.100.7, 203.0.113.1, 10.0.0.2'), 429);
  assert.equal(await status(), 400); // no header: the socket address
  assert.equal(await status('203.0.113.9'), 429); // too few entries: the socket address
});

test('forgets the least recently used address when 1000 are being limited', async (t) => {
  const status = await limited(t, 1);
  const address = (i: number) => `10.0.${i >> 8}.${i & 255}`;
  for (let i = 0; i < 1000; i++) assert.equal(await status(address(i)), 400);
  assert.equal(await status(address(0)), 429);
  assert.equal(await status(address(1000)), 400); // evicts address 1, as address 0 was just used
  assert.equal(await status(address(0)), 429);
  assert.equal(await status(address(1)), 400);
});

test('alert message golden string', () => {
  assert.equal(
    buildAlertMessage({ site: 'http://web.local', cluster: 'devnet', wallet: 'W', action: 'link', nonce: 'n1', issuedAt: 1000 }),
    'Namesake alerts\nsite: http://web.local\ncluster: devnet\nwallet: W\naction: link\nnonce: n1\nissued: 1000',
  );
});

test('alert signatures verify, and never cross with profile signatures', async () => {
  const { generateKeyPairSync, sign } = await import('node:crypto');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const wallet = encodeBase58(Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url'));
  const sig = (m: string) => encodeBase58(sign(null, Buffer.from(m), privateKey));
  const fields = { site: 'http://web.local', cluster: 'devnet' as const, wallet, nonce: 'n1', issuedAt: 1000 };
  const link = { ...fields, action: 'link' as const };
  const alertSig = sig(buildAlertMessage(link));
  assert.equal(verifyAlert(link, alertSig, 1000), 'ok');
  assert.equal(verifyAlert({ ...link, action: 'unlink' }, alertSig, 1000), 'bad_signature');
  assert.equal(verifyAlert(link, encodeBase58(new Uint8Array(64).fill(7)), 1000), 'bad_signature');
  assert.equal(verifyAlert(link, alertSig, 1000 + 301), 'stale');
  assert.equal(verifyAlert(link, alertSig, 1000 - 301), 'stale');
  assert.equal(verifyAlert(link, alertSig, 1300), 'ok');
  const profileMsg = buildProfileMessage({ ...fields, name: 'x', tickers: [], xHandle: 'y' });
  assert.equal(verifyAlert(link, sig(profileMsg), 1000), 'bad_signature');
  assert.equal(verifyProfileSignature(wallet, profileMsg, alertSig), false);
  assert.equal(verifyProfileSignature(wallet, buildAlertMessage(link), alertSig), true); // sanity: same key, own message
  assert.equal(verifyProfileSignature(wallet, profileMsg, sig(buildAlertMessage(link))), false);
});
