"use client";
import { useId, useMemo, useRef, useState } from "react";
import { Plus, X, Sparkles, FileText, Briefcase } from "lucide-react";
import clsx from "clsx";

export type PickerGroup = { key: string; label: string; /** short reason shown in the dropdown */ short?: string; icon?: "resume" | "vacancies" | "sparkles"; items: { name: string; count?: number }[] };

/**
 * Chips + a search box with a dropdown. The chosen values are submitted as one comma-separated
 * hidden field, so the server keeps parsing it exactly like the old text input.
 */
export function TagPicker({ name, label, initial, groups = [], catalog = [], placeholder = "Начни печатать…", hint, countLabel }: {
  name: string; label: string; initial: string[]; groups?: PickerGroup[]; catalog?: string[]; placeholder?: string; hint?: string;
  /** e.g. (n) => `в ${n} вакансиях` */ countLabel?: Record<string, (n: number) => string>;
}) {
  const [tags, setTags] = useState<string[]>(initial.filter(Boolean));
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const has = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const add = (t: string) => { const v = t.replace(/,/g, " ").trim(); if (v && !has(v)) setTags((cur) => [...cur, v]); setQ(""); setHi(0); input.current?.focus(); };
  const remove = (t: string) => setTags((cur) => cur.filter((x) => x !== t));

  // Dropdown options: group suggestions first (they carry a reason), then the catalogue.
  const options = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const seen = new Set<string>();
    const out: { name: string; why?: string; group?: PickerGroup["icon"] }[] = [];
    const push = (n: string, why?: string, group?: PickerGroup["icon"]) => {
      const k = n.toLowerCase();
      if (seen.has(k) || has(n) || (needle && !k.includes(needle))) return;
      seen.add(k); out.push({ name: n, why, group });
    };
    for (const g of groups) for (const it of g.items) push(it.name, it.count && countLabel?.[g.key] ? countLabel[g.key](it.count) : g.short ?? g.label, g.icon);
    for (const c of catalog) push(c);
    return out.slice(0, needle ? 12 : 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, tags, groups, catalog]);
  const exact = options.some((o) => o.name.toLowerCase() === q.trim().toLowerCase());
  const total = options.length + (q.trim() && !exact ? 1 : 0);

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(total - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter" || e.key === ",") {
      if (!q.trim() && e.key === "Enter") return; // let Enter submit nothing silly
      e.preventDefault();
      if (open && hi < options.length) add(options[hi].name); else add(q);
    } else if (e.key === "Backspace" && !q && tags.length) remove(tags[tags.length - 1]);
    else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={tags.join(", ")} />
      <div>
        <span className="label" id={`${listId}-l`}>{label}</span>
        <div className="relative">
          <div onClick={() => input.current?.focus()} className="flex min-h-12 cursor-text flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-surface p-1.5 transition-[border-color,box-shadow] focus-within:border-accent focus-within:shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-lime)_45%,transparent)]">
            {tags.map((t) => (
              <span key={t} className="dropdown-in inline-flex items-center gap-1 rounded-full bg-forest py-1 pl-3 pr-1 text-[13px] font-semibold text-[#F5F8EF]">
                {t}
                <button type="button" aria-label={`Убрать ${t}`} onClick={(e) => { e.stopPropagation(); remove(t); }} className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/15"><X size={13} strokeWidth={2.6} /></button>
              </span>
            ))}
            <input ref={input} value={q} placeholder={tags.length ? "Добавить…" : placeholder} aria-labelledby={`${listId}-l`}
              role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
              onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey}
              className="min-w-[8rem] flex-1 bg-transparent px-2 py-1.5 text-base outline-none focus-visible:outline-none sm:text-[15px]" />
          </div>
          {open && total > 0 && (
            <ul id={listId} role="listbox" className="dropdown-in absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-72 overflow-auto rounded-2xl border border-line bg-surface p-1.5 shadow-[0_18px_40px_-16px_rgba(8,72,45,.35)]">
              {options.map((o, i) => (
                <li key={o.name} role="option" aria-selected={i === hi} onMouseDown={(e) => { e.preventDefault(); add(o.name); }} onMouseEnter={() => setHi(i)}
                  className={clsx("flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-[15px]", i === hi && "bg-mint/60")}>
                  <GroupIcon kind={o.group} />
                  <span className="font-medium">{o.name}</span>
                  {o.why && <span className="ml-auto truncate text-[12px] text-muted">{o.why}</span>}
                </li>
              ))}
              {q.trim() && !exact && (
                <li role="option" aria-selected={hi === options.length} onMouseDown={(e) => { e.preventDefault(); add(q); }} onMouseEnter={() => setHi(options.length)}
                  className={clsx("flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-[15px]", hi === options.length && "bg-mint/60")}>
                  <Plus size={16} className="text-accent" />Добавить «{q.trim()}»
                </li>
              )}
            </ul>
          )}
        </div>
        {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
      </div>

      {groups.map((g, gi) => {
        // an item already offered by an earlier group is not repeated
        const earlier = new Set(groups.slice(0, gi).flatMap((x) => x.items.map((it) => it.name.toLowerCase())));
        const left = g.items.filter((it) => !has(it.name) && !earlier.has(it.name.toLowerCase()));
        if (!left.length) return null;
        return (
          <div key={g.key}>
            <div className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-muted"><GroupIcon kind={g.icon} />{g.label}</div>
            <div className="flex flex-wrap gap-1.5">
              {left.slice(0, 14).map((it) => (
                <button type="button" key={it.name} onClick={() => add(it.name)} className="chip !min-h-8 border-dashed hover:border-accent hover:bg-mint/40">
                  <Plus size={13} className="text-accent" />{it.name}{it.count && countLabel?.[g.key] ? <span className="text-[11px] text-muted">{it.count}</span> : null}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function GroupIcon({ kind }: { kind?: PickerGroup["icon"] }) {
  if (kind === "resume") return <FileText size={14} className="shrink-0 text-accent" />;
  if (kind === "vacancies") return <Briefcase size={14} className="shrink-0 text-accent" />;
  if (kind === "sparkles") return <Sparkles size={14} className="shrink-0 text-accent" />;
  return <span className="h-3.5 w-3.5 shrink-0" />;
}
