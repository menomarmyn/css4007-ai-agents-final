import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { SOURCE_LABELS, getAdapter } from "@/sources/registry";
import { getSettings } from "@/core/state";
import { Meta, fmtDate, fmtSalary, FORMAT_LABEL } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { queueVacancy, dismissVacancy, updateVacancyText, archiveVacancy, restoreVacancy } from "@/app/actions";
import { ARCHIVE_REASON_LABEL, type ArchiveReason } from "@/core/archive";
import { ExternalLink, ArrowLeft, Check, AlertTriangle, Flame, ShieldAlert } from "lucide-react";

const BREAKDOWN: Record<string, string> = { skills: "Навыки", title: "Должность", level: "Уровень", salary: "Зарплата", location: "Локация", format: "Формат", language: "Языки", experience: "Опыт", goals: "Цели", languages: "Языки" };

export default async function VacancyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [v] = await db.select().from(schema.vacancies).where(eq(schema.vacancies.id, id));
  if (!v) notFound();
  const s = await getSettings();
  const links = await db.select().from(schema.vacancySources).where(eq(schema.vacancySources.vacancyId, id));
  const [app] = await db.select().from(schema.applications).where(eq(schema.applications.vacancyId, id));
  const d = v.scoreDetails;
  const save = updateVacancyText.bind(null, id);

  const sourceNote = links.map((l) => getAdapter(l.source)?.applyNote).filter(Boolean)[0];
  const scoreLook = v.score == null ? "bg-white/10 text-[#F5F8EF]" : v.score >= 75 ? "bg-lime text-forest" : v.score >= 50 ? "bg-mint text-forest" : "bg-white/10 text-[#F5F8EF]";
  const primary = app
    ? <Link href={`/queue?app=${app.id}`} className="btn-lime flex-1 sm:flex-none">Открыть заявку</Link>
    : <ActionButton action={queueVacancy.bind(null, id)} className="btn-lime flex-1 sm:flex-none">Подготовить отклик</ActionButton>;

  return (
    <div className="stagger space-y-4 pb-20 md:pb-0">
      <Link href="/vacancies" className="inline-flex min-h-10 items-center gap-1.5 rounded-full pr-3 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft size={17} />Все вакансии</Link>

      <section className="relative overflow-hidden rounded-[32px] bg-forest p-5 text-[#F5F8EF] sm:p-8">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-1.5">{links.map((l) => <span key={l.id} className="rounded-full bg-white/12 px-2.5 py-0.5 text-[12px] font-semibold">{SOURCE_LABELS[l.source] ?? l.source}</span>)}</div>
            <h1 className="display mt-3 text-[28px] font-extrabold leading-[1.05] tracking-[-0.04em] sm:text-[40px]">{v.title}</h1>
            <div className="mt-2 text-[16px] font-semibold text-mint">{v.company || "Компания не указана"}</div>
            <Meta className="mt-1 !text-[#F5F8EF]/70" items={[v.location, v.workFormat && FORMAT_LABEL[v.workFormat], v.employmentType]} />
          </div>
          <div className={`grid h-[84px] w-[84px] shrink-0 place-items-center rounded-[24px] sm:h-[104px] sm:w-[104px] ${scoreLook}`} role="img" aria-label={v.score == null ? "Ещё не оценена" : `Совпадение ${v.score} из 100`}>
            <div className="text-center leading-none"><div className="display text-[40px] font-extrabold tracking-[-0.06em] sm:text-[50px]">{v.score ?? "–"}</div><div className="mt-1 text-[10px] font-bold uppercase tracking-wider opacity-75">{v.scoreMethod === "ai" ? "AI-оценка" : v.scoreMethod ? "базовая" : "нет оценки"}</div></div>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-white/12 pt-4">
          <div><div className="display text-[20px] font-bold tracking-tight">{fmtSalary(v)}</div><div className="mt-0.5 text-[13px] text-[#F5F8EF]/65">{v.publishedAt ? `Опубликована ${fmtDate(v.publishedAt, s.timezone, false)}, найдена ${fmtDate(v.discoveredAt, s.timezone)}` : `Найдена ${fmtDate(v.discoveredAt, s.timezone)}`}</div></div>
          <div className="hidden gap-2 sm:flex">{primary}</div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        {links.map((l) => <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" className="btn"><ExternalLink size={14} />Открыть на {SOURCE_LABELS[l.source] ?? l.source}</a>)}
        {v.status !== "dismissed" && v.status !== "archived" && <ActionButton action={dismissVacancy.bind(null, id)}>Скрыть</ActionButton>}
        {v.status === "archived" || v.status === "dismissed"
          ? <ActionButton action={restoreVacancy.bind(null, id)}>Вернуть в активные</ActionButton>
          : <ActionButton action={archiveVacancy.bind(null, id)}>В архив</ActionButton>}
      </div>
      {v.status === "archived" && <p className="text-sm text-muted">В архиве{v.archiveReason ? `: ${ARCHIVE_REASON_LABEL[v.archiveReason as ArchiveReason] ?? v.archiveReason}` : ""}{v.archivedAt ? `, ${fmtDate(v.archivedAt, s.timezone, false)}` : ""}</p>}
      {sourceNote && <p className="text-xs text-muted">{sourceNote}</p>}

      {d && (
        <section className="card space-y-4">
          <div className="flex items-baseline justify-between gap-2"><h2 className="h2">Почему такая оценка</h2><span className="hand -rotate-3 text-[20px]">разбор</span></div>
          <p className="text-[15px]">{d.summary}</p>
          {Object.keys(d.breakdown ?? {}).length > 0 && (
            <div className="flex flex-wrap gap-2">{Object.entries(d.breakdown).map(([k, n]) => <span key={k} className="badge bg-mint text-forest">{BREAKDOWN[k] ?? k}: <b>{n}</b></span>)}</div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <List title="Совпадает" items={d.matched} icon={<Check size={14} strokeWidth={3} />} tone="bg-mint text-forest" />
            <List title="Не хватает" items={d.missing} icon={<AlertTriangle size={14} />} tone="bg-warn/12 text-warn" />
            <List title="Критичные требования" items={d.critical} icon={<Flame size={14} />} tone="bg-bad/10 text-bad" />
            <List title="Риски" items={d.risks} icon={<ShieldAlert size={14} />} tone="bg-sunken text-muted" />
          </div>
          {d.screeningChance && <p className="rounded-2xl bg-sunken px-4 py-3 text-sm">Шанс первичного отбора (оценка AI, не статистика): <b>{d.screeningChance}</b></p>}
        </section>
      )}

      <details className="card group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2"><h2 className="h2">Описание вакансии</h2><span className="text-[13px] font-semibold text-accent group-open:hidden">Показать</span></summary>
        <form action={save} className="mt-4 space-y-3">
          <p className="text-xs text-muted">Можно вставить полный текст вакансии (например, из LinkedIn) — оценка пересчитается.</p>
          <textarea name="description" defaultValue={v.description} rows={10} className="input text-[14px]" />
          <label className="label">Требования</label>
          <textarea name="requirements" defaultValue={v.requirements} rows={5} className="input text-[14px]" />
          <button className="btn-primary">Сохранить и переоценить</button>
        </form>
      </details>

      <div className="fixed inset-x-3 bottom-[calc(max(.75rem,env(safe-area-inset-bottom))+80px)] z-20 flex rounded-full bg-forest p-1.5 shadow-[0_14px_34px_-10px_rgba(8,72,45,.55)] sm:hidden">{primary}</div>
    </div>
  );
}

function List({ title, items, tone, icon }: { title: string; items: string[]; tone: string; icon: React.ReactNode }) {
  if (!items?.length) return null;
  return (
    <div className="rounded-2xl border border-line p-3.5">
      <div className="mb-2 text-[13px] font-semibold text-muted">{title}</div>
      <ul className="space-y-1.5 text-sm">{items.map((i, n) => <li key={n} className="flex gap-2"><span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${tone}`}>{icon}</span><span>{i}</span></li>)}</ul>
    </div>
  );
}
