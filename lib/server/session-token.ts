import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { config } from "@/lib/config";

const COOKIE_NAME = "tokenledger_admin";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface SessionPayload {
  role: "admin";
  exp: number;
}

function sign(value: string): string {
  return createHmac("sha256", config.sessionSecret).update(value).digest("base64url");
}

export function createSessionToken(): string {
  const payload: SessionPayload = { role: "admin", exp: Date.now() + SESSION_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifySessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return false;
  const expected = sign(encoded);
  try {
    if (
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    ) {
      return false;
    }
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as SessionPayload;
    return payload.role === "admin" && payload.exp > Date.now();
  } catch {
    return false;
  }
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(
    SESSION_TTL_MS / 1000,
  )}${secure}`;
}

export function clearedSessionCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;

/** Hash both sides so timingSafeEqual always receives equal-length buffers. */
export function checkPassword(candidate: string): boolean {
  const a = createHash("sha256").update(candidate).digest();
  const b = createHash("sha256").update(config.adminPassword).digest();
  return timingSafeEqual(a, b);
}

export function usesDefaultPassword(): boolean {
  return config.adminPassword === "flyrank-admin";
}

interface AttemptState {
  count: number;
  resetAt: number;
}

const globalAttempts = globalThis as unknown as {
  __tokenledgerLoginAttempts?: Map<string, AttemptState>;
};

function attempts(): Map<string, AttemptState> {
  if (!globalAttempts.__tokenledgerLoginAttempts) {
    globalAttempts.__tokenledgerLoginAttempts = new Map();
  }
  return globalAttempts.__tokenledgerLoginAttempts;
}

export function loginAllowed(ip: string): boolean {
  const entry = attempts().get(ip);
  if (!entry) return true;
  if (entry.resetAt < Date.now()) {
    attempts().delete(ip);
    return true;
  }
  return entry.count < 5;
}

export function recordLoginFailure(ip: string): void {
  const entry = attempts().get(ip);
  if (!entry || entry.resetAt < Date.now()) {
    attempts().set(ip, { count: 1, resetAt: Date.now() + 5 * 60_000 });
    return;
  }
  entry.count += 1;
}
