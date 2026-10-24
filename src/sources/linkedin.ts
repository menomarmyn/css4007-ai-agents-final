import type { SearchQuery, SourceAdapter } from "./types";

/** LinkedIn: no public job-search/apply API for individuals; scraping is prohibited by its User Agreement. */
export function linkedinSearchUrls(q: SearchQuery): { label: string; url: string }[] {
  const kws = q.keywords.length ? q.keywords : [""];
  const locs = q.cities.length ? q.cities : q.countries.length ? q.countries : [""];
  const wt = q.workFormats.map((f) => ({ office: "1", remote: "2", hybrid: "3" })[f as "office"]).filter(Boolean);
  const res: { label: string; url: string }[] = [];
  for (const k of kws.slice(0, 5)) for (const l of locs.slice(0, 3)) {
    const p = new URLSearchParams({ keywords: k, location: l, f_TPR: "r604800", sortBy: "DD" });
    if (wt.length) p.set("f_WT", wt.join(","));
    res.push({ label: [k, l].filter(Boolean).join(" · ") || "Все вакансии", url: `https://www.linkedin.com/jobs/search/?${p}` });
  }
  return res;
}

export const linkedinAdapter: SourceAdapter = {
  key: "linkedin",
  name: "LinkedIn",
  description:
    "У LinkedIn нет публичного API поиска и подачи для соискателей (Job Posting / Apply Connect — только для партнёров-ATS), автоматизация браузера и скрапинг запрещены соглашением. Поэтому: (1) включите Job Alerts в LinkedIn — вакансии придут через источник «Почтовые подписки»; (2) добавляйте вакансии по ссылке с текстом; (3) используйте готовые ссылки поиска.",
  docsUrl: "https://www.linkedin.com/legal/user-agreement",
  capabilities: { search: false, apply: false, messages: false },
  applyNote: "Отклик (в т.ч. Easy Apply) — вручную на LinkedIn; агент готовит письмо и ответы.",
  minIntervalMinutes: 0,
  configFields: [], secretFields: [],
  checkConfig: () => "Автоматический поиск недоступен — используйте почтовые подписки и импорт по ссылке",
};
