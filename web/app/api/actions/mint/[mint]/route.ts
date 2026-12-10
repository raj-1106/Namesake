import {
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  isAddress,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import { getAddMemoInstruction } from "@solana-program/memo";
import {
  actionIcon,
  actionReply as reply,
  ACTION_HEADERS,
} from "../../../../lib/actions";
import { cluster, sampleMode, txUrl } from "../../../../lib/cluster";
import {
  ApiError,
  checkDisown,
  clientIpFrom,
  disownMemo,
  getHealth,
  getMintReport,
  headlineDisown,
  isSampleSignature,
  verdict,
  type DisownCheck,
  type MintReport,
} from "../../../../lib/namesake";
import { CLUSTER_URLS } from "../../../../lib/solana-client";

// The wording must never suggest a coin is safe or endorsed.
function summary(report: MintReport, sample: boolean) {
  if (sample && !report.seen) {
    return {
      label: "Not checked",
      description:
        "We haven't checked this coin. This demo only knows made-up sample coins.",
    };
  }
  const kind = verdict(report);
  const creator = headlineDisown(report.disowns)?.creator;
  if (kind === "verified_disown" && creator) {
    return {
      label: `Disowned by @${creator.xHandle}`,
      description: `@${creator.xHandle} says this coin is not theirs. We checked that this wallet was posted from that X account. We have not checked the name they gave (${creator.name}). This does not mean the coin is safe.`,
    };
  }
  if (kind === "unverified_disown") {
    const count = report.disowns.length;
    return {
      label: "No verified disown",
      description: `We have no disown for this coin from a wallet we have confirmed. ${count} unverified ${count === 1 ? "claim" : "claims"} (wallet not confirmed). This does not mean it is safe or endorsed.`,
    };
  }
  return {
    label: "No disown recorded",
    description:
      "No one has disowned this coin on Namesake. That does not mean it is safe or endorsed.",
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ mint: string }> }
) {
  const { mint } = await params;
  if (!isAddress(mint)) {
    return reply({ message: "That is not a Solana coin address." }, 400);
  }

  const result = await getMintReport(mint, clientIpFrom(request.headers)).catch(
    (error) => {
      console.error(error);
      return null;
    }
  );
  if (!result) {
    return reply({ message: "Couldn't check this coin right now." }, 502);
  }

  const { data: report, sample } = result;
  const { name, symbol } = report;
  const { label, description } = summary(report, sample);
  // Only a verified disown is linked.
  const headline = headlineDisown(report.disowns);
  const signature = headline?.creator?.handleVerified
    ? headline.signature
    : undefined;

  return reply({
    type: "action",
    icon: actionIcon(request),
    title: `Namesake: ${symbol ? `$${symbol} ` : ""}${name ?? "Unnamed coin"}`,
    label: sample ? `${label} (sample)` : label,
    description: [
      description,
      signature &&
        !isSampleSignature(signature) &&
        `Transaction: ${txUrl(signature)}`,
      sample && "Sample data.",
      !sample && (name || symbol) && "Data from CoinGecko.",
    ]
      .filter(Boolean)
      .join(" "),
    // Sample coins are made up, so there is nothing to sign.
    disabled: sample,
    links: {
      actions: [
        {
          type: "transaction",
          href: `/api/actions/mint/${mint}`,
          label: "Creators: disown this coin",
        },
      ],
    },
  });
}

const REFUSALS: Record<Exclude<DisownCheck["reason"], "ok">, string> = {
  no_profile: "This wallet has no Namesake profile.",
  no_match:
    "Fans would not see this: this coin's name, ticker and X handle don't match your profile.",
  unavailable: "We can't confirm right now; try again in a few minutes.",
};

// Builds the unsigned memo transaction, only for a disown fans would see.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ mint: string }> }
) {
  const { mint } = await params;
  if (!isAddress(mint)) {
    return reply({ message: "That is not a Solana coin address." }, 400);
  }
  const account = (await request.json().catch(() => null))?.account;
  if (typeof account !== "string" || !isAddress(account)) {
    return reply({ message: "That is not a Solana wallet address." }, 400);
  }
  if (sampleMode) {
    return reply(
      { message: "This is a sample demo. There is nothing to sign." },
      403
    );
  }

  let check: DisownCheck;
  try {
    ({ data: check } = await checkDisown(
      mint,
      account,
      clientIpFrom(request.headers)
    ));
  } catch (error) {
    if (error instanceof ApiError && error.code === "rate_limited") {
      return reply(
        { message: "Too many coin lookups. Try again in a minute." },
        429
      );
    }
    console.error(error);
    return reply({ message: REFUSALS.unavailable }, 503);
  }
  if (check.disowned) {
    return reply({ message: "You have already disowned this coin." }, 403);
  }
  if (!check.shown) {
    const reason = check.reason === "ok" ? "unavailable" : check.reason;
    const site =
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
      new URL(request.url).origin;
    return reply(
      {
        message:
          reason === "no_profile"
            ? `${REFUSALS.no_profile} Save your name at ${site}/creator first.`
            : REFUSALS[reason],
      },
      403
    );
  }

  // A server on another network could never record what gets signed here.
  const health = await getHealth().catch((error) => {
    console.error(error);
    return null;
  });
  if (!health) {
    return reply(
      {
        message:
          "We can't reach Namesake right now; try again in a few minutes.",
      },
      503
    );
  }
  if (health.cluster !== cluster) {
    return reply(
      {
        message:
          "Namesake's server is on a different Solana network right now, so this can't be recorded. Nothing was signed.",
      },
      503
    );
  }

  const rpc = createSolanaRpc(
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
      CLUSTER_URLS[cluster === "mainnet-beta" ? "mainnet" : "devnet"]
  );
  const blockhash = await rpc
    .getLatestBlockhash({ commitment: "confirmed" })
    .send()
    .catch((error) => {
      console.error(error);
      return null;
    });
  if (!blockhash) {
    return reply(
      { message: "Couldn't reach Solana. Try again in a few minutes." },
      503
    );
  }

  const signer = createNoopSigner(address(account));
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash.value, m),
    (m) =>
      appendTransactionMessageInstruction(
        getAddMemoInstruction({ memo: disownMemo(mint), signers: [signer] }),
        m
      )
  );

  return reply({
    type: "transaction",
    transaction: getBase64EncodedWireTransaction(compileTransaction(message)),
    message: `Sign to say this coin is not yours. This records: ${disownMemo(mint)}`,
    links: {
      next: { type: "post", href: `/api/actions/mint/${mint}/recorded` },
    },
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}
