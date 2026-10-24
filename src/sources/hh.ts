import type { RawVacancy, SourceAdapter } from "./types";
import { SourceError } from "./types";
import { fetchJson, htmlToText, toDate, USER_AGENT } from "./util";

/** hh.kz area ids (subset). Kazakhstan = 40. */
export const HH_AREAS: Record<string, number> = {
  "казахстан": 40, kazakhstan: 40,
  "алматы": 160, almaty: 160,
  "астана": 159, astana: 159,
  "шымкент": 205, shymkent: 205,
  "караганда": 177, karaganda: 177,
};

type HHItem = {
  id: string; name: string; alternate_url?: string | null; apply_alternate_url?: string | null;
  employer?: { name?: string } | null;
  salary?: { from?: number | null; to?: number | null; currency?: string | null } | null;
  salary_range?: { from?: number | null; to?: number | null; currency?: string | null } | null;
  area?: { name?: string } | null;
  schedule?: { id?: string } | null;
  work_format?: { id?: string }[] | null;
  employment?: { name?: string } | null;
  employment_form?: { name?: string } | null;
  snippet?: { requirement?: string | null; responsibility?: string | null } | null;
  published_at?: string | null;
};

export function mapHHItem(it: HHItem, host = "hh.kz"): RawVacancy {
  const sal = it.salary_range ?? it.salary ?? null;
  const wf = (it.work_format ?? []).map((w) => w.id?.toUpperCase());
  const workFormat = wf.includes("REMOTE") ? "remote" : wf.includes("HYBRID") ? "hybrid" : wf.includes("ON_SITE") ? "office"
    : it.schedule?.id === "remote" ? "remote" : null;
  return {
    source: "hh",
    externalId: String(it.id),
    url: it.alternate_url || `https://${host}/vacancy/${it.id}`,
    applyUrl: it.apply_alternate_url ?? null,
    title: it.name,
    company: it.employer?.name ?? "",
    description: htmlToText(it.snippet?.responsibility),
    requirements: htmlToText(it.snippet?.requirement),
    salaryFrom: sal?.from ?? null,
    salaryTo: sal?.to ?? null,
    currency: sal?.currency === "RUR" ? "RUB" : sal?.currency ?? null,
    location: it.area?.name ?? "",
    workFormat,
    employmentType: it.employment_form?.name ?? it.employment?.name ?? null,
    publishedAt: toDate(it.published_at),
  };
}

export const hhAdapter: SourceAdapter = {
  key: "hh",
  name: "HeadHunter (hh.kz) — API",
  description:
    "Официальный API hh. С апреля 2026 поиск вакансий требует токена приложения (выдаётся после регистрации и модерации на dev.hh.ru, в основном работодателям и HR-сервисам). Если токена нет — используйте источник «Почтовые подписки» с автопоиском hh.kz.",
  docsUrl: "https://github.com/hhru/api",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "API для соискателей закрыт hh с 15.12.2025 — отклик завершается вручную на странице вакансии.",
  minIntervalMinutes: 60,
  configFields: [
    { key: "host", label: "Сайт", placeholder: "hh.kz", help: "hh.kz, hh.ru и т.д." },
    { key: "maxPages", label: "Страниц на запрос (по 100)", type: "number", placeholder: "2" },
  ],
  secretFields: [
    { key: "appToken", label: "Токен приложения", type: "password", help: "Виден владельцу приложения на dev.hh.ru/admin после выпуска." },
    { key: "contactEmail", label: "Email для HH-User-Agent", help: "hh требует заголовок HH-User-Agent с контактом." },
  ],
  checkConfig: (_c, s) => (!s.appToken ? "Нет токена приложения hh (dev.hh.ru)" : !s.contactEmail ? "Укажите email для HH-User-Agent" : null),
  async search({ query, config, secret, fetch }) {
    const host = String(config.host || "hh.kz");
    const maxPages = Math.min(Number(config.maxPages || 2), 20);
    const areas = new Set<number>();
    for (const c of [...query.cities, ...query.countries]) {
      const id = HH_AREAS[c.trim().toLowerCase()];
      if (id) areas.add(id);
    }
    if (areas.size === 0) areas.add(40);
    const text = query.keywords.length ? query.keywords.map((k) => `"${k}"`).join(" OR ") : "";
    const out: RawVacancy[] = [];
    for (let page = 0; page < maxPages; page++) {
      const p = new URLSearchParams({ text, host, per_page: "100", page: String(page), order_by: "publication_time", period: "30" });
      for (const a of areas) p.append("area", String(a));
      if (query.workFormats.length === 1 && query.workFormats[0] === "remote") p.append("work_format", "REMOTE");
      const data = await fetchJson<{ items: HHItem[]; pages: number }>(fetch, `https://api.hh.ru/vacancies?${p}`, {
        headers: { Authorization: `Bearer ${secret.appToken}`, "HH-User-Agent": `${USER_AGENT} (${secret.contactEmail})` },
      });
      if (!Array.isArray(data.items)) throw new SourceError("Неожиданный формат ответа hh", "permanent");
      out.push(...data.items.map((i) => mapHHItem(i, host)));
      if (page + 1 >= (data.pages ?? 0)) break;
    }
    return out;
  },
};
