import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../src/db.ts';

test('uses WAL for a file database and waits for another writer to finish', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'namesake-db-')), 'test.db');
  const db = openDb(path);
  const raw = new DatabaseSync(path);
  assert.equal(raw.prepare('PRAGMA journal_mode').get()?.journal_mode, 'wal');
  raw.close();

  // A separate process, because a blocked write would stop this one from ever committing.
  const holder = spawn(process.execPath, [
    '-e',
    `const { DatabaseSync } = require('node:sqlite');
     const db = new DatabaseSync(process.argv[1]);
     db.exec('BEGIN IMMEDIATE');
     process.stdout.write('locked');
     setTimeout(() => db.exec('COMMIT'), 300);`,
    path,
  ]);
  const exited = once(holder, 'exit');
  await once(holder.stdout, 'data');
  assert.equal(db.saveMatch('mira', { type: 'dex_new', mint: 'mint-a', name: 'Mira', symbol: 'MIRA', pool: null, timestamp: 5 }), true);
  assert.equal((await exited)[0], 0);
  db.close();
});

const profile = { wallet: 'wallet-a', name: 'Mira Quell', tickers: ['MIRA'], xHandle: 'mira' };
const disown = {
  mint: 'mint-a',
  wallet: 'wallet-a',
  signature: 'sig-1',
  memo: 'namesake:disown:mint-a',
  blockTime: 100,
  cluster: 'devnet' as const,
};

test('upserts creators, keeping createdAt and resetting verification on any change', () => {
  const db = openDb(':memory:');
  assert.equal(db.getCreator('wallet-a'), null);
  assert.deepEqual(db.upsertCreator(profile, 10), { ...profile, handleVerified: false, createdAt: 10 });
  assert.equal(db.verifyHandle('wallet-a', 'mira', profile.name), true);
  assert.equal(db.verifyHandle('nobody', 'mira', profile.name), false);

  const same = db.upsertCreator(profile, 20);
  assert.deepEqual(same, { ...profile, handleVerified: true, createdAt: 10 });

  for (const change of [{ tickers: ['MQ'] }, { name: 'Someone Else' }, { xHandle: 'other' }]) {
    db.upsertCreator(profile, 30);
    db.verifyHandle('wallet-a', 'mira', profile.name);
    assert.equal(db.upsertCreator({ ...profile, ...change }, 40).handleVerified, false, JSON.stringify(change));
  }
  assert.equal(db.listCreators().length, 1);
  db.close();
});

test('verifies only the handle that was checked, ignoring case and a leading @', () => {
  const db = openDb(':memory:');
  db.upsertCreator(profile, 10);
  for (const wrong of ['other', 'mir', 'mira_', '', '@', 'm%']) {
    assert.equal(db.verifyHandle('wallet-a', wrong, profile.name), false, wrong);
  }
  assert.equal(db.getCreator('wallet-a')?.handleVerified, false);
  assert.equal(db.verifyHandle('wallet-a', '@MIRA', profile.name), true);
  assert.equal(db.getCreator('wallet-a')?.handleVerified, true);
  db.close();
});

test('verifies only when the name is exactly the one that was checked', () => {
  const db = openDb(':memory:');
  db.upsertCreator(profile, 10);
  for (const wrong of ['Someone Else', 'mira quell', 'Mira  Quell', 'Mira', '']) {
    assert.equal(db.verifyHandle('wallet-a', 'mira', wrong), false, wrong);
  }
  assert.equal(db.getCreator('wallet-a')?.handleVerified, false);
  assert.equal(db.verifyHandle('wallet-a', 'mira', '  Mira Quell '), true);
  db.close();
});

test('stores one disown per mint, wallet and cluster, joined with its creator', () => {
  const db = openDb(':memory:');
  const first = db.insertDisown(disown);
  assert.equal(first.created, true);
  assert.deepEqual(first.disown, { ...disown, creator: null });

  const repeat = db.insertDisown({ ...disown, signature: 'sig-2' });
  assert.equal(repeat.created, false);
  assert.equal(repeat.disown.signature, 'sig-1');

  db.upsertCreator(profile, 10);
  db.insertDisown({ ...disown, wallet: 'wallet-b', signature: 'sig-3', blockTime: 200 });
  db.insertDisown({ ...disown, cluster: 'mainnet-beta', signature: 'sig-4' });

  const list = db.listDisowns('mint-a', 'devnet');
  assert.deepEqual(list.map((d) => d.signature), ['sig-3', 'sig-1']);
  assert.equal(list[0].creator, null);
  assert.deepEqual(list[1].creator, { name: 'Mira Quell', xHandle: 'mira', handleVerified: false });
  assert.equal(db.getDisown('mint-a', 'wallet-a', 'mainnet-beta')?.signature, 'sig-4');
  assert.equal(db.getDisown('mint-a', 'nobody', 'devnet'), null);
  assert.equal(db.getDisownBySignature('sig-1', 'devnet')?.mint, 'mint-a');
  assert.equal(db.getDisownBySignature('sig-2', 'devnet'), null);
  assert.equal(db.getDisownBySignature('sig-4', 'devnet'), null); // stored for the other cluster
  db.close();
});

test('finds a match by mint and round-trips enrichment rows', () => {
  const db = openDb(':memory:');
  assert.equal(db.getMatchByMint('mint-a'), undefined);
  db.saveMatch('mira', { type: 'dex_new', mint: 'mint-a', name: 'Mira', symbol: 'MIRA', pool: null, timestamp: 5 });
  assert.equal(db.getMatchByMint('mint-a')?.name, 'Mira');

  assert.equal(db.getEnrichmentRow('mint-a'), null);
  db.putEnrichmentRow('mint-a', { status: 'not_found', data: null, fetchedAt: 1 });
  assert.deepEqual(db.getEnrichmentRow('mint-a'), { status: 'not_found', data: null, fetchedAt: 1 });
  const data = {
    liquidityUsd: null,
    buyers24h: null,
    buys24h: null,
    sells24h: null,
    devSells7d: null,
    devSoldUsd7d: null,
    devLastSellTx: null,
    devLastSellAt: null,
    devSellsAtLeast: false,
    developerAddress: 'dev',
    developerHoldingPct: 0.5,
    twitterHandle: null,
    launchpad: null,
    fetchedAt: 2,
    name: 'Mira',
    symbol: 'MIRA',
  };
  db.putEnrichmentRow('mint-a', { status: 'ok', data, fetchedAt: 2 });
  assert.deepEqual(db.getEnrichmentRow('mint-a'), { status: 'ok', data, fetchedAt: 2 });
  db.close();
});

test('alert codes are single use and expire', () => {
  const db = openDb(':memory:');
  db.createAlertCode('h1', 'w1', 200);
  db.createAlertCode('h2', 'w2', 100);
  assert.equal(db.consumeAlertCode('h2', 100), null); // expired exactly at expires_at
  assert.equal(db.consumeAlertCode('h1', 150), 'w1');
  assert.equal(db.consumeAlertCode('h1', 150), null); // already used
  assert.equal(db.consumeAlertCode('nope', 150), null);
  db.close();
});

test('consuming a code purges expired ones', () => {
  const raw = openDb(':memory:');
  raw.createAlertCode('old', 'w1', 10);
  raw.createAlertCode('new', 'w1', 500);
  assert.equal(raw.consumeAlertCode('new', 100), 'w1');
  // purged on the previous call, so even a clock that went back cannot revive it
  assert.equal(raw.consumeAlertCode('old', 0), null);
  raw.close();
});

test('alert chats add, list, count and remove', () => {
  const db = openDb(':memory:');
  db.addAlertChat('w1', 'c1');
  db.addAlertChat('w1', 'c1'); // idempotent
  db.addAlertChat('w1', 'c2');
  db.addAlertChat('w2', 'c1');
  assert.equal(db.alertChatCount('w1'), 2);
  assert.deepEqual(db.alertChats(['w1', 'w2']).sort((a, b) => (a.wallet + a.chatId).localeCompare(b.wallet + b.chatId)), [
    { wallet: 'w1', chatId: 'c1' },
    { wallet: 'w1', chatId: 'c2' },
    { wallet: 'w2', chatId: 'c1' },
  ]);
  assert.deepEqual(db.alertChats([]), []);
  db.removeAlertChat('c1');
  assert.deepEqual(db.alertChats(['w1', 'w2']), [{ wallet: 'w1', chatId: 'c2' }]);
  assert.equal(db.removeAlertChatsForWallet('w1'), 1);
  assert.equal(db.removeAlertChatsForWallet('w1'), 0);
  assert.equal(db.alertChatCount('w1'), 0);
  db.close();
});

test('removeAlertCodesForWallet drops only that wallet\'s codes', () => {
  const raw = openDb(':memory:');
  raw.createAlertCode('a', 'w1', 500);
  raw.createAlertCode('b', 'w2', 500);
  raw.removeAlertCodesForWallet('w1');
  assert.equal(raw.consumeAlertCode('a', 100), null);
  assert.equal(raw.consumeAlertCode('b', 100), 'w2');
  raw.close();
});

test('creating a code purges expired ones', () => {
  const raw = openDb(':memory:');
  raw.createAlertCode('old', 'w1', 10);
  raw.createAlertCode('new', 'w1', 500, 100);
  assert.equal(raw.consumeAlertCode('old', 0), null); // gone, though the clock went back
  raw.close();
});

test('one verified wallet per handle, ignoring case', () => {
  const db = openDb(':memory:');
  db.upsertCreator(profile, 10);
  db.upsertCreator({ ...profile, wallet: 'wallet-b', xHandle: 'MIRA' }, 10);
  assert.equal(db.handleTaken('wallet-b', 'MIRA'), false);
  assert.equal(db.verifyHandle('wallet-a', 'mira', profile.name), true);
  assert.equal(db.handleTaken('wallet-b', 'MIRA'), true);
  assert.equal(db.handleTaken('wallet-a', 'mira'), false);
  assert.equal(db.verifyHandle('wallet-b', 'MIRA', profile.name), false); // the index refuses, nothing is thrown
  assert.equal(db.getCreator('wallet-b')?.handleVerified, false);
  db.close();
});

test('the verified-handle index can be added to a database that has one verified row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'namesake-'));
  const path = join(dir, 'old.db');
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE creators (wallet TEXT PRIMARY KEY, name TEXT NOT NULL, tickers TEXT NOT NULL,
    x_handle TEXT NOT NULL, handle_verified INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    INSERT INTO creators VALUES ('w1', 'N', '[]', 'Mira', 1, 1, 1), ('w2', 'N', '[]', 'mira', 0, 1, 1)`);
  old.close();
  const db = openDb(path);
  assert.equal(db.getCreator('w1')?.handleVerified, true);
  assert.equal(db.verifyHandle('w2', 'mira', 'N'), false);
  db.close();
});
