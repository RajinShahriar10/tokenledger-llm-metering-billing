import type Database from "better-sqlite3";
import { getDb } from "@/lib/db";
import type { PlanDto, TenantDto, TenantSummary } from "@/lib/types";
import { nowIso } from "@/lib/time";

export interface PlanRow {
  id: string;
  name: string;
  tagline: string;
  monthly_price_cents: number;
  included_tokens: number;
  overage_micros_per_mtok: number;
  requests_per_minute: number;
  hard_cap: number;
  sort_order: number;
  features_json: string;
}

export interface TenantRow {
  id: string;
  name: string;
  slug: string;
  plan_id: string;
  status: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  created_at: string;
  updated_at: string;
}

export type TenantWithPlanRow = TenantRow & {
  plan_name: string;
  plan_included_tokens: number;
  plan_requests_per_minute: number;
  plan_hard_cap: number;
};

export function mapPlan(row: PlanRow): PlanDto {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    monthlyPriceCents: row.monthly_price_cents,
    includedTokens: row.included_tokens,
    overageMicrosPerMtok: row.overage_micros_per_mtok,
    requestsPerMinute: row.requests_per_minute,
    hardCap: row.hard_cap === 1,
    sortOrder: row.sort_order,
    features: JSON.parse(row.features_json) as string[],
  };
}

export function listPlans(db: Database.Database = getDb()): PlanDto[] {
  const rows = db
    .prepare("SELECT * FROM plans ORDER BY sort_order ASC")
    .all() as PlanRow[];
  return rows.map(mapPlan);
}

export function getPlan(db: Database.Database, planId: string): PlanDto | null {
  const row = db.prepare("SELECT * FROM plans WHERE id = ?").get(planId) as
    | PlanRow
    | undefined;
  return row ? mapPlan(row) : null;
}

const TENANT_SELECT = `
  SELECT t.*, p.name AS plan_name, p.included_tokens AS plan_included_tokens,
         p.requests_per_minute AS plan_requests_per_minute, p.hard_cap AS plan_hard_cap
  FROM tenants t
  JOIN plans p ON p.id = t.plan_id
`;

function mapTenant(row: TenantRow, plan: PlanDto | null): TenantDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    planId: row.plan_id,
    planName: plan?.name ?? row.plan_id,
    status: row.status,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
    createdAt: row.created_at,
  };
}

export function listTenants(db: Database.Database = getDb()): TenantSummary[] {
  const rows = db
    .prepare(`${TENANT_SELECT} ORDER BY t.created_at ASC`)
    .all() as TenantWithPlanRow[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    planId: row.plan_id,
    planName: row.plan_name,
    status: row.status,
  }));
}

export function getTenant(
  db: Database.Database = getDb(),
  tenantId?: string,
): TenantDto | null {
  const row = (
    tenantId
      ? db.prepare(`${TENANT_SELECT} WHERE t.id = ?`).get(tenantId)
      : db.prepare(`${TENANT_SELECT} ORDER BY t.created_at ASC LIMIT 1`).get()
  ) as TenantWithPlanRow | undefined;
  if (!row) return null;
  return mapTenant(row, getPlan(db, row.plan_id));
}

export function getTenantRow(
  db: Database.Database,
  tenantId: string,
): TenantRow | null {
  const row = db.prepare("SELECT * FROM tenants WHERE id = ?").get(tenantId) as
    | TenantRow
    | undefined;
  return row ?? null;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "tenant";
}

export function createTenant(
  db: Database.Database,
  input: { name: string; planId: string },
): TenantDto {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 60) {
    throw new Error("Tenant name must be between 2 and 60 characters.");
  }
  const plan = getPlan(db, input.planId);
  if (!plan) throw new Error(`Unknown plan: ${input.planId}`);

  let slug = slugify(name);
  let suffix = 1;
  while (db.prepare("SELECT 1 FROM tenants WHERE slug = ?").get(slug)) {
    suffix += 1;
    slug = `${slugify(name)}-${suffix}`;
  }

  const id = `ten_${crypto.randomUUID().replace(/-/g, "")}`;
  const timestamp = nowIso();
  db.prepare(
    `INSERT INTO tenants (id, name, slug, plan_id, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'active', ?, ?)`,
  ).run(id, name, slug, plan.id, timestamp, timestamp);

  return getTenant(db, id)!;
}

export function setTenantPlan(
  db: Database.Database,
  tenantId: string,
  planId: string,
  ids: { stripeCustomerId?: string | null; stripeSubscriptionId?: string | null } = {},
): void {
  const plan = getPlan(db, planId);
  if (!plan) throw new Error(`Unknown plan: ${planId}`);
  const current = getTenantRow(db, tenantId);
  if (!current) throw new Error(`Unknown tenant: ${tenantId}`);
  db.prepare(
    `UPDATE tenants
     SET plan_id = ?, updated_at = ?,
         stripe_customer_id = COALESCE(?, stripe_customer_id),
         stripe_subscription_id = COALESCE(?, stripe_subscription_id)
     WHERE id = ?`,
  ).run(
    plan.id,
    nowIso(),
    ids.stripeCustomerId ?? null,
    ids.stripeSubscriptionId ?? null,
    tenantId,
  );
}

export function suspendTenant(db: Database.Database, tenantId: string, suspended: boolean): void {
  db.prepare("UPDATE tenants SET status = ?, updated_at = ? WHERE id = ?").run(
    suspended ? "suspended" : "active",
    nowIso(),
    tenantId,
  );
}
