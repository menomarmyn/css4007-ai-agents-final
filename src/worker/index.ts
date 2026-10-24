import { and, eq, isNull, lte } from "drizzle-orm";
import { db, schema, getPool } from "@/db";
import { logActivity } from "@/lib/log";
import { canAutoApply } from "@/sources/registry";
import { getBoss, Q } from "@/core/queue";
import { getSettings } from "@/core/state";
import { onAiScored, runSearch, scoreVacancy } from "@/core/pipeline";
import { prepareMaterials, primarySource, setStatus, submitApplication } from "@/core/applications";
import { notify } from "@/core/notify";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const boss = await getBoss("worker");

  // Recovery after restart: runs that were in progress can't still be running.
  await db.update(schema.searchRuns).set({ status: "interrupted", finishedAt: new Date() }).where(eq(schema.searchRuns.status, "running"));

  await boss.schedule(Q.tick, "* * * * *", {}, { tz: "UTC" });

  await boss.work(Q.tick, async () => {
    const s = await getSettings();
    if (!s.agentPaused && (!s.nextSearchAt || s.nextSearchAt <= new Date())) {
      await boss.send(Q.search, { trigger: "schedule" }, { singletonKey: "search", retryLimit: 1 });
    }
    const due = await db.select().from(schema.reminders).where(and(isNull(schema.reminders.doneAt), isNull(schema.reminders.notifiedAt), lte(schema.reminders.dueAt, new Date())));
    for (const r of due) {
      await notify("reminder", r.title, "", r.applicationId ? `/tracker?app=${r.applicationId}` : "/tracker");
      await db.update(schema.reminders).set({ notifiedAt: new Date() }).where(eq(schema.reminders.id, r.id));
    }
    await db.insert(schema.activityLog).values({ kind: "heartbeat", message: "worker alive", level: "info" }).catch(() => undefined);
    await db.execute(`delete from activity_log where kind = 'heartbeat' and created_at < now() - interval '1 hour'` as never).catch(() => undefined);
  });

  await boss.work<{ trigger?: "schedule" | "manual" | "chat"; override?: Record<string, unknown> }>(Q.search, async ([job]) => {
    const s = await getSettings();
    if (s.agentPaused && job.data.trigger === "schedule") return;
    try {
      return await runSearch(job.data.trigger ?? "schedule", job.data.override as never);
    } catch (e) {
      await logActivity("search", `Поиск завершился ошибкой: ${(e as Error).message}`, "error");
      await notify("error", "Критическая ошибка поиска", (e as Error).message, "/activity");
      throw e;
    }
  });

  await boss.work<{ vacancyId: string }>(Q.scoreAi, async ([job]) => {
    const r = await scoreVacancy(job.data.vacancyId, { ai: true });
    if (r?.method === "ai") await onAiScored(job.data.vacancyId, r.score);
  });

  await boss.work<{ applicationId: string }>(Q.materials, async ([job]) => {
    await prepareMaterials(job.data.applicationId);
    const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, job.data.applicationId));
    const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, app.vacancyId));
    const s = await getSettings();
    const src = await primarySource(app.vacancyId);
    const autoOk = s.applyMode === "auto" && !s.agentPaused && (v.score ?? 0) >= s.autoApplyMinScore && src && canAutoApply(src.source)
      && (s.autoAllowedSources.length === 0 || s.autoAllowedSources.includes(src.source))
;
    if (autoOk) {
      await setStatus(app.id, "ready", { actor: "agent", note: "Автоматический режим: критерии выполнены" });
      await boss.send(Q.submit, { applicationId: app.id }, { singletonKey: `submit:${app.id}`, retryLimit: 2 });
    } else {
      await notify("approval", `Заявка ждёт одобрения: ${v.title}`, `${v.company} · совпадение ${v.score ?? "—"}`, `/queue?app=${app.id}`);
    }
  });

  await boss.work<{ applicationId: string; actor?: "user" | "agent" }>(Q.submit, async ([job]) => {
    await submitApplication(job.data.applicationId, job.data.actor ?? "agent");
  });

  await logActivity("worker", "Фоновый агент запущен");
  const stop = async (sig: string) => {
    console.log(`received ${sig}, stopping`);
    await boss.stop({ graceful: true, timeout: 30000 } as never).catch(() => undefined);
    await getPool().end().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch((e) => {
  console.error("worker failed to start", e);
  process.exit(1);
});
