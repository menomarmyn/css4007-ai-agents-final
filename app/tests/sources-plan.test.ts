/**
 * New job sources (remote boards, Careerjet), the language and remote-geography filters, and the
 * profile-based choice of sources. Network calls are replaced by a fake fetch with recorded responses.
 */
import { describe, expect, it } from "vitest";
import { himalayasAdapter, remoteOkAdapter, jobicyAdapter, wwrAdapter, workingNomadsAdapter, arbeitnowAdapter, parseWwrRss } from "@/sources/remote-boards";
import { careerjetAdapter } from "@/sources/careerjet";
import { remoteAllowed, userCountryCodes } from "@/core/geo";
import { postingLanguage, requiredLanguages, languageFit, userLanguages } from "@/core/language";
import { planSources, remoteFit } from "@/core/source-plan";
import type { SearchContext } from "@/sources/types";

function ctx(responses: Record<string, unknown>, query: Partial<SearchContext["query"]> = {}, extra: Partial<SearchContext> = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchFake = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const key = Object.keys(responses).find((k) => url.includes(k));
    const body = key ? responses[key] : null;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: key ? 200 : 404 });
  }) as unknown as typeof fetch;
  const c: SearchContext = { query: { keywords: ["Product Manager"], cities: ["Алматы"], countries: [], workFormats: ["remote"], ...query }, config: {}, secret: {}, state: {}, setState: async () => {}, fetch: fetchFake, ...extra };
  return { c, calls };
}

describe("remote boards", () => {
  it("Himalayas: searches by title for jobs open to the user's country, monthly salary", async () => {
    const { c, calls } = ctx({ "himalayas.app": { jobs: [{ title: "Associate Product Manager", companyName: "Product People", guid: "https://himalayas.app/companies/pp/jobs/1", applicationLink: "https://himalayas.app/companies/pp/jobs/1?utm_source=api", minSalary: 24000, maxSalary: 48000, salaryPeriod: "annual", currency: "EUR", locationRestrictions: ["Kazakhstan", "Germany"], pubDate: 1796577497, description: "<p>Own the roadmap</p>" }] } });
    const [v] = await himalayasAdapter.search!(c);
    expect(calls[0].url).toContain("country=KZ");
    expect(calls[0].url).toContain("q=Product+Manager");
    expect(v).toMatchObject({ source: "himalayas", workFormat: "remote", salaryFrom: 2000, salaryTo: 4000, currency: "EUR", description: "Own the roadmap" });
  });

  it("Remote OK: skips the legal-notice element; Working Nomads and Arbeitnow map their fields (Arbeitnow: remote only)", async () => {
    const ok = ctx({ "remoteok.com": [{ legal: "API terms" }, { id: 7, slug: "pm-7", position: "Product Manager", company: "Acme", tags: ["product"], location: "Worldwide", url: "https://remoteok.com/remote-jobs/pm-7", date: "2026-12-18T10:00:00Z" }] });
    expect((await remoteOkAdapter.search!(ok.c)).map((v) => v.title)).toEqual(["Product Manager"]);
    const wn = ctx({ workingnomads: [{ url: "https://www.workingnomads.com/job/go/2104337/", title: "Payments Operations Specialist", company_name: "YNAB", tags: "fintech", location: "Anywhere in PT, MT, CT, ET in the United States", pub_date: "2026-12-17T04:16:56-05:00" }] });
    expect((await workingNomadsAdapter.search!(wn.c))[0]).toMatchObject({ company: "YNAB", workFormat: "remote" });
    const an = ctx({ arbeitnow: { data: [{ slug: "a", company_name: "X", title: "PM", remote: false, url: "https://www.arbeitnow.com/jobs/a" }, { slug: "b", company_name: "Y", title: "Remote PM", remote: true, url: "https://www.arbeitnow.com/jobs/b", created_at: 1797684916 }] } });
    expect((await arbeitnowAdapter.search!(an.c)).map((v) => v.externalId)).toEqual(["b"]);
  });

  it("Jobicy: one call per keyword with a tag", async () => {
    const { c, calls } = ctx({ "jobicy.com": { jobs: [{ id: 1, url: "https://jobicy.com/jobs/1", jobTitle: "Product Manager &amp; Owner", companyName: "Co", jobGeo: "Anywhere", pubDate: "2026-12-18 10:00:00" }] } }, { keywords: ["Product Manager", "BA"] });
    const res = await jobicyAdapter.search!(c);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain("tag=Product+Manager");
    expect(calls[1].url).not.toContain("tag="); // "BA" is shorter than Jobicy's 3-character minimum
    expect(res[0].title).toBe("Product Manager & Owner");
  });

  it("We Work Remotely RSS: splits 'Company: Title', strips UTM, keeps the region", async () => {
    const xml = `<rss><channel><item><title>Grouse Software Labs Inc: Part Time: Growth &amp; Marketing Manager</title><region>Anywhere in the World</region><country></country>
      <skills>AdWords, Product Marketing</skills><category>Sales and Marketing</category><type>Contract</type><description>&lt;p&gt;Grow us&lt;/p&gt;</description>
      <pubDate>Sat, 19 Dec 2026 01:17:40 +0000</pubDate><guid>https://weworkremotely.com/remote-jobs/grouse-4</guid>
      <link>https://weworkremotely.com/remote-jobs/grouse-4?utm_source=rss&amp;utm_medium=feed</link></item></channel></rss>`;
    const [v] = parseWwrRss(xml);
    expect(v).toMatchObject({ company: "Grouse Software Labs Inc", title: "Part Time: Growth & Marketing Manager", url: "https://weworkremotely.com/remote-jobs/grouse-4", location: "Anywhere in the World", requirements: "AdWords, Product Marketing" });
    const { c } = ctx({ "weworkremotely.com": xml });
    expect(await wwrAdapter.search!(c)).toHaveLength(1);
  });

  it("Careerjet: basic auth with the key, locale and city from the profile, salary per month", async () => {
    const { c, calls } = ctx({ "careerjet.net": { type: "JOBS", jobs: [{ title: "Бизнес-аналитик", company: "Halyk", locations: "Алматы", salary_min: 6000000, salary_max: 9600000, salary_type: "Y", salary_currency_code: "KZT", url: "https://www.careerjet.kz/jobad/1" }] } }, { keywords: ["Бизнес-аналитик"] }, { secret: { apiKey: "k1" }, config: { locale: "ru_KZ" } });
    const [v] = await careerjetAdapter.search!(c);
    expect(calls[0].url).toContain("locale_code=ru_KZ");
    expect(calls[0].url).toContain("location=%D0%90%D0%BB%D0%BC%D0%B0%D1%82%D1%8B");
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("k1:").toString("base64")}`);
    expect(v).toMatchObject({ salaryFrom: 500000, salaryTo: 800000, currency: "KZT" });
    expect(careerjetAdapter.checkConfig({}, {})).toMatch(/ключ/);
  });
});

describe("remote geography", () => {
  const kz = userCountryCodes({ countries: [], cities: ["Алматы"] });
  it("maps cities and country names to codes", () => {
    expect(kz).toEqual(["KZ"]);
    expect(userCountryCodes({ countries: ["Kazakhstan", "Узбекистан"], cities: [] })).toEqual(["KZ", "UZ"]);
  });
  it("keeps worldwide and regional jobs that include Kazakhstan, drops jobs limited elsewhere", () => {
    for (const ok of ["Worldwide", "Anywhere in the World", "EMEA", "Kazakhstan, Germany", "Central Asia", "", "Remote"]) expect(remoteAllowed(ok, kz), ok).toBe(true);
    for (const no of ["USA only", "Anywhere in PT, MT, CT, ET in the United States", "Europe", "Anywhere in LATAM", "UK"]) expect(remoteAllowed(no, kz), no).toBe(false);
    expect(remoteAllowed("USA only", [])).toBe(true); // user location unknown → no filtering
  });
});

describe("languages", () => {
  it("detects the language a posting is written in", () => {
    expect(postingLanguage("Ищем продакт-менеджера в команду платежей. Опыт работы от двух лет, знание SQL и аналитики.")).toBe("ru");
    expect(postingLanguage("Біз өнім менеджерін іздейміз. Төлем жүйелері командасына қосылыңыз, тәжірибе екі жылдан бастап қажет.")).toBe("kk");
    expect(postingLanguage("We are looking for a product manager with experience in payments and the ability to work with our team.")).toBe("en");
    expect(postingLanguage("Wir suchen einen Produktmanager mit Erfahrung im Zahlungsverkehr für unser Team in Berlin und die Zukunft.")).toBe("de");
    expect(postingLanguage("PM")).toBeNull();
  });
  it("finds explicit language requirements in English and Russian", () => {
    expect([...requiredLanguages("Requirements: fluent German, good English")]).toEqual(["de"]);
    expect([...requiredLanguages("German (C1) is required")]).toEqual(["de"]);
    expect([...requiredLanguages("Требования: свободный английский, знание казахского языка")].sort()).toEqual(["en", "kk"]);
    expect([...requiredLanguages("Знание казахского языка будет плюсом. Fluent German is a plus.")]).toEqual([]);
  });
  it("A1/A2 or 'базовый' levels do not count as speaking the language", () => {
    expect([...userLanguages([{ name: "Русский", level: "родной" }, { name: "English", level: "C1" }, { name: "Казахский", level: "A2" }])].sort()).toEqual(["en", "ru"]);
  });
  it("filters postings the user cannot work in; no languages in the profile → no filtering", () => {
    const ruEn = new Set(["ru", "en"]);
    expect(languageFit({ title: "Product Manager", description: "Wir suchen einen Produktmanager mit Erfahrung im Zahlungsverkehr für unser Team in Berlin und die Zukunft." }, ruEn).ok).toBe(false);
    expect(languageFit({ title: "Менеджер", description: "Ищем менеджера проектов, обязательно свободный казахский язык и опыт от года." }, ruEn)).toMatchObject({ ok: false, reason: expect.stringContaining("kk") });
    expect(languageFit({ title: "PM", description: "We are looking for a product manager to join our team and work with you on the roadmap." }, ruEn).ok).toBe(true);
    expect(languageFit({ title: "PM", description: "Wir suchen einen Produktmanager mit Erfahrung für unser Team und die Zukunft der Firma." }, new Set()).ok).toBe(true);
  });
});

describe("choosing sources from the profile", () => {
  const base = { desiredTitles: ["Product Manager"], skills: ["SQL", "Jira"], workFormats: ["remote", "hybrid"], languages: [{ name: "Русский" }, { name: "English", level: "C1" }], cities: ["Алматы"], countries: [] };
  const auto = (p: typeof base) => planSources(p).filter((x) => x.auto).map((x) => x.key).sort();

  it("remote-friendly role + remote wanted + English → remote boards run automatically; KZ sources recommended", () => {
    expect(auto(base)).toEqual(["himalayas", "jobicy", "remoteok", "remotive", "weworkremotely", "workingnomads"]);
    const plan = planSources(base);
    expect(plan.find((p) => p.key === "hh")).toMatchObject({ recommended: true, auto: false });
    expect(plan.find((p) => p.key === "arbeitnow")?.auto).toBe(false);
  });
  it("no remote format, an on-site job, or no English → no remote boards", () => {
    expect(auto({ ...base, workFormats: ["office"] })).toEqual([]);
    expect(remoteFit({ ...base, desiredTitles: ["Водитель", "Курьер"] }).friendly).toBe(false);
    expect(auto({ ...base, desiredTitles: ["Водитель"] })).toEqual([]);
    expect(auto({ ...base, languages: [{ name: "Русский" }, { name: "English", level: "A2" }] })).toEqual([]);
  });
  it("German in the profile adds Arbeitnow", () => {
    expect(auto({ ...base, languages: [...base.languages, { name: "Deutsch", level: "B2" }] })).toContain("arbeitnow");
  });
});
