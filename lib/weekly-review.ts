import { isCivilDate, monday, week } from "./dates.ts";
import { agendaDay, scheduleByDate, type Preferences, type ScheduleKind } from "./schedule.ts";
import { emptyTracker, type Journey, type Receipt, type Side, type Tracker } from "./time-model.ts";
import {
  changeDay, isWaived, issues, journey, minutes, practical, punchWindow, punctual, receiptsByDate, record,
  reopenedAction, status,
} from "./time-tracking.ts";

// The weekly review is worked out from the records. The only thing stored about it is `reviews`:
// when each week was confirmed.

// What keeps a week from being confirmed. Other notices are shown without blocking it.
const blocking = ["Horários divergentes", "Possível duplicidade", "Sequência inconsistente",
  "Conferir ocorrência e horários", "Comprovante a conferir"];
const both = ["entry", "exit"] as const;

export type WeekDay = {
  date: string;
  kind: ScheduleKind;
  day: Journey;
  receipts: Receipt[];
  /** The effective calendar has hospital practice. */
  practice: boolean;
  /** Practice that asks for both punches: not waived and not before the tracking start. */
  required: boolean;
  waived: boolean;
  future: boolean;
  /** Required punches whose time has passed without a record. */
  missing: Side[];
  complete: boolean;
  /** Every record and receipt of the day was reviewed. */
  checked: boolean;
  conflicts: string[];
  notes: string[];
};
export type WeekState = "empty" | "not-started" | "in-progress" | "pending" | "ready" | "reviewed" | "reopened";
export const weekStateLabels: Record<WeekState, string> = {
  empty: "Sem atividade prática",
  "not-started": "Não iniciada",
  "in-progress": "Em andamento",
  pending: "Com pendências",
  ready: "Pronta para conferir",
  reviewed: "Semana conferida",
  reopened: "Conferir novamente",
};

export function weekDay(p: Preferences, date: string, today: string, now: string, receipts: Receipt[]): WeekDay {
  const t = p.tracking ?? emptyTracker;
  const day = journey(date, p);
  const practice = practical(date, p.overrides);
  const waived = isWaived(day);
  const untracked = !!t.config.startDate && date < t.config.startDate && !day.entry && !day.exit;
  const required = practice && !waived && !untracked;
  const due = (side: Side) =>
    date < today || (date === today && minutes(now) > punchWindow(side, day.shift).until);
  const problems = issues(date, p, today, now, receipts);
  const marks = both.flatMap((side) => day[side] ?? []);
  return {
    date,
    kind: agendaDay(date, p.overrides).event.kind,
    day,
    receipts,
    practice,
    required,
    waived,
    future: date > today,
    missing: required ? both.filter((side) => !day[side] && due(side)) : [],
    complete: status(date, day, today, now).complete,
    checked: marks.length > 0 && marks.every((m) => m.checked) && receipts.every((r) => r.checked),
    conflicts: problems.filter((x) => blocking.includes(x)),
    // Missing punches are reported by `missing`.
    notes: problems.filter((x) => !blocking.includes(x) && !x.endsWith("pendente")),
  };
}

export function weekReview(p: Preferences, date: string, today: string, now: string) {
  const t = p.tracking ?? emptyTracker;
  const grouped = receiptsByDate(t.receipts);
  const start = monday(date);
  const days = week(start).map((d) => weekDay(p, d, today, now, grouped.get(d) ?? []));
  const required = days.filter((d) => d.required);
  const marks = days.flatMap((d) => both.flatMap((side) => d.day[side] ?? []));
  const receipts = days.flatMap((d) => d.receipts);
  const missing = required.reduce((n, d) => n + d.missing.length, 0);
  const conflicts = days.flatMap((d) => d.conflicts.map((problem) => ({ date: d.date, problem })));
  const finished = required.every((d) => d.complete);
  const blocked = missing > 0 || conflicts.length > 0;
  const reviewedAt = t.reviews[start];
  const reopened = days.some((d) => t.days[d.date]?.history.some((h) => h.action === reopenedAction));
  const anything = marks.length > 0 || receipts.length > 0;
  const state: WeekState = !required.length && !anything ? "empty"
    : reviewedAt && !blocked && finished ? "reviewed"
    : reviewedAt || reopened ? "reopened"
    : blocked ? "pending"
    : finished ? "ready"
    : anything ? "in-progress" : "not-started";
  return {
    start,
    end: days[6].date,
    days,
    state,
    reviewedAt,
    /** Journeys that ask for both punches. */
    journeys: required.length,
    complete: required.filter((d) => d.complete).length,
    /** Required punches already due and absent. */
    missing,
    recorded: marks.length,
    checked: marks.filter((m) => m.checked).length,
    reviewedDays: required.filter((d) => d.complete && d.checked).length,
    conflicts,
    pendingReceipts: days.flatMap((d) =>
      d.receipts.filter((r) => !r.checked || (!r.linked && d.day.attachment !== r.id))),
    total: days.reduce((n, d) => n + (status(d.date, d.day, today, now).total ?? 0), 0),
    lastPractice: required.at(-1)?.date,
    /** The last practice of the official calendar, before dismissals and changes. */
    lastScheduled: week(start).filter((d) => scheduleByDate.get(d)?.kind === "hospital").at(-1),
    canConfirm: !blocked && finished && state !== "reviewed" && state !== "empty" && (required.length > 0 || anything),
  };
}
export type WeekReview = ReturnType<typeof weekReview>;

// What the person saw when they confirmed. A different value means something changed in the meantime.
export function weekSignature(view: WeekReview) {
  return JSON.stringify(view.days.map((d) =>
    [d.date, d.required, d.day.entry?.time, d.day.exit?.time, d.receipts.map((r) => [r.id, r.time, r.side, r.linked])]));
}

function checkMarks(day: Journey, at: string): Journey {
  const entry = day.entry && { ...day.entry, checked: day.entry.checked ?? at };
  const exit = day.exit && { ...day.exit, checked: day.exit.checked ?? at };
  return { ...day, entry, exit, checked: entry && exit ? day.checked ?? at : day.checked };
}

export function checkDay(t: Tracker, date: string, seen: Journey): Tracker {
  const day = t.days[date];
  if (!day || day.entry?.time !== seen.entry?.time || day.exit?.time !== seen.exit?.time)
    throw Error("O registro mudou. Revise antes de conferir.");
  return { ...t, days: { ...t.days, [date]: checkMarks(day, new Date().toISOString()) } };
}

export function confirmWeek(t: Tracker, p: Preferences, date: string, today: string, now: string, seen: string): Tracker {
  const view = weekReview({ ...p, tracking: t }, date, today, now);
  if (weekSignature(view) !== seen) throw Error("A semana mudou. Revise o resumo antes de confirmar.");
  if (!view.canConfirm) throw Error("A semana ainda tem pendências.");
  const at = new Date().toISOString();
  const days = { ...t.days };
  for (const { date } of view.days) if (days[date]) days[date] = checkMarks(days[date], at);
  return { ...t, days, reviews: { ...t.reviews, [view.start]: at } };
}

// Offered on the Today tab once the last practice of the week is over, until the week is confirmed.
export function reviewPrompt(p: Preferences, today: string, now: string) {
  if (!p.tracking?.config.enabled || !p.tracking.config.today) return;
  const view = weekReview(p, today, today, now);
  const last = view.days.find((d) => d.date === view.lastPractice);
  if (!last || view.state === "reviewed" || view.state === "empty") return;
  const over = today > last.date || (today === last.date && (last.complete || minutes(now) >= minutes(last.day.shift.end)));
  if (!over) return;
  return {
    view,
    isToday: today === last.date,
    last: last.date,
    open: view.days.filter((d) => d.required && !d.complete).length,
  };
}

export type EntryValues = Record<string, { entry: string; exit: string; note: string }>;
export type EntryChange = { date: string; side: Side; before?: string; after: string; classification: string };
const clockPattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

// Turns what was typed in the weekly form into the list of changes to confirm. Empty fields change nothing,
// and typed times are kept as typed, inside or outside the tolerance.
export function planEntries(p: Preferences, values: EntryValues, today: string, now: string) {
  const changes: EntryChange[] = [];
  const notes: { date: string; before: string; after: string }[] = [];
  const errors: Record<string, string> = {};
  for (const [date, typed] of Object.entries(values).sort(([a], [b]) => a.localeCompare(b))) {
    const day = journey(date, p);
    const edited = both.filter((side) => typed[side] && typed[side] !== day[side]?.time);
    const note = typed.note.trim();
    const noted = note !== (day.note ?? "");
    if (!edited.length && !noted) continue;
    const entry = typed.entry || day.entry?.time;
    const exit = typed.exit || day.exit?.time;
    const problem = !isCivilDate(date) || !practical(date, p.overrides) ? "Este dia não exige ponto."
      : date > today ? "Esta data ainda não chegou."
      : edited.length && isWaived(day) ? "Jornada dispensada. Revise a ocorrência antes de lançar horários."
      : edited.some((side) => !clockPattern.test(typed[side])) ? "Horário inválido."
      : date === today && edited.some((side) => typed[side] > now) ? "Esse horário ainda não chegou."
      : edited.length && entry && exit && exit <= entry ? "A saída precisa ser depois da entrada."
      : note.length > 1000 ? "A observação é longa demais."
      : "";
    if (problem) {
      errors[date] = problem;
      continue;
    }
    for (const side of edited)
      changes.push({ date, side, before: day[side]?.time, after: typed[side],
        classification: punctual(side, { time: typed[side], source: "Manual" }, day) });
    if (noted) notes.push({ date, before: day.note ?? "", after: note });
  }
  return { changes, notes, errors, corrections: changes.filter((c) => c.before) };
}

// All or nothing: any record that changed since the summary was shown cancels the whole batch.
export function applyEntries(t: Tracker, p: Preferences, plan: ReturnType<typeof planEntries>, reason = ""): Tracker {
  if (plan.corrections.length && !reason.trim()) throw Error("Informe o motivo da correção.");
  let next = t;
  for (const change of plan.changes) {
    if (isWaived(journey(change.date, { ...p, tracking: next })))
      throw Error("Uma jornada foi dispensada. Reabra o lançamento.");
    next = record(next, p, change.date, change.side, { time: change.after, source: "Manual" }, change.before,
      change.before ? reason.trim() : "");
  }
  for (const { date, before, after } of plan.notes) {
    const day = journey(date, { ...p, tracking: next });
    if ((day.note ?? "") !== before) throw Error("A observação mudou. Reabra o lançamento.");
    next = changeDay(next, date, { ...day, note: after || undefined }, "Observação da jornada", after);
  }
  return next;
}
