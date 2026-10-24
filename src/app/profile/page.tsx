import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { getProfile } from "@/core/state";
import { aiConfigured } from "@/core/ai";
import { PageHeader, fmtDate } from "@/components/ui";
import { ProfileForm } from "@/components/profile-form";
import { ResumeUpload } from "@/components/resume-upload";

export default async function ProfilePage() {
  const p = await getProfile();
  const resumes = await db.select({ id: schema.resumes.id, kind: schema.resumes.kind, title: schema.resumes.title, createdAt: schema.resumes.createdAt, chars: schema.resumes.text })
    .from(schema.resumes).orderBy(desc(schema.resumes.createdAt)).limit(30);
  const originals = resumes.filter((r) => r.kind === "original");
  const versions = resumes.filter((r) => r.kind === "version");
  return (
    <div className="space-y-4">
      <PageHeader title="Карьерный профиль" subtitle="Источник правды для оценки вакансий и писем. AI не добавляет фактов, которых здесь нет." />
      <div className="card space-y-3">
        <div className="h2">Резюме</div>
        <ResumeUpload />
        <ul className="divide-y divide-line text-sm">
          {originals.map((r) => <li key={r.id} className="flex justify-between py-2"><span>📄 {r.title} <span className="text-muted">· {r.chars.length} символов текста</span></span><span className="text-muted">{fmtDate(r.createdAt)}</span></li>)}
          {originals.length === 0 && <li className="py-2 text-muted">Оригинал резюме ещё не загружен.</li>}
        </ul>
        {versions.length > 0 && <details><summary className="cursor-pointer text-sm text-muted">Адаптированные версии ({versions.length})</summary><ul className="mt-2 text-sm">{versions.map((r) => <li key={r.id}>{r.title} · {fmtDate(r.createdAt)}</li>)}</ul></details>}
      </div>
      <ProfileForm profile={JSON.parse(JSON.stringify(p))} resumes={originals.map((r) => ({ id: r.id, title: r.title }))} aiAvailable={aiConfigured()} />
    </div>
  );
}
