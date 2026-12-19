"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { APPLICATION_STATUSES, type ApplicationStatus, type Experience } from "@/db/schema";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { logActivity } from "@/lib/log";
import { getAdapter } from "@/sources/registry";
import { asList } from "@/sources/util";
import { dispatch as enqueue, inlineJobs, Q } from "@/core/queue";
import { getSettings, readSecret, updateSettings, writeSecret, ensureSources, getProfile } from "@/core/state";
import { createApplication, setStatus, bulkApprove, prepareMaterials } from "@/core/applications";
import { importManual, scoreVacancy, rescoreAllHeuristic } from "@/core/pipeline";
import { aiConfigured, aiExtractProfile } from "@/core/ai";
import { archiveVacancy as archiveVacancyCore, restoreVacancy as restoreVacancyCore } from "@/core/archive";

/** Server actions are reachable by POST; check the session in each one (defense in depth beyond middleware). */
async function guard() {
  const jar = await cookies();
  if (!(await verifySessionToken(jar.get(SESSION_COOKIE)?.value))) throw new Error("unauthorized");
}

const refresh = () => { for (const p of ["/", "/vacancies", "/queue", "/tracker", "/sources", "/settings", "/profile", "/activity"]) revalidatePath(p); };
const str = (f: FormData, k: string, max = 5000) => String(f.get(k) ?? "").slice(0, max).trim();
const int = (f: FormData, k: string) => { const v = str(f, k); if (!v) return null; const n = Number(v.replace(/\s/g, "")); return Number.isFinite(n) ? Math.round(n) : null; };

/* ---------------- agent control ---------------- */
export async function runSearchNow() {
  await guard();
  if (inlineJobs()) {
    // Serverless: run right here, within the function time limit; unfinished AI work continues on the next run.
    const { runAgentOnce } = await import("@/core/agent-run");
    const r = await runAgentOnce({ force: true, trigger: "manual", budgetMs: 240000 });
    if (r.status === "busy") throw new Error("Поиск уже идёт — подождите пару минут.");
  } else {
    await enqueue(Q.search, { trigger: "manual" }, { singletonKey: "search", retryLimit: 0 });
    await logActivity("agent", "Поиск запущен вручную");
  }
  refresh();
}
export async function setPaused(paused: boolean) {
  await guard();
  await updateSettings({ agentPaused: paused });
  await logActivity("agent", paused ? "Агент поставлен на паузу (аварийная остановка)" : "Агент продолжил работу", paused ? "warn" : "info");
  refresh();
}

/* ---------------- profile ---------------- */
const ExperienceSchema = z.array(z.object({ company: z.string().max(200), title: z.string().max(200), start: z.string().max(20).optional(), end: z.string().max(20).optional(), description: z.string().max(3000).optional(), achievements: z.array(z.string().max(500)).max(20).optional() })).max(30);

export async function saveProfile(f: FormData) {
  await guard();
  await getProfile();
  let experience: Experience[] = [];
  let education: { institution: string; degree?: string; field?: string; year?: string }[] = [];
  try { experience = ExperienceSchema.parse(JSON.parse(str(f, "experience", 100000) || "[]")); } catch { throw new Error("Опыт работы: неверный формат"); }
  try { education = z.array(z.object({ institution: z.string().max(300), degree: z.string().max(200).optional(), field: z.string().max(200).optional(), year: z.string().max(20).optional() })).max(20).parse(JSON.parse(str(f, "education", 20000) || "[]")); } catch { throw new Error("Образование: неверный формат"); }
  const languages = asList(str(f, "languages")).map((l) => { const [name, level] = l.split(/[:—-]/).map((s) => s.trim()); return { name, level }; });
  await db.update(schema.profile).set({
    fullName: str(f, "fullName", 200), headline: str(f, "headline", 300), summary: str(f, "summary", 5000),
    experience, education, languages,
    skills: asList(str(f, "skills")), certificates: asList(str(f, "certificates")), desiredTitles: asList(str(f, "desiredTitles")),
    industries: asList(str(f, "industries")), preferredCompanies: asList(str(f, "preferredCompanies")), excludedCompanies: asList(str(f, "excludedCompanies")),
    excludedKeywords: asList(str(f, "excludedKeywords")), salaryDesired: int(f, "salaryDesired"), salaryMin: int(f, "salaryMin"),
    currency: str(f, "currency", 5) || "KZT", countries: asList(str(f, "countries")), cities: asList(str(f, "cities")),
    workFormats: f.getAll("workFormats").map(String).filter((x) => ["remote", "hybrid", "office"].includes(x)),
    employmentTypes: asList(str(f, "employmentTypes")), scheduleConstraints: str(f, "scheduleConstraints", 1000), careerGoals: str(f, "careerGoals", 3000),
    updatedAt: new Date(),
  }).where(eq(schema.profile.id, 1));
  await logActivity("profile", "Профиль обновлён");
  const n = await rescoreAllHeuristic();
  if (n) await logActivity("score", `Пересчитаны базовые оценки: ${n}`);
  refresh();
}

export async function suggestProfileFromResume(resumeId: string) {
  await guard();
  if (!aiConfigured()) return { error: "Для автозаполнения нужен AI-ключ (OpenAI, OpenRouter или Anthropic). Можно заполнить профиль вручную по тексту резюме." };
  const [r] = await db.select().from(schema.resumes).where(eq(schema.resumes.id, resumeId));
  if (!r?.text) return { error: "В резюме не найден текст (возможно, это скан-изображение)" };
  try { return { suggestion: await aiExtractProfile(r.text) }; } catch (e) { return { error: (e as Error).message }; }
}

/* ---------------- sources ---------------- */
export async function saveSource(key: string, f: FormData) {
  await guard();
  const adapter = getAdapter(key);
  if (!adapter) throw new Error("unknown source");
  await ensureSources();
  const [row] = await db.select().from(schema.sources).where(eq(schema.sources.key, key));
  const config: Record<string, unknown> = {};
  for (const fld of adapter.configFields) config[fld.key] = fld.type === "list" ? asList(str(f, fld.key)) : str(f, fld.key, 500);
  const secret = readSecret(row);
  for (const fld of adapter.secretFields) { const v = str(f, fld.key, 2000); if (v) secret[fld.key] = v; }
  if (f.get("clearSecrets") === "on") for (const k of Object.keys(secret)) delete secret[k];
  await db.update(schema.sources).set({ enabled: f.get("enabled") === "on", config, secret: writeSecret(secret), consecutiveFailures: 0 }).where(eq(schema.sources.key, key));
  await logActivity("source", `Настройки источника «${adapter.name}» сохранены`);
  refresh();
}

export async function importVacancy(f: FormData) {
  await guard();
  const p = z.object({ url: z.string().url().max(2000), title: z.string().min(2).max(300), company: z.string().max(200), description: z.string().max(30000), location: z.string().max(200) })
    .safeParse({ url: str(f, "url", 2000), title: str(f, "title", 300), company: str(f, "company", 200), description: str(f, "description", 30000), location: str(f, "location", 200) });
  if (!p.success) throw new Error("Укажите корректную ссылку и название");
  const r = await importManual(p.data);
  await logActivity("vacancy", `Вакансия добавлена вручную: ${p.data.title}`);
  refresh();
  return r.id;
}

/* ---------------- vacancies ---------------- */
export async function queueVacancy(id: string) {
  await guard();
  const { app, created } = await createApplication(id, "user");
  if (created) await enqueue(Q.materials, { applicationId: app.id }, { singletonKey: `mat:${app.id}` });
  refresh();
}
export async function dismissVacancy(id: string) {
  await guard();
  await db.update(schema.vacancies).set({ status: "dismissed" }).where(eq(schema.vacancies.id, id));
  refresh();
}
export async function archiveVacancy(id: string) {
  await guard();
  await archiveVacancyCore(id, "manual");
  refresh();
}
export async function restoreVacancy(id: string) {
  await guard();
  await restoreVacancyCore(id);
  refresh();
}
export async function updateVacancyText(id: string, f: FormData) {
  await guard();
  await db.update(schema.vacancies).set({ description: str(f, "description", 30000), requirements: str(f, "requirements", 15000) }).where(eq(schema.vacancies.id, id));
  const s = await getSettings();
  await scoreVacancy(id, { ai: aiConfigured() && s.aiEnabled });
  refresh();
  revalidatePath(`/vacancies/${id}`);
}
export async function markSeen(ids: string[]) {
  await guard();
  if (ids.length) await db.update(schema.vacancies).set({ seen: true }).where(inArray(schema.vacancies.id, ids.slice(0, 200)));
}

/* ---------------- applications ---------------- */
export async function saveMaterials(appId: string, f: FormData) {
  await guard();
  await db.update(schema.applications).set({ coverLetter: str(f, "coverLetter", 10000), recruiterMessage: str(f, "recruiterMessage", 2000), notes: str(f, "notes", 5000), updatedAt: new Date() }).where(eq(schema.applications.id, appId));
  const resumeText = str(f, "resumeText", 20000);
  if (resumeText) {
    const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, appId));
    const [cur] = app.resumeId ? await db.select().from(schema.resumes).where(eq(schema.resumes.id, app.resumeId)) : [];
    if (!cur || cur.text !== resumeText) {
      const [rv] = await db.insert(schema.resumes).values({ kind: "version", title: "Отредактировано вручную", text: resumeText, parentId: cur?.id, vacancyId: app.vacancyId }).returning();
      await db.update(schema.applications).set({ resumeId: rv.id }).where(eq(schema.applications.id, appId));
    }
  }
  refresh();
}
export async function regenerateMaterials(appId: string) {
  await guard();
  await prepareMaterials(appId);
  refresh();
}
/** Approve one application. Submission goes through the worker; unsupported sources become manual_required. */
export async function approveApplication(appId: string) {
  await guard();
  const s = await getSettings();
  await setStatus(appId, "ready", { actor: "user", note: "Одобрено пользователем" });
  if (s.applyMode !== "manual") await enqueue(Q.submit, { applicationId: appId, actor: "user" }, { singletonKey: `submit:${appId}`, retryLimit: 2 });
  refresh();
}
export async function approveMany(ids: string[], confirmed: boolean) {
  await guard();
  if (!confirmed) throw new Error("Требуется явное подтверждение");
  await bulkApprove(ids.slice(0, 50));
  refresh();
}
export async function rejectApplication(appId: string) {
  await guard();
  await setStatus(appId, "archived", { actor: "user", note: "Отклонено пользователем в очереди" });
  refresh();
}
export async function snoozeApplication(appId: string, days: number) {
  await guard();
  await db.update(schema.applications).set({ snoozedUntil: new Date(Date.now() + Math.min(30, Math.max(1, days)) * 86400000) }).where(eq(schema.applications.id, appId));
  refresh();
}
export async function confirmSubmitted(appId: string) {
  await guard();
  await setStatus(appId, "submitted", { actor: "user", note: "Пользователь подтвердил, что отклик отправлен" });
  refresh();
}
export async function changeStatus(appId: string, status: string, note?: string) {
  await guard();
  if (!(APPLICATION_STATUSES as readonly string[]).includes(status)) throw new Error("bad status");
  await setStatus(appId, status as ApplicationStatus, { actor: "user", note: note?.slice(0, 1000) });
  refresh();
}
export async function logMessage(appId: string, f: FormData) {
  await guard();
  const body = str(f, "body", 10000);
  if (!body) return;
  const direction = str(f, "direction") === "out" ? "out" : "in";
  await db.insert(schema.messages).values({ applicationId: appId, direction, body, channel: "manual", status: "logged" });
  const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, appId));
  if (direction === "in" && app && ["submitted", "manual_required"].includes(app.status)) await setStatus(appId, "response", { actor: "user", note: "Записан ответ работодателя" });
  refresh();
}

/* ---------------- reminders ---------------- */
export async function addReminder(f: FormData) {
  await guard();
  const due = new Date(str(f, "dueAt"));
  if (Number.isNaN(due.getTime())) throw new Error("Неверная дата");
  await db.insert(schema.reminders).values({ applicationId: str(f, "applicationId") || null, kind: str(f, "kind") || "follow_up", title: str(f, "title", 300) || "Напоминание", dueAt: due });
  refresh();
}
export async function completeReminder(id: string) {
  await guard();
  await db.update(schema.reminders).set({ doneAt: new Date() }).where(eq(schema.reminders.id, id));
  refresh();
}

/* ---------------- settings ---------------- */
export async function saveSettings(f: FormData) {
  await guard();
  const clamp = (v: number | null, lo: number, hi: number, d: number) => (v == null ? d : Math.min(hi, Math.max(lo, v)));
  const cur = await getSettings();
  const interval = clamp(int(f, "searchIntervalMinutes"), 15, 1440, cur.searchIntervalMinutes);
  const qs = int(f, "quietHoursStart"), qe = int(f, "quietHoursEnd");
  await updateSettings({
    searchIntervalMinutes: interval,
    nextSearchAt: new Date(Math.min(cur.nextSearchAt?.getTime() ?? Infinity, Date.now() + interval * 60000)),
    highMatchScore: clamp(int(f, "highMatchScore"), 0, 100, 75),
    autoQueueMinScore: clamp(int(f, "autoQueueMinScore"), 0, 101, 70),
    aiEnabled: f.get("aiEnabled") === "on",
    aiMonthlyBudgetUsd: String(Math.max(0, Math.min(1000, Number(str(f, "aiMonthlyBudgetUsd")) || 0))),
    timezone: str(f, "timezone", 64) || "Asia/Almaty",
    notifyCategories: f.getAll("notifyCategories").map(String),
    quietHoursStart: qs == null ? null : clamp(qs, 0, 23, 22), quietHoursEnd: qe == null ? null : clamp(qe, 0, 23, 8),
  });
  await logActivity("settings", "Настройки сохранены");
  refresh();
}

/* ---------------- notifications / errors ---------------- */
export async function markNotificationsRead() {
  await guard();
  await db.update(schema.notifications).set({ readAt: new Date() }).where(isNull(schema.notifications.readAt));
  refresh();
}
export async function resolveErrors() {
  await guard();
  await db.update(schema.activityLog).set({ resolved: true }).where(and(eq(schema.activityLog.level, "error"), eq(schema.activityLog.resolved, false)));
  refresh();
}
export async function latestRun() {
  await guard();
  const [r] = await db.select().from(schema.searchRuns).orderBy(desc(schema.searchRuns.id)).limit(1);
  return r ?? null;
}

/* ---------------- batch mode ---------------- */
/** User confirmed in batch mode that they applied on the site. Saves an edited letter first, if any. */
export async function batchSubmitted(appId: string, coverLetter?: string) {
  await guard();
  const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, appId));
  if (!app) throw new Error("Заявка не найдена");
  if (coverLetter != null && coverLetter.trim() && coverLetter !== app.coverLetter) {
    await db.update(schema.applications).set({ coverLetter: coverLetter.slice(0, 10000), updatedAt: new Date() }).where(eq(schema.applications.id, appId));
  }
  if (app.status !== "submitted") await setStatus(appId, "submitted", { actor: "user", note: "Отправлено вручную в пакетном режиме" });
  refresh();
}
export async function batchReject(appId: string) {
  await guard();
  await setStatus(appId, "archived", { actor: "user", note: "Отклонено в пакетном режиме" });
  refresh();
}

/* ---------------- browser extension ---------------- */
/** Creates a new extension key (the old one stops working). The key is returned once; only its hash is stored. */
export async function createExtensionKey(): Promise<string> {
  await guard();
  const { newExtToken, hashExtToken } = await import("@/core/ext");
  const token = newExtToken();
  await updateSettings({ extTokenHash: hashExtToken(token) });
  await logActivity("extension", "Создан новый ключ для расширения браузера");
  return token;
}

export async function revokeExtensionKey() {
  await guard();
  await updateSettings({ extTokenHash: null });
  await logActivity("extension", "Ключ расширения отозван");
  revalidatePath("/settings");
}

/** Sources page: run sources that fit the profile automatically, or only those switched on by hand. */
export async function setAutoSources(formData: FormData) {
  await guard();
  await updateSettings({ autoSources: formData.get("autoSources") === "on" });
  await logActivity("settings", formData.get("autoSources") === "on" ? "Включён автоподбор источников под профиль" : "Автоподбор источников выключен");
  refresh();
}

/** Settings → «Автоотклики»: mode, daily limit, pause between applications, minimum score, title filter. */
export async function saveAutoApply(f: FormData) {
  await guard();
  const clamp = (v: number | null, lo: number, hi: number, d: number) => (v == null ? d : Math.min(hi, Math.max(lo, v)));
  const mode = str(f, "applyMode");
  const min = clamp(int(f, "extMinDelayMin"), 1, 240, 2);
  const max = Math.max(min, clamp(int(f, "extMaxDelayMin"), 1, 480, 5));
  await updateSettings({
    applyMode: ["manual", "confirm", "auto"].includes(mode) ? mode : "confirm",
    dailyApplyLimit: clamp(int(f, "dailyApplyLimit"), 0, 100, 10),
    autoApplyMinScore: clamp(int(f, "autoApplyMinScore"), 0, 100, 70),
    extMinDelayMin: min, extMaxDelayMin: max,
    extOnlyDesiredTitles: f.get("extOnlyDesiredTitles") === "on",
  });
  await logActivity("settings", `Автоотклики: режим ${mode}, до ${int(f, "dailyApplyLimit")} в день, пауза ${min}–${max} мин`);
  refresh();
}
