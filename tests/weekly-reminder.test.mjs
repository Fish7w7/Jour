import assert from "node:assert/strict";
import test from "node:test";
import { plannedNotifications, pushPlan } from "../lib/notifications.ts";
import { parsePlan } from "../lib/push-input.ts";
import { defaultPreferences } from "../lib/schedule.ts";
import { timeAlerts, timePlan } from "../lib/time-alerts.ts";
import { emptyTracker } from "../lib/time-model.ts";
import { changeDay, journey } from "../lib/time-tracking.ts";

// Week of 7 December 2026: practice on Tuesday, Wednesday and Thursday.
const wed = "2026-12-09", thu = "2026-12-10";
function prefs(weekly, flags = ["weekly"]) {
  const p = structuredClone(defaultPreferences);
  p.tracking = structuredClone(emptyTracker);
  Object.assign(p.tracking.config, { enabled: true, startDate: "2026-12-01" });
  p.tracking.config.rules = { flags, before: 10, review: "18:00", ...(weekly && { weekly }) };
  return p;
}
const alerts = (p, date) => timeAlerts(timePlan(p), date, p.overrides);
const waive = (p, date) => {
  p.tracking = changeDay(p.tracking, date, { ...journey(date, p), occurrence: "Dispensa informada" }, "Dispensa informada", "teste");
};

test("o aviso semanal chega no último dia de prática, com o texto da conferência", () => {
  const p = prefs();
  assert.deepEqual(alerts(p, wed), []);
  const [alert] = alerts(p, thu);
  assert.equal(alert.time, "18:00", "sem opção própria, segue o horário de conferência já configurado");
  assert.equal(alert.body, "Você terminou sua última atividade prática da semana. Confira os comprovantes.");
  assert.equal(alerts(p, thu).length, 1);
});

test("o aviso pode ter horário próprio ou vir depois do fim da jornada", () => {
  assert.equal(alerts(prefs({ time: "19:15" }), thu)[0].time, "19:15");
  assert.equal(alerts(prefs({ after: 30 }), thu)[0].time, "17:30");
  assert.equal(alerts(prefs({ after: 0 }), thu)[0].time, "17:00");
});

test("um aviso antes do fim da jornada não afirma que ela terminou", () => {
  assert.match(alerts(prefs({ time: "12:00" }), thu)[0].body, /^Hoje é seu último dia/);
});

test("com dispensa no último dia, o aviso vai para a prática anterior", () => {
  const p = prefs();
  waive(p, thu);
  assert.deepEqual(alerts(p, thu), []);
  assert.equal(alerts(p, wed).length, 1);
});

test("semana conferida ou aviso desligado não geram notificação", () => {
  const p = prefs();
  p.tracking.reviews["2026-12-07"] = "2026-12-10T21:00:00.000Z";
  assert.deepEqual(alerts(p, thu), []);
  assert.equal(timePlan(prefs(undefined, [])), undefined);
});

test("uma folga lançada no calendário muda o dia do aviso", () => {
  const p = prefs();
  p.overrides = { [thu]: { kind: "day-off" } };
  assert.deepEqual(alerts(p, thu), []);
  assert.equal(alerts(p, wed).length, 1);
});

test("o plano enviado ao servidor leva a opção e as dispensas, e o texto chega na notificação", () => {
  const p = prefs({ after: 45 });
  waive(p, "2026-12-08");
  const plan = pushPlan(p);
  assert.deepEqual(plan.tracking.off, ["2026-12-08"]);
  assert.deepEqual(parsePlan(plan), plan);
  const sent = plannedNotifications(plan, thu).filter(({ message }) => message.id === `ponto:${thu}:weekly`);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].time, "17:45");
  assert.match(sent[0].message.body, /Confira os comprovantes/);
});

test("um plano salvo pela versão anterior continua válido", () => {
  const plan = pushPlan(prefs());
  assert.equal("weekly" in plan.tracking.rules, false);
  assert.equal("off" in plan.tracking, false);
  assert.deepEqual(parsePlan(plan), plan);
});
