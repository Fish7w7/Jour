import assert from "node:assert/strict";
import test from "node:test";
import { divergences, journeyLabel } from "../lib/journey-display.ts";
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

const proof = { id:"a", date:today, side:"entry", time:"13:02", linked:true, checked:true };
const recorded = { ...day, entry:{time:"13:09",source:"Manual"} };

test("a divergência mostra os dois horários, a origem e a tolerância de cada um", () => {
  assert.deepEqual(divergences([proof], recorded), [{ id:"a", side:"entry", time:"13:02", mark:recorded.entry, gap:7,
    markStatus:"Entrada atrasada", timeStatus:"Dentro da tolerância" }]);
  assert.equal(recorded.entry.time, "13:09");
  assert.equal(proof.time, "13:02");
});

test("comprovante igual, sem vínculo ou com diferença já aceita não pede conferência", () => {
  assert.deepEqual(divergences([{ ...proof, time:"13:09" }], recorded), []);
  assert.deepEqual(divergences([{ ...proof, linked:false }], recorded), []);
  assert.deepEqual(divergences([{ ...proof, time:undefined }], recorded), []);
  const resolution = { choice:"accepted", personal:"13:09", proof:"13:02" };
  assert.deepEqual(divergences([{ ...proof, resolution }], recorded), []);
  assert.equal(divergences([{ ...proof, resolution }], { ...recorded, entry:{time:"13:10",source:"Manual"} }).length, 1);
});

test("comprovante vinculado sem registro pessoal não inventa horário nem diferença", () => {
  const [found] = divergences([proof], day);
  assert.equal(found.mark, undefined);
  assert.equal(found.gap, undefined);
  assert.equal(day.entry, undefined);
});
