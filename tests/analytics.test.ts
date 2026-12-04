import { beforeEach, describe, expect, it } from "vitest";
import { getOverview } from "@/lib/server/analytics";
import { freshDb, insertEvent, makeTenant } from "./helpers";

describe("overview analytics", () => {
  beforeEach(() => {
    freshDb();
  });

  it("assembles totals, quota, invoice, series and model breakdown", () => {
    const { db, tenant } = makeTenant("pro");
    insertEvent(db, {
      tenantId: tenant.id,
      promptTokens: 1_000_000,
      completionTokens: 500_000,
      costMicros: 150_000,
      model: "qwen2.5:3b",
    });
    insertEvent(db, {
      tenantId: tenant.id,
      promptTokens: 500_000,
      completionTokens: 100_000,
      costMicros: 40_000,
      model: "llama3.1:latest",
    });
    insertEvent(db, { tenantId: tenant.id, status: "upstream_error" });

    const overview = getOverview({ tenantId: tenant.id, db })!;
    expect(overview.totals.requests).toBe(3);
    expect(overview.totals.successRequests).toBe(2);
    expect(overview.totals.errorRequests).toBe(1);
    expect(overview.totals.totalTokens).toBe(2_100_000);
    expect(overview.totals.providerCostMicros).toBe(190_000);
    expect(overview.totals.successRatePct).toBeCloseTo(66.67, 1);

    expect(overview.quota.usedTokens).toBe(2_100_000);
    expect(overview.quota.overageTokens).toBe(100_000);
    expect(overview.quota.usagePct).toBeCloseTo(105, 5);
    expect(overview.quota.blocked).toBe(false);

    expect(overview.invoice.subscriptionMicros).toBe(49_000_000);
    expect(overview.invoice.overageMicros).toBe(120_000);
    expect(overview.invoice.totalMicros).toBe(49_120_000);
    expect(overview.invoice.marginMicros).toBe(48_930_000);

    expect(overview.series).toHaveLength(72);
    expect(overview.series.reduce((sum, point) => sum + point.totalTokens, 0)).toBe(2_100_000);
    expect(overview.models).toHaveLength(2);
    expect(overview.models[0].model).toBe("qwen2.5:3b");
    expect(overview.models[0].sharePct).toBeCloseTo((1_500_000 / 2_100_000) * 100, 4);
    expect(overview.events).toHaveLength(3);
  });

  it("returns null for an unknown tenant", () => {
    freshDb();
    expect(getOverview({ tenantId: "ten_missing" })).toBeNull();
  });
});
