import { and, eq, isNull, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/log";
import { canAutoApply } from "@/sources/registry";
import { getSettings } from "./state";
import { onAiScored, runSearch, scoreVacancy } from "./pipeline";
import { prepareMaterials, primarySource, setStatus, submitApplication } from "./applications";
import { notify } from "./notify";
import { dispatch, Q } from "./queue";

/** Job handlers shared by the long-running worker (pg-boss) and the one-shot runner (GitHub Actions). */
export const handlers: Record<string, (data: Record<string, unknown>) => Promise<unknown>> = {
  async [Q.search](data) {
    const s = await getSettings();
    if (s.agentPaused && data.trigger === "schedule") return;
    try {
      return await runSearch((data.trigger as "schedule" | "manual" | "chat") ?? "schedule", data.override as never);
    } catch (e) {
      await logActivity("search", `Поиск завершился ошибкой: ${(e as Error).message}`, "error");
      await notify("error", "Критическая ошибка поиска", (e as Error).message, "/activity");
      throw e;
    }
  },
  async [Q.scoreAi](data) {
    const id = String(data.vacancyId);
    const r = await scoreVacancy(id, { ai: true });
    if (r?.method === "ai") await onAiScored(id, r.score);
  },
  async [Q.materials](data) {
    const appId = String(data.applicationId);
    await prepareMaterials(appId);
    const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, appId));
    const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, app.vacancyId));
    const s = await getSettings();
    const src = await primarySource(app.vacancyId);
    const autoOk = s.applyMode === "auto" && !s.agentPaused && (v.score ?? 0) >= s.autoApplyMinScore && !!src && canAutoApply(src.source)
      && (s.autoAllowedSources.length === 0 || s.autoAllowedSources.includes(src.source));
    // hh / LinkedIn have no apply API: in auto mode the browser extension sends these, no approval needed
    const { autoApproves, EXT_SOURCES } = await import("./ext");
    const { getProfile } = await import("./state");
    const extAuto = !autoOk && s.applyMode === "auto" && !!src && (EXT_SOURCES as readonly string[]).includes(src.source)
      && autoApproves({ score: v.score, title: v.title, coverLetter: app.coverLetter }, s, (await getProfile()).desiredTitles);
    if (extAuto) {
      await setStatus(app.id, "ready", { actor: "agent", note: "Автоматический режим: отклик отправит расширение браузера" });
    } else if (autoOk) {
      await setStatus(app.id, "ready", { actor: "agent", note: "Автоматический режим: критерии выполнены" });
      await dispatch(Q.submit, { applicationId: app.id }, { singletonKey: `submit:${app.id}`, retryLimit: 2 });
    } else {
      await notify("approval", `Заявка ждёт одобрения: ${v.title}`, `${v.company} · совпадение ${v.score ?? "—"}`, `/queue?app=${app.id}`);
    }
  },
  async [Q.submit](data) {
    await submitApplication(String(data.applicationId), (data.actor as "user" | "agent") ?? "agent");
  },
};

/** Periodic housekeeping: is a search due? reminders due? heartbeat. Returns true if a search is due. */
export async function tick(): Promise<boolean> {
  const s = await getSettings();
  const due = !s.agentPaused && (!s.nextSearchAt || s.nextSearchAt <= new Date());
  const rem = await db.select().from(schema.reminders).where(and(isNull(schema.reminders.doneAt), isNull(schema.reminders.notifiedAt), lte(schema.reminders.dueAt, new Date())));
  for (const r of rem) {
    await notify("reminder", r.title, "", r.applicationId ? `/tracker?app=${r.applicationId}` : "/tracker");
    await db.update(schema.reminders).set({ notifiedAt: new Date() }).where(eq(schema.reminders.id, r.id));
  }
  await db.insert(schema.activityLog).values({ kind: "heartbeat", message: "worker alive", level: "info" }).catch(() => undefined);
  await db.execute(`delete from activity_log where kind = 'heartbeat' and created_at < now() - interval '1 day'` as never).catch(() => undefined);
  return due;
}
