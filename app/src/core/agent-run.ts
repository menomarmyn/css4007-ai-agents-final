import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema, getPool } from "@/db";
import { logActivity } from "@/lib/log";
import { aiConfigured } from "./ai";
import { getSettings } from "./state";
import { handlers, tick } from "./jobs";
import { archiveStaleVacancies } from "./archive";

/**
 * Lease lock stored in a table. Works through connection poolers (Neon/PgBouncer),
 * unlike session advisory locks, and expires by itself if a run dies.
 */
export async function withRunLock<T>(name: string, ttlSec: number, fn: () => Promise<T>): Promise<{ ran: true; value: T } | { ran: false }> {
  const pool = getPool();
  await pool.query("create table if not exists run_lock (name text primary key, until timestamptz not null)");
  const r = await pool.query(
    `insert into run_lock (name, until) values ($1, now() + make_interval(secs => $2))
     on conflict (name) do update set until = excluded.until where run_lock.until < now() returning name`,
    [name, ttlSec],
  );
  if (!r.rowCount) return { ran: false };
  try {
    return { ran: true, value: await fn() };
  } finally {
    await pool.query("update run_lock set until = now() where name = $1", [name]).catch(() => undefined);
  }
}

const g = globalThis as unknown as { __deadline?: number };
/** Inline AI work checks this so a serverless call never runs past its time limit. */
export const timeLeft = () => (g.__deadline ? g.__deadline - Date.now() : Infinity);

/** AI-score promising vacancies that were left with only a basic score (time budget ran out last time). */
async function aiBacklog(limit: number) {
  if (!aiConfigured() || !(await getSettings()).aiEnabled) return 0;
  const min = Number(process.env.AI_PREFILTER_MIN ?? 35);
  const rows = await db.select({ id: schema.vacancies.id }).from(schema.vacancies)
    .where(and(eq(schema.vacancies.scoreMethod, "heuristic"), eq(schema.vacancies.status, "scored"), gte(schema.vacancies.score, min),
      gte(schema.vacancies.discoveredAt, new Date(Date.now() - 14 * 86400000))))
    .orderBy(sql`${schema.vacancies.score} desc`).limit(limit);
  let n = 0;
  for (const r of rows) {
    if (timeLeft() < 30000) break;
    await handlers["score-ai"]({ vacancyId: r.id });
    n++;
  }
  return n;
}

export type RunResult = { status: "busy" | "not_due" | "searched"; summary?: unknown; backlog?: number };

/** One agent cycle: housekeeping, search if due (or forced), AI backlog. Used by cron endpoint, GitHub Actions and the "search now" button. */
export async function runAgentOnce(opts: { force?: boolean; trigger?: "schedule" | "manual"; budgetMs?: number } = {}): Promise<RunResult> {
  g.__deadline = opts.budgetMs ? Date.now() + opts.budgetMs : undefined;
  try {
    const res = await withRunLock("agent", Math.ceil((opts.budgetMs ?? 900000) / 1000) + 60, async (): Promise<RunResult> => {
      await db.update(schema.searchRuns).set({ status: "interrupted", finishedAt: new Date() })
        .where(and(eq(schema.searchRuns.status, "running"), lt(schema.searchRuns.startedAt, new Date(Date.now() - 20 * 60000))));
      await archiveStaleVacancies().catch((e) => logActivity("archive", `Архивация не удалась: ${(e as Error).message}`, "warn"));
      const due = await tick();
      let summary: unknown;
      if (due || opts.force) summary = await handlers.search({ trigger: opts.force ? "manual" : opts.trigger ?? "schedule" });
      const backlog = timeLeft() > 45000 ? await aiBacklog(20) : 0;
      return { status: due || opts.force ? "searched" : "not_due", summary, backlog };
    });
    return res.ran ? res.value : { status: "busy" };
  } catch (e) {
    await logActivity("worker", `Запуск агента завершился ошибкой: ${(e as Error).message}`, "error").catch(() => undefined);
    throw e;
  } finally {
    g.__deadline = undefined;
  }
}
