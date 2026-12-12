import { ADAPTERS } from "@/sources/registry";
import { linkedinSearchUrls } from "@/sources/linkedin";
import { asList } from "@/sources/util";
import { ensureSources, getProfile, getSettings, readSecret } from "@/core/state";
import { buildQuery } from "@/core/pipeline";
import { saveSource, importVacancy } from "@/app/actions";
import { PageHeader, fmtDate } from "@/components/ui";
import { ExternalLink } from "lucide-react";

const STATUS: Record<string, string> = { ok: "работает", error: "ошибка" };

export default async function SourcesPage() {
  const rows = await ensureSources();
  const s = await getSettings();
  const q = buildQuery(await getProfile());
  return (
    <div className="space-y-4">
      <PageHeader title="Источники" note="откуда вакансии" subtitle="Каждый источник подключается отдельно. Используются только официальные и разрешённые способы." />
      {ADAPTERS.map((a) => {
        const row = rows.find((r) => r.key === a.key)!;
        const secret = readSecret(row);
        const missing = a.checkConfig(row.config, secret);
        return (
          <details key={a.key} className="card" open={a.key === "linkedin" || (row.enabled && !!missing)}>
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${!row.enabled ? "bg-line" : row.lastStatus === "error" ? "bg-bad" : row.lastStatus === "ok" ? "bg-good" : "bg-warn"}`} />
              <span className="font-medium">{a.name}</span>
              <span className="badge">{a.capabilities.search ? "поиск" : "без автопоиска"}</span>
              <span className="badge">{a.capabilities.apply ? "автоподача" : "подача вручную"}</span>
              <span className="ml-auto text-xs text-muted">{row.enabled ? (row.lastRunAt ? `${STATUS[row.lastStatus ?? ""] ?? row.lastStatus} · ${fmtDate(row.lastRunAt, s.timezone)}` : "ещё не запускался") : "выключен"}</span>
            </summary>
            <div className="mt-4 space-y-3 border-t border-line pt-4 text-sm">
              <p className="text-muted">{a.description}</p>
              <p className="text-xs text-muted">Отклик: {a.applyNote} {a.docsUrl && <a className="text-accent" href={a.docsUrl} target="_blank" rel="noopener noreferrer">Документация</a>}</p>
              {row.lastError && <p className="rounded-xl bg-bad/5 px-3 py-2 text-bad">Последняя ошибка: {row.lastError}</p>}
              {a.key === "linkedin" ? (
                <div className="space-y-2">
                  <div className="label">Готовые ссылки поиска по вашему профилю</div>
                  <div className="flex flex-wrap gap-2">{linkedinSearchUrls(q).map((u) => <a key={u.url} href={u.url} target="_blank" rel="noopener noreferrer" className="btn text-xs"><ExternalLink size={13} />{u.label}</a>)}</div>
                </div>
              ) : (
                <form action={saveSource.bind(null, a.key)} className="grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="enabled" defaultChecked={row.enabled} />Включить источник</label>
                  {a.configFields.map((f) => (
                    <div key={f.key}><label className="label">{f.label}</label>
                      <input name={f.key} className="input" placeholder={f.placeholder} defaultValue={f.type === "list" ? asList(row.config[f.key]).join(", ") : String(row.config[f.key] ?? "")} />
                      {f.help && <p className="mt-1 text-xs text-muted">{f.help}</p>}</div>
                  ))}
                  {a.secretFields.map((f) => (
                    <div key={f.key}><label className="label">{f.label} {secret[f.key] && <span className="text-good">· сохранено</span>}</label>
                      <input name={f.key} type={f.type === "password" ? "password" : "text"} autoComplete="off" className="input" placeholder={secret[f.key] ? "•••••• (оставьте пустым, чтобы не менять)" : ""} />
                      {f.help && <p className="mt-1 text-xs text-muted">{f.help}</p>}</div>
                  ))}
                  {a.secretFields.length > 0 && <label className="flex items-center gap-2 text-xs text-muted sm:col-span-2"><input type="checkbox" name="clearSecrets" />Удалить сохранённые ключи (отозвать доступ)</label>}
                  {missing && <p className="text-xs text-warn sm:col-span-2">{missing}</p>}
                  <div className="sm:col-span-2"><button className="btn-primary">Сохранить</button></div>
                </form>
              )}
            </div>
          </details>
        );
      })}

      <form id="import" action={async (f) => { "use server"; await importVacancy(f); }} className="card grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><div className="h2">Добавить вакансию по ссылке</div><p className="text-xs text-muted">Для LinkedIn, сайтов компаний и любых других. Агент не открывает страницу сам — вставьте текст вакансии для точной оценки.</p></div>
        <input name="url" type="url" required placeholder="https://…" className="input sm:col-span-2" />
        <input name="title" required placeholder="Должность" className="input" />
        <input name="company" placeholder="Компания" className="input" />
        <input name="location" placeholder="Город / удалённо" className="input" />
        <textarea name="description" rows={6} placeholder="Текст вакансии" className="input sm:col-span-2" />
        <div><button className="btn-primary">Добавить и оценить</button></div>
      </form>
    </div>
  );
}
