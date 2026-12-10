import type { Journey, Receipt } from "./time-model.ts";
import { discrepancy, minutes, punctual, type status } from "./time-tracking.ts";

// The linked receipts whose time still disagrees with the personal record, with what each side says.
export function divergences(receipts: Receipt[], day: Journey) {
  return receipts.flatMap(receipt => {
    const { id, side, time } = receipt;
    if (!side || !time || discrepancy(receipt, day) !== "Horários divergentes") return [];
    const mark = day[side];
    return [{ id, side, time, mark,
      gap: mark && Math.abs(minutes(mark.time) - minutes(time)),
      markStatus: mark && punctual(side, mark, day),
      timeStatus: punctual(side, { time, source: "Comprovante" }, day) }];
  });
}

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
