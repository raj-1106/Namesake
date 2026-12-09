import Link from "next/link";
import {
  ArrowRight,
  AtSign,
  CircleDashed,
  KeyRound,
  PenLine,
  Search,
} from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DesertHorizon } from "./components/namesake/art";
import { CheckForm } from "./components/namesake/check-form";
import { DevnetNotice } from "./components/namesake/devnet-notice";
import { TuneToggle } from "./components/namesake/tune-toggle";
import { UnverifiedBadge } from "./components/namesake/unverified-badge";
import { UNVERIFIED_BODY, UNVERIFIED_TITLE } from "./lib/copy";

const STEPS = [
  {
    title: "Tell us what to watch",
    icon: AtSign,
    text: "Your name, tickers and X handle. You sign one free message. It is not a transaction.",
  },
  {
    title: "We match new coins",
    icon: Search,
    text: "Every new Solana coin is compared with your name, tickers and handle. Only coins launched after you sign up are found.",
  },
  {
    title: "Disown it. Fans see it.",
    icon: PenLine,
    text: "One signature records “not mine” on Solana. Anyone who checks that coin’s address sees it. They need no wallet.",
  },
];

const CTA = "h-14 w-full gap-2 px-8 text-base sm:w-auto sm:min-w-52";
const ICON_TILE =
  "grid size-12 place-items-center rounded-lg border border-border bg-muted text-primary";
const NEUTRAL =
  "border-2 border-dashed border-stone-500 bg-stone-100 text-stone-950 dark:bg-stone-900 dark:text-stone-50";
const EXAMPLE_CARD = "rounded-xl border border-border bg-card p-6 shadow-sm";
const EXAMPLE_LABEL = "text-xs text-muted-foreground uppercase";

function WatchButton() {
  return (
    <Link href="/creator" className={cn(buttonVariants(), CTA)}>
      Watch my name
      <ArrowRight aria-hidden />
    </Link>
  );
}

export default function Home() {
  return (
    <div className="-mt-8 space-y-20 pb-8 sm:-mt-12 sm:space-y-28">
      <section className="-mx-4 overflow-hidden bg-linear-to-b from-transparent to-(--sky)">
        <div className="mx-auto max-w-2xl space-y-8 px-4 pt-6 text-center sm:space-y-12 sm:pt-16">
          <div className="space-y-3 sm:space-y-4">
            <h1 className="poster text-6xl leading-none sm:text-8xl">
              Namesake
            </h1>
            <p className="poster text-balance text-[2.5rem] leading-[0.92] sm:text-6xl">
              <span className="block">Say my name.</span>{" "}
              <span className="block text-primary">Then disown the fake.</span>
            </p>
            <p className="mx-auto max-w-md text-base sm:text-lg">
              Someone launched a coin with your name. Leave a public record that
              it isn&apos;t yours.
            </p>
            <div className="space-y-3 pt-2">
              <WatchButton />
              <p className="text-sm text-muted-foreground">
                Watch your name. When a match appears, disown it in one
                signature.
              </p>
              <TuneToggle />
              <DevnetNotice className="mx-auto max-w-sm rounded-lg border border-dashed border-foreground/40 bg-muted p-3 text-left">
                Devnet test: records are written to Solana&apos;s test network
                for now.
              </DevnetNotice>
            </div>
          </div>
          <Card className="mx-auto w-full max-w-sm text-left shadow-sm [--card-spacing:--spacing(4)]">
            <CardContent className="space-y-3">
              <h2 className="font-heading text-xl font-semibold">
                See whether the real person has disowned this coin.
              </h2>
              <CheckForm submitLabel="Check a coin" stacked secondary />
              <p className="text-center text-sm text-muted-foreground">
                Namesake does not tell you whether a coin is safe.
              </p>
            </CardContent>
          </Card>
        </div>
        <DesertHorizon className="mt-8 block h-28 w-full sm:h-44" />
      </section>
      <section
        id="example"
        data-testid="made-up-example"
        className="mx-auto max-w-5xl space-y-8"
      >
        <div className="space-y-3 text-center">
          <h2 className="poster text-4xl sm:text-5xl">
            Example with made-up names
          </h2>
          <Badge variant="outline" className="border-dashed border-current">
            Made up. Not real people or coins.
          </Badge>
          <p className="mx-auto max-w-2xl text-muted-foreground">
            Mira is a streamer. Someone launches a coin called &quot;MIRA
            OFFICIAL&quot;. Mira never made it.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className={cn(EXAMPLE_CARD, "space-y-3")}>
            <p className={EXAMPLE_LABEL}>Before</p>
            <p className="font-mono text-sm">MIRA OFFICIAL · $MIRA</p>
            <p className="break-all font-mono text-xs text-muted-foreground">
              Coin address: MadeUpAddress1111111111111111111111111111 (made up)
            </p>
            <p>
              A fan sees the name and buys. Nothing says it isn&apos;t
              Mira&apos;s.
            </p>
          </div>
          <div className={cn(EXAMPLE_CARD, "space-y-3")}>
            <p className={EXAMPLE_LABEL}>After: Mira disowns it</p>
            <p className="text-sm text-muted-foreground">What gets recorded</p>
            <code className="block break-all rounded-md border border-border bg-muted p-3 font-mono text-sm">
              namesake:disown:MadeUpAddress1111111111111111111111111111
            </code>
            <p>Signed by Mira&apos;s wallet. Public. Can&apos;t be deleted.</p>
          </div>
          <div className={cn(EXAMPLE_CARD, "space-y-3 md:col-span-2")}>
            <p className={EXAMPLE_LABEL}>What a fan sees today</p>
            <section
              aria-label="Example of what a fan sees"
              className={cn("space-y-3 rounded-xl p-5", NEUTRAL)}
            >
              <div className="flex items-start gap-3">
                <CircleDashed aria-hidden className="size-7 shrink-0" />
                <h3 className="min-w-0 break-words text-2xl font-extrabold leading-tight">
                  {UNVERIFIED_TITLE}
                </h3>
              </div>
              <p>{UNVERIFIED_BODY}</p>
              <UnverifiedBadge />
            </section>
            <p className="text-sm text-muted-foreground">
              Unverified until the team checks that Mira posted this
              wallet&apos;s address from her X account.
            </p>
          </div>
        </div>
      </section>
      <section id="how-it-works" className="mx-auto max-w-5xl space-y-8">
        <h2 className="poster text-center text-4xl sm:text-5xl">
          How it works
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map(({ title, text, icon: Icon }, i) => (
            <li
              key={title}
              className="rounded-xl border border-border bg-card p-6 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className={ICON_TILE}>
                  <Icon aria-hidden className="size-6" />
                </span>
                <span
                  aria-hidden
                  className="font-mono text-sm text-muted-foreground"
                >
                  0{i + 1}
                </span>
              </div>
              <h3 className="poster mt-5 text-2xl">{title}</h3>
              <p className="mt-1 text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
        <p className="mx-auto max-w-2xl text-center text-muted-foreground">
          CoinGecko&apos;s new-token feed finds the coins. Its data shows each
          coin&apos;s liquidity, buyers and developer sales.
        </p>
      </section>
      <section id="what-a-disown-proves" className="mx-auto max-w-2xl">
        <Card className="shadow-sm [--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
          <CardHeader>
            <span className={ICON_TILE}>
              <KeyRound aria-hidden className="size-6" />
            </span>
            <h2 className="poster mt-3 text-4xl sm:text-5xl">
              What a disown proves
            </h2>
          </CardHeader>
          <CardContent className="space-y-4 text-base leading-relaxed">
            <p className="font-heading text-xl font-semibold">
              A disown proves a wallet signed it. Not who owns the wallet.
            </p>
            <p className="border-t pt-4">
              Until we check the creator&apos;s X post, it shows as Unverified.
            </p>
            <p className="border-t pt-4">
              It is a public record you can&apos;t delete. Posting your wallet
              address from X links it to you, so use a wallet just for this.
            </p>
          </CardContent>
        </Card>
      </section>
      <section className="-mx-4 -mb-10 flex flex-col items-center gap-6 text-center sm:-mb-14">
        <h2 className="poster px-4 text-4xl sm:text-5xl">
          Someone using your name yet?
        </h2>
        <div className="flex w-full justify-center px-4 sm:w-auto">
          <WatchButton />
        </div>
      </section>
    </div>
  );
}
