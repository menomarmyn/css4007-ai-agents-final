import { describe, expect, it, beforeAll } from "vitest";
import { fingerprint, normalizeCompany, normalizeTitle, normalizeUrl } from "@/core/normalize";
import { heuristicScore, yearsOfExperience } from "@/core/scoring";
import { matchesKeywords } from "@/core/pipeline";
import { extractJobsFromEmail, matchJobLink } from "@/sources/email-alerts";
import { mapHHItem } from "@/sources/hh";
import { mapGreenhouse, mapLever, mapAshby } from "@/sources/ats";
import { mapRemotive, mapJooble } from "@/sources/boards";
import { linkedinSearchUrls } from "@/sources/linkedin";
import { cleanDatabaseUrl } from "@/lib/dburl";
import { decrypt, encrypt, hashPassword, redact, verifyPassword } from "@/lib/crypto";

beforeAll(() => { process.env.APP_SECRET ??= "x".repeat(40); });

describe("normalize & fingerprint", () => {
  it("strips legal forms and punctuation from company", () => {
    expect(normalizeCompany('ТОО "Kaspi.kz"')).toBe("kaspi kz");
    expect(normalizeCompany("Kaspi.kz")).toBe("kaspi kz");
  });
  it("same job from different sources has same fingerprint", () => {
    const a = fingerprint({ title: "Senior Python Developer (m/f/d)", company: "Acme Inc.", source: "lever", externalId: "1" });
    const b = fingerprint({ title: "Sr. Python developer", company: "ACME", source: "hh", externalId: "2" });
    expect(a).toBe(b);
  });
  it("without company falls back to source identity (no unsafe merges)", () => {
    const a = fingerprint({ title: "Аналитик", company: "", source: "hh", externalId: "1" });
    const b = fingerprint({ title: "Аналитик", company: "", source: "hh", externalId: "2" });
    expect(a).not.toBe(b);
  });
  it("normalizes tracking params in URLs", () => {
    expect(normalizeUrl("https://www.hh.kz/vacancy/123?utm_source=x&from=mail#top")).toBe("https://hh.kz/vacancy/123");
    expect(normalizeTitle("Ведущий  аналитик/BI")).toBe("ведущий аналитик bi");
  });
});

const profile = {
  skills: ["Python", "SQL", "Pandas", "Airflow", "Power BI"], desiredTitles: ["Data Analyst", "Аналитик данных"],
  languages: [{ name: "English", level: "B2" }], experience: [{ start: "2021-01", end: "present" }],
  salaryMin: 700000, currency: "KZT", cities: ["Алматы"], countries: ["Казахстан"], workFormats: ["remote", "hybrid"],
  excludedCompanies: ["BadCorp"], excludedKeywords: ["продажи по телефону"],
};
const vac = (o: Partial<Parameters<typeof heuristicScore>[1]> = {}) => ({
  title: "Data Analyst", company: "Good LLP", description: "Python, SQL, Airflow, Power BI. English B1.", requirements: "",
  location: "Алматы", workFormat: "hybrid", salaryFrom: 800000, salaryTo: 1000000, currency: "KZT", ...o,
});

describe("heuristic scoring", () => {
  it("high score for a matching vacancy", () => {
    const r = heuristicScore(profile, vac());
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.details.matched).toContain("python");
  });
  it("low salary is critical and caps the score", () => {
    const r = heuristicScore(profile, vac({ salaryFrom: 300000, salaryTo: 400000 }));
    expect(r.details.critical.join(" ")).toMatch(/ниже минимума/);
    expect(r.score).toBeLessThanOrEqual(55);
  });
  it("excluded company gets ≤5", () => {
    expect(heuristicScore(profile, vac({ company: "BadCorp LLC" })).score).toBeLessThanOrEqual(5);
  });
  it("detects missing skills and seniority risk", () => {
    const r = heuristicScore(profile, vac({ title: "Lead Data Analyst", description: "Kubernetes, Spark, опыт от 7 лет" }));
    expect(r.details.missing).toEqual(expect.arrayContaining(["kubernetes", "spark"]));
    expect(r.details.critical.join(" ")).toMatch(/от 7 лет/);
  });
  it("understands Russian seniority and language words", () => {
    const r = heuristicScore({ ...profile, languages: [], experience: [{ start: "2025-01", end: "present" }] }, vac({ title: "Ведущий аналитик данных", description: "Английский язык upper-intermediate" }));
    expect(r.details.risks.join(" ")).toMatch(/senior/);
    expect(r.details.missing).toContain("английский язык");
  });
  it("computes experience years", () => {
    expect(yearsOfExperience([{ start: "2020-01", end: "2022-01" }])).toBeCloseTo(2, 0);
  });
});

describe("keyword prefilter for company boards", () => {
  it("matches titles", () => {
    expect(matchesKeywords("Senior Data Analyst, Payments", ["Data Analyst"])).toBe(true);
    expect(matchesKeywords("Backend Engineer", ["Data Analyst"])).toBe(false);
    expect(matchesKeywords("Аналитик данных (BI)", ["аналитик данных"])).toBe(true);
  });
});

describe("email alerts parsing", () => {
  it("recognizes hh and linkedin links incl. tracking redirects", () => {
    expect(matchJobLink("https://hh.kz/vacancy/98765432?from=letter")).toMatchObject({ source: "hh", id: "98765432", url: "https://hh.kz/vacancy/98765432" });
    expect(matchJobLink("https://click.mail.hh.ru/r?url=https%3A%2F%2Falmaty.hh.kz%2Fvacancy%2F111222333%3Futm%3D1")).toMatchObject({ source: "hh", id: "111222333", url: "https://hh.kz/vacancy/111222333" });
    expect(matchJobLink("https://www.linkedin.com/comm/jobs/view/3912345678/?trackingId=abc")).toMatchObject({ source: "linkedin", id: "3912345678" });
  });
  it("extracts title/company from a LinkedIn alert (text)", () => {
    const text = `Your job alert for data analyst\n\nData Analyst\nKaspi.kz\nAlmaty, Kazakhstan\nView job: https://www.linkedin.com/comm/jobs/view/3912345678/?trackingId=x\n\nBI Analyst\nHalyk Bank\nAstana\nView job: https://www.linkedin.com/comm/jobs/view/3999999999/\n`;
    const r = extractJobsFromEmail({ subject: "data analyst", text });
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ source: "linkedin", externalId: "3912345678", title: "Data Analyst", company: "Kaspi.kz", location: "Almaty, Kazakhstan" });
  });
  it("extracts titles from hh html anchors and skips generic link texts", () => {
    const html = `<a href="https://hh.kz/vacancy/123456?from=mail">Аналитик данных</a> <a href="https://hh.kz/vacancy/123456">Откликнуться</a><p>ТОО Ромашка</p><a href="https://hh.kz/search">все</a>`;
    const r = extractJobsFromEmail({ html });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ source: "hh", externalId: "123456", title: "Аналитик данных" });
  });
});

describe("adapter mapping (documented response shapes)", () => {
  it("hh item", () => {
    const v = mapHHItem({ id: "1", name: "Аналитик", alternate_url: "https://hh.kz/vacancy/1", employer: { name: "Ромашка" },
      salary: { from: 500000, to: null, currency: "KZT" }, area: { name: "Алматы" }, work_format: [{ id: "REMOTE" }],
      snippet: { requirement: "Знание <highlighttext>SQL</highlighttext>", responsibility: "Отчёты" }, published_at: "2026-10-01T10:00:00+0500" });
    expect(v).toMatchObject({ source: "hh", externalId: "1", company: "Ромашка", salaryFrom: 500000, workFormat: "remote", requirements: "Знание SQL" });
    expect(v.publishedAt?.toISOString()).toBe("2026-10-01T05:00:00.000Z");
  });
  it("greenhouse decodes entity-encoded content", () => {
    const v = mapGreenhouse({ id: 5, title: "Data Analyst", absolute_url: "https://x/5", location: { name: "Remote - EMEA" }, content: "&lt;p&gt;Use SQL &amp;amp; Python&lt;/p&gt;" }, "gitlab");
    expect(v.description).toBe("Use SQL & Python");
    expect(v).toMatchObject({ externalId: "gitlab:5", company: "Gitlab", workFormat: "remote" });
  });
  it("lever / ashby / remotive / jooble", () => {
    expect(mapLever({ id: "a", text: "Analyst", hostedUrl: "https://jobs.lever.co/x/a", workplaceType: "hybrid", categories: { location: "Berlin" }, salaryRange: { min: 1, max: 2, currency: "EUR" } }, "x"))
      .toMatchObject({ workFormat: "hybrid", salaryFrom: 1, currency: "EUR", externalId: "x:a" });
    expect(mapAshby({ title: "PM", jobUrl: "https://jobs.ashbyhq.com/r/1", workplaceType: "Remote" }, "r")).toMatchObject({ workFormat: "remote", externalId: "r:https://jobs.ashbyhq.com/r/1" });
    expect(mapRemotive({ id: 9, url: "https://remotive.com/9", title: "Dev", company_name: "C", description: "<b>Hi</b>" })).toMatchObject({ description: "Hi", workFormat: "remote" });
    expect(mapJooble({ title: "<b>Analyst</b>", link: "https://jooble.org/desc/1", location: "Almaty", company: "Co" })).toMatchObject({ title: "Analyst", externalId: "https://jooble.org/desc/1" });
  });
  it("linkedin search urls", () => {
    const u = linkedinSearchUrls({ keywords: ["Data Analyst"], cities: ["Almaty"], countries: [], workFormats: ["remote"] });
    expect(u[0].url).toContain("keywords=Data+Analyst");
    expect(u[0].url).toContain("f_WT=2");
  });
});

describe("security helpers", () => {
  it("encrypts and decrypts", () => {
    const c = encrypt("secret-token");
    expect(c).not.toContain("secret-token");
    expect(decrypt(c)).toBe("secret-token");
  });
  it("hashes and verifies passwords", () => {
    const h = hashPassword("correct horse battery");
    expect(h).not.toContain("$");
    expect(verifyPassword("correct horse battery", h)).toBe(true);
    expect(verifyPassword("wrong", h)).toBe(false);
  });
  it("redacts secrets", () => {
    expect(redact("Authorization: Bearer abc.def")).not.toContain("abc.def");
    expect(redact('{"access_token":"xyz"}')).not.toContain("xyz");
    expect(redact("https://jooble.org/api/1234-abcd")).not.toContain("1234-abcd");
  });
});

describe("database url cleanup", () => {
  it("accepts pasted variants", () => {
    const u = "postgresql://a:b@h-pooler.x.neon.tech/db?channel_binding=require&sslmode=require";
    const want = "postgresql://a:b@h-pooler.x.neon.tech/db?sslmode=require";
    expect(cleanDatabaseUrl(u)).toBe(want);
    expect(cleanDatabaseUrl(`DATABASE_URL="${u}"`)).toBe(want);
    expect(cleanDatabaseUrl(`# Recommended\nDATABASE_URL=${u}\n\nDATABASE_URL_UNPOOLED=postgresql://other`)).toBe(want);
  });
});

describe("OpenAI-compatible provider", () => {
  it("sends chat completion request and parses usage", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const { callOpenAiCompatible } = await import("@/core/ai");
    let sent: { url: string; body: Record<string, unknown>; auth: string } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      sent = { url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).Authorization };
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"score":70}' } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await callOpenAiCompatible("openai", { model: "gpt-6-luna", system: "s", user: "u JSON", maxTokens: 100, json: true }, fake);
    expect(r).toEqual({ text: '{"score":70}', inTok: 100, outTok: 20 });
    expect(sent!.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(sent!.auth).toBe("Bearer test-key");
    expect(sent!.body).toMatchObject({ model: "gpt-6-luna", response_format: { type: "json_object" }, max_completion_tokens: 300 });
    delete process.env.OPENAI_API_KEY;
  });
  it("maps a bad key to AiUnavailable (falls back to free mode)", async () => {
    const { callOpenAiCompatible, AiUnavailable } = await import("@/core/ai");
    const fake = (async () => new Response(JSON.stringify({ error: { message: "Incorrect API key" } }), { status: 401 })) as unknown as typeof fetch;
    await expect(callOpenAiCompatible("openrouter", { model: "m", system: "s", user: "u", maxTokens: 10, json: true }, fake)).rejects.toBeInstanceOf(AiUnavailable);
  });
});
