import { CircleHelp } from "lucide-react";

const TERMS = {
  mint: [
    "What is a coin address?",
    "A long code that identifies one exact coin. Many coins can share a name, but not an address.",
  ],
  liquidity: [
    "What is liquidity?",
    "Money in the pool you trade against. When it is low, selling can be hard and the price can swing a lot.",
  ],
  developerHolding: [
    "What is developer holding?",
    "The share of all coins held by the wallet that created this one. If they sell a large share, the price can drop.",
  ],
  developerWallet: [
    "What is a developer wallet?",
    "The wallet CoinGecko lists as this coin's creator. Selling from it can mean the creator is cashing out, but people can use other wallets too.",
  ],
  transaction: [
    "What is a transaction?",
    "A signed, public entry on the Solana network. Anyone can look it up.",
  ],
} as const;

export function Glossary({ term }: { term: keyof typeof TERMS }) {
  const [question, answer] = TERMS[term];
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted-foreground">
        <CircleHelp aria-hidden className="size-4 shrink-0" />
        {question}
      </summary>
      <p className="pb-2 text-sm">{answer}</p>
    </details>
  );
}
