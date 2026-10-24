import { createHash } from "node:crypto";

const LEGAL = new Set(["тоо", "ао", "ооо", "оао", "зао", "ип", "too", "llp", "llc", "inc", "ltd", "limited", "gmbh", "corp", "corporation", "co", "plc", "ag", "sa", "bv", "jsc", "group", "kazakhstan", "казахстан"]);

export function normalizeCompany(c: string): string {
  return c.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((w) => w && !LEGAL.has(w)).join(" ");
}

export function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .replace(/\((?:m\/f\/d|f\/m\/d|m\/w\/d|w\/m\/d|all genders?|м\/ж)\)/gi, " ")
    .replace(/\b(sr)\b\.?/g, "senior").replace(/\b(jr)\b\.?/g, "junior")
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeUrl(u: string): string {
  try {
    const url = new URL(u);
    url.hash = "";
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|ref|refId|trackingId|from|hhtmFrom|hhtmFromLabel|query|position)/i.test(k)) url.searchParams.delete(k);
    url.hostname = url.hostname.replace(/^www\./, "");
    return url.toString().replace(/\/$/, "");
  } catch {
    return u.trim();
  }
}

/** Cross-source identity of a vacancy. Without a company we cannot safely merge, so fall back to source identity. */
export function fingerprint(v: { title: string; company: string; source: string; externalId: string }): string {
  const c = normalizeCompany(v.company);
  const base = c ? `t:${normalizeTitle(v.title)}|c:${c}` : `s:${v.source}:${v.externalId}`;
  return createHash("sha1").update(base).digest("hex");
}

export function tokens(s: string): string[] {
  return normalizeTitle(s).split(" ").filter((w) => w.length > 1);
}
