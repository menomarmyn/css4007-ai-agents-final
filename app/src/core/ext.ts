/**
 * Browser-extension bridge. The extension (app/extension) submits applications on hh.* and LinkedIn
 * in the user's own browser session; this module gives it the work queue and records the outcome.
 *
 * Rules the server enforces (the extension cannot bypass them):
 *   - mode "confirm": only applications the user approved (status ready / manual_required);
 *     mode "auto": also not-yet-approved ones with a cover letter, score >= autoApplyMinScore and
 *     (if extOnlyDesiredTitles) a title that matches the desired titles in the profile;
 *   - vacancies with a desired title come first, then by score;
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
import { getProfile, getSettings } from "./state";
import { matchesKeywords } from "./pipeline";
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

export type QueueCandidate = { id: string; status: string; score: number | null; title: string; coverLetter: string };
export type AutoRules = { applyMode: string; autoApplyMinScore: number; extOnlyDesiredTitles: boolean };

/** Which candidates may be sent now and in what order. Pure, unit-tested. */
export function orderExtCandidates<T extends QueueCandidate>(rows: T[], rules: AutoRules, desired: string[]): T[] {
  const wanted = (t: string) => desired.length > 0 && matchesKeywords(t, desired);
  const allowed = rows.filter((r) => {
    if (r.status === "ready" || r.status === "manual_required") return true; // approved by the user (or by auto mode already)
    if (r.status !== "awaiting_approval" || rules.applyMode !== "auto" || !r.coverLetter.trim()) return false;
    if ((r.score ?? 0) < rules.autoApplyMinScore) return false;
    return !rules.extOnlyDesiredTitles || !desired.length || wanted(r.title);
  });
  return allowed.sort((a, b) => Number(wanted(b.title)) - Number(wanted(a.title)) || (b.score ?? 0) - (a.score ?? 0));
}

/** Auto mode: may this freshly prepared application be sent without asking? (same rules as the queue) */
export function autoApproves(c: Omit<QueueCandidate, "status" | "id">, rules: AutoRules, desired: string[]): boolean {
  return orderExtCandidates([{ ...c, id: "x", status: "awaiting_approval" }], rules, desired).length === 1;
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

export type ExtQueue = { paused: boolean; mode: string; limitLeft: number; cooldown: { minSec: number; maxSec: number }; jobs: ExtJob[] };

export async function extQueue(max = 5): Promise<ExtQueue> {
  const s = await getSettings();
  const limitLeft = Math.max(0, s.dailyApplyLimit - (await extSubmittedToday()));
  const base = { paused: s.agentPaused, mode: s.applyMode, limitLeft, cooldown: { minSec: s.extMinDelayMin * 60, maxSec: s.extMaxDelayMin * 60 } };
  if (s.agentPaused || limitLeft === 0 || s.applyMode === "manual") return { ...base, jobs: [] };
  const A = schema.applications, V = schema.vacancies;
  const raw = await db.select({ id: A.id, status: A.status, vacancyId: A.vacancyId, coverLetter: A.coverLetter, recruiterMessage: A.recruiterMessage, title: V.title, company: V.company, score: V.score })
    .from(A).innerJoin(V, eq(V.id, A.vacancyId))
    .where(and(
      inArray(A.status, s.applyMode === "auto" ? ["ready", "manual_required", "awaiting_approval"] : ["ready", "manual_required"]),
      or(isNull(A.extStatus), eq(A.extStatus, "failed")),
      lt(A.extAttempts, MAX_ATTEMPTS),
      or(isNull(A.snoozedUntil), lt(A.snoozedUntil, new Date())),
    ))
    .orderBy(desc(V.score)).limit(200);
  const rows = orderExtCandidates(raw, s, (await getProfile()).desiredTitles);
  if (!rows.length) return { ...base, jobs: [] };
  const links = await db.select().from(schema.vacancySources).where(inArray(schema.vacancySources.vacancyId, rows.map((r) => r.vacancyId)));
  const jobs: ExtJob[] = [];
  for (const r of rows) {
    const link = pickExtLink(links.filter((l) => l.vacancyId === r.vacancyId));
    if (link) jobs.push({ id: r.id, source: link.source, url: link.url, title: r.title, company: r.company ?? "", coverLetter: r.coverLetter, recruiterMessage: r.recruiterMessage });
    if (jobs.length >= Math.min(max, limitLeft)) break;
  }
  return { ...base, jobs };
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
