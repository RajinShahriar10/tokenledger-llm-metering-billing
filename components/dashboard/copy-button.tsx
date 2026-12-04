"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export function CopyButton({
  value,
  label = "Copy",
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        "focus-ring inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--line)] px-2 text-[11px] text-[var(--muted)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)]",
        className,
      )}
    >
      {copied ? <Check size={12} className="text-emerald-300" /> : <Copy size={12} />}
      {copied ? "Copied" : label}
    </button>
  );
}
