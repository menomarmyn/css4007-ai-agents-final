/**
 * Languages: which ones the user can work in (from the profile) and which one a vacancy needs
 * (the language it is written in, plus explicit requirements like "fluent German" or «свободный английский»).
 * A vacancy in a language the user does not speak is filtered out before scoring.
 */
import type { Language } from "@/db/schema";

const NAMES: [RegExp, string][] = [
  [/русск|russian|орыс/i, "ru"], [/казах|kazakh|қазақ/i, "kk"], [/англ|english|ағылшын/i, "en"], [/немец|german|deutsch|неміс/i, "de"],
  [/франц|french|français/i, "fr"], [/испан|spanish|español/i, "es"], [/турец|turkish|türk/i, "tr"], [/китай|chinese|mandarin/i, "zh"],
  [/узбек|uzbek/i, "uz"], [/кыргыз|киргиз|kyrgyz/i, "ky"], [/итальян|italian/i, "it"], [/польск|polish/i, "pl"], [/араб|arabic/i, "ar"], [/корей|korean/i, "ko"], [/япон|japanese/i, "ja"],
];
const WEAK = /\b(a1|a2)\b|basic|beginner|elementary|начальн|базов|бастапқы/i;

export const langCode = (name: string): string | null => NAMES.find(([re]) => re.test(name))?.[1] ?? null;

/** Codes of languages the user can work in. Levels A1/A2 / "базовый" do not count. */
export function userLanguages(langs: Language[] | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const l of langs ?? []) {
    const code = langCode(`${l.name}`);
    if (code && !WEAK.test(l.level ?? "") && !WEAK.test(l.name)) out.add(code);
  }
  return out;
}

const KK_LETTERS = /[әғқңөұүһі]/gi;
const CYR = /[а-яёәғқңөұүһі]/gi;
const LAT = /[a-zäöüßàâçéèêëîïôûùüÿñ]/gi;
const STOP: Record<string, RegExp> = {
  en: /\b(the|and|with|you|we|our|for|experience|will|are)\b/gi,
  de: /\b(und|der|die|das|mit|sie|wir|für|erfahrung|ist|bei)\b/gi,
  fr: /\b(et|les|des|avec|vous|nous|pour|expérience|est)\b/gi,
  es: /\b(y|los|las|con|usted|nosotros|para|experiencia|es|del)\b/gi,
};

/** The language a posting is written in, or null when the text is too short to tell. */
export function postingLanguage(text: string): string | null {
  const t = text.slice(0, 4000);
  const cyr = (t.match(CYR) ?? []).length, lat = (t.match(LAT) ?? []).length;
  if (cyr + lat < 40) return null;
  if (cyr > lat) return (t.match(KK_LETTERS) ?? []).length / cyr > 0.02 ? "kk" : "ru";
  let best: string | null = null, bestN = 2;
  for (const [code, re] of Object.entries(STOP)) { const n = (t.match(re) ?? []).length; if (n > bestN) { best = code; bestN = n; } }
  return best ?? "en";
}

const REQ_LANG = "(english|german|deutsch|french|spanish|turkish|chinese|mandarin|italian|polish|arabic|japanese|korean|kazakh|russian)";
const REQ_EN = new RegExp(`\\b(?:fluent|native|business|proficient|professional|excellent|strong|advanced|c1|c2)\\s+(?:level\\s+)?(?:of\\s+)?${REQ_LANG}\\b|\\b${REQ_LANG}\\s*(?:\\(?\\s*(?:c1|c2|b2|fluent|native)\\b|(?:language\\s+)?(?:is\\s+)?(?:required|is a must|mandatory))`, "gi");
const REQ_RU = /(свободн[а-яё]*|уверенн[а-яё]*|отличн[а-яё]*|хорош[а-яё]*|разговорн[а-яё]*|знание|владение)\s+(английск|немецк|казахск|китайск|турецк|французск|испанск|арабск|корейск)[а-яё]*/gi;
const RU_STEM: Record<string, string> = { "английск": "en", "немецк": "de", "казахск": "kk", "китайск": "zh", "турецк": "tr", "французск": "fr", "испанск": "es", "арабск": "ar", "корейск": "ko" };

const OPTIONAL = /плюс|желательн|приветству|преимуществ|nice to have|a plus|is a bonus|preferred|optional|advantage/i;
/** the rest of the sentence after a match: "знание казахского — будет плюсом" is not a requirement */
const optionalAfter = (text: string, m: RegExpMatchArray) => OPTIONAL.test(text.slice(m.index ?? 0, (m.index ?? 0) + m[0].length + 60).split(/[.;\n]/)[0]);

/** Languages a posting explicitly requires (not ones that are only "a plus"). */
export function requiredLanguages(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(REQ_EN)) { const c = langCode(m[1] ?? m[2] ?? ""); if (c && !optionalAfter(text, m)) out.add(c); }
  if (/deutschkenntnisse|deutsch\s*(?:auf\s*)?(?:c1|b2|flie(?:ß|ss)end)/i.test(text)) out.add("de");
  for (const m of text.matchAll(REQ_RU)) { const c = RU_STEM[m[2].toLowerCase()]; if (c && !optionalAfter(text, m)) out.add(c); }
  return out;
}

/** Can the user work with this posting language-wise? No languages in the profile → no filtering. */
export function languageFit(v: { title: string; description?: string; requirements?: string }, langs: Set<string>): { ok: boolean; reason?: string } {
  if (!langs.size) return { ok: true };
  const text = `${v.title}\n${v.requirements ?? ""}\n${v.description ?? ""}`;
  const written = postingLanguage(text);
  // Russian speakers read Kazakh-market postings in Russian; a posting in Kazakh needs Kazakh.
  if (written && !langs.has(written)) return { ok: false, reason: `вакансия на языке «${written}»` };
  const missing = [...requiredLanguages(text)].filter((c) => !langs.has(c));
  if (missing.length) return { ok: false, reason: `требуется язык: ${missing.join(", ")}` };
  return { ok: true };
}
