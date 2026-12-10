import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { alertText, botLink, createBot, hashCode, newCode } from '../src/telegram.ts';

const TOKEN = '123456:SECRET-token_abc';

interface Sent {
  method: string;
  body: any;
}

/** A scripted Bot API. getUpdates hands out queued batches, then waits until aborted. */
function setup(opts: { sendStatus?: (chatId: string) => { status: number; description?: string }; hangFirstSend?: boolean } = {}) {
  let hang = opts.hangFirstSend ?? false;
  const db = openDb(':memory:');
  const sent: Sent[] = [];
  const logs: string[] = [];
  const sleeps: number[] = [];
  const batches: any[][] = [];
  const urls: string[] = [];
  let pollFailures = 0;
  let polls = 0;
  const fetchImpl = (async (url: string, init: any) => {
    urls.push(url);
    const method = url.split('/').pop()!;
    const body = JSON.parse(init.body);
    sent.push({ method, body });
    if (method === 'getUpdates') {
      polls++;
      if (pollFailures > 0) {
        pollFailures--;
        throw new Error(`connect failed for ${url}`);
      }
      const batch = batches.shift();
      if (batch) return Response.json({ ok: true, result: batch });
      return new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    if (hang) {
      hang = false;
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    }
    const r = opts.sendStatus?.(String(body.chat_id)) ?? { status: 200 };
    return Response.json({ ok: r.status === 200, description: r.description }, { status: r.status });
  }) as unknown as typeof fetch;
  const bot = createBot({
    token: TOKEN,
    username: 'namesake_bot',
    db,
    fetchImpl,
    sendTimeoutMs: 20,
    now: () => 1000,
    log: (line) => logs.push(line),
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  const texts = () => sent.filter((s) => s.method === 'sendMessage').map((s) => [String(s.body.chat_id), s.body.text]);
  const settle = async (until: () => boolean) => {
    for (let i = 0; i < 200 && !until(); i++) await new Promise((r) => setImmediate(r));
    assert.ok(until(), 'condition not reached');
  };
  return {
    db, bot, sent, logs, sleeps, batches, urls, texts, settle, polls: () => polls,
    failPolls: (n: number) => (pollFailures = n),
  };
}

const msg = (id: number, chat: number, text: string, type = 'private') => ({
  update_id: id,
  message: { chat: { id: chat, type }, text },
});

test('helpers', () => {
  assert.match(newCode(), /^[A-Za-z0-9_-]{12}$/);
  assert.notEqual(newCode(), newCode());
  assert.equal(hashCode('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(botLink('namesake_bot', 'abc'), 'https://t.me/namesake_bot?start=abc');
  assert.equal(
    alertText({ term: 'Mira', name: 'Mira Coin', symbol: 'MIRA', site: 'https://x.io', mint: 'M1' }),
    'New coin using "Mira": Mira Coin ($MIRA) https://x.io/mint/M1',
  );
  assert.equal(
    alertText({ term: 'Mira', name: 'Mira Coin', symbol: '', site: 'https://x.io', mint: 'M1' }),
    'New coin using "Mira": Mira Coin https://x.io/mint/M1',
  );
  const nasty = alertText({ term: 'a\nb', name: 'x\u0000‮y'.padEnd(100, 'z'), symbol: 'S', site: 's', mint: 'm' });
  assert.ok(!/[\u0000-\u001f‮]/.test(nasty.replace('\n', '')) && !nasty.includes('\n'));
  assert.ok(nasty.includes(`"ab": xy${'z'.repeat(58)} ($S)`));
});

test('a valid /start code links the chat, once', async () => {
  const t = setup();
  t.db.createAlertCode(hashCode('code1'), 'w1', 2000);
  t.batches.push([msg(1, 77, '/start code1'), msg(2, 78, '/start code1')]);
  t.bot.start();
  await t.settle(() => t.texts().length === 2);
  await t.bot.stop();
  assert.deepEqual(t.texts(), [
    ['77', 'Linked. You will get a message here when a new coin uses one of your names.'],
    ['78', 'That link has expired or was already used. Open the creator page and make a new one.'],
  ]);
  assert.deepEqual(t.db.alertChats(['w1']), [{ wallet: 'w1', chatId: '77' }]);
  // the next poll continues after the last update
  assert.equal(t.sent.filter((s) => s.method === 'getUpdates').at(-1)!.body.offset, 3);
  assert.equal(t.sent[0].body.timeout, 50);
});

test('bad and expired codes store nothing', async () => {
  const t = setup();
  t.db.createAlertCode(hashCode('old'), 'w1', 1000); // expires exactly now
  t.batches.push([msg(1, 5, '/start old'), msg(2, 5, '/start nope'), msg(3, 5, '/start'), msg(4, 5, 'hello')]);
  t.bot.start();
  await t.settle(() => t.texts().length === 4);
  await t.bot.stop();
  const replies = t.texts().map((x) => x[1]);
  assert.equal(replies[0], replies[1]);
  assert.match(replies[0], /expired or was already used/);
  assert.match(replies[2], /Namesake/); // help
  assert.equal(replies[3], replies[2]);
  assert.deepEqual(t.db.alertChats(['w1']), []);
});

test('ignores group chats, and /stop unlinks', async () => {
  const t = setup();
  t.db.addAlertChat('w1', '9');
  t.db.addAlertChat('w2', '9');
  t.batches.push([msg(1, 9, '/stop', 'group'), msg(2, 9, '/stop')]);
  t.bot.start();
  await t.settle(() => t.texts().length === 1);
  await t.bot.stop();
  assert.deepEqual(t.texts(), [['9', 'Alerts off.']]);
  assert.deepEqual(t.db.alertChats(['w1', 'w2']), []);
});

test('a 403 or chat-not-found on send unlinks the chat', async () => {
  const t = setup({
    sendStatus: (chat) =>
      chat === '1' ? { status: 403, description: 'Forbidden: bot was blocked' } : chat === '2'
        ? { status: 400, description: 'Bad Request: chat not found' }
        : chat === '3' ? { status: 400, description: 'Bad Request: message is too long' } : { status: 200 },
  });
  for (const c of ['1', '2', '3', '4']) t.db.addAlertChat('w', c);
  t.bot.notify(['w'], 'hi');
  await t.settle(() => t.texts().length === 4);
  await t.bot.stop();
  assert.deepEqual(t.db.alertChats(['w']).map((c) => c.chatId).sort(), ['3', '4']);
});

test('notify sends one message per chat, spaced 1.1 s apart', async () => {
  const t = setup();
  t.db.addAlertChat('w1', 'c1');
  t.db.addAlertChat('w2', 'c1');
  t.db.addAlertChat('w2', 'c2');
  t.db.addAlertChat('w3', 'c3');
  t.bot.notify(['w1', 'w2'], 'hello');
  t.bot.notify([], 'nobody');
  await t.settle(() => t.texts().length === 2);
  await t.bot.stop();
  assert.deepEqual(t.texts().map((x) => x[0]).sort(), ['c1', 'c2']);
  assert.deepEqual(t.sleeps, [1100]);
});

test('the queue holds 500 messages and drops the rest', async () => {
  const t = setup();
  for (let i = 0; i < 600; i++) t.db.addAlertChat('w', `c${i}`);
  t.bot.notify(['w'], 'x');
  await t.settle(() => t.texts().length >= 500);
  await t.bot.stop();
  // the first send starts at once, so it left the queue before the cap was checked
  assert.ok(t.texts().length <= 500);
  assert.equal(t.logs.filter((l) => l.includes('queue full')).length, 100);
});

test('the token never reaches a log line or an error', async () => {
  const t = setup();
  t.failPolls(1);
  t.db.addAlertChat('w', '1');
  t.bot.start();
  await t.settle(() => t.logs.length > 0 && t.polls() >= 2);
  await t.bot.stop();
  assert.ok(t.logs.length > 0);
  assert.ok(t.logs.every((l) => !l.includes(TOKEN) && !l.includes('SECRET')));
  assert.ok(t.logs.some((l) => l.includes('connect failed')));
  assert.deepEqual(t.sleeps, [5000]); // backed off once
  assert.ok(t.urls.every((u) => u === `https://api.telegram.org/bot${TOKEN}/${u.split('/').pop()}`));
});

test('stop() ends a poll that is waiting on Telegram', async () => {
  const t = setup();
  t.bot.start();
  await t.settle(() => t.polls() === 1);
  await t.bot.stop(); // would hang if the pending getUpdates were not aborted
  assert.equal(t.polls(), 1);
  assert.deepEqual(t.logs, []);
});

test('alertText falls back to the short mint for an empty name and drops URL-looking tokens', () => {
  const mint = 'MINT1234567890abcdef';
  assert.equal(
    alertText({ term: 'Mira', name: '\u0000\u200b', symbol: '', site: 'https://x.io', mint }),
    `New coin using "Mira": MINT...cdef https://x.io/mint/${mint}`,
  );
  const text = alertText({ term: 'see http://evil.io now', name: 'Pay www.evil.io today', symbol: 'a://b', site: 'https://x.io', mint: 'M1' });
  assert.equal(text, 'New coin using "see now": Pay today https://x.io/mint/M1');
});

test('alertText drops domains, handles and t.me links but keeps a decimal number', () => {
  const t = (name: string) => alertText({ term: 'T', name, symbol: '', site: 'https://x.io', mint: 'MINT1234567890abcdef' });
  assert.equal(t('PEPE airdrop at pepe-claim.io'), 'New coin using "T": PEPE airdrop at https://x.io/mint/MINT1234567890abcdef');
  assert.equal(t('hi @scammer'), 'New coin using "T": hi https://x.io/mint/MINT1234567890abcdef');
  assert.equal(t('join t.me/x'), 'New coin using "T": join https://x.io/mint/MINT1234567890abcdef');
  assert.equal(t('visit a.b/c'), 'New coin using "T": visit https://x.io/mint/MINT1234567890abcdef');
  assert.equal(t('Bonk 2.0'), 'New coin using "T": Bonk 2.0 https://x.io/mint/MINT1234567890abcdef');
  assert.equal(t('claim-pepe.xyz'), 'New coin using "T": MINT...cdef https://x.io/mint/MINT1234567890abcdef');
});

test('sendMessage disables link previews', async () => {
  const t = setup();
  t.db.addAlertChat('w1', 'c1');
  t.bot.notify(['w1'], 'hello');
  await t.settle(() => t.texts().length === 1);
  await t.bot.stop();
  const msg = t.sent.find((s) => s.method === 'sendMessage')!;
  assert.deepEqual(msg.body.link_preview_options, { is_disabled: true });
});

test('a stalled sendMessage times out, keeps the chat linked, and the next message still sends', async () => {
  const t = setup({ hangFirstSend: true });
  t.db.addAlertChat('w1', 'c1');
  t.db.addAlertChat('w2', 'c2');
  t.bot.notify(['w1'], 'first');
  t.bot.notify(['w2'], 'second');
  await new Promise((r) => setTimeout(r, 60)); // past the 20 ms send timeout
  await t.settle(() => t.logs.length > 0 && t.sent.filter((s) => s.method === 'sendMessage').length === 2);
  assert.equal(t.sent.filter((s) => s.method === 'sendMessage')[1].body.text, 'second');
  assert.equal(t.db.alertChatCount('w1'), 1);
  assert.ok(t.logs.some((l) => l.includes('aborted')));
  assert.ok(t.logs.every((l) => !l.includes(TOKEN)));
  await t.bot.stop();
});
