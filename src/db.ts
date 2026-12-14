import { DatabaseSync } from 'node:sqlite';
import type { TokenEvent } from './listener.ts';
import type { Cluster, Creator, Disown, TokenInfoData } from './types.ts';

export interface EnrichmentRow {
  status: 'ok' | 'not_found' | 'error';
  data: TokenInfoData | null;
  fetchedAt: number;
}

const toCreator = (row: any): Creator => ({
  wallet: row.wallet,
  name: row.name,
  tickers: JSON.parse(row.tickers),
  xHandle: row.x_handle,
  handleVerified: row.handle_verified === 1,
  createdAt: row.created_at,
});

const toDisown = (row: any): Disown => ({
  mint: row.mint,
  wallet: row.wallet,
  signature: row.signature,
  cluster: row.cluster,
  memo: row.memo,
  blockTime: row.block_time,
  creator:
    row.creator_name === null
      ? null
      : { name: row.creator_name, xHandle: row.x_handle, handleVerified: row.handle_verified === 1 },
});

export type Db = ReturnType<typeof openDb>;

export function openDb(path: string) {
  const db = new DatabaseSync(path, { timeout: 5000 });
  // WAL lets verify-handle and the server use the file at once.
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS matches (
      mint TEXT NOT NULL,
      term TEXT NOT NULL,
      event_type TEXT NOT NULL,
      name TEXT,
      symbol TEXT,
      pool TEXT,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (mint, term)
    )
  `);
  const insert = db.prepare(
    `INSERT OR IGNORE INTO matches (mint, term, event_type, name, symbol, pool, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const select = db.prepare('SELECT * FROM matches ORDER BY created_at DESC');

  db.exec(`
    CREATE TABLE IF NOT EXISTS creators (
      wallet TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tickers TEXT NOT NULL, -- JSON
      x_handle TEXT NOT NULL,
      handle_verified INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    -- Backstop: one verified wallet per handle.
    CREATE UNIQUE INDEX IF NOT EXISTS creators_verified_handle ON creators (lower(x_handle)) WHERE handle_verified = 1;
    CREATE TABLE IF NOT EXISTS disowns (
      mint TEXT NOT NULL,
      wallet TEXT NOT NULL,
      signature TEXT NOT NULL UNIQUE,
      memo TEXT NOT NULL,
      block_time INTEGER NOT NULL,
      cluster TEXT NOT NULL,
      PRIMARY KEY (mint, wallet, cluster)
    );
    CREATE TABLE IF NOT EXISTS enrichment (
      mint TEXT PRIMARY KEY,
      status TEXT NOT NULL CHECK (status IN ('ok', 'not_found', 'error')),
      data TEXT,
      fetched_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS used_nonces (
      wallet TEXT NOT NULL,
      nonce TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      PRIMARY KEY (wallet, nonce)
    );
    CREATE TABLE IF NOT EXISTS alert_codes (
      code_hash TEXT PRIMARY KEY,
      wallet TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS alert_chats (
      wallet TEXT NOT NULL,
      chat_id TEXT NOT NULL,
      PRIMARY KEY (wallet, chat_id)
    );
    CREATE TABLE IF NOT EXISTS chain_cursors (
      wallet TEXT PRIMARY KEY,
      last_signature TEXT NOT NULL
    );
  `);

  // Any change must be verified again, or a verified wallet could take on another identity.
  const upsert = db.prepare(
    `INSERT INTO creators (wallet, name, tickers, x_handle, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (wallet) DO UPDATE SET
       handle_verified = CASE WHEN name = excluded.name AND tickers = excluded.tickers AND x_handle = excluded.x_handle
         THEN handle_verified ELSE 0 END,
       name = excluded.name, tickers = excluded.tickers, x_handle = excluded.x_handle, updated_at = excluded.updated_at`,
  );
  const creatorByWallet = db.prepare('SELECT * FROM creators WHERE wallet = ?');
  const verifiedElsewhere = db.prepare(
    'SELECT 1 FROM creators WHERE handle_verified = 1 AND lower(x_handle) = lower(?) AND wallet != ?',
  );
  const allCreators = db.prepare('SELECT * FROM creators ORDER BY created_at');
  const verify = db.prepare('UPDATE creators SET handle_verified = 1 WHERE wallet = ? AND x_handle = ? COLLATE NOCASE AND name = ?');

  const disownSelect = `SELECT d.*, c.name AS creator_name, c.x_handle, c.handle_verified
    FROM disowns d LEFT JOIN creators c ON c.wallet = d.wallet`;
  const disownBySignature = db.prepare(`${disownSelect} WHERE d.signature = ? AND d.cluster = ?`);
  const disownByKey = db.prepare(`${disownSelect} WHERE d.mint = ? AND d.wallet = ? AND d.cluster = ?`);
  const disownsByMint = db.prepare(`${disownSelect} WHERE d.mint = ? AND d.cluster = ? ORDER BY d.block_time DESC`);
  const addDisown = db.prepare(
    `INSERT OR IGNORE INTO disowns (mint, wallet, signature, memo, block_time, cluster) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const cursorOf = db.prepare('SELECT last_signature FROM chain_cursors WHERE wallet = ?');
  const setCursor = db.prepare(
    `INSERT INTO chain_cursors (wallet, last_signature) VALUES (?, ?)
     ON CONFLICT (wallet) DO UPDATE SET last_signature = excluded.last_signature`,
  );

  const matchByMint = db.prepare('SELECT * FROM matches WHERE mint = ? ORDER BY created_at DESC LIMIT 1');
  const termsByMint = db.prepare('SELECT term FROM matches WHERE mint = ?');
  const enrichmentByMint = db.prepare('SELECT * FROM enrichment WHERE mint = ?');
  const putEnrichment = db.prepare(
    'INSERT OR REPLACE INTO enrichment (mint, status, data, fetched_at) VALUES (?, ?, ?, ?)',
  );

  const pruneNonces = db.prepare('DELETE FROM used_nonces WHERE expires_at <= ?');
  const addNonce = db.prepare('INSERT OR IGNORE INTO used_nonces (wallet, nonce, expires_at) VALUES (?, ?, ?)');

  const addCode = db.prepare('INSERT OR REPLACE INTO alert_codes (code_hash, wallet, expires_at) VALUES (?, ?, ?)');
  const dropWalletCodes = db.prepare('DELETE FROM alert_codes WHERE wallet = ?');
  const pruneCodes = db.prepare('DELETE FROM alert_codes WHERE expires_at <= ?');
  const takeCode = db.prepare('DELETE FROM alert_codes WHERE code_hash = ? AND expires_at > ? RETURNING wallet');
  const addChat = db.prepare('INSERT OR IGNORE INTO alert_chats (wallet, chat_id) VALUES (?, ?)');
  const dropChat = db.prepare('DELETE FROM alert_chats WHERE chat_id = ?');
  const dropWalletChats = db.prepare('DELETE FROM alert_chats WHERE wallet = ?');
  const countChats = db.prepare('SELECT COUNT(*) AS n FROM alert_chats WHERE wallet = ?');

  const getCreator = (wallet: string): Creator | null => {
    const row = creatorByWallet.get(wallet);
    return row ? toCreator(row) : null;
  };
  const getDisown = (mint: string, wallet: string, cluster: Cluster): Disown | null => {
    const row = disownByKey.get(mint, wallet, cluster);
    return row ? toDisown(row) : null;
  };

  return {
    /** False if this mint was already saved for this term (e.g. on graduation). */
    saveMatch(term: string, e: TokenEvent): boolean {
      return insert.run(e.mint, term, e.type, e.name, e.symbol, e.pool, e.timestamp).changes === 1;
    },
    listMatches: () => select.all(),
    matchTerms: (mint: string): string[] => termsByMint.all(mint).map((row: any) => row.term),
    getMatchByMint: (mint: string) => matchByMint.get(mint),
    upsertCreator(c: Pick<Creator, 'wallet' | 'name' | 'tickers' | 'xHandle'>, now: number): Creator {
      upsert.run(c.wallet, c.name, JSON.stringify(c.tickers), c.xHandle, now, now);
      return getCreator(c.wallet)!;
    },
    getCreator,
    /** False if this wallet already used the nonce. Expired nonces are dropped first. */
    useNonce(wallet: string, nonce: string, expiresAt: number, now: number): boolean {
      pruneNonces.run(now);
      return addNonce.run(wallet, nonce, expiresAt).changes === 1;
    },
    listCreators: (): Creator[] => allCreators.all().map(toCreator),
    /** Whether a wallet other than this one is already verified for the handle (case is ignored). */
    handleTaken: (wallet: string, handle: string): boolean => verifiedElsewhere.get(handle, wallet) !== undefined,
    /** False if no creator has this wallet with this handle (case and a leading @ are ignored) and exactly this name, or another wallet is verified for the handle. */
    verifyHandle(wallet: string, expectedHandle: string, expectedName: string): boolean {
      try {
        return verify.run(wallet, expectedHandle.replace(/^@+/, ''), expectedName.trim()).changes === 1;
      } catch (e: any) {
        if (/UNIQUE constraint/.test(e?.message)) return false;
        throw e;
      }
    },
    getDisownBySignature(signature: string, cluster: Cluster): Disown | null {
      const row = disownBySignature.get(signature, cluster);
      return row ? toDisown(row) : null;
    },
    /** The first disown per mint, wallet and cluster wins; later ones return it. */
    insertDisown(d: Omit<Disown, 'creator'>): { disown: Disown; created: boolean } {
      const created = addDisown.run(d.mint, d.wallet, d.signature, d.memo, d.blockTime, d.cluster).changes === 1;
      return { disown: getDisown(d.mint, d.wallet, d.cluster)!, created };
    },
    getChainCursor: (wallet: string): string | null => (cursorOf.get(wallet) as any)?.last_signature ?? null,
    setChainCursor(wallet: string, signature: string) {
      setCursor.run(wallet, signature);
    },
    listDisowns: (mint: string, cluster: Cluster): Disown[] => disownsByMint.all(mint, cluster).map(toDisown),
    getDisown,
    getEnrichmentRow(mint: string): EnrichmentRow | null {
      const row: any = enrichmentByMint.get(mint);
      return row
        ? { status: row.status, data: row.data === null ? null : JSON.parse(row.data), fetchedAt: row.fetched_at }
        : null;
    },
    putEnrichmentRow(mint: string, row: EnrichmentRow): void {
      putEnrichment.run(mint, row.status, row.data && JSON.stringify(row.data), row.fetchedAt);
    },
    /** Stores only the hash of a one-time Telegram link code. */
    createAlertCode(codeHash: string, wallet: string, expiresAt: number, now?: number): void {
      if (now !== undefined) pruneCodes.run(now);
      addCode.run(codeHash, wallet, expiresAt);
    },
    /** The wallet the code was made for, or null if unknown, expired or already used. Expired codes are dropped first. */
    consumeAlertCode(codeHash: string, now: number): string | null {
      pruneCodes.run(now);
      const row: any = takeCode.get(codeHash, now);
      return row ? row.wallet : null;
    },
    addAlertChat(wallet: string, chatId: string): void {
      addChat.run(wallet, chatId);
    },
    /** Unlinks this chat from every wallet. */
    removeAlertChat(chatId: string): void {
      dropChat.run(chatId);
    },
    /** Revokes every outstanding link code of this wallet. */
    removeAlertCodesForWallet(wallet: string): void {
      dropWalletCodes.run(wallet);
    },
    /** Returns how many chats were unlinked. */
    removeAlertChatsForWallet: (wallet: string): number => Number(dropWalletChats.run(wallet).changes),
    alertChats(wallets: string[]): { wallet: string; chatId: string }[] {
      if (wallets.length === 0) return [];
      const marks = wallets.map(() => '?').join(',');
      return db
        .prepare(`SELECT wallet, chat_id FROM alert_chats WHERE wallet IN (${marks})`)
        .all(...wallets)
        .map((row: any) => ({ wallet: row.wallet, chatId: row.chat_id }));
    },
    alertChatCount: (wallet: string): number => Number((countChats.get(wallet) as any).n),
    close: () => db.close(),
  };
}
