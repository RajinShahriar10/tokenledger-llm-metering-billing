"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { UsageStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  spark,
  accent = false,
}: {
  label: string;
  value: string;
  hint: ReactNode;
  icon: LucideIcon;
  spark?: number[];
  accent?: boolean;
}) {
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          {label}
        </span>
        <span
          className={cn(
            "grid h-8 w-8 place-items-center rounded-lg border",
            accent
              ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
              : "border-[var(--line)] bg-white/[0.025] text-[var(--muted)]",
          )}
        >
          <Icon size={14} />
        </span>
      </div>
      <div className="num mt-3 text-[26px] font-semibold leading-none tracking-tight text-[var(--ink)]">
        {value}
      </div>
      <div className="mt-2 min-h-4 text-[11px] leading-relaxed text-[var(--muted)]">{hint}</div>
      {spark && spark.length > 0 ? <Sparkbars data={spark} /> : null}
    </Card>
  );
}

export function Sparkbars({ data, className }: { data: number[]; className?: string }) {
  const peak = Math.max(...data, 1);
  return (
    <div className={cn("mt-4 flex h-8 items-end gap-[3px]", className)} aria-hidden>
      {data.slice(-24).map((value, index) => (
        <div
          key={index}
          className="min-h-[2px] flex-1 rounded-sm bg-[var(--accent)] transition-all"
          style={{ height: `${Math.max(6, (value / peak) * 100)}%`, opacity: 0.18 + (value / peak) * 0.65 }}
        />
      ))}
    </div>
  );
}

const STATUS_MAP: Record<
  UsageStatus,
  { label: string; variant: "success" | "error" | "warn" | "info" | "default" }
> = {
  success: { label: "Success", variant: "success" },
  upstream_error: { label: "Upstream error", variant: "error" },
  quota_blocked: { label: "Quota blocked", variant: "warn" },
  rate_limited: { label: "Rate limited", variant: "warn" },
  invalid_request: { label: "Invalid", variant: "info" },
  pending: { label: "Pending", variant: "default" },
};

export function StatusBadge({ status }: { status: UsageStatus }) {
  const meta = STATUS_MAP[status] ?? STATUS_MAP.pending;
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function PlanBadge({ planId }: { planId: string }) {
  if (planId === "scale") return <Badge variant="violet">Scale</Badge>;
  if (planId === "pro") return <Badge variant="accent">Pro</Badge>;
  return <Badge>Free</Badge>;
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink)]">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function PanelHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[13px] font-semibold tracking-tight text-[var(--ink)]">{title}</h2>
        {description ? <p className="mt-0.5 text-[11px] text-[var(--muted)]">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line)] px-6 py-10 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02] text-[var(--muted)]">
        <Icon size={18} />
      </span>
      <p className="mt-3 text-sm font-medium text-[var(--ink)]">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--muted)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}
