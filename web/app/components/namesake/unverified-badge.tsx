import { CircleHelp } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function UnverifiedBadge() {
  return (
    <Badge
      variant="outline"
      className="border-amber-600 text-amber-900 dark:text-amber-200"
    >
      <CircleHelp aria-hidden />
      Unverified
    </Badge>
  );
}
