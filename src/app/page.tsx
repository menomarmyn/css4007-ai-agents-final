import Link from "next/link";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings, ensureSources } from "@/core/state";
import { monthSpendUsd, aiConfigured } from "@/core/ai";
import { runSearchNow, setPaused, resolveErrors } from "./actions";
import { ActionButton } from "@/components/action-button";
import { workerAliveSince } from "@/lib/heartbeat";
import { inlineJobs } from "@/core/queue";
import { PageHeader, Stat, fmtDate } from "@/components/ui";
import { Play, Pause, Search, Inbox, MessageSquare } from "lucide-react";

const count = sql<number>`count(*)::int`;

export default async function Dashboard() {
  const s = await getSettings();
  const sources = await ensureSources();
  const since = s.lastSuccessfulSearchAt ?? new Date(Date.now() - 86400000);
  const A = schema.applications;
  const [[newV], [high], [awaiting], [submitted], [replies], [interviews], [followups], errors, activity, [running], spend, [hb]] = await Promise.all([
    db.select({ n: count }).from(schema.vacancies).where(and(eq(schema.vacancies.seen, false), inArray(schema.vacancies.status, ["new", "analyzing", "scored"]))),
    db.select({ n: count }).from(schema.vacancies).where(and(gte(schema.vacancies.score, s.highMatchScore), inArray(schema.vacancies.status, ["scored"]))),
    db.select({ n: count }).from(A).where(eq(A.status, "awaiting_approval")),
    db.select({ n: count }).from(A).where(eq(A.status, "submitted")),
    db.select({ n: count }).from(A).where(eq(A.status, "response")),
    db.select({ n: count }).from(A).where(eq(A.status, "interview")),
    db.select({ n: count }).from(schema.reminders).where(isNull(schema.reminders.doneAt)),
    db.select().from(schema.activityLog).where(and(eq(schema.activityLog.level, "error"), eq(schema.activityLog.resolved, false))).orderBy(desc(schema.activityLog.id)).limit(5),
    db.select().from(schema.activityLog).where(sql`${schema.activityLog.kind} <> 'heartbeat'`).orderBy(desc(schema.activityLog.id)).limit(8),
    db.select().from(schema.searchRuns).where(eq(schema.searchRuns.status, "running")).limit(1),
    monthSpendUsd(),
    db.select({ t: sql<Date | null>`max(created_at)` }).from(schema.activityLog).where(eq(schema.activityLog.kind, "heartbeat")),
  ]);
  void since;
  const enabled = sources.filter((x) => x.enabled);
  const workerAlive = workerAliveSince(hb?.t);
  const tz = s.timezone;

  return (
    <div>
      <PageHeader
        title="Главная"
        subtitle={<span className="flex flex-wrap items-center gap-2">
          <span className={`inline-block h-2 w-2 rounded-full ${s.agentPaused ? "bg-warn" : workerAlive ? "bg-good" : "bg-bad"}`} />
          {s.agentPaused ? "Агент на паузе" : workerAlive ? "Агент работает" : "Фоновый процесс не отвечает"}
          {running && <span className="badge">идёт поиск…</span>}
        </span>}
        actions={<>
          <ActionButton action={runSearchNow} className="btn-primary"><Search size={16} />Запустить поиск</ActionButton>
          {s.agentPaused
            ? <ActionButton action={setPaused.bind(null, false)}><Play size={16} />Продолжить</ActionButton>
            : <ActionButton action={setPaused.bind(null, true)} className="btn-danger"><Pause size={16} />Пауза</ActionButton>}
        </>}
      />

      {enabled.length === 0 && (
        <div className="card mb-4 border-accent/40 bg-accent-soft/40 text-sm">
          <b>Начните с настройки:</b> заполните <Link className="text-accent underline" href="/profile">профиль</Link> (желаемые должности, навыки, город) и включите хотя бы один <Link className="text-accent underline" href="/sources">источник</Link>.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <Stat label="Новые вакансии" value={newV.n} href="/vacancies?unseen=1" />
        <Stat label="Высокое совпадение" value={high.n} href={`/vacancies?min=${s.highMatchScore}`} hint={`от ${s.highMatchScore} баллов`} />
        <Stat label="Ждут одобрения" value={awaiting.n} href="/queue" />
        <Stat label="Отправлено" value={submitted.n} href="/tracker?status=submitted" hint="подтверждённые" />
        <Stat label="Ответы работодателей" value={replies.n} href="/tracker?status=response" />
        <Stat label="Собеседования" value={interviews.n} href="/tracker?status=interview" />
        <Stat label="Follow-up задачи" value={followups.n} href="/tracker#reminders" />
        <Stat label="AI в этом месяце" value={`$${spend.toFixed(2)}`} hint={aiConfigured() ? `бюджет $${s.aiMonthlyBudgetUsd}` : "AI-ключ не подключён"} href="/settings" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-1">
          <div className="h2 mb-3">Расписание</div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-muted">Последний успешный поиск</dt><dd>{fmtDate(s.lastSuccessfulSearchAt, tz)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Следующий поиск</dt><dd>{s.agentPaused ? "на паузе" : fmtDate(s.nextSearchAt, tz)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Интервал</dt><dd>{s.searchIntervalMinutes} мин</dd></div>
            {inlineJobs() && <div className="flex justify-between gap-2"><dt className="text-muted">Фоновый агент</dt><dd>запуск каждые ~30 мин</dd></div>}
            <div className="flex justify-between gap-2"><dt className="text-muted">Последний запуск агента</dt><dd>{fmtDate(hb?.t, tz)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Активных источников</dt><dd>{enabled.length}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Режим подачи</dt><dd>{{ manual: "Ручной", confirm: "С подтверждением", auto: "Автоматический" }[s.applyMode]}</dd></div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/vacancies" className="btn"><Search size={15} />Вакансии</Link>
            <Link href="/queue" className="btn"><Inbox size={15} />Очередь</Link>
            <Link href="/tracker?status=response" className="btn"><MessageSquare size={15} />Ответы</Link>
          </div>
        </div>

        <div className="card lg:col-span-2">
          <div className="mb-3 flex items-center justify-between"><div className="h2">Требует внимания</div>
            {errors.length > 0 && <ActionButton action={resolveErrors} className="btn text-xs">Отметить решёнными</ActionButton>}</div>
          {errors.length === 0 ? <p className="text-sm text-muted">Ошибок нет.</p> : (
            <ul className="space-y-2 text-sm">{errors.map((e) => <li key={e.id} className="rounded-xl border border-bad/30 bg-bad/5 px-3 py-2"><span className="text-muted">{fmtDate(e.createdAt, tz)} · </span>{e.message}</li>)}</ul>
          )}
          <div className="h2 mb-2 mt-5">Активность агента</div>
          <ul className="divide-y divide-line text-sm">
            {activity.map((a) => <li key={a.id} className="flex gap-3 py-2"><span className="w-24 shrink-0 text-muted">{fmtDate(a.createdAt, tz)}</span><span className={a.level === "error" ? "text-bad" : a.level === "warn" ? "text-warn" : ""}>{a.message}</span></li>)}
            {activity.length === 0 && <li className="py-2 text-muted">Пока нет событий.</li>}
          </ul>
          <Link href="/activity" className="mt-2 inline-block text-sm text-accent">Весь журнал →</Link>
        </div>
      </div>
    </div>
  );
}
