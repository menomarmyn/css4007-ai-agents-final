import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { SOURCE_LABELS, getAdapter } from "@/sources/registry";
import { getSettings } from "@/core/state";
import { ScoreRing, Meta, fmtDate, fmtSalary, FORMAT_LABEL } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { queueVacancy, dismissVacancy, updateVacancyText, archiveVacancy, restoreVacancy } from "@/app/actions";
import { ARCHIVE_REASON_LABEL, type ArchiveReason } from "@/core/archive";
import { ExternalLink } from "lucide-react";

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

  return (
    <div className="space-y-4">
      <Link href="/vacancies" className="inline-flex items-center gap-1 pt-2 text-sm font-medium text-muted">Все вакансии</Link>
      <div className="card">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="display text-[22px] font-semibold leading-tight tracking-tight sm:text-[26px]">{v.title}</h1>
            <div className="mt-1.5 font-medium">{v.company || "Компания не указана"}</div>
            <Meta className="mt-1" items={[v.location, v.workFormat && FORMAT_LABEL[v.workFormat], v.employmentType]} />
            <div className="mt-3 text-[15px] font-semibold">{fmtSalary(v)}</div>
            <div className="mt-1 text-[13px] text-muted">{v.publishedAt ? `Опубликована ${fmtDate(v.publishedAt, s.timezone, false)}, найдена ${fmtDate(v.discoveredAt, s.timezone)}` : `Найдена ${fmtDate(v.discoveredAt, s.timezone)}`}</div>
          </div>
          <div className="flex flex-col items-center gap-1.5"><ScoreRing score={v.score} method={v.scoreMethod} size={76} /><span className="text-[11px] text-muted">{v.scoreMethod === "ai" ? "оценка AI" : v.scoreMethod ? "базовая" : "нет оценки"}</span></div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {links.map((l) => <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" className="btn"><ExternalLink size={14} />{SOURCE_LABELS[l.source] ?? l.source}</a>)}
          {app ? <Link href={`/queue?app=${app.id}`} className="btn-primary">Открыть заявку</Link> : <ActionButton action={queueVacancy.bind(null, id)} className="btn-primary">Подготовить отклик</ActionButton>}
          {v.status !== "dismissed" && v.status !== "archived" && <ActionButton action={dismissVacancy.bind(null, id)}>Скрыть</ActionButton>}
          {v.status === "archived" || v.status === "dismissed"
            ? <ActionButton action={restoreVacancy.bind(null, id)}>Вернуть в активные</ActionButton>
            : <ActionButton action={archiveVacancy.bind(null, id)}>В архив</ActionButton>}
        </div>
        {v.status === "archived" && (
          <p className="mt-3 text-sm text-muted">В архиве{v.archiveReason ? `: ${ARCHIVE_REASON_LABEL[v.archiveReason as ArchiveReason] ?? v.archiveReason}` : ""}{v.archivedAt ? `, ${fmtDate(v.archivedAt, s.timezone, false)}` : ""}</p>
        )}
        <p className="mt-3 text-xs text-muted">{links.map((l) => getAdapter(l.source)?.applyNote).filter(Boolean)[0]}</p>
      </div>

      {d && (
        <div className="card space-y-3">
          <div className="h2">Почему такая оценка</div>
          <p className="text-sm">{d.summary}</p>
          {Object.keys(d.breakdown ?? {}).length > 0 && (
            <div className="flex flex-wrap gap-2">{Object.entries(d.breakdown).map(([k, n]) => <span key={k} className="badge">{BREAKDOWN[k] ?? k}: {n}</span>)}</div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <List title="Совпадает" items={d.matched} tone="text-good" />
            <List title="Не хватает" items={d.missing} tone="text-warn" />
            <List title="Критичные требования" items={d.critical} tone="text-bad" />
            <List title="Риски" items={d.risks} tone="text-muted" />
          </div>
          {d.screeningChance && <p className="text-sm">Шанс первичного отбора (оценка AI, не статистика): <b>{d.screeningChance}</b></p>}
        </div>
      )}

      <form action={save} className="card space-y-3">
        <div className="h2">Описание</div>
        <p className="text-xs text-muted">Можно вставить полный текст вакансии (например, из LinkedIn) — оценка пересчитается.</p>
        <textarea name="description" defaultValue={v.description} rows={10} className="input font-mono text-xs" />
        <label className="label">Требования</label>
        <textarea name="requirements" defaultValue={v.requirements} rows={5} className="input font-mono text-xs" />
        <button className="btn-primary">Сохранить и переоценить</button>
      </form>
    </div>
  );
}

function List({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (!items?.length) return null;
  return <div><div className={`text-xs font-medium ${tone}`}>{title}</div><ul className="mt-1 list-disc pl-5 text-sm">{items.map((i, n) => <li key={n}>{i}</li>)}</ul></div>;
}
