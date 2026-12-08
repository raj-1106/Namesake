import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trimOrigin } from '../src/api.ts';

test('strips trailing slashes from the web origin', () => {
  assert.equal(trimOrigin('http://web.local/'), 'http://web.local');
  assert.equal(trimOrigin('http://web.local//'), 'http://web.local');
  assert.equal(trimOrigin('http://web.local'), 'http://web.local');
});
