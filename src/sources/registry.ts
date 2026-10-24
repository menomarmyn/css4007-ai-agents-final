import type { SourceAdapter } from "./types";
import { hhAdapter } from "./hh";
import { greenhouseAdapter, leverAdapter, ashbyAdapter } from "./ats";
import { remotiveAdapter, joobleAdapter } from "./boards";
import { emailAlertsAdapter } from "./email-alerts";
import { linkedinAdapter } from "./linkedin";

export const ADAPTERS: SourceAdapter[] = [
  emailAlertsAdapter, hhAdapter, linkedinAdapter, greenhouseAdapter, leverAdapter, ashbyAdapter, joobleAdapter, remotiveAdapter,
];

export const SOURCE_LABELS: Record<string, string> = {
  hh: "hh.kz", linkedin: "LinkedIn", greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby",
  remotive: "Remotive", jooble: "Jooble", manual: "Вручную", email: "Почта",
};

export function getAdapter(key: string) {
  return ADAPTERS.find((a) => a.key === key);
}

/** Can the agent submit an application for this canonical vacancy source? */
export function canAutoApply(source: string): boolean {
  return getAdapter(source)?.capabilities.apply ?? false;
}
