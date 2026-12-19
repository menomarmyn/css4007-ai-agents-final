import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import { eq } from "drizzle-orm";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://jobagent:jobagent@localhost:5432/jobagent_test";
process.env.DATABASE_URL = TEST_DB;
process.env.APP_SECRET ??= "y".repeat(40);
delete process.env.ANTHROPIC_API_KEY;

const { db, schema, getPool } = await import("@/db");
const { upsertVacancy, scoreVacancy, importManual } = await import("@/core/pipeline");
const { setStatus, submitApplication, createApplication } = await import("@/core/applications");
const { getBoss } = await import("@/core/queue");
const { withRunLock } = await import("@/core/agent-run");

beforeAll(async () => {
  execSync("npx tsx scripts/migrate.mts", { env: { ...process.env, DATABASE_URL: TEST_DB }, stdio: "ignore" });
  const pool = getPool();
  await pool.query("truncate vacancies, vacancy_sources, applications, application_events, notifications, reminders, activity_log, search_runs cascade");
  await pool.query(`update profile set skills = '{Python,SQL,Airflow}', desired_titles = '{"Data Analyst"}', cities = '{Алматы}', salary_min = null where id = 1`);
  await pool.query(`update settings set auto_queue_min_score = 60, ai_enabled = false where id = 1`);
});
afterAll(async () => {
  const boss = await getBoss(); await boss.stop({ graceful: false } as never).catch(() => undefined);
  await getPool().end();
});

const base = { title: "Data Analyst", company: "ТОО Ромашка", description: "Python, SQL, Airflow", location: "Алматы", workFormat: "office" as const };

describe("dedup", () => {
  it("same source+id is not duplicated; cross-source same job is merged with both links", async () => {
    const a = await upsertVacancy({ ...base, source: "hh", externalId: "100", url: "https://hh.kz/vacancy/100?from=x" });
    const again = await upsertVacancy({ ...base, source: "hh", externalId: "100", url: "https://hh.kz/vacancy/100" });
    const other = await upsertVacancy({ ...base, company: "Romashka LLP".replace("Romashka", "Ромашка"), source: "linkedin", externalId: "999", url: "https://www.linkedin.com/jobs/view/999/" });
    expect(a.status).toBe("created");
    expect(again).toEqual({ id: a.id, status: "seen" });
    expect(other).toEqual({ id: a.id, status: "merged" });
    const links = await db.select().from(schema.vacancySources).where(eq(schema.vacancySources.vacancyId, a.id));
    expect(links.map((l) => l.source).sort()).toEqual(["hh", "linkedin"]);
    expect(links.find((l) => l.source === "hh")?.url).toBe("https://hh.kz/vacancy/100");
  });

  it("enriches a short email-alert record with a longer description from another source", async () => {
    const e = await upsertVacancy({ title: "BI Analyst", company: "Halyk", description: "Найдено в письме-подписке.", source: "linkedin", externalId: "555", url: "https://www.linkedin.com/jobs/view/555/" });
    await upsertVacancy({ title: "BI Analyst", company: "Halyk", description: "Полное описание вакансии ".repeat(10), source: "greenhouse", externalId: "halyk:1", url: "https://boards.greenhouse.io/halyk/jobs/1" });
    const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, e.id));
    expect(v.description).toMatch(/^Полное описание/);
  });
});

describe("scoring → approval queue → honest submission", () => {
  it("high heuristic score creates exactly one application; unsupported source → manual_required, never 'submitted'", async () => {
    const r = await upsertVacancy({ ...base, title: "Data Analyst Python", company: "Acme", source: "hh", externalId: "200", url: "https://hh.kz/vacancy/200" });
    const s = await scoreVacancy(r.id);
    expect(s!.score).toBeGreaterThanOrEqual(60);
    await scoreVacancy(r.id);
    const apps = await db.select().from(schema.applications).where(eq(schema.applications.vacancyId, r.id));
    expect(apps).toHaveLength(1);
    const res = await submitApplication(apps[0].id, "user");
    expect(res.status).toBe("manual_required");
    const [after] = await db.select().from(schema.applications).where(eq(schema.applications.id, apps[0].id));
    expect(after.status).toBe("manual_required");
    expect(after.submittedAt).toBeNull();
  });

  it("agent cannot set 'submitted' without confirmation; user confirmation creates a follow-up reminder", async () => {
    const r = await upsertVacancy({ ...base, title: "Analyst X", company: "Beta", source: "hh", externalId: "300", url: "https://hh.kz/vacancy/300" });
    const { app } = await createApplication(r.id);
    await expect(setStatus(app.id, "submitted", { actor: "agent" })).rejects.toThrow();
    await setStatus(app.id, "submitted", { actor: "user", note: "Отправил вручную" });
    const rem = await db.select().from(schema.reminders).where(eq(schema.reminders.applicationId, app.id));
    expect(rem[0].kind).toBe("check_status");
  });

  it("manual import of a LinkedIn link recognizes the job id", async () => {
    const r = await importManual({ url: "https://www.linkedin.com/jobs/view/senior-data-analyst-at-kaspi-4011122233?trk=abc", title: "Senior Data Analyst", company: "Kaspi", description: "SQL, Python" });
    const [link] = await db.select().from(schema.vacancySources).where(eq(schema.vacancySources.vacancyId, r.id));
    expect(link).toMatchObject({ source: "linkedin", externalId: "4011122233" });
  });
});

describe("run lock (works through connection poolers)", () => {
  it("allows only one run at a time and releases afterwards", async () => {
    let inner: { ran: boolean } | null = null;
    const outer = await withRunLock("test", 60, async () => { inner = await withRunLock("test", 60, async () => 1); return 2; });
    expect(outer).toEqual({ ran: true, value: 2 });
    expect(inner).toEqual({ ran: false });
    expect(await withRunLock("test", 60, async () => 3)).toEqual({ ran: true, value: 3 });
  });
  it("takes over an expired lock (a crashed run does not block forever)", async () => {
    await getPool().query("insert into run_lock (name, until) values ('stale', now() - interval '1 minute') on conflict (name) do update set until = excluded.until");
    expect(await withRunLock("stale", 60, async () => "ok")).toEqual({ ran: true, value: "ok" });
  });
});

const { extQueue, extReport, hashExtToken, extAuthorized } = await import("@/core/ext");
const { updateSettings } = await import("@/core/state");

describe("browser extension queue (server rules)", () => {
  async function approvedApp(ext: string, source = "hh") {
    const v = await upsertVacancy({ ...base, title: `PM ${ext}`, source, externalId: ext, url: source === "hh" ? `https://hh.kz/vacancy/${ext}` : `https://www.linkedin.com/jobs/view/${ext}/` });
    const { app } = await createApplication(v.id);
    await setStatus(app.id, "manual_required", { actor: "user", note: "approved" });
    return app.id;
  }

  it("hands out only approved hh/LinkedIn applications, respects pause and the daily limit", async () => {
    await getPool().query("truncate applications, application_events cascade");
    await updateSettings({ agentPaused: false, dailyApplyLimit: 1 });
    const a = await approvedApp("7001");
    const { app: { id: waiting } } = await createApplication((await upsertVacancy({ ...base, title: "Not approved", source: "hh", externalId: "7002", url: "https://hh.kz/vacancy/7002" })).id);
    const q = await extQueue();
    expect(q.jobs.map((j) => j.id)).toEqual([a]);
    expect(q.jobs.map((j) => j.id)).not.toContain(waiting);
    expect(q.jobs[0]).toMatchObject({ source: "hh", url: "https://hh.kz/vacancy/7001" });

    await updateSettings({ agentPaused: true });
    expect((await extQueue()).jobs).toEqual([]);
    await updateSettings({ agentPaused: false });

    await extReport(a, "submitted", "hh");
    const [row] = await db.select().from(schema.applications).where(eq(schema.applications.id, a));
    expect(row.status).toBe("submitted");
    expect(row.submissionRef).toMatch(/^ext:hh:/);
    await approvedApp("7003");
    const after = await extQueue();
    expect(after.limitLeft).toBe(0); // limit 1 reached today
    expect(after.jobs).toEqual([]);
    await updateSettings({ dailyApplyLimit: 10 });
  });

  it("needs_manual stops further tries; failed is retried once, then becomes manual", async () => {
    await getPool().query("truncate applications, application_events cascade");
    const m = await approvedApp("7101");
    const f = await approvedApp("7102", "linkedin");
    await extReport(m, "needs_manual", "hh", "тест работодателя");
    await extReport(f, "failed", "linkedin");
    expect((await extQueue()).jobs.map((j) => j.id)).toEqual([f]);
    await extReport(f, "failed", "linkedin");
    expect((await extQueue()).jobs).toEqual([]);
  });

  it("auto mode hands out unapproved product vacancies with a letter, product roles first, and the server cooldown", async () => {
    await getPool().query("truncate applications, application_events cascade");
    await getPool().query(`update profile set desired_titles = '{"Product Manager"}' where id = 1`);
    await updateSettings({ applyMode: "auto", autoApplyMinScore: 0, extOnlyDesiredTitles: true, extMinDelayMin: 3, extMaxDelayMin: 7, dailyApplyLimit: 10, agentPaused: false });
    const mk = async (ext: string, title: string) => {
      const v = await upsertVacancy({ ...base, title, source: "hh", externalId: ext, url: `https://hh.kz/vacancy/${ext}` });
      const { app } = await createApplication(v.id);
      await db.update(schema.applications).set({ coverLetter: "Здравствуйте!" }).where(eq(schema.applications.id, app.id));
      return app.id;
    };
    const pm = await mk("7201", "Product Manager");
    await mk("7202", "Менеджер по продажам");
    const q = await extQueue();
    expect(q.jobs.map((j) => j.id)).toEqual([pm]);
    expect(q.cooldown).toEqual({ minSec: 180, maxSec: 420 });
    await updateSettings({ applyMode: "manual" });
    expect((await extQueue()).jobs).toEqual([]);
    await updateSettings({ applyMode: "confirm" });
  });

  it("accepts only the current key", async () => {
    await updateSettings({ extTokenHash: hashExtToken("hl_secret") });
    const s = (await db.select().from(schema.settings))[0];
    expect(extAuthorized("Bearer hl_secret", s.extTokenHash)).toBe(true);
    expect(extAuthorized("Bearer hl_wrong", s.extTokenHash)).toBe(false);
    expect(extAuthorized(null, s.extTokenHash)).toBe(false);
  });
});
