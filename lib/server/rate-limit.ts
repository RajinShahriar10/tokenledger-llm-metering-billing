import type Database from "better-sqlite3";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
}

/**
 * Fixed-window per-tenant rate limiter backed by SQLite. The increment and read
 * happen in one statement, so parallel requests cannot both observe a stale count.
 */
export function checkRateLimit(
  db: Database.Database,
  tenantId: string,
  limit: number,
  now = Date.now(),
): RateLimitResult {
  const windowStart = Math.floor(now / 60_000) * 60;
  const resetAt = (windowStart + 60) * 1000;

  const row = db
    .prepare(
      `INSERT INTO rate_limit_windows (tenant_id, window_start, count)
       VALUES (?, ?, 1)
       ON CONFLICT(tenant_id, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .get(tenantId, windowStart) as { count: number } | undefined;

  // Opportunistic cleanup of windows older than ten minutes.
  if (Math.random() < 0.02) {
    db.prepare("DELETE FROM rate_limit_windows WHERE window_start < ?").run(windowStart - 600);
  }

  const count = row?.count ?? 1;
  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    resetAt,
  };
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "x-ratelimit-limit-requests": String(result.limit),
    "x-ratelimit-remaining-requests": String(result.remaining),
    "x-ratelimit-reset-requests": new Date(result.resetAt).toISOString(),
  };
}
