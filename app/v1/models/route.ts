import { getDb } from "@/lib/db";
import { authenticateApiKey } from "@/lib/server/keys";
import { MODELS } from "@/lib/plans";
import { bearerToken, errorBody, jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = bearerToken(request);
  if (!token) {
    return jsonResponse(
      errorBody("Missing API key.", "authentication_error", "missing_api_key"),
      401,
      { "www-authenticate": "Bearer" },
    );
  }
  if (!authenticateApiKey(getDb(), token)) {
    return jsonResponse(
      errorBody("Invalid or revoked API key.", "authentication_error", "invalid_api_key"),
      401,
      { "www-authenticate": "Bearer" },
    );
  }

  return jsonResponse({
    object: "list",
    data: MODELS.map((model) => ({
      id: model.id,
      object: "model",
      created: 1_760_000_000,
      owned_by: "tokenledger",
      context_window: model.contextWindow,
      pricing: {
        input_micros_per_mtok: model.inputMicrosPerMtok,
        output_micros_per_mtok: model.outputMicrosPerMtok,
      },
    })),
  });
}
