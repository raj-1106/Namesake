"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { getBase58Decoder } from "@solana/kit";
import {
  useConnectedWallet,
  useSignMessage,
} from "@solana/kit-plugin-wallet/react";
import { ArrowRight, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WalletButton } from "../components/wallet-button";
import { useAppClient } from "../lib/client-provider";
import { cluster, sampleMode } from "../lib/cluster";
import { parseHandle, parseTickers } from "../lib/creator-form";
import { isWalletRejection } from "../lib/errors";
import {
  ApiError,
  buildProfileMessage,
  getCreator,
  registerCreator,
} from "../lib/namesake";

const NONCE_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function createNonce(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(32)),
    (byte) => NONCE_CHARS[byte % NONCE_CHARS.length]
  ).join("");
}

type Errors = Partial<
  Record<"name" | "tickers" | "handle" | "wallet" | "form", string>
>;

export default function CreatorPage() {
  const router = useRouter();
  const client = useAppClient();
  const connected = useConnectedWallet(client);
  const { dispatchAsync: signMessage } = useSignMessage(client);
  const [name, setName] = useState("");
  const [tickers, setTickers] = useState("");
  const [handle, setHandle] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [isPending, startTransition] = useTransition();

  // A wallet with a saved profile goes to its matches; "?edit" fills the form.
  // If this lookup fails, the blank form still works.
  const address = connected?.account.address;
  // One wallet's details must never be saved under another.
  const [formWallet, setFormWallet] = useState(address);
  if (address && address !== formWallet) {
    setFormWallet(address);
    if (formWallet) {
      setName("");
      setTickers("");
      setHandle("");
    }
  }
  useSWR(
    !sampleMode && address ? (["creator", address] as const) : null,
    ([, wallet]) => getCreator(wallet),
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      shouldRetryOnError: false,
      // A deduped request skips onSuccess, which would leave "?edit" blank.
      dedupingInterval: 0,
      onSuccess: ({ data }) => {
        if (!data) return;
        if (!new URLSearchParams(window.location.search).has("edit")) {
          router.replace("/creator/matches");
          return;
        }
        // Never overwrite what has already been typed.
        setName((typed) => typed || data.name);
        setTickers((typed) => typed || data.tickers.join(", "));
        setHandle((typed) => typed || data.xHandle);
      },
    }
  );

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const trimmedName = name.trim();
    const parsedTickers = parseTickers(tickers);
    const xHandle = parseHandle(handle);
    const wallet = connected?.account.address;
    const next: Errors = {};
    if (!trimmedName || trimmedName.length > 64) {
      next.name = "Enter your name.";
    }
    if (!parsedTickers) {
      next.tickers = "Use up to 10 tickers, each 16 characters or fewer.";
    }
    if (!xHandle) {
      next.handle =
        "That doesn't look like an X handle. Use letters, numbers and underscores, up to 15.";
    }
    if (!wallet) next.wallet = "Connect a wallet to continue.";
    setErrors(next);

    if (next.name || !parsedTickers || !xHandle || !connected || !wallet) {
      const first = (["name", "tickers", "handle"] as const).find(
        (id) => next[id]
      );
      if (first) form.querySelector<HTMLInputElement>(`#${first}`)?.focus();
      return;
    }

    if (
      !sampleMode &&
      !connected.account.features.includes("solana:signMessage")
    ) {
      setErrors({
        form: "Your wallet can't sign messages. Try another wallet.",
      });
      return;
    }

    startTransition(async () => {
      try {
        const profile = {
          name: trimmedName,
          tickers: parsedTickers,
          xHandle,
          nonce: createNonce(),
          issuedAt: Math.floor(Date.now() / 1000),
        };
        let signature = "SAMPLE_signature";
        if (!sampleMode) {
          // The server fills site and cluster from its own config. If its
          // WEB_ORIGIN differs from this page's origin, it answers 401
          // bad_signature and we show its message.
          const message = buildProfileMessage({
            site: window.location.origin,
            cluster,
            wallet,
            ...profile,
          });
          signature = getBase58Decoder().decode(
            await signMessage(new TextEncoder().encode(message))
          );
        }
        await registerCreator(wallet, { ...profile, signature });
        router.push("/creator/matches");
      } catch (error) {
        setErrors({
          form: isWalletRejection(error)
            ? "You cancelled in your wallet. Nothing was saved."
            : error instanceof ApiError
              ? error.message
              : "Couldn't save. Try again.",
        });
      }
    });
  }

  return (
    <div className="mx-auto max-w-lg space-y-8">
      <div className="space-y-1">
        <h1 className="poster text-4xl sm:text-6xl">
          Find coins using your name
        </h1>
        <p className="text-base text-muted-foreground sm:text-lg">
          Tell us what to watch for.
        </p>
      </div>
      <Card className="overflow-visible shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]">
        <CardContent>
          <form onSubmit={submit} noValidate className="space-y-6">
            <div className="space-y-3">
              <h2 className="poster text-2xl">Step 1: Connect your wallet</h2>
              <WalletButton className="w-full" />
            </div>
            <div className="space-y-6 border-t pt-6">
              <h2 className="poster text-2xl">Step 2: Your details</h2>
              <Field
                id="name"
                label="Your name"
                help="As fans know you."
                error={errors.name}
                value={name}
                onChange={setName}
                autoComplete="name"
                maxLength={64}
              />
              <Field
                id="tickers"
                label="Ticker variants"
                help="Short coin codes people might use. Separate with commas. $ is optional."
                error={errors.tickers}
                value={tickers}
                onChange={setTickers}
                placeholder="MQUELL, $MIRA"
                autoCapitalize="characters"
              />
              <Field
                id="handle"
                label="X handle"
                help="@ is optional."
                error={errors.handle}
                value={handle}
                onChange={setHandle}
                placeholder="mira_sample"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
            <Alert role="note" className="bg-muted p-4">
              <Info aria-hidden />
              <AlertTitle>How you get verified</AlertTitle>
              <AlertDescription className="break-words">
                Signing proves a wallet, not who you are. To be verified by
                hand, post your wallet address from @
                {parseHandle(handle) ?? "yourhandle"}. That post is public and
                links the wallet to you, so consider a dedicated wallet.
              </AlertDescription>
            </Alert>
            <div className="space-y-4 border-t pt-6">
              {errors.wallet && !connected && (
                <FormError>{errors.wallet}</FormError>
              )}
              {errors.form && <FormError>{errors.form}</FormError>}
              <p className="text-sm text-muted-foreground">
                {sampleMode
                  ? "Simulated signature (sample)"
                  : "Your wallet will ask you to sign a message. It proves you control this wallet. It is not a transaction and costs nothing."}
              </p>
              <Button
                type="submit"
                disabled={isPending}
                className="h-14 w-full text-base"
              >
                Save and show matches
                {isPending ? (
                  <LoaderCircle
                    aria-hidden
                    className="motion-safe:animate-spin"
                  />
                ) : (
                  <ArrowRight aria-hidden />
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function Field({
  id,
  label,
  help,
  error,
  onChange,
  ...props
}: {
  id: string;
  label: string;
  help: string;
  error?: string;
  onChange: (value: string) => void;
} & Omit<React.ComponentProps<"input">, "onChange">) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error != null}
        aria-describedby={error ? `${id}-help ${id}-error` : `${id}-help`}
        className="h-12 bg-background md:text-base"
        {...props}
      />
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        {help}
      </p>
      {error && <FormError id={`${id}-error`}>{error}</FormError>}
    </div>
  );
}

function FormError({
  id,
  children,
}: {
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <p id={id} role="alert" className="flex gap-2 text-sm text-destructive">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
