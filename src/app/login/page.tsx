"use client";
import { useState } from "react";

export default function Login() {
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/auth/login", { method: "POST", body: new FormData(e.currentTarget) });
    if (r.ok) location.href = "/"; else { setErr((await r.json().catch(() => ({}))).error ?? "Ошибка входа"); setBusy(false); }
  }
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <div className="flex items-center gap-2 font-semibold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white">J</span>Job Agent</div>
        <div><label className="label" htmlFor="pw">Пароль</label><input id="pw" name="password" type="password" autoComplete="current-password" className="input" required autoFocus /></div>
        {err && <p className="text-sm text-bad">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? "Вход…" : "Войти"}</button>
      </form>
    </div>
  );
}
