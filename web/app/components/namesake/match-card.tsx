import Link from "next/link";
import { ArrowUpRight, Droplets, Rocket } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { relativeTime, utcTime } from "../../lib/format";
import type { Creator, Match } from "../../lib/namesake";
import { Address } from "./address";
import { DisownButton } from "./disown-button";
import { EnrichmentFacts } from "./enrichment-facts";
import { SampleBadge } from "./sample-banner";

const EVENTS = {
  launchpad_new: { label: "New launchpad coin", icon: Rocket },
  launchpad_graduated: { label: "Graduated", icon: ArrowUpRight },
  dex_new: { label: "New DEX pool", icon: Droplets },
};

// `matches` are all the matches for one mint.
export function MatchCard({
  matches,
  creator,
  sample,
}: {
  matches: Match[];
  creator: Creator;
  sample: boolean;
}) {
  const [match] = matches;
  const { label, icon: Icon } = EVENTS[match.eventType];
  const terms = [...new Set(matches.map((m) => m.term))];
  const disown = matches.find((m) => m.disown)?.disown ?? null;

  return (
    <Card className="min-w-0 shadow-sm [--card-spacing:--spacing(5)]">
      <CardHeader>
        <h2 className="break-words text-2xl font-extrabold">
          {match.name ?? "Unnamed coin"}
          {match.symbol && (
            <span className="text-muted-foreground"> ${match.symbol}</span>
          )}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {sample && <SampleBadge />}
          <Badge variant="secondary">
            <Icon aria-hidden />
            {label}
          </Badge>
          <time
            dateTime={new Date(match.createdAt * 1000).toISOString()}
            title={utcTime(match.createdAt)}
            className="text-xs text-muted-foreground"
          >
            {relativeTime(match.createdAt)}
          </time>
        </div>
        {match.eventType === "launchpad_graduated" && (
          <p className="text-xs text-muted-foreground">
            Moved from its launch site to open trading.
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="break-words">
          Matched your {terms.length === 1 ? "term" : "terms"}:{" "}
          <strong>{terms.join(", ")}</strong>
        </p>
        <EnrichmentFacts enrichment={match.enrichment} />
        <Address value={match.mint} label="coin address" />
        <Link
          href={`/mint/${match.mint}`}
          className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}
        >
          View public page
        </Link>
      </CardContent>
      <CardFooter className="block">
        <DisownButton mint={match.mint} disown={disown} creator={creator} />
      </CardFooter>
    </Card>
  );
}
