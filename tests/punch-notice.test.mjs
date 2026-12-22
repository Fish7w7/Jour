import assert from "node:assert/strict";
import test from "node:test";
import { punchStep, readPunchNotice } from "../lib/punch-notice.ts";
import { defaultPreferences } from "../lib/schedule.ts";
import { timeAlerts, timePlan } from "../lib/time-alerts.ts";
import { emptyTracker, reminderNames } from "../lib/time-model.ts";
import { quickRecord } from "../lib/time-tracking.ts";

const day = "2026-12-10"; // Thursday at the hospital, 13:00–17:00.
const make = () => ({
  ...structuredClone(defaultPreferences),
  tracking: { ...structuredClone(emptyTracker), config: { ...structuredClone(emptyTracker.config), enabled: true } },
});
const at = (time) => new Date(day + "T" + time + ":00-03:00");

test("o aviso só é aceito no formato gerado pelo Jour", () => {
  assert.deepEqual(readPunchNotice("ponto:2026-12-10:entryOpen"), { date: day, flag: "entryOpen" });
  for (const id of [undefined, null, 1, "", "ponto", "today:2026-12-10", "ponto:2026-13-40:entryOpen", "ponto:2026-12-10:outro",
    "ponto:2026-12-10:toString", "ponto:2026-12-10:entryOpen:x", "https://example.com"])
    assert.equal(readPunchNotice(id), undefined, String(id));
});

test("todo aviso de ponto gerado pode ser reaberto e diz o que fazer", () => {
  const p = make();
  p.tracking.config.rules.flags = Object.keys(reminderNames);
  const alerts = timeAlerts(timePlan(p), day, {});
  for (const alert of alerts) assert.equal(readPunchNotice(alert.id)?.date, day, alert.id);
  const text = (flag) => { const { time, title, body } = alerts.find((a) => a.id.endsWith(":" + flag)); return [time, title, body]; };
  assert.deepEqual(text("entryOpen"), ["12:55", "Hora de registrar a entrada", "Toque para registrar no Jour até 13:05."]);
  assert.deepEqual(text("exitLast"), ["17:04", "Último minuto para registrar a saída", "Toque para registrar no Jour até 17:05."]);
  assert.deepEqual(text("entryBefore"), ["12:50", "Entrada às 13:00", "O registro rápido fica disponível das 12:55 às 13:05."]);
  assert.equal(text("exitDue")[1], "Saída sem registro");
});

test("o painel acompanha o dia, do aviso antecipado à saída", () => {
  const p = make();
  const state = (time) => { const s = punchStep(p, day, time); return [s.state, s.side]; };
  assert.deepEqual(state("12:50"), ["waiting", "entry"]);
  assert.deepEqual(state("12:55"), ["open", "entry"]);
  assert.deepEqual(state("13:06"), ["missed", "entry"]);
  p.tracking = quickRecord(p.tracking, p, "entry", at("13:01"));
  assert.deepEqual(state("13:01"), ["running", "exit"]);
  assert.deepEqual(state("16:55"), ["open", "exit"]);
  assert.deepEqual(state("17:06"), ["missed", "exit"]);
  p.tracking = quickRecord(p.tracking, p, "exit", at("17:02"));
  assert.deepEqual(state("17:02"), ["done", undefined]);
  assert.equal(punchStep(p, "2026-12-11", "13:00").state, "unavailable", "dia de Senac");
});
