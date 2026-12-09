import Link from "next/link";
import { ArrowRight, AtSign, KeyRound, PenLine, Wallet } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DesertHorizon } from "./components/namesake/art";
import { CheckForm } from "./components/namesake/check-form";

const STEPS = [
  {
    title: "Connect wallet",
    icon: Wallet,
    text: "Connect a Solana wallet.",
  },
  {
    title: "Add your name",
    icon: AtSign,
    text: "Add your name, tickers and X handle. Signing is free.",
  },
  {
    title: "Disown fakes",
    icon: PenLine,
    text: "We match new coins. Disown a fake with one transaction that stays onchain.",
  },
];

const CTA = "h-14 w-full gap-2 px-8 text-base sm:w-auto sm:min-w-52";
const ICON_TILE =
  "grid size-12 place-items-center rounded-lg border border-border bg-muted text-primary";

function ProtectButton() {
  return (
    <Link href="/creator" className={cn(buttonVariants(), CTA)}>
      Protect my name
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
              Someone launched a coin using your name or handle. Say publicly,
              onchain, that it isn&apos;t yours.
            </p>
            <div className="space-y-3 pt-2">
              <ProtectButton />
              <p className="text-sm text-muted-foreground">
                Setup is free. A disown is a Solana transaction with a small
                network fee.
              </p>
            </div>
          </div>
          <Card className="mx-auto w-full max-w-sm text-left shadow-sm [--card-spacing:--spacing(4)]">
            <CardContent className="space-y-3">
              <h2 className="font-heading text-xl font-semibold">
                Just checking a coin?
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
              A signature proves a wallet, not a person.
            </p>
            <p className="border-t pt-4">
              It shows as Unverified until we hand-check a post of the wallet
              address from the creator&apos;s X account.
            </p>
            <p className="border-t pt-4">
              It is public on Solana and cannot be deleted.
            </p>
            <p className="border-t pt-4">
              That X post links the wallet to you, so consider a dedicated
              wallet.
            </p>
          </CardContent>
        </Card>
      </section>
      <section className="-mx-4 -mb-10 flex flex-col items-center gap-6 text-center sm:-mb-14">
        <h2 className="poster px-4 text-4xl sm:text-5xl">
          Ready to say it isn&apos;t yours?
        </h2>
        <div className="flex w-full justify-center px-4 sm:w-auto">
          <ProtectButton />
        </div>
      </section>
    </div>
  );
}
