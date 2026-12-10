// Telegram alerts: a creator links a chat with a one-time code, then gets a message when a new coin uses one of their names.
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from './db.ts';

const POLL_SECONDS = 50;
// A send gets this long, a long poll the poll length plus slack.
const SEND_TIMEOUT_MS = 15_000;
const POLL_TIMEOUT_MS = 65_000;
const SEND_SPACING_MS = 1100;
const MAX_QUEUED = 500;
const BACKOFF_START_MS = 5000;
const BACKOFF_MAX_MS = 60000;
const MAX_FIELD = 60;

const LINKED = 'Linked. You will get a message here when a new coin uses one of your names.';
const BAD_CODE = 'That link has expired or was already used. Open the creator page and make a new one.';
const STOPPED = 'Alerts off.';
const HELP = 'Open the Namesake creator page and press the Telegram link to start alerts. Send /stop to turn them off.';

/** Resolves after ms, or at once when the signal aborts, so no timer outlives stop(). */
export function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
}

/** sha256 hex of a link code. Only the hash is stored. */
export const hashCode = (code: string): string => createHash('sha256').update(code).digest('hex');

/** 12 random base64url characters (72 bits). */
export const newCode = (): string => randomBytes(9).toString('base64url');

export const botLink = (username: string, code: string): string => `https://t.me/${username}?start=${code}`;

// Name, symbol and term come from the chain, so no control characters, no words Telegram would turn into links (URLs, domains, @handles, t.me), and a short length.
const clean = (text: string): string =>
  [
    ...text
      .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '')
      .split(/\s+/)
      .filter((word) => !word.includes('://') && !word.includes('@') && !/^www\./i.test(word) && !/\.\p{L}/u.test(word))
      .join(' ')
      .trim(),
  ]
    .slice(0, MAX_FIELD)
    .join('');

export function alertText(a: { term: string; name: string; symbol: string; site: string; mint: string }): string {
  const symbol = clean(a.symbol);
  const name = clean(a.name) || `${a.mint.slice(0, 4)}...${a.mint.slice(-4)}`;
  return `New coin using "${clean(a.term)}": ${name}${symbol ? ` ($${symbol})` : ''} ${a.site}/mint/${a.mint}`;
}

export interface BotOptions {
  token: string;
  username: string;
  db: Db;
  fetchImpl?: typeof fetch;
  /** Unix seconds, like the rest of the backend. */
  now: () => number;
  log?: (line: string) => void;
  /** Injectable so tests do not wait. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Milliseconds a sendMessage may take before it counts as failed. */
  sendTimeoutMs?: number;
}

export function createBot(o: BotOptions) {
  const { token, db, now, fetchImpl = fetch, log = console.log, sleep = sleepMs, sendTimeoutMs = SEND_TIMEOUT_MS } = o;
  const redact = (text: string) => (token ? text.split(token).join('[token]') : text);
  const say = (line: string) => log(redact(line));
  const reason = (e: unknown) => redact(e instanceof Error ? e.message : String(e));

  let stopped = true;
  const abort = new AbortController();
  let poller: Promise<void> | null = null;
  let draining: Promise<void> | null = null;
  const queue: { chatId: string; text: string }[] = [];

  /** The Bot API reply. A network failure is thrown with the token removed. */
  async function call(method: string, body: object, timeoutMs: number, signal?: AbortSignal): Promise<{ status: number; json: any }> {
    try {
      const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
      });
      return { status: res.status, json: await res.json().catch(() => null) };
    } catch (e) {
      throw new Error(`telegram ${method} failed: ${reason(e)}`);
    }
  }

  /** False if the message was not delivered. A chat that blocked the bot or is gone is unlinked. */
  async function send(chatId: string, text: string): Promise<boolean> {
    try {
      const { status, json } = await call(
        'sendMessage',
        { chat_id: chatId, text, link_preview_options: { is_disabled: true } },
        sendTimeoutMs,
        abort.signal,
      );
      if (status === 200) return true;
      const gone = status === 403 || (status === 400 && /chat not found/i.test(String(json?.description)));
      if (gone) db.removeAlertChat(chatId);
      say(`telegram send failed: HTTP ${status}${gone ? ', chat unlinked' : ''}`);
    } catch (e) {
      say(reason(e));
    }
    return false;
  }

  async function handle(message: any): Promise<void> {
    if (message?.chat?.type !== 'private' || typeof message.text !== 'string') return;
    const chatId = String(message.chat.id);
    const text: string = message.text.trim();
    const start = /^\/start(?:@\w+)?\s+(\S+)$/.exec(text);
    if (start) {
      const wallet = db.consumeAlertCode(hashCode(start[1]), now());
      if (wallet) db.addAlertChat(wallet, chatId);
      await send(chatId, wallet ? LINKED : BAD_CODE);
    } else if (/^\/stop(?:@\w+)?$/.test(text)) {
      db.removeAlertChat(chatId);
      await send(chatId, STOPPED);
    } else {
      await send(chatId, HELP);
    }
  }

  async function poll(): Promise<void> {
    let offset = 0;
    let backoff = BACKOFF_START_MS;
    while (!stopped) {
      try {
        const { status, json } = await call(
          'getUpdates',
          { timeout: POLL_SECONDS, offset, allowed_updates: ['message'] },
          POLL_TIMEOUT_MS,
          abort.signal,
        );
        if (status !== 200 || !Array.isArray(json?.result)) throw new Error(`telegram getUpdates: HTTP ${status}`);
        backoff = BACKOFF_START_MS;
        for (const update of json.result) {
          offset = update.update_id + 1;
          try {
            await handle(update.message);
          } catch (e) {
            say(`telegram update failed: ${reason(e)}`);
          }
        }
      } catch (e) {
        if (stopped) break;
        say(reason(e));
        await sleep(backoff, abort.signal);
        backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
      }
    }
  }

  async function drain(): Promise<void> {
    while (queue.length > 0 && !abort.signal.aborted) {
      const next = queue.shift()!;
      await send(next.chatId, next.text);
      if (queue.length > 0) await sleep(SEND_SPACING_MS, abort.signal);
    }
    draining = null;
  }

  return {
    /** Starts long polling. Never throws; errors are logged and retried with a growing pause. */
    start(): void {
      if (!stopped) return;
      stopped = false;
      poller = poll();
    },
    /** Ends the poll at once and waits for the loops to finish. */
    async stop(): Promise<void> {
      stopped = true;
      abort.abort();
      await Promise.all([poller, draining]);
    },
    /** One message per chat, even if several wallets or terms matched. Sent one at a time, 1.1 s apart. */
    notify(wallets: string[], text: string): void {
      const chats = new Set(db.alertChats(wallets).map((c) => c.chatId));
      for (const chatId of chats) {
        if (queue.length >= MAX_QUEUED) {
          say('telegram queue full, alert dropped');
          continue;
        }
        queue.push({ chatId, text });
      }
      if (!draining && queue.length > 0 && !abort.signal.aborted) draining = drain();
    },
  };
}
