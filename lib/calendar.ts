import { addDays, annualDate, civil, monday, moveMonth, week } from "./dates.ts";
import { agendaDay, kinds, scheduleByDate, upcomingDates, type Preferences } from "./schedule.ts";
import type { CalendarView, Category } from "./calendar-preferences.ts";

export const firstCalendarDate = "0100-01-01";
export const lastCalendarDate = "9998-12-31";
export const withinCalendar = (date: string) => date >= firstCalendarDate && date <= lastCalendarDate;
export function shiftPeriod(date: string, view: CalendarView, step: number) {
  const next = view === "week" ? addDays(date, step * 7) : moveMonth(date, step);
  const bounded = next < firstCalendarDate ? firstCalendarDate : next > lastCalendarDate ? lastCalendarDate : next;
  const samePeriod = view === "week" ? monday(bounded) === monday(date) : bounded.slice(0, 7) === date.slice(0, 7);
  return samePeriod ? date : bounded;
}

export const personalLabels = { appointment: "Compromisso", note: "Anotação", reminder: "Lembrete" } as const;
export type PersonalEvent = {
  id: string; date: string; type: keyof typeof personalLabels; title: string;
  notes?: string; startTime?: string; endTime?: string;
};
export const maxPersonalEvents = 500;

export type CalendarItem = {
  id: string; date: string; title: string; category: Category; label: string;
  source: "official" | "override" | "birthday" | "important" | "personal";
  sourceId?: string; personalType?: PersonalEvent["type"]; startTime?: string; endTime?: string; notes?: string;
};

export function itemHours(item: Pick<CalendarItem, "startTime" | "endTime">) {
  if (!item.startTime) return "Dia inteiro";
  return item.endTime ? item.startTime + " – " + item.endTime : item.startTime;
}

function compareItems(a: CalendarItem, b: CalendarItem) {
  return (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.title.localeCompare(b.title, "pt-BR") || a.id.localeCompare(b.id);
}

// Index personal entries once. Annual dates are expanded only for years in the displayed period.
export function calendarLookup({ birthdays, overrides, dates, personalEvents }: Pick<Preferences, "birthdays" | "overrides" | "dates" | "personalEvents">) {
  const personalByDay = new Map<string, CalendarItem[]>();
  const append = (map: Map<string, CalendarItem[]>, item: CalendarItem) => {
    const items = map.get(item.date);
    if (items) items.push(item);
    else map.set(item.date, [item]);
  };
  for (const event of personalEvents ?? []) {
    append(personalByDay, { ...event, id: "personal:" + event.id, sourceId: event.id, personalType: event.type,
      source: "personal", category: "personal", label: personalLabels[event.type] });
  }
  const annual = new Map<number, Map<string, CalendarItem[]>>();
  function annualItems(year: number) {
    let index = annual.get(year);
    if (index) return index;
    index = new Map();
    for (const birthday of birthdays) {
      if (!birthday.showInCalendar || (birthday.year && birthday.year > year)) continue;
      const date = annualDate(year, birthday.month, birthday.day);
      append(index, { id: "birthday:" + birthday.id, sourceId: birthday.id, date, source: "birthday",
        category: "personal", label: "Aniversário", title: "Aniversário de " + birthday.name });
    }
    for (const item of upcomingDates(String(year).padStart(4, "0") + "-01-01")) {
      if (dates[item.title]?.showInCalendar === false) continue;
      append(index, { ...item, id: "important:" + item.title, source: "important", category: "holiday", label: "Data importante" });
    }
    if (annual.size >= 3) annual.clear();
    annual.set(year, index);
    return index;
  }

  return (date: string): CalendarItem[] => {
    const { event, personal } = agendaDay(date, overrides);
    const items = (annualItems(Number(date.slice(0, 4))).get(date) ?? []).filter(item =>
      !(item.source === "important" && event.kind === "holiday" && event.title === item.title));
    if (personal || event.kind !== "free") {
      items.push({ id: "schedule:" + date, date, source: personal ? "override" : "official",
        category: personal || event.kind === "free" ? "personal" : event.kind, title: event.title,
        label: personal ? "Ajuste pessoal · " + kinds[event.kind].label : kinds[event.kind].label,
        startTime: event.startTime, endTime: event.endTime, notes: event.notes });
    }
    return items.concat(personalByDay.get(date) ?? []).sort(compareItems);
  };
}

export type CalendarDay = { date: string; items: CalendarItem[]; visible: CalendarItem[] };
export function calendarDays(dates: string[], lookup: (date: string) => CalendarItem[]): CalendarDay[] {
  return dates.map(date => {
    const items = lookup(date);
    return { date, items, visible: items };
  });
}

export function filterDays(days: CalendarDay[], filters: Category[]) {
  return days.map(day => ({ ...day, visible: day.items.filter(item => filters.includes(item.category)) }));
}

export function monthSummary(days: CalendarDay[], month: string) {
  const result = { hospital: 0, senac: 0, holiday: 0, appointments: 0, personal: 0, weekend: 0, official: 0, inactive: 0, outside: 0 };
  for (const { date, items } of days) {
    if (!date.startsWith(month)) continue;
    const kind = scheduleByDate.get(date)?.kind;
    if (kind && kind !== "free") { result[kind]++; result.official++; }
    if (!kind) result.outside++;
    else if (kind !== "hospital" && kind !== "senac") result.inactive++;
    if ([0, 6].includes(civil(date).getUTCDay())) result.weekend++;
    for (const item of items) {
      if (item.category !== "personal") continue;
      if (item.personalType === "appointment") result.appointments++;
      else result.personal++;
    }
  }
  return result;
}

export function emptyDay(day: CalendarDay) {
  if (day.items.length) return "Os filtros ocultaram os compromissos deste dia.";
  const official = scheduleByDate.get(day.date);
  return official?.kind === "free" ? official.title : "Nenhum compromisso registrado.";
}

export function periodDates(date: string, view: CalendarView, grid: string[]) {
  if (view === "week") return week(date);
  return view === "agenda" ? grid.filter(day => day.slice(0, 7) === date.slice(0, 7)) : grid;
}

// Items arrive sorted by start time. Mark overlapping intervals, including reminders at the same minute.
export function simultaneous(items: CalendarItem[]) {
  const matches = new Set<string>();
  let latest: CalendarItem | undefined;
  for (const item of items) {
    if (!item.startTime) continue;
    if (latest && (latest.startTime === item.startTime || (latest.endTime && latest.endTime > item.startTime))) {
      matches.add(latest.id);
      matches.add(item.id);
    }
    if (!latest || (item.endTime ?? item.startTime) >= (latest.endTime ?? latest.startTime!)) latest = item;
  }
  return matches;
}
