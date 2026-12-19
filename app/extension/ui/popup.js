const LABEL = { submitted: "отправлен", already_applied: "уже был", needs_manual: "вручную", failed: "ошибка", dry_run: "проверка", skipped: "пропущен" };
const $ = (id) => document.getElementById(id);

async function render() {
  const { state } = await chrome.storage.local.get("state");
  const s = state || { running: false, log: [], done: 0, message: "" };
  const cfg = await chrome.storage.sync.get(["baseUrl", "token"]);
  $("done").textContent = s.day === new Date().toISOString().slice(0, 10) ? s.done || 0 : 0;
  $("msg").textContent = s.message || (s.running ? "Работает" : "Остановлено");
  $("start").hidden = s.running; $("stop").hidden = !s.running;
  $("cfg").hidden = !!(cfg.baseUrl && cfg.token); $("start").disabled = !(cfg.baseUrl && cfg.token);
  const ul = $("log"); ul.textContent = "";
  for (const l of (s.log || []).slice(0, 10)) {
    const li = document.createElement("li");
    const tag = document.createElement("span"); tag.className = `tag ${l.outcome}`; tag.textContent = LABEL[l.outcome] || l.outcome;
    li.append(tag, `${l.title} — ${l.company}`);
    if (l.detail) { const d = document.createElement("div"); d.className = "muted"; d.textContent = l.detail; li.append(d); }
    ul.append(li);
  }
  if (!ul.children.length) { const li = document.createElement("li"); li.className = "muted"; li.textContent = "Пока пусто"; ul.append(li); }
}

$("start").onclick = () => chrome.runtime.sendMessage({ type: "start" }, render);
$("stop").onclick = () => chrome.runtime.sendMessage({ type: "stop" }, render);
chrome.storage.onChanged.addListener(render);
render();
