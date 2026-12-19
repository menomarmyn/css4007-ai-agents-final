export type WorkFormat = "remote" | "hybrid" | "office";

/** Vacancy as returned by a source adapter, before dedup/storage. */
export type RawVacancy = {
  source: string; // canonical origin: hh | linkedin | greenhouse | lever | ashby | remotive | jooble | manual
  externalId: string;
  url: string;
  applyUrl?: string | null;
  title: string;
  company: string;
  description: string;
  requirements?: string;
  salaryFrom?: number | null;
  salaryTo?: number | null;
  currency?: string | null;
  salaryText?: string | null;
  location?: string;
  workFormat?: WorkFormat | null;
  employmentType?: string | null;
  publishedAt?: Date | null;
};

export type SearchQuery = {
  keywords: string[];
  cities: string[];
  countries: string[];
  workFormats: string[];
};

export type Field = { key: string; label: string; help?: string; type?: "text" | "list" | "number" | "password"; placeholder?: string };

export type SearchContext = {
  query: SearchQuery;
  config: Record<string, unknown>;
  secret: Record<string, string>;
  state: Record<string, unknown>;
  setState: (patch: Record<string, unknown>) => Promise<void>;
  fetch: typeof fetch;
  signal?: AbortSignal;
};

export type SourceAdapter = {
  key: string;
  name: string;
  description: string;
  docsUrl?: string;
  capabilities: {
    search: boolean;
    /** Only true when a documented, permitted applicant-side submission method exists and is implemented. */
    apply: boolean;
    messages: boolean;
  };
  /** Shown to the user: how applying works for this source. */
  applyNote: string;
  /** Adapter returns all postings (e.g. a company board); pipeline filters by keywords. */
  returnsAll?: boolean;
  /** The feed is only a recent slice of the board (not every open posting): a job missing from it is not "removed". */
  partialFeed?: boolean;
  minIntervalMinutes: number;
  configFields: Field[];
  secretFields: Field[];
  /** null when ready, otherwise a human-readable reason (in Russian) what is missing. */
  checkConfig(config: Record<string, unknown>, secret: Record<string, string>): string | null;
  search?(ctx: SearchContext): Promise<RawVacancy[]>;
};

export class SourceError extends Error {
  constructor(message: string, public readonly kind: "config" | "auth" | "rate_limit" | "temporary" | "permanent" = "temporary") {
    super(message);
  }
}
