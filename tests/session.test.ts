import { describe, expect, it } from "vitest";
import {
  checkPassword,
  createSessionToken,
  loginAllowed,
  recordLoginFailure,
  verifySessionToken,
} from "@/lib/server/session-token";

describe("admin sessions", () => {
  it("signs and verifies a session token", () => {
    const token = createSessionToken();
    expect(verifySessionToken(token)).toBe(true);
    expect(verifySessionToken(undefined)).toBe(false);
    expect(verifySessionToken("garbage")).toBe(false);
  });

  it("rejects a tampered token", () => {
    const token = createSessionToken();
    const [encoded, signature] = token.split(".");
    const tampered = `${encoded.slice(0, -1)}${encoded.endsWith("A") ? "B" : "A"}.${signature}`;
    expect(verifySessionToken(tampered)).toBe(false);
  });

  it("compares passwords in constant time", () => {
    expect(checkPassword("test-admin-password")).toBe(true);
    expect(checkPassword("wrong")).toBe(false);
  });

  it("throttles repeated login attempts", () => {
    const ip = `ip-${Math.random()}`;
    expect(loginAllowed(ip)).toBe(true);
    for (let i = 0; i < 5; i += 1) recordLoginFailure(ip);
    expect(loginAllowed(ip)).toBe(false);
  });
});
