import { planSources } from "./source-plan";
import { userLanguages, languageFit } from "./language";
import { userCountryCodes, remoteAllowed } from "./geo";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/log";
import { redact } from "@/lib/crypto";
import { ADAPTERS } from "@/sources/registry";
import { SourceError, type RawVacancy, type SearchQuery } from "@/sources/types";
import { aiConfigured, aiScore, AiUnavailable } from "./ai";
import { createApplication } from "./applications";
import { fingerprint, normalizeTitle, normalizeUrl, tokens } from "./normalize";
import { notify } from "./notify";
import { dispatch as enqueue, Q } from "./queue";
import { heuristicScore, isExcluded } from "./scoring";
import { ensureSources, getProfile, getSettings, readSecret, updateSettings } from "./state";

export function buildQuery(p: Awaited<ReturnType<typeof getProfile>>, override?: Partial<SearchQuery>): SearchQuery {
  const keywords = p.desiredTitles.length ? p.desiredTitles : p.skills.slice(0, 3);
  return { keywords, cities: p.cities, countries: p.countries, workFormats: p.workFormats, ...override };
}

/** For sources that return a whole company board: keep postings whose title matches a search keyword. */
export function matchesKeywords(title: string, keywords: string[]): boolean {
  if (!keywords.length) return true;
  const t = new Set(tokens(title));
  const nt = normalizeTitle(title);
  return keywords.some((k) => {
    const kt = tokens(k);
    if (!kt.length) return false;
    if (nt.includes(normalizeTitle(k))) return true;
    const core = kt.filter((w) => !["senior", "junior", "middle", "lead", "старший", "младший", "ведущий"].includes(w));
    return core.length > 0 && core.every((w) => t.has(w));
  });
}

export type UpsertResult = { id: string; status: "created" | "merged" | "seen" };

/** Dedup: (source, externalId) → URL → cross-source fingerprint (title+company) → insert. */
export async function upsertVacancy(r: RawVacancy): Promise<UpsertResult> {
  const url = normalizeUrl(r.url);
  const now = new Date();
  const [bySrc] = await db.select().from(schema.vacancySources).where(and(eq(schema.vacancySources.source, r.source), eq(schema.vacancySources.externalId, r.externalId)));
  if (bySrc) {
    await db.update(schema.vacancySources).set({ lastSeenAt: now }).where(eq(schema.vacancySources.id, bySrc.id));
    await enrich(bySrc.vacancyId, r);
    return { id: bySrc.vacancyId, status: "seen" };
  }
  const [byUrl] = await db.select().from(schema.vacancySources).where(eq(schema.vacancySources.url, url));
  const fp = fingerprint(r);
  let vacancyId = byUrl?.vacancyId;
  if (!vacancyId) {
    const [byFp] = await db.select({ id: schema.vacancies.id }).from(schema.vacancies).where(eq(schema.vacancies.fingerprint, fp));
    vacancyId = byFp?.id;
  }
  if (vacancyId) {
    await db.insert(schema.vacancySources).values({ vacancyId, source: r.source, externalId: r.externalId, url, applyUrl: r.applyUrl ?? null }).onConflictDoNothing();
    await enrich(vacancyId, r);
    return { id: vacancyId, status: "merged" };
  }
  const inserted = await db.insert(schema.vacancies).values({
    fingerprint: fp, title: r.title.slice(0, 300), company: r.company.slice(0, 200), description: r.description ?? "", requirements: r.requirements ?? "",
    salaryFrom: r.salaryFrom ?? null, salaryTo: r.salaryTo ?? null, currency: r.currency ?? null, salaryText: r.salaryText ?? null,
    location: r.location ?? "", workFormat: r.workFormat ?? null, employmentType: r.employmentType ?? null, publishedAt: r.publishedAt ?? null,
  }).onConflictDoNothing().returning({ id: schema.vacancies.id });
  if (!inserted.length) { // lost a race against a concurrent insert with the same fingerprint
    const [v] = await db.select({ id: schema.vacancies.id }).from(schema.vacancies).where(eq(schema.vacancies.fingerprint, fp));
    await db.insert(schema.vacancySources).values({ vacancyId: v.id, source: r.source, externalId: r.externalId, url, applyUrl: r.applyUrl ?? null }).onConflictDoNothing();
    return { id: v.id, status: "merged" };
  }
  await db.insert(schema.vacancySources).values({ vacancyId: inserted[0].id, source: r.source, externalId: r.externalId, url, applyUrl: r.applyUrl ?? null }).onConflictDoNothing();
  return { id: inserted[0].id, status: "created" };
}

/** Fill empty fields / longer descriptions from another source. */
async function enrich(vacancyId: string, r: RawVacancy) {
  const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, vacancyId));
  if (!v) return;
  const patch: Partial<typeof schema.vacancies.$inferInsert> = {};
  if ((r.description?.length ?? 0) > v.description.length + 50 && !r.description.startsWith("Найдено в письме")) patch.description = r.description;
  if (!v.requirements && r.requirements) patch.requirements = r.requirements;
  if (v.salaryFrom == null && r.salaryFrom != null) { patch.salaryFrom = r.salaryFrom; patch.currency = r.currency ?? null; }
  if (v.salaryTo == null && r.salaryTo != null) patch.salaryTo = r.salaryTo;
  if (!v.company && r.company) patch.company = r.company;
  if (!v.location && r.location) patch.location = r.location;
  if (!v.workFormat && r.workFormat) patch.workFormat = r.workFormat;
  if (Object.keys(patch).length) await db.update(schema.vacancies).set(patch).where(eq(schema.vacancies.id, vacancyId));
}

/** Heuristic score now; AI refinement is queued for promising vacancies. */
export async function scoreVacancy(vacancyId: string, opts: { ai?: boolean; prepass?: boolean } = {}) {
  const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, vacancyId));
  if (!v) return null;
  const p = await getProfile();
  const s = await getSettings();
  let res = heuristicScore(p, v), method: "heuristic" | "ai" = "heuristic";
  const excluded = isExcluded(p, v);
  if (opts.ai && !excluded && aiConfigured() && s.aiEnabled) {
    await db.update(schema.vacancies).set({ status: "analyzing" }).where(eq(schema.vacancies.id, vacancyId));
    try { res = await aiScore(p, v); method = "ai"; }
    catch (e) { if (!(e instanceof AiUnavailable)) await logActivity("score", `AI-оценка не удалась: ${(e as Error).message}`, "warn", { vacancyId }); }
  }
  await db.update(schema.vacancies).set({ score: res.score, scoreDetails: res.details, scoreMethod: method, scoredAt: new Date(), status: excluded ? "dismissed" : "scored" }).where(eq(schema.vacancies.id, vacancyId));
  if (!excluded && !opts.prepass && res.score >= s.autoQueueMinScore) {
    const { app, created } = await createApplication(vacancyId);
    if (created) await enqueue(Q.materials, { applicationId: app.id }, { singletonKey: `mat:${app.id}` });
  }
  return { score: res.score, method };
}

export type SearchSummary = { runId: number; found: number; created: number; merged: number; perSource: Record<string, { status: string; found: number; filtered?: number; auto?: boolean; error?: string }> };

export async function runSearch(trigger: "schedule" | "manual" | "chat", override?: Partial<SearchQuery>): Promise<SearchSummary> {
  const settings = await getSettings();
  const profile = await getProfile();
  const query = buildQuery(profile, override);
  const rows = await ensureSources();
  const [run] = await db.insert(schema.searchRuns).values({ trigger }).returning();
  const perSource: SearchSummary["perSource"] = {};
  let found = 0, created = 0, merged = 0, anyOk = false;
  const newIds: string[] = [];
  // Sources that fit the profile run even if not switched on by hand (remote boards for remote-friendly roles, etc.)
  const autoKeys = new Set(settings.autoSources ? planSources(profile).filter((p) => p.auto).map((p) => p.key) : []);
  const langs = userLanguages(profile.languages);
  const countries = userCountryCodes(query);

  for (const adapter of ADAPTERS) {
    const row = rows.find((r) => r.key === adapter.key);
    const auto = !row?.enabled && autoKeys.has(adapter.key);
    if (!row || (!row.enabled && !auto) || !adapter.search) continue;
    const secret = readSecret(row);
    const missing = adapter.checkConfig(row.config, secret);
    if (missing) { perSource[adapter.key] = { status: "not_configured", found: 0, error: missing }; continue; }
    if (row.lastRunAt && adapter.minIntervalMinutes && Date.now() - row.lastRunAt.getTime() < adapter.minIntervalMinutes * 60000 && row.lastStatus === "ok") {
      perSource[adapter.key] = { status: "skipped_rate_limit", found: 0 }; continue;
    }
    try {
      const state = { ...row.state };
      const items = await adapter.search({
        query, config: row.config, secret, state, fetch,
        setState: async (patch) => { Object.assign(state, patch); await db.update(schema.sources).set({ state }).where(eq(schema.sources.key, adapter.key)); },
      });
      const matching = items.filter((it) => it.title && it.url && (!adapter.returnsAll || matchesKeywords(it.title, query.keywords)));
      // language the user can work in; remote jobs open to the user's country
      const relevant = matching.filter((it) => languageFit(it, langs).ok && (it.workFormat !== "remote" || remoteAllowed(it.location, countries)));
      for (const it of relevant) {
        const r = await upsertVacancy(it);
        if (r.status === "created") { created++; newIds.push(r.id); } else if (r.status === "merged") merged++;
      }
      found += relevant.length;
      anyOk = true;
      perSource[adapter.key] = { status: "ok", found: relevant.length, filtered: matching.length - relevant.length, ...(auto ? { auto: true } : {}) };
      await db.update(schema.sources).set({ lastRunAt: new Date(), lastStatus: "ok", lastError: null, consecutiveFailures: 0 }).where(eq(schema.sources.key, adapter.key));
    } catch (e) {
      const err = e instanceof SourceError ? e : new SourceError((e as Error).message ?? String(e));
      const msg = redact(err.message);
      perSource[adapter.key] = { status: "error", found: 0, error: msg };
      const failures = row.consecutiveFailures + 1;
      await db.update(schema.sources).set({ lastRunAt: new Date(), lastStatus: "error", lastError: msg, consecutiveFailures: failures }).where(eq(schema.sources.key, adapter.key));
      await logActivity("source", `${adapter.name}: ${msg}`, "error", { source: adapter.key, kind: err.kind });
      if (failures === 1 || err.kind === "auth" || failures % 10 === 0) await notify("integration", `Источник «${adapter.name}» не работает`, msg, "/sources");
    }
  }

  // Score new vacancies: free heuristic for all, AI only for promising ones (cost control).
  let high = 0;
  const useAi = aiConfigured() && settings.aiEnabled;
  for (const id of newIds) {
    const r = await scoreVacancy(id, { ai: false, prepass: useAi });
    const { timeLeft } = await import("./agent-run");
    // Inline mode with a time limit: leave the rest for the AI backlog of the next run.
    if (r && useAi && r.score >= Number(process.env.AI_PREFILTER_MIN ?? 35) && timeLeft() > 40000) await enqueue(Q.scoreAi, { vacancyId: id }, { singletonKey: `score:${id}` });
    else if (r && r.score >= settings.highMatchScore) high++;
  }
  if (high > 0) await notify("match", `Новые подходящие вакансии: ${high}`, "Откройте список вакансий с высоким совпадением.", "/vacancies?min=" + settings.highMatchScore);

  const now = new Date();
  await db.update(schema.searchRuns).set({ finishedAt: now, status: anyOk ? "ok" : Object.keys(perSource).length ? "error" : "no_sources", found, created, merged, perSource }).where(eq(schema.searchRuns.id, run.id));
  await updateSettings({ lastSearchAt: now, ...(anyOk ? { lastSuccessfulSearchAt: now } : {}), nextSearchAt: new Date(now.getTime() + settings.searchIntervalMinutes * 60000) });
  await logActivity("search", `Поиск (${trigger}): найдено ${found}, новых ${created}, объединено ${merged}`, "info", { perSource });
  return { runId: run.id, found, created, merged, perSource };
}

/** After AI score lands: notify about high matches. */
export async function onAiScored(vacancyId: string, score: number) {
  const s = await getSettings();
  if (score >= s.highMatchScore) {
    const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, vacancyId));
    await notify("match", `Подходящая вакансия (${score}): ${v.title}`, v.company, `/vacancies/${vacancyId}`);
  }
}

/** Re-score everything not yet scored (e.g. after profile change). */
export async function rescoreUnscored() {
  const rows = await db.select({ id: schema.vacancies.id }).from(schema.vacancies).where(isNull(schema.vacancies.score)).limit(500);
  for (const r of rows) await scoreVacancy(r.id);
  return rows.length;
}

export async function rescoreAllHeuristic() {
  const rows = await db.select({ id: schema.vacancies.id }).from(schema.vacancies).where(inArray(schema.vacancies.status, ["new", "scored"]));
  for (const r of rows) {
    const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, r.id));
    if (v.scoreMethod === "ai") continue;
    await scoreVacancy(r.id);
  }
  return rows.length;
}

export const countSql = sql<number>`count(*)::int`;

/** Add a vacancy by link + pasted text (LinkedIn, company sites, anything). No fetching of the page. */
export async function importManual(input: { url: string; title: string; company?: string; description?: string; location?: string }) {
  const { matchJobLink, hashId } = await import("@/sources/email-alerts");
  const link = matchJobLink(input.url);
  const raw: RawVacancy = {
    source: link?.source ?? "manual", externalId: link?.id ?? hashId(normalizeUrl(input.url)), url: link?.url ?? input.url, applyUrl: link?.url ?? input.url,
    title: input.title, company: input.company ?? "", description: input.description ?? "", location: input.location ?? "",
    workFormat: null, publishedAt: null,
  };
  const r = await upsertVacancy(raw);
  if (input.description && r.status !== "created") await db.update(schema.vacancies).set({ description: input.description }).where(eq(schema.vacancies.id, r.id));
  const settings = await getSettings();
  await scoreVacancy(r.id, { ai: aiConfigured() && settings.aiEnabled });
  return r;
}
