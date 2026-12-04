"use client";

import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Coins,
  ReceiptText,
  ServerCog,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { UsageChart } from "@/components/dashboard/usage-chart";
import {
  EmptyState,
  PanelHeading,
  PlanBadge,
  StatCard,
  StatusBadge,
  formatDay,
  formatWhen,
} from "@/components/dashboard/common";
import {
  formatExactTokens,
  formatPercent,
  formatTokens,
  formatUsd,
} from "@/lib/money";
import type { OverviewPayload } from "@/lib/types";

const MODEL_COLORS = ["#5eead4", "#a5b4fc", "#f5c86b", "#f28b82"];

export function OverviewView({
  data,
  onNavigate,
}: {
  data: OverviewPayload;
  onNavigate: (view: "billing" | "requests" | "playground") => void;
}) {
  const { quota, invoice, totals } = data;
  const quotaTone = quota.blocked || quota.usagePct >= 100 ? "danger" : quota.usagePct >= 85 ? "warn" : "accent";
  const sparkTokens = data.series.slice(-24).map((point) => point.totalTokens);
  const sparkRequests = data.series.slice(-24).map((point) => point.requests);
  const overageRateUsd = data.plan.overageMicrosPerMtok / 1_000_000;

  return (
    <div className="fade-in space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Requests"
          value={formatExactTokens(totals.requests)}
          hint={
            <span className="flex items-center gap-1.5">
              <span className="text-emerald-300">{formatPercent(totals.successRatePct, 1)}</span>
              success
              {totals.blockedRequests > 0 ? (
                <span className="text-[var(--muted)]">· {totals.blockedRequests} blocked</span>
              ) : null}
            </span>
          }
          icon={Activity}
          spark={sparkRequests}
        />
        <StatCard
          label="Tokens metered"
          value={formatTokens(totals.totalTokens)}
          hint={`${formatTokens(totals.promptTokens)} input · ${formatTokens(totals.completionTokens)} output`}
          icon={Coins}
          spark={sparkTokens}
          accent
        />
        <StatCard
          label="Provider cost"
          value={formatUsd(totals.providerCostMicros, true)}
          hint="COGS at modelled list price"
          icon={ServerCog}
        />
        <StatCard
          label="Projected invoice"
          value={formatUsd(invoice.totalMicros)}
          hint={
            quoteOverage(invoice.overageMicros)
              ? `Includes ${formatUsd(invoice.overageMicros, true)} overage`
              : `${data.plan.name} plan · no overage`
          }
          icon={ReceiptText}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between">
            <div>
              <h2 className="text-[13px] font-semibold">Token throughput</h2>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                Hourly metered tokens · last 72 hours
              </p>
            </div>
            <div className="flex items-center gap-4 text-[10px] uppercase tracking-[0.1em] text-[var(--muted)]">
              <span className="flex items-center gap-1.5">
                <i className="h-1.5 w-1.5 rounded-full bg-[#5eead4]" /> Input
              </span>
              <span className="flex items-center gap-1.5">
                <i className="h-1.5 w-1.5 rounded-full bg-[#a5b4fc]" /> Output
              </span>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            <UsageChart series={data.series} />
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="flex-row items-center justify-between">
            <h2 className="text-[13px] font-semibold">Quota</h2>
            <PlanBadge planId={data.plan.id} />
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <div>
              <div className="flex items-end justify-between">
                <span className="num text-2xl font-semibold">
                  {formatPercent(quota.usagePct, quota.usagePct < 10 ? 1 : 0)}
                </span>
                <span className="text-[11px] text-[var(--muted)]">
                  of {formatTokens(quota.includedTokens)}
                </span>
              </div>
              <Progress value={quota.usagePct} tone={quotaTone} className="mt-2.5" />
              <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
                <span>{formatExactTokens(quota.usedTokens)} tokens used</span>
                <span>{formatExactTokens(quota.remainingTokens)} left</span>
              </div>
            </div>

            {quota.blocked ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11px] text-amber-200">
                <TriangleAlert size={13} className="mt-0.5 shrink-0" />
                Hard cap reached. New requests return <span className="mono">429</span> until the
                plan is upgraded or the period resets.
              </div>
            ) : null}

            <div className="space-y-2 border-t border-[var(--line)] pt-3 text-[11px]">
              <Row label="Included" value={`${formatTokens(quota.includedTokens)} tokens`} />
              <Row
                label="Overage"
                value={
                  quota.overageTokens > 0
                    ? `${formatExactTokens(quota.overageTokens)} · ${formatUsd(invoice.overageMicros, true)}`
                    : "None"
                }
              />
              <Row
                label="Requests"
                value={`${totals.successRequests} ok · ${totals.errorRequests} failed`}
              />
              <Row label="Resets" value={`${formatDay(data.period.end)} (${data.period.daysRemaining}d)`} />
            </div>
          </CardContent>
          <CardFooter className="justify-between">
            <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--muted)]">
              {data.plan.requestsPerMinute} rpm limit
            </span>
            <Button size="sm" variant="secondary" onClick={() => onNavigate("billing")}>
              Manage plan <ArrowUpRight size={13} />
            </Button>
          </CardFooter>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <PanelHeading
              title="Model mix"
              description={`Metered usage in ${data.period.label}`}
            />
          </CardHeader>
          <CardContent>
            {data.models.length === 0 ? (
              <EmptyState
                icon={Coins}
                title="No metered calls yet"
                description="Send a request from the playground or through the gateway to populate this breakdown."
                action={
                  <Button size="sm" onClick={() => onNavigate("playground")}>
                    Open playground
                  </Button>
                }
              />
            ) : (
              <div className="space-y-4">
                {data.models.map((model, index) => (
                  <div key={model.model}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <i
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: MODEL_COLORS[index % MODEL_COLORS.length] }}
                        />
                        <span className="truncate text-xs font-medium text-[var(--ink)]">
                          {model.label}
                        </span>
                      </div>
                      <span className="num shrink-0 text-[11px] text-[var(--muted)]">
                        {formatTokens(model.tokens)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.05]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(2, model.sharePct)}%`,
                          background: MODEL_COLORS[index % MODEL_COLORS.length],
                          opacity: 0.8,
                        }}
                      />
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] text-[var(--muted)]">
                      <span>{model.requests} requests</span>
                      <span>{formatUsd(model.costMicros, true)} provider cost</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between">
            <PanelHeading title="Recent requests" description="Newest metered calls first" />
            <Button size="sm" variant="ghost" onClick={() => onNavigate("requests")}>
              View all <ArrowRight size={13} />
            </Button>
          </CardHeader>
          <CardContent className="pt-3">
            {data.events.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No traffic yet"
                description="Calls made through the gateway and playground appear here with live token and cost data."
              />
            ) : (
              <div className="-mx-2 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-[0.1em] text-[var(--muted)]">
                      <th className="px-2 py-2 font-medium">Status</th>
                      <th className="px-2 py-2 font-medium">Model</th>
                      <th className="px-2 py-2 text-right font-medium">Tokens</th>
                      <th className="px-2 py-2 text-right font-medium">Cost</th>
                      <th className="px-2 py-2 text-right font-medium">Latency</th>
                      <th className="px-2 py-2 text-right font-medium">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.events.slice(0, 7).map((event) => (
                      <tr key={event.id} className="border-t border-[var(--line)]/70">
                        <td className="px-2 py-2.5">
                          <StatusBadge status={event.status} />
                        </td>
                        <td className="max-w-[170px] truncate px-2 py-2.5 font-medium text-[var(--ink)]">
                          {event.model}
                          {event.idempotencyKey ? (
                            <span className="ml-2 rounded border border-indigo-400/20 bg-indigo-400/10 px-1 py-0.5 text-[9px] uppercase tracking-wide text-indigo-300">
                              idem
                            </span>
                          ) : null}
                        </td>
                        <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                          {event.status === "success" ? formatExactTokens(event.totalTokens) : "—"}
                        </td>
                        <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                          {event.status === "success" ? formatUsd(event.costMicros, true) : "—"}
                        </td>
                        <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                          {event.latencyMs ? `${event.latencyMs}ms` : "—"}
                        </td>
                        <td className="px-2 py-2.5 text-right text-[10px] text-[var(--muted)]">
                          {formatWhen(event.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <PanelHeading
              title="Invoice preview"
              description="Integer micro-USD math · projected for this period"
              action={<Badge variant="accent">Live</Badge>}
            />
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <Row
              label={`${data.plan.name} subscription`}
              value={formatUsd(invoice.subscriptionMicros)}
            />
            <Row
              label={`Included tokens`}
              value={`${formatExactTokens(data.plan.includedTokens)}`}
              muted
            />
            <Row
              label={`Overage (${formatExactTokens(invoice.overageTokens)} × $${overageRateUsd.toFixed(2)}/M)`}
              value={formatUsd(invoice.overageMicros, true)}
              muted
            />
            <div className="hairline my-1" />
            <Row label="Invoice total" value={formatUsd(invoice.totalMicros)} strong />
            <Row label="Provider cost (COGS)" value={formatUsd(invoice.providerCostMicros, true)} muted />
            <div className="flex items-center justify-between rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
              <span className="flex items-center gap-1.5 text-[11px] text-emerald-200">
                <ShieldCheck size={13} /> Gross margin
              </span>
              <span className="num text-sm font-semibold text-emerald-300">
                {formatUsd(invoice.marginMicros)} · {formatPercent(invoice.marginPct, 1)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <PanelHeading
              title="Billing activity"
              description="Signed webhook events and their processing result"
              action={
                <Button size="sm" variant="ghost" onClick={() => onNavigate("billing")}>
                  Billing <ArrowRight size={13} />
                </Button>
              }
            />
          </CardHeader>
          <CardContent className="space-y-2">
            {data.billingEvents.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="No billing events"
                description="Upgrade a plan to see checkout and invoice events flow through the signed webhook pipeline."
              />
            ) : (
              data.billingEvents.map((event) => (
                <div
                  key={event.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line)]/70 bg-black/10 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-[var(--ink)]">
                      {event.message ?? event.type}
                    </p>
                    <p className="mono mt-0.5 truncate text-[10px] text-[var(--muted)]">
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
                            : "error"
                      }
                    >
                      {event.status}
                    </Badge>
                    <span className="text-[9px] text-[var(--muted)]">
                      {formatWhen(event.createdAt)}
                    </span>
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

function Row({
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
      <span className={muted ? "text-[var(--muted)]" : "text-[var(--muted)]"}>{label}</span>
      <span
        className={
          strong
            ? "num text-sm font-semibold text-[var(--ink)]"
            : "num text-[11px] text-[var(--ink)]"
        }
      >
        {value}
      </span>
    </div>
  );
}

function quoteOverage(micros: number): boolean {
  return micros > 0;
}
