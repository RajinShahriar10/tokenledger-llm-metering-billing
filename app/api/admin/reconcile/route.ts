import { z } from "zod";
import { guardAdmin } from "@/lib/server/admin-guard";
import { getDb } from "@/lib/db";
import { reconcile } from "@/lib/server/reconciliation";
import { jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const schema = z.object({ period: z.string().regex(/^\d{4}-\d{2}$/).optional() }).optional();

export async function POST(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  const report = reconcile({
    db: getDb(),
    period: parsed.success ? parsed.data?.period : undefined,
  });
  return jsonResponse(report);
}
