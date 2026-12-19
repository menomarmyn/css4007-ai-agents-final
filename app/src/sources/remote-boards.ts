/**
 * Remote-work boards that publish a free public API or RSS feed for exactly this use.
 * Each one keeps the board as the source and links to the original posting (their terms ask for that).
 *
 * Geography: remote jobs are often limited to some countries ("US only"). remoteAllowed() keeps a job
 * only if it is open worldwide or to the user's region (see core/geo.ts).
 */
import type { RawVacancy, SourceAdapter, SearchContext } from "./types";
import { fetchJson, htmlToText, toDate, decodeEntities, USER_AGENT } from "./util";
import { SourceError } from "./types";
import { remoteAllowed, userCountryCodes } from "@/core/geo";

const noConfig: Pick<SourceAdapter, "configFields" | "secretFields" | "checkConfig"> = { configFields: [], secretFields: [], checkConfig: () => null };
const keywordsOf = (ctx: SearchContext, max = 4) => (ctx.query.keywords.length ? ctx.query.keywords : [""]).slice(0, max);

/* ---------------- Himalayas ---------------- */
type HimalayasJob = { title: string; excerpt?: string; companyName: string; employmentType?: string; minSalary?: number | null; maxSalary?: number | null; currency?: string | null; salaryPeriod?: string | null; locationRestrictions?: string[]; description?: string; pubDate?: number; applicationLink?: string; guid: string };
export function mapHimalayas(j: HimalayasJob): RawVacancy {
  const monthly = j.salaryPeriod === "annual" ? 12 : 1;
  return {
    source: "himalayas", externalId: j.guid, url: j.guid, applyUrl: j.applicationLink ?? j.guid, title: j.title, company: j.companyName,
    description: htmlToText(j.description || j.excerpt), location: j.locationRestrictions?.length ? j.locationRestrictions.slice(0, 8).join(", ") + (j.locationRestrictions.length > 8 ? "…" : "") : "Worldwide",
    workFormat: "remote", employmentType: j.employmentType ?? null,
    salaryFrom: j.minSalary ? Math.round(j.minSalary / monthly) : null, salaryTo: j.maxSalary ? Math.round(j.maxSalary / monthly) : null, currency: j.currency ?? null,
    publishedAt: j.pubDate ? new Date(j.pubDate * 1000) : null,
  };
}
export const himalayasAdapter: SourceAdapter = {
  key: "himalayas", name: "Himalayas — удалённая работа",
  description: "Бесплатный публичный API Himalayas. Ищет по должностям из профиля и сразу отбирает вакансии, открытые для вашей страны (или для всего мира).",
  docsUrl: "https://himalayas.app/api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отклик по ссылке applicationLink на сайте работодателя (через Himalayas).",
  minIntervalMinutes: 120, ...noConfig,
  async search(ctx) {
    const country = userCountryCodes(ctx.query)[0];
    const out: RawVacancy[] = [];
    for (const kw of keywordsOf(ctx)) {
      const p = new URLSearchParams({ q: kw, sort: "recent" });
      if (country) p.set("country", country); else p.set("worldwide", "true");
      const d = await fetchJson<{ jobs?: HimalayasJob[] }>(ctx.fetch, `https://himalayas.app/jobs/api/search?${p}`);
      out.push(...(d.jobs ?? []).map(mapHimalayas));
    }
    return out;
  },
};

/* ---------------- Remote OK ---------------- */
type RemoteOkJob = { id?: string | number; slug?: string; position?: string; company?: string; tags?: string[]; location?: string; salary_min?: number; salary_max?: number; date?: string; url?: string; apply_url?: string; description?: string };
export function mapRemoteOk(j: RemoteOkJob): RawVacancy {
  return {
    source: "remoteok", externalId: String(j.id), url: j.url || `https://remoteok.com/remote-jobs/${j.slug}`, applyUrl: j.apply_url || j.url, title: j.position ?? "", company: j.company ?? "",
    description: htmlToText(j.description), requirements: (j.tags ?? []).join(", "), location: j.location || "Worldwide", workFormat: "remote",
    salaryFrom: j.salary_min ? Math.round(j.salary_min / 12) : null, salaryTo: j.salary_max ? Math.round(j.salary_max / 12) : null, currency: j.salary_min || j.salary_max ? "USD" : null,
    publishedAt: toDate(j.date),
  };
}
export const remoteOkAdapter: SourceAdapter = {
  key: "remoteok", name: "Remote OK — удалённая работа",
  description: "Публичный JSON-фид Remote OK (без ключа). Условия: указывать Remote OK как источник со ссылкой на вакансию. Отдаёт всю ленту, агент оставляет подходящие по должности.",
  docsUrl: "https://remoteok.com/api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отклик по ссылке на Remote OK / сайте работодателя.",
  returnsAll: true, partialFeed: true, minIntervalMinutes: 240, ...noConfig,
  async search({ fetch }) {
    const d = await fetchJson<RemoteOkJob[]>(fetch, "https://remoteok.com/api");
    if (!Array.isArray(d)) throw new SourceError("Неожиданный ответ Remote OK", "permanent");
    return d.filter((j) => j && j.id && j.position).map(mapRemoteOk); // the first element is the legal notice
  },
};

/* ---------------- Jobicy ---------------- */
type JobicyJob = { id: number; url: string; jobTitle: string; companyName: string; jobIndustry?: string[] | string; jobType?: string[] | string; jobGeo?: string; jobExcerpt?: string; jobDescription?: string; pubDate?: string; salaryMin?: number; salaryMax?: number; salaryCurrency?: string; salaryPeriod?: string };
export function mapJobicy(j: JobicyJob): RawVacancy {
  const monthly = j.salaryPeriod === "yearly" || j.salaryPeriod === "annual" ? 12 : 1;
  return {
    source: "jobicy", externalId: String(j.id), url: j.url, applyUrl: j.url, title: decodeEntities(j.jobTitle), company: decodeEntities(j.companyName),
    description: htmlToText(j.jobDescription || j.jobExcerpt), location: j.jobGeo || "Anywhere", workFormat: "remote",
    employmentType: Array.isArray(j.jobType) ? j.jobType.join(", ") : j.jobType ?? null,
    salaryFrom: j.salaryMin ? Math.round(j.salaryMin / monthly) : null, salaryTo: j.salaryMax ? Math.round(j.salaryMax / monthly) : null, currency: j.salaryCurrency ?? null,
    publishedAt: toDate(j.pubDate),
  };
}
export const jobicyAdapter: SourceAdapter = {
  key: "jobicy", name: "Jobicy — удалённая работа",
  description: "Бесплатный API Jobicy (без ключа, не чаще раза в час). Поиск по ключевым словам профиля; ссылка ведёт на Jobicy.",
  docsUrl: "https://github.com/Jobicy/remote-jobs-api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отклик по ссылке на Jobicy / сайте работодателя.",
  minIntervalMinutes: 180, ...noConfig,
  async search(ctx) {
    const out: RawVacancy[] = [];
    for (const kw of keywordsOf(ctx, 3)) {
      const p = new URLSearchParams({ count: "50" });
      const tag = kw.trim();
      if (tag.length >= 3) p.set("tag", tag.slice(0, 50));
      const d = await fetchJson<{ jobs?: JobicyJob[] }>(ctx.fetch, `https://jobicy.com/api/jobs?${p}`);
      out.push(...(d.jobs ?? []).map(mapJobicy));
    }
    return out;
  },
};

/* ---------------- We Work Remotely (RSS) ---------------- */
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return m ? decodeEntities(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "")).trim() : "";
};
export function parseWwrRss(xml: string): RawVacancy[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  return items.map((it) => {
    const full = tag(it, "title");
    const i = full.indexOf(": ");
    const link = tag(it, "link").replace(/\?utm_[^#]*$/, "");
    const region = tag(it, "region"), country = tag(it, "country");
    return {
      source: "weworkremotely", externalId: tag(it, "guid") || link, url: link, applyUrl: link,
      company: i > 0 ? full.slice(0, i) : "", title: i > 0 ? full.slice(i + 2) : full,
      description: htmlToText(tag(it, "description")), requirements: tag(it, "skills"),
      location: [region, country].filter(Boolean).join(", ") || "Anywhere", workFormat: "remote" as const,
      employmentType: tag(it, "type") || null, publishedAt: toDate(tag(it, "pubDate")),
    };
  }).filter((v) => v.title && v.url);
}
export const wwrAdapter: SourceAdapter = {
  key: "weworkremotely", name: "We Work Remotely — удалённая работа",
  description: "Публичная RSS-лента We Work Remotely (без ключа). Отдаёт всю ленту, агент оставляет подходящие по должности и доступные для вашего региона.",
  docsUrl: "https://weworkremotely.com/remote-job-rss-feed",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отклик на We Work Remotely / сайте работодателя.",
  returnsAll: true, partialFeed: true, minIntervalMinutes: 240, ...noConfig,
  async search({ fetch }) {
    let res: Response;
    try { res = await fetch("https://weworkremotely.com/remote-jobs.rss", { headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml" } }); }
    catch (e) { throw new SourceError(`Сеть недоступна: ${(e as Error).message}`, "temporary"); }
    if (res.status === 429) throw new SourceError("Превышен лимит запросов (HTTP 429)", "rate_limit");
    if (!res.ok) throw new SourceError(`Ошибка источника (HTTP ${res.status})`, res.status >= 500 ? "temporary" : "permanent");
    return parseWwrRss(await res.text());
  },
};

/* ---------------- Working Nomads ---------------- */
type WorkingNomadsJob = { url: string; title: string; description?: string; company_name?: string; category_name?: string; tags?: string; location?: string; pub_date?: string };
export function mapWorkingNomads(j: WorkingNomadsJob): RawVacancy {
  return {
    source: "workingnomads", externalId: j.url, url: j.url, applyUrl: j.url, title: j.title, company: j.company_name ?? "",
    description: htmlToText(j.description), requirements: j.tags ?? "", location: j.location || "Anywhere", workFormat: "remote", publishedAt: toDate(j.pub_date),
  };
}
export const workingNomadsAdapter: SourceAdapter = {
  key: "workingnomads", name: "Working Nomads — удалённая работа",
  description: "Публичный JSON-фид Working Nomads (без ключа). Отдаёт свежую ленту, агент оставляет подходящие.",
  docsUrl: "https://www.workingnomads.com/api/exposed_jobs/",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отклик по ссылке Working Nomads на сайте работодателя.",
  returnsAll: true, partialFeed: true, minIntervalMinutes: 240, ...noConfig,
  async search({ fetch }) {
    const d = await fetchJson<WorkingNomadsJob[]>(fetch, "https://www.workingnomads.com/api/exposed_jobs/");
    if (!Array.isArray(d)) throw new SourceError("Неожиданный ответ Working Nomads", "permanent");
    return d.filter((j) => j?.url && j.title).map(mapWorkingNomads);
  },
};

/* ---------------- Arbeitnow (Europe, mostly German) ---------------- */
type ArbeitnowJob = { slug: string; company_name: string; title: string; description?: string; remote?: boolean; url: string; tags?: string[]; job_types?: string[]; location?: string; created_at?: number };
export function mapArbeitnow(j: ArbeitnowJob): RawVacancy {
  return {
    source: "arbeitnow", externalId: j.slug, url: j.url, applyUrl: j.url, title: j.title, company: j.company_name,
    description: htmlToText(decodeEntities(j.description ?? "")), requirements: (j.tags ?? []).join(", "), location: j.location ?? "",
    workFormat: j.remote ? "remote" : "office", employmentType: (j.job_types ?? []).join(", ") || null, publishedAt: j.created_at ? new Date(j.created_at * 1000) : null,
  };
}
export const arbeitnowAdapter: SourceAdapter = {
  key: "arbeitnow", name: "Arbeitnow — Европа и удалёнка",
  description: "Бесплатный API Arbeitnow: вакансии в Европе (в основном Германия), берутся только удалённые. Многие требуют немецкий — агент отсеивает их, если немецкого нет в профиле.",
  docsUrl: "https://www.arbeitnow.com/blog/job-board-api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отклик на Arbeitnow / сайте работодателя.",
  returnsAll: true, partialFeed: true, minIntervalMinutes: 240, ...noConfig,
  async search({ fetch }) {
    const d = await fetchJson<{ data?: ArbeitnowJob[] }>(fetch, "https://www.arbeitnow.com/api/job-board-api");
    return (d.data ?? []).filter((j) => j.remote).map(mapArbeitnow);
  },
};

export const REMOTE_BOARDS = [himalayasAdapter, remoteOkAdapter, jobicyAdapter, wwrAdapter, workingNomadsAdapter, arbeitnowAdapter];

/** Drops remote jobs that are not open to the user's region. Used by the pipeline for every remote item. */
export { remoteAllowed };
