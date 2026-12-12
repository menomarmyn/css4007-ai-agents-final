import { describe, expect, it } from "vitest";
import { detectSkills, suggestSkills } from "../src/core/skill-suggest";

describe("detectSkills", () => {
  it("finds catalogue skills by name and alias, in any case and language", () => {
    const found = detectSkills("Опыт: SQL, postgres, Jira; моделирование в BPMN 2.0, юнит-экономика. Английский B2.");
    expect(found).toEqual(expect.arrayContaining(["SQL", "PostgreSQL", "Jira", "BPMN", "Unit Economics", "English"]));
  });

  it("handles symbols in names", () => {
    expect(detectSkills("Stack: C#, .NET 8, C++ and Node.js")).toEqual(expect.arrayContaining(["C#", ".NET", "C++", "Node.js"]));
  });

  it("does not match inside other words or common English words", () => {
    const found = detectSkills("We go to the market every spring. Javascripting is not a word. Sqlite3");
    expect(found).not.toContain("Go");
    expect(found).not.toContain("Spring");
    expect(found).not.toContain("JavaScript");
    expect(found).not.toContain("SQL");
  });

  it("matches Go only through explicit spellings", () => {
    expect(detectSkills("Backend на Go (golang)")).toContain("Go");
  });
});

describe("suggestSkills", () => {
  const vac = (requirements: string, missing: string[] = []) => ({ title: "Вакансия", description: "", requirements, missing });

  it("ranks vacancy skills by how many vacancies ask for them and skips skills already in the profile", () => {
    const r = suggestSkills([], [vac("SQL, Jira"), vac("SQL, Figma"), vac("SQL")], ["jira"]);
    expect(r.fromVacancies[0]).toEqual({ name: "SQL", count: 3 });
    expect(r.fromVacancies.map((s) => s.name)).not.toContain("Jira");
    expect(r.fromVacancies.map((s) => s.name)).toContain("Figma");
  });

  it("counts a skill once per vacancy even if repeated, and uses the scorer's missing list", () => {
    const r = suggestSkills([], [vac("SQL SQL SQL", ["Опыт с BPMN"])], []);
    expect(r.fromVacancies).toEqual(expect.arrayContaining([{ name: "SQL", count: 1 }, { name: "BPMN", count: 1 }]));
  });

  it("suggests skills found in the resume", () => {
    const r = suggestSkills(["Business Analyst at Devart: BPMN, SQL Server, low-code platform"], [], ["SQL Server"]);
    const names = r.fromResume.map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["Business Analysis", "BPMN", "Low-code"]));
    expect(names).not.toContain("SQL Server");
  });
});
