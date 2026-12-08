import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { listen } from '../src/listener.ts';

class FakeSocket extends EventTarget {
  static all: FakeSocket[] = [];
  closed = false;
  constructor(_url: string) {
    super();
    FakeSocket.all.push(this);
  }
  send() {}
  close() {
    this.closed = true;
  }
  message(body: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(body) }));
  }
  drop() {
    this.dispatchEvent(Object.assign(new Event('close'), { code: 1006 }));
  }
}

// If listen() ever ignored WebSocketImpl, this stops the test from opening a real connection.
globalThis.WebSocket = class {
  constructor() {
    throw new Error('real WebSocket used in a test');
  }
} as unknown as typeof WebSocket;

function setup(t: TestContext) {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'log', () => {});
  FakeSocket.all = [];
  let time = 0;
  let id = 0;
  const timers = new Map<number, { fn: () => void; at: number; every?: number }>();
  const add = (fn: () => void, ms: number, every?: number) => {
    timers.set(++id, { fn, at: time + ms, every });
    return id;
  };
  const stream = listen('test-key', () => {}, {
    WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
    stallMs: 90,
    now: () => time,
    setInterval: (fn, ms) => add(fn, ms, ms),
    clearInterval: (timer) => void timers.delete(timer as number),
    setTimeout: (fn, ms) => add(fn, ms),
  });
  /** Runs every timer that falls due in the next ms. */
  const advance = (ms: number) => {
    for (const end = time + ms; time < end; ) {
      time++;
      for (const [key, timer] of [...timers]) {
        if (timer.at > time || !timers.has(key)) continue;
        if (timer.every) timer.at += timer.every;
        else timers.delete(key);
        timer.fn();
      }
    }
  };
  return { sockets: FakeSocket.all, advance, stream, timers };
}

test('stop() closes the socket and does not reconnect', (t) => {
  const { sockets, advance, stream, timers } = setup(t);
  stream.stop();
  assert.equal(sockets[0].closed, true);
  assert.equal(timers.size, 0);
  sockets[0].drop(); // the 'close' that follows
  advance(60_000);
  assert.equal(sockets.length, 1);
});

test('stop() during the backoff cancels the pending reconnect', (t) => {
  const { sockets, advance, stream } = setup(t);
  sockets[0].drop();
  stream.stop();
  advance(60_000);
  assert.equal(sockets.length, 1);
});

test('reconnects a socket that has been silent for longer than stallMs', (t) => {
  const { sockets, advance } = setup(t);
  advance(90);
  assert.equal(sockets[0].closed, false);
  advance(30); // next check, 120 > 90
  assert.equal(sockets[0].closed, true);
  advance(1000); // backoff
  assert.equal(sockets.length, 2);
  assert.ok((console.error as any).mock.calls.some((c: any) => c.arguments[0] === 'Stream stalled, reconnecting'));
});

test('messages of any kind keep the socket alive', (t) => {
  const { sockets, advance } = setup(t);
  for (let i = 0; i < 10; i++) {
    advance(60);
    sockets[0].message({ type: 'ping' });
  }
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].closed, false);
});

test("a late 'close' from a stalled socket does not reconnect twice", (t) => {
  const { sockets, advance } = setup(t);
  advance(120);
  sockets[0].drop(); // during the backoff
  advance(1000);
  assert.equal(sockets.length, 2);
  sockets[0].drop(); // after the new socket exists
  advance(80);
  assert.equal(sockets.length, 2);
});

test('does not treat a socket waiting to reconnect as stalled, and keeps backing off', (t) => {
  const { sockets, advance } = setup(t);
  sockets[0].drop();
  advance(1000);
  assert.equal(sockets.length, 2);
  sockets[1].drop();
  advance(1999);
  assert.equal(sockets.length, 2);
  advance(1);
  assert.equal(sockets.length, 3);
});

test('status() reports the subscription and the last frame after it, and resets on reconnect', (t) => {
  const { sockets, advance, stream } = setup(t);
  const none = { subscribed: false, lastMessageAt: null };
  assert.deepEqual(stream.status(), none);
  advance(10);
  sockets[0].message({ type: 'welcome' });
  assert.deepEqual(stream.status(), none);
  sockets[0].message({ type: 'confirm_subscription' });
  assert.deepEqual(stream.status(), { subscribed: true, lastMessageAt: null }); // the confirm itself does not count
  advance(10);
  sockets[0].message({ type: 'ping' });
  assert.deepEqual(stream.status(), { subscribed: true, lastMessageAt: 20 });
  sockets[0].drop();
  advance(1000); // backoff
  assert.equal(sockets.length, 2);
  assert.deepEqual(stream.status(), none);
});

test('status() drops the subscription as soon as the socket errors, closes or stalls', (t) => {
  const { sockets, advance, stream } = setup(t);
  sockets[0].message({ type: 'confirm_subscription' });
  sockets[0].dispatchEvent(new Event('error'));
  assert.equal(stream.status().subscribed, false);
  sockets[0].message({ type: 'confirm_subscription' });
  sockets[0].drop();
  assert.equal(stream.status().subscribed, false); // still in the backoff
  advance(1000);
  sockets[1].message({ type: 'confirm_subscription' });
  advance(120); // stalled, no 'close'
  assert.equal(stream.status().subscribed, false);
});
