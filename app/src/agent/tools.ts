/**
 * Model-callable tools. Each tool has:
 *  - a zod schema: arguments are validated in code BEFORE the handler runs;
 *  - a JSON schema sent to the model (generated from the zod schema);
 *  - a handler that only reads data through the AgentData interface.
 * All tools are read-only: the model cannot change the tracker or send anything.
 */
import { z } from "zod";
import { APPLICATION_STATUSES } from "@/db/schema";
import type { ToolSpec } from "./llm";

export type VacancySummary = {
  id: string; title: string; company: string; score: number | null; location: string;
  workFormat: string | null; salary: string | null; applicationStatus: string | null;
  /** Set only for archived vacancies: expired | removed | manual. */
  archiveReason?: string | null;
};

export type VacancyDetails = VacancySummary & {
  description: string; requirements: string; scoreSummary: string | null;
  matched: string[]; missing: string[]; risks: string[]; links: { source: string; url: string }[];
};

export type TrackerSummary = {
  total: number; byStatus: Record<string, number>;
  recent: { vacancyId: string; title: string; company: string; status: string; updatedAt: string }[];
};

/** Data access used by the tools; implemented over PostgreSQL in data.ts and faked in tests. */
export interface AgentData {
  searchVacancies(f: SearchArgs): Promise<VacancySummary[]>;
  getVacancy(id: string): Promise<VacancyDetails | null>;
  trackerSummary(status?: string): Promise<TrackerSummary>;
}

export const searchArgs = z.object({
  query: z.string().trim().min(1).max(100).optional().describe("Ключевые слова: часть должности или компании, например «product manager»"),
  min_score: z.number().int().min(0).max(100).optional().describe("Минимальный балл соответствия 0–100"),
  work_format: z.enum(["remote", "hybrid", "office"]).optional().describe("Формат работы"),
  only_unapplied: z.boolean().optional().describe("true — только вакансии, по которым ещё нет отклика"),
  limit: z.number().int().min(1).max(20).optional().describe("Сколько вакансий вернуть (1–20, по умолчанию 10)"),
  archived: z.boolean().optional().describe("true — искать в архиве (неактуальные вакансии: старше 28 дней, снятые с публикации или убранные вручную). По умолчанию только активные"),
}).strict();
export type SearchArgs = z.infer<typeof searchArgs>;

export const getVacancyArgs = z.object({
  vacancy_id: z.string().uuid().describe("UUID вакансии из результатов search_vacancies"),
}).strict();

export const trackerArgs = z.object({
  status: z.enum(APPLICATION_STATUSES).optional().describe("Показать только отклики в этом статусе"),
}).strict();

type ToolDef = {
  description: string;
  schema: z.ZodType;
  run: (args: never, data: AgentData) => Promise<unknown>;
};

export const TOOLS: Record<string, ToolDef> = {
  search_vacancies: {
    description: "Ищет среди собранных агентом вакансий. По умолчанию — только актуальные (неактуальные агент автоматически переносит в архив); с archived=true — в архиве. Возвращает до 20 вакансий, отсортированных по баллу соответствия профилю. Используй, когда нужен список вакансий или нужно найти id вакансии.",
    schema: searchArgs,
    run: async (args: SearchArgs, data) => {
      const items = await data.searchVacancies({ ...args, limit: args.limit ?? 10 });
      return { count: items.length, vacancies: items };
    },
  },
  get_vacancy: {
    description: "Возвращает подробности одной вакансии: описание, требования, объяснение балла (что совпало, чего не хватает, риски), ссылки и статус отклика.",
    schema: getVacancyArgs,
    run: async (args: z.infer<typeof getVacancyArgs>, data) => {
      const v = await data.getVacancy(args.vacancy_id);
      return v ?? { error: "not_found", message: `Вакансия ${args.vacancy_id} не найдена` };
    },
  },
  get_tracker_summary: {
    description: "Сводка трекера откликов: число откликов по статусам и последние отклики. Можно отфильтровать по статусу.",
    schema: trackerArgs,
    run: async (args: z.infer<typeof trackerArgs>, data) => data.trackerSummary(args.status),
  },
};

/** Tool definitions in the format the OpenAI API expects. */
export function toolSpecs(): ToolSpec[] {
  return Object.entries(TOOLS).map(([name, t]) => {
    const parameters = z.toJSONSchema(t.schema) as Record<string, unknown>;
    delete parameters.$schema; // OpenAI expects a plain JSON-schema object
    return { type: "function", function: { name, description: t.description, parameters } };
  });
}

export type ToolOutcome =
  | { ok: true; args: unknown; result: unknown }
  | { ok: false; args: unknown; error: string; kind: "unknown_tool" | "invalid_arguments" | "tool_failed" };

/** Validates the model's arguments and runs the tool. Never throws: failures become results the model can read. */
export async function executeTool(name: string, rawArgs: string, data: AgentData, timeoutMs = 15000): Promise<ToolOutcome> {
  const tool = TOOLS[name];
  let parsedJson: unknown;
  try {
    parsedJson = rawArgs.trim() ? JSON.parse(rawArgs) : {};
  } catch {
    return { ok: false, args: rawArgs, error: "Аргументы не являются корректным JSON", kind: "invalid_arguments" };
  }
  if (!tool) return { ok: false, args: parsedJson, error: `Инструмента «${name}» не существует. Доступны: ${Object.keys(TOOLS).join(", ")}`, kind: "unknown_tool" };

  const parsed = tool.schema.safeParse(parsedJson);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(args)"}: ${i.message}`).join("; ");
    return { ok: false, args: parsedJson, error: `Неверные аргументы: ${issues}`, kind: "invalid_arguments" };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      tool.run(parsed.data as never, data),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`превышено время ожидания ${timeoutMs} мс`)), timeoutMs); }),
    ]);
    return { ok: true, args: parsed.data, result };
  } catch (e) {
    return { ok: false, args: parsed.data, error: `Инструмент не сработал: ${(e as Error).message}`, kind: "tool_failed" };
  } finally {
    clearTimeout(timer);
  }
}
