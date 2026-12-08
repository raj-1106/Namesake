"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ellipsify } from "../../lib/explorer";

export function Address({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Could not copy");
    }
    setTimeout(() => setStatus(""), 2000);
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono">{ellipsify(value, 4)}</span>
      <Button
        type="button"
        variant="outline"
        className="h-11 px-3"
        aria-label={`Copy ${label}`}
        onClick={copy}
      >
        <Copy aria-hidden />
        Copy
      </Button>
      <span aria-live="polite" className="text-xs">
        {status}
      </span>
    </span>
  );
}
