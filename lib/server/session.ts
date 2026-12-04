import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/server/session-token";

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
}

export {
  checkPassword,
  clearedSessionCookie,
  createSessionToken,
  loginAllowed,
  recordLoginFailure,
  sessionCookie,
  usesDefaultPassword,
  verifySessionToken,
} from "@/lib/server/session-token";
