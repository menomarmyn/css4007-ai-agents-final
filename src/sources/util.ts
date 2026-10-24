import { SourceError } from "./types";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", mdash: "—", ndash: "–", hellip: "…" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr|ul|ol)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

export function toDate(v: unknown): Date | null {
  if (v == null || v === "") return null;
  const d = typeof v === "number" ? new Date(v) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function asList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof v === "string") return v.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
  return [];
}

export const USER_AGENT = process.env.HTTP_USER_AGENT || "JobAgent/0.1 (personal job search assistant)";

/** fetch JSON with timeout and error classification. */
export async function fetchJson<T>(f: typeof fetch, url: string, init: RequestInit = {}, timeoutMs = 20000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await f(url, { ...init, signal: ctrl.signal, headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(init.headers ?? {}) } });
  } catch (e) {
    throw new SourceError(`Сеть недоступна: ${(e as Error).message}`, "temporary");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 || res.status === 403) throw new SourceError(`Доступ запрещён (HTTP ${res.status})`, "auth");
  if (res.status === 429) throw new SourceError("Превышен лимит запросов (HTTP 429)", "rate_limit");
  if (res.status >= 500) throw new SourceError(`Источник временно недоступен (HTTP ${res.status})`, "temporary");
  if (!res.ok) throw new SourceError(`Ошибка источника (HTTP ${res.status})`, "permanent");
  try {
    return (await res.json()) as T;
  } catch {
    throw new SourceError("Источник вернул не JSON", "temporary");
  }
}

export function detectWorkFormat(...texts: (string | null | undefined)[]): "remote" | "hybrid" | "office" | null {
  const t = texts.filter(Boolean).join(" ").toLowerCase();
  if (/hybrid|гибрид/.test(t)) return "hybrid";
  if (/remote|удал[её]н|anywhere|work from home|wfh/.test(t)) return "remote";
  if (/on-?site|onsite|office|в офисе|офис/.test(t)) return "office";
  return null;
}
