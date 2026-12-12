import Link from "next/link";
import { asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { APPLICATION_STATUSES } from "@/db/schema";
import { STATUS_LABELS } from "@/core/applications";
import { getSettings } from "@/core/state";
import { PageHeader, Empty, ScoreBadge, fmtDate, plural } from "@/components/ui";
import { StatusSelect } from "@/components/status-select";
import { ActionButton } from "@/components/action-button";
import { addReminder, completeReminder, logMessage } from "@/app/actions";

export default async function Tracker({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = await getSettings();
  const A = schema.applications;
  const counts = await db.select({ st: A.status, n: sql<number>`count(*)::int` }).from(A).groupBy(A.status);
  const status = sp.status && (APPLICATION_STATUSES as readonly string[]).includes(sp.status) ? sp.status : undefined;
  const apps = await db.select().from(A).where(status ? eq(A.status, status as never) : sql`${A.status} <> 'archived'`).orderBy(desc(A.updatedAt)).limit(200);
  const vIds = apps.map((a) => a.vacancyId);
  const vacs = vIds.length ? await db.select().from(schema.vacancies).where(inArray(schema.vacancies.id, vIds)) : [];
  const aIds = apps.map((a) => a.id);
  const events = aIds.length ? await db.select().from(schema.applicationEvents).where(inArray(schema.applicationEvents.applicationId, aIds)).orderBy(desc(schema.applicationEvents.id)) : [];
  const msgs = aIds.length ? await db.select().from(schema.messages).where(inArray(schema.messages.applicationId, aIds)).orderBy(asc(schema.messages.createdAt)) : [];
  const reminders = await db.select().from(schema.reminders).where(isNull(schema.reminders.doneAt)).orderBy(asc(schema.reminders.dueAt)).limit(50);
  const total = counts.reduce((a, c) => a + c.n, 0);

  return (
    <div>
      <PageHeader title="Трекер" note="всё под контролем" subtitle={`${total} ${plural(total, "заявка", "заявки", "заявок")} за всё время`} />
      <nav aria-label="Статусы" className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        <Link href="/tracker" aria-current={!status ? "true" : undefined} className="chip">Все активные</Link>
        {APPLICATION_STATUSES.map((st) => { const n = counts.find((c) => c.st === st)?.n ?? 0; return <Link key={st} href={`/tracker?status=${st}`} aria-current={status === st ? "true" : undefined} className={`chip ${n === 0 && status !== st ? "opacity-55" : ""}`}>{STATUS_LABELS[st]}{n > 0 && <span className="rounded-full bg-current/10 px-1.5 text-[11px] font-bold">{n}</span>}</Link>; })}
      </nav>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="stagger space-y-3 lg:col-span-2">
          {apps.length === 0 && <Empty title="Нет заявок с этим статусом" />}
          {apps.map((a) => {
            const v = vacs.find((x) => x.id === a.vacancyId)!;
            const ev = events.filter((e) => e.applicationId === a.id);
            const ms = msgs.filter((m) => m.applicationId === a.id);
            return (
              <details key={a.id} className="card lift group" open={sp.app === a.id}>
                <summary className="flex cursor-pointer list-none items-start gap-3">
                  <ScoreBadge score={v.score} method={v.scoreMethod} />
                  <div className="min-w-0 flex-1"><div className="display text-[16px] font-bold leading-snug tracking-[-0.015em]">{v.title}</div><div className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-muted"><span className="font-medium text-ink">{v.company}</span><span>обновлено {fmtDate(a.updatedAt, s.timezone)}</span></div></div>
                  <span className={`badge shrink-0 ${["interview", "offer"].includes(a.status) ? "bg-lime text-forest" : ["response", "test_task"].includes(a.status) ? "bg-mint text-forest" : ["rejected", "archived"].includes(a.status) ? "" : "bg-sunken text-ink"}`}>{STATUS_LABELS[a.status]}</span>
                </summary>
                <div className="mt-4 space-y-4 border-t border-line pt-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><span className="text-muted">Статус:</span><StatusSelect id={a.id} value={a.status} /><Link href={`/vacancies/${v.id}`} className="btn text-xs">Вакансия</Link>{["awaiting_approval", "manual_required", "ready"].includes(a.status) && <Link href={`/queue?app=${a.id}`} className="btn text-xs">В очередь</Link>}</div>
                  {a.submittedAt && <p className="text-muted">Отправлено: {fmtDate(a.submittedAt, s.timezone)} ({a.submissionRef === "confirmed-by-user" ? "подтверждено вами" : a.submissionRef})</p>}
                  {a.notes && <p><span className="text-muted">Заметки:</span> {a.notes}</p>}
                  <div>
                    <div className="label">Переписка (записывается вручную — автоматическое чтение чатов площадок пока не подключено)</div>
                    {ms.map((m) => <div key={m.id} className={`mt-1 rounded-xl px-3 py-2 ${m.direction === "in" ? "mr-8 bg-mint/60" : "ml-8 border border-line"}`}><span className="text-xs text-muted">{m.direction === "in" ? "Работодатель" : "Я"} · {fmtDate(m.createdAt, s.timezone)}</span><div className="whitespace-pre-wrap">{m.body}</div></div>)}
                    <form action={logMessage.bind(null, a.id)} className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <select name="direction" className="input sm:w-40"><option value="in">Ответ работодателя</option><option value="out">Моё сообщение</option></select>
                      <input name="body" placeholder="Текст сообщения" className="input" />
                      <button className="btn">Записать</button>
                    </form>
                  </div>
                  <div><div className="label">История</div><ul className="space-y-0.5 text-xs text-muted">{ev.map((e) => <li key={e.id}>{fmtDate(e.createdAt, s.timezone)} — {e.toStatus ? STATUS_LABELS[e.toStatus as never] : ""} {e.note && `· ${e.note}`} {e.actor === "agent" && "(агент)"}</li>)}</ul></div>
                </div>
              </details>
            );
          })}
        </div>

        <div id="reminders" className="card h-fit lg:sticky lg:top-8">
          <div className="h2 mb-3">Напоминания</div>
          <ul className="space-y-2 text-sm">
            {reminders.map((r) => (
              <li key={r.id} className="flex items-start gap-2">
                <div className="flex-1"><div className={r.dueAt < new Date() ? "text-bad" : ""}>{r.title}</div><div className="text-xs text-muted">{fmtDate(r.dueAt, s.timezone)}</div></div>
                <ActionButton action={completeReminder.bind(null, r.id)} className="btn text-xs">Готово</ActionButton>
              </li>
            ))}
            {reminders.length === 0 && <li className="text-muted">Нет активных напоминаний.</li>}
          </ul>
          <form action={addReminder} className="mt-4 space-y-2 border-t border-line pt-4">
            <input name="title" placeholder="Например: написать рекрутеру" className="input" required />
            <select name="kind" className="input"><option value="follow_up">Follow-up</option><option value="check_status">Проверить статус</option><option value="interview_prep">Подготовка к интервью</option><option value="test_task">Тестовое задание</option><option value="reply">Ответить рекрутеру</option></select>
            <select name="applicationId" className="input"><option value="">Без привязки к заявке</option>{apps.map((a) => <option key={a.id} value={a.id}>{vacs.find((v) => v.id === a.vacancyId)?.title}</option>)}</select>
            <input name="dueAt" type="datetime-local" className="input" required />
            <button className="btn-primary w-full">Добавить</button>
            <p className="text-xs text-muted">Время — в часовом поясе вашего устройства.</p>
          </form>
        </div>
      </div>
    </div>
  );
}
