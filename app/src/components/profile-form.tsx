"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveProfile, suggestProfileFromResume } from "@/app/actions";

type Exp = { company: string; title: string; start?: string; end?: string; description?: string; achievements?: string[] };
type Edu = { institution: string; degree?: string; field?: string; year?: string };
type P = {
  fullName: string; headline: string; summary: string; experience: Exp[]; education: Edu[]; skills: string[]; languages: { name: string; level?: string }[];
  certificates: string[]; desiredTitles: string[]; industries: string[]; preferredCompanies: string[]; excludedCompanies: string[]; excludedKeywords: string[];
  salaryDesired: number | null; salaryMin: number | null; currency: string; countries: string[]; cities: string[]; workFormats: string[];
  employmentTypes: string[]; scheduleConstraints: string; careerGoals: string;
};

const join = (a?: string[]) => (a ?? []).join(", ");

export function ProfileForm({ profile, resumes, aiAvailable }: { profile: P; resumes: { id: string; title: string }[]; aiAvailable: boolean }) {
  const [p, setP] = useState<P>(profile);
  const [exp, setExp] = useState<Exp[]>(profile.experience);
  const [edu, setEdu] = useState<Edu[]>(profile.education);
  const [k, setK] = useState(0); // remount inputs after autofill
  const [note, setNote] = useState("");
  const [pend, start] = useTransition();
  const router = useRouter();

  const autofill = (id: string) => start(async () => {
    const r = await suggestProfileFromResume(id);
    if ("error" in r && r.error) { setNote(r.error); return; }
    const s = (r as { suggestion: Record<string, unknown> }).suggestion;
    const pick = <T,>(cur: T, v: unknown): T => ((Array.isArray(cur) ? (cur as unknown[]).length : cur) ? cur : ((v as T) ?? cur));
    setP({ ...p, fullName: pick(p.fullName, s.fullName), headline: pick(p.headline, s.headline), summary: pick(p.summary, s.summary), skills: pick(p.skills, s.skills),
      languages: pick(p.languages, s.languages), certificates: pick(p.certificates, s.certificates), cities: pick(p.cities, s.cities) });
    if (!exp.length && Array.isArray(s.experience)) setExp(s.experience as Exp[]);
    if (!edu.length && Array.isArray(s.education)) setEdu(s.education as Edu[]);
    setK(k + 1);
    setNote("Заполнены только пустые поля. Проверьте всё и нажмите «Сохранить» — без сохранения изменения не применятся.");
  });

  return (
    <form key={k} onSubmit={(e) => {
      // onSubmit instead of action={...}: React resets forms after an action, which wiped typed values.
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      start(async () => { try { await saveProfile(f); setNote("Сохранено. Оценки вакансий пересчитаны."); } catch (err) { setNote((err as Error).message); } router.refresh(); });
    }} className="space-y-4">
      <input type="hidden" name="experience" value={JSON.stringify(exp)} />
      <input type="hidden" name="education" value={JSON.stringify(edu)} />
      {resumes.length > 0 && (
        <div className="card flex flex-wrap items-center gap-2 text-sm">
          <span>Заполнить пустые поля из резюме{aiAvailable ? " (AI)" : " — нужен AI-ключ"}:</span>
          {resumes.slice(0, 3).map((r) => <button type="button" key={r.id} className="btn" disabled={pend || !aiAvailable} onClick={() => autofill(r.id)}>{r.title}</button>)}
        </div>
      )}
      {note && <div className="card border-accent/40 text-sm">{note}</div>}

      <Section title="Основное">
        <F label="Имя" name="fullName" v={p.fullName} />
        <F label="Заголовок (кто вы)" name="headline" v={p.headline} />
        <F label="О себе" name="summary" v={p.summary} area span />
      </Section>

      <Section title="Что ищу">
        <F label="Желаемые должности (через запятую)" name="desiredTitles" v={join(p.desiredTitles)} span hint="Используются как ключевые слова поиска" />
        <F label="Отрасли" name="industries" v={join(p.industries)} />
        <F label="Тип занятости" name="employmentTypes" v={join(p.employmentTypes)} hint="полная, частичная, проект…" />
        <F label="Желаемая зарплата" name="salaryDesired" v={p.salaryDesired?.toString() ?? ""} />
        <F label="Минимальная зарплата" name="salaryMin" v={p.salaryMin?.toString() ?? ""} />
        <F label="Валюта" name="currency" v={p.currency} />
        <F label="Страны" name="countries" v={join(p.countries)} />
        <F label="Города" name="cities" v={join(p.cities)} />
        <div><span className="label">Формат работы</span><div className="flex gap-3 text-sm">{[["remote", "Удалённо"], ["hybrid", "Гибрид"], ["office", "Офис"]].map(([v, l]) => <label key={v} className="flex items-center gap-1"><input type="checkbox" name="workFormats" value={v} defaultChecked={p.workFormats.includes(v)} />{l}</label>)}</div></div>
        <F label="Ограничения по графику" name="scheduleConstraints" v={p.scheduleConstraints} />
        <F label="Карьерные цели" name="careerGoals" v={p.careerGoals} area span />
        <F label="Предпочтительные компании" name="preferredCompanies" v={join(p.preferredCompanies)} />
        <F label="Исключённые компании" name="excludedCompanies" v={join(p.excludedCompanies)} />
        <F label="Запрещённые типы вакансий (слова)" name="excludedKeywords" v={join(p.excludedKeywords)} span hint="Например: холодные звонки, MLM, вахта" />
      </Section>

      <Section title="Навыки и квалификация">
        <F label="Навыки (через запятую)" name="skills" v={join(p.skills)} area span />
        <F label="Языки (Название: уровень, через запятую)" name="languages" v={p.languages.map((l) => (l.level ? `${l.name}: ${l.level}` : l.name)).join(", ")} />
        <F label="Сертификаты" name="certificates" v={join(p.certificates)} />
      </Section>

      <div className="card space-y-3">
        <div className="flex items-center justify-between"><div className="h2">Опыт работы</div><button type="button" className="btn text-xs" onClick={() => setExp([{ company: "", title: "", start: "", end: "", description: "", achievements: [] }, ...exp])}>+ Добавить</button></div>
        {exp.map((e, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-4">
            {(["title", "company", "start", "end"] as const).map((f) => (
              <input key={f} className="input" placeholder={{ title: "Должность", company: "Компания", start: "Начало (ГГГГ-ММ)", end: "Конец (ГГГГ-ММ или present)" }[f]} value={e[f] ?? ""} onChange={(ev) => setExp(exp.map((x, j) => (j === i ? { ...x, [f]: ev.target.value } : x)))} />
            ))}
            <textarea className="input sm:col-span-4" rows={2} placeholder="Обязанности" value={e.description ?? ""} onChange={(ev) => setExp(exp.map((x, j) => (j === i ? { ...x, description: ev.target.value } : x)))} />
            <textarea className="input sm:col-span-3" rows={2} placeholder="Достижения — каждое с новой строки (только реальные)" value={(e.achievements ?? []).join("\n")} onChange={(ev) => setExp(exp.map((x, j) => (j === i ? { ...x, achievements: ev.target.value.split("\n").filter(Boolean) } : x)))} />
            <button type="button" className="btn-danger text-xs" onClick={() => setExp(exp.filter((_, j) => j !== i))}>Удалить</button>
          </div>
        ))}
      </div>

      <div className="card space-y-3">
        <div className="flex items-center justify-between"><div className="h2">Образование</div><button type="button" className="btn text-xs" onClick={() => setEdu([...edu, { institution: "" }])}>+ Добавить</button></div>
        {edu.map((e, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-5">
            {(["institution", "degree", "field", "year"] as const).map((f) => (
              <input key={f} className="input" placeholder={{ institution: "Учебное заведение", degree: "Степень", field: "Специальность", year: "Год" }[f]} value={e[f] ?? ""} onChange={(ev) => setEdu(edu.map((x, j) => (j === i ? { ...x, [f]: ev.target.value } : x)))} />
            ))}
            <button type="button" className="btn-danger text-xs" onClick={() => setEdu(edu.filter((_, j) => j !== i))}>Удалить</button>
          </div>
        ))}
      </div>

      <div className="sticky bottom-20 z-10 md:bottom-4"><button className="btn-primary w-full shadow-lg sm:w-auto" disabled={pend}>{pend ? "Сохранение…" : "Сохранить профиль"}</button></div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="card"><div className="h2 mb-3">{title}</div><div className="grid gap-3 sm:grid-cols-2">{children}</div></div>;
}
function F({ label, name, v, area, span, hint }: { label: string; name: string; v: string; area?: boolean; span?: boolean; hint?: string }) {
  return (
    <div className={span ? "sm:col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}</label>
      {area ? <textarea id={name} name={name} defaultValue={v} rows={4} className="input" /> : <input id={name} name={name} defaultValue={v} className="input" />}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
