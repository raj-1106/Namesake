import { CircleHelp } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";

export function UnverifiedBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "border-amber-600 text-amber-900 dark:text-amber-200",
        className
      )}
    >
      <CircleHelp aria-hidden />
      Unverified
    </Badge>
  );
}
