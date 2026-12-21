# Semester Week 17 Progress Report

## Completed Work

Week 17 (21–22 December) is final submission and defense. No new agent features were added; the
work was documentation, the final test run and preparing the demonstration.

- **Final report** (`reports/final-report.md`):
  - fork URL and final commit;
  - which C-level requirement is implemented where;
  - setup and run instructions;
  - architecture diagram and the reasons behind the main decisions;
  - test and evaluation results with limitations;
  - tool definitions, tool-selection evidence from the real model, a full execution example (E7)
    with its log lines, and failure-handling examples;
  - AI-assistance statement.
- **Final README**:
  - a submission section at the top of the root `README.md`, pointing to the code, the reports and
    the run commands;
  - `app/README.md` brought up to date: chat agent, new sources, browser extension, providers and
    costs; the outdated line «AI-чат — следующий этап» removed.
- **Complete test run** on the final code: 109 passed, 0 failed (9 files), 27 of them for the agent.
  The real-model evaluation from week 16 (12/12) is the evidence for tool selection.
- **Bug fix found while preparing the demo** (commit `c57bfa6`, 19 Dec): «Открыть заявку» opened a
  different application, because the queue page ignored `?app=`. That application is now shown first,
  opened and highlighted.

## Important Commits

- Commit hash: ebee5f4
- Description: final report, submission section in README, up-to-date app README
- Link: https://github.com/menomarmyn/css4007-ai-agents-final/commit/ebee5f4
- Commit hash: c57bfa6
- Description: queue fix — «Открыть заявку» shows the requested application (found while preparing the demo)
- Link: https://github.com/menomarmyn/css4007-ai-agents-final/commit/c57bfa6

## Current Functionality

The final version is deployed at https://jobagent-rouge.vercel.app.

1. In the **Чат** tab the user asks in natural language.
2. The model chooses among three read-only tools (`search_vacancies`, `get_vacancy`,
   `get_tracker_summary`) or answers without tools.
3. Arguments are validated before execution. Not found, empty results, tool errors, timeouts, the
   round limit and API failures produce honest answers instead of crashes.
4. Every answer shows which tools were called, with which arguments and outcome. Each tool call is
   also logged.

## Problems Encountered

- The final commit hash cannot be written inside the commit it identifies.
- The OpenAI balance is almost used up (~$0.30). Background scoring and cover letters use most of the
  money, so the live demo could fail if the balance runs out.
- The week-16 test count in the report (104) changed after the extension and queue changes.

## Solutions

- The final report names the last code commit and says that the submission hash is `HEAD` after the
  documentation commit; that hash is submitted with the fork URL.
- For the defense the background agent is paused and AI stays on with a small monthly budget. The
  budget check in the app stops AI calls before the balance runs out. One chat question costs a
  fraction of a cent.
- The final test suite was run again and the current numbers (109) are in the final report.

## What I Learned

- Documentation is part of the system: a reviewer has to be able to map each requirement to the code
  and to evidence (tests, real-model runs, logs) without asking me.
- Showing the tool trace under each answer turns «the model chose the tool» from a claim into
  something visible in the demo.
- Planning the demo around failure cases (missing data, invalid arguments, refused actions) shows more
  about an agent than the cases that work.

## Next Week

The course ends with this week. Defense on 22 December:

- 3-minute demonstration of the chat with the tool trace;
- 2-minute architecture explanation;
- unseen requests from the instructor: a different tool, invalid arguments, missing information.

After the course I plan to move the agent from read-only to confirmed actions («отметь отклик как
отправленный» with a confirmation button).
