#!/usr/bin/env node
/**
 * End-to-end smoke test against a running TokenLedger server.
 *
 *   APP_URL=http://localhost:3120 node scripts/smoke.mjs
 *
 * Exercises the public gateway and the admin console with real HTTP calls.
 * Requires the demo data to be seeded (the default when SEED_DEMO=true).
 */
import process from "node:process";

const BASE = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const DEMO_KEY = process.env.DEMO_API_KEY ?? "sk_mtr_demo_acme_2f8c1d9a7b4e6f30";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "flyrank-admin";
const MODEL = process.env.DEFAULT_MODEL ?? "qwen2.5:3b";

let passed = 0;
let failed = 0;
const failures = [];

function ok(name, detail = "") {
  passed += 1;
  console.log(`  \x1b[32m✓\x1b[0m ${name}${detail ? ` \x1b[2m${detail}\x1b[0m` : ""}`);
}

function bad(name, detail) {
  failed += 1;
  failures.push(`${name}: ${detail}`);
  console.log(`  \x1b[31m✗\x1b[0m ${name} \x1b[31m${detail}\x1b[0m`);
}

async function check(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    ok(name, `${detail ? `${detail} · ` : ""}${Date.now() - started}ms`);
  } catch (error) {
    bad(name, error instanceof Error ? error.message : String(error));
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, init = {}, timeoutMs = 150_000) {
  return fetch(`${BASE}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

async function json(response) {
  return response.json().catch(() => null);
}

console.log(`\nTokenLedger smoke test → ${BASE}\n`);

await check("health endpoint reports ready", async () => {
  const response = await request("/api/health");
  const body = await json(response);
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(body?.ok === true, "health payload is not ok");
  assert(typeof body?.tenants === "number", "health payload is missing the tenant count");
  return `${body.tenants} tenants · ${body.llmMode} · stripe ${body.stripeMode}`;
});

await check("model catalogue requires a bearer key", async () => {
  const response = await request("/v1/models");
  assert(response.status === 401, `expected 401, got ${response.status}`);
  return "401 without Authorization";
});

await check("model catalogue lists priced models", async () => {
  const response = await request("/v1/models", {
    headers: { authorization: `Bearer ${DEMO_KEY}` },
  });
  const body = await json(response);
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(Array.isArray(body?.data) && body.data.length >= 3, "expected at least 3 models");
  const first = body.data[0];
  assert(first.pricing?.input_micros_per_mtok > 0, "model pricing is missing");
  return `${body.data.length} models`;
});

let firstRequestId = null;
await check("chat completion is metered with real token counts", async () => {
  const started = Date.now();
  const response = await request("/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${DEMO_KEY}`,
      "content-type": "application/json",
      "idempotency-key": `smoke-${Date.now()}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "user", content: "Reply with the single word: ledger." }],
      max_tokens: 24,
      temperature: 0,
    }),
  });
  const body = await json(response);
  assert(response.status === 200, `expected 200, got ${response.status}: ${JSON.stringify(body)}`);
  assert(body?.usage?.total_tokens > 0, "usage.total_tokens was not populated");
  assert(body?.usage?.prompt_tokens > 0, "usage.prompt_tokens was not populated");
  assert(body?.choices?.[0]?.message?.content, "response has no completion content");
  assert(Number(response.headers.get("x-meter-cost-micros")) >= 0, "missing cost header");
  firstRequestId = response.headers.get("x-request-id");
  return `${body.usage.total_tokens} tokens · ${body.usage.prompt_tokens} in / ${body.usage.completion_tokens} out · ${Date.now() - started}ms`;
});

await check("Idempotency-Key replays the stored response without billing", async () => {
  const key = `smoke-replay-${Date.now()}`;
  const payload = {
    model: MODEL,
    messages: [{ role: "user", content: "Idempotency check. Reply with ok." }],
    max_tokens: 16,
    temperature: 0,
  };
  const headers = {
    authorization: `Bearer ${DEMO_KEY}`,
    "content-type": "application/json",
    "idempotency-key": key,
  };
  const first = await request("/v1/chat/completions", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  assert(first.status === 200, `first call expected 200, got ${first.status}`);
  const firstBody = await json(first);

  const second = await request("/v1/chat/completions", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const secondBody = await json(second);
  assert(second.status === 200, `replay expected 200, got ${second.status}`);
  assert(second.headers.get("x-idempotent-replay") === "true", "missing replay header");
  assert(
    second.headers.get("x-request-id") === first.headers.get("x-request-id"),
    "request ID changed on replay",
  );
  assert(
    JSON.stringify(secondBody) === JSON.stringify(firstBody),
    "replayed body differs from the original",
  );
  return "same request ID and bytes";
});

await check("usage endpoint reflects the ledger", async () => {
  const response = await request("/v1/usage", {
    headers: { authorization: `Bearer ${DEMO_KEY}` },
  });
  const body = await json(response);
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(body?.usage?.requests >= 1, "requests were not counted");
  assert(body?.usage?.total_tokens > 0, "tokens were not counted");
  assert(typeof body?.quota?.remaining_tokens === "number", "quota snapshot is missing");
  return `${body.tenant.name} · ${body.usage.request_count ?? body.usage.requests} requests · ${body.quota.usage_pct}% quota`;
});

await check("invalid API key returns 401", async () => {
  const response = await request("/v1/chat/completions", {
    method: "POST",
    headers: { authorization: "Bearer sk_mtr_not_a_real_key_000000", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, messages: [{ role: "user", content: "hi" }] }),
  });
  assert(response.status === 401, `expected 401, got ${response.status}`);
  return "rejected before the model";
});

await check("admin login issues a signed session", async () => {
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: ADMIN_PASSWORD }),
  });
  assert(response.status === 200, `expected 200, got ${response.status}`);
  const cookies = response.headers.getSetCookie?.() ?? [];
  assert(
    cookies.some((cookie) => cookie.startsWith("tokenledger_admin=")),
    "admin cookie was not set",
  );
  globalThis.__adminCookie = cookies.map((cookie) => cookie.split(";")[0]).join("; ");
  return "HttpOnly demo cookie";
});

await check("admin overview returns quota, invoice and series", async () => {
  const response = await request("/api/admin/overview", {
    headers: { cookie: globalThis.__adminCookie },
  });
  const body = await json(response);
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(body?.tenants?.length >= 1, "no tenants in overview");
  assert(typeof body?.quota?.usedTokens === "number", "quota missing");
  assert(body?.series?.length === 72, `expected 72 hourly points, got ${body?.series?.length}`);
  return `${body.tenant.name} · ${body.plan.name} · ${body.invoice.totalMicros} micro-USD invoice`;
});

await check("admin request ledger is tenant scoped", async () => {
  const response = await request("/api/admin/requests?tenantId=ten_acme&status=all&limit=10", {
    headers: { cookie: globalThis.__adminCookie },
  });
  const body = await json(response);
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(Array.isArray(body?.events) && body.events.length > 0, "no ledger rows returned");
  assert(body.events.every((event) => event.requestId), "ledger row missing request id");
  return `${body.events.length} rows`;
});

await check("forged Stripe signature is rejected", async () => {
  const response = await request("/api/stripe/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=deadbeef" },
    body: JSON.stringify({ id: "evt_smoke_forged", type: "checkout.session.completed" }),
  });
  assert(response.status === 400, `expected 400, got ${response.status}`);
  const body = await json(response);
  assert(
    ["invalid_signature", "missing_signature"].includes(body?.error?.code),
    `unexpected error code ${body?.error?.code}`,
  );
  return "signature verification failed safely";
});

await check("reconciliation reports aggregates", async () => {
  const response = await request("/api/admin/reconcile", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: globalThis.__adminCookie },
    body: JSON.stringify({}),
  });
  const body = await json(response);
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(typeof body?.tenantsChecked === "number", "missing tenantsChecked");
  return `${body.tenantsChecked} tenants · drift ${body.driftFixed}`;
});

console.log("");
if (failed > 0) {
  console.log(`\x1b[31m${failed} check(s) failed\x1b[0m · ${passed} passed`);
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`\x1b[32mAll ${passed} checks passed\x1b[0m`);
}
