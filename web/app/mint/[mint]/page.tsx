import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { isAddress } from "@solana/kit";
import { Ban, ChevronDown, CircleDashed, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Address } from "../../components/namesake/address";
import { CopyCommand } from "../../components/namesake/copy-command";
import { DevnetNotice } from "../../components/namesake/devnet-notice";
import { EnrichmentFacts } from "../../components/namesake/enrichment-facts";
import { Glossary } from "../../components/namesake/glossary";
import { SampleBadge } from "../../components/namesake/sample-banner";
import { TxLink } from "../../components/namesake/tx-link";
import { UnverifiedBadge } from "../../components/namesake/unverified-badge";
import {
  INVALID_MINT_MESSAGE,
  NO_DISOWN_BODY,
  NO_DISOWN_TITLE,
  UNVERIFIED_BODY,
  UNVERIFIED_BODY_MANY,
  UNVERIFIED_TITLE,
} from "../../lib/copy";
import { sampleMode } from "../../lib/cluster";
import { relativeTime, utcTime } from "../../lib/format";
import {
  clientIpFrom,
  getMintReport,
  headlineDisown,
  verdict,
  type Disown,
  type MintReport,
} from "../../lib/namesake";

const SAFETY_LINE = "Namesake does not tell you whether a coin is safe.";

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
        <h1 className="poster text-4xl sm:text-6xl">Check a coin</h1>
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

  const result = await getMintReport(mint, clientIpFrom(await headers())).catch(
    (error) => {
      console.error(error);
      return null;
    }
  );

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
  const verified = disowns.filter((d) => d.creator?.handleVerified === true);
  const claims = disowns.filter((d) => d.creator?.handleVerified !== true);
  const hasVerified = verified.length > 0;

  return (
    <div className="mx-auto grid max-w-3xl gap-5 md:grid-cols-2">
      <p className="min-w-0 text-sm text-muted-foreground md:col-span-2">
        Namesake shows whether the real person has disowned this coin.{" "}
        <Link href="/#how-it-works" className="underline">
          How it works
        </Link>
      </p>
      <div className="min-w-0 md:col-span-2">
        <Verdict report={report} sample={sample} />
      </div>
      {claims.length > 0 && (
        <details className="group min-w-0 rounded-lg border border-border bg-muted md:col-span-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-4 py-2 font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
            {claims.length} unverified{" "}
            {claims.length === 1 ? "claim" : "claims"}
            <ChevronDown
              aria-hidden
              className="size-4 shrink-0 group-open:rotate-180"
            />
          </summary>
          <div className="space-y-3 px-4 pb-4">
            <p className="text-sm text-muted-foreground">
              {claims.length === 1
                ? "This wallet signed"
                : "These wallets signed"}{" "}
              &quot;not mine&quot;. Anyone can type any name, so we haven&apos;t
              confirmed who.
            </p>
            <div className="divide-y rounded-lg border-2 border-amber-600 bg-card p-4 dark:border-amber-400">
              {claims.map((disown) => (
                <DisownEntry key={disown.signature} disown={disown} />
              ))}
            </div>
          </div>
        </details>
      )}
      {hasVerified && (
        <Card className="min-w-0 shadow-sm [--card-spacing:--spacing(5)]">
          <CardHeader>
            <h2 className="poster text-2xl">Who disowned it</h2>
          </CardHeader>
          <CardContent className="divide-y">
            {verified.map((disown) => (
              <DisownEntry key={disown.signature} disown={disown} />
            ))}
          </CardContent>
        </Card>
      )}
      <Card
        className={cn(
          "min-w-0 shadow-sm [--card-spacing:--spacing(5)]",
          !hasVerified && "md:col-span-2"
        )}
      >
        <CardHeader>
          <h2 className="poster text-2xl">Coin facts</h2>
          <p className="text-sm text-muted-foreground">
            From CoinGecko: liquidity, buyers and developer sales for this exact
            coin.
          </p>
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
  footer,
  children,
}: {
  className: string;
  icon: typeof Ban;
  title: string;
  coin?: string;
  sample?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn("space-y-4 rounded-xl p-5 shadow-sm sm:p-8", className)}
    >
      {sample && <SampleBadge />}
      {coin && <p className="break-words font-mono text-sm">{coin}</p>}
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

// Says whether the coin's own X account is the one that disowned it.
function coinHandleNote(coinHandle: string | null | undefined, handle: string) {
  if (!coinHandle) return "CoinGecko lists no X account for this coin.";
  return coinHandle.toLowerCase() === handle.toLowerCase()
    ? "This coin lists the same X account."
    : `This coin lists a different X account: @${coinHandle}.`;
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
        footer={SAFETY_LINE}
        title={`@${creator.xHandle} says this coin is not theirs`}
      >
        We checked that @{creator.xHandle} posted this wallet&apos;s address.
        The name they gave is “{creator.name}”. We have not checked the name.{" "}
        {coinHandleNote(report.enrichment?.twitterHandle, creator.xHandle)}
      </Panel>
    );
  }

  if (kind === "unverified_disown") {
    return (
      <Panel
        coin={coin}
        sample={sample}
        className={NEUTRAL}
        icon={CircleDashed}
        footer={SAFETY_LINE}
        title={UNVERIFIED_TITLE}
      >
        {report.disowns.length === 1 ? UNVERIFIED_BODY : UNVERIFIED_BODY_MANY}
      </Panel>
    );
  }

  return (
    <Panel
      coin={coin}
      sample={sample}
      className={NEUTRAL}
      icon={CircleDashed}
      footer={SAFETY_LINE}
      title={NO_DISOWN_TITLE}
    >
      {NO_DISOWN_BODY}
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
            {!sampleMode && (
              <DevnetNotice className="mt-1">
                Devnet test record. The coin itself trades on mainnet.
              </DevnetNotice>
            )}
            <Glossary term="transaction" />
            {!sampleMode && <CheckYourself disown={disown} />}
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
            <Row label="Name given">{creator?.name ?? "Not given"}</Row>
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
                "This wallet was posted from this X account"
              ) : (
                <UnverifiedBadge />
              )}
            </Row>
          </dl>
        </li>
      </ol>
    </div>
  );
}

const RPC_URL = {
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
  devnet: "https://api.devnet.solana.com",
};

function CheckYourself({ disown }: { disown: Disown }) {
  const { mint, wallet, signature } = disown;
  const command = `curl -s ${RPC_URL[disown.cluster]} -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getTransaction","params":["${signature}",{"encoding":"jsonParsed","maxSupportedTransactionVersion":1}]}'`;
  return (
    <details className="group mt-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg border border-border bg-muted px-3 font-medium [&::-webkit-details-marker]:hidden">
        Check this yourself
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 group-open:rotate-180"
        />
      </summary>
      <div className="space-y-2 pb-2">
        <p>
          Namesake can be wrong, so here is how to check. A real disown is a
          transaction that succeeded, has the memo{" "}
          <code className="break-all font-mono">namesake:disown:{mint}</code>,
          and was signed by{" "}
          <code className="break-all font-mono">{wallet}</code>.
        </p>
        <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-3 font-mono text-xs">
          {command}
        </pre>
        <CopyCommand command={command} />
        <p>
          In the result, check <code className="font-mono">meta.err</code> is
          null, the memo text in the instructions, and that the first signer is
          the wallet above.
        </p>
      </div>
    </details>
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
