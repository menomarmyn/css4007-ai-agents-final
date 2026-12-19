/**
 * Browser-extension bridge. The extension (app/extension) submits applications on hh.* and LinkedIn
 * in the user's own browser session; this module gives it the work queue and records the outcome.
 *
 * Rules the server enforces (the extension cannot bypass them):
 *   - only applications the user approved (status ready / manual_required) are handed out;
 *   - nothing is handed out while the agent is paused (the "Пауза" button is the emergency stop);
 *   - at most settings.dailyApplyLimit submissions per day through the extension;
 *   - an application is tried at most MAX_ATTEMPTS times; "needs_manual" stops further tries.
 * Auth: a random key shown once in Settings; only its sha256 is stored.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gte, inArray, isNull, lt, or, sql, desc } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ApplicationStatus } from "@/db/schema";
import { safeEqual } from "@/lib/crypto";
import { getSettings } from "./state";
import { setStatus } from "./applications";
import { logActivity } from "@/lib/log";

export const EXT_SOURCES = ["hh", "linkedin"] as const;
export const MAX_ATTEMPTS = 2;
export const EXT_OUTCOMES = ["submitted", "already_applied", "needs_manual", "failed"] as const;
export type ExtOutcome = (typeof EXT_OUTCOMES)[number];

export const newExtToken = () => `hl_${randomBytes(24).toString("base64url")}`;
export const hashExtToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** "Bearer <key>" against the stored hash; constant-time compare. */
export function extAuthorized(header: string | null, storedHash: string | null | undefined): boolean {
  if (!storedHash || !header) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return !!m && safeEqual(hashExtToken(m[1]), storedHash);
}

/** What an outcome does to the application. Pure, so it is unit-tested. */
export function planOutcome(outcome: ExtOutcome, attemptsBefore: number, source: string): { status: ApplicationStatus | null; extStatus: ExtOutcome; note: string; submissionRef?: string } {
  switch (outcome) {
    case "submitted":
      return { status: "submitted", extStatus: outcome, note: `Отклик отправлен расширением (${source})`, submissionRef: `ext:${source}:${Date.now()}` };
    case "already_applied":
      return { status: "submitted", extStatus: outcome, note: `На ${source} уже был отклик — отмечено как отправленное`, submissionRef: `ext:${source}:already-applied` };
    case "needs_manual":
      return { status: "manual_required", extStatus: outcome, note: "Расширение не смогло откликнуться само (анкета, вопросы или внешний сайт) — нужно вручную" };
    case "failed":
      return attemptsBefore + 1 >= MAX_ATTEMPTS
        ? { status: "manual_required", extStatus: outcome, note: `Расширение не смогло откликнуться за ${MAX_ATTEMPTS} попытки — нужно вручную` }
        : { status: null, extStatus: outcome, note: "Попытка расширения не удалась, будет повтор" };
  }
}

/** Prefer an hh / LinkedIn link; the extension only knows how to apply there. */
export function pickExtLink(links: { source: string; url: string; applyUrl?: string | null }[]): { source: string; url: string } | null {
  for (const s of EXT_SOURCES) {
    const l = links.find((x) => x.source === s && x.url);
    if (l) return { source: s, url: l.url };
  }
  return null;
}

export async function extAuth(req: Request): Promise<boolean> {
  const s = await getSettings();
  return extAuthorized(req.headers.get("authorization"), s.extTokenHash);
}

function startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }

export async function extSubmittedToday(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.applications)
    .where(and(inArray(schema.applications.extStatus, ["submitted"]), gte(schema.applications.submittedAt, startOfToday())));
  return r?.n ?? 0;
}

export type ExtJob = { id: string; source: string; url: string; title: string; company: string; coverLetter: string; recruiterMessage: string };

export async function extQueue(max = 5): Promise<{ paused: boolean; limitLeft: number; jobs: ExtJob[] }> {
  const s = await getSettings();
  const limitLeft = Math.max(0, s.dailyApplyLimit - (await extSubmittedToday()));
  if (s.agentPaused || limitLeft === 0) return { paused: s.agentPaused, limitLeft, jobs: [] };
  const A = schema.applications, V = schema.vacancies;
  const rows = await db.select({ id: A.id, vacancyId: A.vacancyId, coverLetter: A.coverLetter, recruiterMessage: A.recruiterMessage, title: V.title, company: V.company })
    .from(A).innerJoin(V, eq(V.id, A.vacancyId))
    .where(and(
      inArray(A.status, ["ready", "manual_required"]),
      or(isNull(A.extStatus), eq(A.extStatus, "failed")),
      lt(A.extAttempts, MAX_ATTEMPTS),
      or(isNull(A.snoozedUntil), lt(A.snoozedUntil, new Date())),
    ))
    .orderBy(desc(V.score)).limit(50);
  if (!rows.length) return { paused: false, limitLeft, jobs: [] };
  const links = await db.select().from(schema.vacancySources).where(inArray(schema.vacancySources.vacancyId, rows.map((r) => r.vacancyId)));
  const jobs: ExtJob[] = [];
  for (const r of rows) {
    const link = pickExtLink(links.filter((l) => l.vacancyId === r.vacancyId));
    if (link) jobs.push({ id: r.id, source: link.source, url: link.url, title: r.title, company: r.company ?? "", coverLetter: r.coverLetter, recruiterMessage: r.recruiterMessage });
    if (jobs.length >= Math.min(max, limitLeft)) break;
  }
  return { paused: false, limitLeft, jobs };
}

export async function extReport(appId: string, outcome: ExtOutcome, source: string, detail = ""): Promise<{ ok: boolean; status?: string }> {
  const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, appId));
  if (!app) return { ok: false };
  const plan = planOutcome(outcome, app.extAttempts, source);
  const note = detail ? `${plan.note}. ${detail.slice(0, 300)}` : plan.note;
  await db.update(schema.applications).set({ extStatus: plan.extStatus, extAttempts: app.extAttempts + 1, updatedAt: new Date() }).where(eq(schema.applications.id, appId));
  if (plan.status && plan.status !== app.status) await setStatus(appId, plan.status, { actor: "agent", note, submissionRef: plan.submissionRef });
  await logActivity("extension", note, outcome === "failed" ? "warn" : "info", { applicationId: appId, outcome, source });
  return { ok: true, status: plan.status ?? app.status };
}
