/**
 * Vacancy archive.
 *
 * Automatic rules (run by the background agent on every cycle):
 *  - "expired": more than 28 days since the vacancy was published (or found, if the date is unknown);
 *  - "removed": the vacancy disappeared from every source it came from. This is only decided for
 *    sources that return their FULL list of postings on every search (company career sites, Remotive):
 *    if such a source searched successfully more than 2 days after it last listed the vacancy, the
 *    vacancy has been taken down. Query-based sources (hh, Jooble) and e-mail alerts return only part
 *    of the market, so a missing vacancy there proves nothing — they rely on the age rule.
 * Vacancies with an application in progress are never archived automatically.
 * Archiving only changes the status: nothing is deleted and any vacancy can be restored.
 */
import { and, eq, gte, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/log";
import { ADAPTERS } from "@/sources/registry";

export const ARCHIVE_AFTER_DAYS = 28;
export const REMOVED_GRACE_DAYS = 2;
const DAY = 86_400_000;

export type ArchiveReason = "expired" | "removed" | "manual";
export const ARCHIVE_REASON_LABEL: Record<ArchiveReason, string> = {
  expired: `старше ${ARCHIVE_AFTER_DAYS} дней`,
  removed: "снята с публикации",
  manual: "архивирована вручную",
};

/** Application statuses after which a vacancy no longer needs to stay in the active list. */
const FINISHED_APPLICATION = new Set(["rejected", "closed", "archived"]);
const ACTIVE_VACANCY = new Set(["new", "analyzing", "scored"]);

/** Sources whose search returns their complete current list of postings. */
export const FULL_LIST_SOURCES: ReadonlySet<string> = new Set(ADAPTERS.filter((a) => a.returnsAll && !a.partialFeed).map((a) => a.key));

export type ArchiveInput = {
  status: string;
  publishedAt: Date | null;
  discoveredAt: Date;
  links: { source: string; lastSeenAt: Date }[];
  applicationStatus: string | null;
};

/** Pure decision: should this vacancy be archived now, and why. */
export function archiveReasonFor(v: ArchiveInput, lastOkSearch: Record<string, Date>, now: Date, fullListSources: ReadonlySet<string> = FULL_LIST_SOURCES): ArchiveReason | null {
  if (!ACTIVE_VACANCY.has(v.status)) return null;
  if (v.applicationStatus && !FINISHED_APPLICATION.has(v.applicationStatus)) return null;

  const postedAt = v.publishedAt ?? v.discoveredAt;
  if (now.getTime() - postedAt.getTime() > ARCHIVE_AFTER_DAYS * DAY) return "expired";

  const removed = v.links.length > 0 && v.links.every((l) => {
    const ok = lastOkSearch[l.source];
    return fullListSources.has(l.source) && ok !== undefined && ok.getTime() - l.lastSeenAt.getTime() > REMOVED_GRACE_DAYS * DAY;
  });
  return removed ? "removed" : null;
}

/** When each source last finished a search successfully (from the last 60 days of search runs). */
async function lastSuccessfulSearchBySource(now: Date): Promise<Record<string, Date>> {
  const runs = await db.select({ startedAt: schema.searchRuns.startedAt, perSource: schema.searchRuns.perSource })
    .from(schema.searchRuns).where(gte(schema.searchRuns.startedAt, new Date(now.getTime() - 60 * DAY)));
  const out: Record<string, Date> = {};
  for (const r of runs) {
    for (const [src, res] of Object.entries(r.perSource ?? {})) {
      if (res.status === "ok" && (!out[src] || out[src] < r.startedAt)) out[src] = r.startedAt;
    }
  }
  return out;
}

/** Archives every active vacancy that matches a rule. Returns how many were archived per reason. */
export async function archiveStaleVacancies(now = new Date()): Promise<Record<"expired" | "removed", number>> {
  const V = schema.vacancies;
  const rows = await db.select({ id: V.id, status: V.status, publishedAt: V.publishedAt, discoveredAt: V.discoveredAt, applicationStatus: schema.applications.status })
    .from(V).leftJoin(schema.applications, eq(schema.applications.vacancyId, V.id))
    .where(inArray(V.status, [...ACTIVE_VACANCY]));
  const counts = { expired: 0, removed: 0 };
  if (!rows.length) return counts;

  const links = await db.select({ vacancyId: schema.vacancySources.vacancyId, source: schema.vacancySources.source, lastSeenAt: schema.vacancySources.lastSeenAt })
    .from(schema.vacancySources).where(inArray(schema.vacancySources.vacancyId, rows.map((r) => r.id)));
  const linksBy = new Map<string, { source: string; lastSeenAt: Date }[]>();
  for (const l of links) linksBy.set(l.vacancyId, [...(linksBy.get(l.vacancyId) ?? []), l]);
  const lastOk = await lastSuccessfulSearchBySource(now);

  const toArchive: Record<"expired" | "removed", string[]> = { expired: [], removed: [] };
  for (const r of rows) {
    const reason = archiveReasonFor({ ...r, links: linksBy.get(r.id) ?? [] }, lastOk, now);
    if (reason === "expired" || reason === "removed") toArchive[reason].push(r.id);
  }
  for (const reason of ["expired", "removed"] as const) {
    const ids = toArchive[reason];
    for (let i = 0; i < ids.length; i += 500) {
      await db.update(V).set({ status: "archived", archivedAt: now, archiveReason: reason })
        .where(and(inArray(V.id, ids.slice(i, i + 500)), inArray(V.status, [...ACTIVE_VACANCY])));
    }
    counts[reason] = ids.length;
  }
  if (counts.expired + counts.removed > 0) {
    await logActivity("archive", `Архив: ${counts.expired} старше ${ARCHIVE_AFTER_DAYS} дней, ${counts.removed} снято с публикации`, "info", counts);
  }
  return counts;
}

export async function archiveVacancy(id: string, reason: ArchiveReason = "manual") {
  await db.update(schema.vacancies).set({ status: "archived", archivedAt: new Date(), archiveReason: reason }).where(eq(schema.vacancies.id, id));
}

/** Returns an archived (or hidden) vacancy to the active list. */
export async function restoreVacancy(id: string) {
  const [v] = await db.select({ score: schema.vacancies.score }).from(schema.vacancies).where(eq(schema.vacancies.id, id));
  if (!v) return;
  await db.update(schema.vacancies).set({ status: v.score === null ? "new" : "scored", archivedAt: null, archiveReason: null }).where(eq(schema.vacancies.id, id));
}
