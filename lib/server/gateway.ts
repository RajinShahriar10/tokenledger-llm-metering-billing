import type Database from "better-sqlite3";
import { z } from "zod";
import type { PlanDto, QuotaDto, TenantDto, UsageStatus } from "@/lib/types";
import { modelProviderCostMicros, MODELS, type ModelDefinition } from "@/lib/plans";
import { config } from "@/lib/config";
import { prefixedId, sha256 } from "@/lib/ids";
import { nowIso, periodKey } from "@/lib/time";
import { getRollup, applyRollupDelta } from "@/lib/db/rollups";
import { quotaFromRollup } from "@/lib/server/quota";
import { checkRateLimit, rateLimitHeaders } from "@/lib/server/rate-limit";
import { touchApiKey } from "@/lib/server/keys";
import {
  createMockUpstream,
  defaultUpstream,
  estimatePromptTokens,
  UpstreamError,
  type ChatMessage,
  type Upstream,
} from "@/lib/server/upstream";
import { errorBody } from "@/lib/server/http";
import type { CompletionReceipt } from "@/lib/types";

const contentPart = z.object({
  type: z.string().max(40),
  text: z.string().optional(),
});

const messageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.union([z.string().max(200_000), z.array(contentPart).max(64)]),
});

const completionSchema = z.object({
  model: z.string().trim().min(1).max(120).optional(),
  messages: z.array(messageSchema).min(1).max(64),
  max_tokens: z.number().int().min(1).max(4096).optional(),
  temperature: z.number().min(0).max(2).optional(),
  stream: z.boolean().optional(),
  n: z.number().int().min(1).max(1).optional(),
});

type CompletionRequest = z.infer<typeof completionSchema>;

interface UsageRow {
  id: string;
  tenant_id: string;
  api_key_id: string | null;
  request_id: string;
  idempotency_key: string | null;
  source: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  provider_cost_micros: number;
  latency_ms: number;
  status: string;
  http_status: number;
  engine: string;
  error_code: string | null;
  request_fingerprint: string | null;
  response_json: string | null;
  created_at: string;
  period: string;
}

export interface GatewayResponse {
  status: number;
  body: unknown;
  headers: Record<string, string>;
  replay: boolean;
  receipt?: CompletionReceipt;
}

export interface RunCompletionParams {
  db: Database.Database;
  tenant: TenantDto;
  plan: PlanDto;
  apiKeyId?: string | null;
  source?: "api" | "playground";
  rawBody: unknown;
  idempotencyKey?: string | null;
  upstream?: Upstream;
  applyRateLimit?: boolean;
}

function contentToString(content: string | Array<{ type: string; text?: string }>): string {
  if (typeof content === "string") return content;
  return content
    .map((part) => part.text ?? "")
    .filter(Boolean)
    .join("\n");
}

function normalizeMessages(request: CompletionRequest): ChatMessage[] {
  return request.messages
    .map((message) => ({
      role: message.role,
      content: contentToString(message.content).trim(),
    }))
    .filter((message) => message.content.length > 0);
}

function resolveModel(requested: string | undefined): ModelDefinition | null {
  const id = requested ?? config.defaultModel;
  return MODELS.find((model) => model.id === id) ?? null;
}

function baseHeaders(rate: ReturnType<typeof checkRateLimit> | null): Record<string, string> {
  return rate ? rateLimitHeaders(rate) : {};
}

function quotaHeaders(quota: QuotaDto): Record<string, string> {
  return {
    "x-quota-limit-tokens": String(quota.includedTokens),
    "x-quota-remaining-tokens": String(quota.remainingTokens),
    "x-quota-used-tokens": String(quota.usedTokens),
  };
}

/**
 * Persist a request that never reached the model (bad input, rate limit, quota)
 * so the operations dashboard can show the full traffic picture.
 */
function recordRejected(input: {
  db: Database.Database;
  tenantId: string;
  apiKeyId: string | null;
  source: string;
  model: string;
  status: UsageStatus;
  httpStatus: number;
  code: string;
  message: string;
}): { requestId: string; body: unknown } {
  const db = input.db;
  const requestId = prefixedId("req");
  const createdAt = nowIso();
  const period = periodKey();
  const body = errorBody(input.message, input.status, input.code);

  const run = db.transaction(() => {
    db.prepare(`
      INSERT INTO usage_events (
        id, tenant_id, api_key_id, request_id, idempotency_key, source, model,
        prompt_tokens, completion_tokens, total_tokens, provider_cost_micros,
        latency_ms, status, http_status, engine, error_code, request_fingerprint,
        response_json, created_at, period
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?, NULL, ?, ?, ?)
    `).run(
      prefixedId("use"),
      input.tenantId,
      input.apiKeyId,
      requestId,
      input.source,
      input.model,
      input.status,
      input.httpStatus,
      config.llmMode,
      input.code,
      JSON.stringify(body),
      createdAt,
      period,
    );
    applyRollupDelta(db, {
      tenantId: input.tenantId,
      period,
      status: input.status,
      promptTokens: 0,
      completionTokens: 0,
      providerCostMicros: 0,
    });
  });
  run();
  return { requestId, body };
}

function findByIdempotencyKey(
  db: Database.Database,
  tenantId: string,
  key: string,
): UsageRow | undefined {
  return db
    .prepare("SELECT * FROM usage_events WHERE tenant_id = ? AND idempotency_key = ?")
    .get(tenantId, key) as UsageRow | undefined;
}

function replayResponse(
  db: Database.Database,
  row: UsageRow,
  plan: PlanDto,
  rate: ReturnType<typeof checkRateLimit> | null,
): GatewayResponse {
  const quota = quotaFromRollup(plan, getRollup(db, row.tenant_id, row.period));
  const parsed = row.response_json ? JSON.parse(row.response_json) : null;
  const headers: Record<string, string> = {
    ...baseHeaders(rate),
    ...quotaHeaders(quota),
    "x-request-id": row.request_id,
    "x-idempotent-replay": "true",
    "x-meter-total-tokens": String(row.total_tokens),
  };
  let receipt: CompletionReceipt | undefined;
  if (row.status === "success" && parsed) {
    const choice = parsed?.choices?.[0];
    receipt = {
      requestId: row.request_id,
      model: row.model,
      content: choice?.message?.content ?? "",
      finishReason: choice?.finish_reason ?? "stop",
      promptTokens: row.prompt_tokens,
      completionTokens: row.completion_tokens,
      totalTokens: row.total_tokens,
      providerCostMicros: row.provider_cost_micros,
      latencyMs: row.latency_ms,
      replay: true,
      quota,
      engine: row.engine,
    };
  }
  return {
    status: row.http_status,
    body: parsed ?? errorBody("Request is still in progress.", "conflict", "idempotency_in_progress"),
    headers,
    replay: true,
    receipt,
  };
}

/**
 * The metering pipeline shared by POST /v1/chat/completions and the admin
 * playground:
 *
 *   validate → rate limit → idempotency → quota admission → reserve →
 *   upstream call → settle tokens + cost → update rollups
 */
export async function runCompletion(params: RunCompletionParams): Promise<GatewayResponse> {
  const {
    db,
    tenant,
    plan,
    apiKeyId = null,
    source = "api",
    idempotencyKey: rawIdempotencyKey,
    applyRateLimit = true,
  } = params;

  const parsed = completionSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid request body.";
    const rejected = recordRejected({
      db,
      tenantId: tenant.id,
      apiKeyId,
      source,
      model: "unknown",
      status: "invalid_request",
      httpStatus: 400,
      code: "invalid_request",
      message: `Invalid request: ${message}`,
    });
    return {
      status: 400,
      body: rejected.body,
      headers: { "x-request-id": rejected.requestId },
      replay: false,
    };
  }

  const request = parsed.data;
  if (request.stream) {
    const rejected = recordRejected({
      db,
      tenantId: tenant.id,
      apiKeyId,
      source,
      model: request.model ?? "unknown",
      status: "invalid_request",
      httpStatus: 400,
      code: "streaming_not_supported",
      message: "Streaming is not supported by this gateway. Send stream: false.",
    });
    return {
      status: 400,
      body: rejected.body,
      headers: { "x-request-id": rejected.requestId },
      replay: false,
    };
  }

  const messages = normalizeMessages(request);
  if (messages.length === 0) {
    const rejected = recordRejected({
      db,
      tenantId: tenant.id,
      apiKeyId,
      source,
      model: request.model ?? "unknown",
      status: "invalid_request",
      httpStatus: 400,
      code: "empty_messages",
      message: "At least one non-empty message is required.",
    });
    return {
      status: 400,
      body: rejected.body,
      headers: { "x-request-id": rejected.requestId },
      replay: false,
    };
  }

  const model = resolveModel(request.model);
  if (!model) {
    const rejected = recordRejected({
      db,
      tenantId: tenant.id,
      apiKeyId,
      source,
      model: request.model ?? "unknown",
      status: "invalid_request",
      httpStatus: 400,
      code: "model_not_found",
      message: `Unknown model "${request.model}". Available models: ${MODELS.map((entry) => entry.id).join(", ")}.`,
    });
    return {
      status: 400,
      body: rejected.body,
      headers: { "x-request-id": rejected.requestId },
      replay: false,
    };
  }

  if (tenant.status !== "active") {
    const rejected = recordRejected({
      db,
      tenantId: tenant.id,
      apiKeyId,
      source,
      model: model.id,
      status: "quota_blocked",
      httpStatus: 403,
      code: "tenant_suspended",
      message: "This tenant is suspended. Contact billing support.",
    });
    return {
      status: 403,
      body: rejected.body,
      headers: { "x-request-id": rejected.requestId },
      replay: false,
    };
  }

  let rate: ReturnType<typeof checkRateLimit> | null = null;
  if (applyRateLimit) {
    rate = checkRateLimit(db, tenant.id, plan.requestsPerMinute);
    if (!rate.allowed) {
      const rejected = recordRejected({
        db,
        tenantId: tenant.id,
        apiKeyId,
        source,
        model: model.id,
        status: "rate_limited",
        httpStatus: 429,
        code: "rate_limit_exceeded",
        message: `Rate limit reached (${plan.requestsPerMinute} requests/minute). Retry in ${rate.retryAfterSeconds}s.`,
      });
      return {
        status: 429,
        body: rejected.body,
        headers: {
          ...baseHeaders(rate),
          "retry-after": String(rate.retryAfterSeconds),
          "x-request-id": rejected.requestId,
        },
        replay: false,
      };
    }
  }

  const idempotencyKey = rawIdempotencyKey?.trim() || null;
  if (idempotencyKey && idempotencyKey.length > 200) {
    const rejected = recordRejected({
      db,
      tenantId: tenant.id,
      apiKeyId,
      source,
      model: model.id,
      status: "invalid_request",
      httpStatus: 400,
      code: "invalid_idempotency_key",
      message: "Idempotency-Key must be 200 characters or fewer.",
    });
    return {
      status: 400,
      body: rejected.body,
      headers: { ...baseHeaders(rate), "x-request-id": rejected.requestId },
      replay: false,
    };
  }

  const maxTokens = request.max_tokens ?? 512;
  const temperature = request.temperature ?? 0.2;
  const promptEstimate = estimatePromptTokens(messages);
  const fingerprint = sha256(
    JSON.stringify({
      model: model.id,
      messages,
      maxTokens,
      temperature,
    }),
  );

  // Replays win over quota: the work was already paid for and must return the
  // same bytes even if the tenant has since exhausted its allowance.
  if (idempotencyKey) {
    const existing = findByIdempotencyKey(db, tenant.id, idempotencyKey);
    if (existing) {
      if (existing.request_fingerprint && existing.request_fingerprint !== fingerprint) {
        return {
          status: 409,
          body: errorBody(
            "This Idempotency-Key was already used with a different request body.",
            "invalid_request",
            "idempotency_key_reuse",
          ),
          headers: { ...baseHeaders(rate), "x-request-id": existing.request_id },
          replay: true,
        };
      }
      const stale = Date.now() - new Date(existing.created_at).getTime() > 5 * 60_000;
      if (existing.status === "pending" && !stale) {
        return {
          status: 409,
          body: errorBody(
            "A request with this Idempotency-Key is still in progress.",
            "conflict",
            "idempotency_in_progress",
          ),
          headers: { ...baseHeaders(rate), "x-request-id": existing.request_id },
          replay: true,
        };
      }
      if (existing.status !== "pending") {
        return replayResponse(db, existing, plan, rate);
      }
      // Crash recovery: remove an abandoned pending reservation and retry.
      db.prepare("DELETE FROM usage_events WHERE id = ?").run(existing.id);
    }
  }

  const period = periodKey();
  const rollup = getRollup(db, tenant.id, period);
  const quota = quotaFromRollup(plan, rollup);

  const pendingCutoff = new Date(Date.now() - 10 * 60_000).toISOString();
  const reserved = db
    .prepare(
      `SELECT COALESCE(SUM(total_tokens), 0) AS reserved FROM usage_events
       WHERE tenant_id = ? AND period = ? AND status = 'pending' AND created_at > ?`,
    )
    .get(tenant.id, period, pendingCutoff) as { reserved: number };

  const projected = quota.usedTokens + reserved.reserved + promptEstimate + maxTokens;
  if (plan.hardCap && projected > plan.includedTokens) {
    const rejected = recordRejected({
      db,
      tenantId: tenant.id,
      apiKeyId,
      source,
      model: model.id,
      status: "quota_blocked",
      httpStatus: 429,
      code: "quota_exceeded",
      message: `Monthly token quota reached (${quota.usedTokens.toLocaleString()} of ${plan.includedTokens.toLocaleString()} used). Upgrade to ${plan.id === "free" ? "Pro" : "a larger plan"} to continue.`,
    });
    return {
      status: 429,
      body: rejected.body,
      headers: {
        ...baseHeaders(rate),
        ...quotaHeaders(quota),
        "x-request-id": rejected.requestId,
      },
      replay: false,
    };
  }

  const eventId = prefixedId("use");
  const requestId = prefixedId("req");
  const createdAt = nowIso();

  try {
    db.prepare(`
      INSERT INTO usage_events (
        id, tenant_id, api_key_id, request_id, idempotency_key, source, model,
        prompt_tokens, completion_tokens, total_tokens, provider_cost_micros,
        latency_ms, status, http_status, engine, error_code, request_fingerprint,
        response_json, created_at, period
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'pending', 200, ?, NULL, ?, NULL, ?, ?)
    `).run(
      eventId,
      tenant.id,
      apiKeyId,
      requestId,
      idempotencyKey,
      source,
      model.id,
      promptEstimate,
      maxTokens,
      promptEstimate + maxTokens,
      config.llmMode,
      fingerprint,
      createdAt,
      period,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("UNIQUE") && idempotencyKey) {
      const existing = findByIdempotencyKey(db, tenant.id, idempotencyKey);
      if (existing) return replayResponse(db, existing, plan, rate);
    }
    throw error;
  }

  if (apiKeyId) touchApiKey(db, apiKeyId);

  const upstream = params.upstream ?? defaultUpstream();
  const startedAt = Date.now();
  let result;
  try {
    result = await upstream.complete({
      model: model.id,
      messages,
      maxTokens,
      temperature,
    });
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const upstreamError =
      error instanceof UpstreamError
        ? error
        : new UpstreamError(
            error instanceof Error ? error.message : "The model provider failed.",
            "upstream_error",
          );
    const body = errorBody(upstreamError.message, "upstream_error", upstreamError.code);
    const settle = db.transaction(() => {
      db.prepare(`
        UPDATE usage_events SET
          prompt_tokens = 0, completion_tokens = 0, total_tokens = 0,
          provider_cost_micros = 0, latency_ms = ?, status = 'upstream_error',
          http_status = ?, engine = ?, error_code = ?, response_json = ?
        WHERE id = ?
      `).run(
        latencyMs,
        upstreamError.statusCode,
        config.llmMode,
        upstreamError.code,
        JSON.stringify(body),
        eventId,
      );
      applyRollupDelta(db, {
        tenantId: tenant.id,
        period,
        status: "upstream_error",
        promptTokens: 0,
        completionTokens: 0,
        providerCostMicros: 0,
      });
    });
    settle();
    return {
      status: upstreamError.statusCode,
      body,
      headers: {
        ...baseHeaders(rate),
        ...quotaHeaders(quota),
        "x-request-id": requestId,
        "x-idempotent-replay": "false",
      },
      replay: false,
    };
  }

  const latencyMs = Date.now() - startedAt;
  const providerCostMicros = modelProviderCostMicros(
    model,
    result.promptTokens,
    result.completionTokens,
  );
  const totalTokens = result.promptTokens + result.completionTokens;
  const responseBody = {
    id: `chatcmpl_${requestId}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: model.id,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: result.content },
        finish_reason: result.finishReason,
      },
    ],
    usage: {
      prompt_tokens: result.promptTokens,
      completion_tokens: result.completionTokens,
      total_tokens: totalTokens,
    },
  };

  const settle = db.transaction(() => {
    db.prepare(`
      UPDATE usage_events SET
        prompt_tokens = ?, completion_tokens = ?, total_tokens = ?,
        provider_cost_micros = ?, latency_ms = ?, status = 'success',
        http_status = 200, engine = ?, error_code = NULL, response_json = ?
      WHERE id = ?
    `).run(
      result.promptTokens,
      result.completionTokens,
      totalTokens,
      providerCostMicros,
      latencyMs,
      result.engine,
      JSON.stringify(responseBody),
      eventId,
    );
    applyRollupDelta(db, {
      tenantId: tenant.id,
      period,
      status: "success",
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      providerCostMicros,
    });
  });
  settle();

  const finalQuota = quotaFromRollup(plan, getRollup(db, tenant.id, period));
  const headers: Record<string, string> = {
    ...baseHeaders(rate),
    ...quotaHeaders(finalQuota),
    "x-request-id": requestId,
    "x-meter-model": model.id,
    "x-meter-prompt-tokens": String(result.promptTokens),
    "x-meter-completion-tokens": String(result.completionTokens),
    "x-meter-total-tokens": String(totalTokens),
    "x-meter-cost-micros": String(providerCostMicros),
    "x-idempotent-replay": "false",
  };

  return {
    status: 200,
    body: responseBody,
    headers,
    replay: false,
    receipt: {
      requestId,
      model: model.id,
      content: result.content,
      finishReason: result.finishReason,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      totalTokens,
      providerCostMicros,
      latencyMs,
      replay: false,
      quota: finalQuota,
      engine: result.engine,
    },
  };
}

export { createMockUpstream };
