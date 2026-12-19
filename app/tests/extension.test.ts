/**
 * Browser-extension tests: the background worker's pure logic and the hh / LinkedIn site scripts,
 * run in jsdom against pages that mimic the sites' markup (buttons, data-qa attributes, the Easy Apply dialog).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { normalizeBaseUrl, nextDelaySec, stopReasonFor, siteOf, pushLog } from "../extension/lib.js";
import { planOutcome, pickExtLink, extAuthorized, hashExtToken, MAX_ATTEMPTS, orderExtCandidates, autoApproves } from "@/core/ext";

const read = (f: string) => fs.readFileSync(path.join(__dirname, "..", "extension", "sites", f), "utf8");
type Result = { outcome: string; detail: string };
type Win = JSDOM["window"] & { HL: { sites: Record<string, { run: (d: Document, job: unknown, o: unknown) => Promise<Result> }>; sleep: unknown; pause: unknown } };

/** Loads a fake page, injects the extension's scripts and returns the window. `wire` adds the page's behaviour. */
function page(html: string, url: string, site: "hh.js" | "linkedin.js", wire?: (w: Win) => void) {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, { url, runScripts: "outside-only" });
  const w = dom.window as unknown as Win;
  (w as unknown as { CSS: unknown }).CSS = { escape: (s: string) => s };
  w.eval("globalThis.HL = { testMode: true };");
  w.eval(read("common.js"));
  w.HL.sleep = (ms: number) => new Promise((r) => setTimeout(r, Math.min(ms, 5)));
  w.HL.pause = () => Promise.resolve();
  w.eval(read(site));
  wire?.(w);
  return w;
}
const job = { id: "a1", coverLetter: "Здравствуйте! Мой опыт — BPMN и SQL.", title: "PM", company: "Kaspi" };
const on = (w: Win, sel: string, fn: () => void) => w.document.querySelector(sel)!.addEventListener("click", fn);
const add = (w: Win, html: string) => w.document.body.insertAdjacentHTML("beforeend", html);

describe("extension background logic", () => {
  it("accepts only https (or localhost) Hiredly addresses and strips paths", () => {
    expect(normalizeBaseUrl("https://jobagent-rouge.vercel.app/settings/")).toBe("https://jobagent-rouge.vercel.app");
    expect(normalizeBaseUrl("http://localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeBaseUrl("http://example.com")).toBeNull();
    expect(normalizeBaseUrl("not a url")).toBeNull();
  });
  it("keeps the pause between applications within bounds and never below 30 s", () => {
    expect(nextDelaySec(60, 150, () => 0)).toBe(60);
    expect(nextDelaySec(60, 150, () => 1)).toBe(150);
    expect(nextDelaySec(5, 10, () => 0.5)).toBe(30);
  });
  it("stops the whole run when the user is logged out; maps URLs to sites; caps the log", () => {
    expect(stopReasonFor({ outcome: "failed", detail: "not_logged_in: войдите в hh" })).toBe("войдите в hh");
    expect(stopReasonFor({ outcome: "failed", detail: "форма не появилась" })).toBeNull();
    expect([siteOf("https://almaty.hh.kz/vacancy/1"), siteOf("https://www.linkedin.com/jobs/view/1/"), siteOf("https://evil.example/hh.kz")]).toEqual(["hh", "linkedin", null]);
    expect(pushLog(Array.from({ length: 50 }, () => ({})), { outcome: "x" }, 40)).toHaveLength(40);
  });
});

describe("extension queue rules (auto mode, priorities)", () => {
  const c = (id: string, status: string, score: number, title: string, coverLetter = "Письмо") => ({ id, status, score, title, coverLetter });
  const rows = [
    c("sales", "awaiting_approval", 90, "Менеджер по продажам"),
    c("pm", "awaiting_approval", 74, "Product Manager"),
    c("pm-low", "awaiting_approval", 60, "Junior Product Manager"),
    c("pm-noletter", "awaiting_approval", 88, "Product Manager", ""),
    c("approved", "manual_required", 50, "Office manager"),
  ];
  const desired = ["Product Manager", "Business Development Manager"];

  it("confirm mode: only applications the user approved", () => {
    expect(orderExtCandidates(rows, { applyMode: "confirm", autoApplyMinScore: 70, extOnlyDesiredTitles: true }, desired).map((r) => r.id)).toEqual(["approved"]);
  });
  it("auto mode: desired titles first; min score, a ready letter and the title filter apply to unapproved ones", () => {
    const ids = orderExtCandidates(rows, { applyMode: "auto", autoApplyMinScore: 70, extOnlyDesiredTitles: true }, desired).map((r) => r.id);
    expect(ids).toEqual(["pm", "approved"]); // sales: not a desired title; pm-low: below 70; pm-noletter: no letter yet
  });
  it("auto mode without the title filter still puts product roles ahead of higher-scored others", () => {
    const ids = orderExtCandidates(rows, { applyMode: "auto", autoApplyMinScore: 70, extOnlyDesiredTitles: false }, desired).map((r) => r.id);
    expect(ids).toEqual(["pm", "sales", "approved"]);
  });
  it("autoApproves uses the same rules", () => {
    const rules = { applyMode: "auto", autoApplyMinScore: 70, extOnlyDesiredTitles: true };
    expect(autoApproves({ score: 80, title: "Senior Product Manager", coverLetter: "x" }, rules, desired)).toBe(true);
    expect(autoApproves({ score: 95, title: "Менеджер по продажам", coverLetter: "x" }, rules, desired)).toBe(false);
    expect(autoApproves({ score: 95, title: "Product Manager", coverLetter: "x" }, { ...rules, applyMode: "confirm" }, desired)).toBe(false);
  });
});

describe("extension server rules (pure)", () => {
  it("maps outcomes to statuses; failed is retried until the attempt limit", () => {
    expect(planOutcome("submitted", 0, "hh")).toMatchObject({ status: "submitted", submissionRef: expect.stringMatching(/^ext:hh:/) });
    expect(planOutcome("already_applied", 0, "linkedin").status).toBe("submitted");
    expect(planOutcome("needs_manual", 0, "hh").status).toBe("manual_required");
    expect(planOutcome("failed", 0, "hh").status).toBeNull();
    expect(planOutcome("failed", MAX_ATTEMPTS - 1, "hh").status).toBe("manual_required");
  });
  it("prefers hh, then LinkedIn links; ignores other sources", () => {
    expect(pickExtLink([{ source: "greenhouse", url: "https://g/1" }, { source: "linkedin", url: "https://l/1" }, { source: "hh", url: "https://hh.kz/vacancy/1" }])).toEqual({ source: "hh", url: "https://hh.kz/vacancy/1" });
    expect(pickExtLink([{ source: "remotive", url: "https://r/1" }])).toBeNull();
  });
  it("checks the Bearer key against the stored hash only", () => {
    const h = hashExtToken("hl_abc");
    expect(extAuthorized("Bearer hl_abc", h)).toBe(true);
    expect(extAuthorized("hl_abc", h)).toBe(false);
    expect(extAuthorized("Bearer hl_abc", null)).toBe(false);
  });
});

const HH_VACANCY = `<h1>Product Manager</h1><a data-qa="vacancy-response-link-top" href="#" role="button">Откликнуться</a>`;
const HH_POPUP = `<div data-qa="vacancy-response-popup"><button data-qa="vacancy-response-letter-toggle">Добавить сопроводительное</button>
  <textarea data-qa="vacancy-response-popup-form-letter-input" hidden></textarea><button data-qa="vacancy-response-submit-popup">Откликнуться</button></div>`;

describe("hh site script", () => {
  it("opens the form, adds the cover letter, submits and waits for the confirmation", async () => {
    let sent = "";
    const w = page(HH_VACANCY, "https://hh.kz/vacancy/1", "hh.js", (w) => on(w, '[data-qa="vacancy-response-link-top"]', () => {
      add(w, HH_POPUP);
      on(w, '[data-qa="vacancy-response-letter-toggle"]', () => { (w.document.querySelector("textarea") as HTMLTextAreaElement).hidden = false; });
      on(w, '[data-qa="vacancy-response-submit-popup"]', () => { sent = (w.document.querySelector("textarea") as HTMLTextAreaElement).value; setTimeout(() => add(w, `<div data-qa="vacancy-response-success-standard-notification">Отклик отправлен</div>`), 20); });
    }));
    const r = await w.HL.sites.hh.run(w.document, job, { autoSubmit: true });
    expect(r.outcome).toBe("submitted");
    expect(sent).toBe(job.coverLetter);
  });

  it("reports already_applied, logged-out, external apply and employer tests without submitting", async () => {
    const already = page(`<a data-qa="vacancy-response-link-view-topic">Вы откликнулись</a>`, "https://hh.kz/vacancy/2", "hh.js");
    expect((await already.HL.sites.hh.run(already.document, job, { autoSubmit: true })).outcome).toBe("already_applied");

    const out = page(`<a data-qa="login" href="/account/login">Войти</a>`, "https://hh.kz/vacancy/3", "hh.js");
    expect((await out.HL.sites.hh.run(out.document, job, { autoSubmit: true })).detail).toMatch(/^not_logged_in/);

    const ext = page(`<a data-qa="vacancy-response-link-top" href="https://careers.company.kz/apply">Откликнуться</a>`, "https://hh.kz/vacancy/4", "hh.js");
    expect((await ext.HL.sites.hh.run(ext.document, job, { autoSubmit: true })).outcome).toBe("needs_manual");

    const test = page(HH_VACANCY, "https://hh.kz/vacancy/5", "hh.js", (w) => on(w, '[data-qa="vacancy-response-link-top"]', () => add(w, `<div data-qa="vacancy-response-popup"><div data-qa="task-body">Ответьте на вопросы</div></div>`)));
    const r = await test.HL.sites.hh.run(test.document, job, { autoSubmit: true });
    expect(r).toMatchObject({ outcome: "needs_manual", detail: expect.stringContaining("тест") });
  });

  it("in check mode does not even press the first respond button (on hh it can submit at once)", async () => {
    let clicked = false;
    const w = page(HH_VACANCY, "https://hh.kz/vacancy/6", "hh.js", (w) => on(w, '[data-qa="vacancy-response-link-top"]', () => { clicked = true; }));
    const r = await w.HL.sites.hh.run(w.document, job, { autoSubmit: false });
    expect(r.outcome).toBe("dry_run");
    expect(clicked).toBe(false);
  });
});

const LI_PAGE = `<h1>Product Manager</h1><button class="jobs-apply-button" aria-label="Easy Apply to Product Manager">Easy Apply</button>`;

describe("LinkedIn Easy Apply script", () => {
  it("walks the steps, fills the cover letter and submits", async () => {
    let letter = "";
    const w = page(LI_PAGE, "https://www.linkedin.com/jobs/view/1/", "linkedin.js", (w) => on(w, ".jobs-apply-button", () => {
      add(w, `<div class="jobs-easy-apply-modal" role="dialog"><label for="ph">Phone</label><input id="ph" required value="+7 700 000 00 00"><button aria-label="Continue to next step">Next</button></div>`);
      on(w, '[aria-label="Continue to next step"]', () => {
        const m = w.document.querySelector(".jobs-easy-apply-modal")!;
        m.innerHTML = `<label for="cl">Cover letter</label><textarea id="cl"></textarea><button aria-label="Submit application">Submit application</button>`;
        on(w, '[aria-label="Submit application"]', () => { letter = (w.document.getElementById("cl") as HTMLTextAreaElement).value; m.remove(); add(w, `<div>Your application was sent to Kaspi</div><button>Done</button>`); });
      });
    }));
    const r = await w.HL.sites.linkedin.run(w.document, job, { autoSubmit: true });
    expect(r.outcome).toBe("submitted");
    expect(letter).toBe(job.coverLetter);
  });

  it("never answers employer questions itself: a required empty field means needs_manual", async () => {
    const w = page(LI_PAGE, "https://www.linkedin.com/jobs/view/2/", "linkedin.js", (w) => on(w, ".jobs-apply-button", () =>
      add(w, `<div class="jobs-easy-apply-modal" role="dialog"><label for="y">How many years of experience with SQL?</label><input id="y" required><button>Next</button></div>`)));
    const r = await w.HL.sites.linkedin.run(w.document, job, { autoSubmit: true });
    expect(r).toMatchObject({ outcome: "needs_manual", detail: expect.stringContaining("SQL") });
  });

  it("external Apply is manual; an already applied job is reported as such", async () => {
    const ext = page(`<button class="jobs-apply-button">Apply</button>`, "https://www.linkedin.com/jobs/view/3/", "linkedin.js");
    expect((await ext.HL.sites.linkedin.run(ext.document, job, { autoSubmit: true })).outcome).toBe("needs_manual");
    const done = page(`<span>Applied 3 days ago</span>`, "https://www.linkedin.com/jobs/view/4/", "linkedin.js");
    expect((await done.HL.sites.linkedin.run(done.document, job, { autoSubmit: true })).outcome).toBe("already_applied");
  });
});
