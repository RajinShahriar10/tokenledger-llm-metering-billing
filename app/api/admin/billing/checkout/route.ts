import { z } from "zod";
import { guardAdmin } from "@/lib/server/admin-guard";
import { getDb } from "@/lib/db";
import { createCheckoutSession } from "@/lib/server/webhooks";
import { errorBody, jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const schema = z.object({
  tenantId: z.string().min(1).max(100),
  planId: z.enum(["free", "pro", "scale"]),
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

  try {
    const origin = request.headers.get("origin") ?? new URL(request.url).origin;
    const session = await createCheckoutSession({
      db: getDb(),
      tenantId: parsed.data.tenantId,
      planId: parsed.data.planId,
      origin,
    });
    return jsonResponse(session, 201);
  } catch (error) {
    return jsonResponse(
      errorBody(
        error instanceof Error ? error.message : "Could not start checkout.",
        "billing_error",
        "checkout_failed",
      ),
      400,
    );
  }
}
