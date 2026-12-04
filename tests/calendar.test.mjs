import assert from "node:assert/strict";
import test from "node:test";
import { calendarDays, calendarLookup, emptyDay, filterDays, firstCalendarDate, lastCalendarDate, monthSummary, periodDates, shiftPeriod, simultaneous } from "../lib/calendar.ts";
import { calendarDefaults } from "../lib/calendar-preferences.ts";
import { exportBackup, readBackup } from "../lib/backup.ts";
import { monthGrid } from "../lib/dates.ts";
import { plannedNotifications, pushPlan } from "../lib/notifications.ts";
import { parsePlan } from "../lib/push-input.ts";
import { defaultPreferences, schedule } from "../lib/schedule.ts";

const date = "2026-11-05";
const appointment = { id: "visit", date, type: "appointment", title: "Visita privada", startTime: "13:30", endTime: "15:30" };
const reminder = { id: "docs", date, type: "reminder", title: "Documentos", startTime: "14:00" };
const preferences = { ...defaultPreferences, personalEvents: [appointment, reminder, { id: "note", date, type: "note", title: "Anotação privada" }] };

test("mesma data e itens em mês, semana e agenda, inclusive dia inteiro e simultâneos", () => {
  const grid = monthGrid(date);
  const lookup = calendarLookup(preferences);
  for (const view of ["month", "week", "agenda"]) {
    const days = calendarDays(periodDates(date, view, grid), lookup);
    const selected = days.find(day => day.date === date);
    assert.deepEqual(selected.items.map(item => item.title), ["Anotação privada", "Atividade prática 9", "Visita privada", "Documentos"]);
    assert.deepEqual([...simultaneous(selected.visible)].sort(), ["personal:docs", "personal:visit", "schedule:" + date]);
  }
  const nonoverlap = [{ id: "a", startTime: "09:00", endTime: "10:00" }, { id: "b", startTime: "10:00", endTime: "11:00" }];
  assert.equal(simultaneous(nonoverlap).size, 0);
});

test("resumo geral mantém a fonte oficial com filtros vazios e ajustes pessoais", () => {
  const lookup = calendarLookup({ ...preferences, overrides: { [date]: { kind: "free", title: "Folga combinada" } } });
  const days = filterDays(calendarDays(monthGrid(date), lookup), []);
  const raw = schedule.days.filter(day => day.date.startsWith("2026-11"));
  assert.equal(lookup(date).find(item => item.source === "override").category, "personal");
  assert.match(emptyDay(days.find(day => day.date === date)), /filtros/);
  const summary = monthSummary(days, "2026-11");
  for (const kind of ["hospital", "senac", "holiday"]) assert.equal(summary[kind], raw.filter(day => day.kind === kind).length);
  assert.equal(summary.official, raw.filter(day => day.kind !== "free").length);
  assert.equal(summary.appointments, 1);
  assert.equal(summary.personal, 3);
  assert.equal(summary.weekend, 9);
  assert.equal(summary.inactive, 30 - summary.hospital - summary.senac);
  assert.equal(summary.outside, 0);
  assert.deepEqual(summary, monthSummary(calendarDays(monthGrid(date), lookup), "2026-11"));
  const outside = calendarDays(monthGrid("2028-02-29"), lookup);
  assert.equal(monthSummary(outside, "2028-02").outside, 29);
  assert.equal(monthSummary(outside, "2028-02").official, 0);
  assert.equal(outside.find(day => day.date === "2028-02-29").visible[0].title, "Carnaval");
  assert.equal(emptyDay(outside.find(day => day.date === "2028-02-28")), "Nenhum compromisso registrado.");
});

test("recorrências respeitam visibilidade, aniversário bissexto e feriado oficial sem duplicação", () => {
  const birthdays = [{ id: "leap", name: "Lia", day: 29, month: 2, showInCalendar: true, reminder: false }];
  const lookup = calendarLookup({ ...defaultPreferences, birthdays });
  assert.equal(lookup("2027-02-28").filter(item => item.source === "birthday").length, 1);
  assert.equal(lookup("2028-02-29").filter(item => item.source === "birthday").length, 1);
  assert.equal(lookup("2026-12-25").filter(item => item.title === "Natal").length, 1);
  const hidden = calendarLookup({ ...defaultPreferences, dates: { Natal: { showInCalendar: false } } });
  assert.equal(hidden("2026-12-25")[0].source, "official");
  assert.equal(hidden("2028-12-25").length, 0);
});

test("grades naturais e limites da navegação por mês e semana", () => {
  for (const [day, length] of [["2021-02-01", 28], ["2026-12-03", 35], ["2026-11-01", 42]]) {
    assert.equal(monthGrid(day).length, length);
    assert.ok(periodDates(day, "week", monthGrid(day)).includes(day));
  }
  assert.equal(shiftPeriod("2028-01-31", "month", 1), "2028-02-29");
  assert.equal(shiftPeriod("2026-12-28", "week", 1), "2027-01-04");
  for (const view of ["month", "week", "agenda"]) {
    assert.equal(shiftPeriod(firstCalendarDate, view, -1), firstCalendarDate);
    assert.equal(shiftPeriod(lastCalendarDate, view, 1), lastCalendarDate);
  }
});

test("backup antigo e novo, preferências vazias e validação dos itens pessoais", () => {
  const old = readBackup(exportBackup(defaultPreferences), date);
  assert.equal((old.calendar ?? calendarDefaults).indicator, "dots");
  const calendar = { ...calendarDefaults, indicator: "backgrounds", defaultView: "week", lastView: "agenda", filters: [], colors: { personal: "coral" } };
  const stored = { ...preferences, calendar };
  assert.deepEqual(JSON.parse(exportBackup(readBackup(exportBackup(stored), date))), JSON.parse(exportBackup(stored)));
  for (const bad of [{ ...stored, calendar: { ...calendar, indicator: "unknown" } },
    { ...stored, calendar: { ...calendar, filters: ["toString"] } },
    { ...stored, personalEvents: [appointment, appointment] }, { ...stored, personalEvents: [{ ...appointment, endTime: "13:20" }] },
    { ...stored, personalEvents: [{ ...reminder, startTime: "24:01" }] }]) {
    assert.throws(() => readBackup(exportBackup(bad), date), /backup válido/);
  }
});

test("lembrete avulso é enviado no dia e horário de São Paulo sem transmitir o conteúdo pessoal", () => {
  const plan = pushPlan(preferences);
  assert.deepEqual(parsePlan(plan), plan);
  assert.doesNotMatch(JSON.stringify(plan), /Documentos|privad|Visita/);
  assert.equal(parsePlan({ ...plan, reminders: [plan.reminders[0], plan.reminders[0]] }), undefined);
  const find = (day, time) => plannedNotifications(plan, day, t => t === time).filter(row => row.message.id.startsWith("personal:"));
  assert.equal(find(date, "14:00").length, 1);
  assert.equal(find(date, "13:59").length, 0);
  assert.equal(find("2026-11-06", "14:00").length, 0);
});

test("backups preservam o modo semanal e aceitam preferências da etapa anterior", () => {
  const { lastWeekMode, rememberWeekMode, ...legacy } = calendarDefaults;
  for (const calendar of [legacy, { ...legacy, lastWeekMode: "day", rememberWeekMode: true },
    { ...legacy, lastWeekMode: "overview", rememberWeekMode: false }]) {
    assert.deepEqual(readBackup(exportBackup({ ...defaultPreferences, calendar }), date).calendar, calendar);
  }
  for (const bad of [{ lastWeekMode: "agenda" }, { rememberWeekMode: "sim" }]) {
    assert.throws(() => readBackup(exportBackup({ ...defaultPreferences, calendar: { ...legacy, ...bad } }), date));
  }
});
