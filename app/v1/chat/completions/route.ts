import { getDb } from "@/lib/db";
import { authenticateApiKey } from "@/lib/server/keys";
import { runCompletion } from "@/lib/server/gateway";
import { bearerToken, errorBody, jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const token = bearerToken(request);
  if (!token) {
    return jsonResponse(
      errorBody("Missing API key. Send Authorization: Bearer sk_mtr_...", "authentication_error", "missing_api_key"),
      401,
      { "www-authenticate": "Bearer" },
    );
  }

  const db = getDb();
  const auth = authenticateApiKey(db, token);
  if (!auth) {
    return jsonResponse(
      errorBody("Invalid, revoked, or suspended API key.", "authentication_error", "invalid_api_key"),
      401,
      { "www-authenticate": "Bearer" },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const result = await runCompletion({
    db,
    tenant: auth.tenant,
    plan: auth.plan,
    apiKeyId: auth.key.id,
    source: "api",
    rawBody,
    idempotencyKey: request.headers.get("idempotency-key"),
  });

  return jsonResponse(result.body, result.status, result.headers);
}
