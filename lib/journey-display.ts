import type { Journey } from "./time-model.ts";
import { minutes, type status } from "./time-tracking.ts";

export function journeyLabel({ day, state, date, today, now, startDate, active }: {
  day: Journey; state: ReturnType<typeof status>; date: string; today: string; now: string; startDate?: string; active: boolean;
}) {
  if (!active) return day.occurrence ?? "Registro dispensado";
  if (day.occurrence) return day.occurrence;
  if (state.complete) return "Jornada completa";
  if (date > today) return "Jornada futura";
  if (startDate && date < startDate && !day.entry && !day.exit) return "Anterior ao acompanhamento";
  if (state.problems.length || day.entry || day.exit) return state.label;
  if (date === today && minutes(now) < minutes(day.shift.start)) return "Antes do início previsto";
  return "Aguardando entrada";
}
