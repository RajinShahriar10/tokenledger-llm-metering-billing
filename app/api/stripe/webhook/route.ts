import { getDb } from "@/lib/db";
import { processStripeEvent } from "@/lib/server/webhooks";
import { jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * Real Stripe endpoint. Signature verification uses the official SDK with the
 * raw request body (never the parsed JSON) and STRIPE_WEBHOOK_SECRET.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");
  const result = processStripeEvent({
    db: getDb(),
    rawBody,
    signature,
    source: "stripe",
  });
  return jsonResponse(result.body, result.status);
}
