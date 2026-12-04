import type Database from "better-sqlite3";
import { getDb, resetDatabase } from "@/lib/db";
import { applyRollupDelta } from "@/lib/db/rollups";
import { createTenant, getPlan } from "@/lib/server/tenants";
import { modelProviderCostMicros, MODELS } from "@/lib/plans";
import { nowIso, periodKey } from "@/lib/time";
import type { PlanDto, TenantDto } from "@/lib/types";

export function freshDb(): Database.Database {
  return resetDatabase();
}

export function makeTenant(
  planId = "pro",
  name = "Test Tenant",
): { db: Database.Database; tenant: TenantDto; plan: PlanDto } {
  const db = getDb();
  const tenant = createTenant(db, { name: `${name} ${Math.random().toString(36).slice(2, 8)}`, planId });
  const plan = getPlan(db, planId)!;
  return { db, tenant, plan };
}

export interface InsertEventInput {
  tenantId: string;
  status?: string;
  promptTokens?: number;
  completionTokens?: number;
  costMicros?: number;
  model?: string;
  createdAt?: string;
  latencyMs?: number;
  idempotencyKey?: string | null;
  requestId?: string;
}

export function insertEvent(db: Database.Database, input: InsertEventInput): string {
  const id = `use_test_${Math.random().toString(36).slice(2, 12)}`;
  const promptTokens = input.promptTokens ?? 0;
  const completionTokens = input.completionTokens ?? 0;
  const createdAt = input.createdAt ?? nowIso();
  const status = input.status ?? "success";
  db.prepare(`
    INSERT INTO usage_events (
      id, tenant_id, api_key_id, request_id, idempotency_key, source, model,
      prompt_tokens, completion_tokens, total_tokens, provider_cost_micros,
      latency_ms, status, http_status, engine, error_code, request_fingerprint,
      response_json, created_at, period
    ) VALUES (?, ?, NULL, ?, ?, 'api', ?, ?, ?, ?, ?, ?, ?, 200, 'mock', NULL, NULL, NULL, ?, ?)
  `).run(
    id,
    input.tenantId,
    input.requestId ?? `req_test_${Math.random().toString(36).slice(2, 12)}`,
    input.idempotencyKey ?? null,
    input.model ?? MODELS[0].id,
    status === "success" ? promptTokens : 0,
    status === "success" ? completionTokens : 0,
    status === "success" ? promptTokens + completionTokens : 0,
    status === "success" ? (input.costMicros ?? 0) : 0,
    input.latencyMs ?? 100,
    status,
    createdAt,
    periodKey(new Date(createdAt)),
  );
  applyRollupDelta(db, {
    tenantId: input.tenantId,
    period: periodKey(new Date(createdAt)),
    status: status as never,
    promptTokens: status === "success" ? promptTokens : 0,
    completionTokens: status === "success" ? completionTokens : 0,
    providerCostMicros: status === "success" ? (input.costMicros ?? 0) : 0,
  });
  return id;
}

export function fakeUpstream(
  content = "Hello from the fake upstream.",
  promptTokens = 100,
  completionTokens = 50,
) {
  return {
    async complete() {
      return {
        content,
        promptTokens,
        completionTokens,
        finishReason: "stop",
        engine: "mock" as const,
        upstreamModel: MODELS[0].id,
      };
    },
  };
}

export function meterSampleCost(promptTokens: number, completionTokens: number): number {
  return modelProviderCostMicros(MODELS[0], promptTokens, completionTokens);
}
