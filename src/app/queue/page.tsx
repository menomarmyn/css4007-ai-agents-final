import { and, desc, inArray, isNull, lte, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { getAdapter, SOURCE_LABELS } from "@/sources/registry";
import { getSettings } from "@/core/state";
import { PageHeader, Empty } from "@/components/ui";
import { QueueList, type QueueItem } from "@/components/queue-list";

export default async function Queue() {
  const s = await getSettings();
  const A = schema.applications;
  const apps = await db.select().from(A)
    .where(and(inArray(A.status, ["awaiting_approval", "ready", "manual_required"]), or(isNull(A.snoozedUntil), lte(A.snoozedUntil, new Date()))))
    .orderBy(desc(A.createdAt)).limit(100);
  const vIds = apps.map((a) => a.vacancyId);
  const vacs = vIds.length ? await db.select().from(schema.vacancies).where(inArray(schema.vacancies.id, vIds)) : [];
  const links = vIds.length ? await db.select().from(schema.vacancySources).where(inArray(schema.vacancySources.vacancyId, vIds)) : [];
  const rIds = apps.map((a) => a.resumeId).filter(Boolean) as string[];
  const resumes = rIds.length ? await db.select({ id: schema.resumes.id, title: schema.resumes.title, text: schema.resumes.text }).from(schema.resumes).where(inArray(schema.resumes.id, rIds)) : [];
  const items: QueueItem[] = apps.map((a) => {
    const v = vacs.find((x) => x.id === a.vacancyId)!;
    const l = links.filter((x) => x.vacancyId === a.vacancyId);
    const auto = l.find((x) => getAdapter(x.source)?.capabilities.apply);
    const primary = auto ?? l[0];
    const r = resumes.find((x) => x.id === a.resumeId);
    return {
      id: a.id, status: a.status, vacancyId: v.id, title: v.title, company: v.company, score: v.score, scoreMethod: v.scoreMethod,
      fitSummary: a.fitSummary || v.scoreDetails?.summary || "", risks: [...(v.scoreDetails?.critical ?? []), ...(v.scoreDetails?.risks ?? [])],
      coverLetter: a.coverLetter, recruiterMessage: a.recruiterMessage, notes: a.notes, highlights: a.highlights, qa: a.qa,
      resumeTitle: r?.title ?? "Нет резюме", resumeText: r?.text ?? "", materialsMethod: a.materialsMethod,
      sources: l.map((x) => ({ label: SOURCE_LABELS[x.source] ?? x.source, url: x.applyUrl ?? x.url })),
      canAutoSubmit: Boolean(auto), applyNote: getAdapter(primary?.source ?? "")?.applyNote ?? "",
      openUrl: primary?.applyUrl ?? primary?.url ?? "",
    };
  });
  const pending = items.filter((i) => i.status !== "manual_required");
  const manual = items.filter((i) => i.status === "manual_required");
  return (
    <div>
      <PageHeader title="Очередь откликов" subtitle={`Режим: ${{ manual: "ручной — агент только готовит материалы", confirm: "с подтверждением", auto: "автоматический (только для источников с поддержкой подачи)" }[s.applyMode]}`} />
      {items.length === 0 ? <Empty title="Очередь пуста">Сюда попадают вакансии с баллом от {s.autoQueueMinScore} или добавленные вручную.</Empty> : (
        <QueueList pending={pending} manual={manual} applyMode={s.applyMode} />
      )}
    </div>
  );
}
