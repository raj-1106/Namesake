import { CircleDashed } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import {
  NO_DISOWN_BODY,
  NO_DISOWN_TITLE,
  UNVERIFIED_BODY,
  UNVERIFIED_TITLE,
} from "../../lib/copy";
import { UnverifiedBadge } from "./unverified-badge";

const PANEL =
  "space-y-3 rounded-xl border-2 border-dashed border-stone-500 bg-stone-100 p-5 text-stone-950 dark:bg-stone-900 dark:text-stone-50";

// What the two results look like. Static: nothing here is checked or real.
export function ExampleResults() {
  return (
    <section
      data-testid="example-results"
      aria-labelledby="example-results-title"
      className="space-y-3"
    >
      <h2 id="example-results-title" className="poster text-2xl">
        What you will see
      </h2>
      <Badge variant="outline" className="border-dashed border-current">
        Made up. Nothing here is a real coin.
      </Badge>
      <div className="grid gap-4 sm:grid-cols-2">
        <Result title={NO_DISOWN_TITLE} badge={null}>
          {NO_DISOWN_BODY}
        </Result>
        <Result title={UNVERIFIED_TITLE} badge={<UnverifiedBadge />}>
          {UNVERIFIED_BODY}
        </Result>
      </div>
    </section>
  );
}

function Result({
  title,
  badge,
  children,
}: {
  title: string;
  badge: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(PANEL)}>
      <div className="flex items-start gap-3">
        <CircleDashed aria-hidden className="size-6 shrink-0" />
        <h3 className="min-w-0 break-words text-lg font-extrabold leading-tight">
          {title}
        </h3>
      </div>
      <p className="text-sm">{children}</p>
      {badge}
    </div>
  );
}
