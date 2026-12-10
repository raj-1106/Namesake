import { alertText } from './telegram.ts';

interface AlertEvent {
  mint: string;
  name: string | null;
  symbol: string | null;
}

/**
 * The messages one event should send: each wallet gets one, for the first of the terms that is its own.
 * Wallets already in `notified` are skipped, and added to it.
 */
export function alertMessages(
  event: AlertEvent,
  terms: string[],
  walletsFor: (term: string) => string[],
  site: string,
  notified: Set<string> = new Set(),
): { wallets: string[]; text: string }[] {
  const fallback = `${event.mint.slice(0, 4)}...${event.mint.slice(-4)}`;
  const messages: { wallets: string[]; text: string }[] = [];
  for (const term of terms) {
    const wallets = walletsFor(term).filter((wallet) => !notified.has(wallet));
    if (wallets.length === 0) continue;
    for (const wallet of wallets) notified.add(wallet);
    messages.push({ wallets, text: alertText({ term, name: event.name ?? fallback, symbol: event.symbol ?? '', site, mint: event.mint }) });
  }
  return messages;
}
