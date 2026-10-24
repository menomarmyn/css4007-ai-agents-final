// Minimal service worker: push notifications + offline fallback page. Data is always fetched live.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (event) => {
  let d = { title: "Job Agent", body: "", url: "/" };
  try { d = { ...d, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(d.title, { body: d.body, data: { url: d.url }, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png" }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil(self.clients.matchAll({ type: "window" }).then((list) => {
    for (const c of list) if ("focus" in c) { c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => new Response("<meta name=viewport content='width=device-width'><body style='font-family:system-ui;padding:2rem'><h3>Нет соединения</h3><p>Агент продолжает работать на сервере. Обновите страницу, когда сеть появится.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
