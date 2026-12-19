import { saveAutoApply } from "@/app/actions";
import type { schema } from "@/db";
import { ExtensionKey } from "./extension-key";

type S = typeof schema.settings.$inferSelect;

/** Settings → «Автоотклики»: how the agent applies, limits, and the browser extension that does it on hh / LinkedIn. */
export function AutoApplyCard({ s, extToday, desired, hasKey, appUrl }: { s: S; extToday: number; desired: string[]; hasKey: boolean; appUrl: string }) {
  const MODES: [string, string, string][] = [
    ["auto", "Сам откликается", "Агент находит вакансии, пишет письмо, и расширение браузера само отправляет отклик на hh.kz и LinkedIn — без твоего одобрения, в пределах лимитов ниже."],
    ["confirm", "С моим одобрением", "Агент готовит отклики, ты нажимаешь «Одобрить» в «Откликах», а расширение отправляет одобренные."],
    ["manual", "Только подготовка", "Агент ищет и пишет письма, ничего не отправляет."],
  ];
  return (
    <section className="card space-y-4" id="extension">
      <div className="flex items-baseline justify-between gap-2"><h2 className="h2">Автоотклики</h2><span className="text-xs text-muted">сегодня отправлено: <b className="text-ink">{extToday}</b> из {s.dailyApplyLimit}</span></div>
      <form action={saveAutoApply} className="space-y-4">
        <div className="grid gap-2">
          {MODES.map(([v, l, d]) => (
            <label key={v} className="flex cursor-pointer gap-3 rounded-2xl border border-line p-3.5 text-sm transition-colors has-[:checked]:border-accent has-[:checked]:bg-mint/45">
              <input type="radio" name="applyMode" value={v} defaultChecked={s.applyMode === v} /><span><b>{l}</b><br /><span className="text-muted">{d}</span></span>
            </label>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <Num name="dailyApplyLimit" label="Откликов в день, максимум" v={s.dailyApplyLimit} />
          <Num name="extMinDelayMin" label="Пауза между откликами, от (мин)" v={s.extMinDelayMin} />
          <Num name="extMaxDelayMin" label="до (мин)" v={s.extMaxDelayMin} />
          <Num name="autoApplyMinScore" label="Мин. балл совпадения" v={s.autoApplyMinScore} />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="extOnlyDesiredTitles" defaultChecked={s.extOnlyDesiredTitles} className="mt-0.5" />
          <span>Сам откликаться только на вакансии с желаемыми должностями из профиля{desired.length ? <> (<b>{desired.slice(0, 4).join(", ")}</b>{desired.length > 4 ? "…" : ""})</> : " — в профиле они не указаны"}. Они всегда идут в очереди первыми.</span>
        </label>
        <button className="btn-primary">Сохранить</button>
      </form>

      <div className="space-y-2 border-t border-line pt-4">
        <div className="text-[15px] font-semibold">Расширение для Chrome</div>
        <p className="text-sm text-muted">Отклики на hh.kz и LinkedIn (Easy Apply) отправляет расширение в твоём браузере, от твоего аккаунта. Анкеты с вопросами, тесты и отклики на сайте компании оно не заполняет — такие заявки остаются «нужно вручную». Кнопка «Пауза» на главной останавливает и его.</p>
        <p className="text-xs text-warn">LinkedIn и hh запрещают автоматизацию в своих правилах — аккаунт могут ограничить. Держи лимит небольшим, а паузу — не короче пары минут.</p>
        <ExtensionKey hasKey={hasKey} appUrl={appUrl} />
      </div>
    </section>
  );
}

function Num({ name, label, v }: { name: string; label: string; v: number }) {
  return <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} defaultValue={v} className="input" inputMode="numeric" /></div>;
}
