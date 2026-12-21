/**
 * Read-only overview of what is stored in the database (counts per table, vacancy statuses, archive
 * readiness, last searches). Changes nothing.
 *   pnpm db-status
 */
import { getPool } from "@/db";

const pool = getPool();
const q = async <T = Record<string, unknown>,>(sql: string) => (await pool.query(sql)).rows as T[];

try {
  const tables = (await q<{ t: string }>("select table_name t from information_schema.tables where table_schema = 'public' order by 1")).map((r) => r.t);
  console.log("Таблицы:", tables.join(", "));
  console.log("\nЗаписей:");
  for (const t of ["profile", "resumes", "vacancies", "vacancy_sources", "applications", "messages", "reminders", "search_runs", "activity_log", "ai_usage", "chat_messages", "notifications"]) {
    if (!tables.includes(t)) { console.log(`  ${t}: таблицы нет`); continue; }
    const [{ n }] = await q<{ n: number }>(`select count(*)::int n from "${t}"`);
    console.log(`  ${t}: ${n}`);
  }
  console.log("\nВакансии по статусам:", (await q<{ status: string; n: number }>("select status, count(*)::int n from vacancies group by 1 order by 2 desc")).map((r) => `${r.status} ${r.n}`).join(", "));
  const archiveCols = await q("select 1 from information_schema.columns where table_name = 'vacancies' and column_name = 'archived_at'");
  console.log("Колонки архива (миграция 0001):", archiveCols.length ? "есть" : "НЕТ — выполните pnpm migrate");
  const [age] = await q<{ older: number; total: number; first: string; last: string }>(
    "select count(*) filter (where coalesce(published_at, discovered_at) < now() - interval '28 days')::int older, count(*)::int total, min(discovered_at)::date::text first, max(discovered_at)::date::text last from vacancies where status in ('new','analyzing','scored')");
  console.log(`Активных вакансий: ${age.total}, из них старше 28 дней (уйдут в архив): ${age.older}; найдены с ${age.first} по ${age.last}`);
  const runs = await q<{ started_at: Date; status: string; found: number }>("select started_at, status, found from search_runs order by started_at desc limit 3");
  console.log("Последние поиски:", runs.map((r) => `${r.started_at.toISOString().slice(0, 16)} ${r.status} (${r.found})`).join("; ") || "нет");
} finally {
  await pool.end();
}
