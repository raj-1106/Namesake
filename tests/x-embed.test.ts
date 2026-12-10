import assert from 'node:assert/strict';
import { test } from 'node:test';
import { containsWallet, fetchTweet, parseEmbed, XEmbedError } from '../src/x-embed.ts';

const WALLET = '2ZBnYyRh3bvWTgcAfy8ekrUpeRwYBzKT8Xp84nSwPvWP';
const URL_ = 'https://x.com/i/status/2130628860802965708';
const html =
  '<blockquote class="twitter-tweet" data-dnt="true"><p lang="pl" dir="ltr">My Namesake wallet: 2ZBnYyRh3bvWTgcAfy8ekrUpeRwYBzKT8Xp84nSwPvWP <br>Building <a href="https://x.com/coingecko_api?ref_src=twsrc%5Etfw">@coingecko_api</a> ... <a href="https://t.co/Dve8XmkONW">https://t.co/Dve8XmkONW</a></p>&mdash; Raj (@LathigraRaj) <a href="https://x.com/LathigraRaj/status/2130628860802965708?ref_src=twsrc%5Etfw">December 9, 2026</a></blockquote>';
const oembed = { url: URL_, author_name: 'Raj', author_url: 'https://x.com/LathigraRaj', html, type: 'rich' };

const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
const kind = (fn: () => Promise<unknown>, expected: string) =>
  assert.rejects(fn, (e: any) => e instanceof XEmbedError && e.kind === expected);

test('reads the author, id and text of the real example', () => {
  const tweet = parseEmbed(oembed);
  assert.equal(tweet.authorHandle, 'LathigraRaj');
  assert.equal(tweet.tweetId, '2130628860802965708');
  assert.equal(tweet.text, `My Namesake wallet: ${WALLET} Building @coingecko_api ... https://t.co/Dve8XmkONW`);
  assert.equal(containsWallet(tweet.text, WALLET), true);
});

test('turns br into a space, strips tags, decodes entities and collapses whitespace', () => {
  const p = '<p>a&amp;b &lt;c&gt; &quot;d&quot; &#39;e&#x27; &#65;&#x42; x&nbsp;y<br>z<br/>\n  w <b>bold</b></p>';
  assert.equal(parseEmbed({ ...oembed, html: p + '<a href="/status/1">x</a>' }).text, `a&b <c> "d" 'e' AB x y z w bold`);
  // A decoded entity is not decoded again.
  assert.equal(parseEmbed({ ...oembed, html: '<p>&amp;lt;</p>/status/1' }).text, '&lt;');
});

test('reads only the first paragraph and the last permalink id', () => {
  const tweet = parseEmbed({ ...oembed, html: `<p>one</p><p>${WALLET}</p><a href="/status/1">a</a><a href="/status/22">b</a>` });
  assert.equal(tweet.text, 'one');
  assert.equal(tweet.tweetId, '22');
});

test('accepts a twitter.com author and rejects other author urls', () => {
  assert.equal(parseEmbed({ ...oembed, author_url: 'https://twitter.com/abc_1/' }).authorHandle, 'abc_1');
  for (const author_url of ['http://x.com/a', 'https://evil.com/a', 'https://x.com/a/b', 'https://x.com/', 'https://x.com/way_too_long_handle']) {
    assert.throws(() => parseEmbed({ ...oembed, author_url }), { kind: 'unavailable' }, author_url);
  }
});

test('malformed shapes are upstream errors', () => {
  for (const bad of [null, 5, {}, { ...oembed, html: 3 }, { ...oembed, author_url: null }]) {
    assert.throws(() => parseEmbed(bad), { kind: 'upstream' });
  }
});

test('fetchTweet asks the oembed endpoint with a user agent and a timeout', async () => {
  let seen: { url: string; init: RequestInit | undefined } | undefined;
  const tweet = await fetchTweet(URL_, (async (url: string, init?: RequestInit) => {
    seen = { url, init };
    return new Response(JSON.stringify(oembed));
  }) as typeof fetch);
  assert.equal(tweet.authorHandle, 'LathigraRaj');
  assert.equal(seen!.url, `https://publish.x.com/oembed?url=${encodeURIComponent(URL_)}&omit_script=1&dnt=true`);
  assert.equal((seen!.init!.headers as any)['user-agent'], 'Namesake/1.0');
  assert.ok(seen!.init!.signal instanceof AbortSignal);
});

test('fetchTweet: 404 and 403 are unavailable, other failures upstream', async () => {
  await kind(() => fetchTweet(URL_, answer(404, {})), 'unavailable');
  await kind(() => fetchTweet(URL_, answer(403, {})), 'unavailable');
  await kind(() => fetchTweet(URL_, answer(500, {})), 'upstream');
  await kind(() => fetchTweet(URL_, answer(429, {})), 'upstream');
  await kind(() => fetchTweet(URL_, (async () => { throw new TypeError('fetch failed'); }) as typeof fetch), 'upstream');
  await kind(() => fetchTweet(URL_, (async () => { throw new DOMException('timed out', 'TimeoutError'); }) as typeof fetch), 'upstream');
  await kind(() => fetchTweet(URL_, (async () => new Response('<html>not json')) as typeof fetch), 'upstream');
  await kind(() => fetchTweet(URL_, answer(200, { author_url: 'https://x.com/a' })), 'upstream');
});

test('fetchTweet: a permalink with another id is unavailable', async () => {
  await kind(() => fetchTweet('https://x.com/i/status/999', answer(200, oembed)), 'unavailable');
});

test('containsWallet matches whole tokens only, case-sensitively', () => {
  assert.equal(containsWallet(`wallet ${WALLET} ok`, WALLET), true);
  assert.equal(containsWallet(WALLET, WALLET), true);
  assert.equal(containsWallet(`${WALLET} at start`, WALLET), true);
  assert.equal(containsWallet(`at end ${WALLET}`, WALLET), true);
  for (const around of ['(%) ', '"%".', '%,', '$%!', '@%:', '#%?']) {
    assert.equal(containsWallet(around.replace('%', WALLET), WALLET), true, around);
  }
  assert.equal(containsWallet(`x${WALLET}`, WALLET), false);
  assert.equal(containsWallet(`${WALLET}x`, WALLET), false);
  assert.equal(containsWallet(`${WALLET}1`, WALLET), false);
  assert.equal(containsWallet(`${WALLET}${WALLET}`, WALLET), false);
  assert.equal(containsWallet(WALLET.toLowerCase(), WALLET), false);
  assert.equal(containsWallet(WALLET.toUpperCase(), WALLET), false);
  assert.equal(containsWallet('nothing here', WALLET), false);
});

const quick = (fn: () => void) => {
  const start = performance.now();
  fn();
  assert.ok(performance.now() - start < 200, `took ${performance.now() - start} ms`);
};

test('an html over 100000 characters, or a body over that, is an upstream error', async () => {
  assert.throws(() => parseEmbed({ ...oembed, html: `<p>a</p>/status/1${' '.repeat(100_000)}` }), { kind: 'upstream' });
  const body = JSON.stringify({ ...oembed, html: `${html}${' '.repeat(100_000)}` });
  await kind(() => fetchTweet(URL_, (async () => new Response(body)) as typeof fetch), 'upstream');
  await kind(() => fetchTweet(URL_, (async () => new Response(' '.repeat(100_001))) as typeof fetch), 'upstream');
  assert.equal((await fetchTweet(URL_, (async () => new Response(JSON.stringify(oembed))) as typeof fetch)).tweetId, '2130628860802965708');
});

test('hostile html within the cap is read in linear time', () => {
  for (const junk of ['<', '<p', '<p>', '<br', '<br ', '<a', '&', '&#', '/status/', '1']) {
    const html = junk.repeat(Math.floor(90_000 / junk.length));
    quick(() => { try { parseEmbed({ ...oembed, html }); } catch { /* unreadable is fine, slow is not */ } });
    quick(() => { try { parseEmbed({ ...oembed, html: `<p>${html}</p>/status/1` }); } catch { /* same */ } });
  }
});

test('containsWallet is fast on a long run of one base58 character', () => {
  quick(() => assert.equal(containsWallet('1'.repeat(100_000), WALLET), false));
  quick(() => assert.equal(containsWallet(WALLET.slice(0, 40).repeat(2500), WALLET), false));
});
