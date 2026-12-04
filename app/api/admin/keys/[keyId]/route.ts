import { guardAdmin } from "@/lib/server/admin-guard";
import { getDb } from "@/lib/db";
import { revokeApiKey } from "@/lib/server/keys";
import { errorBody, jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ keyId: string }> },
) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const { keyId } = await context.params;
  const tenantId = new URL(request.url).searchParams.get("tenantId");
  if (!tenantId) {
    return jsonResponse(errorBody("tenantId is required.", "invalid_request", "invalid_request"), 400);
  }

  const revoked = revokeApiKey(getDb(), tenantId, keyId);
  if (!revoked) {
    return jsonResponse(
      errorBody("Key not found or already revoked.", "invalid_request", "key_not_found"),
      404,
    );
  }
  return jsonResponse({ ok: true, id: keyId });
}
