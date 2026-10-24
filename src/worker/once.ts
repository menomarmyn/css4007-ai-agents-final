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
import { cleanDatabaseUrl } from "@/lib/dburl";

const LOCK_ID = 727001;

// In GitHub Actions, also emit errors as annotations so they show on the run summary page.
if (process.env.GITHUB_ACTIONS) {
  const orig = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    orig(...args);
    const text = args.map((a) => (a instanceof Error ? a.message : String(a))).join(" ").split("\n")[0].slice(0, 500);
    if (text.startsWith("ОШИБКА")) orig(`::error::${text.replace(/postgres(ql)?:\/\/[^\s]+/g, "postgresql://[скрыто]")}`);
  };
}

async function main() {
  const missing = ["DATABASE_URL", "APP_SECRET"].filter((k) => !process.env[k]);
  if (missing.length) { console.error(`ОШИБКА: не заданы секреты GitHub: ${missing.join(", ")} (Settings → Secrets and variables → Actions)`); process.exit(1); }
  if ((process.env.APP_SECRET ?? "").length < 32) { console.error("ОШИБКА: APP_SECRET короче 32 символов — проверьте, что значение вставлено полностью"); process.exit(1); }
  if (!/^postgres(ql)?:\/\//.test(cleanDatabaseUrl(process.env.DATABASE_URL) ?? "")) { console.error(`ОШИБКА: в DATABASE_URL не найден адрес postgresql://… (длина значения: ${process.env.DATABASE_URL!.length} симв.). Вставьте адрес базы из Vercel/Neon заново.`); process.exit(1); }
  console.log("Секреты на месте:", ["DATABASE_URL", "APP_SECRET", "OPENAI_API_KEY", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"].map((k) => `${k}=${process.env[k] ? "есть" : "нет"}`).join(", "));
  const pool = getPool();
  try {
    await pool.query("select 1");
    console.log("Подключение к базе: OK");
  } catch (e) {
    console.error(`ОШИБКА подключения к базе: ${(e as Error).message}`);
    process.exit(1);
  }
  await migrate(drizzle(pool), { migrationsFolder: process.env.MIGRATIONS_DIR || "./drizzle" });
  console.log("Миграции применены");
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
    console.error("ОШИБКА во время работы агента:", (e as Error).stack ?? e);
    await logActivity("worker", `Запуск агента завершился ошибкой: ${(e as Error).message}`, "error").catch(() => undefined);
    process.exitCode = 1;
  } finally {
    await lock.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => undefined);
    lock.release();
    await pool.end();
  }
}

main().catch((e) => { console.error("ОШИБКА:", (e as Error).stack ?? e); process.exit(1); });
