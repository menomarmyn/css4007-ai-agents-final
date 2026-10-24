import Link from "next/link";
import { and, asc, desc, eq, gte, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { SOURCE_LABELS } from "@/sources/registry";
import { getSettings } from "@/core/state";
import { PageHeader, ScoreBadge, Empty, fmtDate, fmtSalary, FORMAT_LABEL } from "@/components/ui";
import { MarkSeen } from "@/components/mark-seen";

type SP = Promise<Record<string, string | undefined>>;

export default async function Vacancies({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const s = await getSettings();
  const V = schema.vacancies;
  const where: SQL[] = [inArray(V.status, sp.status === "dismissed" ? ["dismissed"] : ["new", "analyzing", "scored"])];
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
      <PageHeader title="Вакансии" subtitle={`${rows.length} показано`} actions={<Link href="/sources#import" className="btn">+ Добавить по ссылке</Link>} />
      <MarkSeen ids={rows.filter((r) => !r.seen).map((r) => r.id)} />
      <form className="card mb-4 grid gap-2 sm:grid-cols-6">
        <input name="q" defaultValue={sp.q} placeholder="Поиск по названию/компании" className="input sm:col-span-2" />
        <select name="min" defaultValue={sp.min ?? ""} className="input"><option value="">Любой балл</option><option value="50">от 50</option><option value="70">от 70</option><option value={s.highMatchScore}>от {s.highMatchScore}</option></select>
        <select name="format" defaultValue={sp.format ?? ""} className="input"><option value="">Любой формат</option><option value="remote">Удалённо</option><option value="hybrid">Гибрид</option><option value="office">Офис</option></select>
        <select name="source" defaultValue={sp.source ?? ""} className="input"><option value="">Все источники</option>{Object.entries(SOURCE_LABELS).filter(([k]) => k !== "email").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="sort" defaultValue={sp.sort ?? ""} className="input"><option value="">По релевантности</option><option value="date">По дате</option><option value="salary">По зарплате</option></select>
        <div className="flex gap-2 sm:col-span-6"><button className="btn-primary">Применить</button><Link href="/vacancies" className="btn">Сбросить</Link><Link href={q({ status: sp.status === "dismissed" ? undefined : "dismissed" })} className="btn ml-auto">{sp.status === "dismissed" ? "Активные" : "Скрытые"}</Link></div>
      </form>
      {rows.length === 0 ? <Empty title="Вакансий пока нет">Настройте источники и запустите поиск на главной.</Empty> : (
        <ul className="space-y-2">
          {rows.map((v) => (
            <li key={v.id}>
              <Link href={`/vacancies/${v.id}`} className="card flex items-start gap-3 hover:border-accent/40">
                <ScoreBadge score={v.score} method={v.scoreMethod} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-medium">{v.title}{!v.seen && <span className="h-2 w-2 rounded-full bg-accent" />}</div>
                  <div className="mt-0.5 text-sm text-muted">{[v.company, v.location, v.workFormat && FORMAT_LABEL[v.workFormat], fmtSalary(v)].filter(Boolean).join(" · ")}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {links.filter((l) => l.vacancyId === v.id).map((l) => <span key={l.id} className="badge">{SOURCE_LABELS[l.source] ?? l.source}</span>)}
                    {appBy.get(v.id) && <span className="badge border-accent/40 text-accent">в работе</span>}
                    <span className="badge">{fmtDate(v.publishedAt ?? v.discoveredAt, s.timezone, false)}</span>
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
