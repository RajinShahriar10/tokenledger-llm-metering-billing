import { z } from "zod";
import { guardAdmin } from "@/lib/server/admin-guard";
import { getDb } from "@/lib/db";
import { getTenant, getPlan } from "@/lib/server/tenants";
import { runCompletion } from "@/lib/server/gateway";
import { errorBody, jsonResponse } from "@/lib/server/http";
import type { ApiErrorBody } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const schema = z.object({
  tenantId: z.string().min(1).max(100),
  prompt: z.string().min(1).max(8_000),
  model: z.string().min(1).max(120).optional(),
  maxTokens: z.number().int().min(1).max(4096).optional(),
  idempotencyKey: z.string().max(200).nullable().optional(),
});

export async function POST(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonResponse(
      errorBody(parsed.error.issues[0]?.message ?? "Invalid request.", "invalid_request", "invalid_request"),
      400,
    );
  }

  const db = getDb();
  const tenant = getTenant(db, parsed.data.tenantId);
  if (!tenant) {
    return jsonResponse(errorBody("Unknown tenant.", "invalid_request", "tenant_not_found"), 404);
  }
  const plan = getPlan(db, tenant.planId);
  if (!plan) {
    return jsonResponse(errorBody("Plan not found.", "invalid_request", "plan_not_found"), 404);
  }

  const result = await runCompletion({
    db,
    tenant,
    plan,
    apiKeyId: null,
    source: "playground",
    idempotencyKey: parsed.data.idempotencyKey ?? null,
    rawBody: {
      model: parsed.data.model,
      messages: [{ role: "user", content: parsed.data.prompt }],
      max_tokens: parsed.data.maxTokens ?? 512,
      temperature: 0.2,
      stream: false,
    },
  });

  if (result.status !== 200) {
    const body = result.body as ApiErrorBody;
    return jsonResponse(
      {
        ok: false,
        status: result.status,
        error: body.error?.message ?? "Request failed.",
        code: body.error?.code ?? "request_failed",
      },
      result.status,
      result.headers,
    );
  }

  return jsonResponse(
    {
      ok: true,
      receipt: result.receipt,
      response: result.body,
    },
    200,
    result.headers,
  );
}
