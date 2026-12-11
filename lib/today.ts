import { itemHours, type CalendarItem } from "./calendar.ts";
import { difference, nextAnnual, remaining } from "./dates.ts";
import { agendaDay, contractProgress, kinds, nextCommitment, schedule, validBirthday, type Birthday, type Preferences } from "./schedule.ts";
import { duration, issues, journey, minutes, practical, quickPunch, status } from "./time-tracking.ts";

export const dateSearch = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();

export function birthdayOccurrences(birthdays: Birthday[], today: string) {
  return birthdays.map(birthday => {
    const date = nextAnnual(today, birthday.month, birthday.day);
    const age = birthday.year !== undefined && validBirthday(birthday.month, birthday.day, birthday.year, today)
      ? Number(date.slice(0, 4)) - birthday.year : undefined;
    return { birthday, date, age };
  }).sort((a,b) => a.date.localeCompare(b.date) || a.birthday.name.localeCompare(b.birthday.name, "pt-BR"));
}

export function contractStatus(today: string) {
  const { start, end } = schedule.contract;
  return {
    start, end, elapsed: Math.round(contractProgress(today) * 100), days: remaining(today, end),
    label: today < start ? "Ainda não iniciado" : today > end ? "Encerrado" : today === end ? "Último dia" : "Em vigência",
  };
}

type RoutineEntry = { event: ReturnType<typeof agendaDay>["event"]; official?: ReturnType<typeof agendaDay>["official"]; personal?: ReturnType<typeof agendaDay>["personal"] };

export function activityMoment(entry: RoutineEntry, today: string, now: string) {
  const { startTime, endTime, date } = entry.event;
  if (date !== today || !startTime || !endTime) return;
  const current = minutes(now), start = minutes(startTime), end = minutes(endTime);
  if (current < start) return { label: "Começa em " + shortDuration(start - current), state: "before" };
  if (current < end) return { label: "Em andamento na programação", state: "current" };
  return { label: "Horário previsto encerrado", state: "after" };
}

export function shortDuration(value: number) {
  return value < 60 ? value + " min" : duration(value);
}

export type TrackingTarget = "journey" | "quick" | "scan" | "manual-entry" | "manual-exit" | "proofs" | "week";

export function todayTracking(p: Preferences, date: string, today: string, now: string) {
  const t = p.tracking, config = t?.config;
  if (!config?.enabled || !config.today || !practical(date, p.overrides)) return;
  const j = journey(date, p);
  if (config.startDate && date < config.startDate && !t?.days[date]) return;
  const s = status(date, j, today, now, config.startDate);
  const problems = date > today ? [] : issues(date, p, today, now);
  const punch = quickPunch(p, date, today, now);
  const label = j.occurrence ?? (date > today ? "Jornada prevista" : s.complete ? "Jornada completa" : s.label);
  let action = "Consultar jornada", target: TrackingTarget = "journey";
  if (punch.state === "open") {
    action = punch.side === "entry" ? "Registrar entrada" : "Registrar saída";
    target = "quick";
  } else if (!s.waived && (date < today && (!j.entry || !j.exit) && s.problems.length || punch.state === "closed")) {
    action = "Resolver pendência";
    target = j.entry ? "manual-exit" : "manual-entry";
  } else if (s.complete && !j.checked) action = "Conferir jornada";
  else if (s.complete && j.checked && !Object.values(t?.receipts ?? {}).some(r => r.date === date && r.linked)) {
    action = "Digitalizar comprovante"; target = "scan";
  }
  return {
    j, s, problems, label, target, action, punch,
    remaining: date === today && j.entry && !j.exit && !s.waived && now < j.shift.end
      ? minutes(j.shift.end) - minutes(now) : undefined,
  };
}

export function routineHours(item: CalendarItem) {
  return item.personalType === "note" ? "Sem horário" : itemHours(item);
}

// The earliest upcoming item the day card does not already show. `now` is given only when `date` is today.
export function nextRoutine(date: string, now: string | undefined, preferences: Preferences, lookup: (date: string) => CalendarItem[]) {
  const later = now && lookup(date).find(item => item.id !== "schedule:" + date && item.personalType !== "note" &&
    item.startTime && item.startTime > now);
  if (later) return later;
  const next = nextCommitment(date, preferences.overrides);
  const personalDates = (preferences.personalEvents ?? []).filter(item => item.type !== "note" && item.date > date)
    .map(item => item.date).sort();
  const first = [next?.event.date, personalDates[0]].filter((value): value is string => Boolean(value)).sort()[0];
  if (!first) return;
  return lookup(first).find(item => item.source === "personal" && item.personalType !== "note" ||
    (item.source === "official" || item.source === "override") && next?.event.date === first);
}

export function relativeDay(from: string, date: string) {
  const days = difference(from, date);
  return days === 0 ? "Hoje, mais tarde" : days === 1 ? "Amanhã" : "Em " + days + " dias";
}

export function routineKind(entry: RoutineEntry) {
  return !entry.official && !entry.personal ? "Sem programação oficial" :
    entry.event.kind === "free" ? "Folga" : kinds[entry.event.kind].label;
}
