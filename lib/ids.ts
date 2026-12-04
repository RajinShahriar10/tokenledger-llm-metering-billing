import { randomBytes, randomUUID, createHash } from "node:crypto";

export function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "")}`;
}

/** URL-safe random token with roughly 160 bits of entropy. */
export function randomToken(bytes = 20): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function apiKeyForEnvironment(): string {
  return `sk_mtr_${randomToken(24)}`;
}

export function keyPrefix(key: string): string {
  return key.slice(0, 16);
}
