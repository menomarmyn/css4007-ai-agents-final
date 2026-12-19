# Hiredly — browser extension (auto-apply)

Chrome extension (Manifest V3) that submits the applications you **approved** in Hiredly on
**hh.kz / hh.ru** and **LinkedIn Easy Apply**, in your own browser session.

## Install (unpacked)

1. In Hiredly open **Настройки → Расширение для браузера** and press **Создать ключ**. Copy the key (shown once).
2. In Chrome open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose this `app/extension` folder.
3. The extension's settings page opens from the puzzle icon → Hiredly → **Настройки**: paste the Hiredly address
   (e.g. `https://jobagent-rouge.vercel.app`) and the key, press **Сохранить и проверить** and allow access to the address.
4. Log in to hh.kz and LinkedIn in the same browser.
5. Click the extension icon → **Запустить автоотклики**.

## How it works

```
background.js ──GET /api/ext/queue──▶ Hiredly (approved apps, pause, daily limit)
      │ opens the vacancy in a background tab
      ▼
sites/runner.js ─ asks "job?" ─▶ sites/hh.js | sites/linkedin.js  (click, cover letter, submit, wait for confirmation)
      │ result
      ▼
background.js ──POST /api/ext/result──▶ Hiredly (status → submitted / manual_required, activity log)
      │ closes the tab, random pause (60–150 s by default), next one
```

* The server decides what may be applied to: only applications in `ready` / `manual_required` (approved by you),
  nothing while the agent is paused, at most **Лимит автоподач в день** per day, at most 2 attempts per application.
* The site scripts never invent answers: employer tests, required questions, external "apply on company site"
  links, or no visible confirmation → the application is marked **нужно вручную** (or failed and retried once).
* Logged out of hh / LinkedIn → the run stops and tells you to log in.
* **Stop**: the button in the popup, or **Пауза** on the Hiredly dashboard.
* Check mode: untick "Нажимать «Откликнуться» автоматически" — the extension fills the letter and stops before submitting.

hh and LinkedIn change their pages; the selectors live in `sites/hh.js` and `sites/linkedin.js`.
LinkedIn and hh forbid automation in their terms — keep the daily limit low.

Tests: `pnpm vitest run tests/extension.test.ts` (logic + site scripts in jsdom) and the
"browser extension queue" block in `tests/integration.test.ts` (server rules against PostgreSQL).
