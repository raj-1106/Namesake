import Link from "next/link";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

const STEPS = [
  {
    title: "Watch your name",
    text: "Add your name, ticker variants, and X handle.",
  },
  {
    title: "Get matched",
    text: "We detect new Solana tokens that use your name.",
  },
  {
    title: "Disown it",
    text: "Sign one transaction. The record stays onchain.",
  },
];

function Actions() {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link href="/creator" className={cn(buttonVariants(), "h-12 px-6")}>
        I&apos;m a Creator
      </Link>
      <Link
        href="/check"
        className={cn(buttonVariants({ variant: "outline" }), "h-12 px-6")}
      >
        Check a Token
      </Link>
    </div>
  );
}

export default function Home() {
  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <section className="space-y-4">
        <h1 className="text-5xl sm:text-6xl">Namesake</h1>
        <p className="text-xl font-semibold text-primary">
          Say my name. Then disown the fake.
        </p>
        <p>
          Someone launched a coin using your name or handle. Say publicly,
          onchain, that it isn&apos;t yours.
        </p>
        <Actions />
        <p className="text-sm text-muted-foreground">
          Namesake does not tell you whether a coin is safe.
        </p>
      </section>
      <Separator />
      <section className="space-y-4">
        <h2 className="text-2xl">How it works</h2>
        <ol className="grid gap-6 sm:grid-cols-3">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} className="space-y-1 border-t pt-3">
              <span aria-hidden className="font-mono text-sm text-primary">
                0{i + 1}
              </span>
              <h3 className="font-semibold">{title}</h3>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </section>
      <Separator />
      <section className="space-y-3">
        <h2 className="text-2xl">What a disown proves</h2>
        <p>A signature proves a wallet, not a person.</p>
        <p>
          A disown shows as Unverified until we check, by hand, a post of the
          wallet address from the creator&apos;s X account.
        </p>
        <p>
          The disown is a Memo transaction on Solana. It is public and you
          can&apos;t delete it.
        </p>
        <p>
          That X post is public too and links the wallet to you, so consider a
          wallet used only for this.
        </p>
      </section>
      <Separator />
      <section className="space-y-4">
        <h2 className="text-2xl">Ready to say it isn&apos;t yours?</h2>
        <Actions />
      </section>
    </div>
  );
}
