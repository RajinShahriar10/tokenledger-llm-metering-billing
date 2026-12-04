import { guardAdmin } from "@/lib/server/admin-guard";
import { getOverview } from "@/lib/server/analytics";
import { errorBody, jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const url = new URL(request.url);
  const overview = getOverview({
    tenantId: url.searchParams.get("tenantId") ?? undefined,
    period: url.searchParams.get("period") ?? undefined,
  });
  if (!overview) {
    return jsonResponse(
      errorBody("No tenant found. Seed the demo data or create a tenant.", "invalid_request", "tenant_not_found"),
      404,
    );
  }
  return jsonResponse(overview);
}
