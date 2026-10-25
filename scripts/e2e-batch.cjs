/* eslint-disable @typescript-eslint/no-require-imports */
// Batch mode e2e: auto-copy on open, new tab per vacancy, hotkeys Space / Esc / X.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const BASE = process.env.E2E_URL || "http://localhost:3100";
const PW = process.env.E2E_PASSWORD || "local-test-pass-123";
function ok(c, m) { if (!c) throw new Error("FAIL: " + m); console.log("✓ " + m); }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  // vacancy pages are external; serve a stub instead of hitting the network
  await ctx.route(/hh\.kz|linkedin\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>vacancy</title>stub" }));
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/login"); await page.fill("input[name=password]", PW); await page.click("button"); await page.waitForURL(BASE + "/");
  const clip = () => page.evaluate(() => navigator.clipboard.readText());
  let tab, t;
  if (process.env.BATCH_ESC) {
    // Esc flow (needs ≥2 items): skip without opening; the next Space opens it, never marks it sent
    await page.goto(BASE + "/queue/batch");
    tab = ctx.waitForEvent("page"); await page.click("button:text-is('Начать')"); await tab; await page.bringToFront();
    await page.keyboard.press("Escape");
    await page.waitForSelector("text=Открыть вакансию и скопировать письмо");
    ok(true, "Esc = skip; next card waits to be opened");
    tab = ctx.waitForEvent("page"); await page.keyboard.press("Space"); t = await tab; await page.bringToFront();
    ok(await page.isVisible("text=Отправил, дальше"), "first Space after Esc only opens the vacancy, does not mark it sent");
    ok((await clip()) === "Письмо B2", "…and copies its letter");
    ok(errors.length === 0, "no client-side JS errors");
    await browser.close(); console.log("BATCH ESC E2E PASSED"); return;
  }
  await page.goto(BASE + "/queue");
  ok(await page.isVisible("text=Пакетный режим"), "queue shows batch mode button");
  await page.click("text=Пакетный режим");
  await page.waitForSelector("text=Начать");
  tab = ctx.waitForEvent("page");
  await page.click("button:text-is('Начать')");
  t = await tab; await t.waitForLoadState();
  ok(t.url().includes("/vacancy/B1"), "Start opens the best vacancy first in a new tab");
  await page.bringToFront();
  await page.waitForSelector("text=Письмо в буфере обмена");
  ok((await clip()) === "Письмо B1", "its cover letter was copied to the clipboard automatically");

  await page.fill("#letter", "Письмо B1 (исправлено)");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  tab = ctx.waitForEvent("page");
  await page.keyboard.press("Space");
  t = await tab; await t.waitForLoadState(); await page.bringToFront();
  ok(t.url().includes("/vacancy/B2"), "Space = sent, opens the next vacancy");
  await page.waitForSelector("text=2 из 3");
  ok((await clip()) === "Письмо B2", "next letter copied automatically");

  tab = ctx.waitForEvent("page");
  await page.keyboard.press("ArrowRight");
  t = await tab; await t.waitForLoadState(); await page.bringToFront();
  ok(t.url().includes("/jobs/view/B3"), "→ = skip, opens the next one");
  ok((await clip()) === "Письмо B3", "letter for the third vacancy copied");
  await page.keyboard.press("x");
  await page.waitForSelector("h1:text-is('Готово')");
  const txt = await page.textContent("main");
  ok(/1\s*отправлено/.test(txt) && /1\s*пропущено/.test(txt) && /1\s*отклонено/.test(txt), "summary shows 1 sent / 1 skipped / 1 rejected");
  ok(errors.length === 0, "no client-side JS errors" + (errors.length ? ": " + errors.join("; ") : ""));
  await browser.close();
  console.log("BATCH E2E PASSED");
})().catch((e) => { console.error(e.message); process.exit(1); });
