import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";

const tone = (s: number) => (s >= 75 ? "var(--color-good)" : s >= 50 ? "var(--color-warn)" : "var(--color-bad)");

/** Match score as a ring: the fill is the score, the colour is the verdict. */
export function ScoreRing({ score, method, size = 48 }: { score: number | null; method?: string | null; size?: number }) {
  const r = 20, c = 2 * Math.PI * r;
  const label = score == null ? "Ещё не оценена" : `Совпадение ${score} из 100${method === "ai" ? ", оценка AI" : ", базовая оценка"}`;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} title={label} aria-label={label} role="img">
      <svg viewBox="0 0 48 48" width={size} height={size} className="-rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--color-sunken)" strokeWidth="4.5" />
        {score != null && <circle cx="24" cy="24" r={r} fill="none" stroke={tone(score)} strokeWidth="4.5" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />}
      </svg>
      <span className="display absolute inset-0 grid place-items-center font-semibold tabular-nums" style={{ fontSize: size * 0.3, color: score == null ? "var(--color-muted)" : tone(score) }}>
        {score ?? "–"}
      </span>
      {method === "ai" && <span className="absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-surface bg-accent px-1 text-[8px] font-bold leading-3 text-accent-ink">AI</span>}
    </div>
  );
}

/** @deprecated kept for compatibility */
export const ScoreBadge = ({ score, method }: { score: number | null; method?: string | null }) => <ScoreRing score={score} method={method} size={40} />;

export function Stat({ label, value, href, hint }: { label: string; value: ReactNode; href?: string; hint?: string }) {
  const body = (
    <div className="card h-full transition-colors hover:border-accent/40">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="display mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-5 py-10 text-center">
      <div className="font-semibold">{title}</div>
      {children && <div className="mx-auto mt-1.5 max-w-sm text-sm text-muted">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3 pt-2 md:mb-7">
      <div className="min-w-0">
        <h1 className="h1">{title}</h1>
        {subtitle && <div className="mt-1.5 text-sm text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Small facts under a title, wrapped as separate pieces (no "a · b · c" strings). */
export function Meta({ items, className }: { items: (string | null | undefined | false)[]; className?: string }) {
  const list = [...new Map((items.filter(Boolean) as string[]).map((t) => [t.trim().toLowerCase(), t.trim()])).values()];
  if (!list.length) return null;
  return <div className={clsx("flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-muted", className)}>{list.map((t, i) => <span key={i}>{t}</span>)}</div>;
}

export function fmtDate(d: Date | string | null | undefined, tz = "Asia/Almaty", withTime = true) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("ru-RU", { timeZone: tz, day: "numeric", month: "short", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(new Date(d));
}

export function fmtSalary(v: { salaryFrom: number | null; salaryTo: number | null; currency: string | null; salaryText: string | null }) {
  const n = (x: number) => x.toLocaleString("ru-RU");
  const cur = v.currency === "KZT" ? "₸" : v.currency === "USD" ? "$" : v.currency === "EUR" ? "€" : v.currency === "RUB" ? "₽" : v.currency ?? "";
  if (v.salaryFrom && v.salaryTo) return `${n(v.salaryFrom)}–${n(v.salaryTo)} ${cur}`.trim();
  if (v.salaryFrom) return `от ${n(v.salaryFrom)} ${cur}`.trim();
  if (v.salaryTo) return `до ${n(v.salaryTo)} ${cur}`.trim();
  return v.salaryText || "зарплата не указана";
}

export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

export const FORMAT_LABEL: Record<string, string> = { remote: "Удалённо", hybrid: "Гибрид", office: "Офис" };
