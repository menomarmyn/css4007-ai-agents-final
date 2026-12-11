"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, SkipForward, X } from "lucide-react";
import { batchReject, batchSubmitted } from "@/app/actions";
import { ScoreRing, plural } from "./ui";

export type BatchItem = { id: string; title: string; company: string; score: number | null; scoreMethod: string | null; coverLetter: string; openUrl: string; source: string; fitSummary: string };
type Outcome = "sent" | "skipped" | "rejected";

/** Clipboard write must happen inside a user gesture (click / keydown) — especially on iOS Safari. */
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy"); ta.remove(); return ok;
  } catch { return false; }
}

export function BatchRunner({ items: initialItems }: { items: BatchItem[] }) {
  // Freeze the list for this session: server refreshes after each action must not shift the order.
  const [items] = useState(initialItems);
  const [idx, setIdx] = useState(-1); // -1 = not started
  const [letters, setLetters] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, i.coverLetter])));
  const [done, setDone] = useState<Record<string, Outcome>>({});
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const [needsOpen, setNeedsOpen] = useState(false); // after Esc the browser forbids opening tabs / copying
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(0);
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const taRef = useRef<HTMLTextAreaElement>(null);
  const cur = idx >= 0 ? items[idx] : null;

  /** Copy the letter and open the vacancy — both inside the same user gesture. */
  const openItem = useCallback(async (i: number) => {
    const it = items[i];
    if (!it) { setIdx(items.length); return; }
    setIdx(i); setErr(""); setNeedsOpen(false);
    window.open(it.openUrl, "_blank", "noopener");
    const ok = await copyText(letters[it.id] ?? it.coverLetter);
    setCopied(ok ? "ok" : "fail");
  }, [items, letters]);

  const finish = useCallback((outcome: Outcome, canOpen = true) => {
    if (!cur) return;
    const id = cur.id, next = idx + 1;
    setDone((d) => ({ ...d, [id]: outcome }));
    // Open the next one right away (same gesture), save the result in the background.
    if (canOpen) void openItem(next);
    else if (next >= items.length) setIdx(items.length);
    else { setIdx(next); setCopied(null); setNeedsOpen(true); }
    if (outcome !== "skipped") {
      // Saves are chained so they never block the conveyor and never run out of order.
      const title = cur.title, letter = letters[id];
      saveChain.current = saveChain.current.then(async () => {
        setSaving((n) => n + 1);
        try { if (outcome === "sent") await batchSubmitted(id, letter); else await batchReject(id); }
        catch (e) { setErr(`Не удалось сохранить «${title}»: ${(e as Error).message}`); setDone((d) => { const n = { ...d }; delete n[id]; return n; }); }
        finally { setSaving((n) => n - 1); }
      });
    }
  }, [cur, idx, items.length, letters, openItem]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      if (typing) { if (e.key === "Escape") (e.target as HTMLElement).blur(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (idx < 0) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void openItem(0); } return; }
      if (!cur) return;
      // After Esc the current card hasn't been opened yet: the first Space/Enter opens it, never marks it sent.
      if (needsOpen && (e.key === " " || e.key === "Enter" || e.key === "o" || e.key === "щ")) { e.preventDefault(); void openItem(idx); return; }
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); finish("sent"); }
      else if (e.key === "ArrowRight" || e.key === "s" || e.key === "ы") { e.preventDefault(); finish("skipped"); }
      else if (e.key === "Escape") { e.preventDefault(); finish("skipped", false); }
      else if (e.key === "x" || e.key === "ч") { e.preventDefault(); finish("rejected"); }
      else if (e.key === "c" || e.key === "с") { e.preventDefault(); void copyText(letters[cur.id]).then((ok) => setCopied(ok ? "ok" : "fail")); }
      else if (e.key === "o" || e.key === "щ") { e.preventDefault(); window.open(cur.openUrl, "_blank", "noopener"); }
      else if (e.key === "e" || e.key === "у") { e.preventDefault(); taRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [idx, cur, finish, openItem, letters, needsOpen]);

  const stats = { sent: Object.values(done).filter((d) => d === "sent").length, skipped: Object.values(done).filter((d) => d === "skipped").length, rejected: Object.values(done).filter((d) => d === "rejected").length };

  if (items.length === 0) {
    return <div className="mt-6 rounded-2xl border border-dashed border-line px-5 py-10 text-center"><div className="font-semibold">Нет откликов с готовым письмом</div><p className="mt-1.5 text-sm text-muted">Когда агент подготовит письма, их можно будет разобрать здесь подряд.</p></div>;
  }

  if (idx < 0) {
    return (
      <div className="mt-4 space-y-5">
        <h1 className="h1">Пакетный режим</h1>
        <p className="max-w-prose text-[15px] text-muted">Вакансии открываются по очереди, письмо к каждой сразу копируется. Вставьте его на сайте, откликнитесь, вернитесь сюда и подтвердите, тогда откроется следующая.</p>
        <div className="card">
          <div className="display text-[40px] font-semibold leading-none">{items.length}</div>
          <div className="mt-1 text-sm text-muted">{plural(items.length, "отклик", "отклика", "откликов")} с готовым письмом, от лучших к худшим</div>
          <button className="btn-primary mt-5 min-h-12 w-full text-[15px] sm:w-auto" onClick={() => void openItem(0)}>Начать</button>
        </div>
        <Keys />
      </div>
    );
  }

  if (!cur) {
    return (
      <div className="mt-4 space-y-5">
        <h1 className="h1">Готово</h1>
        <div className="card grid grid-cols-3 text-center">
          <div><div className="display text-3xl font-semibold text-accent">{stats.sent}</div><div className="text-[13px] text-muted">отправлено</div></div>
          <div><div className="display text-3xl font-semibold">{stats.skipped}</div><div className="text-[13px] text-muted">пропущено</div></div>
          <div><div className="display text-3xl font-semibold">{stats.rejected}</div><div className="text-[13px] text-muted">отклонено</div></div>
        </div>
        {err && <p className="text-sm text-bad">{err}</p>}
        <div className="flex flex-wrap gap-2"><Link href="/tracker?status=submitted" className="btn-primary">Открыть трекер</Link>{stats.skipped > 0 && <Link href="/queue" className="btn">Вернуться к пропущенным</Link>}</div>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted">{idx + 1} из {items.length}</span>
        <span className="text-sm text-muted">отправлено {stats.sent}{saving > 0 ? ", сохраняю…" : ""}</span>
      </div>
      <div className="h-1 rounded-full bg-sunken"><div className="h-1 rounded-full bg-accent transition-[width]" style={{ width: `${(idx / items.length) * 100}%` }} /></div>

      <div className="card">
        <div className="flex items-start gap-3.5">
          <ScoreRing score={cur.score} method={cur.scoreMethod} size={52} />
          <div className="min-w-0 flex-1">
            <h1 className="display text-[20px] font-semibold leading-tight">{cur.title}</h1>
            <div className="mt-1 flex flex-wrap gap-x-3 text-[13px] text-muted"><span className="font-medium text-ink">{cur.company}</span><span>{cur.source}</span></div>
          </div>
        </div>
        {cur.fitSummary && <p className="mt-3 text-sm">{cur.fitSummary}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="btn" onClick={() => window.open(cur.openUrl, "_blank", "noopener")}><ExternalLink size={15} />Открыть снова</button>
          <button className="btn" onClick={() => void copyText(letters[cur.id]).then((ok) => setCopied(ok ? "ok" : "fail"))}><Copy size={15} />Скопировать письмо</button>
          {copied === "ok" && <span className="text-[13px] font-medium text-accent">Письмо в буфере обмена</span>}
          {copied === "fail" && <span className="text-[13px] text-warn">Не удалось скопировать — нажмите «Скопировать письмо»</span>}
        </div>
      </div>

      <div>
        <label className="label" htmlFor="letter">Сопроводительное письмо</label>
        <textarea id="letter" ref={taRef} rows={9} className="input" value={letters[cur.id] ?? ""} onChange={(e) => setLetters((l) => ({ ...l, [cur.id]: e.target.value }))} />
        <p className="mt-1 text-xs text-muted">Если поправили текст, скопируйте его заново. Изменения сохранятся вместе с отметкой «Отправил».</p>
      </div>
      {err && <p className="text-sm text-bad">{err}</p>}

      {needsOpen ? (
        <div className="sticky bottom-[calc(max(.75rem,env(safe-area-inset-bottom))+80px)] z-10 rounded-2xl border border-line bg-surface/95 p-2 shadow-lg backdrop-blur md:bottom-4">
          <button className="btn-primary min-h-12 w-full text-[15px]" onClick={() => void openItem(idx)}><ExternalLink size={17} />Открыть вакансию и скопировать письмо <Kbd>Пробел</Kbd></button>
        </div>
      ) : (
      <div className="sticky bottom-[calc(max(.75rem,env(safe-area-inset-bottom))+80px)] z-10 grid grid-cols-[1fr_auto_auto] gap-2 rounded-2xl border border-line bg-surface/95 p-2 shadow-lg backdrop-blur md:bottom-4">
        <button className="btn-primary min-h-12 text-[15px]" onClick={() => finish("sent")}><Check size={18} />Отправил, дальше <Kbd>Пробел</Kbd></button>
        <button className="btn min-h-12" onClick={() => finish("skipped")} title="Пропустить (→ или Esc)"><SkipForward size={17} /><span className="hidden sm:inline">Пропустить</span> <Kbd>→</Kbd></button>
        <button className="btn min-h-12 text-bad" onClick={() => finish("rejected")} title="Не подходит (X)"><X size={17} /><span className="hidden sm:inline">Не подходит</span> <Kbd>X</Kbd></button>
      </div>
      )}
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="ml-1 hidden rounded-md border border-current/25 px-1.5 py-px text-[11px] font-medium opacity-80 md:inline">{children}</kbd>;
}

function Keys() {
  const rows: [string, string][] = [["Пробел или Enter", "отправил, открыть следующую"], ["→ или S", "пропустить и открыть следующую"], ["Esc", "пропустить (следующая откроется по Пробелу)"], ["X", "не подходит, убрать из очереди"], ["C", "скопировать письмо ещё раз"], ["O", "открыть вакансию ещё раз"], ["E", "редактировать письмо"]];
  return (
    <div className="hidden rounded-2xl border border-line p-4 md:block">
      <div className="mb-2 text-sm font-semibold">Клавиши</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">{rows.map(([k, v]) => <div key={k} className="contents"><dt><kbd className="rounded-md border border-line bg-sunken px-1.5 py-px text-xs">{k}</kbd></dt><dd className="text-muted">{v}</dd></div>)}</dl>
    </div>
  );
}
