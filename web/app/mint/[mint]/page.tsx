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
  "border-2 border-dashed border-stone-500 bg-stone-100 text-stone-950 dark:bg-stone-900 dark:text-stone-50";

const OUTLINE_LINK = cn(
  buttonVariants({ variant: "outline" }),
  "h-12 w-full sm:w-auto sm:px-4"
);

// "Who disowned it" chain: wallet, name, identity.
const NODE = "relative pb-6 pl-8 last:pb-0";
const DOT = "absolute left-0 top-1 size-4 rounded-full";
const CONNECTOR = "absolute left-[7px] top-6 w-0.5";
const BROKEN = "border-amber-600 dark:border-amber-400";
const SLASH =
  "absolute left-0 h-0.5 w-4 -rotate-[20deg] bg-amber-600 dark:bg-amber-400";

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
        <h1 className="poster text-4xl sm:text-5xl">Check a coin</h1>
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
    <div className="mx-auto grid max-w-3xl gap-5 md:grid-cols-2">
      <div className="min-w-0 md:col-span-2">
        <Verdict report={report} sample={sample} />
      </div>
      {hasDisown && (
        <Card className="min-w-0 shadow-sm [--card-spacing:--spacing(5)]">
          <CardHeader>
            <h2 className="poster text-2xl">Who disowned it</h2>
          </CardHeader>
          <CardContent className="divide-y">
            {disowns.map((disown) => (
              <DisownEntry key={disown.signature} disown={disown} />
            ))}
          </CardContent>
        </Card>
      )}
      <Card
        className={cn(
          "min-w-0 shadow-sm [--card-spacing:--spacing(5)]",
          !hasDisown && "md:col-span-2"
        )}
      >
        <CardHeader>
          <h2 className="poster text-2xl">Coin facts</h2>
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
      <Card className="min-w-0 shadow-sm [--card-spacing:--spacing(5)] md:col-span-2">
        <CardHeader>
          <h2 className="poster text-2xl">Coin address</h2>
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
  flag,
  footer,
  children,
}: {
  className: string;
  icon: typeof Ban;
  title: string;
  coin?: string;
  sample?: boolean;
  flag?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn("space-y-4 rounded-xl p-5 shadow-sm sm:p-8", className)}
    >
      {sample && <SampleBadge />}
      {coin && <p className="break-words font-mono text-sm">{coin}</p>}
      {flag && <div>{flag}</div>}
      <div className="flex items-start gap-3">
        <Icon aria-hidden className="size-9 shrink-0" />
        <h1 className="min-w-0 break-words text-4xl font-extrabold leading-[1] sm:text-5xl">
          {title}
        </h1>
      </div>
      <p className="break-words text-base">{children}</p>
      {footer && (
        <p className="border-t border-current/30 pt-3 font-semibold">
          {footer}
        </p>
      )}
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
        flag={
          <UnverifiedBadge className="h-8 px-3 text-sm font-semibold uppercase tracking-wider" />
        }
        footer="Namesake does not tell you whether a coin is safe."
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
    <div className="space-y-3 py-3 first:pt-0 last:pb-0">
      <ol>
        <li className={NODE}>
          <span aria-hidden className={cn(DOT, "bg-foreground")} />
          <span aria-hidden className={cn(CONNECTOR, "bottom-0 bg-input")} />
          <dl className="space-y-2">
            <Row label="Signed by wallet">
              <Address value={wallet} label="wallet address" />
            </Row>
            <Row label="When">
              <time dateTime={new Date(blockTime * 1000).toISOString()}>
                {relativeTime(blockTime)} · {utcTime(blockTime)}
              </time>
            </Row>
          </dl>
          <div className="mt-2">
            <TxLink signature={signature} />
            <Glossary term="transaction" />
          </div>
        </li>
        <li className={NODE}>
          <span aria-hidden className={cn(DOT, "bg-foreground")} />
          {verified ? (
            <span aria-hidden className={cn(CONNECTOR, "bottom-0 bg-input")} />
          ) : (
            // The chain breaks here: nothing ties the name to a real identity.
            <>
              <span
                aria-hidden
                className={cn(
                  CONNECTOR,
                  "bottom-5 w-0 border-l-2 border-dashed",
                  BROKEN
                )}
              />
              <span aria-hidden className={cn(SLASH, "bottom-3")} />
              <span aria-hidden className={cn(SLASH, "bottom-1.5")} />
            </>
          )}
          <dl className="space-y-2">
            <Row label="Name">{creator?.name ?? "Not given"}</Row>
            {creator && <Row label="X handle">@{creator.xHandle}</Row>}
          </dl>
        </li>
        <li className={NODE}>
          <span
            aria-hidden
            className={cn(
              DOT,
              verified
                ? "bg-foreground"
                : cn("border-2 border-dashed bg-card", BROKEN)
            )}
          />
          <dl>
            <Row label="Identity">
              {verified ? (
                "Wallet linked to X by our team"
              ) : (
                <UnverifiedBadge />
              )}
            </Row>
          </dl>
        </li>
      </ol>
      {!verified && (
        <p className="rounded-lg bg-muted p-3">
          Anyone can sign with any wallet and type any name.
        </p>
      )}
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
