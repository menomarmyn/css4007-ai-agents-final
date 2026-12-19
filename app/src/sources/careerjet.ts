import type { RawVacancy, SourceAdapter } from "./types";
import { SourceError } from "./types";
import { detectWorkFormat, fetchJson, htmlToText, toDate, USER_AGENT } from "./util";

/** Careerjet search API v4 (free publisher key): aggregates job sites in 90+ countries, including Kazakhstan. */
type CareerjetJob = { title: string; company?: string; date?: string; description?: string; locations?: string; salary?: string; salary_currency_code?: string; salary_min?: number; salary_max?: number; salary_type?: string; url: string };

export function mapCareerjet(j: CareerjetJob): RawVacancy {
  const perMonth = j.salary_type === "Y" ? 1 / 12 : j.salary_type === "W" ? 4.33 : j.salary_type === "D" ? 22 : j.salary_type === "H" ? 168 : 1;
  return {
    source: "careerjet", externalId: j.url, url: j.url, applyUrl: j.url, title: htmlToText(j.title), company: j.company ?? "",
    description: htmlToText(j.description), location: j.locations ?? "", workFormat: detectWorkFormat(j.title, j.locations, j.description),
    salaryFrom: j.salary_min ? Math.round(j.salary_min * perMonth) : null, salaryTo: j.salary_max ? Math.round(j.salary_max * perMonth) : null,
    currency: j.salary_currency_code ?? null, salaryText: j.salary || null, publishedAt: toDate(j.date),
  };
}

export const careerjetAdapter: SourceAdapter = {
  key: "careerjet", name: "Careerjet — агрегатор (в т.ч. Казахстан)",
  description: "Поисковый API Careerjet v4. Нужен бесплатный ключ партнёра (careerjet.com/partners). Ищет по должностям и городам из профиля.",
  docsUrl: "https://www.careerjet.com/partners/api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Careerjet ведёт на исходный сайт вакансии — отклик там.",
  minIntervalMinutes: 120,
  configFields: [{ key: "locale", label: "Локаль", placeholder: "ru_KZ", help: "Сайт Careerjet по стране: ru_KZ (Казахстан, по-русски), en_KZ — если первая не поддерживается." }],
  secretFields: [{ key: "apiKey", label: "API-ключ Careerjet", type: "password" }],
  checkConfig: (_c, s) => (s.apiKey ? null : "Нет API-ключа Careerjet"),
  async search({ query, config, secret, fetch }) {
    const locale = String(config.locale || "ru_KZ");
    const auth = `Basic ${Buffer.from(`${secret.apiKey}:`).toString("base64")}`;
    const locations = query.cities.length ? query.cities.slice(0, 3) : [""];
    const out: RawVacancy[] = [];
    for (const kw of (query.keywords.length ? query.keywords : [""]).slice(0, 4)) for (const loc of locations) {
      const p = new URLSearchParams({ locale_code: locale, keywords: kw, page_size: "50", sort: "date", user_ip: "127.0.0.1", user_agent: USER_AGENT });
      if (loc) p.set("location", loc);
      let d: { type?: string; jobs?: CareerjetJob[]; message?: string };
      try {
        d = await fetchJson(fetch, `https://search.api.careerjet.net/v4/query?${p}`, { headers: { Authorization: auth } });
      } catch (e) {
        if (e instanceof SourceError && e.kind === "permanent") throw new SourceError(`${e.message}. Проверьте локаль «${locale}» (попробуйте en_KZ)`, "config");
        throw e;
      }
      if (d.type === "JOBS") out.push(...(d.jobs ?? []).map(mapCareerjet));
    }
    return out;
  },
};
