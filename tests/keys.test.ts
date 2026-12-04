import { beforeEach, describe, expect, it } from "vitest";
import { createApiKey, authenticateApiKey, listApiKeys, revokeApiKey } from "@/lib/server/keys";
import { sha256 } from "@/lib/ids";
import { freshDb, makeTenant } from "./helpers";

describe("API keys", () => {
  beforeEach(() => {
    freshDb();
  });

  it("stores only a hash and authenticates the plaintext token", () => {
    const { db, tenant } = makeTenant("pro");
    const { plaintext, record } = createApiKey(db, tenant.id, "CI key");

    expect(plaintext.startsWith("sk_mtr_")).toBe(true);
    expect(record.prefix).toBe(plaintext.slice(0, 16));

    const stored = db.prepare("SELECT key_hash FROM api_keys WHERE id = ?").get(record.id) as {
      key_hash: string;
    };
    expect(stored.key_hash).toBe(sha256(plaintext));
    expect(stored.key_hash).not.toContain(plaintext);

    const authenticated = authenticateApiKey(db, plaintext);
    expect(authenticated?.tenant.id).toBe(tenant.id);
    expect(authenticated?.plan.id).toBe("pro");
    expect(authenticated?.key.id).toBe(record.id);
  });

  it("does not expose hashes in the admin listing", () => {
    const { db, tenant } = makeTenant("pro");
    createApiKey(db, tenant.id, "Key one");
    const keys = listApiKeys(db, tenant.id);
    expect(keys).toHaveLength(1);
    expect(Object.keys(keys[0])).not.toContain("key_hash");
  });

  it("rejects revoked keys", () => {
    const { db, tenant } = makeTenant("pro");
    const { plaintext, record } = createApiKey(db, tenant.id, "Temporary");
    expect(authenticateApiKey(db, plaintext)).not.toBeNull();
    expect(revokeApiKey(db, tenant.id, record.id)).toBe(true);
    expect(authenticateApiKey(db, plaintext)).toBeNull();
    expect(revokeApiKey(db, tenant.id, record.id)).toBe(false);
  });

  it("rejects malformed and unknown tokens", () => {
    const db = freshDb();
    expect(authenticateApiKey(db, "nope")).toBeNull();
    expect(authenticateApiKey(db, "sk_mtr_does_not_exist_but_is_long_enough")).toBeNull();
  });
});
