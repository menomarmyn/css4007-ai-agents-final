import Link from "next/link";
import { and, asc, desc, eq, gte, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { SOURCE_LABELS } from "@/sources/registry";
import { getSettings } from "@/core/state";
import { PageHeader, ScoreTile, Empty, Meta, fmtDate, fmtSalary, FORMAT_LABEL, plural } from "@/components/ui";
import { SlidersHorizontal, Plus } from "lucide-react";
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

  const quick: { label: string; href: string; on: boolean }[] = [
    { label: "Все", href: "/vacancies", on: view === "active" && !sp.min && !sp.format && !sp.unseen && !sp.q && !sp.source },
    { label: "Новые", href: q({ unseen: sp.unseen ? undefined : "1", status: undefined }), on: !!sp.unseen },
    { label: `от ${s.highMatchScore}`, href: q({ min: sp.min === String(s.highMatchScore) ? undefined : String(s.highMatchScore), status: undefined }), on: sp.min === String(s.highMatchScore) },
    { label: "от 70", href: q({ min: sp.min === "70" ? undefined : "70", status: undefined }), on: sp.min === "70" },
    { label: "Удалённо", href: q({ format: sp.format === "remote" ? undefined : "remote", status: undefined }), on: sp.format === "remote" },
    { label: "Гибрид", href: q({ format: sp.format === "hybrid" ? undefined : "hybrid", status: undefined }), on: sp.format === "hybrid" },
    { label: "Архив", href: q({ status: view === "archived" ? undefined : "archived" }), on: view === "archived" },
    { label: "Скрытые", href: q({ status: view === "dismissed" ? undefined : "dismissed" }), on: view === "dismissed" },
  ];
  const title = view === "archived" ? "Архив" : view === "dismissed" ? "Скрытые" : "Вакансии";

  return (
    <div>
      <PageHeader title={title} note={view === "active" && rows.some((r) => !r.seen) ? "есть новые!" : undefined} subtitle={`${rows.length} ${plural(rows.length, "вакансия", "вакансии", "вакансий")}${view === "active" ? ", лучшие сверху" : ""}`} actions={<Link href="/sources#import" className="btn"><Plus size={16} />По ссылке</Link>} />
      <MarkSeen ids={rows.filter((r) => !r.seen).map((r) => r.id)} />
      <nav aria-label="Быстрые фильтры" className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {quick.map((c) => <Link key={c.label} href={c.href} aria-current={c.on ? "true" : undefined} className="chip">{c.label}</Link>)}
      </nav>
      <details className="group mb-5 rounded-[22px] border border-line bg-surface" open={Boolean(sp.q || sp.source || sp.sort)}><summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-[15px] font-semibold"><SlidersHorizontal size={17} className="text-accent" /><span>Поиск и сортировка</span><span className="ml-auto truncate text-[13px] font-normal text-muted group-open:hidden">{[sp.q && `«${sp.q}»`, sp.source && (SOURCE_LABELS[sp.source] ?? sp.source), sp.sort === "date" ? "по дате" : sp.sort === "salary" ? "по зарплате" : ""].filter(Boolean).join(", ") || "по релевантности"}</span></summary><form className="grid grid-cols-2 gap-2 border-t border-line p-4 sm:grid-cols-6">
        {view !== "active" && <input type="hidden" name="status" value={view} />}
        <input name="q" defaultValue={sp.q} placeholder="Должность или компания" className="input col-span-2" />
        <select name="min" defaultValue={sp.min ?? ""} className="input"><option value="">Любой балл</option><option value="50">от 50</option><option value="70">от 70</option><option value={s.highMatchScore}>от {s.highMatchScore}</option></select>
        <select name="format" defaultValue={sp.format ?? ""} className="input"><option value="">Любой формат</option><option value="remote">Удалённо</option><option value="hybrid">Гибрид</option><option value="office">Офис</option></select>
        <select name="source" defaultValue={sp.source ?? ""} className="input"><option value="">Все источники</option>{Object.entries(SOURCE_LABELS).filter(([k]) => k !== "email").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="sort" defaultValue={sp.sort ?? ""} className="input"><option value="">По релевантности</option><option value="date">По дате</option><option value="salary">По зарплате</option></select>
        <div className="col-span-2 flex gap-2 sm:col-span-6"><button className="btn-primary">Применить</button><Link href="/vacancies" className="btn">Сбросить</Link></div>
      </form></details>
      {rows.length === 0 ? <Empty title={view === "active" ? "Вакансий пока нет" : "Здесь пусто"} action={view === "active" ? <Link href="/sources" className="btn-primary">Подключить источник</Link> : <Link href="/vacancies" className="btn">К активным</Link>}>{view === "active" ? "Агент добавит сюда вакансии после первого поиска. Можно и самому добавить вакансию по ссылке." : "Сюда попадают вакансии, которые вы убрали или которые устарели."}</Empty> : (
        <ul className="stagger grid gap-3 lg:grid-cols-2">
          {rows.map((v) => (
            <li key={v.id}>
              <Link href={`/vacancies/${v.id}`} className="card lift flex h-full items-start gap-3.5">
                <ScoreTile score={v.score} method={v.scoreMethod} size={54} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <span className="display line-clamp-2 text-[16.5px] font-bold leading-snug tracking-[-0.015em]">{v.title}</span>
                    {!v.seen && <span className="mt-1 shrink-0 rounded-full bg-lime px-2 text-[10px] font-bold uppercase leading-[18px] text-forest">new</span>}
                  </div>
                  <div className="mt-0.5 truncate text-[14px] font-medium">{v.company || "Компания не указана"}</div>
                  <Meta className="mt-1" items={[v.location, v.workFormat && FORMAT_LABEL[v.workFormat], fmtSalary(v)]} />
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {links.filter((l) => l.vacancyId === v.id).map((l) => <span key={l.id} className="badge">{SOURCE_LABELS[l.source] ?? l.source}</span>)}
                    {appBy.get(v.id) && <span className="badge bg-mint text-forest">в работе</span>}
                    {v.status === "archived" && <span className="badge">архив{v.archiveReason ? `: ${ARCHIVE_REASON_LABEL[v.archiveReason as ArchiveReason] ?? v.archiveReason}` : ""}</span>}
                    <span className="ml-auto text-[12px] text-muted">{fmtDate(v.publishedAt ?? v.discoveredAt, s.timezone, false)}</span>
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
