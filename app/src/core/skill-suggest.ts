/**
 * Suggestions for the profile pickers (skills, titles, cities).
 *
 * Pure functions: the profile page passes in the resume texts and the active vacancies,
 * and gets back ranked suggestions — skills found in the user's own resume, and skills
 * that the user's vacancies ask for most often. Nothing is invented: every suggestion
 * is either in the catalogue below and literally present in a text, or a phrase the
 * scorer already reported as missing for a real vacancy.
 */

type Entry = { name: string; aliases?: string[]; /** do not match the bare name (it is a common word) */ nameIsWord?: boolean };

/** Display name + extra spellings (lower-case). The display name itself is always matched too. */
export const SKILL_CATALOG: Entry[] = [
  // product / business analysis
  { name: "Product Management", aliases: ["product manager", "управление продуктом", "продакт-менеджмент"] },
  { name: "Project Management", aliases: ["project manager", "управление проектами"] },
  { name: "Business Analysis", aliases: ["business analyst", "бизнес-анализ", "бизнес анализ", "бизнес-аналитик"] },
  { name: "System Analysis", aliases: ["системный анализ", "system analyst", "системный аналитик"] },
  { name: "Requirements Gathering", aliases: ["сбор требований", "requirements elicitation", "requirements analysis"] },
  { name: "User Stories", aliases: ["user story", "пользовательские истории"] },
  { name: "Use Cases", aliases: ["use case"] },
  { name: "BPMN", aliases: ["bpmn 2.0"] },
  { name: "UML" },
  { name: "Customer Development", aliases: ["custdev", "кастдев"] },
  { name: "User Research", aliases: ["ux research", "пользовательские исследования", "интервью с пользователями"] },
  { name: "A/B Testing", aliases: ["a/b тест", "a/b-тест", "ab testing", "a/b tests", "a/b-тестирование"] },
  { name: "Unit Economics", aliases: ["юнит-экономика", "юнит экономика"] },
  { name: "Product Analytics", aliases: ["продуктовая аналитика"] },
  { name: "Roadmapping", aliases: ["roadmap", "роадмап", "дорожная карта"] },
  { name: "Stakeholder Management", aliases: ["работа со стейкхолдерами", "stakeholders"] },
  { name: "Backlog Management", aliases: ["backlog", "бэклог"] },
  { name: "Go-to-Market", aliases: ["gtm", "go to market"] },
  { name: "Business Process Optimization", aliases: ["оптимизация бизнес-процессов", "business processes", "бизнес-процессы"] },
  { name: "Low-code", aliases: ["low code", "no-code", "no code"] },
  { name: "Agile" }, { name: "Scrum" }, { name: "Kanban" }, { name: "Waterfall" },
  { name: "PMP" }, { name: "PRINCE2" },
  { name: "Jira" }, { name: "Confluence" }, { name: "Notion" }, { name: "Miro" }, { name: "Trello" },
  { name: "Figma" }, { name: "Photoshop" }, { name: "UX/UI", aliases: ["ux/ui", "ui/ux", "ux", "ui design"] },
  // data
  { name: "SQL" }, { name: "PostgreSQL", aliases: ["postgres"] }, { name: "MySQL" }, { name: "SQL Server", aliases: ["mssql", "ms sql"] },
  { name: "MongoDB" }, { name: "Redis" }, { name: "ClickHouse" }, { name: "Kafka" }, { name: "RabbitMQ" }, { name: "Elasticsearch" },
  { name: "Excel", aliases: ["ms excel", "microsoft excel"] }, { name: "Google Sheets" },
  { name: "Power BI", aliases: ["powerbi"] }, { name: "Tableau" }, { name: "Looker" }, { name: "Google Analytics" }, { name: "Amplitude" }, { name: "Mixpanel" },
  { name: "Pandas" }, { name: "Spark", aliases: ["pyspark"] }, { name: "Airflow" }, { name: "dbt" },
  { name: "Machine Learning", aliases: ["машинное обучение", "ml"] }, { name: "Deep Learning" }, { name: "PyTorch" }, { name: "TensorFlow" },
  { name: "NLP" }, { name: "LLM", aliases: ["llms", "large language models", "gpt", "chatgpt"] }, { name: "Prompt Engineering", aliases: ["промпт-инжиниринг"] },
  { name: "AI Agents", aliases: ["ai-агенты", "ai agent", "langgraph", "langchain"] },
  // engineering
  { name: "Python" }, { name: "Java" }, { name: "JavaScript", aliases: ["js"] }, { name: "TypeScript" },
  { name: "Go", aliases: ["golang", "go developer", "go-разработчик", "go разработчик", "на go"], nameIsWord: true }, { name: "Rust" }, { name: "C++" }, { name: "C#" }, { name: ".NET", aliases: ["dotnet", "asp.net"] },
  { name: "PHP" }, { name: "Ruby" }, { name: "Kotlin" }, { name: "Swift" }, { name: "Scala" },
  { name: "React", aliases: ["react.js", "reactjs"] }, { name: "Next.js", aliases: ["nextjs"] }, { name: "Vue", aliases: ["vue.js"] }, { name: "Angular" },
  { name: "Node.js", aliases: ["nodejs"] }, { name: "Django" }, { name: "Flask" }, { name: "FastAPI" }, { name: "Spring", aliases: ["spring boot", "spring framework"], nameIsWord: true }, { name: "Laravel" },
  { name: "REST API", aliases: ["restful", "rest-api"] }, { name: "GraphQL" },
  { name: "Docker" }, { name: "Kubernetes", aliases: ["k8s"] }, { name: "Terraform" }, { name: "Ansible" },
  { name: "AWS" }, { name: "GCP", aliases: ["google cloud"] }, { name: "Azure" }, { name: "Linux" }, { name: "CI/CD", aliases: ["ci cd"] }, { name: "Git", aliases: ["github", "gitlab"] },
  { name: "Unity" }, { name: "Vercel" },
  // business / marketing / finance
  { name: "CRM" }, { name: "Salesforce" }, { name: "HubSpot" }, { name: "B2B" }, { name: "B2C" }, { name: "SaaS" },
  { name: "SEO" }, { name: "SMM" }, { name: "Performance Marketing", aliases: ["перфоманс-маркетинг", "performance-маркетинг"] }, { name: "Content Marketing", aliases: ["контент-маркетинг"] },
  { name: "1C", aliases: ["1с", "1с:предприятие"] }, { name: "SAP" }, { name: "IFRS", aliases: ["мсфо"] }, { name: "GAAP" }, { name: "ACCA" }, { name: "CFA" },
  { name: "Financial Modeling", aliases: ["финансовое моделирование"] },
  { name: "Presentations", aliases: ["презентации", "powerpoint", "google slides"] },
  { name: "Public Speaking", aliases: ["публичные выступления"] },
  { name: "Negotiation", aliases: ["переговоры"] },
  { name: "Team Leadership", aliases: ["управление командой", "team lead", "руководство командой"] },
  { name: "English", aliases: ["английский", "английский язык"] }, { name: "Russian", aliases: ["русский", "русский язык"] }, { name: "Kazakh", aliases: ["казахский", "казахский язык"] },
];

export const TITLE_CATALOG = [
  "Product Manager", "Junior Product Manager", "Associate Product Manager", "Product Owner", "Project Manager", "Business Analyst", "System Analyst",
  "Data Analyst", "Product Analyst", "BI Analyst", "Operations Manager", "Program Manager", "Delivery Manager", "Scrum Master",
  "Backend Developer", "Frontend Developer", "Full-stack Developer", "Java Developer", "Go Developer", "Python Developer", ".NET Developer", "Unity Developer",
  "QA Engineer", "DevOps Engineer", "ML Engineer", "AI Engineer", "UX/UI Designer", "Marketing Manager", "Growth Manager", "Business Development Manager",
];

export const CITY_CATALOG = ["Алматы", "Астана", "Шымкент", "Караганда", "Актобе", "Атырау", "Актау", "Павлодар", "Усть-Каменогорск", "Ташкент", "Бишкек", "Дубай", "Remote"];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = SKILL_CATALOG.map((e) => ({
  name: e.name,
  re: new RegExp(`(?<![\\p{L}\\p{N}+#.])(?:${[...(e.nameIsWord ? [] : [e.name.toLowerCase()]), ...(e.aliases ?? [])].map(esc).join("|")})(?![\\p{L}\\p{N}+#])`, "iu"),
}));

/** Catalogue skills that literally appear in the text (display names, in catalogue order). */
export function detectSkills(text: string): string[] {
  if (!text) return [];
  return patterns.filter((p) => p.re.test(text)).map((p) => p.name);
}

const norm = (s: string) => s.trim().toLowerCase();

export type Suggestion = { name: string; count: number };
export type SkillSuggestions = { fromResume: Suggestion[]; fromVacancies: Suggestion[]; catalog: string[] };

type VacancyLike = { title: string; description: string; requirements: string; missing?: string[] | null };

/**
 * @param resumeTexts  texts of the user's original resumes
 * @param vacancies    active vacancies (title/description/requirements + the scorer's "missing" list)
 * @param have         skills already in the profile — never suggested again
 */
export function suggestSkills(resumeTexts: string[], vacancies: VacancyLike[], have: string[], limit = 18): SkillSuggestions {
  const owned = new Set(have.map(norm));
  const resumeHits = new Map<string, number>();
  for (const t of resumeTexts) for (const n of detectSkills(t)) resumeHits.set(n, (resumeHits.get(n) ?? 0) + 1);

  const vacHits = new Map<string, number>();
  for (const v of vacancies) {
    const found = new Set(detectSkills(`${v.title}\n${v.requirements}\n${v.description}`));
    // Short phrases the scorer said were missing are real requirements too (e.g. "Опыт работы с BPMN").
    for (const m of v.missing ?? []) for (const n of detectSkills(m)) found.add(n);
    for (const n of found) vacHits.set(n, (vacHits.get(n) ?? 0) + 1);
  }

  const rank = (m: Map<string, number>) => [...m.entries()].filter(([n]) => !owned.has(norm(n))).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([name, count]) => ({ name, count }));
  return { fromResume: rank(resumeHits), fromVacancies: rank(vacHits), catalog: SKILL_CATALOG.map((e) => e.name) };
}
