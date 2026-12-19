/** Archive rules: pure decision function, no database needed. */
import { describe, expect, it } from "vitest";
import { archiveReasonFor, FULL_LIST_SOURCES, type ArchiveInput } from "@/core/archive";
import { executeTool, type AgentData } from "@/agent/tools";

const DAY = 86_400_000;
const now = new Date("2026-12-12T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * DAY);

const vac = (over: Partial<ArchiveInput> = {}): ArchiveInput => ({
  status: "scored", publishedAt: ago(5), discoveredAt: ago(5), links: [{ source: "hh", lastSeenAt: ago(1) }], applicationStatus: null, ...over,
});

describe("archive rules", () => {
  it("full-list sources are the company career sites and Remotive", () => {
    expect([...FULL_LIST_SOURCES].sort()).toEqual(["ashby", "greenhouse", "lever", "remotive"]);
    // recent-slice feeds (Remote OK, WWR, Working Nomads, Arbeitnow) must not archive a job just because it scrolled out
    for (const k of ["remoteok", "weworkremotely", "workingnomads", "arbeitnow"]) expect(FULL_LIST_SOURCES.has(k)).toBe(false);
  });

  it("keeps a fresh vacancy that is still listed", () => {
    expect(archiveReasonFor(vac(), { hh: ago(0) }, now)).toBeNull();
  });

  it("archives a vacancy published more than 28 days ago; exactly 28 days is still active", () => {
    expect(archiveReasonFor(vac({ publishedAt: ago(29) }), {}, now)).toBe("expired");
    expect(archiveReasonFor(vac({ publishedAt: ago(28) }), {}, now)).toBeNull();
  });

  it("uses the discovery date when the publication date is unknown", () => {
    expect(archiveReasonFor(vac({ publishedAt: null, discoveredAt: ago(40) }), {}, now)).toBe("expired");
  });

  it("archives a vacancy that a full-list source stopped listing for more than 2 days", () => {
    const v = vac({ links: [{ source: "greenhouse", lastSeenAt: ago(5) }] });
    expect(archiveReasonFor(v, { greenhouse: ago(0) }, now)).toBe("removed");
    // the source has not searched successfully since it last saw the vacancy → no evidence
    expect(archiveReasonFor(v, { greenhouse: ago(5) }, now)).toBeNull();
    expect(archiveReasonFor(v, {}, now)).toBeNull();
  });

  it("does not treat a missing hh / e-mail vacancy as removed (those sources return only part of the market)", () => {
    expect(archiveReasonFor(vac({ links: [{ source: "hh", lastSeenAt: ago(10) }] }), { hh: ago(0) }, now)).toBeNull();
    expect(archiveReasonFor(vac({ links: [{ source: "email", lastSeenAt: ago(10) }] }), { email: ago(0) }, now)).toBeNull();
  });

  it("needs ALL sources to have dropped the vacancy", () => {
    const v = vac({ links: [{ source: "lever", lastSeenAt: ago(6) }, { source: "remotive", lastSeenAt: ago(0) }] });
    expect(archiveReasonFor(v, { lever: ago(0), remotive: ago(0) }, now)).toBeNull();
  });

  it("never auto-archives a vacancy with an application in progress, but does after a rejection", () => {
    const old = vac({ publishedAt: ago(60) });
    expect(archiveReasonFor({ ...old, applicationStatus: "interview" }, {}, now)).toBeNull();
    expect(archiveReasonFor({ ...old, applicationStatus: "awaiting_approval" }, {}, now)).toBeNull();
    expect(archiveReasonFor({ ...old, applicationStatus: "rejected" }, {}, now)).toBe("expired");
  });

  it("leaves hidden and already archived vacancies alone", () => {
    expect(archiveReasonFor(vac({ status: "dismissed", publishedAt: ago(60) }), {}, now)).toBeNull();
    expect(archiveReasonFor(vac({ status: "archived", publishedAt: ago(60) }), {}, now)).toBeNull();
  });
});

describe("chat agent and the archive", () => {
  it("search_vacancies passes archived=true to the data layer and validates its type", async () => {
    const seen: unknown[] = [];
    const data: AgentData = {
      searchVacancies: async (f) => { seen.push(f); return []; },
      getVacancy: async () => null,
      trackerSummary: async () => ({ total: 0, byStatus: {}, recent: [] }),
    };
    expect(await executeTool("search_vacancies", JSON.stringify({ archived: true }), data)).toMatchObject({ ok: true });
    expect(seen[0]).toMatchObject({ archived: true, limit: 10 });
    expect(await executeTool("search_vacancies", JSON.stringify({ archived: "yes" }), data)).toMatchObject({ ok: false, kind: "invalid_arguments" });
  });
});
