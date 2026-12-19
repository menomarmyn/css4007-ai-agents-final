/* Pure helpers of the background worker (unit-tested in app/tests/extension.test.ts). */

export const DEFAULTS = { baseUrl: "", token: "", autoSubmit: true, minDelaySec: 60, maxDelaySec: 150 };
/** a job tab that has not reported within this time is closed and counted as failed */
export const JOB_TIMEOUT_MS = 3 * 60 * 1000;
/** how many page loads in one tab may ask for the same job (hh navigates to a separate response page) */
export const MAX_LOADS_PER_JOB = 4;

export function normalizeBaseUrl(raw) {
  const s = String(raw || "").trim().replace(/\/+$/, "");
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) return null;
  return u.origin;
}

/** Random pause between applications, within the user's bounds (never below 30 s). */
export function nextDelaySec(min, max, rnd = Math.random) {
  const lo = Math.max(30, Number(min) || DEFAULTS.minDelaySec);
  const hi = Math.max(lo, Number(max) || DEFAULTS.maxDelaySec);
  return Math.round(lo + (hi - lo) * rnd());
}

/** Outcomes the server understands; dry_run is local only. */
export const SERVER_OUTCOMES = ["submitted", "already_applied", "needs_manual", "failed"];

/** Some failures mean the whole run must stop (not just this vacancy). */
export function stopReasonFor(result) {
  if (result.outcome === "failed" && /^not_logged_in/.test(result.detail || "")) return result.detail.replace(/^not_logged_in:\s*/, "");
  return null;
}

/** Which site script handles a URL. */
export function siteOf(url) {
  try {
    const h = new URL(url).hostname;
    if (/(^|\.)hh\.(kz|ru)$/.test(h)) return "hh";
    if (/(^|\.)linkedin\.com$/.test(h)) return "linkedin";
  } catch { /* not a url */ }
  return null;
}

export function today() { return new Date().toISOString().slice(0, 10); }

export function pushLog(log, line, max = 40) {
  return [{ at: new Date().toISOString(), ...line }, ...(log || [])].slice(0, max);
}
