/** Accepts a pasted connection string even with "DATABASE_URL=" prefix, quotes, spaces or several lines. */
export function cleanDatabaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  const m = raw.match(/postgres(?:ql)?:\/\/[^\s"'`]+/);
  if (!m) return raw.trim();
  return m[0].replace(/([?&])channel_binding=[^&]*&?/, "$1").replace(/[?&]$/, "");
}
