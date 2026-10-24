"use client";
import { useEffect, useState } from "react";

function b64ToUint8(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function PushSetup({ publicKey, configured }: { publicKey: string; configured: boolean }) {
  const [state, setState] = useState("");
  const [standalone, setStandalone] = useState(true);
  useEffect(() => { setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true); }, []);
  const ios = typeof navigator !== "undefined" && /iPhone|iPad/.test(navigator.userAgent);
  async function enable() {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setState("Этот браузер не поддерживает push. На iPhone: установите приложение на экран «Домой» (iOS 16.4+)."); return; }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState("Разрешение не выдано"); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(publicKey) });
      const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) });
      setState(r.ok ? "Подписка оформлена на этом устройстве" : "Ошибка сохранения подписки");
    } catch (e) { setState((e as Error).message); }
  }
  return (
    <div className="card space-y-3 text-sm">
      <div className="h2">Push-уведомления на этом устройстве</div>
      {!configured ? <p className="text-warn">На сервере не заданы VAPID-ключи (pnpm gen-keys). Уведомления видны в разделе «События».</p> : (
        <>
          {ios && !standalone && <p className="text-muted">На iPhone push работает только из установленного приложения: Safari → «Поделиться» → «На экран Домой», затем откройте Job Agent с экрана и включите здесь.</p>}
          <div className="flex flex-wrap gap-2"><button className="btn-primary" onClick={enable}>Включить уведомления</button>
            <button className="btn" onClick={async () => { const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ test: true }) }); setState(r.ok ? "Тест отправлен" : "Ошибка"); }}>Тестовое уведомление</button></div>
          {state && <p className="text-muted">{state}</p>}
        </>
      )}
    </div>
  );
}
