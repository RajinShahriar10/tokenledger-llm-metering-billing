import { isAdmin } from "@/lib/server/session";
import { errorBody, jsonResponse } from "@/lib/server/http";

export async function guardAdmin(): Promise<Response | null> {
  if (await isAdmin()) return null;
  return jsonResponse(
    errorBody("Sign in to the admin console to continue.", "authentication_error", "unauthorized"),
    401,
  );
}
