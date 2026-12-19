"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ExternalLink, Copy, Check } from "lucide-react";
import { ScoreBadge } from "./ui";
import { approveApplication, approveMany, rejectApplication, snoozeApplication, saveMaterials, confirmSubmitted, regenerateMaterials } from "@/app/actions";

export type QueueItem = {
  id: string; status: string; vacancyId: string; title: string; company: string; score: number | null; scoreMethod: string | null;
  fitSummary: string; risks: string[]; coverLetter: string; recruiterMessage: string; notes: string; highlights: string[]; qa: { q: string; a: string }[];
  resumeTitle: string; resumeText: string; materialsMethod: string | null; sources: { label: string; url: string }[];
  canAutoSubmit: boolean; applyNote: string; openUrl: string;
};

export function QueueList({ pending: allPending, manual: allManual, applyMode, focusId }: { pending: QueueItem[]; manual: QueueItem[]; applyMode: string; focusId?: string }) {
  // "Открыть заявку" links here with ?app=<id>: that application is shown first, open, and scrolled to.
  const focused = focusId ? [...allManual, ...allPending].find((i) => i.id === focusId) : undefined;
  const pending = focused ? allPending.filter((i) => i.id !== focused.id) : allPending;
  const manual = focused ? allManual.filter((i) => i.id !== focused.id) : allManual;
  useEffect(() => { if (focused) document.getElementById(`app-${focused.id}`)?.scrollIntoView({ block: "start" }); }, [focused?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<string[]>([]);
  const [pend, start] = useTransition();
  const router = useRouter();
  const bulk = () => {
    const autoN = pending.filter((p) => sel.includes(p.id) && p.canAutoSubmit).length;
    const msg = `Одобрить ${sel.length} заявок?\n${autoN ? `${autoN} будут отправлены автоматически.\n` : ""}${sel.length - autoN ? `${sel.length - autoN} потребуют ручного завершения на сайте.` : ""}`;
    if (!confirm(msg)) return;
    start(async () => { await approveMany(sel, true); setSel([]); router.refresh(); });
  };
  return (
    <div className="space-y-6">
      {focused && (
        <section id={`app-${focused.id}`} className="scroll-mt-20">
          <h2 className="h2 mb-3">Открытая заявка</h2>
          <Card item={focused} applyMode={applyMode} focused />
        </section>
      )}
      {focusId && !focused && <p className="rounded-2xl bg-sunken px-4 py-3 text-sm text-muted">Эта заявка уже не в очереди — её отправили или убрали в архив. Она есть в трекере.</p>}
      {manual.length > 0 && (
        <section>
          <h2 className="h2 mb-3">Завершите вручную <span className="text-muted">{manual.length}</span></h2>
          <div className="stagger space-y-3">{manual.map((i) => <Card key={i.id} item={i} applyMode={applyMode} />)}</div>
        </section>
      )}
      {pending.length > 0 && (
        <section>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="h2">Ожидают решения <span className="text-muted">{pending.length}</span></h2>
            <label className="ml-auto flex min-h-10 items-center gap-2 text-sm text-muted"><input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={sel.length === pending.length} onChange={(e) => setSel(e.target.checked ? pending.map((p) => p.id) : [])} />Выбрать все</label>
          </div>
          <div className="stagger space-y-3">{pending.map((i) => (
            <Card key={i.id} item={i} applyMode={applyMode} selected={sel.includes(i.id)} onSelect={(on) => setSel(on ? [...sel, i.id] : sel.filter((x) => x !== i.id))} />
          ))}</div>
          {sel.length > 0 && (
            <div className="dropdown-in fixed inset-x-3 bottom-[calc(max(.75rem,env(safe-area-inset-bottom))+80px)] z-20 flex items-center justify-between gap-3 rounded-full bg-forest py-1.5 pl-5 pr-1.5 text-[#F5F8EF] shadow-[0_14px_34px_-10px_rgba(8,72,45,.55)] md:sticky md:bottom-6 md:mt-4">
              <span className="text-sm">Выбрано: {sel.length}</span>
              <button className="btn-lime" disabled={pend} onClick={bulk}>Одобрить выбранные</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="btn text-xs" onClick={async () => { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? <Check size={14} /> : <Copy size={14} />}{label}</button>;
}

function Card({ item: i, applyMode, selected, onSelect, focused }: { item: QueueItem; applyMode: string; selected?: boolean; onSelect?: (on: boolean) => void; focused?: boolean }) {
  const [open, setOpen] = useState(!!focused || i.status === "manual_required");
  const [pend, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<unknown>, ask?: string) => { if (ask && !confirm(ask)) return; start(async () => { try { await fn(); } catch (e) { alert((e as Error).message); } router.refresh(); }); };
  const approveLabel = applyMode !== "manual" && i.canAutoSubmit ? "Одобрить и отправить" : "Одобрить";
  return (
    <div className={`card transition-shadow ${selected || focused ? "!border-accent ring-2 ring-lime" : ""}`}>
      <div className="flex items-start gap-3">
        <ScoreBadge score={i.score} method={i.scoreMethod} />
        <div className="min-w-0 flex-1">
          <Link href={`/vacancies/${i.vacancyId}`} className="display text-[16.5px] font-bold leading-snug tracking-[-0.015em] hover:text-accent">{i.title}</Link>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-muted"><span className="font-medium text-ink">{i.company}</span><span>{i.sources.map((s) => s.label).join(", ")}</span></div>
          {i.fitSummary && <p className="mt-2 rounded-2xl bg-sunken px-3 py-2 text-sm">{i.fitSummary}</p>}
          {!i.canAutoSubmit && i.status !== "manual_required" && <p className="mt-2 text-xs text-muted">После одобрения завершите отклик на сайте — письмо будет готово к копированию.</p>}
          {i.risks.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{i.risks.slice(0, 4).map((r, n) => <li key={n} className="rounded-full bg-warn/10 px-2.5 py-0.5 text-xs text-warn">{r}</li>)}</ul>}
        </div>
        {onSelect && <label className="-m-2 p-2"><span className="sr-only">Выбрать</span><input type="checkbox" className="h-5 w-5 accent-[var(--color-accent)]" checked={!!selected} onChange={(e) => onSelect(e.target.checked)} /></label>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {i.status === "manual_required" ? (
          <>
            <a href={i.openUrl} target="_blank" rel="noopener noreferrer" className="btn-primary"><ExternalLink size={14} />Открыть страницу отклика</a>
            <CopyBtn text={i.coverLetter} label="Копировать письмо" />
            <button className="btn" disabled={pend} onClick={() => run(() => confirmSubmitted(i.id), "Подтвердите: вы действительно отправили отклик на сайте?")}>Я отправил(а) отклик</button>
            <button className="btn" disabled={pend} onClick={() => run(() => rejectApplication(i.id))}>В архив</button>
          </>
        ) : (
          <>
            <button className="btn-primary" disabled={pend} onClick={() => run(() => approveApplication(i.id), i.canAutoSubmit && applyMode !== "manual" ? "Отправить отклик работодателю?" : undefined)}>{approveLabel}</button>
            <button className="btn" disabled={pend} onClick={() => run(() => rejectApplication(i.id))}>Отклонить</button>
            <button className="btn" disabled={pend} onClick={() => run(() => snoozeApplication(i.id, 3))}>Отложить на 3 дня</button>
            <a href={i.openUrl} target="_blank" rel="noopener noreferrer" className="btn"><ExternalLink size={14} />Вакансия</a>
          </>
        )}
        <button className="btn ml-auto" onClick={() => setOpen(!open)}>{open ? "Свернуть" : "Письмо и резюме"}</button>
      </div>
      {i.status === "manual_required" && <p className="mt-2 text-xs text-muted">{i.applyNote}</p>}
      {open && (
        <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => saveMaterials(i.id, f)); }} className="mt-4 space-y-3 border-t border-line pt-4">
          <div className="flex items-center justify-between"><span className="label">Сопроводительное письмо {i.materialsMethod === "template" && <span className="text-warn">(шаблон — AI недоступен)</span>}{!i.materialsMethod && <span className="text-muted">(готовится…)</span>}</span><CopyBtn text={i.coverLetter} label="Копировать" /></div>
          <textarea name="coverLetter" defaultValue={i.coverLetter} rows={9} className="input" />
          <div className="flex items-center justify-between"><span className="label">Сообщение рекрутеру</span><CopyBtn text={i.recruiterMessage} label="Копировать" /></div>
          <textarea name="recruiterMessage" defaultValue={i.recruiterMessage} rows={3} className="input" />
          {i.highlights.length > 0 && <div><span className="label">Ключевые достижения для акцента</span><ul className="list-disc pl-5 text-sm">{i.highlights.map((h, n) => <li key={n}>{h}</li>)}</ul></div>}
          {i.qa.length > 0 && <div><span className="label">Ответы на типовые вопросы</span>{i.qa.map((x, n) => <div key={n} className="mt-1 text-sm"><b>{x.q}</b><br />{x.a}</div>)}</div>}
          <span className="label">Резюме: {i.resumeTitle}</span>
          <textarea name="resumeText" defaultValue={i.resumeText} rows={6} className="input font-mono text-xs" />
          <span className="label">Заметки</span>
          <textarea name="notes" defaultValue={i.notes} rows={2} className="input" />
          <div className="flex gap-2"><button className="btn-primary" disabled={pend}>Сохранить</button><button type="button" className="btn" disabled={pend} onClick={() => run(() => regenerateMaterials(i.id), "Пересоздать материалы? Текущие правки будут заменены.")}>Пересоздать</button></div>
        </form>
      )}
    </div>
  );
}
