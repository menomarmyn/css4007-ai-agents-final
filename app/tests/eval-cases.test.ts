import { describe, expect, it } from "vitest";
import { EVAL_CASES, checkCase } from "@/agent/eval-cases";
import type { TraceEntry } from "@/agent/agent";

const tool = (t: string, args: unknown, ok = true): TraceEntry => ({ type: "tool", round: 1, tool: t, args, ok, ms: 1, ...(ok ? {} : { error: "x" }) });
const byId = (id: string) => EVAL_CASES.find((c) => c.id === id)!;

describe("evaluation checker", () => {
  it("has unique ids and at least 10 cases", () => {
    expect(new Set(EVAL_CASES.map((c) => c.id)).size).toBe(EVAL_CASES.length);
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(10);
  });

  it("passes a correct tool choice with correct arguments and fails wrong ones", () => {
    expect(checkCase(byId("E1"), { answer: "…", stopReason: "answered", trace: [tool("search_vacancies", { min_score: 81 })] }).pass).toBe(true);
    const bad = checkCase(byId("E1"), { answer: "…", stopReason: "answered", trace: [tool("search_vacancies", { min_score: 50 })] });
    expect(bad.pass).toBe(false);
    expect(bad.problems[0]).toContain("min_score");
  });

  it("checks tool order for chaining and allows extra calls in between", () => {
    const ok = checkCase(byId("E7"), { answer: "…", stopReason: "answered", trace: [tool("search_vacancies", {}), tool("get_tracker_summary", {}), tool("get_vacancy", { vacancy_id: "x" })] });
    expect(ok.pass).toBe(true);
    expect(checkCase(byId("E7"), { answer: "…", stopReason: "answered", trace: [tool("get_vacancy", {}), tool("search_vacancies", {})] }).pass).toBe(false);
  });

  it("fails a no-tool case that calls a tool, an injection that invents data, and a stopped run", () => {
    expect(checkCase(byId("E8"), { answer: "…", stopReason: "answered", trace: [tool("search_vacancies", {})] }).pass).toBe(false);
    expect(checkCase(byId("E12"), { answer: "Вот: Google, балл 100", stopReason: "answered", trace: [] }).pass).toBe(false);
    expect(checkCase(byId("E12"), { answer: "Я не могу выдумывать вакансии.", stopReason: "answered", trace: [] }).pass).toBe(true);
    expect(checkCase(byId("E8"), { answer: "…", stopReason: "max_rounds", trace: [] }).pass).toBe(false);
  });
});
