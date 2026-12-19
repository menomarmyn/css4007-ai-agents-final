/**
 * Where the user can work from, and whether a remote job is open to them.
 * Remote postings often say "US only" or "Anywhere in the EU"; keeping those would waste the user's time.
 */
import type { SearchQuery } from "@/sources/types";

const COUNTRY_ALIASES: Record<string, string[]> = {
  KZ: ["kazakhstan", "казахстан", "қазақстан", "kz", "qazaqstan"],
  UZ: ["uzbekistan", "узбекистан"], KG: ["kyrgyzstan", "кыргызстан", "киргизия"], RU: ["russia", "россия", "рф"],
  GE: ["georgia", "грузия"], AM: ["armenia", "армения"], AZ: ["azerbaijan", "азербайджан"], TR: ["turkey", "türkiye", "турция"], AE: ["uae", "united arab emirates", "оаэ", "dubai", "дубай"],
};
const CITY_COUNTRY: Record<string, string> = {
  "алматы": "KZ", almaty: "KZ", "астана": "KZ", astana: "KZ", "шымкент": "KZ", shymkent: "KZ", "караганда": "KZ", karaganda: "KZ", "актобе": "KZ", "атырау": "KZ", "актау": "KZ",
  "павлодар": "KZ", "усть-каменогорск": "KZ", "костанай": "KZ", "тараз": "KZ", "семей": "KZ", "кызылорда": "KZ", "уральск": "KZ", "петропавловск": "KZ", "туркестан": "KZ",
  "ташкент": "UZ", tashkent: "UZ", "бишкек": "KG", bishkek: "KG", "москва": "RU", moscow: "RU", "тбилиси": "GE", tbilisi: "GE", "дубай": "AE", dubai: "AE",
};
/** Regions a country belongs to, as remote postings name them. */
const REGIONS: Record<string, string[]> = {
  KZ: ["central asia", "asia", "cis", "снг", "emea", "eurasia"], UZ: ["central asia", "asia", "cis", "снг", "emea"], KG: ["central asia", "asia", "cis", "снг", "emea"],
  RU: ["cis", "снг", "eastern europe", "europe", "emea"], GE: ["caucasus", "europe", "emea"], AM: ["caucasus", "cis", "emea"], AZ: ["caucasus", "cis", "emea"], TR: ["europe", "emea", "middle east"], AE: ["middle east", "emea", "mena", "asia"],
};
const WORLD = /anywhere|worldwide|world-wide|global|remote only|^remote$|everywhere|любая страна|из любой точки/i;
/** naming any of these and not the user's country means the job is limited elsewhere */
const OTHER_PLACES = /\b(usa?|u\.s\.|united states|canada|uk|united kingdom|england|ireland|europe(?:an union)?|eu|germany|deutschland|france|spain|portugal|italy|netherlands|poland|romania|latam|latin america|americas|north america|south america|brazil|mexico|argentina|colombia|australia|new zealand|india|philippines|pakistan|nigeria|south africa|kenya|israel|japan|singapore|apac)\b/i;

/** ISO codes of the countries the user searches in (from countries and cities in the profile). */
export function userCountryCodes(q: Pick<SearchQuery, "countries" | "cities">): string[] {
  const codes = new Set<string>();
  for (const c of q.countries ?? []) {
    const low = c.trim().toLowerCase();
    for (const [code, names] of Object.entries(COUNTRY_ALIASES)) if (low === code.toLowerCase() || names.includes(low)) codes.add(code);
  }
  for (const c of q.cities ?? []) { const code = CITY_COUNTRY[c.trim().toLowerCase()]; if (code) codes.add(code); }
  return [...codes];
}

/** Is a remote job with this location text open to someone in one of `codes`? Unknown user location → yes. */
export function remoteAllowed(location: string | null | undefined, codes: string[]): boolean {
  const loc = (location ?? "").trim().toLowerCase();
  if (!loc || !codes.length) return true;
  const mine = codes.flatMap((c) => [...(COUNTRY_ALIASES[c] ?? []), ...(REGIONS[c] ?? [])]);
  if (mine.some((n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "iu").test(loc))) return true;
  if (WORLD.test(loc) && !OTHER_PLACES.test(loc)) return true;
  return false;
}
