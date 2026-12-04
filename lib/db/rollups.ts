import type Database from "better-sqlite3";
import { nowIso, periodKey } from "@/lib/time";

export type UsageStatus =
  | "pending"
  | "success"
  | "upstream_error"
  | "quota_blocked"
  | "rate_limited"
  | "invalid_request";

export interface RollupDelta {
  tenantId: string;
  period: string;
  status: UsageStatus;
  promptTokens: number;
  completionTokens: number;
  providerCostMicros: number;
  updatedAt?: string;
}

export function isBlockedStatus(status: UsageStatus): boolean {
  return status === "quota_blocked" || status === "rate_limited" || status === "invalid_request";
}

/**
 * Apply one usage event to the per-tenant, per-period aggregate.
 * Pending events are intentionally not counted until they settle.
 */
export function applyRollupDelta(db: Database.Database, delta: RollupDelta): void {
  if (delta.status === "pending") return;
  const success = delta.status === "success" ? 1 : 0;
  const error = delta.status === "upstream_error" ? 1 : 0;
  const blocked = isBlockedStatus(delta.status) ? 1 : 0;

  db.prepare(`
    INSERT INTO usage_rollups (
      tenant_id, period, requests, success_requests, error_requests, blocked_requests,
      prompt_tokens, completion_tokens, total_tokens, provider_cost_micros, updated_at
    ) VALUES (
      @tenantId, @period, 1, @success, @error, @blocked,
      @promptTokens, @completionTokens, @totalTokens, @providerCostMicros, @updatedAt
    )
    ON CONFLICT(tenant_id, period) DO UPDATE SET
      requests = requests + 1,
      success_requests = success_requests + @success,
      error_requests = error_requests + @error,
      blocked_requests = blocked_requests + @blocked,
      prompt_tokens = prompt_tokens + @promptTokens,
      completion_tokens = completion_tokens + @completionTokens,
      total_tokens = total_tokens + @totalTokens,
      provider_cost_micros = provider_cost_micros + @providerCostMicros,
      updated_at = @updatedAt
  `).run({
    tenantId: delta.tenantId,
    period: delta.period,
    success,
    error,
    blocked,
    promptTokens: delta.promptTokens,
    completionTokens: delta.completionTokens,
    totalTokens: delta.promptTokens + delta.completionTokens,
    providerCostMicros: delta.providerCostMicros,
    updatedAt: delta.updatedAt ?? nowIso(),
  });
}

export interface RollupRow {
  tenant_id: string;
  period: string;
  requests: number;
  success_requests: number;
  error_requests: number;
  blocked_requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  provider_cost_micros: number;
  updated_at: string;
}

export function getRollup(
  db: Database.Database,
  tenantId: string,
  period = periodKey(),
): RollupRow {
  const row = db
    .prepare("SELECT * FROM usage_rollups WHERE tenant_id = ? AND period = ?")
    .get(tenantId, period) as RollupRow | undefined;
  return (
    row ?? {
      tenant_id: tenantId,
      period,
      requests: 0,
      success_requests: 0,
      error_requests: 0,
      blocked_requests: 0,
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
      provider_cost_micros: 0,
      updated_at: nowIso(),
    }
  );
}

/** Recompute one tenant/period rollup from the event ledger. */
export function rebuildRollup(
  db: Database.Database,
  tenantId: string,
  period: string,
): RollupRow {
  const totals = db
    .prepare(
      `
      SELECT
        COUNT(*) AS requests,
        COALESCE(SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END), 0) AS success_requests,
        COALESCE(SUM(CASE WHEN status = 'upstream_error' THEN 1 ELSE 0 END), 0) AS error_requests,
        COALESCE(SUM(CASE WHEN status IN ('quota_blocked', 'rate_limited', 'invalid_request') THEN 1 ELSE 0 END), 0) AS blocked_requests,
        COALESCE(SUM(CASE WHEN status = 'success' THEN prompt_tokens ELSE 0 END), 0) AS prompt_tokens,
        COALESCE(SUM(CASE WHEN status = 'success' THEN completion_tokens ELSE 0 END), 0) AS completion_tokens,
        COALESCE(SUM(CASE WHEN status = 'success' THEN total_tokens ELSE 0 END), 0) AS total_tokens,
        COALESCE(SUM(CASE WHEN status = 'success' THEN provider_cost_micros ELSE 0 END), 0) AS provider_cost_micros
      FROM usage_events
      WHERE tenant_id = ? AND period = ? AND status <> 'pending'
    `,
    )
    .get(tenantId, period) as Omit<RollupRow, "tenant_id" | "period" | "updated_at">;

  const updatedAt = nowIso();
  db.prepare(`
    INSERT INTO usage_rollups (
      tenant_id, period, requests, success_requests, error_requests, blocked_requests,
      prompt_tokens, completion_tokens, total_tokens, provider_cost_micros, updated_at
    ) VALUES (
      @tenantId, @period, @requests, @success, @error, @blocked,
      @prompt, @completion, @total, @cost, @updatedAt
    )
    ON CONFLICT(tenant_id, period) DO UPDATE SET
      requests = excluded.requests,
      success_requests = excluded.success_requests,
      error_requests = excluded.error_requests,
      blocked_requests = excluded.blocked_requests,
      prompt_tokens = excluded.prompt_tokens,
      completion_tokens = excluded.completion_tokens,
      total_tokens = excluded.total_tokens,
      provider_cost_micros = excluded.provider_cost_micros,
      updated_at = excluded.updated_at
  `).run({
    tenantId,
    period,
    requests: totals.requests,
    success: totals.success_requests,
    error: totals.error_requests,
    blocked: totals.blocked_requests,
    prompt: totals.prompt_tokens,
    completion: totals.completion_tokens,
    total: totals.total_tokens,
    cost: totals.provider_cost_micros,
    updatedAt,
  });

  return getRollup(db, tenantId, period);
}
