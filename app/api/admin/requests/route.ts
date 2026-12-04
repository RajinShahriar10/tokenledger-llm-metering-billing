import { guardAdmin } from "@/lib/server/admin-guard";
import { getDb } from "@/lib/db";
import { listUsageEvents } from "@/lib/server/analytics";
import { getTenant } from "@/lib/server/tenants";
import { errorBody, jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const url = new URL(request.url);
  const tenantId = url.searchParams.get("tenantId");
  if (!tenantId) {
    return jsonResponse(errorBody("tenantId is required.", "invalid_request", "invalid_request"), 400);
  }
  const db = getDb();
  if (!getTenant(db, tenantId)) {
    return jsonResponse(errorBody("Unknown tenant.", "invalid_request", "tenant_not_found"), 404);
  }

  const status = url.searchParams.get("status") ?? "all";
  const limit = Number.parseInt(url.searchParams.get("limit") ?? "100", 10);
  return jsonResponse({
    events: listUsageEvents(db, tenantId, {
      status,
      limit: Number.isFinite(limit) ? limit : 100,
    }),
  });
}
