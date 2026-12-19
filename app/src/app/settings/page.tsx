import { ADAPTERS } from "@/sources/registry";
import { getSettings } from "@/core/state";
import { aiConfigured, aiProvider, monthSpendUsd, modelFast, modelSmart } from "@/core/ai";
import { pushConfigured } from "@/core/notify";
import { saveSettings } from "@/app/actions";
import { PageHeader } from "@/components/ui";
import { PushSetup } from "@/components/push-setup";
import { LogoutButton } from "@/components/logout";
import { ExtensionKey } from "@/components/extension-key";
import { headers } from "next/headers";
import { extSubmittedToday } from "@/core/ext";
import Link from "next/link";
import { User, Plug, Bell, ChevronRight } from "lucide-react";

const CATS: [string, string][] = [["match", "Подходящие вакансии"], ["approval", "Заявки на одобрение"], ["submitted", "Отправленные заявки"], ["reply", "Ответы работодателей"], ["interview", "Собеседования"], ["manual", "Нужно ручное действие"], ["integration", "Сбои интеграций"], ["error", "Критические ошибки"], ["reminder", "Напоминания"]];

export default async function SettingsPage() {
  const s = await getSettings();
  const spend = await monthSpendUsd();
  const h = await headers();
  const appUrl = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`;
  const extToday = await extSubmittedToday();
  const N = ({ name, label, v, hint }: { name: string; label: string; v: number | string | null; hint?: string }) => (
    <div><label className="label">{label}</label><input name={name} defaultValue={v ?? ""} className="input" inputMode="numeric" />{hint && <p className="mt-1 text-xs text-muted">{hint}</p>}</div>
  );
  return (
    <div className="space-y-4">
      <PageHeader title="Настройки" note="под тебя" actions={<LogoutButton />} />
      <nav className="card overflow-hidden !p-0 md:hidden">
        {[["/profile", "Профиль и резюме", User], ["/sources", "Источники вакансий", Plug], ["/activity", "События и аналитика", Bell]].map(([href, label, Icon]) => {
          const I = Icon as typeof User;
          return <Link key={href as string} href={href as string} className="flex items-center gap-3 border-b border-line px-4 py-3.5 text-[15px] font-medium last:border-0 active:bg-sunken"><span className="grid h-9 w-9 place-items-center rounded-full bg-mint text-forest"><I size={18} /></span>{label as string}<ChevronRight size={18} className="ml-auto text-muted" /></Link>;
        })}
      </nav>
      <form action={saveSettings} className="space-y-4">
        <div className="card space-y-3">
          <div className="h2">Режим подачи откликов</div>
          {[["manual", "Ручной", "Агент ищет вакансии и готовит материалы, ничего не отправляет."], ["confirm", "С подтверждением (рекомендуется)", "Отправка только после вашего одобрения в очереди."], ["auto", "Автоматический", "Агент сам отправляет подходящие заявки в пределах ограничений — только там, где источник это поддерживает и разрешает."]].map(([v, l, d]) => (
            <label key={v} className="flex cursor-pointer gap-3 rounded-2xl border border-line p-3.5 text-sm transition-colors has-[:checked]:border-accent has-[:checked]:bg-mint/45"><input type="radio" name="applyMode" value={v} defaultChecked={s.applyMode === v} /><span><b>{l}</b><br /><span className="text-muted">{d}</span></span></label>
          ))}
          <p className="text-xs text-warn">Сейчас ни один подключённый источник не предоставляет соискателю разрешённого API для отправки (hh закрыл его 15.12.2025, у LinkedIn его нет). Поэтому отклики на этих сайтах подаёт расширение для браузера (ниже) в твоём аккаунте, а где оно не справляется — ты вручную; агент готовит письмо и открывает нужную страницу.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <N name="autoApplyMinScore" label="Мин. балл для автоподачи" v={s.autoApplyMinScore} />
            <N name="dailyApplyLimit" label="Лимит автоподач в день" v={s.dailyApplyLimit} />
            <div><span className="label">Разрешённые источники для автоподачи</span><div className="flex flex-wrap gap-3 text-sm">{ADAPTERS.filter((a) => a.capabilities.apply).map((a) => <label key={a.key}><input type="checkbox" name="autoAllowedSources" value={a.key} defaultChecked={s.autoAllowedSources.includes(a.key)} /> {a.name}</label>)}{ADAPTERS.every((a) => !a.capabilities.apply) && <span className="text-xs text-muted">нет источников с поддержкой</span>}</div></div>
          </div>
          <p className="text-xs text-muted">Исключённые компании, должности и минимальная зарплата задаются в профиле и применяются ко всем режимам. Аварийная остановка — кнопка «Пауза» на главной.</p>
        </div>

        <div className="card grid gap-3 sm:grid-cols-3">
          <div className="h2 sm:col-span-3">Поиск и оценка</div>
          <N name="searchIntervalMinutes" label="Интервал поиска, мин" v={s.searchIntervalMinutes} hint="15–1440. Для источников с лимитами (Remotive) действует их собственный минимум." />
          <N name="autoQueueMinScore" label="Мин. балл для очереди откликов" v={s.autoQueueMinScore} />
          <N name="highMatchScore" label="«Высокое совпадение» от" v={s.highMatchScore} />
          <div><label className="label">Часовой пояс</label><input name="timezone" defaultValue={s.timezone} className="input" /></div>
        </div>

        <div className="card space-y-3">
          <div className="h2">AI</div>
          <p className="text-sm">{aiConfigured() ? <>Подключён: <b>{aiProvider()}</b>. Модели: <code>{modelFast()}</code> (оценка), <code>{modelSmart()}</code> (письма). Потрачено в этом месяце: <b>${spend.toFixed(3)}</b>.</> : <span className="text-warn">AI-ключ не задан (ANTHROPIC_API_KEY, OPENAI_API_KEY или OPENROUTER_API_KEY) — работает бесплатная базовая оценка и шаблонные письма.</span>}</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="aiEnabled" defaultChecked={s.aiEnabled} />Использовать AI</label>
          <div className="max-w-xs"><N name="aiMonthlyBudgetUsd" label="Месячный бюджет AI, $" v={s.aiMonthlyBudgetUsd} hint="При достижении AI-запросы останавливаются." /></div>
        </div>

        <div className="card space-y-3">
          <div className="h2">Уведомления</div>
          <div className="grid gap-2 text-sm sm:grid-cols-3">{CATS.map(([v, l]) => <label key={v} className="flex items-center gap-2"><input type="checkbox" name="notifyCategories" value={v} defaultChecked={s.notifyCategories.includes(v)} />{l}</label>)}</div>
          <div className="grid max-w-md grid-cols-2 gap-3"><N name="quietHoursStart" label="Тихие часы: с (0–23)" v={s.quietHoursStart} /><N name="quietHoursEnd" label="до (0–23)" v={s.quietHoursEnd} /></div>
        </div>
        <button className="btn-primary">Сохранить настройки</button>
      </form>
      <div className="card space-y-3" id="extension">
        <div className="h2">Расширение для браузера</div>
        <p className="text-sm">Расширение Hiredly для Chrome само откликается на <b>одобренные</b> тобой вакансии на hh.kz и LinkedIn (Easy Apply) в твоём браузере: открывает вакансию, вставляет сопроводительное письмо и нажимает «Откликнуться». Если нужна анкета или внешний сайт — помечает заявку «нужно вручную».</p>
        <p className="text-xs text-muted">Ограничения: не больше {s.dailyApplyLimit} откликов в день (поле «Лимит автоподач в день» выше), пауза между откликами, кнопка «Пауза» на главной останавливает и расширение. Сегодня отправлено расширением: <b>{extToday}</b>.</p>
        <p className="text-xs text-warn">LinkedIn и hh запрещают автоматизацию в своих правилах — аккаунт могут ограничить. Используешь на свой риск; держи лимит небольшим.</p>
        <ExtensionKey hasKey={!!s.extTokenHash} appUrl={appUrl} />
      </div>
      <PushSetup publicKey={process.env.VAPID_PUBLIC_KEY ?? ""} configured={pushConfigured()} />
    </div>
  );
}
