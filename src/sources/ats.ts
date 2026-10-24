import type { RawVacancy, SourceAdapter } from "./types";
import { asList, detectWorkFormat, fetchJson, htmlToText, toDate } from "./util";

const companiesField = { key: "companies", label: "Компании (идентификаторы досок)", type: "list" as const };

/* ---------------- Greenhouse ---------------- */
type GHJob = { id: number; title: string; absolute_url: string; updated_at?: string; first_published?: string; location?: { name?: string }; content?: string; company_name?: string };
export function mapGreenhouse(j: GHJob, board: string): RawVacancy {
  const desc = htmlToText(htmlToText(j.content ?? "")); // content is entity-encoded HTML
  const loc = j.location?.name ?? "";
  return {
    source: "greenhouse", externalId: `${board}:${j.id}`, url: j.absolute_url, applyUrl: j.absolute_url,
    title: j.title, company: j.company_name || prettyName(board), description: desc, location: loc,
    workFormat: detectWorkFormat(loc, j.title), publishedAt: toDate(j.first_published ?? j.updated_at),
  };
}
export const greenhouseAdapter: SourceAdapter = {
  key: "greenhouse", name: "Greenhouse — карьерные сайты компаний",
  description: "Публичный Job Board API Greenhouse (официальный, без ключа). Укажите токены досок компаний: из адреса boards.greenhouse.io/<токен>.",
  docsUrl: "https://developers.greenhouse.io/job-board.html",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отправка заявки через API требует ключа работодателя — отклик завершается на странице вакансии.",
  returnsAll: true, minIntervalMinutes: 60,
  configFields: [{ ...companiesField, placeholder: "gitlab, cloudflare", help: "boards.greenhouse.io/<токен>" }], secretFields: [],
  checkConfig: (c) => (asList(c.companies).length ? null : "Не указаны компании"),
  async search({ config, fetch }) {
    const out: RawVacancy[] = [];
    for (const b of asList(config.companies)) {
      const d = await fetchJson<{ jobs: GHJob[] }>(fetch, `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b)}/jobs?content=true`);
      out.push(...(d.jobs ?? []).map((j) => mapGreenhouse(j, b)));
    }
    return out;
  },
};

/* ---------------- Lever ---------------- */
type LeverPosting = {
  id: string; text: string; hostedUrl: string; applyUrl?: string; createdAt?: number; workplaceType?: string;
  categories?: { location?: string; commitment?: string; team?: string };
  descriptionPlain?: string; lists?: { text: string; content: string }[];
  salaryRange?: { currency?: string; min?: number; max?: number; interval?: string };
};
export function mapLever(p: LeverPosting, site: string): RawVacancy {
  const lists = (p.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`).join("\n\n");
  const wt = p.workplaceType === "remote" ? "remote" : p.workplaceType === "hybrid" ? "hybrid" : p.workplaceType === "on-site" ? "office" : detectWorkFormat(p.categories?.location);
  return {
    source: "lever", externalId: `${site}:${p.id}`, url: p.hostedUrl, applyUrl: p.applyUrl ?? p.hostedUrl,
    title: p.text, company: prettyName(site), description: p.descriptionPlain ?? "", requirements: lists,
    location: p.categories?.location ?? "", workFormat: wt, employmentType: p.categories?.commitment ?? null,
    salaryFrom: p.salaryRange?.min ?? null, salaryTo: p.salaryRange?.max ?? null, currency: p.salaryRange?.currency ?? null,
    salaryText: p.salaryRange?.interval ?? null, publishedAt: toDate(p.createdAt),
  };
}
export const leverAdapter: SourceAdapter = {
  key: "lever", name: "Lever — карьерные сайты компаний",
  description: "Публичный Postings API Lever (официальный, без ключа). Укажите идентификаторы компаний из адреса jobs.lever.co/<компания>.",
  docsUrl: "https://github.com/lever/postings-api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "POST-заявка через API требует ключа работодателя, Lever рекомендует hosted-форму — отклик на странице вакансии.",
  returnsAll: true, minIntervalMinutes: 60,
  configFields: [{ ...companiesField, placeholder: "spotify, palantir", help: "jobs.lever.co/<компания>" }, { key: "eu", label: "Компании в EU-регионе (через запятую)", type: "list" }],
  secretFields: [],
  checkConfig: (c) => (asList(c.companies).length ? null : "Не указаны компании"),
  async search({ config, fetch }) {
    const eu = new Set(asList(config.eu));
    const out: RawVacancy[] = [];
    for (const s of asList(config.companies)) {
      const host = eu.has(s) ? "api.eu.lever.co" : "api.lever.co";
      const d = await fetchJson<LeverPosting[]>(fetch, `https://${host}/v0/postings/${encodeURIComponent(s)}?mode=json`);
      out.push(...(Array.isArray(d) ? d : []).map((p) => mapLever(p, s)));
    }
    return out;
  },
};

/* ---------------- Ashby ---------------- */
type AshbyJob = {
  id?: string; title: string; location?: string; isRemote?: boolean; workplaceType?: string; employmentType?: string;
  jobUrl: string; applyUrl?: string; descriptionPlain?: string; publishedAt?: string;
  compensation?: { compensationTierSummary?: string; scrapeableCompensationSalarySummary?: string };
};
export function mapAshby(j: AshbyJob, board: string): RawVacancy {
  const wt = j.workplaceType === "Remote" ? "remote" : j.workplaceType === "Hybrid" ? "hybrid" : j.workplaceType === "OnSite" ? "office" : j.isRemote ? "remote" : null;
  return {
    source: "ashby", externalId: `${board}:${j.id ?? j.jobUrl}`, url: j.jobUrl, applyUrl: j.applyUrl ?? j.jobUrl,
    title: j.title, company: prettyName(board), description: j.descriptionPlain ?? "", location: j.location ?? "",
    workFormat: wt, employmentType: j.employmentType ?? null,
    salaryText: j.compensation?.scrapeableCompensationSalarySummary ?? j.compensation?.compensationTierSummary ?? null,
    publishedAt: toDate(j.publishedAt),
  };
}
export const ashbyAdapter: SourceAdapter = {
  key: "ashby", name: "Ashby — карьерные сайты компаний",
  description: "Публичный Job Posting API Ashby (официальный, без ключа). Укажите имена досок из адреса jobs.ashbyhq.com/<имя>.",
  docsUrl: "https://developers.ashbyhq.com/docs/public-job-posting-api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отклик завершается на странице вакансии (applyUrl).",
  returnsAll: true, minIntervalMinutes: 60,
  configFields: [{ ...companiesField, placeholder: "ramp, notion", help: "jobs.ashbyhq.com/<имя>" }], secretFields: [],
  checkConfig: (c) => (asList(c.companies).length ? null : "Не указаны компании"),
  async search({ config, fetch }) {
    const out: RawVacancy[] = [];
    for (const b of asList(config.companies)) {
      const d = await fetchJson<{ jobs: AshbyJob[] }>(fetch, `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b)}?includeCompensation=true`);
      out.push(...(d.jobs ?? []).map((j) => mapAshby(j, b)));
    }
    return out;
  },
};

function prettyName(slug: string) {
  return slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
