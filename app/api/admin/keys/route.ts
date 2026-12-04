import { z } from "zod";
import type Database from "better-sqlite3";
import { guardAdmin } from "@/lib/server/admin-guard";
import { getDb } from "@/lib/db";
import { createApiKey, listApiKeys } from "@/lib/server/keys";
import { getTenant } from "@/lib/server/tenants";
import { errorBody, jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const schema = z.object({
  tenantId: z.string().min(1).max(100),
  name: z.string().min(2).max(60),
});

export async function GET(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;
  const db: Database.Database = getDb();
  const tenantId = new URL(request.url).searchParams.get("tenantId");
  if (!tenantId) return jsonResponse(errorBody("tenantId is required.", "invalid_request", "invalid_request"), 400);
  if (!getTenant(db, tenantId)) {
    return jsonResponse(errorBody("Unknown tenant.", "invalid_request", "tenant_not_found"), 404);
  }
  return jsonResponse({ keys: listApiKeys(db, tenantId) });
}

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
  if (!getTenant(db, parsed.data.tenantId)) {
    return jsonResponse(errorBody("Unknown tenant.", "invalid_request", "tenant_not_found"), 404);
  }

  const created = createApiKey(db, parsed.data.tenantId, parsed.data.name);
  return jsonResponse(
    {
      key: created.record,
      plaintext: created.plaintext,
      notice: "Copy this key now. Only its SHA-256 hash is stored.",
    },
    201,
  );
}
