import { beforeEach, describe, expect, it } from "vitest";
import { runCompletion } from "@/lib/server/gateway";
import { UpstreamError } from "@/lib/server/upstream";
import { getRollup } from "@/lib/db/rollups";
import { modelProviderCostMicros, MODELS } from "@/lib/plans";
import { fakeUpstream, freshDb, insertEvent, makeTenant } from "./helpers";
import type { CompletionReceipt } from "@/lib/types";

const BODY = {
  model: "qwen2.5:3b",
  messages: [{ role: "user", content: "Explain usage-based billing in one sentence." }],
  max_tokens: 128,
  temperature: 0.2,
};

describe("gateway metering pipeline", () => {
  beforeEach(() => {
    freshDb();
  });

  it("meters real token counts, provider cost and quota", async () => {
    const { db, tenant, plan } = makeTenant("pro");
    const result = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: BODY,
      upstream: fakeUpstream("Metering is the bridge between usage and money.", 1_200, 800),
    });

    expect(result.status).toBe(200);
    expect(result.replay).toBe(false);
    const body = result.body as {
      usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
      choices: Array<{ message: { content: string } }>;
    };
    expect(body.usage).toEqual({ prompt_tokens: 1_200, completion_tokens: 800, total_tokens: 2_000 });
    expect(body.choices[0].message.content).toContain("bridge");

    const event = db
      .prepare("SELECT * FROM usage_events WHERE tenant_id = ?")
      .get(tenant.id) as {
      status: string;
      total_tokens: number;
      provider_cost_micros: number;
      response_json: string;
    };
    expect(event.status).toBe("success");
    expect(event.total_tokens).toBe(2_000);
    expect(event.provider_cost_micros).toBe(
      modelProviderCostMicros(MODELS[0], 1_200, 800),
    );

    const rollup = getRollup(db, tenant.id);
    expect(rollup.requests).toBe(1);
    expect(rollup.success_requests).toBe(1);
    expect(rollup.total_tokens).toBe(2_000);
    expect(result.headers["x-meter-total-tokens"]).toBe("2000");
    expect(result.headers["x-quota-remaining-tokens"]).toBe(
      String(plan.includedTokens - 2_000),
    );

    const receipt = result.receipt as CompletionReceipt;
    expect(receipt.quota.usedTokens).toBe(2_000);
    expect(receipt.engine).toBe("mock");
  });

  it("returns the exact same response for a repeated Idempotency-Key and meters once", async () => {
    const { db, tenant, plan } = makeTenant("pro");
    let calls = 0;
    const upstream = {
      async complete() {
        calls += 1;
        return {
          content: "Only once.",
          promptTokens: 120,
          completionTokens: 30,
          finishReason: "stop",
          engine: "mock" as const,
          upstreamModel: MODELS[0].id,
        };
      },
    };

    const first = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: BODY,
      idempotencyKey: "checkout-42",
      upstream,
    });
    const second = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: BODY,
      idempotencyKey: "checkout-42",
      upstream,
    });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.replay).toBe(true);
    expect(second.headers["x-idempotent-replay"]).toBe("true");
    expect(second.headers["x-request-id"]).toBe(first.headers["x-request-id"]);
    expect(second.body).toEqual(first.body);
    expect(calls).toBe(1);

    const count = db
      .prepare("SELECT COUNT(*) AS count FROM usage_events WHERE tenant_id = ?")
      .get(tenant.id) as { count: number };
    expect(count.count).toBe(1);
    expect(getRollup(db, tenant.id).total_tokens).toBe(150);
    expect(second.receipt?.replay).toBe(true);
  });

  it("rejects reuse of an Idempotency-Key with a different payload", async () => {
    const { db, tenant, plan } = makeTenant("pro");
    await runCompletion({
      db,
      tenant,
      plan,
      rawBody: BODY,
      idempotencyKey: "same-key",
      upstream: fakeUpstream(),
    });
    const conflict = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: { ...BODY, max_tokens: 256 },
      idempotencyKey: "same-key",
      upstream: fakeUpstream(),
    });
    expect(conflict.status).toBe(409);
    expect((conflict.body as { error: { code: string } }).error.code).toBe(
      "idempotency_key_reuse",
    );
    expect(getRollup(db, tenant.id).requests).toBe(1);
  });

  it("rejects a duplicate while the first request is still in flight", async () => {
    const { db, tenant, plan } = makeTenant("pro");
    insertEvent(db, {
      tenantId: tenant.id,
      status: "pending",
      idempotencyKey: "busy-key",
    });
    const result = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: BODY,
      idempotencyKey: "busy-key",
      upstream: fakeUpstream(),
    });
    expect(result.status).toBe(409);
    expect((result.body as { error: { code: string } }).error.code).toBe(
      "idempotency_in_progress",
    );
  });

  it("records failed upstream calls without billing tokens", async () => {
    const { db, tenant, plan } = makeTenant("pro");
    const failing = {
      async complete(): Promise<never> {
        throw new UpstreamError("Model timed out.", "model_timeout");
      },
    };
    const result = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: BODY,
      idempotencyKey: "will-fail",
      upstream: failing,
    });

    expect(result.status).toBe(502);
    expect((result.body as { error: { code: string } }).error.code).toBe("model_timeout");

    const rollup = getRollup(db, tenant.id);
    expect(rollup.requests).toBe(1);
    expect(rollup.error_requests).toBe(1);
    expect(rollup.total_tokens).toBe(0);

    const event = db
      .prepare("SELECT status, http_status FROM usage_events WHERE tenant_id = ?")
      .get(tenant.id) as { status: string; http_status: number };
    expect(event).toEqual({ status: "upstream_error", http_status: 502 });
  });

  it("enforces a hard quota before generation, including in-flight reservations", async () => {
    const { db, tenant, plan } = makeTenant("free");
    insertEvent(db, {
      tenantId: tenant.id,
      promptTokens: 49_600,
      completionTokens: 0,
      costMicros: 1_000,
    });

    const blocked = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: { ...BODY, max_tokens: 512 },
      upstream: fakeUpstream(),
    });
    expect(blocked.status).toBe(429);
    expect((blocked.body as { error: { code: string } }).error.code).toBe("quota_exceeded");

    const allowed = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: { ...BODY, max_tokens: 50 },
      upstream: fakeUpstream("ok", 10, 5),
    });
    expect(allowed.status).toBe(200);
    expect(allowed.receipt?.quota.usedTokens).toBe(49_615);

    const rollup = getRollup(db, tenant.id);
    expect(rollup.blocked_requests).toBe(1);
    expect(rollup.success_requests).toBe(2);
  });

  it("blocks at exactly the hard cap", async () => {
    const { db, tenant, plan } = makeTenant("free");
    insertEvent(db, {
      tenantId: tenant.id,
      promptTokens: 50_000,
      completionTokens: 0,
    });
    const result = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: BODY,
      upstream: fakeUpstream(),
    });
    expect(result.status).toBe(429);
    expect(result.receipt).toBeUndefined();
  });

  it("applies the tenant rate limit", async () => {
    const db = freshDb();
    db.prepare("UPDATE plans SET requests_per_minute = 2 WHERE id = 'pro'").run();
    const { tenant, plan } = makeTenant("pro");

    const one = await runCompletion({ db, tenant, plan, rawBody: BODY, upstream: fakeUpstream() });
    const two = await runCompletion({ db, tenant, plan, rawBody: BODY, upstream: fakeUpstream() });
    const three = await runCompletion({ db, tenant, plan, rawBody: BODY, upstream: fakeUpstream() });

    expect(one.status).toBe(200);
    expect(two.status).toBe(200);
    expect(three.status).toBe(429);
    expect((three.body as { error: { code: string } }).error.code).toBe(
      "rate_limit_exceeded",
    );
    expect(three.headers["retry-after"]).toBeDefined();
  });

  it("rejects unknown models without calling upstream or billing tokens", async () => {
    const { db, tenant, plan } = makeTenant("pro");
    let calls = 0;
    const result = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: { ...BODY, model: "does-not-exist" },
      upstream: {
        async complete() {
          calls += 1;
          return {
            content: "x",
            promptTokens: 1,
            completionTokens: 1,
            finishReason: "stop",
            engine: "mock" as const,
            upstreamModel: "x",
          };
        },
      },
    });
    expect(result.status).toBe(400);
    expect(calls).toBe(0);
    expect(getRollup(db, tenant.id).blocked_requests).toBe(1);
    expect(getRollup(db, tenant.id).total_tokens).toBe(0);
  });

  it("rejects streaming explicitly", async () => {
    const { db, tenant, plan } = makeTenant("pro");
    const result = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: { ...BODY, stream: true },
      upstream: fakeUpstream(),
    });
    expect(result.status).toBe(400);
    expect((result.body as { error: { code: string } }).error.code).toBe(
      "streaming_not_supported",
    );
  });

  it("allows overage on paid plans and leaves the hard cap off", async () => {
    const { db, tenant, plan } = makeTenant("pro");
    insertEvent(db, {
      tenantId: tenant.id,
      promptTokens: 1_999_900,
      completionTokens: 0,
      costMicros: 120_000,
    });
    const result = await runCompletion({
      db,
      tenant,
      plan,
      rawBody: BODY,
      upstream: fakeUpstream("overage is fine", 100, 50),
    });
    expect(result.status).toBe(200);
    expect(result.receipt?.quota.overageTokens).toBe(50);
    expect(result.receipt?.quota.blocked).toBe(false);
  });
});
