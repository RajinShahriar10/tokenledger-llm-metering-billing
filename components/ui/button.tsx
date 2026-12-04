"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "focus-ring inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--accent)] text-[#04120c] shadow-[0_1px_0_rgba(255,255,255,0.25)_inset] hover:brightness-110 active:brightness-95",
        secondary:
          "border border-[var(--line)] bg-white/[0.035] text-[var(--ink)] hover:border-[var(--line-strong)] hover:bg-white/[0.06]",
        ghost: "text-[var(--muted)] hover:bg-white/[0.05] hover:text-[var(--ink)]",
        outline:
          "border border-[var(--line-strong)] text-[var(--ink)] hover:border-[var(--accent)]/50 hover:text-[var(--accent)]",
        danger:
          "border border-rose-400/25 bg-rose-400/10 text-rose-200 hover:bg-rose-400/15",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 px-3 text-xs",
        lg: "h-11 px-5",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = "Button";
