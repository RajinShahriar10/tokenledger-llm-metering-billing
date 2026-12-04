import type Database from "better-sqlite3";
import { getDb } from "@/lib/db";
import { getRollup } from "@/lib/db/rollups";
import { config } from "@/lib/config";
import { MODELS } from "@/lib/plans";
import {
  daysRemainingInPeriod,
  hourLabel,
  nowIso,
  periodEnd,
  periodKey,
  periodLabel,
  periodStart,
} from "@/lib/time";
import type {
  BillingEventDto,
  ModelUsageDto,
  OverviewPayload,
  SeriesPoint,
  TotalsDto,
  UsageEventDto,
  UsageStatus,
} from "@/lib/types";
import { getTenant, listPlans, listTenants } from "@/lib/server/tenants";
import { listApiKeys } from "@/lib/server/keys";
import { invoiceFromRollup, quotaFromRollup } from "@/lib/server/quota";

interface EventRow {
  id: string;
  request_id: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  provider_cost_micros: number;
  latency_ms: number;
  status: string;
  http_status: number;
  engine: string;
  source: string;
  idempotency_key: string | null;
  error_code: string | null;
  created_at: string;
}

function mapEvent(row: EventRow): UsageEventDto {
  return {
    id: row.id,
    requestId: row.request_id,
    model: row.model,
    promptTokens: row.prompt_tokens,
    completionTokens: row.completion_tokens,
    totalTokens: row.total_tokens,
    costMicros: row.provider_cost_micros,
    latencyMs: row.latency_ms,
    status: row.status as UsageStatus,
    httpStatus: row.http_status,
    engine: row.engine,
    source: row.source,
    idempotencyKey: row.idempotency_key,
    errorCode: row.error_code,
    createdAt: row.created_at,
  };
}

export function listUsageEvents(
  db: Database.Database,
  tenantId: string,
  options: { limit?: number; status?: string } = {},
): UsageEventDto[] {
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 200);
  const rows = options.status && options.status !== "all"
    ? (db
        .prepare(
          `SELECT * FROM usage_events WHERE tenant_id = ? AND status = ?
           ORDER BY created_at DESC LIMIT ?`,
        )
        .all(tenantId, options.status, limit) as EventRow[])
    : (db
        .prepare(
          `SELECT * FROM usage_events WHERE tenant_id = ?
           ORDER BY created_at DESC LIMIT ?`,
        )
        .all(tenantId, limit) as EventRow[]);
  return rows.map(mapEvent);
}

export function listBillingEvents(
  db: Database.Database,
  tenantId: string,
  limit = 12,
): BillingEventDto[] {
  const rows = db
    .prepare(
      `SELECT id, type, status, source, message, created_at FROM billing_events
       WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?`,
    )
    .all(tenantId, limit) as Array<{
    id: string;
    type: string;
    status: string;
    source: string;
    message: string | null;
    created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    status: row.status,
    source: row.source,
    message: row.message,
    createdAt: row.created_at,
  }));
}

function seriesForTenant(
  db: Database.Database,
  tenantId: string,
  hours = 72,
): SeriesPoint[] {
  const now = Date.now();
  const start = new Date(Math.floor(now / 3_600_000) * 3_600_000 - (hours - 1) * 3_600_000);
  const rows = db
    .prepare(
      `SELECT created_at, status, prompt_tokens, completion_tokens, provider_cost_micros
       FROM usage_events
       WHERE tenant_id = ? AND created_at >= ?
       ORDER BY created_at ASC`,
    )
    .all(tenantId, start.toISOString()) as Array<{
    created_at: string;
    status: string;
    prompt_tokens: number;
    completion_tokens: number;
    provider_cost_micros: number;
  }>;

  const buckets = new Map<string, SeriesPoint>();
  for (let i = 0; i < hours; i += 1) {
    const bucketDate = new Date(start.getTime() + i * 3_600_000);
    const bucket = bucketDate.toISOString().slice(0, 13);
    buckets.set(bucket, {
      bucket,
      label: hourLabel(bucketDate.toISOString()),
      requests: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costMicros: 0,
    });
  }

  for (const row of rows) {
    const bucket = row.created_at.slice(0, 13);
    const point = buckets.get(bucket);
    if (!point) continue;
    point.requests += 1;
    if (row.status === "success") {
      point.promptTokens += row.prompt_tokens;
      point.completionTokens += row.completion_tokens;
      point.totalTokens += row.prompt_tokens + row.completion_tokens;
      point.costMicros += row.provider_cost_micros;
    }
  }

  return [...buckets.values()];
}

function modelBreakdown(
  db: Database.Database,
  tenantId: string,
  period: string,
): ModelUsageDto[] {
  const rows = db
    .prepare(
      `SELECT model, COUNT(*) AS requests,
              COALESCE(SUM(total_tokens), 0) AS tokens,
              COALESCE(SUM(provider_cost_micros), 0) AS cost
       FROM usage_events
       WHERE tenant_id = ? AND period = ? AND status = 'success'
       GROUP BY model ORDER BY tokens DESC`,
    )
    .all(tenantId, period) as Array<{
    model: string;
    requests: number;
    tokens: number;
    cost: number;
  }>;
  const total = rows.reduce((sum, row) => sum + row.tokens, 0);
  return rows.map((row) => ({
    model: row.model,
    label: MODELS.find((model) => model.id === row.model)?.label ?? row.model,
    requests: row.requests,
    tokens: row.tokens,
    costMicros: row.cost,
    sharePct: total > 0 ? (row.tokens / total) * 100 : 0,
  }));
}

function totalsFor(
  db: Database.Database,
  tenantId: string,
  period: string,
): TotalsDto {
  const rollup = getRollup(db, tenantId, period);
  const latency = db
    .prepare(
      `SELECT COALESCE(AVG(latency_ms), 0) AS avg_latency FROM usage_events
       WHERE tenant_id = ? AND period = ? AND status = 'success'`,
    )
    .get(tenantId, period) as { avg_latency: number };
  return {
    requests: rollup.requests,
    successRequests: rollup.success_requests,
    errorRequests: rollup.error_requests,
    blockedRequests: rollup.blocked_requests,
    promptTokens: rollup.prompt_tokens,
    completionTokens: rollup.completion_tokens,
    totalTokens: rollup.total_tokens,
    providerCostMicros: rollup.provider_cost_micros,
    successRatePct:
      rollup.requests > 0 ? (rollup.success_requests / rollup.requests) * 100 : 100,
    avgLatencyMs: Math.round(latency.avg_latency),
  };
}

export function getOverview(input: {
  tenantId?: string;
  period?: string;
  db?: Database.Database;
}): OverviewPayload | null {
  const db = input.db ?? getDb();
  const tenant = getTenant(db, input.tenantId);
  if (!tenant) return null;

  const plans = listPlans(db);
  const plan = plans.find((entry) => entry.id === tenant.planId);
  if (!plan) return null;

  const period = input.period && /^\d{4}-\d{2}$/.test(input.period)
    ? input.period
    : periodKey();
  const rollup = getRollup(db, tenant.id, period);

  return {
    tenant,
    tenants: listTenants(db),
    plan,
    plans,
    period: {
      key: period,
      label: periodLabel(period),
      start: periodStart(period).toISOString(),
      end: periodEnd(period).toISOString(),
      daysRemaining: daysRemainingInPeriod(period),
    },
    totals: totalsFor(db, tenant.id, period),
    quota: quotaFromRollup(plan, rollup),
    invoice: invoiceFromRollup(plan, rollup),
    series: seriesForTenant(db, tenant.id),
    models: modelBreakdown(db, tenant.id, period),
    events: listUsageEvents(db, tenant.id, { limit: 12 }),
    billingEvents: listBillingEvents(db, tenant.id, 8),
    keys: listApiKeys(db, tenant.id),
    runtime: {
      llmMode: config.llmMode,
      defaultModel: config.defaultModel,
      stripeMode: config.stripeSecretKey ? "live-test" : "simulator",
      billingMarkupBps: config.billingMarkupBps,
    },
    generatedAt: nowIso(),
  };
}
