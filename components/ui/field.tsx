"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const fieldBase =
  "focus-ring w-full rounded-lg border border-[var(--line)] bg-black/20 px-3 text-sm text-[var(--ink)] placeholder:text-[#5e746c] transition hover:border-[var(--line-strong)] focus:border-[var(--accent)]/50 focus:outline-none";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn(fieldBase, "h-9", className)} {...props} />
  ),
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(fieldBase, "min-h-24 py-2.5 leading-relaxed", className)} {...props} />
));
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(fieldBase, "h-9 cursor-pointer appearance-none pr-8", className)}
    {...props}
  />
));
Select.displayName = "Select";

export function Progress({
  value,
  tone = "accent",
  className,
}: {
  value: number;
  tone?: "accent" | "warn" | "danger" | "violet";
  className?: string;
}) {
  const colors: Record<string, string> = {
    accent: "bg-[var(--accent)]",
    warn: "bg-[var(--warn)]",
    danger: "bg-[var(--danger)]",
    violet: "bg-[var(--violet)]",
  };
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <div
        className={cn("h-full rounded-full transition-[width] duration-500", colors[tone])}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}
