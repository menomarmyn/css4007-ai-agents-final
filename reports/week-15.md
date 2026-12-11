# Semester Week 15 Progress Report

## Completed Work

- Brought my existing Job Agent application (written in a separate repository in October 2026)
  into this fork under `app/`, keeping its original commit history so pre-course work is clearly
  separated from course work.
- Wrote the project proposal (level C) and honest reports for the inactive Weeks 10–14.
- Implemented the chat agent (`app/src/agent/`):
  - `llm.ts` — OpenAI Chat Completions adapter with tool calling, timeouts, one retry for
    rate limits / 5xx / network errors, no retry for a bad key or exhausted quota;
  - `tools.ts` — three read-only tools (`search_vacancies`, `get_vacancy`,
    `get_tracker_summary`) with zod schemas; the JSON schemas sent to the model are generated from
    the same zod schemas; arguments are validated in code before execution; unknown tools,
    malformed JSON, failing and hanging tools become error results instead of exceptions;
  - `agent.ts` — the loop (LLM → tool calls → results back to the LLM → answer) with a round limit
    (default 5), a trace of every step and tool output wrapped as untrusted data;
  - `data.ts` — tool data access over the existing PostgreSQL schema (Drizzle, read-only);
  - `log.ts` — JSON-lines tool-call log with secret redaction (`logs/agent-tool-calls.jsonl`);
  - `scripts/agent-chat.mts` — command-line chat: `pnpm agent "вопрос"`.
- Added 16 tests (`app/tests/agent.test.ts`) with a scripted fake LLM and fake data.

## Important Commits

- Commit hash: 47a188d
- Description: Job Agent brought into the fork under `app/` (pre-course code, original history kept)
- Link: https://github.com/menomarmyn/css4007-ai-agents-final/commit/47a188d
- Commit hash: 01e8196
- Description: proposal and reports for Weeks 10–14
- Link: https://github.com/menomarmyn/css4007-ai-agents-final/commit/01e8196
- Commit hash: ae3204b
- Description: chat agent core — OpenAI tool-calling adapter, loop, 3 tools, validation, log, CLI
- Link: https://github.com/menomarmyn/css4007-ai-agents-final/commit/ae3204b
- Commit hash: 00ee7e6
- Description: 16 agent tests
- Link: https://github.com/menomarmyn/css4007-ai-agents-final/commit/00ee7e6

## Current Functionality

From the command line (`cd app && pnpm agent`) the user can ask questions in natural language. The
model decides whether it needs data and which tool to call: it can search the collected vacancies
by keyword / minimum score / work format / "not yet applied", open one vacancy with its score
explanation, and summarise the application tracker. General questions are answered without tools.
Invalid arguments, unknown tools, missing vacancies and failing tools are reported to the model and
the user; the agent always stops after at most 5 tool rounds.

Test results: `pnpm test:agent` → 16 passed; together with the existing unit tests
(`vitest run tests/agent.test.ts tests/unit.test.ts`) → 40 passed. `tsc --noEmit` and ESLint clean.

## Problems Encountered

- The existing AI helper (`core/ai.ts`) only sends a system + user message and expects JSON, so it
  could not be reused for tool calling.
- Keeping the tool description the model sees in sync with the validation in code.
- `tsx` compiled the CLI as CommonJS, so top-level `await` failed.
- Testing an LLM agent deterministically, without paying for API calls or needing the database.

## Solutions

- A separate small adapter for the Chat Completions `tools` / `tool_calls` format.
- One zod schema per tool is the single source of truth: it validates arguments and
  `z.toJSONSchema()` produces the schema sent to the model.
- Renamed the CLI to `.mts` (ES module), like the project's other scripts.
- Dependency injection: the agent receives an `Llm` function and an `AgentData` interface; tests pass
  a scripted fake model and fake data, the CLI passes OpenAI and PostgreSQL.

## What I Learned

How function calling works at the API level: the model returns `tool_calls` with JSON arguments,
the application executes them and sends each result back as a `tool` message with the matching
`tool_call_id`, and the loop continues until the model answers without tool calls. Validation and
limits must be enforced in code because the model can produce wrong arguments or call tools forever;
tool output from external sources must be treated as data, not instructions.

## Next Week

- Chat page in the web app (history stored in the existing `chat_messages` table).
- Manual evaluation runs against the real database and OpenAI; record tool sequences from the log.
- More error handling (empty results, long conversations), update the app README, Week 16 report.
