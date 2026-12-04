import { clearedSessionCookie } from "@/lib/server/session";
import { jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function POST() {
  const response = jsonResponse({ ok: true });
  response.headers.append("set-cookie", clearedSessionCookie());
  return response;
}
