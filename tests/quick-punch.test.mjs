import assert from "node:assert/strict";
import test from "node:test";
import { defaultPreferences } from "../lib/schedule.ts";
import { emptyTracker } from "../lib/time-model.ts";
import { changeDay, journey, quickPunch, quickRecord, record } from "../lib/time-tracking.ts";
import { todayTracking } from "../lib/today.ts";

const day = "2026-12-10"; // Thursday at the hospital, 13:00–17:00.
const make = (config = {}) => ({
  ...structuredClone(defaultPreferences),
  tracking: {
    ...structuredClone(emptyTracker),
    config: { ...structuredClone(emptyTracker.config), enabled: true, ...config },
  },
});
const at = (time, date = day) => new Date(date + "T" + time + ":00-03:00");
const punch = (p, time) => quickPunch(p, day, day, time);
const offer = (p, time) => {
  const result = punch(p, time);
  return result.state === "open" ? result.side : result.state;
};
const manual = (p, side, time) => {
  p.tracking = record(p.tracking, p, day, side, { time, source: "Manual" }, undefined);
};

test("o registro rápido só abre dentro da tolerância, com os dois limites inclusivos", () => {
  const p = make();
  assert.deepEqual(
    ["12:54", "12:55", "13:00", "13:05", "13:06", "16:54", "16:55", "17:00", "17:03", "17:05", "17:06", "17:20"]
      .map((time) => [time, offer(p, time)]),
    [["12:54", "waiting"], ["12:55", "entry"], ["13:00", "entry"], ["13:05", "entry"], ["13:06", "waiting"],
      ["16:54", "waiting"], ["16:55", "exit"], ["17:00", "exit"], ["17:03", "exit"], ["17:05", "exit"],
      ["17:06", "closed"], ["17:20", "closed"]],
  );
  assert.deepEqual(punch(p, "12:54"), { state: "waiting", side: "entry", from: "12:55", until: "13:05", missed: [] });
  assert.deepEqual(punch(p, "13:06"), { state: "waiting", side: "exit", from: "16:55", until: "17:05", missed: ["entry"] });
  assert.deepEqual(punch(p, "17:06").missed, ["entry", "exit"]);
});

test("entrada esquecida não impede a saída, e a entrada continua pendente", () => {
  const p = make();
  p.tracking = quickRecord(p.tracking, p, "exit", at("16:58"));
  assert.equal(p.tracking.days[day].exit.time, "16:58");
  assert.equal(p.tracking.days[day].exit.source, "Rápido");
  assert.equal(p.tracking.days[day].entry, undefined);
  assert.equal(offer(p, "16:59"), "closed");
  assert.deepEqual(punch(p, "16:59").missed, ["entry"]);
});

test("a gravação confere de novo o horário, o tipo e o que já existe", () => {
  const p = make();
  for (const [side, time] of [["entry", "13:06"], ["entry", "16:58"], ["exit", "13:00"], ["exit", "17:06"], ["entry", "12:54"]])
    assert.throws(() => quickRecord(p.tracking, p, side, at(time)), /não está disponível/);
  p.tracking = quickRecord(p.tracking, p, "entry", at("13:03"));
  assert.equal(p.tracking.days[day].entry.time, "13:03", "o horário do toque, sem arredondar");
  // A second tap, or the same record made on another screen, never overwrites.
  assert.throws(() => quickRecord(p.tracking, p, "entry", at("13:04")));
  assert.equal(p.tracking.days[day].entry.time, "13:03");
});

test("com os dois registros não há nada a oferecer", () => {
  const p = make();
  manual(p, "entry", "12:40");
  manual(p, "exit", "17:30");
  assert.equal(punch(p, "13:00").state, "done");
  assert.equal(punch(p, "17:00").state, "done");
});

test("registro manual continua livre fora da tolerância", () => {
  const p = make();
  manual(p, "entry", "14:20");
  assert.equal(journey(day, p).entry.time, "14:20");
});

test("tolerância zero, horário personalizado e exceção do dia", () => {
  const zero = make({ shift: { start: "13:00", end: "17:00", early: 0, late: 0 } });
  assert.deepEqual(["12:59", "13:00", "13:01", "17:00", "17:01"].map((t) => offer(zero, t)),
    ["waiting", "entry", "waiting", "exit", "closed"]);

  const custom = make({ shift: { start: "08:30", end: "12:15", early: 10, late: 20 } });
  assert.deepEqual(["08:19", "08:20", "08:40", "08:41", "11:55", "12:35", "12:36"].map((t) => offer(custom, t)),
    ["waiting", "entry", "entry", "waiting", "exit", "exit", "closed"]);

  const exception = make({ exceptions: { [day]: { start: "14:00", end: "18:00", early: 5, late: 5 } } });
  assert.equal(offer(exception, "13:00"), "waiting");
  assert.equal(offer(exception, "14:00"), "entry");

  const moved = make();
  moved.overrides = { [day]: { kind: "hospital", title: "Plantão", startTime: "09:00", endTime: "13:00" } };
  assert.equal(offer(moved, "09:05"), "entry");
  assert.equal(offer(moved, "13:00"), "exit");
});

test("dispensa, dia sem prática, outra data, ponto desligado e antes do acompanhamento ficam sem registro rápido", () => {
  for (const occurrence of ["Dispensa informada", "Falta informada", "Falta justificada"]) {
    const p = make();
    p.tracking = changeDay(p.tracking, day, { ...journey(day, p), occurrence }, "Ocorrência");
    assert.equal(punch(p, "13:00").state, "unavailable", occurrence);
    assert.throws(() => quickRecord(p.tracking, p, "entry", at("13:00")));
  }
  const p = make();
  assert.equal(quickPunch(p, "2026-12-11", "2026-12-11", "13:00").state, "unavailable", "Senac");
  assert.equal(quickPunch(p, day, "2026-12-11", "13:00").state, "unavailable", "data passada");
  assert.equal(quickPunch(p, "2026-12-15", day, "13:00").state, "unavailable", "data futura");
  assert.throws(() => quickRecord(p.tracking, p, "entry", at("13:00", "2026-12-11")));
  assert.equal(punch(make({ enabled: false }), "13:00").state, "unavailable");
  assert.equal(punch(make({ startDate: "2026-12-14" }), "13:00").state, "unavailable");
});

test("o relógio usado é o de São Paulo", () => {
  const p = make();
  p.tracking = quickRecord(p.tracking, p, "entry", new Date("2026-12-10T16:00:00Z"));
  assert.equal(p.tracking.days[day].entry.time, "13:00");
});

test("a aba Hoje segue a mesma regra", () => {
  const p = make();
  const card = (time) => todayTracking(p, day, day, time);
  assert.deepEqual([card("12:55").action, card("12:55").target], ["Registrar entrada", "quick"]);
  assert.deepEqual([card("14:00").action, card("14:00").target], ["Consultar jornada", "journey"]);
  assert.deepEqual([card("16:55").action, card("16:55").target], ["Registrar saída", "quick"]);
  assert.deepEqual([card("17:20").action, card("17:20").target], ["Resolver pendência", "manual-entry"]);
});
