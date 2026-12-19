import { ADAPTERS } from "@/sources/registry";
import { linkedinSearchUrls } from "@/sources/linkedin";
import { asList } from "@/sources/util";
import { ensureSources, getProfile, getSettings, readSecret } from "@/core/state";
import { buildQuery } from "@/core/pipeline";
import { saveSource, importVacancy, setAutoSources } from "@/app/actions";
import { planSources, remoteFit } from "@/core/source-plan";
import { userLanguages } from "@/core/language";
import { userCountryCodes } from "@/core/geo";
import { Sparkles, Check, Minus, Plug as PlugIcon } from "lucide-react";
import { PageHeader, fmtDate } from "@/components/ui";
import { ExternalLink } from "lucide-react";

const STATUS: Record<string, string> = { ok: "работает", error: "ошибка" };

export default async function SourcesPage() {
  const rows = await ensureSources();
  const s = await getSettings();
  const profile = await getProfile();
  const q = buildQuery(profile);
  const plan = planSources(profile);
  const fit = remoteFit(profile);
  const langs = [...userLanguages(profile.languages)];
  const countries = userCountryCodes(q);
  const nameOf = (k: string) => ADAPTERS.find((a) => a.key === k)?.name ?? k;
  return (
    <div className="space-y-4">
      <PageHeader title="Источники" note="откуда вакансии" subtitle="Каждый источник подключается отдельно. Используются только официальные и разрешённые способы." />
      <section className="card space-y-3">
        <div className="flex items-center gap-2"><Sparkles size={18} className="text-accent" /><h2 className="h2">Подбор под профиль</h2></div>
        <p className="text-sm text-muted">
          Страна: <b className="text-ink">{countries.join(", ") || "не указана"}</b> · Языки: <b className="text-ink">{langs.join(", ") || "не указаны — фильтр по языку выключен"}</b> · Удалёнка: <b className="text-ink">{fit.wantsRemote && fit.friendly ? "да" : "нет"}</b> ({fit.reason}).
          Вакансии на языке, которого нет в профиле, и удалённые вакансии, закрытые для вашей страны, отсеиваются до оценки.
        </p>
        <form action={setAutoSources} className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="autoSources" defaultChecked={s.autoSources} />Подключать подходящие источники без ключа автоматически</label>
          <button className="btn !min-h-9">Сохранить</button>
        </form>
        <ul className="divide-y divide-line">
          {plan.map((p) => {
            const row = rows.find((r) => r.key === p.key);
            const on = row?.enabled || (s.autoSources && p.auto);
            return (
              <li key={p.key} className="flex items-start gap-3 py-2.5 text-sm">
                <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${on ? "bg-forest text-lime" : p.recommended ? "bg-mint text-forest" : "bg-sunken text-muted"}`}>{on ? <Check size={14} strokeWidth={3} /> : p.recommended ? <PlugIcon size={13} /> : <Minus size={14} />}</span>
                <div className="min-w-0 flex-1">
                  <a href={`#src-${p.key}`} className="font-semibold hover:text-accent">{nameOf(p.key)}</a>
                  <span className="ml-2 text-xs font-semibold text-muted">{on ? (row?.enabled ? "включён" : "включён автоматически") : p.recommended ? "рекомендуется подключить" : "не подходит"}</span>
                  <div className="text-xs text-muted">{p.reason}</div>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted">Не подключаются, потому что у них нет открытого API или правила запрещают автоматический сбор: enbek.kz, OLX Работа, Astana Hub, Хабр Карьера. Вакансии оттуда можно добавлять по ссылке ниже.</p>
      </section>
      {ADAPTERS.map((a) => {
        const row = rows.find((r) => r.key === a.key)!;
        const secret = readSecret(row);
        const missing = a.checkConfig(row.config, secret);
        return (
          <details key={a.key} id={`src-${a.key}`} className="card" open={a.key === "linkedin" || (row.enabled && !!missing)}>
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
