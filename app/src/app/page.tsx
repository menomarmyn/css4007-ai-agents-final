import Link from "next/link";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { Check, Pause, Play, Search } from "lucide-react";
import { db, schema } from "@/db";
import { getProfile, getSettings, ensureSources } from "@/core/state";
import { monthSpendUsd, aiConfigured } from "@/core/ai";
import { inlineJobs } from "@/core/queue";
import { workerAliveSince } from "@/lib/heartbeat";
import { runSearchNow, setPaused, resolveErrors } from "./actions";
import { ActionButton } from "@/components/action-button";
import { Logo } from "@/components/nav";
import { fmtDate, plural } from "@/components/ui";

const count = sql<number>`count(*)::int`;

export default async function Dashboard() {
  const s = await getSettings();
  const p = await getProfile();
  const sources = await ensureSources();
  const A = schema.applications, V = schema.vacancies;
  const [[found], [matching], [awaiting], [submitted], [replies], [interviews], [high], [manual], dueReminders, errors, activity, [running], spend, [hb]] = await Promise.all([
    db.select({ n: count }).from(V).where(inArray(V.status, ["new", "analyzing", "scored"])),
    db.select({ n: count }).from(V).where(and(gte(V.score, s.autoQueueMinScore), inArray(V.status, ["scored"]))),
    db.select({ n: count }).from(A).where(eq(A.status, "awaiting_approval")),
    db.select({ n: count }).from(A).where(isNotNull(A.submittedAt)),
    db.select({ n: count }).from(A).where(inArray(A.status, ["response", "interview", "test_task", "offer"])),
    db.select({ n: count }).from(A).where(inArray(A.status, ["interview", "offer"])),
    db.select({ n: count }).from(V).where(and(gte(V.score, s.highMatchScore), eq(V.seen, false), inArray(V.status, ["scored"]))),
    db.select({ n: count }).from(A).where(eq(A.status, "manual_required")),
    db.select().from(schema.reminders).where(and(isNull(schema.reminders.doneAt), lte(schema.reminders.dueAt, new Date(Date.now() + 86400000)))).orderBy(schema.reminders.dueAt).limit(4),
    db.select({ message: schema.activityLog.message, n: count, last: sql<Date>`max(${schema.activityLog.createdAt})` }).from(schema.activityLog).where(and(eq(schema.activityLog.level, "error"), eq(schema.activityLog.resolved, false))).groupBy(schema.activityLog.message).orderBy(sql`max(${schema.activityLog.createdAt}) desc`).limit(4),
    db.select().from(schema.activityLog).where(sql`${schema.activityLog.kind} not in ('heartbeat')`).orderBy(desc(schema.activityLog.id)).limit(6),
    db.select().from(schema.searchRuns).where(eq(schema.searchRuns.status, "running")).limit(1),
    monthSpendUsd(),
    db.select({ t: sql<Date | null>`max(created_at)` }).from(schema.activityLog).where(eq(schema.activityLog.kind, "heartbeat")),
  ]);
  const tz = s.timezone;
  const alive = workerAliveSince(hb?.t);
  const enabled = sources.filter((x) => x.enabled);
  const profileReady = p.desiredTitles.length > 0 && p.skills.length > 0;
  const setupDone = profileReady && enabled.length > 0 && !!s.lastSuccessfulSearchAt;

  const toDo = awaiting.n + manual.n;
  const hero = !setupDone
    ? { title: "Настроим агента под вас", text: "Три шага — и он начнёт искать вакансии сам, даже когда телефон выключен.", href: null }
    : toDo > 0
      ? { title: `${toDo} ${plural(toDo, "отклик ждёт", "отклика ждут", "откликов ждут")} вас`, text: manual.n ? `Из них ${manual.n} нужно завершить на сайте работодателя — письмо уже готово.` : "Письма подготовлены. Проверьте и одобрите.", href: "/queue" }
      : found.n === 0
        ? { title: "Ждём первые вакансии", text: "Как только придут письма-подписки или найдутся вакансии в источниках, они появятся здесь.", href: null }
      : high.n > 0
        ? { title: `${high.n} ${plural(high.n, "новая вакансия подходит", "новые вакансии подходят", "новых вакансий подходят")}`, text: `Совпадение от ${s.highMatchScore} баллов.`, href: `/vacancies?min=${s.highMatchScore}` }
        : { title: "Всё разобрано", text: s.agentPaused ? "Агент на паузе — новые вакансии не ищутся." : `Следующий поиск — ${fmtDate(s.nextSearchAt, tz)}.`, href: null };

  const funnel = [
    { label: "Найдено", n: found.n, href: "/vacancies" },
    { label: "Подходят", n: matching.n, href: `/vacancies?min=${s.autoQueueMinScore}` },
    { label: "Ждут решения", n: awaiting.n + manual.n, href: "/queue" },
    { label: "Отправлено", n: submitted.n, href: "/tracker?status=submitted" },
    { label: "Ответили", n: replies.n, href: "/tracker?status=response" },
    { label: "Интервью", n: interviews.n, href: "/tracker?status=interview" },
  ];

  const status = s.agentPaused ? { t: "На паузе", c: "bg-warn" } : alive ? { t: running ? "Ищет вакансии" : "Работает", c: "bg-good" } : { t: "Не отвечает", c: "bg-bad" };

  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex items-center justify-between pt-1 md:hidden">
        <div className="flex items-center gap-2.5"><Logo size={28} /><span className="display text-[15px] font-semibold">Job Agent</span></div>
        <StatusPill {...status} />
      </div>

      <section className="relative overflow-hidden rounded-[28px] bg-accent px-5 pb-5 pt-6 text-accent-ink md:px-8 md:py-8">
        <Ridge />
        <div className="relative">
          <div className="hidden md:block"><StatusPill {...status} onAccent /></div>
          <h1 className="display mt-0 max-w-[16ch] text-[30px] font-semibold leading-[1.1] tracking-tight md:mt-4 md:text-[40px]">{hero.title}</h1>
          <p className="mt-3 max-w-md text-[15px] opacity-85">{hero.text}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            {hero.href && <Link href={hero.href} className="inline-flex min-h-11 items-center rounded-full bg-accent-ink px-5 text-sm font-semibold text-accent">Открыть</Link>}
            <ActionButton action={runSearchNow} pendingLabel="Ищу…" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-current/30 px-4 text-sm font-medium"><Search size={16} />Найти сейчас</ActionButton>
            {s.agentPaused
              ? <ActionButton action={setPaused.bind(null, false)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-current/30 px-4 text-sm font-medium"><Play size={16} />Продолжить</ActionButton>
              : <ActionButton action={setPaused.bind(null, true)} confirm="Остановить агента? Поиск и подготовка откликов прекратятся до нажатия «Продолжить»." className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-current/30 sm:w-auto sm:gap-2 sm:px-4 sm:text-sm sm:font-medium"><Pause size={16} /><span className="sr-only sm:not-sr-only">Пауза</span></ActionButton>}
          </div>
          <p className="mt-4 text-[13px] opacity-75">
            Последний поиск {fmtDate(s.lastSuccessfulSearchAt, tz)}{inlineJobs() ? ", агент просыпается каждые ~30 минут" : ""}
          </p>
        </div>
      </section>

      {!setupDone && (
        <section className="card">
          <h2 className="h2 mb-3">С чего начать</h2>
          <ol className="space-y-1">
            <Step done={profileReady} n={1} href="/profile" title="Заполните профиль" text="Желаемые должности, навыки, город и минимальная зарплата." />
            <Step done={enabled.length > 0} n={2} href="/sources" title="Подключите источник" text="Лучше всего — почту с подписками hh.kz и LinkedIn." />
            <Step done={!!s.lastSuccessfulSearchAt} n={3} href="/" title="Дождитесь первого поиска" text="Нажмите «Найти сейчас» — результаты появятся в течение получаса." />
          </ol>
        </section>
      )}

      <section aria-label="Воронка поиска" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ol className="flex min-w-max gap-2 md:grid md:min-w-0 md:grid-cols-6">
          {funnel.map((f) => (
            <li key={f.label} className="w-[112px] md:w-auto">
              <Link href={f.href} className="flex h-full flex-col rounded-2xl border border-line bg-surface px-3.5 py-3 transition-colors hover:border-accent/50">
                <span className="display text-[26px] font-semibold tabular-nums leading-none">{f.n}</span>
                <span className="mt-2 text-[13px] leading-tight text-muted">{f.label}</span>
                <span className="mt-auto pt-3">
                  <span className="block h-1 rounded-full bg-sunken"><span className="block h-1 rounded-full bg-accent" style={{ width: f.n ? `${Math.max(4, Math.round((f.n / Math.max(1, funnel[0].n)) * 100))}%` : "0%" }} /></span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-5 md:grid-cols-5 md:gap-6">
        <section className="card md:col-span-2">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="h2">Требует внимания</h2>
            {errors.length > 0 && <ActionButton action={resolveErrors} className="text-[13px] font-medium text-accent">Скрыть</ActionButton>}
          </div>
          {errors.length === 0 && dueReminders.length === 0 && <p className="text-sm text-muted">Ничего срочного.</p>}
          <ul className="space-y-2">
            {dueReminders.map((r) => (
              <li key={r.id}><Link href="/tracker#reminders" className="block rounded-xl bg-sunken px-3 py-2.5 text-sm"><span className="font-medium">{r.title}</span><span className="block text-[13px] text-muted">{fmtDate(r.dueAt, tz)}</span></Link></li>
            ))}
            {errors.map((e) => (
              <li key={e.message} className="rounded-xl border border-bad/25 bg-bad/5 px-3 py-2.5 text-sm"><span>{e.message}</span><span className="block text-[13px] text-muted">{e.n > 1 ? `${e.n} раз, последний ${fmtDate(e.last, tz)}` : fmtDate(e.last, tz)}</span></li>
            ))}
          </ul>
          <div className="mt-4 border-t border-line pt-3 text-[13px] text-muted">
            AI в этом месяце: <span className="font-medium text-ink">${spend.toFixed(2)}</span>{aiConfigured() ? ` из $${s.aiMonthlyBudgetUsd}` : ", ключ не подключён"}
          </div>
        </section>

        <section className="card md:col-span-3">
          <h2 className="h2 mb-2">Что делал агент</h2>
          <ul>
            {activity.map((a) => (
              <li key={a.id} className="flex gap-3 border-b border-line py-2.5 text-sm last:border-0">
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${a.level === "error" ? "bg-bad" : a.level === "warn" ? "bg-warn" : "bg-accent"}`} />
                <span className="min-w-0 flex-1">{a.message}</span>
                <span className="shrink-0 text-[13px] text-muted">{fmtDate(a.createdAt, tz)}</span>
              </li>
            ))}
            {activity.length === 0 && <li className="py-2 text-sm text-muted">Пока тихо.</li>}
          </ul>
          <Link href="/activity" className="mt-2 inline-block text-sm font-medium text-accent">Весь журнал</Link>
        </section>
      </div>
    </div>
  );
}

function StatusPill({ t, c, onAccent }: { t: string; c: string; onAccent?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px] font-medium ${onAccent ? "bg-accent-ink/15" : "border border-line bg-surface"}`}>
      <span className={`h-2 w-2 rounded-full ${c} ${onAccent ? "ring-2 ring-accent-ink/40" : ""}`} />{t}
    </span>
  );
}

function Step({ done, n, href, title, text }: { done: boolean; n: number; href: string; title: string; text: string }) {
  return (
    <li>
      <Link href={href} className="flex items-start gap-3 rounded-xl px-1 py-2.5 hover:bg-sunken">
        <span className={`display grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${done ? "bg-accent text-accent-ink" : "border border-line text-muted"}`}>{done ? <Check size={15} strokeWidth={3} /> : n}</span>
        <span><span className={`block font-medium ${done ? "text-muted line-through decoration-1" : ""}`}>{title}</span><span className="block text-[13px] text-muted">{text}</span></span>
      </Link>
    </li>
  );
}

/** Tian Shan ridge silhouette behind the hero. */
function Ridge() {
  return (
    <svg aria-hidden viewBox="0 0 400 120" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-0 h-28 w-full opacity-[.13] md:h-36">
      <path d="M0 120 L0 88 L38 60 L62 74 L104 30 L132 58 L160 44 L206 82 L240 50 L268 64 L310 18 L346 56 L372 46 L400 70 L400 120 Z" fill="currentColor" />
      <path d="M0 120 L0 104 L52 86 L96 98 L150 72 L196 100 L250 80 L300 96 L352 76 L400 92 L400 120 Z" fill="currentColor" opacity=".7" />
    </svg>
  );
}
