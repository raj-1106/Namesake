import { FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { sampleMode } from "../../lib/cluster";

export function SampleBanner() {
  if (!sampleMode) return null;
  return (
    <div className="flex items-start justify-center gap-2 border-b-2 border-dashed border-foreground/40 bg-muted px-4 py-2 text-sm">
      <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p>
        <strong>Sample data.</strong> Names, coins and transactions here are
        made up.
      </p>
    </div>
  );
}

export function SampleBadge() {
  return (
    <Badge variant="outline" className="border-dashed border-current">
      Sample
    </Badge>
  );
}
