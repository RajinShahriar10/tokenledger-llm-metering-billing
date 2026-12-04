import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]",
  {
    variants: {
      variant: {
        default: "border-[var(--line-strong)] bg-white/[0.03] text-[var(--muted)]",
        accent: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
        success: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
        error: "border-rose-400/25 bg-rose-400/10 text-rose-300",
        warn: "border-amber-400/25 bg-amber-400/10 text-amber-300",
        info: "border-indigo-400/25 bg-indigo-400/10 text-indigo-300",
        violet: "border-violet-400/25 bg-violet-400/10 text-violet-300",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
