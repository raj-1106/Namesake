import Link from "next/link";
import { connection } from "next/server";
import { isAddress } from "@solana/kit";
import { Ban, CircleDashed, CircleHelp, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Address } from "../../components/namesake/address";
import { EnrichmentFacts } from "../../components/namesake/enrichment-facts";
import { Glossary } from "../../components/namesake/glossary";
import { SampleBadge } from "../../components/namesake/sample-banner";
import { TxLink } from "../../components/namesake/tx-link";
import { UnverifiedBadge } from "../../components/namesake/unverified-badge";
import { INVALID_MINT_MESSAGE } from "../../lib/copy";
import { relativeTime, utcTime } from "../../lib/format";
import {
  getMintReport,
  headlineDisown,
  verdict,
  type Disown,
  type MintReport,
} from "../../lib/namesake";

const NEUTRAL =
  "border-2 border-dashed border-zinc-500 bg-zinc-100 text-zinc-950 dark:bg-zinc-900 dark:text-zinc-50";

const OUTLINE_LINK = cn(
  buttonVariants({ variant: "outline" }),
  "h-11 w-full sm:w-auto sm:px-4"
);

export default async function MintPage({
  params,
}: {
  params: Promise<{ mint: string }>;
}) {
  const { mint } = await params;
  // Verdicts and relative times must be computed for each request.
  await connection();

  if (!isAddress(mint)) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-bold">Check a coin</h1>
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertTitle>Not a coin address</AlertTitle>
          <AlertDescription>{INVALID_MINT_MESSAGE}</AlertDescription>
        </Alert>
        <Link href="/check" className={OUTLINE_LINK}>
          Paste another address
        </Link>
      </div>
    );
  }

  const result = await getMintReport(mint).catch((error) => {
    console.error(error);
    return null;
  });

  if (!result) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Panel
          className={NEUTRAL}
          icon={TriangleAlert}
          title="We couldn't check this coin"
        >
          This is not a result. Try again before you decide anything.
        </Panel>
        {/* A full reload, so the check really runs again. */}
        <a href={`/mint/${mint}`} className={OUTLINE_LINK}>
          Try again
        </a>
      </div>
    );
  }

  const { data: report, sample } = result;

  if (sample && !report.seen) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Panel
          className={NEUTRAL}
          icon={CircleDashed}
          title="We haven't checked this coin"
          sample={sample}
        >
          This demo only knows made-up sample coins.
        </Panel>
        <Link href="/check" className={OUTLINE_LINK}>
          Check another coin
        </Link>
      </div>
    );
  }

  const disowns = [...report.disowns].sort((a, b) => b.blockTime - a.blockTime);
  const hasDisown = disowns.length > 0;

  return (
    <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-2">
      <div className="min-w-0 md:col-span-2">
        <Verdict report={report} sample={sample} />
      </div>
      {hasDisown && (
        <Card className="min-w-0">
          <CardHeader>
            <h2 className="text-base font-medium">Who disowned it</h2>
          </CardHeader>
          <CardContent className="divide-y">
            {disowns.map((disown) => (
              <DisownEntry key={disown.signature} disown={disown} />
            ))}
          </CardContent>
        </Card>
      )}
      <Card className={cn("min-w-0", !hasDisown && "md:col-span-2")}>
        <CardHeader>
          <h2 className="text-base font-medium">Coin facts</h2>
        </CardHeader>
        <CardContent className="space-y-2">
          <EnrichmentFacts enrichment={report.enrichment} />
          <div>
            <Glossary term="liquidity" />
            <Glossary term="developerHolding" />
            <Glossary term="developerWallet" />
          </div>
        </CardContent>
      </Card>
      <Card className="min-w-0 md:col-span-2">
        <CardHeader>
          <h2 className="text-base font-medium">Coin address</h2>
        </CardHeader>
        <CardContent className="space-y-2">
          <Address value={mint} label="coin address" />
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center">
              Show full address
            </summary>
            <p className="break-all font-mono">{mint}</p>
          </details>
          <Glossary term="mint" />
          <p>
            Compare this with the address of the coin you want to buy. Every
            character matters.
          </p>
        </CardContent>
      </Card>
      <div className="md:col-span-2">
        <Link href="/check" className={OUTLINE_LINK}>
          Check another coin
        </Link>
      </div>
    </div>
  );
}

function Panel({
  className,
  icon: Icon,
  title,
  coin,
  sample,
  children,
}: {
  className: string;
  icon: typeof Ban;
  title: string;
  coin?: string;
  sample?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("space-y-3 rounded-xl p-4 sm:p-6", className)}>
      {sample && <SampleBadge />}
      {coin && <p className="break-words text-sm font-medium">{coin}</p>}
      <div className="flex items-start gap-3">
        <Icon aria-hidden className="size-8 shrink-0" />
        <h1 className="min-w-0 break-words text-2xl font-bold">{title}</h1>
      </div>
      <p className="break-words text-base">{children}</p>
    </section>
  );
}

function Verdict({ report, sample }: { report: MintReport; sample: boolean }) {
  const coin =
    [report.symbol && `$${report.symbol}`, report.name]
      .filter(Boolean)
      .join(" · ") || "Unnamed coin";
  const kind = verdict(report);
  const creator = headlineDisown(report.disowns)?.creator;

  if (kind === "verified_disown" && creator) {
    return (
      <Panel
        coin={coin}
        sample={sample}
        className="border-2 border-red-700 bg-red-50 text-red-950 dark:border-red-400 dark:bg-red-950 dark:text-red-50"
        icon={Ban}
        title={`${creator.name} says this coin is not theirs`}
      >
        We checked by hand that the signing wallet belongs to @{creator.xHandle}{" "}
        on X. This tells you who the coin is not from. It does not tell you the
        coin is safe.
      </Panel>
    );
  }

  if (kind === "unverified_disown") {
    return (
      <Panel
        coin={coin}
        sample={sample}
        className="border-2 border-amber-600 bg-amber-50 text-amber-950 dark:border-amber-400 dark:bg-amber-950 dark:text-amber-50"
        icon={CircleHelp}
        title={
          creator
            ? `Unconfirmed claim: "not ${creator.name}'s coin"`
            : "A wallet says this coin is not theirs"
        }
      >
        {creator
          ? `A wallet says this coin is not ${creator.name}'s. We have not confirmed that the wallet belongs to @${creator.xHandle}, so treat this as a claim, not proof.`
          : "We don't know who controls this wallet, so treat this as a claim, not proof."}
      </Panel>
    );
  }

  return (
    <Panel
      coin={coin}
      sample={sample}
      className={NEUTRAL}
      icon={CircleDashed}
      title="No disown here. That does not mean it's safe."
    >
      No one has disowned this coin on Namesake. It may still be fake or risky,
      and no one is endorsing it. Namesake only records when a creator says a
      coin is not theirs.
    </Panel>
  );
}

function DisownEntry({ disown }: { disown: Disown }) {
  const { creator, wallet, blockTime, signature } = disown;
  const verified = creator?.handleVerified === true;
  return (
    <div className="space-y-2 py-3 first:pt-0 last:pb-0">
      <dl className="space-y-2">
        <Row label="Name">{creator?.name ?? "Not given"}</Row>
        {creator && <Row label="X handle">@{creator.xHandle}</Row>}
        <Row label="Identity">
          {verified ? "Wallet linked to X by our team" : <UnverifiedBadge />}
        </Row>
        <Row label="Signed by wallet">
          <Address value={wallet} label="wallet address" />
        </Row>
        <Row label="When">
          <time dateTime={new Date(blockTime * 1000).toISOString()}>
            {relativeTime(blockTime)} · {utcTime(blockTime)}
          </time>
        </Row>
      </dl>
      <div>
        <TxLink signature={signature} />
        <Glossary term="transaction" />
      </div>
      {!verified && <p>Anyone can sign with any wallet and type any name.</p>}
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
