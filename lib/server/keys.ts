import type Database from "better-sqlite3";
import { apiKeyForEnvironment, keyPrefix, sha256 } from "@/lib/ids";
import { nowIso } from "@/lib/time";
import type { ApiKeyDto, PlanDto, TenantDto } from "@/lib/types";
import { getPlan, type TenantRow } from "@/lib/server/tenants";

export interface ApiKeyRow {
  id: string;
  tenant_id: string;
  name: string;
  prefix: string;
  key_hash: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

function mapKey(row: ApiKeyRow): ApiKeyDto {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
  };
}

export function listApiKeys(db: Database.Database, tenantId: string): ApiKeyDto[] {
  const rows = db
    .prepare(
      "SELECT * FROM api_keys WHERE tenant_id = ? ORDER BY revoked_at IS NOT NULL, created_at DESC",
    )
    .all(tenantId) as ApiKeyRow[];
  return rows.map(mapKey);
}

export function createApiKey(
  db: Database.Database,
  tenantId: string,
  name: string,
): { plaintext: string; record: ApiKeyDto } {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) {
    throw new Error("Key name must be between 2 and 60 characters.");
  }
  const plaintext = apiKeyForEnvironment();
  const row: ApiKeyRow = {
    id: `key_${crypto.randomUUID().replace(/-/g, "")}`,
    tenant_id: tenantId,
    name: trimmed,
    prefix: keyPrefix(plaintext),
    key_hash: sha256(plaintext),
    last_used_at: null,
    revoked_at: null,
    created_at: nowIso(),
  };
  db.prepare(
    `INSERT INTO api_keys (id, tenant_id, name, prefix, key_hash, last_used_at, revoked_at, created_at)
     VALUES (@id, @tenantId, @name, @prefix, @keyHash, NULL, NULL, @createdAt)`,
  ).run({
    id: row.id,
    tenantId,
    name: row.name,
    prefix: row.prefix,
    keyHash: row.key_hash,
    createdAt: row.created_at,
  });
  return { plaintext, record: mapKey(row) };
}

export function revokeApiKey(
  db: Database.Database,
  tenantId: string,
  keyId: string,
): boolean {
  const result = db
    .prepare(
      "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND tenant_id = ? AND revoked_at IS NULL",
    )
    .run(nowIso(), keyId, tenantId);
  return result.changes > 0;
}

export interface AuthenticatedKey {
  key: ApiKeyRow;
  tenant: TenantDto;
  plan: PlanDto;
  tenantRow: TenantRow;
}

/**
 * Resolve a bearer token to an active key + tenant. Keys are only ever stored
 * as SHA-256 hashes, so a database leak cannot reveal usable credentials.
 */
export function authenticateApiKey(
  db: Database.Database,
  token: string,
): AuthenticatedKey | null {
  if (!token.startsWith("sk_mtr_") || token.length < 20) return null;
  const row = db
    .prepare(
      `SELECT k.*, t.id AS t_id, t.name AS t_name, t.slug AS t_slug, t.plan_id AS t_plan_id,
              t.status AS t_status, t.stripe_customer_id AS t_customer, t.stripe_subscription_id AS t_subscription,
              t.created_at AS t_created_at, t.updated_at AS t_updated_at
       FROM api_keys k
       JOIN tenants t ON t.id = k.tenant_id
       WHERE k.key_hash = ? AND k.revoked_at IS NULL AND t.status = 'active'`,
    )
    .get(sha256(token)) as
    | (ApiKeyRow & {
        t_id: string;
        t_name: string;
        t_slug: string;
        t_plan_id: string;
        t_status: string;
        t_customer: string | null;
        t_subscription: string | null;
        t_created_at: string;
        t_updated_at: string;
      })
    | undefined;

  if (!row) return null;
  const plan = getPlan(db, row.t_plan_id);
  if (!plan) return null;

  const tenantRow: TenantRow = {
    id: row.t_id,
    name: row.t_name,
    slug: row.t_slug,
    plan_id: row.t_plan_id,
    status: row.t_status,
    stripe_customer_id: row.t_customer,
    stripe_subscription_id: row.t_subscription,
    created_at: row.t_created_at,
    updated_at: row.t_updated_at,
  };

  const tenant: TenantDto = {
    id: tenantRow.id,
    name: tenantRow.name,
    slug: tenantRow.slug,
    planId: tenantRow.plan_id,
    planName: plan.name,
    status: tenantRow.status,
    stripeCustomerId: tenantRow.stripe_customer_id,
    stripeSubscriptionId: tenantRow.stripe_subscription_id,
    createdAt: tenantRow.created_at,
  };

  return { key: row, tenant, plan, tenantRow };
}

export function touchApiKey(db: Database.Database, keyId: string): void {
  db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(nowIso(), keyId);
}
