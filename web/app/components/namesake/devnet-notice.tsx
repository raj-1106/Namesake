import { FlaskConical } from "lucide-react";
import { cn } from "cn";
import { cluster } from "../../lib/cluster";

export function DevnetNotice({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  if (cluster !== "devnet") return null;
  return (
    <p
      data-testid="devnet-notice"
      role="note"
      className={cn(
        "flex items-start gap-2 text-sm text-muted-foreground",
        className
      )}
    >
      <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
