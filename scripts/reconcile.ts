import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });
loadEnv();

async function main() {
  const { getDb, closeDb } = await import("../lib/db");
  const { reconcile } = await import("../lib/server/reconciliation");

  const db = getDb();
  const report = reconcile({ db });

  console.log(
    `Reconciled ${report.tenantsChecked} tenant(s) for ${report.period} in ${report.durationMs}ms`,
  );
  console.log(
    `  drift fixed: ${report.driftFixed} · stale pending settled: ${report.stalePendingSettled} · expired checkouts: ${report.expiredCheckouts}`,
  );
  for (const entry of report.entries) {
    const marker = entry.changed ? "DRIFT" : "ok   ";
    console.log(
      `  ${marker} ${entry.tenantName}: ${entry.after.requests} requests, ${entry.after.total_tokens} tokens, ${entry.after.provider_cost_micros} micro-USD`,
    );
  }
  closeDb();
  if (report.driftFixed > 0) console.log("Rollups repaired from the immutable usage ledger.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
