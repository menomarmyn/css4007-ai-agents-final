/** How stale the worker heartbeat may be before it's shown as down (minutes). Cron mode runs every ~30 min. */
export const HEARTBEAT_MAX_MIN = Number(process.env.WORKER_HEARTBEAT_MAX_MIN || (process.env.JOB_MODE === "inline" ? 75 : 3));
export const workerAliveSince = (t: Date | string | null | undefined) => !!t && Date.now() - new Date(t).getTime() < HEARTBEAT_MAX_MIN * 60000;
