import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.ts';

const SCRIPT = fileURLToPath(new URL('../src/verify-handle.ts', import.meta.url));
const WALLET = '8xdg7kaeBhYKMadPWgoubmTe9DHBPi2ML2cuhpeJYfF';

test('verify-handle verifies only the expected handle and name', () => {
  // The script opens ./namesake.db, so it only ever runs in a throwaway directory.
  const cwd = mkdtempSync(join(tmpdir(), 'namesake-verify-'));
  const db = openDb(join(cwd, 'namesake.db'));
  db.upsertCreator({ wallet: WALLET, name: 'Mira Quell', tickers: ['MIRA', 'MQ'], xHandle: 'mira' }, 10);
  const run = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, WALLET, ...args], { cwd, encoding: 'utf8' });

  for (const args of [['mira'], ['mira', 'Someone', 'Else'], ['other', 'Mira', 'Quell']]) {
    assert.equal(run(...args).status, 1, args.join(' '));
    assert.equal(db.getCreator(WALLET)?.handleVerified, false, args.join(' '));
  }

  const ok = run('@MIRA', 'Mira', 'Quell');
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /Mira Quell.*@mira.*MIRA, MQ/);
  assert.equal(db.getCreator(WALLET)?.handleVerified, true);
  db.close();
});
