/**
 * One-shot agent run for free hosting (GitHub Actions cron). Applies migrations, runs housekeeping,
 * runs a search if it is due, then exits. Jobs run inline (JOB_MODE=inline).
 */
process.env.JOB_MODE = "inline";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, schema, getPool } from "@/db";
import { logActivity } from "@/lib/log";
import { handlers, tick } from "@/core/jobs";

const LOCK_ID = 727001;

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const pool = getPool();
  await migrate(drizzle(pool), { migrationsFolder: process.env.MIGRATIONS_DIR || "./drizzle" });
  await pool.query("insert into profile (id) values (1) on conflict do nothing");
  await pool.query("insert into settings (id) values (1) on conflict do nothing");

  const lock = await pool.connect();
  try {
    const { rows } = await lock.query("select pg_try_advisory_lock($1) as ok", [LOCK_ID]);
    if (!rows[0].ok) { console.log("another run is in progress, exiting"); return; }
    await db.update(schema.searchRuns).set({ status: "interrupted", finishedAt: new Date() }).where(eq(schema.searchRuns.status, "running"));
    const due = await tick();
    if (due || process.argv.includes("--force")) await handlers.search({ trigger: process.argv.includes("--force") ? "manual" : "schedule" });
    else console.log("search not due yet");
  } catch (e) {
    await logActivity("worker", `Запуск агента завершился ошибкой: ${(e as Error).message}`, "error");
    process.exitCode = 1;
  } finally {
    await lock.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => undefined);
    lock.release();
    await pool.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
