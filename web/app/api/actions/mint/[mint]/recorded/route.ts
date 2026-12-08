import { isAddress, isSignature } from "@solana/kit";
import {
  actionIcon,
  actionReply as reply,
  ACTION_HEADERS,
} from "../../../../../lib/actions";
import { sampleMode, txUrl } from "../../../../../lib/cluster";
import {
  ApiError,
  recordDisown,
  type Disown,
} from "../../../../../lib/namesake";

function completed(
  request: Request,
  title: string,
  label: string,
  description: string
) {
  return reply({
    type: "completed",
    icon: actionIcon(request),
    title,
    label,
    description,
  });
}

function verification({ creator }: Disown): string {
  if (creator?.handleVerified) return "Your wallet is verified.";
  const from = creator ? `@${creator.xHandle}` : "your X account";
  return `It is marked Unverified until we check your wallet. To get verified, post your wallet address from ${from}.`;
}

// The callback a Blink client makes once the disown transaction is confirmed.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ mint: string }> }
) {
  const { mint } = await params;
  if (!isAddress(mint)) {
    return reply({ message: "That is not a Solana coin address." }, 400);
  }
  const signature = (await request.json().catch(() => null))?.signature;
  if (typeof signature !== "string" || !isSignature(signature)) {
    return reply({ message: "That is not a transaction signature." }, 400);
  }
  if (sampleMode) {
    return reply(
      { message: "This is a sample demo. Nothing was recorded." },
      403
    );
  }

  // The API may not see a fresh transaction yet, so tx_not_found is retried.
  for (let attempt = 0; ; attempt++) {
    try {
      const { data } = await recordDisown(signature);
      // The signature may belong to a disown of some other coin.
      if (data.mint !== mint) {
        return completed(
          request,
          "Namesake: different coin",
          "Different coin recorded",
          `That transaction recorded a disown for a different coin, ${data.mint}, not for this one. Transaction: ${txUrl(signature)}`
        );
      }
      return completed(
        request,
        "Namesake: disown recorded",
        "Disown recorded",
        `The Namesake server read the disown of coin ${data.mint} back from Solana. ${verification(data)} Transaction: ${txUrl(signature)}`
      );
    } catch (error) {
      const notFound =
        error instanceof ApiError && error.code === "tx_not_found";
      if (notFound && attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        continue;
      }
      console.error(error);
      // Only a refusal from the API is final. Anything else may still record.
      if (!notFound && error instanceof ApiError && error.status < 500) {
        return reply({ message: error.message }, error.status);
      }
      return completed(
        request,
        "Namesake: disown not recorded yet",
        "Not recorded yet",
        `We couldn't record it yet, so Namesake does not show it. Check the transaction on Solana: ${txUrl(signature)} If it went through and this coin still shows no disown in a few minutes, disown it again from Namesake (this costs another small fee).`
      );
    }
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}
