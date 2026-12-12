/**
 * AgentData over the real Job Agent database (PostgreSQL via Drizzle). Read-only queries only.
 */
import { and, desc, eq, gte, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { AgentData, SearchArgs, TrackerSummary, VacancyDetails, VacancySummary } from "./tools";

const V = schema.vacancies;
const A = schema.applications;

function salary(v: { salaryFrom: number | null; salaryTo: number | null; currency: string | null; salaryText: string | null }): string | null {
  const cur = v.currency ?? "";
  if (v.salaryFrom && v.salaryTo) return `${v.salaryFrom}–${v.salaryTo} ${cur}`.trim();
  if (v.salaryFrom) return `от ${v.salaryFrom} ${cur}`.trim();
  if (v.salaryTo) return `до ${v.salaryTo} ${cur}`.trim();
  return v.salaryText || null;
}

function summary(v: typeof V.$inferSelect, status: string | null): VacancySummary {
  return {
    id: v.id, title: v.title, company: v.company, score: v.score, location: v.location, workFormat: v.workFormat, salary: salary(v), applicationStatus: status,
    ...(v.status === "archived" ? { archiveReason: v.archiveReason } : {}),
  };
}

/** Escapes % and _ so a user query is matched literally inside ILIKE. */
const likeLiteral = (s: string) => `%${s.replace(/[\\%_]/g, (c) => "\\" + c)}%`;

export const dbAgentData: AgentData = {
  async searchVacancies(f: SearchArgs) {
    const where: SQL[] = [f.archived ? eq(V.status, "archived") : inArray(V.status, ["new", "analyzing", "scored"])];
    if (f.query) where.push(or(ilike(V.title, likeLiteral(f.query)), ilike(V.company, likeLiteral(f.query)))!);
    if (f.min_score !== undefined) where.push(gte(V.score, f.min_score));
    if (f.work_format) where.push(eq(V.workFormat, f.work_format));
    if (f.only_unapplied) where.push(isNull(A.id));
    const rows = await db
      .select({ v: V, status: A.status })
      .from(V)
      .leftJoin(A, eq(A.vacancyId, V.id))
      .where(and(...where))
      .orderBy(desc(sql`coalesce(${V.score}, -1)`), desc(V.discoveredAt))
      .limit(f.limit ?? 10);
    return rows.map((r) => summary(r.v, r.status));
  },

  async getVacancy(id: string): Promise<VacancyDetails | null> {
    const [row] = await db.select({ v: V, status: A.status }).from(V).leftJoin(A, eq(A.vacancyId, V.id)).where(eq(V.id, id));
    if (!row) return null;
    const links = await db.select().from(schema.vacancySources).where(eq(schema.vacancySources.vacancyId, id));
    const d = row.v.scoreDetails;
    return {
      ...summary(row.v, row.status),
      description: row.v.description.slice(0, 2500),
      requirements: row.v.requirements.slice(0, 1500),
      scoreSummary: d?.summary ?? null,
      matched: d?.matched ?? [],
      missing: d?.missing ?? [],
      risks: d?.risks ?? [],
      links: links.map((l) => ({ source: l.source, url: l.applyUrl ?? l.url })),
    };
  },

  async trackerSummary(status?: string): Promise<TrackerSummary> {
    const counts = await db.select({ status: A.status, n: sql<number>`count(*)::int` }).from(A).groupBy(A.status);
    const byStatus = Object.fromEntries(counts.map((c) => [c.status, Number(c.n)]));
    const recent = await db
      .select({ vacancyId: V.id, title: V.title, company: V.company, status: A.status, updatedAt: A.updatedAt })
      .from(A)
      .innerJoin(V, eq(V.id, A.vacancyId))
      .where(status ? eq(A.status, status as (typeof A.$inferSelect)["status"]) : undefined)
      .orderBy(desc(A.updatedAt))
      .limit(10);
    return {
      total: Object.values(byStatus).reduce((a, b) => a + b, 0),
      byStatus,
      recent: recent.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() })),
    };
  },
};
