import Image from "next/image";
import Link from "next/link";
import { DesertHorizon } from "./art";

const LINKS = [
  { href: "/check", label: "Check a coin" },
  { href: "/creator", label: "For creators" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#what-a-disown-proves", label: "What a disown proves" },
];
const LINK =
  "inline-flex min-h-11 items-center underline-offset-4 hover:text-primary hover:underline";

export function SiteFooter() {
  return (
    <footer className="text-sm text-muted-foreground">
      <DesertHorizon className="block h-24 w-full opacity-70 sm:h-40" />
      <div className="border-t border-border-low px-4 py-8">
        <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-3">
          <div className="space-y-2">
            <p className="flex items-center gap-2 font-heading text-xl font-bold uppercase tracking-[0.06em] text-foreground">
              <Image src="/logo.svg" alt="" width={32} height={32} />
              Namesake
            </p>
            <p>Say my name. Then disown the fake.</p>
          </div>
          <nav aria-label="Footer">
            <ul className="flex flex-col items-start md:items-center">
              {LINKS.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} className={LINK}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="space-y-2 md:text-right">
            <p>Built on Solana</p>
            <p>Disownments are public Memo transactions.</p>
            <p>A signature proves a wallet, not a person.</p>
            <a
              href="https://www.coingecko.com/en/api"
              className={`${LINK} underline`}
            >
              Coin data from CoinGecko
            </a>
          </div>
        </div>
        <div className="mx-auto mt-8 flex max-w-5xl flex-col gap-2 border-t border-border-low pt-4 sm:flex-row sm:justify-between">
          <p>© 2026 Namesake</p>
          <p>Respect the name.</p>
        </div>
      </div>
    </footer>
  );
}
