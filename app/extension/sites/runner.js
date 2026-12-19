/*
 * Runs on every hh / LinkedIn page load. Asks the background worker whether this tab has a job;
 * if yes, runs the site script once and sends the result back. Tabs the user opened themselves get no job.
 */
(() => {
  const HL = globalThis.HL;
  if (HL.started) return;
  HL.started = true;
  const site = HL.sites.hh || HL.sites.linkedin;

  chrome.runtime.sendMessage({ type: "job?" }, async (reply) => {
    if (chrome.runtime.lastError || !reply?.job) return;
    let result;
    try {
      result = await site.run(document, reply.job, reply.opts || { autoSubmit: true });
    } catch (e) {
      result = { outcome: "failed", detail: `ошибка скрипта: ${e?.message || e}` };
    }
    chrome.runtime.sendMessage({ type: "result", jobId: reply.job.id, ...result });
  });
})();
