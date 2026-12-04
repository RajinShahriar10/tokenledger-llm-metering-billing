import { z } from "zod";
import {
  checkPassword,
  createSessionToken,
  loginAllowed,
  recordLoginFailure,
  sessionCookie,
} from "@/lib/server/session";
import { errorBody, jsonResponse, requestIp } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const schema = z.object({ password: z.string().min(1).max(200) });

export async function POST(request: Request) {
  const ip = requestIp(request);
  if (!loginAllowed(ip)) {
    return jsonResponse(
      errorBody("Too many attempts. Try again in a few minutes.", "rate_limit_error", "login_rate_limited"),
      429,
      { "retry-after": "300" },
    );
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return jsonResponse(
      errorBody("Password is required.", "invalid_request", "invalid_request"),
      400,
    );
  }

  if (!checkPassword(parsed.data.password)) {
    recordLoginFailure(ip);
    return jsonResponse(
      errorBody("Incorrect password.", "authentication_error", "invalid_password"),
      401,
    );
  }

  const response = jsonResponse({ ok: true, role: "admin" });
  response.headers.append("set-cookie", sessionCookie(createSessionToken()));
  return response;
}
