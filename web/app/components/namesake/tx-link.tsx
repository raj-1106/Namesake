import { ExternalLink } from "lucide-react";
import { txUrl } from "../../lib/cluster";
import { isSampleSignature } from "../../lib/namesake";

export function TxLink({
  signature,
  children = "View transaction",
  url = txUrl,
}: {
  signature: string;
  children?: React.ReactNode;
  url?: (signature: string) => string;
}) {
  if (isSampleSignature(signature)) return <span>sample transaction</span>;
  return (
    <a
      href={url(signature)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1 underline underline-offset-4"
    >
      {children}
      <ExternalLink aria-hidden className="size-4" />
    </a>
  );
}
