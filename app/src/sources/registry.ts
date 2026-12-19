import type { SourceAdapter } from "./types";
import { hhAdapter } from "./hh";
import { greenhouseAdapter, leverAdapter, ashbyAdapter } from "./ats";
import { remotiveAdapter, joobleAdapter } from "./boards";
import { emailAlertsAdapter } from "./email-alerts";
import { linkedinAdapter } from "./linkedin";
import { careerjetAdapter } from "./careerjet";
import { REMOTE_BOARDS } from "./remote-boards";

export const ADAPTERS: SourceAdapter[] = [
  emailAlertsAdapter, hhAdapter, linkedinAdapter, joobleAdapter, careerjetAdapter, ...REMOTE_BOARDS, remotiveAdapter, greenhouseAdapter, leverAdapter, ashbyAdapter,
];

export const SOURCE_LABELS: Record<string, string> = {
  hh: "hh.kz", linkedin: "LinkedIn", greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby",
  remotive: "Remotive", jooble: "Jooble", careerjet: "Careerjet", himalayas: "Himalayas", remoteok: "Remote OK", jobicy: "Jobicy", weworkremotely: "We Work Remotely", workingnomads: "Working Nomads", arbeitnow: "Arbeitnow", manual: "Вручную", email: "Почта",
};

export function getAdapter(key: string) {
  return ADAPTERS.find((a) => a.key === key);
}

/** Can the agent submit an application for this canonical vacancy source? */
export function canAutoApply(source: string): boolean {
  return getAdapter(source)?.capabilities.apply ?? false;
}
