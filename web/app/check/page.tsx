"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isAddress } from "@solana/kit";
import { LoaderCircle, Search, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sampleMode } from "../lib/cluster";
import { INVALID_MINT_MESSAGE } from "../lib/copy";
import { SAMPLE_MINTS } from "../lib/namesake";

const SAMPLE_LINKS = [
  ["Sample: disowned, verified", SAMPLE_MINTS.verified],
  ["Sample: disowned, unconfirmed", SAMPLE_MINTS.unverified],
  ["Sample: no disown", SAMPLE_MINTS.none],
] as const;

export default function CheckPage() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const mint = value.trim();
    const problem = !mint
      ? "Paste a coin address first."
      : isAddress(mint)
        ? ""
        : INVALID_MINT_MESSAGE;
    setError(problem);
    if (problem) {
      inputRef.current?.focus();
      return;
    }
    startTransition(() => router.push(`/mint/${mint}`));
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">Check a coin</h1>
      <form onSubmit={submit} noValidate className="space-y-2">
        <Label htmlFor="mint">Paste a coin address</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            ref={inputRef}
            id="mint"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Paste address here"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={error !== ""}
            aria-describedby={error ? "mint-error" : undefined}
            className="h-14 font-mono md:text-base"
          />
          <Button
            type="submit"
            disabled={isPending}
            className="h-14 px-6 text-base"
          >
            {isPending ? (
              <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <Search aria-hidden />
            )}
            {isPending ? "Checking..." : "Check"}
          </Button>
        </div>
        {error && (
          <p
            id="mint-error"
            role="alert"
            className="flex gap-2 text-sm text-destructive"
          >
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}
      </form>
      <div className="space-y-1 text-sm">
        <h2 className="font-medium">Where do I find it?</h2>
        <p className="text-muted-foreground">
          On the app or website where you saw the coin, look for “contract
          address”, “CA” or “mint” and tap copy. Don&apos;t type the coin&apos;s
          name. Names can be copied by anyone.
        </p>
      </div>
      {sampleMode && (
        <div className="text-sm">
          <h2 className="font-medium">Try a sample coin</h2>
          <ul>
            {SAMPLE_LINKS.map(([label, mint]) => (
              <li key={mint}>
                <Link
                  href={`/mint/${mint}`}
                  className="inline-flex h-11 items-center underline underline-offset-4"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
