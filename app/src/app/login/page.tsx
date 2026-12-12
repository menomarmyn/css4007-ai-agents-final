"use client";
import { useRef, useState } from "react";
import { HeroCarousel, type HeroCard } from "@/components/hero-carousel";
import { HiredlyMark } from "@/components/nav";

const CARDS: HeroCard[] = [
  { role: "Product Manager", place: "Алматы · гибрид", source: "hh.kz", match: 91, bg: "#08482D", ink: "#F5F8EF" },
  { role: "Бизнес-аналитик", place: "Астана · офис", source: "LinkedIn", match: 87, bg: "#DAE7C7", ink: "#08482D" },
  { role: "AI Product Analyst", place: "Удалённо", source: "Greenhouse", match: 84, bg: "#C8E86B", ink: "#16300F" },
  { role: "Data Analyst", place: "Алматы · офис", source: "Jooble", match: 79, bg: "#FFFFFF", ink: "#101410" },
  { role: "Project Manager", place: "Удалённо", source: "Remotive", match: 76, bg: "#0F5C3B", ink: "#E8F3DA" },
  { role: "Account Manager", place: "Алматы · гибрид", source: "hh.kz", match: 74, bg: "#F2D7A6", ink: "#3D2A00" },
  { role: "Solutions Analyst", place: "Удалённо", source: "Lever", match: 82, bg: "#B9D7A8", ink: "#0B3A24" },
  { role: "Business Development", place: "Алматы · офис", source: "LinkedIn", match: 78, bg: "#101410", ink: "#DAE7C7" },
  { role: "Операционный менеджер", place: "Шымкент · офис", source: "hh.kz", match: 71, bg: "#E6EFD9", ink: "#08482D" },
  { role: "Junior PM", place: "Удалённо", source: "Ashby", match: 88, bg: "#2F7A4F", ink: "#F5F8EF" },
];

export default function Login() {
  const [open, setOpen] = useState(false), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const pw = useRef<HTMLInputElement>(null);
  const reveal = () => { setOpen(true); setTimeout(() => pw.current?.focus(), 60); };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/auth/login", { method: "POST", body: new FormData(e.currentTarget) });
    if (r.ok) location.href = "/"; else { setErr((await r.json().catch(() => ({}))).error ?? "Ошибка входа"); setBusy(false); }
  }

  return (
    <div className="hl">
      <div className="hl-frame">
        <header className="hl-top">
          <a href="/login" className="hl-logo" aria-label="Hiredly"><HiredlyMark size={28} /><span>Hiredly</span></a>
          <button type="button" className="hl-pill hl-pill-dark" onClick={reveal}>Войти</button>
        </header>

        <p className="hl-badge">Персональный AI-агент для поиска работы</p>
        <h1 className="hl-h1"><span className="hl-l1">Работа сама</span><span className="hl-l2">находит тебя</span></h1>
        <p className="hl-sub">Hiredly каждый день собирает вакансии с hh.kz, LinkedIn и карьерных сайтов, сверяет их с твоим резюме и готовит отклики. Тебе остаётся выбрать.</p>

        <svg className="hl-doodle" viewBox="0 0 60 60" aria-hidden="true"><path d="M14 46 L30 14 M30 46 L46 14" /></svg>
        <div className="hl-note hl-note-a" aria-hidden="true">Матч<br />с резюме</div>
        <svg className="hl-arrow-a" viewBox="0 0 200 240" aria-hidden="true"><path d="M150 10 C 190 70, 170 150, 70 210 M70 210 l 26 -4 M70 210 l 10 -24" /></svg>

        <HeroCarousel cards={CARDS} />

        <div className="hl-cta">
          {open ? (
            <form onSubmit={submit} className="hl-form">
              <label htmlFor="pw" className="sr-only">Пароль</label>
              <input ref={pw} id="pw" name="password" type="password" autoComplete="current-password" placeholder="Пароль" required />
              <button className="hl-go" disabled={busy} aria-label="Войти">{busy ? "…" : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              )}</button>
            </form>
          ) : (
            <button type="button" className="hl-pill hl-pill-big" onClick={reveal}>Войти в Hiredly</button>
          )}
          {err && <p className="hl-err" role="alert">{err}</p>}
        </div>
        <div className="hl-note hl-note-b" aria-hidden="true">без ручного<br />поиска</div>
        <svg className="hl-arrow-b" viewBox="0 0 80 60" aria-hidden="true"><path d="M8 8 C 20 40, 40 50, 70 48 M70 48 l -14 -8 M70 48 l -14 8" /></svg>
      </div>
    </div>
  );
}
