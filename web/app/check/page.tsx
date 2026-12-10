import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { CheckForm } from "../components/namesake/check-form";
import { ExampleResults } from "../components/namesake/example-results";
import { NameSearch } from "../components/namesake/name-search";
import { sampleMode } from "../lib/cluster";
import { SAMPLE_MINTS } from "../lib/namesake";

const SAMPLE_LINKS = [
  ["Sample: disowned, verified (made up)", SAMPLE_MINTS.verified],
  ["Sample: disowned, Unverified", SAMPLE_MINTS.unverified],
  ["Sample: no disown", SAMPLE_MINTS.none],
] as const;

export default function CheckPage() {
  return (
    <div className="mx-auto max-w-xl space-y-8">
      <div className="space-y-1">
        <h1 className="poster text-4xl sm:text-6xl">Check a coin</h1>
        <p className="text-muted-foreground">
          Paste a coin address to see if someone has publicly said it isn&apos;t
          theirs.
        </p>
        <p className="text-sm text-muted-foreground">
          Watching for your own name instead?{" "}
          <Link
            href="/creator"
            className="inline-flex h-11 items-center font-medium text-foreground underline underline-offset-4"
          >
            Watch my name →
          </Link>
        </p>
      </div>
      <Card className="shadow-sm [--card-spacing:--spacing(5)]">
        <CardContent>
          <CheckForm />
        </CardContent>
      </Card>
      <NameSearch />
      <ExampleResults />
      <div className="space-y-1 rounded-xl border border-border bg-muted p-5 text-base">
        <h2 className="poster text-2xl">Where do I find the address?</h2>
        <p className="text-muted-foreground">
          Wherever you saw the coin, look for “contract address”, “CA” or “mint”
          and tap copy. A name can be copied by anyone. Before you buy, check
          the address, not the name.
        </p>
      </div>
      {sampleMode && (
        <div className="text-sm">
          <h2 className="poster text-2xl">Try a sample coin</h2>
          <ul>
            {SAMPLE_LINKS.map(([label, mint]) => (
              <li key={mint} className="border-b last:border-0">
                <Link
                  href={`/mint/${mint}`}
                  className="inline-flex h-11 items-center underline underline-offset-4"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
