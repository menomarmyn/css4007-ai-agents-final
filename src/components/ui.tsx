import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";

export function ScoreBadge({ score, method }: { score: number | null; method?: string | null }) {
  if (score == null) return <span className="badge">—</span>;
  const tone = score >= 75 ? "bg-good/10 text-good border-good/30" : score >= 50 ? "bg-warn/10 text-warn border-warn/30" : "bg-bad/10 text-bad border-bad/30";
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums", tone)} title={method === "ai" ? "Оценка AI" : "Базовая оценка (без AI)"}>
      {score}{method === "heuristic" && <span className="font-normal opacity-70">·б</span>}
    </span>
  );
}

export function Stat({ label, value, href, hint }: { label: string; value: ReactNode; href?: string; hint?: string }) {
  const body = (
    <div className="card h-full transition hover:border-accent/40">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card text-center">
      <div className="font-medium">{title}</div>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function fmtDate(d: Date | string | null | undefined, tz = "Asia/Almaty", withTime = true) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("ru-RU", { timeZone: tz, day: "2-digit", month: "short", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(new Date(d));
}

export function fmtSalary(v: { salaryFrom: number | null; salaryTo: number | null; currency: string | null; salaryText: string | null }) {
  const n = (x: number) => x.toLocaleString("ru-RU");
  if (v.salaryFrom || v.salaryTo) return `${v.salaryFrom ? "от " + n(v.salaryFrom) : ""}${v.salaryTo ? " до " + n(v.salaryTo) : ""} ${v.currency ?? ""}`.trim();
  return v.salaryText || "не указана";
}

export const FORMAT_LABEL: Record<string, string> = { remote: "Удалённо", hybrid: "Гибрид", office: "Офис" };
