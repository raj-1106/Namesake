"use client";

import { useSyncExternalStore } from "react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Nameplate } from "../../components/namesake/art";
import { DisownByAddress } from "../../components/namesake/disown-by-address";
import { MatchCard } from "../../components/namesake/match-card";
import { WalletButton } from "../../components/wallet-button";
import { useAppClient } from "../../lib/client-provider";
import { getCreator, getMatches, type Match } from "../../lib/namesake";

const LINK = "inline-flex h-11 items-center underline underline-offset-4";
const subscribeToHydration = () => () => {};

export default function MatchesPage() {
  const client = useAppClient();
  const connected = useConnectedWallet(client);
  const isWalletReady = useIsWalletReady(client);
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
        <h1 className="poster text-4xl sm:text-6xl">Tell us your name first</h1>
        <Link href="/creator" className={cn(buttonVariants(), "h-12 w-full")}>
          Tell us your name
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

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="poster text-4xl sm:text-6xl">Coins using your name</h1>
          <p className="break-words text-base text-muted-foreground sm:text-lg">
            Watching: {[creator.name, ...creator.tickers].join(", ")}
          </p>
          <Link href="/creator?edit" className={LINK}>
            Edit
          </Link>
          <p className="text-sm font-medium">
            {byMint.size} {byMint.size === 1 ? "coin" : "coins"}
          </p>
          {sample && (
            <p className="text-sm">
              These are example matches, not results for your name.
            </p>
          )}
        </div>
        <WalletButton className="w-full sm:w-72" />
      </div>
      {byMint.size === 0 ? (
        <div className="mx-auto max-w-md space-y-3 rounded-xl border border-border bg-card px-6 py-10 text-center shadow-sm">
          <Nameplate className="mx-auto h-24 w-40" />
          <p className="poster text-2xl">Nothing using your name… yet.</p>
          <p className="text-muted-foreground">
            We haven&apos;t matched a coin. That is not a safety check. Check
            back later; we don&apos;t send alerts.
          </p>
          <Link href="/creator?edit" className={LINK}>
            Edit what we watch
          </Link>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {[...byMint].map(([mint, group]) => (
            <MatchCard
              key={`${wallet}:${mint}`}
              matches={group}
              creator={creator}
              sample={sample}
            />
          ))}
        </div>
      )}
      <DisownByAddress key={wallet} creator={creator} />
    </div>
  );
}
