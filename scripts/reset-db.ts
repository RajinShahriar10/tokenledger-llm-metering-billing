import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });
loadEnv();

async function main() {
  const { getDb, closeDb } = await import("../lib/db");
  const target = path.resolve(process.cwd(), process.env.DATABASE_PATH ?? ".data/tokenledger.db");

  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${target}${suffix}`;
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      console.log(`removed ${path.relative(process.cwd(), file)}`);
    }
  }

  const db = getDb();
  const tenants = db.prepare("SELECT COUNT(*) AS count FROM tenants").get() as { count: number };
  const events = db.prepare("SELECT COUNT(*) AS count FROM usage_events").get() as { count: number };
  console.log(`seeded ${tenants.count} tenants and ${events.count} usage events`);
  console.log("demo key: sk_mtr_demo_acme_2f8c1d9a7b4e6f30 (Acme AI)");
  closeDb();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
