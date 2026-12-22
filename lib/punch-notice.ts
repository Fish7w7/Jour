import { isCivilDate } from "./dates.ts";
import type { Preferences } from "./schedule.ts";
import { reminderNames, type Side } from "./time-model.ts";
import { journey, quickPunch } from "./time-tracking.ts";

export type PunchNotice = { date: string; flag: keyof typeof reminderNames };

/** Reads the id of a time tracking reminder, "ponto:<date>:<flag>". It arrives from outside, so nothing is assumed. */
export function readPunchNotice(id: unknown): PunchNotice | undefined {
  if (typeof id !== "string") return;
  const [prefix, date, flag, ...rest] = id.split(":");
  if (prefix !== "ponto" || rest.length || !date || !isCivilDate(date) || !flag || !Object.hasOwn(reminderNames, flag)) return;
  return { date, flag: flag as PunchNotice["flag"] };
}

export type PunchStep = {
  state: "open" | "missed" | "running" | "waiting" | "done" | "unavailable";
  side?: Side;
  from?: string;
  until?: string;
};

/** What the punch panel offers now. A forgotten punch comes before the wait for the next one. */
export function punchStep(p: Preferences, today: string, now: string): PunchStep {
  const { state, side, from, until, missed } = quickPunch(p, today, today, now);
  if (state === "open") return { state, side, from, until };
  if (missed.length) return { state: "missed", side: missed[0] };
  if (state === "waiting") return { state: journey(today, p).entry ? "running" : "waiting", side, from, until };
  return { state: state === "done" ? "done" : "unavailable" };
}
