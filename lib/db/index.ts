import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "@/lib/config";
import { PLANS } from "@/lib/plans";
import { seedDemoData } from "@/lib/db/demo";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  id                       TEXT PRIMARY KEY,
  name                     TEXT NOT NULL,
  tagline                  TEXT NOT NULL,
  monthly_price_cents      INTEGER NOT NULL,
  included_tokens          INTEGER NOT NULL,
  overage_micros_per_mtok  INTEGER NOT NULL,
  requests_per_minute      INTEGER NOT NULL,
  hard_cap                 INTEGER NOT NULL DEFAULT 0,
  sort_order               INTEGER NOT NULL,
  features_json            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tenants (
  id                     TEXT PRIMARY KEY,
  name                   TEXT NOT NULL,
  slug                   TEXT NOT NULL UNIQUE,
  plan_id                TEXT NOT NULL REFERENCES plans(id),
  status                 TEXT NOT NULL DEFAULT 'active',
  stripe_customer_id     TEXT,
  stripe_subscription_id TEXT,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  prefix       TEXT NOT NULL,
  key_hash     TEXT NOT NULL UNIQUE,
  last_used_at TEXT,
  revoked_at   TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_api_keys_tenant ON api_keys(tenant_id);

CREATE TABLE IF NOT EXISTS usage_events (
  id                   TEXT PRIMARY KEY,
  tenant_id            TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  api_key_id           TEXT REFERENCES api_keys(id) ON DELETE SET NULL,
  request_id           TEXT NOT NULL UNIQUE,
  idempotency_key      TEXT,
  source               TEXT NOT NULL DEFAULT 'api',
  model                TEXT NOT NULL,
  prompt_tokens        INTEGER NOT NULL DEFAULT 0,
  completion_tokens    INTEGER NOT NULL DEFAULT 0,
  total_tokens         INTEGER NOT NULL DEFAULT 0,
  provider_cost_micros INTEGER NOT NULL DEFAULT 0,
  latency_ms           INTEGER NOT NULL DEFAULT 0,
  status               TEXT NOT NULL,
  http_status          INTEGER NOT NULL DEFAULT 200,
  engine               TEXT NOT NULL,
  error_code           TEXT,
  request_fingerprint  TEXT,
  response_json        TEXT,
  created_at           TEXT NOT NULL,
  period               TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_usage_idempotency
  ON usage_events(tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_usage_tenant_time ON usage_events(tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_usage_tenant_period ON usage_events(tenant_id, period, status);

CREATE TABLE IF NOT EXISTS usage_rollups (
  tenant_id            TEXT NOT NULL,
  period               TEXT NOT NULL,
  requests             INTEGER NOT NULL DEFAULT 0,
  success_requests     INTEGER NOT NULL DEFAULT 0,
  error_requests       INTEGER NOT NULL DEFAULT 0,
  blocked_requests     INTEGER NOT NULL DEFAULT 0,
  prompt_tokens        INTEGER NOT NULL DEFAULT 0,
  completion_tokens    INTEGER NOT NULL DEFAULT 0,
  total_tokens         INTEGER NOT NULL DEFAULT 0,
  provider_cost_micros INTEGER NOT NULL DEFAULT 0,
  updated_at           TEXT NOT NULL,
  PRIMARY KEY (tenant_id, period)
);

CREATE TABLE IF NOT EXISTS rate_limit_windows (
  tenant_id    TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, window_start)
);

CREATE TABLE IF NOT EXISTS billing_events (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT,
  stripe_event_id TEXT UNIQUE,
  type            TEXT NOT NULL,
  status          TEXT NOT NULL,
  source          TEXT NOT NULL,
  message         TEXT,
  payload_json    TEXT,
  created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_billing_events_tenant ON billing_events(tenant_id, created_at);

CREATE TABLE IF NOT EXISTS checkout_sessions (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL,
  plan_id      TEXT NOT NULL,
  status       TEXT NOT NULL,
  provider     TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  url          TEXT,
  created_at   TEXT NOT NULL,
  completed_at TEXT
);
`;

type Store = {
  db: Database.Database;
  dbPath: string;
};

const globalStore = globalThis as unknown as { __tokenledgerStore?: Store };

function applyPragmas(db: Database.Database): void {
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
}

function migrate(db: Database.Database): void {
  db.exec(SCHEMA);
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version < 1) {
    db.pragma("user_version = 1");
  }
}

export function seedPlans(db: Database.Database): void {
  const upsert = db.prepare(`
    INSERT INTO plans (
      id, name, tagline, monthly_price_cents, included_tokens,
      overage_micros_per_mtok, requests_per_minute, hard_cap, sort_order, features_json
    ) VALUES (
      @id, @name, @tagline, @monthlyPriceCents, @includedTokens,
      @overageMicrosPerMtok, @requestsPerMinute, @hardCap, @sortOrder, @featuresJson
    )
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      tagline = excluded.tagline,
      monthly_price_cents = excluded.monthly_price_cents,
      included_tokens = excluded.included_tokens,
      overage_micros_per_mtok = excluded.overage_micros_per_mtok,
      requests_per_minute = excluded.requests_per_minute,
      hard_cap = excluded.hard_cap,
      sort_order = excluded.sort_order,
      features_json = excluded.features_json
  `);
  const run = db.transaction(() => {
    for (const plan of PLANS) {
      upsert.run({
        id: plan.id,
        name: plan.name,
        tagline: plan.tagline,
        monthlyPriceCents: plan.monthlyPriceCents,
        includedTokens: plan.includedTokens,
        overageMicrosPerMtok: plan.overageMicrosPerMtok,
        requestsPerMinute: plan.requestsPerMinute,
        hardCap: plan.hardCap ? 1 : 0,
        sortOrder: plan.sortOrder,
        featuresJson: JSON.stringify(plan.features),
      });
    }
  });
  run();
}

/**
 * Connect to SQLite (creating and migrating the database on demand).
 * The connection is cached on globalThis so Next.js hot reloads do not open
 * a new handle on every request.
 */
export function getDb(): Database.Database {
  const requestedPath = config.databasePath;
  const existing = globalStore.__tokenledgerStore;
  if (existing && existing.dbPath === requestedPath) {
    return existing.db;
  }
  if (existing) {
    try {
      existing.db.close();
    } catch {
      // ignore
    }
  }

  const resolved =
    requestedPath === ":memory:"
      ? ":memory:"
      : path.resolve(/* turbopackIgnore: true */ process.cwd(), requestedPath);
  if (resolved !== ":memory:") {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new Database(resolved);
  applyPragmas(db);
  if (resolved !== ":memory:") {
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = NORMAL");
  }
  migrate(db);
  seedPlans(db);

  if (config.seedDemo) {
    const seeded = db
      .prepare("SELECT value FROM app_meta WHERE key = 'demo_seeded'")
      .get() as { value: string } | undefined;
    if (!seeded) {
      seedDemoData(db);
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('demo_seeded', ?)").run(
        new Date().toISOString(),
      );
    }
  }

  globalStore.__tokenledgerStore = { db, dbPath: requestedPath };
  return db;
}

/** Test helper: wipe mutable data but keep the plan catalogue. */
export function resetDatabase(): Database.Database {
  const db = getDb();
  db.exec(`
    DELETE FROM usage_events;
    DELETE FROM usage_rollups;
    DELETE FROM rate_limit_windows;
    DELETE FROM billing_events;
    DELETE FROM checkout_sessions;
    DELETE FROM api_keys;
    DELETE FROM tenants;
    DELETE FROM app_meta;
  `);
  seedPlans(db);
  return db;
}

export function closeDb(): void {
  const existing = globalStore.__tokenledgerStore;
  if (existing) {
    existing.db.close();
    delete globalStore.__tokenledgerStore;
  }
}

export type Db = Database.Database;
