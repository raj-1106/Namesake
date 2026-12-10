import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWatchList } from '../src/watch.ts';

const creator = {
  wallet: 'wallet-a',
  name: 'Mira Quell',
  tickers: ['MIRA', 'miraquell'],
  xHandle: 'mira',
  handleVerified: false,
  createdAt: 1,
};

test('combines argv and creator terms, deduped by normalized form', () => {
  const watch = createWatchList(['mira', 'MIRA']);
  assert.deepEqual(watch.terms(), ['mira']);
  watch.setCreator(creator);
  assert.deepEqual(watch.terms(), ['mira', 'Mira Quell']);
  watch.setCreator({ ...creator, wallet: 'wallet-b', name: 'Odo', tickers: [] });
  assert.deepEqual(watch.terms(), ['mira', 'Mira Quell', 'Odo']);
});

test("replaces a wallet's terms on update", () => {
  const watch = createWatchList([]);
  watch.setCreator(creator);
  watch.setCreator({ ...creator, name: 'New Name', tickers: ['NN'], xHandle: 'nn_real' });
  assert.deepEqual(watch.terms(), ['New Name', 'NN', 'nn_real']);
});

test('normalizes terms when they are set, not each time they are read', (t) => {
  const watch = createWatchList(['mira']);
  watch.setCreator(creator);
  const spy = t.mock.method(String.prototype, 'normalize');
  assert.deepEqual(watch.terms(), ['mira', 'Mira Quell']);
  assert.deepEqual(watch.terms(), ['mira', 'Mira Quell']);
  assert.equal(spy.mock.callCount(), 0);
});

test("watches each creator's X handle unless it is too short", () => {
  const watch = createWatchList([]);
  watch.setCreator({ ...creator, tickers: [], xHandle: 'quellm' });
  watch.setCreator({ ...creator, wallet: 'wallet-b', name: 'Odo', tickers: [], xHandle: 'q' });
  assert.deepEqual(watch.terms(), ['Mira Quell', 'quellm', 'Odo']);
});

test('matches a token X handle against creator handles, ignoring case and @', () => {
  const watch = createWatchList(['mira_q']);
  assert.deepEqual(watch.handleMatches('mira_q'), []); // argv terms are not handles
  watch.setCreator({ ...creator, xHandle: 'Mira_Q' });
  watch.setCreator({ ...creator, wallet: 'wallet-b', xHandle: 'mira_q' });
  assert.deepEqual(watch.handleMatches('@MIRA_q'), ['Mira_Q', 'mira_q']);
  assert.deepEqual(watch.handleMatches('miraq'), []); // exact, no lookalike folding
  assert.deepEqual(watch.handleMatches(''), []);
  watch.setCreator({ ...creator, xHandle: 'other' });
  assert.deepEqual(watch.handleMatches('mira_q'), ['mira_q']);
});

test('walletsFor returns every wallet with the term, normalized', () => {
  const watch = createWatchList(['fixed']);
  watch.setCreator(creator);
  watch.setCreator({ ...creator, wallet: 'wallet-b', name: 'Odo', tickers: ['$MIRA'], xHandle: '@odo_x' });
  assert.deepEqual(watch.walletsFor('mira').sort(), ['wallet-a', 'wallet-b']);
  assert.deepEqual(watch.walletsFor('@ODO_x'), ['wallet-b']);
  assert.deepEqual(watch.walletsFor('fixed'), []);
  assert.deepEqual(watch.walletsFor('unknown'), []);
});
