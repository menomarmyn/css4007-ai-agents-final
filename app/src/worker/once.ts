/**
 * One-shot agent run for free hosting (GitHub Actions cron). Applies migrations, runs housekeeping,
 * runs a search if it is due, then exits. Jobs run inline (JOB_MODE=inline).
 */
process.env.JOB_MODE = "inline";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getPool } from "@/db";
import { runAgentOnce } from "@/core/agent-run";
import { cleanDatabaseUrl } from "@/lib/dburl";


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

  try {
    const r = await runAgentOnce({ force: process.argv.includes("--force"), trigger: "schedule", budgetMs: 15 * 60000 });
    console.log("Результат:", r.status === "busy" ? "уже идёт другой запуск" : r.status === "not_due" ? "поиск ещё не нужен" : "поиск выполнен", r.backlog ? `, AI-оценок из очереди: ${r.backlog}` : "");
  } catch (e) {
    console.error("ОШИБКА во время работы агента:", (e as Error).stack ?? e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((e) => { console.error("ОШИБКА:", (e as Error).stack ?? e); process.exit(1); });
