/* eslint-disable @typescript-eslint/no-require-imports */
// End-to-end smoke test against a running app: E2E_URL (default http://localhost:3100), E2E_PASSWORD.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const BASE = process.env.E2E_URL || "http://localhost:3100";
const PW = process.env.E2E_PASSWORD || "local-test-pass-123";
const SHOTS = process.env.E2E_SHOTS || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function ok(c, m) { if (!c) throw new Error("FAIL: " + m); console.log("✓ " + m); }

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept().catch(() => undefined));
  const shot = async (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });

  await page.goto(BASE + "/");
  ok(page.url().endsWith("/login"), "unauthenticated user is redirected to /login");
  const api = await page.request.get(BASE + "/api/resume");
  ok(api.status() === 401 || api.status() === 405, "API is protected without session");
  await page.fill("input[name=password]", "wrong-password");
  await page.click("button");
  await page.waitForSelector("text=Неверный пароль");
  ok(true, "wrong password is rejected");
  await page.fill("input[name=password]", PW);
  await page.click("button");
  await page.waitForURL(BASE + "/");
  ok(await page.isVisible("h1:has-text(\"Главная\")"), "login works, dashboard renders");
  await shot("01-dashboard-empty");

  // Profile
  await page.goto(BASE + "/profile");
  await page.fill("#fullName", "Тест Тестов");
  await page.fill("#desiredTitles", "Data Analyst, Аналитик данных");
  await page.fill("#skills", "Python, SQL, Power BI, Airflow");
  await page.fill("#cities", "Алматы");
  await page.fill("#salaryMin", "600000");
  await page.click("text=Сохранить профиль");
  await page.waitForSelector("text=Сохранено");
  await sleep(1500);
  ok((await page.inputValue("#desiredTitles")).includes("Data Analyst"), "fields keep their values right after saving (no reset)");
  await page.reload();
  ok((await page.inputValue("#skills")).includes("Airflow"), "profile is saved and persists after reload");

  // Manual import
  await page.goto(BASE + "/sources");
  await page.fill("#import input[name=url]", "https://www.linkedin.com/jobs/view/4011122233/?trk=x");
  await page.fill("#import input[name=title]", "Data Analyst");
  await page.fill("#import input[name=company]", "E2E Company");
  await page.fill("#import input[name=location]", "Алматы");
  await page.fill("#import textarea[name=description]", "Ищем аналитика: Python, SQL, Power BI, Airflow. Зарплата обсуждается.");
  await page.click("#import button");
  await sleep(1500);
  await page.goto(BASE + "/vacancies");
  ok(await page.isVisible("text=E2E Company"), "imported vacancy appears in list");
  await shot("02-vacancies");
  await page.click("text=E2E Company");
  await page.waitForSelector("text=Почему такая оценка");
  ok(await page.isVisible("text=Совпадает"), "score explanation is shown");
  await shot("03-vacancy");

  // Queue + materials prepared by the background worker
  const prep = page.locator("text=Подготовить отклик");
  if (await prep.count()) await prep.click();
  let ready = false;
  for (let i = 0; i < 20 && !ready; i++) {
    await sleep(1500);
    await page.goto(BASE + "/queue");
    if (await page.isVisible("text=E2E Company")) {
      await page.click("text=Письмо и резюме");
      ready = (await page.inputValue("textarea[name=coverLetter]")).length > 20;
    }
  }
  ok(ready, "worker prepared a cover letter in the approval queue");
  await shot("04-queue");
  await page.click("button:has-text('Одобрить →')");
  let manual = false;
  for (let i = 0; i < 20 && !manual; i++) { await sleep(1500); await page.goto(BASE + "/queue"); manual = await page.isVisible("text=Завершите вручную"); }
  ok(manual, "LinkedIn application honestly ends in 'manual completion' (no fake submit)");
  await shot("05-manual");
  await page.click("text=Я отправил(а) отклик");
  await sleep(1500);
  await page.goto(BASE + "/tracker?status=submitted");
  ok(await page.isVisible("text=Data Analyst"), "user-confirmed submission appears in tracker as 'Отправлена'");
  ok(await page.isVisible("text=Проверить статус"), "follow-up reminder was created");
  await shot("06-tracker");

  // Search with a source that is unreachable must fail gracefully, not crash the agent
  await page.goto(BASE + "/sources");
  await page.click("summary:has-text('Remotive')");
  await page.locator("details:has-text('Remotive') input[name=enabled]").check();
  await page.locator("details:has-text('Remotive') button:has-text('Сохранить')").click();
  await sleep(1000);
  await page.goto(BASE + "/");
  await page.click("text=Запустить поиск");
  if (process.env.E2E_AGENT_CMD) { await sleep(1500); require("node:child_process").execSync(process.env.E2E_AGENT_CMD, { stdio: "inherit" }); }
  let run = false;
  for (let i = 0; i < 30 && !run; i++) { await sleep(2000); await page.goto(BASE + "/activity"); run = await page.isVisible("text=remotive:"); }
  ok(run, "search run recorded per-source status");
  await shot("07-activity");
  await page.goto(BASE + "/");
  ok(await page.isVisible("text=Агент работает") || await page.isVisible("text=Требует внимания"), "dashboard still healthy after source failure");
  await shot("08-dashboard");

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(BASE + "/");
  await shot("09-dashboard-desktop");
  ok(errors.length === 0, "no client-side JS errors" + (errors.length ? ": " + errors.join("; ") : ""));
  await browser.close();
  console.log("E2E PASSED");
})().catch((e) => { console.error(e.message); process.exit(1); });
