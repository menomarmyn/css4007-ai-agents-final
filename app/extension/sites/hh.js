/*
 * hh.kz / hh.ru: respond to a vacancy with the cover letter prepared in Hiredly.
 * Anything the script is not sure about (a test from the employer, extra questions, an external
 * "apply on company site" link, no visible confirmation) ends as needs_manual or failed — it never guesses.
 */
(() => {
  const HL = globalThis.HL;

  const SEL = {
    login: ['[data-qa="login"]', 'a[href*="/account/login"]'],
    respond: ['[data-qa="vacancy-response-link-top"]', '[data-qa="vacancy-response-link-bottom"]'],
    already: ['[data-qa="vacancy-response-link-view-topic"]', '[data-qa="vacancy-response-success-standard-notification"]'],
    relocationConfirm: ['[data-qa="relocation-warning-confirm"]'],
    letterToggle: ['[data-qa="vacancy-response-letter-toggle"]', '[data-qa="add-cover-letter"]'],
    letter: ['[data-qa="vacancy-response-popup-form-letter-input"]', 'textarea[name="letter"]', '[data-qa="vacancy-response-letter-informer"] textarea'],
    submit: ['[data-qa="vacancy-response-submit-popup"]', '[data-qa="vacancy-response-letter-submit"]'],
    test: ['[data-qa="task-body"]', '[data-qa="employer-asking-for-test"]', '[data-qa="vacancy-response-question"]'],
    success: ['[data-qa="vacancy-response-success-standard-notification"]', '[data-qa="vacancy-response-link-view-topic"]'],
  };
  const SUCCESS_TEXT = /Отклик отправлен|Резюме доставлено|Вы откликнулись|Response sent|You have applied/i;
  const ALREADY_TEXT = /Вы откликнулись|Вы уже откликались|You have applied/i;

  async function run(doc, job, opts) {
    if (HL.q(doc, SEL.login) && !HL.q(doc, SEL.respond)) return HL.done("failed", "not_logged_in: войдите в hh в этом браузере");
    if (HL.q(doc, SEL.already) || HL.pageHas(doc, ALREADY_TEXT)) return HL.done("already_applied");

    // 1. the respond button (on the vacancy page) — the response page itself has no such button
    const onResponsePage = /vacancy_response/.test(doc.location?.pathname || "");
    if (!onResponsePage) {
      const btn = HL.q(doc, SEL.respond) || HL.byText(doc, /^Откликнуться$|^Respond$/i);
      if (!btn) return HL.done("needs_manual", "на странице нет кнопки «Откликнуться»");
      const href = btn.getAttribute("href") || "";
      if (btn.tagName === "A" && /^https?:/i.test(href) && !/\bhh\.(kz|ru)\b/i.test(href)) return HL.done("needs_manual", "отклик на сайте работодателя");
      // On hh the first click can submit at once (one resume, no letter required), so check mode stops here.
      if (!opts.autoSubmit) return HL.done("dry_run", "кнопка «Откликнуться» найдена; в режиме проверки её не нажимаю — на hh первый клик может сразу отправить отклик");
      await HL.pause();
      HL.click(btn);
    }

    // 2. what opened: relocation warning, the response form, or an instant success
    const state = await HL.waitFor(() =>
      (HL.q(doc, SEL.relocationConfirm) && "relocation") ||
      (HL.q(doc, SEL.test) && "test") ||
      ((HL.q(doc, SEL.letter) || HL.q(doc, SEL.letterToggle) || HL.q(doc, SEL.submit)) && "form") ||
      ((HL.q(doc, SEL.success) || HL.pageHas(doc, SUCCESS_TEXT)) && "success"), 15000);
    if (!state) return HL.done("failed", "форма отклика не появилась");
    if (state === "success") return HL.done("submitted", "hh отправил отклик сразу");
    if (state === "relocation") { await HL.pause(); HL.click(HL.q(doc, SEL.relocationConfirm)); await HL.waitFor(() => HL.q(doc, SEL.letter) || HL.q(doc, SEL.submit) || HL.q(doc, SEL.test), 10000); }
    if (HL.q(doc, SEL.test)) return HL.done("needs_manual", "работодатель просит тест или ответы на вопросы");

    // 3. cover letter
    if (job.coverLetter) {
      let area = HL.q(doc, SEL.letter);
      if (!area) { const t = HL.q(doc, SEL.letterToggle); if (t) { HL.click(t); area = await HL.waitFor(() => HL.q(doc, SEL.letter), 5000); } }
      if (area) { await HL.pause(400); HL.fill(area, job.coverLetter); }
    }

    // 4. submit
    const submit = HL.q(doc, SEL.submit) || HL.byText(doc, /^Откликнуться$|^Отправить$|^Respond$/i, "button");
    if (!submit) return HL.done("needs_manual", "не нашёл кнопку отправки в форме");
    if (!opts.autoSubmit) return HL.done("dry_run", "письмо вставлено, отправка выключена в настройках");
    await HL.pause();
    HL.click(submit);
    const ok = await HL.waitFor(() => HL.q(doc, SEL.success) || HL.pageHas(doc, SUCCESS_TEXT), 15000);
    return ok ? HL.done("submitted") : HL.done("failed", "после отправки не увидел подтверждения hh");
  }

  HL.sites.hh = { name: "hh", run };
})();
