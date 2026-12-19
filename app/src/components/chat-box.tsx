"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowUp, Search, FileText, ListChecks, Wrench, RotateCcw, Trash2 } from "lucide-react";
import clsx from "clsx";
import { sendChatMessage, clearChat } from "@/app/chat/actions";
import type { ChatTraceItem } from "@/db/schema";

export type UiMessage = { id: string; role: "user" | "assistant" | "error"; content: string; trace?: ChatTraceItem[] | null; stopReason?: string | null };

const TOOL_LABEL: Record<string, { label: string; icon: typeof Search }> = {
  search_vacancies: { label: "Поиск вакансий", icon: Search },
  get_vacancy: { label: "Карточка вакансии", icon: FileText },
  get_tracker_summary: { label: "Трекер откликов", icon: ListChecks },
};

const EXAMPLES = [
  "Покажи вакансии с баллом выше 80",
  "Какие удалённые вакансии я ещё не откликнул?",
  "Что у меня сейчас на этапе собеседования?",
  "Расскажи подробнее про самую подходящую вакансию",
  "Как подготовиться к собеседованию на Product Manager?",
];

const MAX = 2000;

export function ChatBox({ initial, blocked }: { initial: UiMessage[]; blocked: string | null }) {
  const [msgs, setMsgs] = useState<UiMessage[]>(initial);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: msgs.length > initial.length ? "smooth" : "auto", block: "end" }); }, [msgs.length, pending, initial.length]);
  useEffect(() => { const a = area.current; if (a) { a.style.height = "auto"; a.style.height = Math.min(a.scrollHeight, 160) + "px"; } }, [text]);

  const send = (q: string) => {
    const question = q.trim();
    if (!question || pending || question.length > MAX) return;
    setText("");
    const tmp = `u-${Date.now()}`;
    setMsgs((m) => [...m.filter((x) => x.role !== "error"), { id: tmp, role: "user", content: question }]);
    start(async () => {
      try {
        const r = await sendChatMessage(question);
        setMsgs((m) => r.ok
          ? [...m, { id: `a-${Date.now()}`, role: "assistant", content: r.answer, trace: r.trace, stopReason: r.stopReason }]
          : [...m.filter((x) => x.id !== tmp), { id: tmp, role: "user", content: question }, { id: `e-${Date.now()}`, role: "error", content: r.error }]);
      } catch {
        setMsgs((m) => [...m, { id: `e-${Date.now()}`, role: "error", content: "Не удалось связаться с сервером. Проверьте интернет и попробуйте ещё раз." }]);
      }
    });
  };

  const lastUser = [...msgs].reverse().find((m) => m.role === "user");

  return (
    <div className="flex min-h-[calc(100dvh-220px)] flex-col md:min-h-[calc(100dvh-200px)]">
      <div className="flex-1 space-y-4 pb-4">
        {msgs.length === 0 && (
          <div className="page-in rounded-[28px] bg-forest p-5 text-[#F5F8EF] sm:p-7">
            <div className="display text-[24px] font-extrabold leading-tight tracking-[-0.035em] sm:text-[30px]">Спроси про свои вакансии</div>
            <p className="mt-2 max-w-md text-[14px] text-[#F5F8EF]/75">Агент сам решает, какие данные посмотреть: ищет вакансии, открывает карточку или смотрит трекер. Отвечает только по реальным данным, ничего не меняет.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {EXAMPLES.map((e) => <button key={e} type="button" disabled={!!blocked || pending} onClick={() => send(e)} className="rounded-full bg-white/10 px-3.5 py-2 text-left text-[13.5px] font-medium transition-colors hover:bg-white/20 active:scale-[.97] disabled:opacity-50">{e}</button>)}
            </div>
          </div>
        )}

        {msgs.map((m) => (
          <div key={m.id} className={clsx("dropdown-in flex", m.role === "user" ? "justify-end" : "justify-start")}>
            {m.role === "user" && <div className="max-w-[85%] whitespace-pre-wrap rounded-[22px] rounded-br-md bg-forest px-4 py-2.5 text-[15px] text-[#F5F8EF]">{m.content}</div>}
            {m.role === "assistant" && (
              <div className="max-w-[92%] space-y-2">
                {!!m.trace?.length && <ToolChips trace={m.trace} />}
                <div className="rounded-[22px] rounded-bl-md border border-line bg-surface px-4 py-3 text-[15px] leading-relaxed"><Formatted text={m.content} /></div>
                {m.stopReason === "max_rounds" && <div className="pl-2 text-xs text-warn">Агент остановился на лимите шагов.</div>}
              </div>
            )}
            {m.role === "error" && (
              <div className="max-w-[92%] rounded-[22px] border border-bad/30 bg-bad/5 px-4 py-3 text-[14px] text-bad">
                {m.content}
                {lastUser && <button type="button" onClick={() => { setMsgs((x) => x.filter((y) => y.id !== lastUser.id && y.role !== "error")); send(lastUser.content); }} className="mt-2 flex items-center gap-1.5 font-semibold underline-offset-2 hover:underline"><RotateCcw size={14} />Повторить</button>}
              </div>
            )}
          </div>
        ))}

        {pending && (
          <div className="flex items-center gap-2 pl-1 text-[13px] text-muted" role="status">
            <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${i * 120}ms` }} />)}</span>
            Агент смотрит данные…
          </div>
        )}
        <div ref={end} className="scroll-mb-44 md:scroll-mb-28" />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="sticky bottom-[calc(max(.75rem,env(safe-area-inset-bottom))+68px)] z-10 -mx-4 bg-gradient-to-t from-bg from-70% to-transparent px-4 pb-3 pt-6 md:bottom-0 md:mx-0 md:px-0 md:pb-6">
        {blocked && <p className="mb-2 rounded-2xl bg-warn/10 px-4 py-2.5 text-[13.5px] text-warn">{blocked}</p>}
        <div className="flex items-end gap-2 rounded-[26px] border border-line bg-surface p-1.5 pl-4 shadow-[0_14px_34px_-14px_rgba(8,72,45,.4)] focus-within:border-accent">
          <textarea ref={area} value={text} rows={1} maxLength={MAX + 200} disabled={!!blocked} placeholder={blocked ? "Чат недоступен" : "Спроси агента…"} aria-label="Сообщение агенту"
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }}
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-base outline-none focus-visible:outline-none sm:text-[15px]" />
          <button type="submit" aria-label="Отправить" disabled={pending || !text.trim() || text.trim().length > MAX || !!blocked}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lime text-forest transition-transform active:scale-90 disabled:bg-sunken disabled:text-muted"><ArrowUp size={20} strokeWidth={2.6} /></button>
        </div>
        {text.length > MAX - 200 && <p className={clsx("mt-1 pr-3 text-right text-xs", text.length > MAX ? "text-bad" : "text-muted")}>{text.length} / {MAX}</p>}
      </form>
    </div>
  );
}

function ToolChips({ trace }: { trace: ChatTraceItem[] }) {
  return (
    <details className="group pl-1">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1.5">
        {trace.map((t, i) => {
          const meta = TOOL_LABEL[t.tool] ?? { label: t.tool, icon: Wrench };
          const Icon = meta.icon;
          return <span key={i} className={clsx("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold", t.ok ? "bg-mint text-forest" : "bg-bad/10 text-bad")}><Icon size={12} strokeWidth={2.5} />{meta.label}{!t.ok && " — ошибка"}</span>;
        })}
        <span className="text-[12px] text-muted group-open:hidden">подробнее</span>
      </summary>
      <ul className="mt-2 space-y-1.5">
        {trace.map((t, i) => (
          <li key={i} className="rounded-2xl bg-sunken px-3 py-2 font-mono text-[11.5px] leading-snug text-muted">
            <span className="font-semibold text-ink">{t.tool}</span>({JSON.stringify(t.args)}) · {t.ms} мс{t.error && <span className="text-bad"> · {t.error}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Minimal formatting for model answers: paragraphs, "- " / "1. " lists and **bold**. No HTML is injected. */
function Formatted({ text }: { text: string }) {
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => part.startsWith("**") && part.endsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : part);
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          return <ul key={i} className="space-y-1">{lines.map((l, j) => <li key={j} className="flex gap-2"><span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-lime ring-2 ring-mint" /><span>{bold(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""))}</span></li>)}</ul>;
        }
        return <p key={i} className="whitespace-pre-wrap">{bold(b)}</p>;
      })}
    </div>
  );
}

export function ClearChatButton() {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn" disabled={pending} onClick={() => { if (confirm("Очистить историю чата?")) start(() => clearChat()); }}>
      <Trash2 size={15} />Очистить
    </button>
  );
}
