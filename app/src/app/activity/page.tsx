import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "@/core/state";
import { markNotificationsRead } from "@/app/actions";
import { ActionButton } from "@/components/action-button";
import { PageHeader, fmtDate } from "@/components/ui";
import { SOURCE_LABELS } from "@/sources/registry";

export default async function Activity() {
  const s = await getSettings();
  const [notes, log, runs, stats] = await Promise.all([
    db.select().from(schema.notifications).orderBy(desc(schema.notifications.id)).limit(50),
    db.select().from(schema.activityLog).where(sql`${schema.activityLog.kind} <> 'heartbeat'`).orderBy(desc(schema.activityLog.id)).limit(100),
    db.select().from(schema.searchRuns).orderBy(desc(schema.searchRuns.id)).limit(10),
    db.execute(sql`select
      (select count(*) from vacancies)::int as found,
      (select count(*) from vacancies where score >= ${s.autoQueueMinScore})::int as matching,
      (select count(*) from applications)::int as prepared,
      (select count(*) from applications where submitted_at is not null)::int as submitted,
      (select count(*) from applications where status in ('response','interview','test_task','offer'))::int as responses,
      (select count(*) from applications where status = 'interview')::int as interviews,
      (select count(*) from applications where status = 'rejected')::int as rejections,
      (select coalesce(sum(cost_usd),0) from ai_usage)::float as ai_total`),
  ]);
  const st = stats.rows[0] as Record<string, number>;
  const bySource = await db.execute(sql`select vs.source, count(distinct v.id)::int as found, count(distinct a.id)::int as apps,
      count(distinct a.id) filter (where a.status in ('response','interview','test_task','offer'))::int as responses
    from vacancy_sources vs join vacancies v on v.id = vs.vacancy_id left join applications a on a.vacancy_id = v.id group by vs.source order by 2 desc`);
  return (
    <div className="space-y-4">
      <PageHeader title="События" subtitle="Что делал агент и как идёт поиск" />
      <div className="card">
        <div className="h2 mb-3">Аналитика (фактические данные из базы)</div>
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[["Найдено вакансий", st.found], ["Подходит по баллу", st.matching], ["Подготовлено заявок", st.prepared], ["Отправлено (подтверждено)", st.submitted], ["Ответов", st.responses], ["Собеседований", st.interviews], ["Отказов", st.rejections], ["AI всего, $", Number(st.ai_total).toFixed(3)]].map(([l, v]) => <div key={l as string}><div className="text-muted">{l}</div><div className="text-lg font-semibold tabular-nums">{v}</div></div>)}
        </div>
        <table className="mt-4 w-full text-sm"><thead className="text-left text-xs text-muted"><tr><th className="py-1">Источник</th><th>Вакансий</th><th>Заявок</th><th>Ответов</th></tr></thead>
          <tbody>{(bySource.rows as { source: string; found: number; apps: number; responses: number }[]).map((r) => <tr key={r.source} className="border-t border-line"><td className="py-1">{SOURCE_LABELS[r.source] ?? r.source}</td><td>{r.found}</td><td>{r.apps}</td><td>{r.responses}</td></tr>)}</tbody></table>
        <p className="mt-2 text-xs text-muted">Выводы о вероятности трудоустройства не делаются: для этого нужно больше данных.</p>
      </div>

      <div className="card">
        <div className="mb-3 flex items-center justify-between"><div className="h2">Уведомления</div><ActionButton action={markNotificationsRead} className="btn text-xs">Прочитать все</ActionButton></div>
        <ul className="divide-y divide-line text-sm">{notes.map((n) => <li key={n.id} className={`py-2 ${n.readAt ? "text-muted" : ""}`}><span className="text-xs text-muted">{fmtDate(n.createdAt, s.timezone)} · </span>{n.url ? <Link href={n.url} className="hover:text-accent">{n.title}</Link> : n.title}{n.body && <div className="text-xs text-muted">{n.body}</div>}</li>)}
          {notes.length === 0 && <li className="py-2 text-muted">Пока нет уведомлений.</li>}</ul>
      </div>

      <div className="card">
        <div className="h2 mb-3">Последние запуски поиска</div>
        <ul className="space-y-2 text-sm">{runs.map((r) => (
          <li key={r.id} className="rounded-xl border border-line px-3 py-2">
            <div>{fmtDate(r.startedAt, s.timezone)} · {r.trigger} · <b>{r.status}</b> · найдено {r.found}, новых {r.created}, объединено {r.merged}</div>
            <div className="mt-1 flex flex-wrap gap-1.5">{Object.entries(r.perSource).map(([k, v]) => <span key={k} className={`badge ${v.status === "error" ? "border-bad/40 text-bad" : ""}`} title={v.error}>{k}: {v.status === "ok" ? v.found : v.status}</span>)}</div>
          </li>))}
          {runs.length === 0 && <li className="text-muted">Поиск ещё не запускался.</li>}</ul>
      </div>

      <div className="card">
        <div className="h2 mb-3">Журнал действий</div>
        <ul className="divide-y divide-line text-sm">{log.map((a) => <li key={a.id} className="flex gap-3 py-1.5"><span className="w-28 shrink-0 text-xs text-muted">{fmtDate(a.createdAt, s.timezone)}</span><span className={a.level === "error" ? "text-bad" : a.level === "warn" ? "text-warn" : ""}>{a.message}</span></li>)}</ul>
      </div>
    </div>
  );
}
