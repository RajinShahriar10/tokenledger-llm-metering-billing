"use client";

import { useCallback, useEffect, useState } from "react";
import { Inbox, Loader2, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import {
  EmptyState,
  PanelHeading,
  StatusBadge,
  formatWhen,
} from "@/components/dashboard/common";
import type { OverviewPayload, UsageEventDto, UsageStatus } from "@/lib/types";
import { formatExactTokens, formatUsd } from "@/lib/money";
import { cn } from "@/lib/utils";

const FILTERS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "success", label: "Success" },
  { value: "upstream_error", label: "Upstream errors" },
  { value: "quota_blocked", label: "Quota blocked" },
  { value: "rate_limited", label: "Rate limited" },
  { value: "invalid_request", label: "Invalid requests" },
  { value: "pending", label: "Pending" },
];

export function RequestsView({
  data,
  onRefresh,
}: {
  data: OverviewPayload;
  onRefresh: () => Promise<void>;
}) {
  const [events, setEvents] = useState<UsageEventDto[]>(data.events);
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(
    async (nextStatus: string) => {
      setLoading(true);
      try {
        const response = await fetch(
          `/api/admin/requests?tenantId=${encodeURIComponent(data.tenant.id)}&status=${nextStatus}&limit=150`,
          { cache: "no-store" },
        );
        if (response.ok) {
          const body = (await response.json()) as { events: UsageEventDto[] };
          setEvents(body.events);
        }
      } finally {
        setLoading(false);
      }
    },
    [data.tenant.id],
  );

  useEffect(() => {
    void load(status);
  }, [load, status]);

  const filtered = events.filter((event) => {
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    return (
      event.model.toLowerCase().includes(needle) ||
      event.requestId.toLowerCase().includes(needle) ||
      (event.errorCode ?? "").toLowerCase().includes(needle) ||
      event.source.toLowerCase().includes(needle)
    );
  });

  const counts = events.reduce<Record<string, number>>((acc, event) => {
    acc[event.status] = (acc[event.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="fade-in space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Request ledger</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
            Every gateway call is an immutable ledger row — including rejected requests, so quota
            blocks and rate limits are auditable.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void load(status);
              void onRefresh();
            }}
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <MiniStat label="Rows shown" value={filtered.length} />
        <MiniStat label="Succeeded" value={counts.success ?? 0} tone="success" />
        <MiniStat
          label="Blocked / limited"
          value={(counts.quota_blocked ?? 0) + (counts.rate_limited ?? 0)}
          tone="warn"
        />
        <MiniStat label="Provider errors" value={counts.upstream_error ?? 0} tone="error" />
      </div>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <PanelHeading
            title="Metered requests"
            description={`Tenant: ${data.tenant.name} · newest first`}
          />
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5e746c]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search model or request id"
                className="focus-ring h-8 w-52 rounded-lg border border-[var(--line)] bg-black/20 pl-8 pr-2 text-xs text-[var(--ink)] placeholder:text-[#5e746c]"
              />
            </div>
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="h-8 w-44 text-xs"
              aria-label="Filter by status"
            >
              {FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </Select>
          </div>
        </CardHeader>
        <CardContent className="pt-3">
          {loading && filtered.length === 0 ? (
            <div className="grid place-items-center py-16 text-[var(--muted)]">
              <Loader2 size={18} className="animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="No matching requests"
              description="Adjust the status filter, or send a call from the playground to create the first ledger row."
            />
          ) : (
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead>
                  <tr className="text-[10px] uppercase tracking-[0.1em] text-[var(--muted)]">
                    <th className="px-2 py-2 font-medium">Status</th>
                    <th className="px-2 py-2 font-medium">Request</th>
                    <th className="px-2 py-2 font-medium">Model</th>
                    <th className="px-2 py-2 text-right font-medium">In / Out</th>
                    <th className="px-2 py-2 text-right font-medium">Total</th>
                    <th className="px-2 py-2 text-right font-medium">Cost</th>
                    <th className="px-2 py-2 text-right font-medium">Latency</th>
                    <th className="px-2 py-2 text-right font-medium">When</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((event) => (
                    <tr key={event.id} className="border-t border-[var(--line)]/70 align-top">
                      <td className="px-2 py-2.5">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={event.status as UsageStatus} />
                          <span className="mono text-[9px] text-[#5b726a]">HTTP {event.httpStatus}</span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="mono block max-w-[170px] truncate text-[10px] text-[var(--muted)]">
                          {event.requestId}
                        </span>
                        <div className="mt-1 flex items-center gap-1.5">
                          <Badge variant={event.source === "playground" ? "info" : "default"}>
                            {event.source}
                          </Badge>
                          {event.idempotencyKey ? <Badge variant="violet">idem</Badge> : null}
                          {event.errorCode ? (
                            <span className="mono text-[9px] text-rose-300/80">{event.errorCode}</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="max-w-[180px] truncate px-2 py-2.5 font-medium text-[var(--ink)]">
                        {event.model}
                      </td>
                      <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                        {event.status === "success" ? (
                          <>
                            {formatExactTokens(event.promptTokens)}
                            <span className="text-[#42564f]"> / </span>
                            {formatExactTokens(event.completionTokens)}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="num px-2 py-2.5 text-right font-medium text-[var(--ink)]">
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
  );
}

function MiniStat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "success" | "warn" | "error";
}) {
  const colors = {
    default: "text-[var(--ink)]",
    success: "text-emerald-300",
    warn: "text-amber-300",
    error: "text-rose-300",
  } as const;
  return (
    <Card className="px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
        {label}
      </p>
      <p className={cn("num mt-1.5 text-xl font-semibold", colors[tone])}>{value}</p>
    </Card>
  );
}
