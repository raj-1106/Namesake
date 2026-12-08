"use client";

import { useEffect, useRef, useState } from "react";
import {
  assertIsSendableTransaction,
  assertIsTransactionWithBlockhashLifetime,
  getSignatureFromTransaction,
  isSolanaError,
  sendAndConfirmTransactionFactory,
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE,
  type Signature,
} from "@solana/kit";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import { Ban, LoaderCircle, Wallet } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { useAppClient } from "../../lib/client-provider";
import { cluster, sampleMode } from "../../lib/cluster";
import { isWalletRejection } from "../../lib/errors";
import {
  ApiError,
  disownMemo,
  getHealth,
  recordDisown,
  type Creator,
  type Disown,
} from "../../lib/namesake";
import { Address } from "./address";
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
  nofunds: `Your wallet needs about 0.001 SOL on Solana ${cluster === "devnet" ? "devnet" : "mainnet"} to pay the network fee. Nothing was signed or recorded.`,
};

// Covers the fee and the balance a wallet must keep to stay open.
const MIN_LAMPORTS = BigInt(1_000_000);

export function DisownButton({
  mint,
  disown,
  creator,
}: {
  mint: string;
  disown: Disown | null;
  creator: Creator;
}) {
  const client = useAppClient();
  const connected = useConnectedWallet(client);
  const [state, setState] = useState<State>({ step: "idle" });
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

  useEffect(() => {
    if (state.step === "confirm") titleRef.current?.focus();
    if (state.step === "idle" && restoreFocus.current) {
      restoreFocus.current = false;
      idleRef.current?.focus();
    }
  }, [state.step]);

  function cancel() {
    restoreFocus.current = true;
    setState({ step: "idle" });
  }

  // The API may not see a fresh transaction yet, so tx_not_found is retried.
  async function record(signature: Signature) {
    for (let attempt = 0; ; attempt++) {
      try {
        const { data } = await recordDisown(signature);
        setState({ step: "recorded", disown: data });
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
      await sendAndConfirmTransactionFactory({
        rpc: client.rpc,
        rpcSubscriptions: client.rpcSubscriptions,
      })(transaction, { commitment: "confirmed" });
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

  return (
    <div className="w-full min-w-0 space-y-3">
      <div
        role="status"
        className={cn(
          "space-y-2",
          state.step === "recorded" &&
            "rounded-xl border-2 border-success-border bg-success-surface p-4"
        )}
      >
        {recorded && (
          <p
            className={cn(
              "flex flex-wrap items-center gap-2",
              state.step === "recorded"
                ? "font-heading text-2xl font-extrabold text-success"
                : "gap-x-1.5 rounded-lg border border-border bg-card px-3 py-1 font-medium"
            )}
          >
            <Ban
              aria-hidden
              className={state.step === "recorded" ? "size-5" : "size-4"}
            />
            {state.step !== "recorded" ? (
              <>
                Disowned <span aria-hidden>·</span>
              </>
            ) : (
              !sampleMode && "Said. Disowned."
            )}
            {state.step === "recorded" && sampleMode && (
              <span className="min-w-0 flex-1">
                Said. Disowned. (Simulated: nothing was signed or sent.)
              </span>
            )}{" "}
            {!(state.step === "recorded" && sampleMode) && (
              <TxLink signature={recorded.signature}>view transaction</TxLink>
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
            Post your wallet address from @{creator.xHandle} to get verified.
          </p>
          <Address value={creator.wallet} label="wallet address" />
        </div>
      )}

      {!recorded && state.step === "idle" && (
        <div className="space-y-1">
          <p className="poster text-xl text-foreground">Say my name</p>
          <Button
            ref={idleRef}
            type="button"
            className="h-12 w-full text-base"
            onClick={() => setState({ step: "confirm" })}
          >
            <Ban aria-hidden />
            Disown this mint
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
            Say this coin is not yours?
          </h3>
          <p>This exact text will be recorded:</p>
          <code className="block break-all rounded-md border border-border bg-muted p-3 font-mono text-sm">
            {disownMemo(mint)}
          </code>
          <p>
            It is a public record on Solana that anyone can see, and you
            can&apos;t delete it. Namesake shows your name and @handle beside
            it, marked Unverified until we check your wallet.
            {!sampleMode && " You pay a small network fee."} No coins are moved.
          </p>
          {cluster === "devnet" && !sampleMode && (
            <p>Network: Solana devnet (test network).</p>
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
          {signingOff && (
            <p role="alert" className="text-destructive">
              {signingOff}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="destructive"
              className="h-14 bg-foreground text-base font-semibold text-background shadow-[0_3px_0_0_var(--input)] hover:bg-foreground/90 active:shadow-none motion-safe:active:translate-y-[3px] dark:bg-foreground dark:hover:bg-foreground/90 sm:flex-1"
              onClick={signAndRecord}
              disabled={signingOff !== null}
            >
              {sampleMode ? "Simulate signing (sample)" : "Sign and record"}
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
            onClick={() => setState({ step: "confirm" })}
          >
            Try again
          </Button>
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
        </div>
      )}
    </div>
  );
}
