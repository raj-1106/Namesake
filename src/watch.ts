import { normalize } from './match.ts';
import type { Creator } from './types.ts';

const withKey = (raw: string) => ({ key: normalize(raw), raw });

export function createWatchList(argvTerms: string[]) {
  const fixed = argvTerms.map(withKey);
  const byWallet = new Map<string, ReturnType<typeof withKey>[]>();
  const handles = new Map<string, string>(); // wallet -> xHandle
  let cache: string[] | null = null;
  const bare = (handle: string) => handle.replace(/^@+/, '').toLowerCase();

  return {
    setCreator(c: Creator): void {
      // Registration does not require 2 characters of a handle, and a shorter term would match far too much.
      const handle = [withKey(c.xHandle)].filter(({ key }) => [...key].length >= 2);
      byWallet.set(c.wallet, [...[c.name, ...c.tickers].map(withKey), ...handle]);
      handles.set(c.wallet, c.xHandle);
      cache = null;
    },
    /** Every watched term, once per normalized form. */
    terms(): string[] {
      if (!cache) {
        const unique = new Map<string, string>();
        for (const { key, raw } of [...fixed, ...[...byWallet.values()].flat()]) {
          if (!unique.has(key)) unique.set(key, raw);
        }
        cache = [...unique.values()];
      }
      return cache;
    },
    /** Every wallet whose name, tickers or handle normalize to this term. */
    walletsFor(term: string): string[] {
      const key = normalize(term);
      return [...byWallet].filter(([, list]) => list.some((t) => t.key === key)).map(([wallet]) => wallet);
    },
    /** The creator handles equal to a token's X handle, ignoring case and a leading @. */
    handleMatches(twitterHandle: string): string[] {
      const wanted = bare(twitterHandle);
      return [...new Set([...handles.values()].filter((handle) => bare(handle) === wanted))];
    },
  };
}
