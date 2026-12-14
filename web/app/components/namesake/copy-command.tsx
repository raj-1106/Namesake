"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyCommand({ command }: { command: string }) {
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setStatus("Copied");
    } catch {
      setStatus("Could not copy");
    }
    setTimeout(() => setStatus(""), 2000);
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        className="h-11 px-3"
        aria-label="Copy check command"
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
