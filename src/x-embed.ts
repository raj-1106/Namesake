export interface Tweet {
  authorHandle: string;
  tweetId: string;
  text: string;
}

/** `unavailable`: the tweet is gone, protected or not the one asked for. `upstream`: X did not answer usably. */
export class XEmbedError extends Error {
  kind: 'unavailable' | 'upstream';
  constructor(kind: 'unavailable' | 'upstream') {
    super(kind);
    this.kind = kind;
  }
}

// Real answers are 1-2 KB; anything larger is not read.
const MAX_CHARS = 100_000;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };

function decode(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|nbsp)|(#39));/g, (all, dec, hex, name, apos) => {
    if (name) return ENTITIES[name];
    if (apos) return "'";
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

/** The tweet's own text: the first paragraph of the embed, never the raw html. */
function textOf(html: string): string | null {
  // No pattern here runs on across a "<", so hostile html cannot make a scan quadratic.
  const open = /<p\b[^<>]*>/i.exec(html);
  if (!open) return null;
  const start = open.index + open[0].length;
  const close = /<\/p>/gi;
  close.lastIndex = start;
  const end = close.exec(html);
  if (!end) return null;
  const stripped = html
    .slice(start, end.index)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^<>]*>/g, '')
    .replace(/[<>]/g, '');
  return decode(stripped).replace(/\s+/g, ' ').trim();
}

/** Reads an oEmbed answer, trusting only its author_url and permalink. */
export function parseEmbed(json: unknown): Tweet {
  const { author_url, html } = (json ?? {}) as { author_url?: unknown; html?: unknown };
  if (typeof author_url !== 'string' || typeof html !== 'string' || html.length > MAX_CHARS) throw new XEmbedError('upstream');
  const author = /^https:\/\/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?$/.exec(author_url);
  const ids = [...html.matchAll(/\/status\/(\d+)/g)];
  const text = textOf(html);
  if (!author || ids.length === 0 || text === null) throw new XEmbedError('unavailable');
  return { authorHandle: author[1], tweetId: ids[ids.length - 1][1], text };
}

/** Whether the wallet stands alone in the text: a longer base58 string around it does not count. */
export function containsWallet(text: string, wallet: string): boolean {
  const escaped = wallet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![1-9A-HJ-NP-Za-km-z])${escaped}(?![1-9A-HJ-NP-Za-km-z])`).test(text);
}

/** Looks the tweet up through X's public oEmbed endpoint. canonicalUrl is https://x.com/i/status/<id>. */
export async function fetchTweet(canonicalUrl: string, fetchImpl: typeof fetch = fetch): Promise<Tweet> {
  let res: Response;
  let json: unknown;
  try {
    res = await fetchImpl(
      `https://publish.x.com/oembed?url=${encodeURIComponent(canonicalUrl)}&omit_script=1&dnt=true`,
      { headers: { 'user-agent': 'Namesake/1.0' }, signal: AbortSignal.timeout(5000) },
    );
    if (res.status === 404 || res.status === 403) throw new XEmbedError('unavailable');
    if (res.status !== 200) throw new XEmbedError('upstream');
    const body = await res.text();
    if (body.length > MAX_CHARS) throw new XEmbedError('upstream');
    json = JSON.parse(body);
  } catch (e) {
    throw e instanceof XEmbedError ? e : new XEmbedError('upstream');
  }
  const tweet = parseEmbed(json);
  if (tweet.tweetId !== canonicalUrl.slice(canonicalUrl.lastIndexOf('/') + 1)) throw new XEmbedError('unavailable');
  return tweet;
}
