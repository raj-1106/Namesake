"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  assertIsSendableTransaction,
  assertIsTransactionWithBlockhashLifetime,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  isSolanaError,
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE,
  type Signature,
} from "@solana/kit";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import {
  Ban,
  CircleDashed,
  CircleHelp,
  ExternalLink,
  LoaderCircle,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAppClient } from "../../lib/client-provider";
import { cluster, sampleMode } from "../../lib/cluster";
import { VERIFY_HANDLE } from "../../lib/copy";
import { isWalletRejection } from "../../lib/errors";
import {
  ApiError,
  checkDisown,
  disownMemo,
  getHealth,
  recordDisown,
  type Creator,
  type Disown,
  type DisownCheck,
} from "../../lib/namesake";
import { Address } from "./address";
import { DevnetNotice } from "./devnet-notice";
import { TxLink } from "./tx-link";
import { UnverifiedBadge } from "./unverified-badge";

type State =
  | {
      step:
        | "idle"
        | "confirm"
        | "waiting"
        | "sending"
        | "rejected"
        | "failed"
        | "nofunds";
    }
  | { step: "unconfirmed" | "checking"; signature: Signature }
  | { step: "recorded"; disown: Disown };

const ERRORS = {
  rejected: "You cancelled in your wallet. Nothing was recorded.",
  failed: "The transaction failed. The coin is not marked as disowned.",
  nofunds: `Your wallet needs about 0.001 SOL on Solana ${cluster === "devnet" ? "devnet" : "mainnet"} for the fee. Nothing was signed.`,
};

type Check = DisownCheck["reason"] | "already" | "rate_limited";

// What the confirm step says about whether fans would see the disown.
const CHECKS: Record<
  Exclude<Check, "ok"> | "loading" | "verified" | "unverified",
  { icon: typeof Ban; text: string; link?: string; retry?: boolean }
> = {
  loading: {
    icon: LoaderCircle,
    text: "Checking whether fans would see this…",
  },
  verified: {
    icon: Ban,
    text: "Fans who check this coin will see your disown first.",
  },
  unverified: {
    icon: CircleHelp,
    text: "Fans will see this as an unverified claim, folded under the main result, until we check your wallet.",
  },
  no_profile: {
    icon: CircleDashed,
    text: "Fans won't see this: this wallet has no saved profile.",
    link: "Save your name",
  },
  no_match: {
    icon: CircleDashed,
    text: "Fans won't see this: the coin's name, ticker and X handle don't match what you watch. If it uses a ticker you didn't list, add it.",
    link: "Edit your profile",
  },
  unavailable: {
    icon: TriangleAlert,
    text: "We can't confirm right now; try again in a few minutes.",
    retry: true,
  },
  rate_limited: {
    icon: TriangleAlert,
    text: "Too many checks just now. Wait a minute, then check again.",
    retry: true,
  },
  already: {
    icon: Ban,
    text: "Already recorded. You have disowned this coin, so there is nothing to sign.",
  },
};

// Opens X's compose window only. The app posts nothing.
function shareUrl(mint: string): string {
  const text =
    cluster === "devnet"
      ? "Said. Disowned.\n\nI left a public record that this coin isn't mine (Solana devnet test record):"
      : "Said. Disowned.\n\nI left a public record that this coin isn't mine:";
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(`${window.location.origin}/mint/${mint}`)}`;
}

// Covers the fee and the balance a wallet must keep to stay open.
const MIN_LAMPORTS = BigInt(1_000_000);

export function DisownButton({
  mint,
  disown,
  creator,
  initialStep = "idle",
  onCancel,
  onDone,
}: {
  mint: string;
  disown: Disown | null;
  creator: Creator;
  initialStep?: "idle" | "confirm";
  // Replaces the return to the idle button.
  onCancel?: () => void;
  // Called once the disown is recorded.
  onDone?: () => void;
}) {
  const client = useAppClient();
  const connected = useConnectedWallet(client);
  const [state, setState] = useState<State>({ step: initialStep });
  // Undefined while the check is running.
  const [check, setCheck] = useState<Check>();
  const checkId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const idleRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  // Why signing is off: null when it is on, undefined while still checking.
  const [signingOff, setSigningOff] = useState<string | null | undefined>(
    sampleMode ? null : undefined
  );

  useEffect(() => {
    if (sampleMode) return;
    getHealth().then(
      ({ cluster: server }) =>
        setSigningOff(
          server === cluster
            ? null
            : `Signing is off: the server checks ${server} but this app uses ${cluster}.`
        ),
      (error) => {
        console.error(error);
        setSigningOff("Signing is off: couldn't reach the Namesake server.");
      }
    );
  }, []);

  // Runs on each entry into the confirm step, each with a new state object.
  useEffect(() => {
    if (state.step !== "confirm") return;
    let stale = false;
    checkDisown(mint, creator.wallet).then(
      ({ data }) => {
        if (stale) return;
        setCheck(data.disowned ? "already" : data.shown ? "ok" : data.reason);
      },
      (error) => {
        console.error(error);
        if (stale) return;
        const limited =
          error instanceof ApiError && error.code === "rate_limited";
        setCheck(limited ? "rate_limited" : "unavailable");
      }
    );
    return () => {
      stale = true;
    };
  }, [state, mint, creator.wallet]);

  useEffect(() => {
    if (state.step === "confirm") titleRef.current?.focus();
    if (state.step === "idle" && restoreFocus.current) {
      restoreFocus.current = false;
      idleRef.current?.focus();
    }
  }, [state.step]);

  function openConfirm() {
    setCheck(undefined);
    setState({ step: "confirm" });
  }

  function cancel() {
    if (onCancel) {
      onCancel();
      return;
    }
    restoreFocus.current = true;
    setState({ step: "idle" });
  }

  // The API may not see a fresh transaction yet, so tx_not_found is retried.
  async function record(signature: Signature) {
    for (let attempt = 0; ; attempt++) {
      try {
        const { data } = await recordDisown(signature);
        setState({ step: "recorded", disown: data });
        onDone?.();
        return;
      } catch (error) {
        const notFound =
          error instanceof ApiError && error.code === "tx_not_found";
        if (notFound && attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          continue;
        }
        console.error(error);
        // Only a refusal from the API is final. Anything else may still record.
        const refused =
          !notFound && error instanceof ApiError && error.status < 500;
        setState(
          refused ? { step: "failed" } : { step: "unconfirmed", signature }
        );
        return;
      }
    }
  }

  // Polls over HTTP: the WebSocket is not needed and can fail on its own.
  async function confirmOverHttp(signature: Signature) {
    for (let i = 0; i < 30; i++) {
      const { value } = await client.rpc
        .getSignatureStatuses([signature])
        .send();
      const status = value[0];
      if (status?.err) throw new Error("Transaction failed on chain");
      if (
        status?.confirmationStatus === "confirmed" ||
        status?.confirmationStatus === "finalized"
      )
        return;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    throw new Error("Not confirmed in time");
  }

  // Signing and sending are separate calls so each step can be shown.
  async function signAndRecord() {
    if (sampleMode) {
      const id = Math.random().toString(36).slice(2);
      await record(`SAMPLE_sim_${id}` as Signature);
      return;
    }
    const signer = connected?.signer;
    if (!signer) {
      setState({ step: "failed" });
      return;
    }
    setState({ step: "waiting" });
    try {
      const { value } = await client.rpc.getBalance(signer.address).send();
      if (value < MIN_LAMPORTS) {
        setState({ step: "nofunds" });
        return;
      }
    } catch (error) {
      // Not knowing the balance is no reason to block signing.
      console.error(error);
    }
    let signature: Signature | undefined;
    try {
      const { context } = await client.signTransaction(
        client.memo.instructions.addMemo({
          memo: disownMemo(mint),
          signers: [signer],
        })
      );
      const { transaction } = context;
      assertIsSendableTransaction(transaction);
      assertIsTransactionWithBlockhashLifetime(transaction);
      setState({ step: "sending" });
      signature = getSignatureFromTransaction(transaction);
      await client.rpc
        .sendTransaction(getBase64EncodedWireTransaction(transaction), {
          encoding: "base64",
        })
        .send();
      await confirmOverHttp(signature);
    } catch (error) {
      console.error(error);
      if (!signature) {
        setState({ step: isWalletRejection(error) ? "rejected" : "failed" });
        return;
      }
      if (
        isSolanaError(
          error,
          SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE
        )
      ) {
        setState({ step: "failed" });
        return;
      }
      // It may have reached the network, so never invite a second signature.
      setState({ step: "unconfirmed", signature });
      return;
    }
    await record(signature);
  }

  const recorded = state.step === "recorded" ? state.disown : disown;
  const unverified =
    state.step === "recorded" &&
    !(state.disown.creator ?? creator).handleVerified;
  const shown =
    check === "ok"
      ? creator.handleVerified
        ? "verified"
        : "unverified"
      : (check ?? "loading");
  const { icon: CheckIcon, text, link, retry } = CHECKS[shown];
  // A host that opened the panel has no idle button to fall back to.
  const close = onCancel && (
    <Button
      type="button"
      variant="outline"
      className="h-auto min-h-11 w-full py-2 whitespace-normal"
      onClick={onCancel}
    >
      {state.step === "unconfirmed"
        ? "Close (don't disown this coin again until the transaction shows)"
        : "Close"}
    </Button>
  );

  return (
    <div className="w-full min-w-0 space-y-3">
      <div
        role="status"
        data-testid={state.step === "recorded" ? "disown-recorded" : undefined}
        className={
          state.step === "recorded"
            ? "space-y-4 rounded-xl border-2 border-success-border bg-success-surface p-5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
            : "space-y-2"
        }
      >
        {state.step === "recorded" && (
          <>
            <p className="flex flex-wrap items-center gap-2 font-heading text-3xl font-extrabold text-success">
              <Ban aria-hidden className="size-6" />
              {sampleMode ? "Said. Disowned. (Simulated.)" : "Said. Disowned."}
            </p>
            <p>
              {sampleMode
                ? "Nothing was signed or sent. This only shows how it works."
                : "It's on Solana. Anyone who checks this coin can now see it."}
            </p>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">What was recorded</p>
              <code className="block break-all rounded-md border border-border bg-card p-3 font-mono text-sm">
                {sampleMode ? disownMemo(mint) : state.disown.memo}
              </code>
              <TxLink signature={state.disown.signature}>
                View transaction
              </TxLink>
            </div>
            {!sampleMode && (
              <DevnetNotice>
                Devnet test record. It shows on the coin page, but it is not a
                mainnet record.
              </DevnetNotice>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link
                href={`/mint/${mint}`}
                className={cn(buttonVariants(), "h-12 sm:flex-1")}
              >
                See what fans see
              </Link>
              {!sampleMode && (
                <a
                  data-testid="share-on-x"
                  href={shareUrl(mint)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    buttonVariants({ variant: "outline" }),
                    "h-12 sm:flex-1"
                  )}
                >
                  Share on X
                  <ExternalLink aria-hidden className="size-4" />
                </a>
              )}
            </div>
          </>
        )}
        {state.step !== "recorded" && recorded && (
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-2 rounded-lg border border-border bg-card px-3 py-1 font-medium">
            <Ban aria-hidden className="size-4" />
            Disowned <span aria-hidden>·</span>{" "}
            <TxLink signature={recorded.signature}>view transaction</TxLink>
            {!sampleMode && (
              <>
                <span aria-hidden>·</span>
                <a
                  data-testid="share-on-x-row"
                  href={shareUrl(mint)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-1 underline underline-offset-4"
                >
                  Share on X
                  <ExternalLink aria-hidden className="size-4" />
                </a>
              </>
            )}
          </p>
        )}
        {state.step === "waiting" && (
          <p className="flex items-center gap-2">
            <Wallet aria-hidden className="size-4 shrink-0" />
            Approve the request in your wallet.
          </p>
        )}
        {(state.step === "sending" || state.step === "checking") && (
          <p className="flex items-center gap-2">
            <LoaderCircle
              aria-hidden
              className="size-4 shrink-0 motion-safe:animate-spin"
            />
            Sending. Keep this page open.
          </p>
        )}
        {state.step === "unconfirmed" && (
          <p>Sent, but not confirmed yet. Don&apos;t sign again yet.</p>
        )}
      </div>

      {unverified && (
        <div className="space-y-2 rounded-lg border border-border bg-card p-4">
          <UnverifiedBadge />
          <p className="break-words">
            Fans see this as Unverified. To get verified, post this
            wallet&apos;s address from @{creator.xHandle}, then send the post
            link to{" "}
            <a
              href={`https://x.com/${VERIFY_HANDLE}`}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              @{VERIFY_HANDLE}
            </a>{" "}
            on X (DM or reply). We check it by hand, with no promised time.
          </p>
          <Address value={creator.wallet} label="wallet address" />
        </div>
      )}

      {!recorded && state.step === "idle" && (
        <div className="space-y-1">
          <Button
            ref={idleRef}
            type="button"
            className="h-12 w-full text-base"
            onClick={openConfirm}
          >
            <Ban aria-hidden />
            Disown this coin
          </Button>
        </div>
      )}

      {state.step === "confirm" && (
        <div
          className="space-y-4 rounded-xl border-2 border-foreground/70 bg-card p-4"
          onKeyDown={(e) => {
            if (e.key === "Escape") cancel();
          }}
        >
          <h3 ref={titleRef} tabIndex={-1} className="poster text-2xl">
            Disown this coin?
          </h3>
          <p>This exact text goes on Solana:</p>
          <code className="block break-all rounded-md border border-border bg-muted p-3 font-mono text-sm">
            {disownMemo(mint)}
          </code>
          <p>
            Anyone can see it and you can&apos;t delete it. Fans will see your
            name and @handle next to it
            {!creator.handleVerified &&
              ", marked Unverified until we check your wallet"}
            . No coins move.
          </p>
          {cluster === "devnet" && !sampleMode && (
            <p>
              Network: Solana devnet (test network). The fee is free test SOL.
            </p>
          )}
          {cluster === "mainnet-beta" && !sampleMode && (
            <p>Network: Solana mainnet. This costs a small real fee.</p>
          )}
          {sampleMode && (
            <p>
              Sample mode: nothing is signed or sent. This only shows how
              disowning works.
            </p>
          )}
          <div className="space-y-2">
            <div role="status">
              <p
                id={checkId}
                className={cn(
                  "flex items-start gap-2 rounded-lg border bg-muted p-3 break-words",
                  (link || retry) && "border-2 border-dashed border-input"
                )}
              >
                <CheckIcon
                  aria-hidden
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    shown === "loading" && "motion-safe:animate-spin"
                  )}
                />
                {text}
              </p>
            </div>
            {link && (
              <Link
                href="/creator?edit"
                className="inline-flex h-11 items-center underline underline-offset-4"
              >
                {link}
              </Link>
            )}
            {retry && (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                onClick={() => {
                  // This button goes away, so focus must stay in the panel.
                  titleRef.current?.focus();
                  openConfirm();
                }}
              >
                Check again
              </Button>
            )}
          </div>
          {signingOff && (
            <p role="alert" className="text-destructive">
              {signingOff}
            </p>
          )}
          {check === "already" ? (
            <Button
              type="button"
              variant="outline"
              className="h-14 w-full"
              onClick={cancel}
            >
              Close
            </Button>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="destructive"
                className="h-14 bg-foreground text-base font-semibold text-background shadow-[0_3px_0_0_var(--input)] hover:bg-foreground/90 active:shadow-none motion-safe:active:translate-y-[3px] dark:bg-foreground dark:hover:bg-foreground/90 sm:flex-1"
                onClick={signAndRecord}
                disabled={check !== "ok" || signingOff !== null}
                aria-describedby={checkId}
              >
                {sampleMode ? "Simulate signing (sample)" : "Sign and disown"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-14 sm:flex-1"
                onClick={cancel}
              >
                Cancel
              </Button>
            </div>
          )}
        </div>
      )}

      {(state.step === "rejected" ||
        state.step === "failed" ||
        state.step === "nofunds") && (
        <div className="space-y-2">
          <p role="alert" className="text-destructive">
            {ERRORS[state.step]}
          </p>
          {state.step === "nofunds" && cluster === "devnet" && (
            <p>
              Test SOL is free at{" "}
              <a
                href="https://faucet.solana.com"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                faucet.solana.com
              </a>
              .
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={openConfirm}
          >
            Try again
          </Button>
          {close}
        </div>
      )}

      {state.step === "unconfirmed" && (
        <div className="space-y-2">
          <TxLink signature={state.signature} />
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={() => {
              setState({ step: "checking", signature: state.signature });
              void record(state.signature);
            }}
          >
            Check again
          </Button>
          {close}
        </div>
      )}
    </div>
  );
}
