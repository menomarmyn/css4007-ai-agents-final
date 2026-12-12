import Link from "next/link";
import { and, asc, desc, eq, gte, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { SOURCE_LABELS } from "@/sources/registry";
import { getSettings } from "@/core/state";
import { PageHeader, ScoreRing, Empty, Meta, fmtDate, fmtSalary, FORMAT_LABEL } from "@/components/ui";
import { MarkSeen } from "@/components/mark-seen";
import { ARCHIVE_REASON_LABEL, type ArchiveReason } from "@/core/archive";

type SP = Promise<Record<string, string | undefined>>;

export default async function Vacancies({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const s = await getSettings();
  const V = schema.vacancies;
  const view = sp.status === "dismissed" || sp.status === "archived" ? sp.status : "active";
  const where: SQL[] = [inArray(V.status, view === "active" ? ["new", "analyzing", "scored"] : [view])];
  if (sp.min) where.push(gte(V.score, Number(sp.min) || 0));
  if (sp.unseen) where.push(eq(V.seen, false));
  if (sp.format) where.push(eq(V.workFormat, sp.format));
  if (sp.q) where.push(or(ilike(V.title, `%${sp.q}%`), ilike(V.company, `%${sp.q}%`))!);
  if (sp.source) where.push(sql`exists (select 1 from vacancy_sources vs where vs.vacancy_id = ${V.id} and vs.source = ${sp.source})`);
  const order = sp.sort === "date" ? [desc(sql`coalesce(${V.publishedAt}, ${V.discoveredAt})`)] : sp.sort === "salary" ? [desc(sql`coalesce(${V.salaryTo}, ${V.salaryFrom}, 0)`)] : [desc(sql`coalesce(${V.score}, -1)`), desc(V.discoveredAt)];
  const rows = await db.select().from(V).where(and(...where)).orderBy(...order, asc(V.id)).limit(200);
  const links = rows.length ? await db.select().from(schema.vacancySources).where(inArray(schema.vacancySources.vacancyId, rows.map((r) => r.id))) : [];
  const apps = rows.length ? await db.select({ v: schema.applications.vacancyId, st: schema.applications.status }).from(schema.applications).where(inArray(schema.applications.vacancyId, rows.map((r) => r.id))) : [];
  const appBy = new Map(apps.map((a) => [a.v, a.st]));
  const q = (patch: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <div>
      <PageHeader title={view === "archived" ? "Архив вакансий" : view === "dismissed" ? "Скрытые вакансии" : "Вакансии"} subtitle={`${rows.length} ${rows.length % 10 === 1 && rows.length % 100 !== 11 ? "вакансия" : "вакансий"}`} actions={<Link href="/sources#import" className="btn">Добавить по ссылке</Link>} />
      <MarkSeen ids={rows.filter((r) => !r.seen).map((r) => r.id)} />
      <details className="group mb-4 rounded-2xl border border-line bg-surface sm:open:pb-0" open={Boolean(sp.q || sp.min || sp.format || sp.source || sp.sort || view !== "active")}><summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[15px] font-medium"><span>Фильтры и сортировка</span><span className="text-[13px] text-muted group-open:hidden">{[sp.q && `«${sp.q}»`, sp.min && `от ${sp.min}`, sp.format && FORMAT_LABEL[sp.format], sp.source && (SOURCE_LABELS[sp.source] ?? sp.source)].filter(Boolean).join(", ") || "все"}</span></summary><form className="grid grid-cols-2 gap-2 border-t border-line p-4 sm:grid-cols-6">
        <input name="q" defaultValue={sp.q} placeholder="Должность или компания" className="input col-span-2" />
        <select name="min" defaultValue={sp.min ?? ""} className="input"><option value="">Любой балл</option><option value="50">от 50</option><option value="70">от 70</option><option value={s.highMatchScore}>от {s.highMatchScore}</option></select>
        <select name="format" defaultValue={sp.format ?? ""} className="input"><option value="">Любой формат</option><option value="remote">Удалённо</option><option value="hybrid">Гибрид</option><option value="office">Офис</option></select>
        <select name="source" defaultValue={sp.source ?? ""} className="input"><option value="">Все источники</option>{Object.entries(SOURCE_LABELS).filter(([k]) => k !== "email").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="sort" defaultValue={sp.sort ?? ""} className="input"><option value="">По релевантности</option><option value="date">По дате</option><option value="salary">По зарплате</option></select>
        <div className="col-span-2 flex gap-2 sm:col-span-6"><button className="btn-primary">Применить</button><Link href="/vacancies" className="btn">Сбросить</Link><span className="ml-auto flex gap-2">{(["active", "archived", "dismissed"] as const).filter((x) => x !== view).map((x) => <Link key={x} href={q({ status: x === "active" ? undefined : x })} className="btn">{x === "active" ? "Активные" : x === "archived" ? "Архив" : "Скрытые"}</Link>)}</span></div>
      </form></details>
      {rows.length === 0 ? <Empty title="Вакансий пока нет" action={<Link href="/sources" className="btn-primary">Подключить источник</Link>}>Агент добавит сюда вакансии после первого поиска. Можно и самому добавить вакансию по ссылке.</Empty> : (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {rows.map((v) => (
            <li key={v.id} className="border-b border-line last:border-0">
              <Link href={`/vacancies/${v.id}`} className="flex items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-sunken/60 active:bg-sunken">
                <ScoreRing score={v.score} method={v.scoreMethod} size={46} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <span className="line-clamp-2 font-semibold leading-snug">{v.title}</span>
                    {!v.seen && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="новая" />}
                  </div>
                  <div className="mt-0.5 truncate text-sm">{v.company || "Компания не указана"}</div>
                  <Meta className="mt-1" items={[v.location, v.workFormat && FORMAT_LABEL[v.workFormat], fmtSalary(v)]} />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {links.filter((l) => l.vacancyId === v.id).map((l) => <span key={l.id} className="badge">{SOURCE_LABELS[l.source] ?? l.source}</span>)}
                    {appBy.get(v.id) && <span className="badge bg-accent-soft text-accent">в работе</span>}
                    {v.status === "archived" && <span className="badge">архив{v.archiveReason ? `: ${ARCHIVE_REASON_LABEL[v.archiveReason as ArchiveReason] ?? v.archiveReason}` : ""}</span>}
                    <span className="badge bg-transparent px-0">{fmtDate(v.publishedAt ?? v.discoveredAt, s.timezone, false)}</span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
