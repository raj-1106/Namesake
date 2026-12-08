import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeBase58, isAddress, isSignature } from '../src/base58.ts';

test('decodes base58, keeping leading zero bytes', () => {
  assert.deepEqual(decodeBase58('2'), new Uint8Array([1]));
  assert.deepEqual(decodeBase58('5Q'), new Uint8Array([255]));
  assert.deepEqual(decodeBase58('115Q'), new Uint8Array([0, 0, 255]));
  assert.deepEqual(decodeBase58('1'.repeat(32)), new Uint8Array(32));
});

test('rejects characters outside the alphabet and oversized input', () => {
  for (const bad of ['0', 'O', 'I', 'l', 'ab c', 'a+b']) assert.equal(decodeBase58(bad), null);
  assert.equal(decodeBase58('2'.repeat(91)), null);
});

test('checks address and signature byte lengths', () => {
  assert.equal(isAddress('C2K27731JhWeypJ8UgiKaf5D7jFn8mHdoVtcvuvJpump'), true);
  assert.equal(isAddress('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'), true);
  assert.equal(isAddress('1'.repeat(31)), false);
  assert.equal(isAddress('1'.repeat(33)), false);
  assert.equal(isAddress(''), false);
  assert.equal(isSignature('1'.repeat(64)), true);
  assert.equal(isSignature('1'.repeat(63)), false);
  assert.equal(isSignature('C2K27731JhWeypJ8UgiKaf5D7jFn8mHdoVtcvuvJpump'), false);
});
