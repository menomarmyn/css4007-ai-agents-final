import type { RawVacancy, SourceAdapter } from "./types";
import { SourceError } from "./types";
import { detectWorkFormat, fetchJson, htmlToText, toDate } from "./util";

/* ---------------- Remotive ---------------- */
type RemotiveJob = { id: number; url: string; title: string; company_name: string; category?: string; job_type?: string; publication_date?: string; candidate_required_location?: string; salary?: string; description?: string };
export function mapRemotive(j: RemotiveJob): RawVacancy {
  return {
    source: "remotive", externalId: String(j.id), url: j.url, applyUrl: j.url, title: j.title, company: j.company_name,
    description: htmlToText(j.description), location: j.candidate_required_location ?? "", workFormat: "remote",
    employmentType: j.job_type || null, salaryText: j.salary || null, publishedAt: toDate(j.publication_date),
  };
}
export const remotiveAdapter: SourceAdapter = {
  key: "remotive", name: "Remotive — удалённая работа",
  description: "Публичный API Remotive (бесплатно). Правила: не чаще ~4 запросов в день, указывать Remotive как источник со ссылкой. Только удалённые вакансии.",
  docsUrl: "https://github.com/remotive-com/remote-jobs-api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Отклик на сайте работодателя по ссылке Remotive.",
  returnsAll: true, minIntervalMinutes: 360,
  configFields: [{ key: "category", label: "Категория (необязательно)", placeholder: "software-dev" }], secretFields: [],
  checkConfig: () => null,
  async search({ config, fetch }) {
    const p = new URLSearchParams();
    if (config.category) p.set("category", String(config.category));
    const d = await fetchJson<{ jobs: RemotiveJob[] }>(fetch, `https://remotive.com/api/remote-jobs?${p}`);
    return (d.jobs ?? []).map(mapRemotive);
  },
};

/* ---------------- Jooble ---------------- */
type JoobleJob = { id?: string | number; title: string; location?: string; snippet?: string; salary?: string; source?: string; type?: string; link: string; company?: string; updated?: string };
export function mapJooble(j: JoobleJob): RawVacancy {
  return {
    source: "jooble", externalId: String(j.id ?? j.link), url: j.link, applyUrl: j.link, title: htmlToText(j.title), company: j.company ?? "",
    description: htmlToText(j.snippet), location: j.location ?? "", workFormat: detectWorkFormat(j.title, j.location, j.type),
    employmentType: j.type || null, salaryText: j.salary || null, publishedAt: toDate(j.updated),
  };
}
export const joobleAdapter: SourceAdapter = {
  key: "jooble", name: "Jooble — агрегатор вакансий",
  description: "REST API Jooble (бесплатный ключ по заявке на jooble.org/api/about). Агрегирует вакансии многих сайтов, включая Казахстан.",
  docsUrl: "https://jooble.org/api/about",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Jooble перенаправляет на исходный сайт — отклик там.",
  minIntervalMinutes: 120,
  configFields: [{ key: "host", label: "Хост API", placeholder: "jooble.org", help: "Если Jooble выдал ключ для страны (напр. kz.jooble.org) — укажите его." }],
  secretFields: [{ key: "apiKey", label: "API-ключ Jooble", type: "password" }],
  checkConfig: (_c, s) => (s.apiKey ? null : "Нет API-ключа Jooble"),
  async search({ query, config, secret, fetch }) {
    const host = String(config.host || "jooble.org").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    const locations = query.cities.length ? query.cities : query.countries.length ? query.countries : [""];
    const keywords = query.keywords.length ? query.keywords : [""];
    const out: RawVacancy[] = [];
    for (const kw of keywords.slice(0, 5)) for (const loc of locations.slice(0, 3)) {
      const d = await fetchJson<{ jobs?: JoobleJob[] }>(fetch, `https://${host}/api/${encodeURIComponent(secret.apiKey)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keywords: kw, location: loc }),
      });
      if (!d || !Array.isArray(d.jobs)) throw new SourceError("Неожиданный ответ Jooble", "permanent");
      out.push(...d.jobs.map(mapJooble));
    }
    return out;
  },
};
