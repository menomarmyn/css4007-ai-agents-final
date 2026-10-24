"use client";
import { useState } from "react";
import { Logo } from "@/components/nav";

export default function Login() {
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/auth/login", { method: "POST", body: new FormData(e.currentTarget) });
    if (r.ok) location.href = "/"; else { setErr((await r.json().catch(() => ({}))).error ?? "Ошибка входа"); setBusy(false); }
  }
  return (
    <div className="flex min-h-dvh flex-col justify-center px-5 py-10">
      <form onSubmit={submit} className="mx-auto w-full max-w-sm space-y-5">
        <Logo size={48} />
        <div><h1 className="display text-[28px] font-semibold leading-tight tracking-tight">Ваш поиск работы продолжается</h1><p className="mt-2 text-sm text-muted">Войдите, чтобы увидеть новые вакансии и отклики.</p></div>
        <div><label className="label" htmlFor="pw">Пароль</label><input id="pw" name="password" type="password" autoComplete="current-password" className="input" required autoFocus /></div>
        {err && <p className="text-sm text-bad">{err}</p>}
        <button className="btn-primary min-h-12 w-full text-[15px]" disabled={busy}>{busy ? "Вход…" : "Войти"}</button>
      </form>
    </div>
  );
}
