import { isAddress } from "@solana/kit";
import { ACTION_HEADERS } from "../../../../lib/actions";
import { txUrl } from "../../../../lib/cluster";
import {
  getMintReport,
  headlineDisown,
  isSampleSignature,
  verdict,
  type MintReport,
} from "../../../../lib/namesake";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: ACTION_HEADERS });
}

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
      label: `Disowned by ${creator.name}`,
      description: `${creator.name} (@${creator.xHandle}) says this coin is not theirs. Their wallet is linked to their X account, checked by hand. This does not mean the coin is safe.`,
    };
  }
  if (kind === "unverified_disown") {
    const owner = creator ? `${creator.name}'s` : "theirs";
    return {
      label: "Unverified disown claim",
      description: `A wallet says this coin is not ${owner}. Not confirmed, so treat it as a claim.`,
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

  const result = await getMintReport(mint).catch((error) => {
    console.error(error);
    return null;
  });
  if (!result) {
    return reply({ message: "Couldn't check this coin right now." }, 502);
  }

  const { data: report, sample } = result;
  const { name, symbol } = report;
  const { label, description } = summary(report, sample);
  const signature = headlineDisown(report.disowns)?.signature;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");

  return reply({
    type: "action",
    icon: new URL("/blink-icon.svg", siteUrl || request.url).toString(),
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
    // Read-only: there is nothing to sign, so no links and no POST.
    disabled: true,
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}
