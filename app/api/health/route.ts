import { getDb } from "@/lib/db";
import { config } from "@/lib/config";
import { MODELS } from "@/lib/plans";
import { nowIso } from "@/lib/time";
import { jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  const check = db.prepare("SELECT 1 AS ok").get() as { ok: number };
  const tenants = db.prepare("SELECT COUNT(*) AS count FROM tenants").get() as { count: number };
  return jsonResponse({
    ok: check.ok === 1,
    service: "tokenledger",
    version: "1.0.0",
    database: "sqlite",
    tenants: tenants.count,
    llmMode: config.llmMode,
    defaultModel: config.defaultModel,
    stripeMode: config.stripeSecretKey ? "live-test" : "simulator",
    models: MODELS.map((model) => model.id),
    time: nowIso(),
  });
}
