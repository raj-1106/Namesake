"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";

const NAV = [
  { href: "/check", label: "Check a coin" },
  { href: "/creator", label: "For creators" },
];

export function AppHeader() {
  const pathname = usePathname();
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 px-4 py-2">
        <Link
          href="/"
          className="inline-flex h-11 items-center gap-2 font-heading text-xl font-bold uppercase tracking-[0.06em]"
        >
          <Image src="/logo.svg" alt="" width={32} height={32} />
          Namesake
        </Link>
        <nav
          aria-label="Main"
          className="order-last flex w-full gap-4 sm:order-none sm:w-auto"
        >
          {NAV.map(({ href, label }) => {
            const exact = pathname === href;
            const within = pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={exact ? "page" : within ? "true" : undefined}
                className="inline-flex h-11 items-center text-sm text-muted-foreground underline-offset-8 hover:text-foreground aria-[current]:text-primary aria-[current]:underline"
              >
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
