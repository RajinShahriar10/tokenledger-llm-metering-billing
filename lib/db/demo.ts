import type Database from "better-sqlite3";
import { config } from "@/lib/config";
import { sha256, keyPrefix, randomToken } from "@/lib/ids";
import { modelProviderCostMicros, MODELS, PLANS } from "@/lib/plans";
import { nowIso, periodKey, periodStart } from "@/lib/time";
import { rebuildRollup } from "@/lib/db/rollups";

/** Small deterministic PRNG so demo screenshots are stable across resets. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface TenantSeed {
  id: string;
  name: string;
  slug: string;
  planId: string;
  keyName: string;
  key: string;
  stripeCustomer?: string;
  stripeSubscription?: string;
  success: number;
  errors: number;
  blocked: number;
  tokenMin: number;
  tokenMax: number;
  latencyMin: number;
  latencyMax: number;
  seed: number;
}

const DEMO_TENANTS: TenantSeed[] = [
  {
    id: "ten_acme",
    name: "Acme AI",
    slug: "acme-ai",
    planId: "free",
    keyName: "Default sandbox key",
    key: config.demoApiKey,
    success: 34,
    errors: 1,
    blocked: 4,
    tokenMin: 620,
    tokenMax: 1_150,
    latencyMin: 340,
    latencyMax: 1_150,
    seed: 11,
  },
  {
    id: "ten_northwind",
    name: "Northwind Labs",
    slug: "northwind-labs",
    planId: "pro",
    keyName: "Production",
    key: `sk_mtr_seed_${randomToken(18)}`,
    stripeCustomer: "cus_demo_northwind",
    stripeSubscription: "sub_demo_northwind",
    success: 510,
    errors: 12,
    blocked: 6,
    tokenMin: 2_400,
    tokenMax: 5_600,
    latencyMin: 420,
    latencyMax: 2_600,
    seed: 23,
  },
  {
    id: "ten_orbit",
    name: "Orbit Health",
    slug: "orbit-health",
    planId: "scale",
    keyName: "Production",
    key: `sk_mtr_seed_${randomToken(18)}`,
    stripeCustomer: "cus_demo_orbit",
    stripeSubscription: "sub_demo_orbit",
    success: 1_480,
    errors: 22,
    blocked: 14,
    tokenMin: 4_600,
    tokenMax: 9_800,
    latencyMin: 380,
    latencyMax: 3_100,
    seed: 37,
  },
];

interface SeedEvent {
  id: string;
  tenantId: string;
  apiKeyId: string;
  requestId: string;
  source: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  providerCostMicros: number;
  latencyMs: number;
  status: string;
  engine: string;
  errorCode: string | null;
  createdAt: string;
  period: string;
}

/**
 * Creates three sample tenants plus enough realistic traffic for the dashboard
 * to look alive. Runs once per database (tracked in app_meta). Every event goes
 * through the same table shape and rollup rebuild used by the live gateway.
 */
export function seedDemoData(db: Database.Database): void {
  const now = Date.now();
  const period = periodKey();
  const monthStart = periodStart(period).getTime();
  // Use at most the last six days so charts stay dense even at the start of a month.
  const windowStart = Math.max(monthStart, now - 6 * 86_400_000);
  const span = Math.max(60 * 60 * 1000, now - windowStart);

  const insertTenant = db.prepare(`
    INSERT OR IGNORE INTO tenants (
      id, name, slug, plan_id, status, stripe_customer_id, stripe_subscription_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)
  `);
  const insertKey = db.prepare(`
    INSERT OR IGNORE INTO api_keys (id, tenant_id, name, prefix, key_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertEvent = db.prepare(`
    INSERT OR IGNORE INTO usage_events (
      id, tenant_id, api_key_id, request_id, idempotency_key, source, model,
      prompt_tokens, completion_tokens, total_tokens, provider_cost_micros,
      latency_ms, status, engine, error_code, response_json, created_at, period
    ) VALUES (
      @id, @tenantId, @apiKeyId, @requestId, NULL, @source, @model,
      @promptTokens, @completionTokens, @totalTokens, @providerCostMicros,
      @latencyMs, @status, @engine, @errorCode, NULL, @createdAt, @period
    )
  `);

  const run = db.transaction(() => {
    for (const tenant of DEMO_TENANTS) {
      const createdAt = new Date(windowStart - 2 * 86_400_000).toISOString();
      insertTenant.run(
        tenant.id,
        tenant.name,
        tenant.slug,
        tenant.planId,
        tenant.stripeCustomer ?? null,
        tenant.stripeSubscription ?? null,
        createdAt,
        nowIso(),
      );

      const keyId = `key_${tenant.id.replace(/^ten_/, "")}_seed`;
      insertKey.run(
        keyId,
        tenant.id,
        tenant.keyName,
        keyPrefix(tenant.key),
        sha256(tenant.key),
        createdAt,
      );

      const rng = mulberry32(tenant.seed);
      const events: SeedEvent[] = [];
      const statuses: string[] = [];
      for (let i = 0; i < tenant.success; i += 1) statuses.push("success");
      for (let i = 0; i < tenant.errors; i += 1) statuses.push("upstream_error");
      for (let i = 0; i < tenant.blocked; i += 1) {
        statuses.push(i % 2 === 0 ? "quota_blocked" : "rate_limited");
      }

      for (let i = 0; i < statuses.length; i += 1) {
        const status = statuses[i] as string;
        const offset = Math.floor(rng() * span);
        const createdAtDate = new Date(windowStart + offset);
        const model = MODELS[Math.floor(rng() * MODELS.length)];
        const success = status === "success";
        const promptTokens = success
          ? Math.round(tenant.tokenMin * (0.35 + rng() * 0.45))
          : 0;
        const completionTokens = success ? tenant.tokenMin + Math.round(rng() * (tenant.tokenMax - tenant.tokenMin)) - promptTokens : 0;
        const cost = success
          ? modelProviderCostMicros(model, promptTokens, completionTokens)
          : 0;

        events.push({
          id: `use_seed_${tenant.id}_${i}`,
          tenantId: tenant.id,
          apiKeyId: keyId,
          requestId: `req_seed_${tenant.id.replace("ten_", "")}_${i}`,
          source: "seed",
          model: model.id,
          promptTokens: success ? promptTokens : 0,
          completionTokens: success ? Math.max(0, completionTokens) : 0,
          providerCostMicros: cost,
          latencyMs: Math.round(tenant.latencyMin + rng() * (tenant.latencyMax - tenant.latencyMin)),
          status,
          engine: "ollama",
          errorCode:
            status === "upstream_error"
              ? "upstream_timeout"
              : status === "quota_blocked"
                ? "quota_exceeded"
                : status === "rate_limited"
                  ? "rate_limit_exceeded"
                  : null,
          createdAt: createdAtDate.toISOString(),
          period: periodKey(createdAtDate),
        });
      }

      events.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const event of events) {
        insertEvent.run({
          ...event,
          totalTokens: event.promptTokens + event.completionTokens,
        });
      }

      db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(
        events.length > 0 ? events[events.length - 1].createdAt : null,
        keyId,
      );

      rebuildRollup(db, tenant.id, period);
    }

    const billingEvent = db.prepare(`
      INSERT OR IGNORE INTO billing_events (
        id, tenant_id, stripe_event_id, type, status, source, message, payload_json, created_at
      ) VALUES (?, ?, ?, ?, 'processed', 'seed', ?, ?, ?)
    `);
    billingEvent.run(
      "evt_seed_northwind_checkout",
      "ten_northwind",
      "evt_seed_northwind_checkout",
      "checkout.session.completed",
      "Subscription activated for Pro",
      JSON.stringify({
        id: "evt_seed_northwind_checkout",
        type: "checkout.session.completed",
        data: { object: { metadata: { tenantId: "ten_northwind", planId: "pro" } } },
      }),
      new Date(now - 26 * 86_400_000).toISOString(),
    );
    billingEvent.run(
      "evt_seed_orbit_invoice",
      "ten_orbit",
      "evt_seed_orbit_invoice",
      "invoice.paid",
      "Invoice paid for Scale",
      JSON.stringify({
        id: "evt_seed_orbit_invoice",
        type: "invoice.paid",
        data: { object: { amount_paid: 19_900, currency: "usd" } },
      }),
      new Date(now - 5 * 86_400_000).toISOString(),
    );

    const completedCheckout = db.prepare(`
      INSERT OR IGNORE INTO checkout_sessions (
        id, tenant_id, plan_id, status, provider, amount_cents, url, created_at, completed_at
      ) VALUES (?, ?, ?, 'completed', 'simulator', ?, NULL, ?, ?)
    `);
    const pro = PLANS.find((plan) => plan.id === "pro")!;
    completedCheckout.run(
      "chk_seed_northwind",
      "ten_northwind",
      "pro",
      pro.monthlyPriceCents,
      new Date(now - 26 * 86_400_000 - 60_000).toISOString(),
      new Date(now - 26 * 86_400_000).toISOString(),
    );
  });

  run();
}
