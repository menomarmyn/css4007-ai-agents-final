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

/** Match score as a tile with the number large — the same shape as the cards on the landing page. */
export function ScoreTile({ score, method, size = 52 }: { score: number | null; method?: string | null; size?: number }) {
  const label = score == null ? "Ещё не оценена" : `Совпадение ${score} из 100${method === "ai" ? ", оценка AI" : ", базовая оценка"}`;
  const look = score == null ? "bg-sunken text-muted" : score >= 75 ? "bg-forest text-lime" : score >= 50 ? "bg-mint text-forest" : "bg-sunken text-muted";
  return (
    <div role="img" aria-label={label} title={label} className={clsx("relative grid shrink-0 place-items-center rounded-[16px]", look)} style={{ width: size, height: size }}>
      <span className="display font-extrabold tabular-nums tracking-[-0.05em]" style={{ fontSize: size * 0.42, lineHeight: 1 }}>{score ?? "–"}</span>
      {method === "ai" && <span className="absolute -bottom-1 -right-1 rounded-full border-2 border-surface bg-lime px-1 text-[8px] font-extrabold leading-3 text-forest">AI</span>}
    </div>
  );
}

/** @deprecated kept for compatibility */
export const ScoreBadge = ({ score, method }: { score: number | null; method?: string | null }) => <ScoreTile score={score} method={method} size={46} />;

export function Stat({ label, value, href, hint }: { label: string; value: ReactNode; href?: string; hint?: string }) {
  const body = (
    <div className="card lift h-full">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="display mt-1 text-[28px] font-extrabold tracking-[-0.04em] tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-[24px] border-2 border-dashed border-accent/25 px-5 py-12 text-center">
      <svg aria-hidden viewBox="0 0 64 64" className="mx-auto mb-3 h-12 w-12"><circle cx="32" cy="20" r="7" fill="var(--color-lime)" /><path d="M17 36c3 9 9 13 15 13s12-4 15-13" fill="none" stroke="var(--color-accent)" strokeWidth="6" strokeLinecap="round" /></svg>
      <div className="display text-[19px] font-bold tracking-tight">{title}</div>
      {children && <div className="mx-auto mt-1.5 max-w-sm text-sm text-muted">{children}</div>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/** Page title in the landing style: big tight display type, optional handwritten note. */
export function PageHeader({ title, subtitle, actions, note }: { title: string; subtitle?: ReactNode; actions?: ReactNode; note?: string }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3 pt-2 md:mb-8">
      <div className="min-w-0">
        <h1 className="h1">{title}{note && <span className="hand ml-2 inline-block -rotate-6 align-top text-[22px] tracking-normal sm:text-[26px]">{note}</span>}</h1>
        {subtitle && <div className="mt-2 text-[15px] text-muted">{subtitle}</div>}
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
