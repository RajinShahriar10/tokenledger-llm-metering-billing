import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { reconcile } from "@/lib/server/reconciliation";
import { getRollup } from "@/lib/db/rollups";
import { freshDb, insertEvent, makeTenant } from "./helpers";

describe("reconciliation", () => {
  beforeEach(() => {
    freshDb();
  });

  it("repairs a corrupted rollup from the immutable ledger", () => {
    const { db, tenant } = makeTenant("pro");
    insertEvent(db, { tenantId: tenant.id, promptTokens: 1_000, completionTokens: 500, costMicros: 250 });
    insertEvent(db, { tenantId: tenant.id, promptTokens: 2_000, completionTokens: 1_000, costMicros: 500 });
    insertEvent(db, { tenantId: tenant.id, status: "upstream_error" });

    db.prepare(
      "UPDATE usage_rollups SET total_tokens = 999999, provider_cost_micros = 1 WHERE tenant_id = ?",
    ).run(tenant.id);

    const report = reconcile({ db });

    expect(report.tenantsChecked).toBe(1);
    expect(report.driftFixed).toBe(1);
    expect(report.entries[0].before.total_tokens).toBe(999_999);
    expect(report.entries[0].after.total_tokens).toBe(4_500);
    expect(report.entries[0].after.requests).toBe(3);

    const repaired = getRollup(db, tenant.id);
    expect(repaired.total_tokens).toBe(4_500);
    expect(repaired.provider_cost_micros).toBe(750);
    expect(repaired.success_requests).toBe(2);
    expect(repaired.error_requests).toBe(1);
  });

  it("settles abandoned pending requests and counts them as errors", () => {
    const { db, tenant } = makeTenant("pro");
    const old = new Date(Date.now() - 30 * 60_000).toISOString();
    insertEvent(db, {
      tenantId: tenant.id,
      status: "pending",
      promptTokens: 400,
      completionTokens: 512,
      createdAt: old,
    });

    const report = reconcile({ db, staleMinutes: 10 });
    expect(report.stalePendingSettled).toBe(1);

    const event = db
      .prepare("SELECT status, error_code FROM usage_events WHERE tenant_id = ?")
      .get(tenant.id) as { status: string; error_code: string };
    expect(event).toEqual({ status: "upstream_error", error_code: "abandoned_request" });

    const rollup = getRollup(db, tenant.id);
    expect(rollup.error_requests).toBe(1);
    expect(rollup.total_tokens).toBe(0);
  });

  it("reports no drift when aggregates are already correct", () => {
    const { db, tenant } = makeTenant("pro");
    insertEvent(db, { tenantId: tenant.id, promptTokens: 100, completionTokens: 20 });
    const report = reconcile({ db });
    expect(report.driftFixed).toBe(0);
    expect(report.entries[0].changed).toBe(false);
  });
});
