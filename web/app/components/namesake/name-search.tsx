"use client";

import { useState } from "react";
import Link from "next/link";
import { LoaderCircle, Search, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ellipsify } from "../../lib/explorer";
import { formatUsd, relativeTime } from "../../lib/format";
import {
  ApiError,
  searchName,
  type Result,
  type SearchResponse,
} from "../../lib/namesake";

const MIN_LENGTH = 2;

const ERRORS: Record<string, string> = {
  invalid_query: `Type at least ${MIN_LENGTH} characters.`,
  rate_limited: "Too many searches just now. Wait a minute.",
  search_unavailable:
    "Search is unavailable right now. Try again in a few minutes.",
};

function errorMessage(error: unknown): string {
  return (
    (error instanceof ApiError && ERRORS[error.code]) ||
    "Search failed. Try again in a few minutes."
  );
}

export function NameSearch() {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<Result<SearchResponse> | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const q = value.trim();
    setFound(null);
    if (q.length < MIN_LENGTH) {
      setError(ERRORS.invalid_query);
      return;
    }
    setError("");
    setLoading(true);
    try {
      setFound(await searchName(q));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  const results = found?.data.results ?? [];

  return (
    <section aria-labelledby="name-search-title" className="space-y-3">
      <h2 id="name-search-title" className="poster text-2xl">
        Search by name
      </h2>
      <form onSubmit={submit} noValidate className="space-y-2">
        <Label htmlFor="name-search" className="text-base">
          Coin or creator name
        </Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="name-search"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            aria-invalid={error !== ""}
            aria-describedby={error ? "name-search-error" : undefined}
            className="h-11 bg-background md:text-base"
          />
          <Button type="submit" disabled={loading} className="h-11 px-5">
            {loading ? (
              <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <Search aria-hidden />
            )}
            {loading ? "Searching..." : "Search"}
          </Button>
        </div>
      </form>
      {error && (
        <p
          id="name-search-error"
          role="alert"
          className="flex gap-2 text-sm text-destructive"
        >
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
      {found && (
        <div className="space-y-3" aria-live="polite">
          {found.sample && (
            <Badge variant="outline" className="border-dashed border-current">
              Sample data
            </Badge>
          )}
          {results.length === 0 ? (
            <p className="text-muted-foreground">
              No coins found with this name on CoinGecko. Coins without a
              CoinGecko pool are not shown.
            </p>
          ) : (
            <ul>
              {results.map((r) => (
                <li
                  key={`${r.mint}-${r.pool}`}
                  className="border-b last:border-0"
                >
                  <Link
                    href={`/mint/${r.mint}`}
                    className="flex min-h-11 flex-col gap-1 py-2 underline-offset-4 hover:underline"
                  >
                    <span className="font-medium">
                      {r.name} <span className="font-normal">${r.symbol}</span>
                    </span>
                    <span className="text-sm text-muted-foreground">
                      <span className="font-mono">{ellipsify(r.mint, 4)}</span>
                      {" · "}
                      {r.liquidityUsd === null
                        ? "Liquidity unknown"
                        : `Liquidity ${formatUsd(r.liquidityUsd)}`}
                      {" · "}
                      {r.buyers24h === null
                        ? "24h buyers unknown"
                        : `${r.buyers24h} buyers in 24h`}
                      {" · "}
                      {r.poolCreatedAt && !isNaN(Date.parse(r.poolCreatedAt))
                        ? `Pool created ${relativeTime(Date.parse(r.poolCreatedAt) / 1000)}`
                        : "Age unknown"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted-foreground">
            Coins that use this name. Namesake does not judge safety. Only coins
            listed on CoinGecko are shown. Mainnet.
          </p>
        </div>
      )}
    </section>
  );
}
