import { punctual } from "../lib/time-tracking";
import type { WeekDay, WeekReview } from "../lib/weekly-review";
import { weekStateLabels } from "../lib/weekly-review";

// How a day of the week is shown. The week card and the weekly review both read from here,
// so the same record never gets two different indicators.
export const dayMarks = {
  checked: { label: "Conferida", icon: "complete", tone: "done" },
  toCheck: { label: "Completa, a conferir", icon: "check", tone: "info" },
  incomplete: { label: "Incompleta", icon: "partial", tone: "attention" },
  pending: { label: "Registro pendente", icon: "alert", tone: "attention" },
  conflict: { label: "Com divergência", icon: "alert", tone: "attention" },
  outside: { label: "Fora da tolerância", icon: "flag", tone: "attention" },
  expected: { label: "Prevista", icon: "today", tone: "info" },
  theory: { label: "Teoria", icon: "book", tone: "info" },
  free: { label: "Sem atividade", icon: "minus", tone: "muted" },
  waived: { label: "Dispensada", icon: "minus", tone: "muted" },
  untracked: { label: "Anterior ao acompanhamento", icon: "neutral", tone: "muted" },
} as const;

export const outsideTolerance = (d: WeekDay) => (["entry", "exit"] as const).some(
  (side) => d.day[side] && punctual(side, d.day[side]!, d.day) !== "Dentro da tolerância");

export function dayMark(d: WeekDay) {
  const marks = !!(d.day.entry || d.day.exit);
  if (d.conflicts.length) return dayMarks.conflict;
  // Existing records win over what the calendar expects of the day.
  if (!marks) {
    if (d.waived) return dayMarks.waived;
    if (!d.practice) return d.kind === "senac" ? dayMarks.theory : dayMarks.free;
    if (!d.required) return dayMarks.untracked;
    return d.missing.length ? dayMarks.pending : dayMarks.expected;
  }
  if (outsideTolerance(d)) return dayMarks.outside;
  if (d.complete) return d.checked ? dayMarks.checked : dayMarks.toCheck;
  return dayMarks.incomplete;
}

/** The two lines of the week card. */
export function weekGlance(view: WeekReview) {
  if (view.state === "empty") return { title: weekStateLabels.empty, detail: "" };
  const plural = (n: number, one: string, many: string) => n + " " + (n === 1 ? one : many);
  return {
    title: view.state === "reviewed" ? weekStateLabels.reviewed
      : view.missing ? plural(view.missing, "marcação pendente", "marcações pendentes")
      : view.conflicts.length ? plural(view.conflicts.length, "divergência", "divergências")
      : weekStateLabels[view.state],
    detail: view.journeys
      ? view.reviewedDays + " de " + plural(view.journeys, "jornada conferida", "jornadas conferidas")
      : "",
  };
}
