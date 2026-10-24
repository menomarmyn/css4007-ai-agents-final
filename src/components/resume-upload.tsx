"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function ResumeUpload() {
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <label className="btn w-fit">
      {busy ? "Загрузка…" : "Загрузить резюме (PDF или DOCX)"}
      <input type="file" accept=".pdf,.docx" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        setBusy(true); setMsg("");
        const fd = new FormData(); fd.append("file", f);
        const r = await fetch("/api/resume", { method: "POST", body: fd });
        const j = await r.json().catch(() => ({}));
        setBusy(false); setMsg(r.ok ? `Загружено, извлечено ${j.chars} символов` : j.error ?? "Ошибка");
        router.refresh();
      }} />
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </label>
  );
}
