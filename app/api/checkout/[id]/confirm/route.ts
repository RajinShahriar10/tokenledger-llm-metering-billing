import { getDb } from "@/lib/db";
import { confirmSimulatedCheckout } from "@/lib/server/webhooks";
import { jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const result = confirmSimulatedCheckout({ db: getDb(), checkoutId: id });
  return jsonResponse(result.body, result.status);
}
