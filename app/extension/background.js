/*
 * Background worker: one application at a time.
 *   tick → GET /api/ext/queue → open the vacancy in a background tab → the site script applies →
 *   POST /api/ext/result → close the tab → random pause (alarm) → next tick.
 * The server decides what may be applied to (only approved ones, daily limit, pause); this worker
 * only executes. Service workers can be suspended at any time, so all state lives in chrome.storage.
 */
import { DEFAULTS, JOB_TIMEOUT_MS, MAX_LOADS_PER_JOB, nextDelaySec, SERVER_OUTCOMES, stopReasonFor, siteOf, today, pushLog } from "./lib.js";

const TICK = "hiredly-tick";

const getCfg = async () => ({ ...DEFAULTS, ...(await chrome.storage.sync.get(Object.keys(DEFAULTS))) });
const getState = async () => (await chrome.storage.local.get("state")).state || { running: false, current: null, log: [], day: today(), done: 0, message: "" };
const setState = async (patch) => { const s = { ...(await getState()), ...patch }; await chrome.storage.local.set({ state: s }); return s; };

async function api(path, init = {}) {
  const cfg = await getCfg();
  if (!cfg.baseUrl || !cfg.token) throw new Error("Не настроены адрес Hiredly и ключ — откройте настройки расширения");
  const res = await fetch(`${cfg.baseUrl}${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${cfg.token}`, ...(init.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Hiredly ответил ${res.status}`);
  return body;
}

async function log(line) { const s = await getState(); await setState({ log: pushLog(s.log, line) }); }

async function stop(message) {
  const tabId = (await getState()).current?.tabId;
  await chrome.alarms.clear(TICK);
  await setState({ running: false, current: null, message: message || "Остановлено" });
  if (tabId) chrome.tabs.remove(tabId).catch(() => {});
  chrome.action.setBadgeText({ text: "" });
}

async function idle(min, why) {
  await chrome.alarms.create(TICK, { when: Date.now() + min * 60000 });
  const at = new Date(Date.now() + min * 60000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  await setState({ message: `${why} (в ${at})` });
}

async function scheduleNext(sec) {
  await chrome.alarms.create(TICK, { when: Date.now() + sec * 1000 });
  await setState({ message: `Следующий отклик через ~${Math.round(sec / 60) || 1} мин` });
}

async function tick() {
  let s = await getState();
  if (!s.running) return;
  if (s.day !== today()) s = await setState({ day: today(), done: 0 });

  // a job is in progress: wait for it, or give up after the timeout
  if (s.current) {
    if (Date.now() - s.current.startedAt < JOB_TIMEOUT_MS) return chrome.alarms.create(TICK, { when: Date.now() + 20000 });
    await finish(s.current.job, { outcome: "failed", detail: "страница не ответила за 3 минуты" });
    return;
  }

  let q;
  try { q = await api("/api/ext/queue"); } catch (e) { return stop(e.message); }
  if (q.cooldown) await setState({ cooldown: q.cooldown });
  // Nothing to send right now: keep running and look again later (the run only ends with «Стоп»).
  if (q.paused) return idle(30, "Агент на паузе в Hiredly — жду");
  if (q.mode === "manual") return idle(60, "В Hiredly выбран режим «Только подготовка» — жду");
  if (q.limitLeft === 0) return idle(60, "Дневной лимит откликов исчерпан — продолжу завтра");
  const job = (q.jobs || []).find((j) => siteOf(j.url));
  if (!job) return idle(30, q.mode === "auto" ? "Подходящих вакансий пока нет — проверю позже" : "Нет одобренных вакансий — проверю позже");
  const tab = await chrome.tabs.create({ url: job.url, active: false });
  await setState({ current: { job, tabId: tab.id, startedAt: Date.now(), loads: 0 }, message: `Откликаюсь: ${job.title} — ${job.company}` });
  chrome.action.setBadgeText({ text: "…" });
  chrome.alarms.create(TICK, { when: Date.now() + 20000 });
}

async function finish(job, result) {
  const cfg = await getCfg();
  const tabId = (await getState()).current?.tabId;
  await setState({ current: null }); // first, so the tab-closed listener does not treat it as a manual close
  if (tabId) chrome.tabs.remove(tabId).catch(() => {});
  chrome.action.setBadgeText({ text: "" });

  if (result.outcome === "dry_run") {
    await log({ title: job.title, company: job.company, outcome: "dry_run", detail: result.detail });
  } else if (SERVER_OUTCOMES.includes(result.outcome)) {
    try {
      await api("/api/ext/result", { method: "POST", body: JSON.stringify({ applicationId: job.id, outcome: result.outcome, source: siteOf(job.url), detail: result.detail || undefined }) });
    } catch (e) {
      await log({ title: job.title, company: job.company, outcome: "failed", detail: `не удалось сообщить Hiredly: ${e.message}` });
      return stop(e.message);
    }
    await log({ title: job.title, company: job.company, outcome: result.outcome, detail: result.detail });
    if (result.outcome === "submitted") await setState({ done: (await getState()).done + 1 });
  }

  const why = stopReasonFor(result);
  if (why) return stop(why);
  if (!(await getState()).running) return;
  const cd = (await getState()).cooldown;
  await scheduleNext(result.outcome === "submitted" ? nextDelaySec(cd?.minSec ?? cfg.minDelaySec, cd?.maxSec ?? cfg.maxDelaySec) : 20);
}

chrome.alarms.onAlarm.addListener((a) => { if (a.name === TICK) tick(); });

// Chrome was restarted while a run was on: continue it (a half-done job tab is gone, so drop it).
chrome.runtime.onStartup.addListener(async () => {
  const s = await getState();
  if (s.running) { await setState({ current: null }); chrome.alarms.create(TICK, { when: Date.now() + 15000 }); }
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    const s = await getState();
    if (msg.type === "job?") {
      // only the tab this worker opened gets the job, and only a few times (page reloads / navigation)
      if (!s.running || !s.current || sender.tab?.id !== s.current.tabId || s.current.loads >= MAX_LOADS_PER_JOB) return reply({});
      await setState({ current: { ...s.current, loads: s.current.loads + 1 } });
      const cfg = await getCfg();
      return reply({ job: s.current.job, opts: { autoSubmit: cfg.autoSubmit } });
    }
    if (msg.type === "result") {
      if (s.current && sender.tab?.id === s.current.tabId && msg.jobId === s.current.job.id) await finish(s.current.job, msg);
      return reply({ ok: true });
    }
    if (msg.type === "start") {
      if (s.running) return reply({ ok: true });
      await setState({ running: true, message: "Запуск…" });
      tick();
      return reply({ ok: true });
    }
    if (msg.type === "stop") { await stop("Остановлено вами"); return reply({ ok: true }); }
    if (msg.type === "ping") {
      try { await api("/api/ext/ping"); reply({ ok: true }); } catch (e) { reply({ ok: false, error: e.message }); }
      return;
    }
    reply({});
  })();
  return true; // async reply
});

// the user closed the job tab by hand: treat it as a stop of that attempt, keep the run going
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const s = await getState();
  if (s.current?.tabId === tabId && s.running) {
    await setState({ current: null });
    await log({ title: s.current.job.title, company: s.current.job.company, outcome: "skipped", detail: "вкладку закрыли вручную" });
    await scheduleNext(20);
  }
});
