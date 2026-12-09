"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { isAddress } from "@solana/kit";
import { LoaderCircle, Search, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INVALID_MINT_MESSAGE } from "../../lib/copy";

export function CheckForm({
  submitLabel = "Check",
  stacked,
  secondary,
}: {
  submitLabel?: string;
  stacked?: boolean;
  secondary?: boolean;
}) {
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
    <form onSubmit={submit} noValidate className="space-y-2">
      <Label htmlFor="mint" className="text-base">
        Paste a coin address
      </Label>
      <div className={cn("flex flex-col gap-2", !stacked && "sm:flex-row")}>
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
          className="h-14 bg-background font-mono md:text-base"
        />
        <Button
          type="submit"
          disabled={isPending}
          variant={secondary ? "outline" : "default"}
          className={
            secondary
              ? "h-11 self-center px-5"
              : cn("h-14 px-6 text-base", stacked && "w-full")
          }
        >
          {isPending ? (
            <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
          ) : (
            <Search aria-hidden />
          )}
          {isPending ? "Checking..." : submitLabel}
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
  );
}
