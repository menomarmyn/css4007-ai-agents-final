/*
 * LinkedIn Easy Apply. Goes through the steps of the Easy Apply dialog, fills an empty cover-letter
 * field with the Hiredly letter and submits. Stops with needs_manual when a required question is
 * empty (it never invents answers), when the job uses an external "Apply" site, or when LinkedIn shows a form error.
 */
(() => {
  const HL = globalThis.HL;

  const MODAL = [".jobs-easy-apply-modal", '[data-test-modal-id="easy-apply-modal"]', '[role="dialog"]'];
  const APPLIED_TEXT = /\bApplied\b.*\bago\b|Application submitted|Отклик отправлен|Вы откликнулись/i;
  const SENT_TEXT = /Your application was sent|Application sent|Заявка отправлена|Ваша заявка отправлена/i;

  const modal = (doc) => HL.q(doc, MODAL);

  /** Required inputs in the current step that are still empty. */
  function emptyRequired(root) {
    const out = [];
    for (const el of root.querySelectorAll("input, textarea, select")) {
      if (!HL.visible(el) || el.type === "hidden" || el.disabled) continue;
      const required = el.required || el.getAttribute("aria-required") === "true";
      if (!required) continue;
      if (el.type === "radio" || el.type === "checkbox") {
        const group = el.name ? root.querySelectorAll(`input[name="${CSS.escape(el.name)}"]`) : [el];
        if (![...group].some((x) => x.checked)) out.push(el);
      } else if (!String(el.value || "").trim() || (el.tagName === "SELECT" && /^Select an option$|^Выберите/i.test(el.selectedOptions?.[0]?.textContent || ""))) out.push(el);
    }
    return out;
  }

  const labelOf = (root, el) => HL.text(root.querySelector(`label[for="${el.id}"]`)) || el.getAttribute("aria-label") || el.name || "поле";

  async function run(doc, job, opts) {
    if (/\/login|\/checkpoint|\/authwall/.test(doc.location?.pathname || "")) return HL.done("failed", "not_logged_in: войдите в LinkedIn в этом браузере");
    if (HL.pageHas(doc, APPLIED_TEXT)) return HL.done("already_applied");

    const easy = HL.byText(doc, /Easy Apply|Простая подача|Откликнуться в один клик/i, "button");
    if (!easy) {
      const ext = HL.byText(doc, /^Apply$|^Откликнуться$/i, "button, a");
      return HL.done("needs_manual", ext ? "отклик на сайте компании (не Easy Apply)" : "нет кнопки Easy Apply");
    }
    await HL.pause();
    HL.click(easy);
    if (!(await HL.waitFor(() => modal(doc), 10000))) return HL.done("failed", "окно Easy Apply не открылось");

    for (let step = 1; step <= 10; step++) {
      await HL.pause(600);
      const m = modal(doc);
      if (!m) return HL.pageHas(doc, SENT_TEXT) ? HL.done("submitted") : HL.done("failed", "окно Easy Apply закрылось");

      // cover letter field, if this step has one and it is empty
      for (const ta of m.querySelectorAll("textarea")) {
        const label = labelOf(m, ta);
        if (/cover letter|сопроводительн/i.test(label) && !ta.value.trim() && job.coverLetter) HL.fill(ta, job.coverLetter);
      }

      const missing = emptyRequired(m);
      if (missing.length) return HL.done("needs_manual", `обязательные вопросы без ответа: ${missing.slice(0, 3).map((e) => labelOf(m, e)).join("; ")}`);

      const submit = HL.byText(m, /Submit application|Отправить заявку|Отправить отклик/i, "button");
      const next = submit || HL.byText(m, /Review|Continue to next step|^Next$|Проверить|Далее|Перейти к следующему шагу/i, "button");
      if (!next) return HL.done("needs_manual", `шаг ${step}: не нашёл кнопку «Далее»`);
      if (submit && !opts.autoSubmit) return HL.done("dry_run", "дошёл до отправки, отправка выключена в настройках");

      HL.click(next);
      if (submit) {
        const ok = await HL.waitFor(() => HL.pageHas(doc, SENT_TEXT), 15000);
        // close the "application sent" dialog so the tab is left clean
        const dismiss = HL.byText(doc, /^Dismiss$|^Done$|^Готово$|^Закрыть$/i, "button");
        if (dismiss) HL.click(dismiss);
        return ok ? HL.done("submitted") : HL.done("failed", "после отправки не увидел подтверждения LinkedIn");
      }
      await HL.sleep(800);
      if (m.querySelector(".artdeco-inline-feedback--error")) return HL.done("needs_manual", `шаг ${step}: LinkedIn показал ошибку в форме`);
    }
    return HL.done("needs_manual", "слишком много шагов в анкете");
  }

  HL.sites.linkedin = { name: "linkedin", run };
})();
