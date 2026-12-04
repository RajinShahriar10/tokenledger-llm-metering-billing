import type { InvoiceDto, PlanDto, QuotaDto } from "@/lib/types";
import { getRollup, type RollupRow } from "@/lib/db/rollups";
import { projectedInvoiceMicros } from "@/lib/money";
import type Database from "better-sqlite3";
import { periodKey } from "@/lib/time";

export function quotaFromRollup(plan: PlanDto, rollup: RollupRow): QuotaDto {
  const usedTokens = rollup.total_tokens;
  const remainingTokens = Math.max(0, plan.includedTokens - usedTokens);
  const overage = Math.max(0, usedTokens - plan.includedTokens);
  const usagePct = plan.includedTokens > 0 ? (usedTokens / plan.includedTokens) * 100 : 0;
  return {
    includedTokens: plan.includedTokens,
    usedTokens,
    remainingTokens,
    overageTokens: overage,
    usagePct,
    hardCap: plan.hardCap,
    blocked: plan.hardCap && usedTokens >= plan.includedTokens,
  };
}

export function invoiceFromRollup(plan: PlanDto, rollup: RollupRow): InvoiceDto {
  const invoice = projectedInvoiceMicros({
    monthlyPriceCents: plan.monthlyPriceCents,
    includedTokens: plan.includedTokens,
    overageMicrosPerMtok: plan.overageMicrosPerMtok,
    totalTokens: rollup.total_tokens,
  });
  const marginMicros = invoice.totalMicros - rollup.provider_cost_micros;
  const marginPct =
    invoice.totalMicros > 0 ? (marginMicros / invoice.totalMicros) * 100 : 0;
  return {
    ...invoice,
    providerCostMicros: rollup.provider_cost_micros,
    marginMicros,
    marginPct,
  };
}

export function getQuota(
  db: Database.Database,
  tenantId: string,
  plan: PlanDto,
  period = periodKey(),
): QuotaDto {
  return quotaFromRollup(plan, getRollup(db, tenantId, period));
}

/** True when the tenant's hard cap has been reached. */
export function isQuotaBlocked(
  db: Database.Database,
  tenantId: string,
  plan: PlanDto,
  period = periodKey(),
): boolean {
  if (!plan.hardCap) return false;
  const rollup = getRollup(db, tenantId, period);
  return rollup.total_tokens >= plan.includedTokens;
}
