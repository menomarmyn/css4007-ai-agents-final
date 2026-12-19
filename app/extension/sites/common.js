/* Shared helpers for the site scripts. Plain script (content scripts cannot be ES modules): exposes globalThis.HL. */
(() => {
  const HL = (globalThis.HL = globalThis.HL || {});
  HL.sites = HL.sites || {};

  HL.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  /** a human-ish pause: base ms ± 40 % */
  HL.pause = (base = 700) => HL.sleep(Math.round(base * (0.6 + Math.random() * 0.8)));

  HL.visible = (el) => !!el && el.isConnected && !el.hidden && (el.getClientRects ? el.getClientRects().length > 0 || el.offsetParent !== null || HL.testMode : true);

  /** First element matching any selector (and visible). */
  HL.q = (root, selectors) => {
    for (const s of [].concat(selectors)) {
      for (const el of root.querySelectorAll(s)) if (HL.visible(el)) return el;
    }
    return null;
  };

  HL.text = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();

  /** A clickable element whose text or aria-label matches the regexp. */
  HL.byText = (root, re, tags = "button, a, [role=button]") => {
    for (const el of root.querySelectorAll(tags)) {
      if (!HL.visible(el) || el.disabled) continue;
      if (re.test(HL.text(el)) || re.test(el.getAttribute("aria-label") || "")) return el;
    }
    return null;
  };

  HL.pageHas = (doc, re) => re.test(HL.text(doc.body));

  /** Waits until fn() returns something truthy (checked every 250 ms). */
  HL.waitFor = async (fn, timeoutMs = 12000) => {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) return null;
      await HL.sleep(250);
    }
  };

  /** Sets a value so that React / Ember forms notice it. */
  HL.fill = (el, value) => {
    el.focus();
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(el, value); else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur?.();
  };

  HL.click = (el) => { el.scrollIntoView?.({ block: "center" }); el.click(); };

  /** Result helpers: what the site script returns to the runner. */
  HL.done = (outcome, detail = "") => ({ outcome, detail });
})();
