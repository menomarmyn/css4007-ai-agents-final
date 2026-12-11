import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ApplicationStatus } from "@/db/schema";
import { getAdapter, canAutoApply, SOURCE_LABELS } from "@/sources/registry";
import { logActivity } from "@/lib/log";
import { aiConfigured, aiMaterials, AiUnavailable, type Materials } from "./ai";
import { notify } from "./notify";
import { getProfile, getSettings } from "./state";

export const STATUS_LABELS: Record<ApplicationStatus | "new" | "analyzing", string> = {
  new: "Новая вакансия", analyzing: "Анализируется", awaiting_approval: "Ожидает одобрения", ready: "Готова к подаче",
  submitted: "Отправлена", manual_required: "Требует ручного завершения", response: "Получен ответ", interview: "Собеседование",
  test_task: "Тестовое задание", offer: "Предложение", rejected: "Отказ", closed: "Вакансия закрыта", archived: "Архив",
};

export async function primarySource(vacancyId: string) {
  const rows = await db.select().from(schema.vacancySources).where(eq(schema.vacancySources.vacancyId, vacancyId)).orderBy(schema.vacancySources.firstSeenAt);
  return rows.find((r) => canAutoApply(r.source)) ?? rows[0];
}

/** Create an approval-queue item for a vacancy (idempotent). */
export async function createApplication(vacancyId: string, actor: "agent" | "user" = "agent") {
  const [app] = await db.insert(schema.applications).values({ vacancyId, status: "awaiting_approval", idempotencyKey: vacancyId }).onConflictDoNothing().returning();
  if (!app) {
    const [existing] = await db.select().from(schema.applications).where(eq(schema.applications.vacancyId, vacancyId));
    return { app: existing, created: false };
  }
  await db.insert(schema.applicationEvents).values({ applicationId: app.id, toStatus: "awaiting_approval", actor, note: "Добавлено в очередь" });
  return { app, created: true };
}

export async function setStatus(appId: string, to: ApplicationStatus, opts: { actor?: "user" | "agent"; note?: string; submissionRef?: string } = {}) {
  const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, appId));
  if (!app) throw new Error("Заявка не найдена");
  if (to === "submitted" && opts.actor !== "user" && !opts.submissionRef) throw new Error("Статус «Отправлена» возможен только с подтверждением от источника или пользователя");
  const patch: Partial<typeof schema.applications.$inferInsert> = { status: to, updatedAt: new Date() };
  if (to === "submitted") { patch.submittedAt = new Date(); patch.submissionRef = opts.submissionRef ?? "confirmed-by-user"; }
  if (to === "ready") patch.approvedAt = new Date();
  await db.update(schema.applications).set(patch).where(eq(schema.applications.id, appId));
  await db.insert(schema.applicationEvents).values({ applicationId: appId, fromStatus: app.status, toStatus: to, actor: opts.actor ?? "user", note: opts.note });
  const s = await getSettings();
  const due = (days: number) => new Date(Date.now() + days * 86400000);
  if (to === "submitted") await db.insert(schema.reminders).values({ applicationId: appId, kind: "check_status", title: "Проверить статус отклика / отправить follow-up", dueAt: due(7) });
  if (to === "interview") await db.insert(schema.reminders).values({ applicationId: appId, kind: "interview_prep", title: "Подготовиться к собеседованию", dueAt: due(1) });
  if (to === "test_task") await db.insert(schema.reminders).values({ applicationId: appId, kind: "test_task", title: "Выполнить тестовое задание", dueAt: due(3) });
  void s;
}

function templateMaterials(p: Awaited<ReturnType<typeof getProfile>>, v: typeof schema.vacancies.$inferSelect): Materials {
  const matched = v.scoreDetails?.matched?.slice(0, 5) ?? [];
  const lastJob = p.experience[0];
  const name = p.fullName || "";
  const exp = lastJob ? `В настоящее время / последнее место работы — ${lastJob.title} в ${lastJob.company}.` : "";
  const skills = matched.length ? `Мои навыки, совпадающие с требованиями: ${matched.join(", ")}.` : "";
  const coverLetter = `Здравствуйте!\n\nМеня заинтересовала вакансия «${v.title}»${v.company ? ` в компании ${v.company}` : ""}. ${exp} ${skills}\n\n${p.summary ? p.summary.slice(0, 600) + "\n\n" : ""}Буду рад(а) обсудить, чем могу быть полезен(на) команде.\n\nС уважением,\n${name}`.replace(/ +/g, " ").trim();
  return {
    coverLetter,
    recruiterMessage: `Здравствуйте! Интересует вакансия «${v.title}». ${skills} Готов(а) рассказать подробнее.`.slice(0, 400),
    fitSummary: v.scoreDetails?.summary ?? "",
    highlights: p.experience.flatMap((e) => e.achievements ?? []).slice(0, 4),
    qa: [], resumeTailored: "",
  };
}

/** Prepare letters/answers for an application. AI if available, otherwise a template (clearly marked). */
export async function prepareMaterials(appId: string) {
  const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, appId));
  if (!app) return;
  const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, app.vacancyId));
  const p = await getProfile();
  const [resume] = await db.select().from(schema.resumes).where(eq(schema.resumes.kind, "original")).orderBy(desc(schema.resumes.createdAt)).limit(1);
  let m: Materials, method: "ai" | "template" = "template";
  try {
    if (!aiConfigured()) throw new AiUnavailable("no key");
    m = await aiMaterials(p, v, resume?.text ?? "");
    method = "ai";
  } catch (e) {
    if (!(e instanceof AiUnavailable)) await logActivity("materials", `AI не смог подготовить материалы: ${(e as Error).message}`, "warn");
    m = templateMaterials(p, v);
  }
  let resumeId = app.resumeId ?? resume?.id ?? null;
  if (m.resumeTailored) {
    const [rv] = await db.insert(schema.resumes).values({ kind: "version", title: `Под вакансию: ${v.title}`.slice(0, 200), text: m.resumeTailored, parentId: resume?.id, vacancyId: v.id }).returning();
    resumeId = rv.id;
  }
  await db.update(schema.applications).set({
    coverLetter: m.coverLetter, recruiterMessage: m.recruiterMessage, fitSummary: m.fitSummary, highlights: m.highlights, qa: m.qa,
    resumeId, materialsMethod: method, updatedAt: new Date(),
  }).where(eq(schema.applications.id, appId));
  await db.insert(schema.applicationEvents).values({ applicationId: appId, actor: "agent", note: method === "ai" ? "Материалы подготовлены AI" : "Материалы подготовлены по шаблону (AI недоступен)" });
}

export async function submittedToday() {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.applications).where(and(eq(schema.applications.status, "submitted"), gte(schema.applications.submittedAt, start)));
  return r?.n ?? 0;
}

/**
 * Submit an approved application. Only sources with a verified applicant-side API (capabilities.apply)
 * are submitted automatically; everything else becomes "manual_required" with a link. Never fakes success.
 */
export async function submitApplication(appId: string, actor: "user" | "agent") {
  const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, appId));
  if (!app) throw new Error("Заявка не найдена");
  if (app.status === "submitted") return { status: "submitted" as const, already: true };
  const s = await getSettings();
  if (s.agentPaused && actor === "agent") return { status: app.status, skipped: "agent_paused" };
  const src = await primarySource(app.vacancyId);
  const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, app.vacancyId));
  const adapter = src ? getAdapter(src.source) : undefined;
  if (!src || !adapter?.capabilities.apply) {
    await setStatus(appId, "manual_required", { actor, note: adapter?.applyNote ?? "Источник не поддерживает автоматическую подачу" });
    await notify("manual", `Завершите отклик вручную: ${v.title}`, `${v.company} · ${SOURCE_LABELS[src?.source ?? ""] ?? src?.source ?? ""}. Письмо готово — скопируйте его и откройте вакансию.`, `/queue?app=${appId}`);
    return { status: "manual_required" as const, url: src?.applyUrl ?? src?.url };
  }
  if (actor === "agent" && (await submittedToday()) >= s.dailyApplyLimit) return { status: app.status, skipped: "daily_limit" };
  // Placeholder for future verified integrations; no adapter currently sets capabilities.apply = true.
  throw new Error("Интеграция подачи не реализована");
}

export async function bulkApprove(ids: string[]) {
  const apps = await db.select().from(schema.applications).where(inArray(schema.applications.id, ids));
  const results = [];
  for (const a of apps) {
    if (a.status !== "awaiting_approval" && a.status !== "ready") continue;
    await setStatus(a.id, "ready", { actor: "user", note: "Одобрено" });
    results.push(await submitApplication(a.id, "user"));
  }
  return results;
}
