"use client";

import { useState, type FormEvent } from "react";
import { Copy, LoaderCircle } from "lucide-react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sampleMode } from "../../lib/cluster";
import { ApiError, verifyHandle } from "../../lib/namesake";

function errorText(error: unknown, handle: string): string {
  switch (error instanceof ApiError ? error.code : "") {
    case "invalid_tweet_url":
      return "That is not a link to a post on X.";
    case "tweet_unavailable":
      return "We could not read that post. It may be deleted or from a protected account.";
    case "author_mismatch":
      return `That post is from a different account. Post from @${handle}.`;
    case "wallet_not_in_tweet":
      return "That post does not contain this wallet address. Copy the address exactly.";
    case "handle_taken":
      return "Another wallet is already verified for this handle. Contact the team.";
    case "profile_changed":
      return "Your profile changed. Reload and try again.";
    case "rate_limited":
      return "Too many tries. Wait a minute.";
    case "x_unavailable":
      return "X could not be reached. Try again in a few minutes.";
    default:
      return "Verification failed. Try again.";
  }
}

export function VerifyHandle({
  wallet,
  handle,
  verified,
  onVerified,
}: {
  wallet: string;
  handle: string;
  verified: boolean;
  onVerified?: () => void;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState("");

  if (verified || done) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Your X handle @{handle} is verified.
      </p>
    );
  }
  if (sampleMode) return null;

  const post = `My Namesake wallet: ${wallet}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(post);
      setCopied("Copied");
    } catch {
      setCopied("Could not copy");
    }
    setTimeout(() => setCopied(""), 2000);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await verifyHandle(wallet, url.trim());
      setDone(true);
      onVerified?.();
    } catch (err) {
      setError(errorText(err, handle));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="shadow-sm">
      <CardContent className="space-y-3">
        <h2 className="poster text-2xl">Verify your X handle</h2>
        <p className="text-muted-foreground">
          Fans see your disowns as Unverified until you prove this wallet is
          yours. Post your wallet address from @{handle}, then paste the link to
          that post.
        </p>
        <div className="space-y-2">
          <p className="break-all font-mono text-sm">{post}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 px-3"
              aria-label="Copy post text"
              onClick={copy}
            >
              <Copy aria-hidden />
              Copy
            </Button>
            <a
              href={`https://x.com/intent/tweet?text=${encodeURIComponent(post)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ variant: "outline" }), "h-11")}
            >
              Post on X
            </a>
            <span aria-live="polite" className="text-xs">
              {copied}
            </span>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-2">
          <Label htmlFor="verify-post-link">Link to your post</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="verify-post-link"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={`https://x.com/${handle}/status/...`}
              className="h-11 min-w-0 flex-1 bg-background md:text-base"
              autoCapitalize="none"
              spellCheck={false}
            />
            <Button type="submit" className="h-11" disabled={busy}>
              {busy && (
                <LoaderCircle
                  aria-hidden
                  className="animate-spin motion-reduce:animate-none"
                />
              )}
              Verify
            </Button>
          </div>
        </form>
        {busy && (
          <p role="status" className="text-sm">
            Checking your post…
          </p>
        )}
        {error && (
          <p role="status" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
