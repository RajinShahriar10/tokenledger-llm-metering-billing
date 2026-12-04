import { isAdmin, usesDefaultPassword } from "@/lib/server/session";
import { jsonResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return jsonResponse({
    authenticated: await isAdmin(),
    demoMode: usesDefaultPassword(),
  });
}
