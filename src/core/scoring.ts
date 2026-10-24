import type { ScoreDetails } from "@/db/schema";
import { ENGLISH_RE, JUNIOR_RE, SENIOR_RE, SKILL_LEXICON } from "./lexicon";
import { normalizeCompany, tokens } from "./normalize";

export type ProfileLike = {
  skills: string[]; desiredTitles: string[]; languages: { name: string; level?: string }[];
  experience: { start?: string; end?: string }[]; salaryMin: number | null; currency: string;
  cities: string[]; countries: string[]; workFormats: string[]; excludedCompanies: string[]; excludedKeywords: string[];
};
export type VacancyLike = {
  title: string; company: string; description: string; requirements: string; location: string;
  workFormat: string | null; salaryFrom: number | null; salaryTo: number | null; currency: string | null;
};

const WEIGHTS = { skills: 35, title: 20, level: 10, salary: 10, location: 10, format: 10, language: 5 };

function hasTerm(text: string, term: string) {
  const esc = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

export function yearsOfExperience(exp: { start?: string; end?: string }[]): number {
  let months = 0;
  for (const e of exp) {
    const s = e.start ? new Date(e.start) : null;
    const en = e.end && !/наст|present|now|current/i.test(e.end) ? new Date(e.end) : new Date();
    if (s && !Number.isNaN(s.getTime()) && !Number.isNaN(en.getTime()) && en > s) months += (en.getTime() - s.getTime()) / (30.4 * 86400000);
  }
  return Math.round((months / 12) * 10) / 10;
}

export function isExcluded(p: ProfileLike, v: VacancyLike): string | null {
  const comp = normalizeCompany(v.company);
  if (comp && p.excludedCompanies.some((c) => normalizeCompany(c) && comp.includes(normalizeCompany(c)))) return "Компания в списке исключений";
  const text = `${v.title} ${v.description}`.toLowerCase();
  const kw = p.excludedKeywords.find((k) => k.trim() && hasTerm(text, k.trim()));
  return kw ? `Содержит исключённое: «${kw}»` : null;
}

/** Deterministic, free score. Used when AI is off/unavailable and as a pre-filter before AI. */
export function heuristicScore(p: ProfileLike, v: VacancyLike): { score: number; details: ScoreDetails } {
  const text = `${v.title}\n${v.description}\n${v.requirements}`.toLowerCase();
  const matched: string[] = [], missing: string[] = [], risks: string[] = [], critical: string[] = [];
  const b: Record<string, number> = {};
  const profSkills = p.skills.map((s) => s.toLowerCase().trim()).filter(Boolean);

  // skills
  const hits = profSkills.filter((s) => hasTerm(text, s));
  matched.push(...hits);
  const need = Math.max(3, Math.min(8, Math.ceil(profSkills.length * 0.4)));
  b.skills = profSkills.length ? Math.min(1, hits.length / need) : 0.5;
  for (const term of SKILL_LEXICON) if (hasTerm(text, term) && !profSkills.some((s) => s === term || hasTerm(s, term) || hasTerm(term, s))) missing.push(term);

  // title
  const vt = new Set(tokens(v.title));
  let best = 0;
  for (const d of p.desiredTitles) {
    const dt = tokens(d);
    if (!dt.length) continue;
    best = Math.max(best, dt.filter((t) => vt.has(t)).length / dt.length);
  }
  b.title = p.desiredTitles.length ? best : 0.5;
  if (p.desiredTitles.length && best === 0) risks.push("Название не совпадает с желаемыми должностями");

  // level
  const yrs = yearsOfExperience(p.experience);
  b.level = 0.7;
  if (SENIOR_RE.test(v.title)) { b.level = yrs >= 4 ? 1 : yrs >= 2 ? 0.5 : 0.2; if (yrs < 4) risks.push(`Позиция уровня senior/lead, ваш опыт ~${yrs} г.`); }
  else if (JUNIOR_RE.test(v.title)) { b.level = yrs > 4 ? 0.4 : 1; if (yrs > 4) risks.push("Позиция начального уровня — ниже вашего опыта"); }
  const m = text.match(/(?:опыт[^.\n]{0,40}?|experience[^.\n]{0,20}?)(?:от|from|at least|minimum|не менее)?\s*(\d{1,2})\s*\+?\s*(?:лет|года|год|years?)/i);
  if (m && yrs < Number(m[1])) { critical.push(`Требуется опыт от ${m[1]} лет (у вас ~${yrs})`); b.level = Math.min(b.level, 0.3); }

  // salary
  const top = v.salaryTo ?? v.salaryFrom;
  if (top && p.salaryMin && (!v.currency || v.currency === p.currency)) {
    b.salary = top >= p.salaryMin ? 1 : 0;
    if (top < p.salaryMin) critical.push(`Зарплата ниже минимума (${top.toLocaleString("ru-RU")} < ${p.salaryMin.toLocaleString("ru-RU")} ${p.currency})`);
  } else {
    b.salary = 0.5;
    if (!top) risks.push("Зарплата не указана");
  }

  // location & format
  const loc = v.location.toLowerCase();
  const remote = v.workFormat === "remote";
  if (remote || (!loc && !p.cities.length)) b.location = 1;
  else if (p.cities.some((c) => c && loc.includes(c.toLowerCase()))) b.location = 1;
  else if (p.countries.some((c) => c && loc.includes(c.toLowerCase()))) b.location = 0.7;
  else if (!loc) b.location = 0.5;
  else { b.location = p.cities.length || p.countries.length ? 0.1 : 0.5; if (b.location < 0.5) risks.push(`Локация: ${v.location}`); }
  if (!p.workFormats.length || !v.workFormat) b.format = 0.6;
  else b.format = p.workFormats.includes(v.workFormat) ? 1 : 0;
  if (b.format === 0) risks.push(`Формат работы: ${v.workFormat}`);

  // language
  if (ENGLISH_RE.test(text)) {
    const en = p.languages.some((l) => /english|англ/i.test(l.name));
    b.language = en ? 1 : 0;
    if (en) matched.push("English"); else missing.push("английский язык");
  } else b.language = 1;

  let score = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) score += (b[k] ?? 0) * w;
  if (critical.length) score = Math.min(score, 55);
  const excluded = isExcluded(p, v);
  if (excluded) { score = Math.min(score, 5); critical.unshift(excluded); }
  score = Math.round(Math.max(0, Math.min(100, score)));

  const breakdown = Object.fromEntries(Object.entries(WEIGHTS).map(([k, w]) => [k, Math.round((b[k] ?? 0) * w)]));
  const summary = excluded ? excluded
    : `Совпадает навыков: ${hits.length}${profSkills.length ? ` из ${profSkills.length}` : ""}; соответствие должности ${Math.round(b.title * 100)}%.`;
  return { score, details: { summary, matched: [...new Set(matched)], missing: [...new Set(missing)].slice(0, 12), critical, risks, breakdown } };
}
