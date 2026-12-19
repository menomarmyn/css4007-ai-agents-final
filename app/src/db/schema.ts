import {
  pgTable, text, integer, boolean, timestamp, jsonb, uuid, serial, uniqueIndex, index, numeric, customType,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export type Experience = { company: string; title: string; start?: string; end?: string; description?: string; achievements?: string[] };
export type Education = { institution: string; degree?: string; field?: string; year?: string };
export type Language = { name: string; level?: string };

/** Single-user career profile (id = 1). */
export const profile = pgTable("profile", {
  id: integer("id").primaryKey().default(1),
  fullName: text("full_name").default("").notNull(),
  headline: text("headline").default("").notNull(),
  summary: text("summary").default("").notNull(),
  experience: jsonb("experience").$type<Experience[]>().default([]).notNull(),
  education: jsonb("education").$type<Education[]>().default([]).notNull(),
  skills: text("skills").array().default([]).notNull(),
  languages: jsonb("languages").$type<Language[]>().default([]).notNull(),
  certificates: text("certificates").array().default([]).notNull(),
  desiredTitles: text("desired_titles").array().default([]).notNull(),
  industries: text("industries").array().default([]).notNull(),
  preferredCompanies: text("preferred_companies").array().default([]).notNull(),
  excludedCompanies: text("excluded_companies").array().default([]).notNull(),
  excludedKeywords: text("excluded_keywords").array().default([]).notNull(),
  salaryDesired: integer("salary_desired"),
  salaryMin: integer("salary_min"),
  currency: text("currency").default("KZT").notNull(),
  countries: text("countries").array().default([]).notNull(),
  cities: text("cities").array().default([]).notNull(),
  workFormats: text("work_formats").array().default([]).notNull(), // remote | hybrid | office
  employmentTypes: text("employment_types").array().default([]).notNull(),
  scheduleConstraints: text("schedule_constraints").default("").notNull(),
  careerGoals: text("career_goals").default("").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const resumes = pgTable("resumes", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(), // original | version
  title: text("title").notNull(),
  filename: text("filename"),
  mime: text("mime"),
  file: bytea("file"),
  text: text("text").default("").notNull(),
  parentId: uuid("parent_id"),
  vacancyId: uuid("vacancy_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Single-row agent settings (id = 1). */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  agentPaused: boolean("agent_paused").default(false).notNull(),
  applyMode: text("apply_mode").default("confirm").notNull(), // manual | confirm | auto
  searchIntervalMinutes: integer("search_interval_minutes").default(240).notNull(),
  nextSearchAt: timestamp("next_search_at", { withTimezone: true }),
  lastSearchAt: timestamp("last_search_at", { withTimezone: true }),
  lastSuccessfulSearchAt: timestamp("last_successful_search_at", { withTimezone: true }),
  highMatchScore: integer("high_match_score").default(75).notNull(),
  autoQueueMinScore: integer("auto_queue_min_score").default(70).notNull(),
  autoApplyMinScore: integer("auto_apply_min_score").default(85).notNull(),
  autoAllowedSources: text("auto_allowed_sources").array().default([]).notNull(),
  dailyApplyLimit: integer("daily_apply_limit").default(10).notNull(),
  aiEnabled: boolean("ai_enabled").default(true).notNull(),
  aiMonthlyBudgetUsd: numeric("ai_monthly_budget_usd").default("3").notNull(),
  timezone: text("timezone").default("Asia/Almaty").notNull(),
  notifyCategories: text("notify_categories").array()
    .default(["match", "approval", "submitted", "reply", "interview", "manual", "integration", "error", "reminder"]).notNull(),
  quietHoursStart: integer("quiet_hours_start"), // 0-23 local
  quietHoursEnd: integer("quiet_hours_end"),
  /** sha256 of the browser-extension key; the key itself is shown once and never stored */
  extTokenHash: text("ext_token_hash"),
  /** run keyless sources that fit the profile (core/source-plan.ts) without switching them on by hand */
  autoSources: boolean("auto_sources").default(true).notNull(),
  /** browser extension: random pause between applications, minutes */
  extMinDelayMin: integer("ext_min_delay_min").default(2).notNull(),
  extMaxDelayMin: integer("ext_max_delay_min").default(5).notNull(),
  /** auto mode applies only to vacancies whose title matches the desired titles in the profile */
  extOnlyDesiredTitles: boolean("ext_only_desired_titles").default(true).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sources = pgTable("sources", {
  key: text("key").primaryKey(),
  enabled: boolean("enabled").default(false).notNull(),
  config: jsonb("config").$type<Record<string, unknown>>().default({}).notNull(),
  secret: text("secret"), // AES-GCM encrypted JSON
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastStatus: text("last_status"), // ok | error | skipped
  lastError: text("last_error"),
  consecutiveFailures: integer("consecutive_failures").default(0).notNull(),
  state: jsonb("state").$type<Record<string, unknown>>().default({}).notNull(),
});

export type ScoreDetails = {
  summary: string;
  matched: string[];
  missing: string[];
  critical: string[];
  risks: string[];
  breakdown: Record<string, number>;
  screeningChance?: string; // qualitative only
};

export const vacancies = pgTable("vacancies", {
  id: uuid("id").primaryKey().defaultRandom(),
  fingerprint: text("fingerprint").notNull(),
  title: text("title").notNull(),
  company: text("company").default("").notNull(),
  description: text("description").default("").notNull(),
  requirements: text("requirements").default("").notNull(),
  salaryFrom: integer("salary_from"),
  salaryTo: integer("salary_to"),
  currency: text("currency"),
  salaryText: text("salary_text"),
  location: text("location").default("").notNull(),
  workFormat: text("work_format"), // remote | hybrid | office | null
  employmentType: text("employment_type"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  discoveredAt: timestamp("discovered_at", { withTimezone: true }).defaultNow().notNull(),
  status: text("status").default("new").notNull(), // new | analyzing | scored | dismissed | archived
  score: integer("score"),
  scoreMethod: text("score_method"), // heuristic | ai
  scoreDetails: jsonb("score_details").$type<ScoreDetails>(),
  scoredAt: timestamp("scored_at", { withTimezone: true }),
  seen: boolean("seen").default(false).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  archiveReason: text("archive_reason"), // expired | removed | manual
}, (t) => [
  uniqueIndex("vacancies_fingerprint_uq").on(t.fingerprint),
  index("vacancies_score_idx").on(t.score),
  index("vacancies_discovered_idx").on(t.discoveredAt),
]);

export const vacancySources = pgTable("vacancy_sources", {
  id: serial("id").primaryKey(),
  vacancyId: uuid("vacancy_id").notNull().references(() => vacancies.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  externalId: text("external_id").notNull(),
  url: text("url").notNull(),
  applyUrl: text("apply_url"),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("vacancy_sources_ext_uq").on(t.source, t.externalId),
  index("vacancy_sources_url_idx").on(t.url),
  index("vacancy_sources_vac_idx").on(t.vacancyId),
]);

export const APPLICATION_STATUSES = [
  "awaiting_approval", "ready", "submitted", "manual_required", "response", "interview",
  "test_task", "offer", "rejected", "closed", "archived",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const applications = pgTable("applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  vacancyId: uuid("vacancy_id").notNull().references(() => vacancies.id, { onDelete: "cascade" }),
  status: text("status").$type<ApplicationStatus>().default("awaiting_approval").notNull(),
  coverLetter: text("cover_letter").default("").notNull(),
  recruiterMessage: text("recruiter_message").default("").notNull(),
  fitSummary: text("fit_summary").default("").notNull(),
  highlights: text("highlights").array().default([]).notNull(),
  qa: jsonb("qa").$type<{ q: string; a: string }[]>().default([]).notNull(),
  resumeId: uuid("resume_id"),
  materialsMethod: text("materials_method"), // ai | template
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  submissionRef: text("submission_ref"),
  idempotencyKey: text("idempotency_key"),
  snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
  notes: text("notes").default("").notNull(),
  /** browser extension: last outcome (submitted | already_applied | needs_manual | failed) and attempts */
  extStatus: text("ext_status"),
  extAttempts: integer("ext_attempts").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("applications_vacancy_uq").on(t.vacancyId), index("applications_status_idx").on(t.status)]);

export const applicationEvents = pgTable("application_events", {
  id: serial("id").primaryKey(),
  applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  note: text("note"),
  actor: text("actor").default("user").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").references(() => applications.id, { onDelete: "cascade" }),
  direction: text("direction").notNull(), // in | out
  channel: text("channel").default("manual").notNull(),
  body: text("body").notNull(),
  status: text("status").default("logged").notNull(), // draft | logged | sent
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const reminders = pgTable("reminders", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").references(() => applications.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // check_status | follow_up | interview_prep | test_task | reply
  title: text("title").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  doneAt: timestamp("done_at", { withTimezone: true }),
  notifiedAt: timestamp("notified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("reminders_due_idx").on(t.dueAt)]);

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  title: text("title").notNull(),
  body: text("body").default("").notNull(),
  url: text("url"),
  readAt: timestamp("read_at", { withTimezone: true }),
  pushedAt: timestamp("pushed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const activityLog = pgTable("activity_log", {
  id: serial("id").primaryKey(),
  level: text("level").default("info").notNull(), // info | warn | error
  kind: text("kind").notNull(),
  message: text("message").notNull(),
  meta: jsonb("meta").$type<Record<string, unknown>>(),
  resolved: boolean("resolved").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("activity_created_idx").on(t.createdAt)]);

export const searchRuns = pgTable("search_runs", {
  id: serial("id").primaryKey(),
  trigger: text("trigger").notNull(), // schedule | manual | chat
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: text("status").default("running").notNull(),
  found: integer("found").default(0).notNull(),
  created: integer("created").default(0).notNull(),
  merged: integer("merged").default(0).notNull(),
  perSource: jsonb("per_source").$type<Record<string, { status: string; found: number; error?: string }>>().default({}).notNull(),
});

export const aiUsage = pgTable("ai_usage", {
  id: serial("id").primaryKey(),
  model: text("model").notNull(),
  purpose: text("purpose").notNull(),
  inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(),
  costUsd: numeric("cost_usd").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type ChatTraceItem = { tool: string; args: unknown; ok: boolean; error?: string; ms: number };

export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  role: text("role").notNull(), // user | assistant
  content: text("content").notNull(),
  pendingAction: jsonb("pending_action").$type<{ tool: string; args: Record<string, unknown> } | null>(),
  /** assistant turns: which tools the agent called (shown in the chat UI) and why the loop stopped */
  trace: jsonb("trace").$type<ChatTraceItem[] | null>(),
  stopReason: text("stop_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
