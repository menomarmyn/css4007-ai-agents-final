import { and, desc, gte, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { getProfile } from "@/core/state";
import { aiConfigured } from "@/core/ai";
import { PageHeader, fmtDate } from "@/components/ui";
import { ProfileForm } from "@/components/profile-form";
import { ResumeUpload } from "@/components/resume-upload";
import { suggestSkills, TITLE_CATALOG, CITY_CATALOG } from "@/core/skill-suggest";

export default async function ProfilePage() {
  const p = await getProfile();
  const resumes = await db.select({ id: schema.resumes.id, kind: schema.resumes.kind, title: schema.resumes.title, createdAt: schema.resumes.createdAt, chars: schema.resumes.text })
    .from(schema.resumes).orderBy(desc(schema.resumes.createdAt)).limit(30);
  const originals = resumes.filter((r) => r.kind === "original");
  const versions = resumes.filter((r) => r.kind === "version");
  const V = schema.vacancies;
  const vacs = await db.select({ title: V.title, description: V.description, requirements: V.requirements, score: V.score, details: V.scoreDetails })
    .from(V).where(and(inArray(V.status, ["scored", "new"]), gte(V.score, 40))).orderBy(desc(V.score)).limit(300);
  const resumeTexts = originals.map((r) => r.chars);
  const skills = suggestSkills(resumeTexts, vacs.map((v) => ({ title: v.title, description: v.description ?? "", requirements: v.requirements ?? "", missing: v.details?.missing })), p.skills);
  // Titles: catalogue titles that appear in the resume, then in the user's better-matching vacancies.
  const countTitles = (texts: string[]) => {
    const m = new Map<string, number>();
    for (const t of texts) { const low = t.toLowerCase(); for (const name of TITLE_CATALOG) if (low.includes(name.toLowerCase())) m.set(name, (m.get(name) ?? 0) + 1); }
    return [...m.entries()].filter(([n]) => !p.desiredTitles.some((d) => d.toLowerCase() === n.toLowerCase())).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ name, count }));
  };
  const suggest = {
    skills,
    titlesResume: countTitles(resumeTexts),
    titlesVacancies: countTitles(vacs.filter((v) => (v.score ?? 0) >= 60).map((v) => v.title)),
    cities: CITY_CATALOG,
    titles: TITLE_CATALOG,
  };
  return (
    <div className="stagger space-y-4">
      <PageHeader title="Профиль" note="это ты" subtitle="По нему агент оценивает вакансии и пишет письма. AI не добавляет фактов, которых здесь нет." />
      <div className="card space-y-3">
        <div className="h2">Резюме</div>
        <ResumeUpload />
        <ul className="divide-y divide-line text-sm">
          {originals.map((r) => <li key={r.id} className="flex justify-between gap-3 py-2.5"><span className="min-w-0 truncate">📄 {r.title} <span className="text-muted">· {r.chars.length} символов текста</span></span><span className="text-muted">{fmtDate(r.createdAt)}</span></li>)}
          {originals.length === 0 && <li className="py-2 text-muted">Оригинал резюме ещё не загружен.</li>}
        </ul>
        {versions.length > 0 && <details><summary className="cursor-pointer text-sm text-muted">Адаптированные версии ({versions.length})</summary><ul className="mt-2 text-sm">{versions.map((r) => <li key={r.id}>{r.title} · {fmtDate(r.createdAt)}</li>)}</ul></details>}
      </div>
      <ProfileForm profile={JSON.parse(JSON.stringify(p))} resumes={originals.map((r) => ({ id: r.id, title: r.title }))} aiAvailable={aiConfigured()} suggest={suggest} />
    </div>
  );
}
