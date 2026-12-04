import { getDb } from "@/lib/db";
import { authenticateApiKey } from "@/lib/server/keys";
import { getRollup } from "@/lib/db/rollups";
import { invoiceFromRollup, quotaFromRollup } from "@/lib/server/quota";
import { daysRemainingInPeriod, periodEnd, periodKey, periodLabel, periodStart } from "@/lib/time";
import { bearerToken, errorBody, jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Tenant-facing usage endpoint, authenticated with the same bearer key. */
export async function GET(request: Request) {
  const token = bearerToken(request);
  if (!token) {
    return jsonResponse(
      errorBody("Missing API key.", "authentication_error", "missing_api_key"),
      401,
      { "www-authenticate": "Bearer" },
    );
  }
  const auth = authenticateApiKey(getDb(), token);
  if (!auth) {
    return jsonResponse(
      errorBody("Invalid or revoked API key.", "authentication_error", "invalid_api_key"),
      401,
      { "www-authenticate": "Bearer" },
    );
  }

  const period = periodKey();
  const rollup = getRollup(getDb(), auth.tenant.id, period);
  const quota = quotaFromRollup(auth.plan, rollup);
  const invoice = invoiceFromRollup(auth.plan, rollup);

  return jsonResponse({
    tenant: { id: auth.tenant.id, name: auth.tenant.name, plan: auth.plan.id },
    period: {
      key: period,
      label: periodLabel(period),
      start: periodStart(period).toISOString(),
      end: periodEnd(period).toISOString(),
      days_remaining: daysRemainingInPeriod(period),
    },
    usage: {
      requests: rollup.requests,
      success_requests: rollup.success_requests,
      error_requests: rollup.error_requests,
      blocked_requests: rollup.blocked_requests,
      prompt_tokens: rollup.prompt_tokens,
      completion_tokens: rollup.completion_tokens,
      total_tokens: rollup.total_tokens,
      provider_cost_micros: rollup.provider_cost_micros,
    },
    quota: {
      included_tokens: quota.includedTokens,
      used_tokens: quota.usedTokens,
      remaining_tokens: quota.remainingTokens,
      overage_tokens: quota.overageTokens,
      usage_pct: Number(quota.usagePct.toFixed(2)),
      hard_cap: quota.hardCap,
      blocked: quota.blocked,
    },
    invoice: {
      subscription_micros: invoice.subscriptionMicros,
      overage_micros: invoice.overageMicros,
      total_micros: invoice.totalMicros,
    },
    rate_limit: { requests_per_minute: auth.plan.requestsPerMinute },
  });
}
