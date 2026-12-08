import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matches } from '../src/match.ts';

test('matches name and ticker ignoring case, spacing and $', () => {
  assert.ok(matches('John Doe', 'JOHN DOE', 'X'));
  assert.ok(matches('John Doe', 'johndoe', null));
  assert.ok(matches('johndoe', 'Official John Doe Coin', null));
  assert.ok(matches('$JDOE', 'Something', 'jdoe'));
  assert.ok(matches('jdoe', null, '$JDOE'));
});

test('matches lookalike characters', () => {
  assert.ok(matches('elon', 'E1ON', null));
  assert.ok(matches('elon', 'EIon', null)); // capital i
  assert.ok(matches('elon', 'Еlоn', null)); // Cyrillic Е and о
  assert.ok(matches('elon', 'Ｅｌｏｎ', null)); // fullwidth
  assert.ok(matches('elon', 'el​on', null)); // zero-width space
  assert.ok(matches('jose', 'José', null));
  assert.ok(matches('sam', '$AM', null) === false); // leading $ is a ticker mark, not an s
  assert.ok(matches('musk', 'Mu$k', null));
});

test('short terms need a whole word', () => {
  assert.equal(matches('sam', 'Samurai', 'SAMU'), false);
  assert.ok(matches('sam', 'Baby Sam', null));
  assert.ok(matches('johndoe', 'thejohndoecoin', null));
});

test('no match for unrelated, partial or empty input', () => {
  assert.equal(matches('John Doe', 'John', 'DOE'), false);
  assert.equal(matches('John Doe', null, null), false);
  assert.equal(matches('$', '$', '$'), false);
  assert.equal(matches('', 'anything', 'ANY'), false);
});
