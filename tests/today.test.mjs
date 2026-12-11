import assert from "node:assert/strict";
import test from "node:test";
import { calendarLookup, simultaneous } from "../lib/calendar.ts";
import { saoPauloToday } from "../lib/dates.ts";
import { agendaDay, defaultPreferences, schedule, upcomingDates } from "../lib/schedule.ts";
import { emptyTracker } from "../lib/time-model.ts";
import { timeNow } from "../lib/time-tracking.ts";
import { activityMoment, birthdayOccurrences, contractStatus, dateSearch, nextRoutine, relativeDay, routineHours, routineKind, todayTracking } from "../lib/today.ts";

const day = "2026-12-03";
const fixture = () => ({ ...structuredClone(defaultPreferences), tracking: {
  ...structuredClone(emptyTracker), config: { ...emptyTracker.config, enabled: true, startDate: "2026-12-01" },
} });

test("programação prevista distingue início, atividade e término em São Paulo", () => {
  const entry = agendaDay(day, {});
  assert.equal(activityMoment(entry, day, "12:35").label, "Começa em 25 min");
  assert.equal(activityMoment(entry, day, "13:00").state, "current");
  assert.equal(activityMoment(entry, day, "17:00").state, "after");
  assert.equal(activityMoment(entry, "2026-12-04", "12:35"), undefined);
  assert.equal(activityMoment(entry, "2026-12-02", "12:35"), undefined);
  assert.equal(routineKind(agendaDay("2026-12-04", {})), "Senac");
  assert.equal(routineKind(agendaDay("2026-12-05", {})), "Folga");
  assert.equal(routineKind(agendaDay("2026-11-02", {})), "Feriado");
  assert.equal(routineKind(agendaDay("2028-01-12", {})), "Sem programação oficial");
});

test("ponto usa horários efetivos, tolerância, revisão e comprovantes sem foto", () => {
  const p = fixture();
  const proofId = "4d2334f5-a1fe-4355-95c9-87fa5abaf1e2";
  assert.equal(todayTracking(p, day, day, "12:00").action, "Consultar jornada");
  assert.equal(todayTracking(p, day, day, "12:55").action, "Registrar entrada");
  assert.equal(todayTracking(p, day, day, "13:05").problems.includes("Entrada pendente"), false);
  assert.equal(todayTracking(p, day, day, "13:06").problems.includes("Entrada pendente"), true);
  const entry = { time: "13:01", source: "Comprovante" };
  p.tracking.days[day] = { title: "Prática", shift: { start: "13:00", end: "17:15", early: 5, late: 10 }, history: [], entry };
  p.tracking.receipts[proofId] = { id: proofId, date: day, side: "entry", time: "13:01", linked: true, checked: true, photo: false, absence: "data-only" };
  const current = todayTracking(p, day, day, "15:00");
  assert.equal(current.action, "Consultar jornada");
  assert.equal(todayTracking(p, day, day, "17:05").action, "Registrar saída");
  assert.equal(current.remaining, 135);
  assert.equal(current.j.entry.time, "13:01");
  assert.equal(todayTracking(p, day, day, "17:26").problems.includes("Saída pendente"), true);
  assert.equal(todayTracking(p, day, "2026-12-04", "12:00").target, "manual-exit");
  p.tracking.days[day].exit = { time: "17:00", source: "Manual" };
  assert.equal(todayTracking(p, day, day, "17:03").s.total, 239);
  assert.equal(todayTracking(p, day, day, "17:03").label, "Jornada completa");
  p.tracking.days[day].checked = day + "T21:00:00Z";
  assert.equal(todayTracking(p, day, day, "17:03").target, "journey");
});

test("ponto respeita atividade efetiva, início e preferências", () => {
  const p = fixture();
  assert.equal(todayTracking(p, "2026-12-04", day, "12:00"), undefined);
  assert.equal(todayTracking(p, "2026-11-27", day, "12:00"), undefined);
  assert.equal(todayTracking(p, "2026-12-08", day, "12:00").label, "Jornada prevista");
  p.overrides[day] = { kind: "free", title: "Folga combinada" };
  assert.equal(todayTracking(p, day, day, "12:00"), undefined);
  delete p.overrides[day];
  p.tracking.config.today = false;
  assert.equal(todayTracking(p, day, day, "12:00"), undefined);
  p.tracking.config.today = true;
  p.tracking.config.enabled = false;
  assert.equal(todayTracking(p, day, day, "12:00"), undefined);
});

test("programação usa simultaneidade e antecipa compromisso pessoal real", () => {
  const p = fixture();
  p.personalEvents = [
    { id: "visit", date: day, type: "appointment", title: "Visita", startTime: "12:00", endTime: "14:10" },
    { id: "note", date: day, type: "note", title: "Levar caderno" },
    { id: "reminder", date: day, type: "reminder", title: "Ligar", startTime: "13:30" },
    { id: "all-day", date: "2026-12-05", type: "appointment", title: "Oficina" },
  ];
  const lookup = calendarLookup(p), rows = lookup(day);
  assert.equal(routineHours(rows[0]), "Sem horário");
  assert.equal(routineHours(lookup("2026-12-05").find(item => item.source === "personal")), "Dia inteiro");
  assert.deepEqual([...simultaneous(rows)].sort(), ["personal:reminder","personal:visit","schedule:" + day]);
  assert.equal(nextRoutine(day, "11:59", p, lookup).sourceId, "visit");
  assert.equal(nextRoutine(day, "13:01", p, lookup).sourceId, "reminder");
  assert.equal(nextRoutine(day, "13:30", p, lookup).date, "2026-12-04");
  assert.equal(nextRoutine("2026-12-04", undefined, p, lookup).sourceId, "all-day");
});

test("próximo compromisso ignora a atividade do cartão sem descartar itens distintos com o mesmo título", () => {
  const p = fixture(), title = agendaDay(day, {}).event.title;
  p.personalEvents = [{ id: "twin", date: day, type: "appointment", title, startTime: "13:00", endTime: "17:00" }];
  const lookup = calendarLookup(p);
  // The day card stands for the schedule entry only; the simultaneous personal twin is still eligible.
  assert.equal(nextRoutine(day, "08:00", p, lookup).id, "personal:twin");
  assert.ok(nextRoutine(day, "13:00", p, lookup).date > day);
  p.personalEvents.push({ id: "evening", date: day, type: "reminder", title: "Ligar", startTime: "18:30" },
    { id: "tomorrow", date: "2026-12-04", type: "appointment", title, startTime: "07:00" });
  assert.equal(nextRoutine(day, "15:00", p, calendarLookup(p)).sourceId, "evening");
  assert.equal(nextRoutine(day, "18:30", p, calendarLookup(p)).sourceId, "tomorrow");
});

test("próximo compromisso fica vazio quando não há nada adiante e ignora anotações", () => {
  const p = fixture();
  p.personalEvents = [{ id: "note", date: "2030-01-02", type: "note", title: "Só anotação" }];
  assert.equal(nextRoutine("2030-01-01", "08:00", p, calendarLookup(p)), undefined);
});

test("datas, aniversários e contrato mantêm as ocorrências nas viradas", () => {
  const before = new Date("2027-01-01T02:59:59Z"), after = new Date("2027-01-01T03:00:00Z");
  assert.deepEqual([saoPauloToday(before), timeNow(before), saoPauloToday(after), timeNow(after)],
    ["2026-12-31","23:59","2027-01-01","00:00"]);
  const birthdays = [{ id:"a", name:"Ágata", day:1, month:1, year:2001 }, { id:"b", name:"Bia", day:29, month:2 }];
  const items = birthdayOccurrences(birthdays, "2026-12-31");
  assert.deepEqual(items.map(({date,age}) => [date,age]), [["2027-01-01",26],["2027-02-28",undefined]]);
  assert.equal(dateSearch("ÁGATA"), "agata");
  assert.equal(upcomingDates("2026-12-31").find(item => item.title === "Ano Novo").date, "2027-01-01");
  assert.equal(relativeDay("2026-12-31", "2027-01-01"), "Amanhã");
  assert.equal(contractStatus("2026-09-01").label, "Ainda não iniciado");
  assert.equal(contractStatus(day).label, "Em vigência");
  assert.equal(contractStatus(schedule.contract.end).label, "Último dia");
  assert.deepEqual([contractStatus("2028-01-01").label,contractStatus("2028-01-01").days,contractStatus("2028-01-01").elapsed],
    ["Encerrado",0,100]);
});
