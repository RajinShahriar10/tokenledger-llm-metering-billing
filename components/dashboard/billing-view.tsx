"use client";

import { useState } from "react";
import {
  ArrowRight,
  Check,
  CreditCard,
  Loader2,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PanelHeading, EmptyState, formatWhen } from "@/components/dashboard/common";
import type { OverviewPayload } from "@/lib/types";
import { formatExactTokens, formatPercent, formatTokens, formatUsd } from "@/lib/money";
import { cn } from "@/lib/utils";

type Toast = { kind: "success" | "error"; message: string } | null;

interface ReconcileReport {
  period: string;
  tenantsChecked: number;
  driftFixed: number;
  stalePendingSettled: number;
  expiredCheckouts: number;
  durationMs: number;
  entries: Array<{
    tenantId: string;
    tenantName: string;
    changed: boolean;
    before: { requests: number; total_tokens: number; provider_cost_micros: number };
    after: { requests: number; total_tokens: number; provider_cost_micros: number };
  }>;
}

export function BillingView({
  data,
  onRefresh,
  onToast,
}: {
  data: OverviewPayload;
  onRefresh: () => Promise<void>;
  onToast: (toast: Toast) => void;
}) {
  const [checkoutPlan, setCheckoutPlan] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [report, setReport] = useState<ReconcileReport | null>(null);

  async function upgrade(planId: string) {
    if (planId === data.plan.id || checkoutPlan) return;
    setCheckoutPlan(planId);
    try {
      const response = await fetch("/api/admin/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId: data.tenant.id, planId }),
      });
      const body = (await response.json().catch(() => null)) as
        | { url?: string; provider?: string; error?: { message: string } }
        | null;
      if (!response.ok || !body?.url) {
        throw new Error(body?.error?.message ?? "Could not start checkout.");
      }
      window.location.href = body.url;
    } catch (error) {
      onToast({ kind: "error", message: error instanceof Error ? error.message : "Checkout failed." });
      setCheckoutPlan(null);
    }
  }

  async function reconcile() {
    setReconciling(true);
    try {
      const response = await fetch("/api/admin/reconcile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ period: data.period.key }),
      });
      if (!response.ok) throw new Error("Reconciliation failed.");
      const body = (await response.json()) as ReconcileReport;
      setReport(body);
      await onRefresh();
      onToast({
        kind: "success",
        message:
          body.driftFixed > 0
            ? `Reconciled ${body.driftFixed} tenant${body.driftFixed === 1 ? "" : "s"} with drift.`
            : "Reconciliation complete — no drift found.",
      });
    } catch (error) {
      onToast({ kind: "error", message: error instanceof Error ? error.message : "Reconciliation failed." });
    } finally {
      setReconciling(false);
    }
  }

  return (
    <div className="fade-in space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Billing & plans</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
            Calendar-month periods in UTC. Invoices are plan price plus overage at the plan rate,
            computed in integer micro-USD.
          </p>
        </div>
        <Badge variant={data.runtime.stripeMode === "simulator" ? "warn" : "accent"}>
          Stripe {data.runtime.stripeMode === "simulator" ? "test simulator" : "test mode"}
        </Badge>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader>
            <PanelHeading
              title="Invoice preview"
              description={`${data.period.label} · resets in ${data.period.daysRemaining} day${data.period.daysRemaining === 1 ? "" : "s"}`}
              action={<Badge variant="accent">Projected</Badge>}
            />
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <Line label={`${data.plan.name} subscription`} value={formatUsd(data.invoice.subscriptionMicros)} />
            <Line
              label={`Included allowance (${formatTokens(data.plan.includedTokens)} tokens)`}
              value={`${formatPercent(data.quota.usagePct, 1)} used`}
              muted
            />
            <Line
              label={`Overage · ${formatExactTokens(data.invoice.overageTokens)} tokens × $${(data.plan.overageMicrosPerMtok / 1_000_000).toFixed(2)}/M`}
              value={formatUsd(data.invoice.overageMicros, true)}
              muted
            />
            <div className="hairline my-1" />
            <Line label="Invoice total" value={formatUsd(data.invoice.totalMicros)} strong />
            <Line label="Provider cost (COGS)" value={formatUsd(data.invoice.providerCostMicros, true)} muted />
            <div className="flex items-center justify-between rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
              <span className="flex items-center gap-1.5 text-[11px] text-emerald-200">
                <ShieldCheck size={13} /> Gross margin
              </span>
              <span className="num text-sm font-semibold text-emerald-300">
                {formatUsd(data.invoice.marginMicros)} · {formatPercent(data.invoice.marginPct, 1)}
              </span>
            </div>
            <p className="pt-1 text-[10px] leading-relaxed text-[#5b726a]">
              Stripe charges plan price at checkout; metered overage would be added as an invoice
              line item at period close.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <PanelHeading
              title="Ledger reconciliation"
              description="Rebuild aggregates from immutable events"
            />
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-[11px] leading-relaxed text-[var(--muted)]">
              Rollups are derived state. This job replays every usage event, repairs token/cost drift,
              settles abandoned pending requests and expires stale checkouts.
            </p>
            <Button onClick={() => void reconcile()} disabled={reconciling} className="w-full">
              {reconciling ? <Loader2 size={14} className="animate-spin" /> : <Wrench size={14} />}
              {reconciling ? "Reconciling" : "Run reconciliation"}
            </Button>

            {report ? (
              <div className="space-y-2 rounded-lg border border-[var(--line)] bg-black/20 p-3">
                <div className="grid grid-cols-2 gap-2 text-[10px]">
                  <ReportStat label="Tenants" value={report.tenantsChecked} />
                  <ReportStat label="Drift fixed" value={report.driftFixed} />
                  <ReportStat label="Pending settled" value={report.stalePendingSettled} />
                  <ReportStat label="Expired checkouts" value={report.expiredCheckouts} />
                </div>
                <p className="mono text-[9px] text-[#5b726a]">
                  {report.period} · {report.durationMs}ms
                </p>
                {report.entries
                  .filter((entry) => entry.changed)
                  .map((entry) => (
                    <p key={entry.tenantId} className="text-[10px] text-amber-200">
                      {entry.tenantName}: {formatExactTokens(entry.before.total_tokens)} →{" "}
                      {formatExactTokens(entry.after.total_tokens)} tokens
                    </p>
                  ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Plans</h2>
          <span className="text-[10px] text-[var(--muted)]">
            Current: <span className="text-[var(--ink)]">{data.plan.name}</span>
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {data.plans.map((plan) => {
            const current = plan.id === data.plan.id;
            const price = plan.monthlyPriceCents / 100;
            return (
              <Card
                key={plan.id}
                className={cn(
                  "relative flex flex-col overflow-hidden",
                  current && "border-emerald-400/35 bg-emerald-400/[0.03]",
                )}
              >
                {plan.id === "pro" ? (
                  <div className="absolute right-0 top-0 rounded-bl-lg bg-[var(--accent)] px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-[#04120c]">
                    Popular
                  </div>
                ) : null}
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold">{plan.name}</h3>
                    {current ? <Badge variant="success">Current</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">{plan.tagline}</p>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="num text-2xl font-semibold">
                      ${price % 1 === 0 ? price.toFixed(0) : price.toFixed(2)}
                    </span>
                    <span className="text-[10px] text-[var(--muted)]">/ month</span>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 space-y-2">
                  {plan.features.map((feature) => (
                    <div key={feature} className="flex items-start gap-1.5 text-[11px] text-[var(--muted)]">
                      <Check size={12} className="mt-0.5 shrink-0 text-emerald-400" />
                      {feature}
                    </div>
                  ))}
                  <div className="mt-3 space-y-1 rounded-lg border border-[var(--line)]/70 bg-black/10 px-2.5 py-2 text-[10px]">
                    <div className="flex justify-between">
                      <span className="text-[var(--muted)]">Hard cap</span>
                      <span>{plan.hardCap ? "Yes" : "No (overage)"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--muted)]">Rate limit</span>
                      <span className="num">{plan.requestsPerMinute} rpm</span>
                    </div>
                  </div>
                </CardContent>
                <CardFooter>
                  <Button
                    variant={current ? "secondary" : plan.id === "pro" ? "default" : "outline"}
                    className="w-full"
                    disabled={current || plan.monthlyPriceCents === 0 || checkoutPlan !== null}
                    onClick={() => void upgrade(plan.id)}
                  >
                    {current ? (
                      "Current plan"
                    ) : plan.monthlyPriceCents === 0 ? (
                      "Free forever"
                    ) : checkoutPlan === plan.id ? (
                      <>
                        <Loader2 size={13} className="animate-spin" /> Starting checkout
                      </>
                    ) : (
                      <>
                        <CreditCard size={13} />
                        {data.plan.monthlyPriceCents < plan.monthlyPriceCents ? "Upgrade" : "Switch"}
                        <ArrowRight size={13} />
                      </>
                    )}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.25fr]">
        <Card>
          <CardHeader>
            <PanelHeading
              title="How checkout works"
              description="Real SDK, signed events, zero paid services"
            />
          </CardHeader>
          <CardContent className="space-y-3 text-[11px] leading-relaxed text-[var(--muted)]">
            <Step n={1} title="Checkout session">
              The billing service creates a session. Without a Stripe key it returns a local hosted
              checkout; with one it creates a real Stripe Checkout Session in test mode.
            </Step>
            <Step n={2} title="Signed event">
              Completing checkout emits a <span className="mono text-[10px]">checkout.session.completed</span>{" "}
              event, signed with HMAC using the official Stripe SDK.
            </Step>
            <Step n={3} title="Verified + idempotent">
              The webhook handler verifies the signature, records the event ID, then upgrades the
              tenant. Replays return <span className="mono text-[10px]">duplicate: true</span> and cannot
              double-apply.
            </Step>
            <div className="flex items-center gap-1.5 rounded-lg border border-indigo-400/20 bg-indigo-400/[0.05] px-2.5 py-2 text-[10px] text-indigo-200">
              <Sparkles size={12} /> Forged signatures are recorded as rejected attempts.
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <PanelHeading
              title="Billing event log"
              description="Signature verification, processing status and source"
            />
          </CardHeader>
          <CardContent className="space-y-2 pt-3">
            {data.billingEvents.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="No billing events"
                description="Choose a paid plan to exercise the checkout and signed-webhook pipeline."
              />
            ) : (
              data.billingEvents.map((event) => (
                <div
                  key={event.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-[var(--line)]/70 bg-black/10 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-[var(--ink)]">
                      {event.message ?? event.type}
                    </p>
                    <p className="mono mt-0.5 truncate text-[9px] text-[var(--muted)]">
                      {event.type} · {event.source}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge
                      variant={
                        event.status === "processed"
                          ? "success"
                          : event.status === "duplicate"
                            ? "info"
                            : event.status === "rejected"
                              ? "warn"
                              : "error"
                      }
                    >
                      {event.status}
                    </Badge>
                    <span className="text-[9px] text-[var(--muted)]">{formatWhen(event.createdAt)}</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Line({
  label,
  value,
  strong = false,
  muted = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className={cn("text-[var(--muted)]", muted && "text-[11px]")}>{label}</span>
      <span className={cn("num", strong ? "text-sm font-semibold text-[var(--ink)]" : "text-[11px] text-[var(--ink)]")}>
        {value}
      </span>
    </div>
  );
}

function ReportStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-[var(--line)]/60 px-2 py-1.5">
      <p className="text-[9px] uppercase tracking-wide text-[#5b726a]">{label}</p>
      <p className="num text-sm font-semibold text-[var(--ink)]">{value}</p>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-[var(--line-strong)] bg-white/[0.03] text-[9px] font-semibold text-[var(--accent)]">
        {n}
      </span>
      <div>
        <p className="text-[11px] font-medium text-[var(--ink)]">{title}</p>
        <p className="mt-0.5 text-[10px] leading-relaxed text-[var(--muted)]">{children}</p>
      </div>
    </div>
  );
}
