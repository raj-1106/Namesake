import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { parseEvent } from '../src/listener.ts';

// Sample message from the CoinGecko OnchainNewToken docs.
const sample = {
  c: 'G4',
  ty: 'launchpad_new',
  n: 'solana',
  ta: '3Qr2PLuK7tQpJ973RB25keVqNVv4iFRPyBq8ms6Cpump',
  tn: 'GIGACAT',
  tsy: 'GIGACAT',
  pa: 'DHjyhGJXGUsfaW2gLmr2c4Tadg9TAkv7wqYsZaicU1nA',
  fpa: null,
  t: 1796616643,
};

test('parses Solana token events and ignores everything else', () => {
  assert.equal(parseEvent(sample)?.mint, sample.ta);
  assert.equal(parseEvent({ ...sample, tn: null })?.name, null);
  assert.equal(parseEvent({ ...sample, n: 'base' }), null);
  assert.equal(parseEvent({ type: 'welcome', sid: 'x' }), null);
  assert.equal(parseEvent({ code: 2000, message: 'Subscription successful for solana' }), null);
});

test('saves a mint once per term', () => {
  const db = openDb(':memory:');
  const event = parseEvent(sample)!;
  assert.equal(db.saveMatch('gigacat', event), true);
  assert.equal(db.saveMatch('gigacat', { ...event, type: 'launchpad_graduated' }), false);
  assert.equal(db.saveMatch('cat', event), true);
  assert.equal(db.listMatches().length, 2);
  db.close();
});
