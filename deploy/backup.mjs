// Writes a consistent copy of the live database next to it. Usage: node backup.mjs [db path]
import { DatabaseSync } from 'node:sqlite';

const source = process.argv[2] ?? '/data/namesake.db';
const target = source.replace(/\.db$/, `-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new DatabaseSync(source, { readOnly: true, timeout: 5000 });
db.prepare('VACUUM INTO ?').run(target);
db.close();
console.log(target);
