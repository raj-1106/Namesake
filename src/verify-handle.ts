// Usage: npm run verify-handle -- <wallet> <expectedHandle> <expectedName...>
// Run only after checking by hand that the X account <expectedHandle> posted this wallet address.
import { isAddress } from './base58.ts';
import { openDb } from './db.ts';

const [wallet = '', expectedHandle = '', ...nameParts] = process.argv.slice(2);
const expectedName = nameParts.join(' ').trim();
if (!isAddress(wallet) || !expectedHandle || !expectedName) {
  console.error('Usage: npm run verify-handle -- <wallet> <expectedHandle> <expectedName...>');
  process.exit(1);
}

const db = openDb('namesake.db');
const verified = db.verifyHandle(wallet, expectedHandle, expectedName);
// Read after the update: a verified profile can no longer change, so this is what was verified.
const creator = db.getCreator(wallet);
if (!creator) {
  console.error(`No creator registered for ${wallet}`);
  process.exit(1);
}
console.log(`Stored name: ${creator.name}, handle: @${creator.xHandle}, tickers: ${creator.tickers.join(', ')}`);
if (!verified) {
  console.error(`Not verified: the stored handle and name are not ${expectedHandle} and ${expectedName}`);
  process.exit(1);
}
console.log(`Verified @${creator.xHandle} (${creator.name}) for ${wallet}`);
db.close();
