import { z } from "zod";
import { addDays, monday, week } from "./dates.ts";
import { scheduleByDate, type Preferences, type ScheduleDay } from "./schedule.ts";
import { dateField, shiftSchema, rulesSchema, reminderNames } from "./time-model.ts";
import { clock, isWaived, minutes, planned, practiceDates } from "./time-tracking.ts";

export const timePlanSchema = z.object({
  rules: rulesSchema,
  shift: shiftSchema,
  exceptions: z.record(dateField, shiftSchema),
  done: z.record(dateField, z.number().int().min(0).max(3)),
  reviewed: z.array(dateField).max(1000),
  /** Practice days that no longer ask for punches: dismissals and justified absences. */
  off: z.array(dateField).max(1000).optional(),
  startDate: dateField.optional(),
  oldest: dateField.optional(),
});
export type TimePlan = z.infer<typeof timePlanSchema>;
export function timePlan(p: Preferences): TimePlan | undefined {
  const t = p.tracking;
  if (!t?.config.enabled || !t.config.rules.flags.length) return;
  const result: TimePlan = {
    ...(t.config.startDate && { startDate: t.config.startDate }),
    rules: t.config.rules,
    shift: t.config.shift,
    exceptions: {},
    done: {},
    reviewed: Object.keys(t.reviews),
  };
  for (const date of practiceDates(p)) {
    if (t.config.startDate && date < t.config.startDate) continue;
    const j = t.days[date],
      s = j?.shift ?? planned(date, p);
    if (JSON.stringify(s) !== JSON.stringify(result.shift)) result.exceptions[date] = s;
    const waived = j && isWaived(j);
    if (waived && result.rules.flags.includes("weekly")) (result.off ??= []).push(date);
    const mask = waived ? 3 : Number(!!j?.entry) + 2 * Number(!!j?.exit);
    if (mask) result.done[date] = mask;
    if (!result.oldest && mask !== 3 && result.rules.flags.includes("old")) result.oldest = date;
  }
  return result;
}
export function timeAlerts(
  plan: TimePlan,
  day: string,
  overrides: Record<string, Pick<ScheduleDay, "kind">>,
) {
  const work = (d: string) =>
    scheduleByDate.has(d) && (overrides[d]?.kind ?? scheduleByDate.get(d)?.kind) === "hospital";
  if ((plan.startDate && day < plan.startDate) || !work(day)) return [];
  const s = plan.exceptions[day] ?? plan.shift,
    done = plan.done[day] ?? 0;
  const result: { time: string; id: string; title: string; body?: string }[] = [];
  for (const flag of plan.rules.flags) {
    let time = plan.rules.review;
    let title: string = reminderNames[flag];
    let body: string | undefined;
    if (flag === "weekly") {
      const last = week(day).filter((d) => work(d) && !plan.off?.includes(d)).at(-1);
      if (plan.reviewed.includes(monday(day)) || last !== day) continue;
      const rule = plan.rules.weekly;
      if (rule) time = "time" in rule ? rule.time : clock(Math.min(minutes(s.end) + rule.after, 1439));
      body = time >= s.end
        ? "Você terminou sua última atividade prática da semana. Confira os comprovantes."
        : "Hoje é seu último dia de prática da semana. Separe os comprovantes para conferir.";
    } else if (flag === "monthly") {
      let next = addDays(day, 1);
      while (next.slice(0, 7) === day.slice(0, 7) && !work(next)) next = addDays(next, 1);
      if (next.slice(0, 7) === day.slice(0, 7)) continue;
    } else if (flag === "old") {
      if (!plan.oldest || plan.oldest >= day || week(day).filter(work).at(-1) !== day) continue;
    } else {
      const entry = flag.startsWith("entry");
      if (done & (entry ? 1 : 2)) continue;
      const at = minutes(entry ? s.start : s.end),
        tol = entry ? s.early : s.late;
      const n = flag.endsWith("Before")
        ? at - plan.rules.before
        : flag.endsWith("Open")
          ? at - tol
          : flag.endsWith("Last")
            ? at + tol - 1
            : at + tol + 1;
      if (n < 0 || n >= 1440) continue;
      time = clock(n);
      const side = entry ? "entrada" : "saída";
      const from = clock(Math.max(0, at - tol)), until = clock(Math.min(1439, at + tol));
      if (flag.endsWith("Before")) {
        title = (entry ? "Entrada" : "Saída") + " às " + clock(at);
        body = "O registro rápido fica disponível das " + from + " às " + until + ".";
      } else if (flag.endsWith("Due")) {
        title = (entry ? "Entrada" : "Saída") + " sem registro";
        body = "O registro rápido encerrou às " + until + ". Toque para lançar o horário manualmente.";
      } else {
        title = flag.endsWith("Last") ? "Último minuto para registrar a " + side : "Hora de registrar a " + side;
        body = "Toque para registrar no Jour até " + until + ".";
      }
    }
    result.push({ time, id: "ponto:" + day + ":" + flag, title, ...(body && { body }) });
  }
  return result;
}
