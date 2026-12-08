import Link from "next/link";
import { ArrowRight, AtSign, KeyRound, PenLine, Radar } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DesertHorizon } from "./components/namesake/art";
import { CheckForm } from "./components/namesake/check-form";

const STEPS = [
  {
    title: "Watch your name",
    icon: AtSign,
    text: "Add your name, ticker variants, and X handle.",
  },
  {
    title: "Get matched",
    icon: Radar,
    text: "We detect new Solana coins that use your name.",
  },
  {
    title: "Disown it",
    icon: PenLine,
    text: "Sign one transaction. The record stays onchain.",
  },
];

const CTA = "h-14 w-full px-8 text-base sm:w-auto sm:min-w-52";
const ICON_TILE =
  "grid size-12 place-items-center rounded-lg border border-border bg-muted text-primary";

function Actions() {
  return (
    <div className="flex w-full flex-col gap-4 sm:w-auto sm:flex-row">
      <Link href="/creator" className={cn(buttonVariants(), CTA, "gap-2")}>
        I&apos;m a Creator
        <ArrowRight aria-hidden />
      </Link>
      <Link
        href="/check"
        className={cn(buttonVariants({ variant: "outline" }), CTA)}
      >
        Check a coin
      </Link>
    </div>
  );
}

export default function Home() {
  return (
    <div className="-mt-8 space-y-20 pb-8 sm:-mt-12 sm:space-y-28">
      <section className="-mx-4 overflow-hidden bg-linear-to-b from-transparent to-(--sky)">
        <div className="mx-auto grid max-w-5xl gap-5 px-4 pt-6 sm:gap-8 sm:pt-16 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-12">
          <div className="space-y-3 text-center sm:space-y-4 lg:text-left">
            <h1 className="poster text-6xl leading-none sm:text-8xl">
              Namesake
            </h1>
            <p className="poster text-balance text-[2.5rem] leading-[0.92] sm:text-6xl">
              <span className="block">Say my name.</span>{" "}
              <span className="block text-primary">Then disown the fake.</span>
            </p>
            <p className="mx-auto max-w-md text-base sm:text-lg lg:mx-0">
              Someone launched a coin using your name or handle. Say publicly,
              onchain, that it isn&apos;t yours.
            </p>
          </div>
          <Card className="mx-auto w-full max-w-md text-left shadow-sm [--card-spacing:--spacing(5)]">
            <CardContent className="space-y-4">
              <CheckForm submitLabel="Check a coin" stacked />
              <p className="text-center text-sm text-muted-foreground">
                Namesake does not tell you whether a coin is safe.
              </p>
              <div className="border-t pt-4">
                <Link
                  href="/creator"
                  className={cn(
                    buttonVariants({ variant: "outline" }),
                    "h-14 w-full gap-2 border-2 border-primary text-base font-semibold dark:border-primary"
                  )}
                >
                  I&apos;m a Creator
                  <ArrowRight aria-hidden />
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
        <DesertHorizon className="mt-8 block h-28 w-full sm:h-44" />
      </section>
      <section className="mx-auto max-w-5xl space-y-8">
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
      <section className="mx-auto max-w-2xl">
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
              A disown shows as Unverified until we check, by hand, a post of
              the wallet address from the creator&apos;s X account.
            </p>
            <p className="border-t pt-4">
              The disown is a Memo transaction on Solana. It is public and you
              can&apos;t delete it.
            </p>
            <p className="border-t pt-4">
              That X post is public too and links the wallet to you, so consider
              a wallet used only for this.
            </p>
          </CardContent>
        </Card>
      </section>
      <section className="-mx-4 -mb-16 flex flex-col items-center gap-6 text-center sm:-mb-20">
        <h2 className="poster px-4 text-4xl sm:text-5xl">
          Ready to say it isn&apos;t yours?
        </h2>
        <div className="flex w-full justify-center px-4 sm:w-auto">
          <Actions />
        </div>
        <p className="px-4 text-sm text-muted-foreground">
          Namesake does not tell you whether a coin is safe.
        </p>
        <DesertHorizon className="block h-24 w-full opacity-70 sm:h-40" />
      </section>
    </div>
  );
}
