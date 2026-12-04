import type Database from "better-sqlite3";
import { getDb } from "@/lib/db";
import { getRollup, rebuildRollup, type RollupRow } from "@/lib/db/rollups";
import { nowIso, periodKey } from "@/lib/time";

export interface ReconcileEntry {
  tenantId: string;
  tenantName: string;
  changed: boolean;
  before: Pick<RollupRow, "requests" | "total_tokens" | "provider_cost_micros">;
  after: Pick<RollupRow, "requests" | "total_tokens" | "provider_cost_micros">;
}

export interface ReconcileReport {
  period: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  tenantsChecked: number;
  driftFixed: number;
  stalePendingSettled: number;
  expiredCheckouts: number;
  entries: ReconcileEntry[];
}

/**
 * Rebuild every aggregate from the immutable usage ledger. This is the safety
 * net for a crashed request, a partial write, or a bad deploy: the ledger is
 * the source of truth, rollups are derived state.
 */
export function reconcile(input: {
  db?: Database.Database;
  period?: string;
  staleMinutes?: number;
} = {}): ReconcileReport {
  const db = input.db ?? getDb();
  const period = input.period ?? periodKey();
  const startedAt = nowIso();
  const started = Date.now();
  const staleCutoff = new Date(
    Date.now() - (input.staleMinutes ?? 10) * 60_000,
  ).toISOString();

  const stale = db
    .prepare(
      `UPDATE usage_events
       SET status = 'upstream_error', http_status = 502, error_code = 'abandoned_request',
           response_json = NULL
       WHERE status = 'pending' AND created_at < ?`,
    )
    .run(staleCutoff);

  const expired = db
    .prepare(
      `UPDATE checkout_sessions SET status = 'expired'
       WHERE status = 'open' AND created_at < ?`,
    )
    .run(new Date(Date.now() - 24 * 60 * 60_000).toISOString());

  const tenants = db
    .prepare("SELECT id, name FROM tenants ORDER BY created_at ASC")
    .all() as Array<{ id: string; name: string }>;

  const entries: ReconcileEntry[] = [];
  let driftFixed = 0;

  for (const tenant of tenants) {
    const before = getRollup(db, tenant.id, period);
    const after = rebuildRollup(db, tenant.id, period);
    const changed =
      before.requests !== after.requests ||
      before.total_tokens !== after.total_tokens ||
      before.provider_cost_micros !== after.provider_cost_micros ||
      before.success_requests !== after.success_requests ||
      before.error_requests !== after.error_requests ||
      before.blocked_requests !== after.blocked_requests;
    if (changed) driftFixed += 1;
    entries.push({
      tenantId: tenant.id,
      tenantName: tenant.name,
      changed,
      before: {
        requests: before.requests,
        total_tokens: before.total_tokens,
        provider_cost_micros: before.provider_cost_micros,
      },
      after: {
        requests: after.requests,
        total_tokens: after.total_tokens,
        provider_cost_micros: after.provider_cost_micros,
      },
    });
  }

  const finishedAt = nowIso();
  return {
    period,
    startedAt,
    finishedAt,
    durationMs: Date.now() - started,
    tenantsChecked: tenants.length,
    driftFixed,
    stalePendingSettled: stale.changes,
    expiredCheckouts: expired.changes,
    entries,
  };
}
