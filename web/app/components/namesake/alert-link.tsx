"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { getBase58Decoder } from "@solana/kit";
import { useSignMessage } from "@solana/kit-plugin-wallet/react";
import { LoaderCircle } from "lucide-react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAppClient } from "../../lib/client-provider";
import { cluster, sampleMode } from "../../lib/cluster";
import { isWalletRejection } from "../../lib/errors";
import {
  ApiError,
  buildAlertMessage,
  getAlertStatus,
  getHealth,
  removeAlertLink,
  requestAlertLink,
  type AlertAction,
  type AlertProof,
} from "../../lib/namesake";

const NONCE_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const LINK_MINUTES = 15;

function createNonce(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(32)),
    (byte) => NONCE_CHARS[byte % NONCE_CHARS.length]
  ).join("");
}

function errorText(error: unknown): string {
  if (isWalletRejection(error)) {
    return "You cancelled in your wallet. Nothing changed.";
  }
  switch (error instanceof ApiError ? error.code : "") {
    case "stale_message":
      return "Your clock looks off. Reload and try again.";
    case "nonce_used":
      return "That request was already used. Try again.";
    case "rate_limited":
      return "Too many tries. Wait a minute.";
    default:
      return "Alerts are unavailable right now.";
  }
}

export function AlertLink({ wallet }: { wallet: string }) {
  const client = useAppClient();
  const { dispatchAsync: signMessage } = useSignMessage(client);
  const [busy, setBusy] = useState<AlertAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The linked-chat count when the link was issued; null when none is pending.
  const [pending, setPending] = useState<number | null>(null);
  const [url, setUrl] = useState<string | null>(null);

  const { data: health } = useSWR(sampleMode ? null : "health", getHealth);
  const enabled = !!health?.alerts;
  const {
    data: status,
    error: statusError,
    mutate,
  } = useSWR(
    enabled ? (["alerts", wallet] as const) : null,
    ([, address]) => getAlertStatus(address),
    {
      dedupingInterval: 0,
      revalidateOnFocus: false,
      shouldRetryOnError: false,
      // Once a chat links, the pending link is done and polling stops.
      onSuccess: ({ linkedChats }) =>
        setPending((count) =>
          count !== null && linkedChats > count ? null : count
        ),
      refreshInterval: pending === null ? 0 : 4000,
    }
  );
  const linked = status?.linkedChats ?? 0;

  useEffect(() => {
    if (pending === null) return;
    const timer = setTimeout(() => setPending(null), LINK_MINUTES * 60 * 1000);
    return () => clearTimeout(timer);
  }, [pending]);

  if (!enabled) return null;

  async function run(action: AlertAction) {
    setBusy(action);
    setError(null);
    try {
      const proof = {
        nonce: createNonce(),
        issuedAt: Math.floor(Date.now() / 1000),
      };
      const message = buildAlertMessage({
        site: window.location.origin,
        cluster,
        wallet,
        action,
        ...proof,
      });
      const signed: AlertProof = {
        ...proof,
        signature: getBase58Decoder().decode(
          await signMessage(new TextEncoder().encode(message))
        ),
      };
      if (action === "link") {
        const link = await requestAlertLink(wallet, signed);
        setUrl(link.url);
        setPending(linked);
      } else {
        await removeAlertLink(wallet, signed);
        setUrl(null);
        setPending(null);
        await mutate();
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="shadow-sm">
      <CardContent className="space-y-3">
        <h2 className="poster text-2xl">Telegram alerts</h2>
        <p className="text-muted-foreground">
          Get a Telegram message when a new coin uses one of your names.
          Namesake only sends the coin&apos;s name and a link. It does not say
          whether the coin is fake or safe.
        </p>
        <p role="status" className="text-sm font-medium">
          {statusError
            ? "Status unavailable. Reload to try again."
            : status
              ? linked > 0
                ? `Linked to ${linked} ${linked === 1 ? "chat" : "chats"}`
                : "Not linked"
              : "Checking…"}
        </p>
        {busy && (
          <p role="status" className="text-sm">
            Approve the request in your wallet.
          </p>
        )}
        {error && (
          <p role="status" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {url && pending !== null && (
          <div className="space-y-2">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants(), "h-11")}
            >
              Open Telegram
            </a>
            <p role="status" className="text-sm text-muted-foreground">
              This link works once and expires in {LINK_MINUTES} minutes.
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            className="h-11"
            disabled={busy !== null}
            onClick={() => run("link")}
          >
            {busy === "link" && (
              <LoaderCircle
                aria-hidden
                className="animate-spin motion-reduce:animate-none"
              />
            )}
            Link Telegram
          </Button>
          {linked > 0 && (
            <Button
              variant="outline"
              className="h-11"
              disabled={busy !== null}
              onClick={() => run("unlink")}
            >
              Unlink
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          You can also send /stop to the bot.
        </p>
      </CardContent>
    </Card>
  );
}
