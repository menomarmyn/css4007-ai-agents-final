/** Small skill lexicon used to detect requirements missing from the profile (heuristic mode). */
export const SKILL_LEXICON = [
  "python", "java", "javascript", "typescript", "go", "golang", "rust", "c++", "c#", ".net", "php", "ruby", "kotlin", "swift", "scala",
  "react", "vue", "angular", "next.js", "node.js", "django", "flask", "fastapi", "spring", "laravel",
  "sql", "postgresql", "mysql", "mongodb", "redis", "clickhouse", "kafka", "rabbitmq", "elasticsearch",
  "docker", "kubernetes", "terraform", "ansible", "aws", "gcp", "azure", "linux", "ci/cd", "git",
  "machine learning", "deep learning", "pytorch", "tensorflow", "nlp", "llm", "pandas", "spark", "airflow", "dbt",
  "power bi", "tableau", "excel", "1с", "1c", "sap", "jira", "confluence", "figma", "photoshop",
  "agile", "scrum", "kanban", "product management", "project management", "pmp", "prince2",
  "seo", "smm", "google analytics", "crm", "salesforce", "b2b", "b2c", "мсфо", "ifrs", "gaap", "acca", "cfa",
  "английский", "english", "казахский", "kazakh", "китайский", "chinese", "немецкий", "german",
];

export const ENGLISH_RE = /(?<![\p{L}\p{N}])(english|англ(ийск|\.))/iu;
export const SENIOR_RE = /(?<![\p{L}\p{N}])(senior|lead|head|principal|staff|руководител|ведущ|главн|старш|директор|тимлид|team ?lead)/iu;
export const JUNIOR_RE = /(?<![\p{L}\p{N}])(junior|intern|trainee|стаж[её]р|младш|начинающ|без опыта)/iu;
