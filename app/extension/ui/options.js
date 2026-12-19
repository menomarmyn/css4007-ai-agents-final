import { DEFAULTS, normalizeBaseUrl } from "../lib.js";
const $ = (id) => document.getElementById(id);
const status = (t, bad) => { $("status").textContent = t; $("status").style.color = bad ? "#C23B2F" : ""; };

const cfg = { ...DEFAULTS, ...(await chrome.storage.sync.get(Object.keys(DEFAULTS))) };
$("baseUrl").value = cfg.baseUrl; $("token").value = cfg.token; $("autoSubmit").checked = cfg.autoSubmit;
$("minDelaySec").value = cfg.minDelaySec; $("maxDelaySec").value = cfg.maxDelaySec;

$("save").onclick = async () => {
  const baseUrl = normalizeBaseUrl($("baseUrl").value);
  if (!baseUrl) return status("Адрес должен начинаться с https://", true);
  // the worker may call this origin only after the user grants it
  const granted = await chrome.permissions.request({ origins: [`${baseUrl}/*`] });
  if (!granted) return status("Без доступа к адресу Hiredly расширение не сможет работать", true);
  await chrome.storage.sync.set({
    baseUrl, token: $("token").value.trim(), autoSubmit: $("autoSubmit").checked,
    minDelaySec: Math.max(30, Number($("minDelaySec").value) || DEFAULTS.minDelaySec),
    maxDelaySec: Math.max(30, Number($("maxDelaySec").value) || DEFAULTS.maxDelaySec),
  });
  status("Проверяю…");
  chrome.runtime.sendMessage({ type: "ping" }, (r) => status(r?.ok ? "Подключено к Hiredly ✓" : `Ошибка: ${r?.error || "нет ответа"}`, !r?.ok));
};
