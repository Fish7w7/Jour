import assert from "node:assert/strict";
import test from "node:test";
import { journeyLabel } from "../lib/journey-display.ts";
import { status } from "../lib/time-tracking.ts";
import { normalShift } from "../lib/time-model.ts";

const day = { title: "Prática", history: [], shift: normalShift };
const today = "2026-12-03";
const label = (input = {}) => {
  const args = { day, now: "12:00", date: today, today, active: true, ...input };
  return journeyLabel({ ...args, state: status(args.date, args.day, today, args.now, args.startDate) });
};

test("o rótulo distingue o horário previsto da existência de marcações", () => {
  assert.equal(label(), "Antes do início previsto");
  assert.equal(label({ now:"13:05" }), "Aguardando entrada");
  assert.equal(label({ now:"13:06" }), "Sem registro");
  const entry = { ...day, entry:{time:"13:01",source:"Comprovante"} };
  assert.equal(label({ day:entry, now:"15:00" }), "Entrada registrada");
  assert.equal(label({ day:entry, now:"17:06" }), "Incompleto");
  assert.equal(label({ day:{...entry,exit:{time:"17:01",source:"Manual"}},now:"17:06" }), "Jornada completa");
});

test("datas consultadas, dispensa e início do acompanhamento mantêm estados próprios", () => {
  assert.equal(label({ date:"2026-12-04" }), "Jornada futura");
  assert.equal(label({ date:"2026-12-02",startDate:today }), "Anterior ao acompanhamento");
  assert.equal(label({ active:false }), "Registro dispensado");
  assert.equal(label({ day:{...day,occurrence:"Dispensa informada"} }), "Dispensa informada");
});
