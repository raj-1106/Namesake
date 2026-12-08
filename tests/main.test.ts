import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../src/main.ts', import.meta.url));
// Ends the process where the stream would connect, so nothing leaves the machine and no server keeps running.
const NO_STREAM = 'data:text/javascript,globalThis.WebSocket = class { constructor() { process.exit(0) } }';
const PER_MIN = [
  'COINGECKO_CALLS_PER_MIN',
  'COINGECKO_PUBLIC_CALLS_PER_MIN',
  'RPC_CALLS_PER_MIN',
  'PUBLIC_LOOKUPS_PER_IP_PER_MIN',
];

// main.ts opens ./namesake.db, so it only ever runs in a throwaway directory.
const cwd = mkdtempSync(join(tmpdir(), 'namesake-main-'));
after(() => rmSync(cwd, { recursive: true, force: true }));
const run = (env: Record<string, string>) =>
  spawnSync(process.execPath, ['--import', NO_STREAM, SCRIPT], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, COINGECKO_API_KEY: 'test', SOLANA_CLUSTER: '', TRUST_PROXY_HOPS: '', ...env },
    timeout: 10_000,
  });

test('startup rejects a per-minute limit that is not a whole number of 1 or more', () => {
  for (const name of PER_MIN) {
    for (const value of ['abc', '0', '-1', '1.5']) {
      const result = run({ [name]: value });
      assert.equal(result.status, 1, `${name}=${value}`);
      assert.match(result.stderr, new RegExp(`${name} must be an integer of 1 or more`));
    }
  }
});

test('startup accepts unset and positive per-minute limits', () => {
  for (const value of ['', '1']) {
    const result = run(Object.fromEntries(PER_MIN.map((name) => [name, value])));
    assert.equal(result.status, 0, result.stderr);
  }
});
