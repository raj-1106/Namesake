"use client";

import { useRef, useState } from "react";
import { isAddress } from "@solana/kit";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INVALID_MINT_MESSAGE } from "../../lib/copy";
import type { Creator } from "../../lib/namesake";
import { DisownButton } from "./disown-button";

// For a coin that uses the creator's name but is not among the matches.
export function DisownByAddress({ creator }: { creator: Creator }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  // The coin whose disown panel is open.
  const [mint, setMint] = useState<string | null>(null);
  const [recorded, setRecorded] = useState(false);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const address = value.trim();
    const problem = !address
      ? "Paste a coin address first."
      : isAddress(address)
        ? ""
        : INVALID_MINT_MESSAGE;
    setError(problem);
    if (problem) {
      inputRef.current?.focus();
      return;
    }
    setMint(address);
  }

  function close() {
    setMint(null);
    setRecorded(false);
    inputRef.current?.focus();
  }

  return (
    <Card
      id="disown-by-address"
      className="max-w-xl shadow-sm [--card-spacing:--spacing(5)]"
    >
      <CardHeader>
        <h2 className="poster text-2xl">Disown an older coin by address</h2>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          For coins launched before you signed up, or ones we missed.
        </p>
        <form onSubmit={submit} noValidate className="space-y-2">
          <Label htmlFor="disown-mint" className="text-base">
            Coin address
          </Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              ref={inputRef}
              id="disown-mint"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              // Read-only, not disabled, so it can take focus back at once.
              readOnly={mint !== null}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={error !== ""}
              aria-describedby={error ? "disown-mint-error" : undefined}
              className="h-14 bg-background font-mono md:text-base"
            />
            <Button
              type="submit"
              disabled={mint !== null}
              className="h-14 px-6 text-base"
            >
              Review disown
            </Button>
          </div>
          {error && (
            <p
              id="disown-mint-error"
              role="alert"
              className="flex gap-2 text-sm text-destructive"
            >
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Nothing is signed until you confirm.
          </p>
        </form>
        {mint && (
          <DisownButton
            key={`${creator.wallet}:${mint}`}
            mint={mint}
            disown={null}
            creator={creator}
            initialStep="confirm"
            onCancel={close}
            onDone={() => setRecorded(true)}
          />
        )}
        {recorded && (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={() => {
              setValue("");
              close();
            }}
          >
            Disown another coin
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
