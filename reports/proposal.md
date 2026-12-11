# Project Proposal — Semester Week 10

> Written in semester Week 15 (11 Dec 2026). No proposal was submitted in Week 10; see the note at
> the end of this file.

## Project Title

Job Agent Chat — a tool-using AI assistant for a personal job-search system

## Problem Description

Searching for a job means following many sources (hh.kz, LinkedIn alerts, company career pages,
Jooble, Remotive), comparing each vacancy against your CV, preparing cover letters and keeping
track of where you applied. My existing application **Job Agent** (in `app/`, started in a separate
repository in October 2026 and brought into this fork) already automates the pipeline: it collects
vacancies, removes duplicates, scores each vacancy against my profile with an LLM and drafts
application materials.

What it cannot do is answer free-form questions. To find out "which remote product-manager
vacancies above 80 did the agent find this week and why is the top one a good fit?" I have to click
through several pages and filters. In Job Agent's own roadmap the first missing item is an **AI chat
that controls the agent**. This project builds that chat as a tool-using agent: the LLM decides
which data it needs, calls tools over the real Job Agent database and answers only from the tool
results.

## Target Users

A single job seeker who runs their own Job Agent instance (me): a student / early-career
professional looking for product, business-analyst and AI-analyst roles in Kazakhstan and remotely.

## Selected Difficulty

C — tool-using AI agent (the LLM selects and calls at least two tools, results are returned to the
LLM, answers are grounded in tool output).

## Expected Functionality

- Chat in natural language (Russian or English) with the job-search assistant, from the command
  line and from a chat page in the existing web app.
- The model decides whether a request needs data; general questions ("how do I write a good cover
  letter?") are answered without tools.
- Search the collected vacancies by keyword, minimum match score, work format and status.
- Open one vacancy with its match score, matched / missing skills and links.
- Summarise the application tracker (how many applications in each status, recent ones).
- Validate every tool argument before execution and return clear errors to the model.
- Handle missing data (vacancy not found, empty search) and failing tools without crashing.
- Record every tool call (tool, validated arguments, success/failure, duration) in a log.
- Limit the number of tool rounds per request so the agent always stops.

## Proposed Functions

```ts
// LLM adapter
chatWithTools(messages: ChatMessage[], tools: ToolSpec[], opts?: { model?: string }): Promise<LlmTurn>
/** Calls the OpenAI Chat Completions API with tool definitions.
 *  Input: conversation messages, JSON-schema tool specs. Output: { content, toolCalls[], usage }.
 *  Dependencies: OPENAI_API_KEY, fetch. Errors: AgentLlmError (auth, rate limit, timeout, bad response). */

// Agent loop
runAgent(userMessage: string, deps: { llm, data, log }, opts?: { maxRounds?: number }): Promise<AgentResult>
/** Sends the request to the LLM, executes the tool calls it selects, returns results to the LLM,
 *  repeats until a final answer or the round limit. Output: { answer, trace[], stopReason }.
 *  Dependencies: chatWithTools, tool registry, AgentData. */

// Tools (model-callable), each with a zod schema
searchVacancies(args: { query?: string; min_score?: number; work_format?: "remote"|"hybrid"|"office"; only_unapplied?: boolean; limit?: number }): VacancySummary[]
/** Searches collected vacancies in PostgreSQL. Output: id, title, company, score, location, format, salary. */

getVacancy(args: { vacancy_id: string /* uuid */ }): VacancyDetails | { error: "not_found" }
/** One vacancy: description excerpt, score explanation (matched / missing / risks), source links,
 *  application status. */

getTrackerSummary(args: { status?: ApplicationStatus }): TrackerSummary
/** Counts of applications by status + up to 10 recent applications (optionally one status). */

// Data access (implemented with Drizzle over the existing schema, replaced by fakes in tests)
interface AgentData { searchVacancies; getVacancy; trackerSummary }

// Logging
logToolCall(entry: { tool, args, ok, error?, ms, round }): void   // JSON lines, no secrets
```

## Proposed Agent Tools

| Tool | Why the agent needs it |
|---|---|
| `search_vacancies` | Questions such as "remote PM roles above 80" require filtering the real vacancy table; the model cannot know which vacancies exist. |
| `get_vacancy` | Explaining *why* a vacancy fits, or what is missing, requires the stored score breakdown and description of one specific vacancy. |
| `get_tracker_summary` | Questions about progress ("how many applications are waiting for my approval?") require the application tracker. |

All three are read-only. Actions that change data (preparing materials, changing an application's
status) stay in the existing UI with explicit user confirmation; if a write tool is added in Week 16
it will require confirmation in application code.

## Model Selection

OpenAI Chat Completions API with function calling, model `gpt-6-luna` by default (cheap, fast,
supports tools; configurable via `AGENT_MODEL`). The key is read from `OPENAI_API_KEY` in `.env`
(never committed). Job Agent already supports OpenAI for scoring and letters; the chat agent adds a
separate adapter because the existing helper does not send tool definitions.

## Architecture

```text
User request (CLI / chat page)
        │
        ▼
runAgent ── system prompt + history + tool specs ──► OpenAI (gpt-6-luna)
   ▲                                                      │
   │               ┌──── final answer (no tool calls) ◄───┤
   │               │                                      │ tool_calls
   │               ▼                                      ▼
   │           Answer                       validate args (zod) ──invalid──► error result
   │                                                      │ valid
   │                                                      ▼
   │                                  tool handler ──► AgentData (Drizzle / PostgreSQL)
   │                                                      │
   └──── tool result (marked as untrusted data) ◄─────────┘ + JSONL log entry
         (loop ≤ maxRounds, then stop)
```

## Example Requests

1. "Покажи удалённые вакансии продакт-менеджера с баллом выше 80." → `search_vacancies`
2. "Почему вакансия с самым высоким баллом мне подходит, и чего мне не хватает?" →
   `search_vacancies` then `get_vacancy`
3. "Сколько откликов ждут моего одобрения?" → `get_tracker_summary`
4. "Как лучше начать сопроводительное письмо?" → no tool
5. "Открой вакансию 123" → invalid id rejected by validation, the agent asks for a correct one

## Evaluation Plan

- Automated tests (Vitest) with a scripted fake LLM and fake data, so they are deterministic and
  need no API key or database: direct answer without tools, correct tool selection and arguments,
  tool result returned to the LLM, invalid arguments rejected before execution, unknown tool, failing
  tool, not-found data, round limit, LLM/API failure, response parsing of the real OpenAI format,
  logging. At least 8 tests.
- Manual runs against the real database and OpenAI for the example requests; record the tool
  sequence from the log and check that every fact in the answer appears in a tool result.
- Results recorded in the weekly reports and the final report.

## Weekly Milestones

| Week | Plan |
|---|---|
| 10–14 | No work was done in this fork during these weeks (see note). The base application existed in a separate repository. |
| 15 (7–13 Dec) | Proposal; bring Job Agent into the fork; OpenAI tool-calling adapter; agent loop with round limit; 3 read-only tools with zod validation; JSONL tool log; first tests; CLI `pnpm agent`. |
| 16 (14–20 Dec) | Chat page in the web app; conversation history; more error handling (timeouts, rate limits, empty results); remaining tests; manual evaluation runs; Week 16 report. |
| 17 (21–22 Dec) | Final README section, final report with test results and tool-execution examples, demo preparation. |

**Note on timing.** The project proposal and development in this fork started in semester Week 15.
Weeks 10–14 have no activity in this repository and are reported honestly as inactive. The Job Agent
base application (`app/`, commits from 24–25 October 2026) was written before the project start in
my own repository and is not claimed as course progress; the course work is the chat agent and
everything added in this fork from Week 15 onwards. AI coding assistants (Claude) were used and will
be disclosed in the final report.
