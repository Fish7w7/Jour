import { accentColors, type Appearance } from "./appearance.ts";

export const categoryLabels = { hospital: "Hospital", senac: "Senac", holiday: "Feriado", personal: "Pessoal" } as const;
export const viewLabels = { month: "Mês", week: "Semana", agenda: "Agenda" } as const;
export const indicatorLabels = { dots: "Pontos", bars: "Barras", backgrounds: "Fundos" } as const;
export type WeekMode = "overview" | "day";
export type Category = keyof typeof categoryLabels;
export type CalendarView = keyof typeof viewLabels;
export type Indicator = keyof typeof indicatorLabels;
export const categories = Object.keys(categoryLabels) as Category[];
export type CalendarPreferences = {
  rememberWeekMode?: boolean;
  lastWeekMode?: WeekMode;
  defaultView: CalendarView;
  lastView: CalendarView;
  rememberView: boolean;
  indicator: Indicator;
  rememberFilters: boolean;
  filters: Category[];
  showSummary: boolean;
  gestures: boolean;
  colors: Partial<Record<Category, Appearance["accent"]>>;
};
export const calendarDefaults: CalendarPreferences = {
  rememberWeekMode: true, lastWeekMode: "overview",
  defaultView: "month", lastView: "month", rememberView: false, indicator: "dots",
  rememberFilters: true, filters: categories, showSummary: true, gestures: true, colors: {},
};

export function validCalendarPreferences(value: unknown): value is CalendarPreferences {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const key = (set: object, field: unknown) => typeof field === "string" && Object.hasOwn(set, field);
  return key(viewLabels, v.defaultView) && key(viewLabels, v.lastView) && key(indicatorLabels, v.indicator) &&
    (v.rememberWeekMode === undefined || typeof v.rememberWeekMode === "boolean") &&
    (v.lastWeekMode === undefined || v.lastWeekMode === "overview" || v.lastWeekMode === "day") &&
    ["rememberView", "rememberFilters", "showSummary", "gestures"].every(name => typeof v[name] === "boolean") &&
    Array.isArray(v.filters) && new Set(v.filters).size === v.filters.length && v.filters.every(item => key(categoryLabels, item)) &&
    !!v.colors && typeof v.colors === "object" && !Array.isArray(v.colors) &&
    Object.entries(v.colors).every(([category, color]) => key(categoryLabels, category) && key(accentColors, color));
}
