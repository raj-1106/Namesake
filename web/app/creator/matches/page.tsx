"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  useConnectedWallet,
  useIsWalletReady,
} from "@solana/kit-plugin-wallet/react";
import { TriangleAlert } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Nameplate } from "../../components/namesake/art";
import { AlertLink } from "../../components/namesake/alert-link";
import { DisownByAddress } from "../../components/namesake/disown-by-address";
import { MatchCard } from "../../components/namesake/match-card";
import { VerifyHandle } from "../../components/namesake/verify-handle";
import { WalletButton } from "../../components/wallet-button";
import { useAppClient } from "../../lib/client-provider";
import { getCreator, getMatches, type Match } from "../../lib/namesake";

// Coins per page; the grid has two columns.
const PAGE_SIZE = 10;
const LINK = "inline-flex h-11 items-center underline underline-offset-4";
const subscribeToHydration = () => () => {};

export default function MatchesPage() {
  const client = useAppClient();
  const connected = useConnectedWallet(client);
  const isWalletReady = useIsWalletReady(client);
  const [term, setTerm] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const wallet = connected?.account.address;
  // The server cannot know the wallet, so hydration must render the skeleton.
  const isHydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false
  );

  const { data, error, isValidating, mutate } = useSWR(
    wallet ? (["matches", wallet] as const) : null,
    async ([, address]) => {
      const creator = await getCreator(address);
      if (!creator.data) return { creator: null, matches: [], sample: false };
      const matches = await getMatches(address);
      return {
        creator: creator.data,
        matches: matches.data,
        sample: matches.sample,
      };
    },
    // A background refetch must not reset a disown that is in progress.
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      shouldRetryOnError: false,
    }
  );

  if (isHydrated && isWalletReady && !wallet) {
    return (
      // Visible overflow, so the wallet menu is not clipped by the card.
      <Card className="mx-auto max-w-md overflow-visible text-center shadow-sm [--card-spacing:--spacing(8)]">
        <CardHeader className="justify-items-center">
          <Nameplate className="mx-auto h-24 w-40" />
          <h1 className="poster text-3xl">
            Connect your wallet to see your matches
          </h1>
        </CardHeader>
        <CardContent>
          <WalletButton className="w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!data && error && !isValidating) {
    return (
      <div className="mx-auto max-w-md space-y-8">
        <h1 className="poster text-4xl sm:text-6xl">Coins using your name</h1>
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertTitle>Couldn&apos;t load matches.</AlertTitle>
          {error instanceof Error && (
            <AlertDescription className="break-words">
              {error.message}
            </AlertDescription>
          )}
        </Alert>
        <Button className="h-12 w-full" onClick={() => mutate()}>
          Try again
        </Button>
      </div>
    );
  }

  if (!isHydrated || !wallet || !data) {
    return (
      <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-2">
        <h1 className="sr-only">Coins using your name</h1>
        <p role="status" className="text-muted-foreground lg:col-span-2">
          Looking for matches…
        </p>
        {[0, 1, 2].map((i) => (
          <Skeleton
            key={i}
            className="h-80 w-full rounded-xl motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }

  const { creator, matches, sample } = data;

  if (!creator) {
    return (
      <div className="mx-auto max-w-md space-y-5 text-center">
        <Nameplate className="mx-auto h-24 w-40" />
        <h1 className="poster text-4xl sm:text-6xl">
          This wallet hasn&apos;t signed up yet
        </h1>
        <Link href="/creator" className={cn(buttonVariants(), "h-12 w-full")}>
          Sign up
        </Link>
        <WalletButton className="w-full" />
      </div>
    );
  }

  // One card per coin, even when several of the creator's terms matched it.
  const byMint = new Map<string, Match[]>();
  for (const match of matches) {
    byMint.set(match.mint, [...(byMint.get(match.mint) ?? []), match]);
  }

  // Terms that matched, with how many coins each found.
  const termCounts = new Map<string, number>();
  for (const group of byMint.values()) {
    for (const t of new Set(group.map((m) => m.term))) {
      termCounts.set(t, (termCounts.get(t) ?? 0) + 1);
    }
  }
  const needle = query.trim().toLowerCase();
  const shown = [...byMint].filter(
    ([mint, group]) =>
      (term === null || group.some((m) => m.term === term)) &&
      (!needle ||
        [mint, group[0].name, group[0].symbol].some((text) =>
          text?.toLowerCase().includes(needle)
        ))
  );
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const first = current * PAGE_SIZE;
  const visible = shown.slice(first, first + PAGE_SIZE);
  const goTo = (next: number) => {
    setPage(next);
    window.scrollTo({ top: 0 });
  };
  const pager = pages > 1 && (
    <nav aria-label="Pages" className="flex items-center justify-between gap-4">
      <Button
        variant="outline"
        className="h-11"
        disabled={current === 0}
        onClick={() => goTo(current - 1)}
      >
        Previous
      </Button>
      <p className="text-sm text-muted-foreground">
        Page {current + 1} of {pages}
      </p>
      <Button
        variant="outline"
        className="h-11"
        disabled={current >= pages - 1}
        onClick={() => goTo(current + 1)}
      >
        Next
      </Button>
    </nav>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="poster text-4xl sm:text-6xl">Coins using your name</h1>
          <p className="break-words text-base text-muted-foreground sm:text-lg">
            Watching:{" "}
            {[
              creator.name,
              ...creator.tickers,
              // src/watch.ts ignores handles under 2 characters.
              ...([...creator.xHandle.replace(/^@+/, "")].length >= 2
                ? [`@${creator.xHandle}`]
                : []),
            ].join(", ")}
          </p>
          <Link href="/creator?edit" className={LINK}>
            Edit what we watch
          </Link>
          <p className="text-sm font-medium">
            {shown.length} {shown.length === 1 ? "coin" : "coins"}
            {shown.length > PAGE_SIZE &&
              `, showing ${first + 1}–${first + visible.length}`}
          </p>
          {byMint.size > 0 && (
            <p className="text-sm text-muted-foreground">
              Namesake does not tell you whether a coin is safe.
            </p>
          )}
          {sample && (
            <p className="text-sm">
              These are example matches, not results for your name.
            </p>
          )}
        </div>
        <WalletButton className="w-full sm:w-72" />
      </div>
      <VerifyHandle
        key={wallet}
        wallet={wallet}
        handle={creator.xHandle}
        verified={creator.handleVerified}
        onVerified={() => mutate()}
      />
      <AlertLink key={wallet} wallet={wallet} />
      {byMint.size === 0 ? (
        <div
          data-testid="empty-matches"
          className="mx-auto max-w-md space-y-3 rounded-xl border border-border bg-card px-6 py-10 text-center shadow-sm"
        >
          <Nameplate className="mx-auto h-24 w-40" />
          <p className="poster text-2xl">No coins using your name yet.</p>
          <p className="text-muted-foreground">
            We only match coins launched after you signed up. A new one can take
            minutes or longer to show up, and we don&apos;t send alerts, so
            check back.
          </p>
          <p className="text-muted-foreground">
            Seen an older coin? Disown it by address below.{" "}
            <a href="#disown-by-address" className={LINK}>
              Disown by address
            </a>
          </p>
          <Link href="/creator?edit" className={LINK}>
            Edit what we watch
          </Link>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <Label htmlFor="match-search">Search by coin name or address</Label>
            <Input
              id="match-search"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              className="h-12 bg-background md:text-base"
              spellCheck={false}
            />
          </div>
          {termCounts.size > 1 && (
            <div
              role="group"
              aria-label="Filter by matched word"
              className="flex flex-wrap gap-2"
            >
              {[null, ...termCounts.keys()].map((t) => (
                <Button
                  key={t ?? "all"}
                  variant={t === term ? "default" : "outline"}
                  className="h-11"
                  aria-pressed={t === term}
                  onClick={() => {
                    setTerm(t);
                    setPage(0);
                  }}
                >
                  {t === null
                    ? `All (${byMint.size})`
                    : `${t} (${termCounts.get(t)})`}
                </Button>
              ))}
            </div>
          )}
          {pager}
          {shown.length === 0 && (
            <p role="status" className="text-muted-foreground">
              No coins match this search.
            </p>
          )}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {visible.map(([mint, group]) => (
              <MatchCard
                key={`${wallet}:${mint}`}
                matches={group}
                creator={creator}
                sample={sample}
              />
            ))}
          </div>
          {pager}
        </>
      )}
      <DisownByAddress key={wallet} creator={creator} />
    </div>
  );
}
