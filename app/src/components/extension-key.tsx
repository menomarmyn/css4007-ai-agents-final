"use client";
import { useState, useTransition } from "react";
import { Copy, KeyRound, Check } from "lucide-react";
import { createExtensionKey, revokeExtensionKey } from "@/app/actions";

export function ExtensionKey({ hasKey, appUrl }: { hasKey: boolean; appUrl: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pend, start] = useTransition();
  const copy = async () => { if (token) { await navigator.clipboard.writeText(token).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); } };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Адрес приложения для расширения: <code className="rounded bg-sunken px-1.5 py-0.5 text-ink">{appUrl}</code></p>
      {token ? (
        <div className="rounded-2xl border border-accent bg-mint/40 p-3">
          <div className="text-[13px] font-semibold">Ключ (показывается один раз — вставь его в настройки расширения):</div>
          <div className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-xl bg-surface px-3 py-2 text-[13px]">{token}</code>
            <button type="button" className="btn shrink-0" onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Скопировано" : "Копировать"}</button></div>
        </div>
      ) : (
        <p className="text-sm">{hasKey ? "Ключ создан. Новый ключ заменит старый — расширение придётся настроить заново." : "Ключа ещё нет."}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={pend} onClick={() => start(async () => setToken(await createExtensionKey()))}><KeyRound size={16} />{hasKey ? "Создать новый ключ" : "Создать ключ"}</button>
        {hasKey && <button type="button" className="btn-danger" disabled={pend} onClick={() => start(async () => { await revokeExtensionKey(); setToken(null); })}>Отозвать</button>}
      </div>
    </div>
  );
}
