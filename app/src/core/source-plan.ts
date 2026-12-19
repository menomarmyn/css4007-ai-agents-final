/**
 * Which job sources fit this user. Decided from the profile, not hard-coded:
 *   - remote boards only if the user wants remote work, the profession can be done remotely,
 *     and the user can work in the boards' language (English; Arbeitnow — German);
 *   - Kazakhstan sources when the user searches in Kazakhstan.
 * Keyless sources that fit are run automatically (settings.autoSources); sources that need a key or
 * an e-mail subscription are only recommended.
 */
import type { Language } from "@/db/schema";
import { userLanguages } from "./language";
import { userCountryCodes } from "./geo";

type ProfileLike = { desiredTitles: string[]; skills: string[]; workFormats: string[]; languages: Language[]; cities: string[]; countries: string[] };

const REMOTE_FRIENDLY = /develop|engineer|программ|разработ|backend|frontend|full.?stack|devops|qa\b|тестиров|data|данн|analyst|аналитик|scientist|ml\b|ai\b|design|дизайн|ux|ui\b|product|продукт|продакт|project|проект|scrum|marketing|маркет|smm|seo|content|контент|копирайт|writer|редактор|translat|перевод|support|поддержк|customer success|recruit|рекрут|hr\b|sales|продаж|account manager|бухгалт|accountant|finance|финанс|video|монтаж|motion|illustrat|tutor|репетит|преподав.*онлайн|online|community|operations|business analyst|бизнес.?аналит|системн/i;
const ONSITE = /водител|driver|курьер|courier|повар|cook|chef|официант|waiter|бармен|barista|бариста|кассир|cashier|продавец|грузчик|loader|склад|warehouse|сварщик|welder|электрик|electrician|строител|construction|медсестр|nurse|врач|doctor|охран|security guard|уборщ|cleaner|механик|mechanic|оператор станка|слесар|сантехник|plumber|воспитател|horeca|машинист|токарь/i;

export type RemoteFit = { wantsRemote: boolean; friendly: boolean; reason: string };

export function remoteFit(p: ProfileLike): RemoteFit {
  const wantsRemote = !p.workFormats.length || p.workFormats.includes("remote");
  if (!wantsRemote) return { wantsRemote, friendly: false, reason: "в профиле не выбран удалённый формат" };
  const roles = [...p.desiredTitles, ...p.skills.slice(0, 10)].join(" | ");
  if (!roles.trim()) return { wantsRemote, friendly: true, reason: "удалённый формат выбран (должности не указаны)" };
  const onsite = p.desiredTitles.some((t) => ONSITE.test(t)) && !p.desiredTitles.some((t) => REMOTE_FRIENDLY.test(t));
  if (onsite) return { wantsRemote, friendly: false, reason: "профессия обычно требует присутствия на месте" };
  return { wantsRemote, friendly: true, reason: "удалённый формат выбран, профессия подходит для удалёнки" };
}

export type SourcePlanItem = { key: string; recommended: boolean; auto: boolean; reason: string };

/** Keys of sources that need no key/config and can be switched on automatically. */
export const KEYLESS = ["himalayas", "remoteok", "jobicy", "weworkremotely", "workingnomads", "remotive", "arbeitnow"];

export function planSources(p: ProfileLike): SourcePlanItem[] {
  const langs = userLanguages(p.languages);
  const knows = (c: string) => !langs.size || langs.has(c);
  const fit = remoteFit(p);
  const kz = userCountryCodes(p).includes("KZ");
  const plan: SourcePlanItem[] = [];

  const remoteReason = !fit.wantsRemote || !fit.friendly ? fit.reason : !knows("en") ? "вакансии на английском, а английского нет в профиле (или уровень A1–A2)" : fit.reason;
  const remoteOk = fit.wantsRemote && fit.friendly && knows("en");
  for (const key of ["himalayas", "remoteok", "jobicy", "weworkremotely", "workingnomads", "remotive"]) plan.push({ key, recommended: remoteOk, auto: remoteOk, reason: remoteReason });

  const deOk = fit.wantsRemote && fit.friendly && langs.has("de");
  plan.push({ key: "arbeitnow", recommended: deOk, auto: deOk, reason: deOk ? "есть немецкий и удалённый формат" : langs.has("de") ? fit.reason : "вакансии в основном требуют немецкий" });

  const kzReason = kz ? "ищете работу в Казахстане" : "в профиле не указан Казахстан или казахстанский город";
  plan.push({ key: "email", recommended: kz, auto: false, reason: kz ? "главный путь для hh.kz и LinkedIn — подписки на вакансии в почте" : kzReason });
  plan.push({ key: "hh", recommended: kz, auto: false, reason: kz ? "крупнейшая площадка Казахстана (нужен токен приложения hh)" : kzReason });
  plan.push({ key: "jooble", recommended: kz, auto: false, reason: kz ? "агрегатор казахстанских сайтов (нужен бесплатный ключ)" : kzReason });
  plan.push({ key: "careerjet", recommended: kz, auto: false, reason: kz ? "агрегатор, есть Казахстан (нужен бесплатный ключ партнёра)" : kzReason });
  plan.push({ key: "linkedin", recommended: true, auto: false, reason: "международные и казахстанские компании; через подписки в почте" });
  return plan;
}
