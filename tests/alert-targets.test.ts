import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alertMessages } from '../src/alert-targets.ts';

const event = { mint: 'MINT1234567890abcdef', name: 'Mira Coin', symbol: 'MIRA' };
const owners: Record<string, string[]> = { 'Mira Coin': ['A', 'B'], MIRA: ['B'], other: [] };
const walletsFor = (term: string) => owners[term] ?? [];

test('two wallets sharing a term are both targeted', () => {
  const [message, ...rest] = alertMessages(event, ['Mira Coin'], walletsFor, 'http://web.local');
  assert.deepEqual(message.wallets, ['A', 'B']);
  assert.match(message.text, /"Mira Coin"/);
  assert.equal(rest.length, 0);
});

test('a wallet matching name and ticker is targeted once, for the first term', () => {
  const messages = alertMessages(event, ['Mira Coin', 'MIRA'], walletsFor, 'http://web.local');
  assert.deepEqual(messages.map((m) => m.wallets), [['A', 'B']]);
});

test('wallets already told about the event are skipped', () => {
  const notified = new Set(['A']);
  assert.deepEqual(alertMessages(event, ['Mira Coin'], walletsFor, 'http://web.local', notified).map((m) => m.wallets), [['B']]);
  assert.deepEqual(alertMessages(event, ['MIRA'], walletsFor, 'http://web.local', notified), []);
});

test('no registered creator means no targets, and a missing name falls back to the short mint', () => {
  assert.deepEqual(alertMessages(event, ['other'], walletsFor, 'http://web.local'), []);
  const [message] = alertMessages({ mint: event.mint, name: null, symbol: null }, ['MIRA'], walletsFor, 'http://web.local');
  assert.match(message.text, /MINT\.\.\.cdef/);
});
