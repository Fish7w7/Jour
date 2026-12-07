import assert from "node:assert/strict";
import test from "node:test";
import { defaultPreferences } from "../lib/schedule.ts";
import { emptyTracker, reminderNames, trackerSchema } from "../lib/time-model.ts";
import {
  changeDay,
  issues,
  journey,
  lastPractice,
  locate,
  practical,
  proximity,
  punctual,
  record,
  status,
  stripLocations,
} from "../lib/time-tracking.ts";
import { timePlan, timeAlerts } from "../lib/time-alerts.ts";
import { timeStatistics } from "../lib/time-statistics.ts";
import { parsePlan } from "../lib/push-input.ts";
import { pushPlan } from "../lib/notifications.ts";
import { multipleSlips, clockCandidate, serialCandidate, slipCandidates, compareReading, editReceipt, duplicates, parseSlip, suggestSide, fingerprint } from "../lib/receipts.ts";
import { readBackup, exportBackup } from "../lib/backup.ts";
import { mergeBackup, metadataOnly, readArchive, photoName } from "../lib/time-files.ts";
import { zipSync, strToU8 } from "fflate";

const day = "2026-12-03",
  senac = "2026-12-04";
const make = () => ({
  ...structuredClone(defaultPreferences),
  tracking: {
    ...structuredClone(emptyTracker),
    config: { ...structuredClone(emptyTracker.config), enabled: true },
  },
});
const mark = (time) => ({ time, source: "Manual" });
function write(p, side, time, expected, reason) {
  p.tracking = record(p.tracking, p, day, side, mark(time), expected, reason);
}
test("apenas a atividade oficial efetiva requer ponto, inclusive nas exceções", () => {
  const p = make();
  assert.equal(practical(day, {}), true);
  assert.equal(practical(senac, {}), false);
  assert.equal(practical("2026-12-05", {}), false);
  assert.equal(practical("2028-01-10", { "2028-01-10": { kind: "hospital" } }), false);
  p.overrides = { [day]: { kind: "senac", title: "Hospital" }, [senac]: { kind: "hospital", title: "Aula" } };
  assert.equal(practical(day, p.overrides), false);
  assert.equal(practical(senac, p.overrides), true);
  assert.equal(lastPractice(day, p), senac);
  assert.throws(() => write(p, "entry", "13:00"));
  assert.deepEqual(issues(day, p, "2026-12-06", "18:10"), []);
});
test("minutos de entrada e saída mantêm os dois limites inclusivos", () => {
  const j = journey(day, make());
  for (const [side, times, expected] of [
    [
      "entry",
      ["12:54", "12:55", "13:05", "13:06"],
      ["Entrada antecipada", "Dentro da tolerância", "Dentro da tolerância", "Entrada atrasada"],
    ],
    [
      "exit",
      ["16:54", "16:55", "17:05", "17:06"],
      ["Saída antecipada", "Dentro da tolerância", "Dentro da tolerância", "Saída tardia"],
    ],
  ]) {
    assert.deepEqual(
      times.map((t) => punctual(side, mark(t), j)),
      expected,
    );
  }
  assert.equal(punctual("exit", undefined, j), "Não avaliável");
});
test("pendências surgem depois do limite e nunca atribuem falta", () => {
  const j = journey(day, make());
  assert.deepEqual(status(day, j, day, "13:05").problems, []);
  assert.deepEqual(status(day, j, day, "13:06").problems, ["Entrada pendente"]);
  assert.equal(status(day, j, "2026-12-02", "23:59").label, "Aguardando");
  assert.equal(status(day, j, day, "17:06").label, "Sem registro");
  assert.equal(j.occurrence, undefined);
  assert.equal(status(day, { ...j, exit: mark("17:04") }, day, "17:06").total, undefined);
  assert.equal(
    status(day, { ...j, entry: mark("13:02"), exit: mark("12:59") }, day, "18:30").label,
    "Inconsistente",
  );
  const complete = status(day, { ...j, entry: mark("13:16"), exit: mark("17:14") }, day, "18:30");
  assert.equal(complete.total, 238);
  assert.equal(complete.complete, true);
  assert.deepEqual(status(day, { ...j, occurrence: "Dispensa informada" }, day, "20:00").problems, []);
});
test("previsão congelada, exceção retroativa, correção e concorrência", () => {
  const p = make();
  p.tracking.config.exceptions[day] = { start: "12:30", end: "16:30", early: 2, late: 3 };
  write(p, "exit", "16:35");
  const saved = p.tracking;
  p.tracking.config.exceptions = {};
  p.tracking.config.shift.early = 30;
  assert.equal(journey(day, p).shift.early, 2);
  assert.equal(journey(day, p).shift.end, "16:30");
  assert.throws(() => write(p, "exit", "16:40", undefined));
  write(p, "exit", "16:35", "16:35");
  assert.equal(p.tracking, saved);
  assert.throws(() => write(p, "exit", "16:32", "16:35"));
  p.tracking.reviews["2026-11-30"] = new Date().toISOString();
  write(p, "exit", "16:32", "16:35", "Conferido com comprovante");
  assert.match(journey(day, p).history.at(-1).action, /16:35 → 16:32/);
  assert.deepEqual(p.tracking.reviews, {});
  p.overrides[day] = { kind: "free", title: "Dispensa" };
  assert.deepEqual(issues(day, p, day, "18:00"), ["Programação alterada"]);
});
test("parser de comprovantes sintéticos preserva incerteza e valida datas civis", () => {
  assert.deepEqual(parseSlip("NSR: 0000023\nPIS: XXXXXXXXXXX O2/12/2O26 17:O4"), {
    date: "2026-12-02",
    time: "17:04",
    nsr: "0000023",
  });
  assert.equal(parseSlip("29/02/2028 13:04").date, "2028-02-29");
  assert.equal(parseSlip("29/02/2026 13:04").date, "");
  assert.equal(parseSlip("02/12/2026 24:00").time, "");
  assert.deepEqual(parseSlip("comprovante ilegível"), { date: "", time: "", nsr: "" });
  const j = journey(day, make());
  assert.equal(suggestSide("15:00", j), "");
  assert.equal(suggestSide("17:04", j), "exit");
});
test("duplicidades por conteúdo e contexto, divergência e avisos de comprovantes", () => {
  const p = make();
  write(p, "exit", "17:02");
  const r = {
    id: crypto.randomUUID(),
    date: day,
    time: "17:04",
    nsr: "123",
    hash: "a".repeat(64),
    linked: true,
    side: "exit",
    checked: true,
  };
  assert.equal(duplicates([r], r.hash, senac, "13:00", "456").length, 1);
  assert.equal(duplicates([r], "b", day, "17:04", "123").length, 1);
  assert.equal(duplicates([r], "b", senac, "13:00", "123").length, 0);
  p.tracking.receipts[r.id] = r;
  assert.ok(issues(day, p, day, "18:00").includes("Horários divergentes"));
  r.linked = false;
  assert.ok(issues(day, p, day, "18:00").includes("Comprovante sem associação"));
});
test("percentuais de completude, tempo e regularidade excluem futuro e Senac", () => {
  const p = make();
  write(p, "entry", "12:58");
  write(p, "exit", "17:04");
  const { stats } = timeStatistics(p, day, "2026-12-09", day, "18:00"),
    map = Object.fromEntries(stats);
  assert.equal(map["Práticas decorridas"], 1);
  assert.equal(map["Práticas previstas"], 3);
  assert.equal(map["Tempo registrado"], "4h06min");
  assert.equal(map["Completude · completas / decorridas"], "100% (1/1)");
  assert.match(map["Regularidade · completas na tolerância / decorridas não dispensadas"], /^100%/);
});
test("lembretes dinâmicos, revisão do último dia prático e suspensão após registro", () => {
  const p = make();
  p.tracking.config.rules.flags = Object.keys(reminderNames);
  const alerts = () => timeAlerts(timePlan(p), day, p.overrides);
  assert.deepEqual(
    alerts()
      .slice(0, 8)
      .map((a) => a.time),
    ["12:50", "12:55", "13:04", "13:06", "16:50", "16:55", "17:04", "17:06"],
  );
  assert.deepEqual(timeAlerts(timePlan(p), senac, p.overrides), []);
  assert.ok(alerts().some((a) => a.id.endsWith("weekly")));
  p.tracking.reviews["2026-11-30"] = new Date().toISOString();
  assert.ok(!alerts().some((a) => a.id.endsWith("weekly")));
  write(p, "entry", "13:02");
  assert.ok(!alerts().some((a) => a.id.includes(":entry")));
  assert.doesNotMatch(JSON.stringify(pushPlan(p)), /13:02|Manual/);
  assert.deepEqual(parsePlan(pushPlan(p)), pushPlan(p));
  p.tracking.config.enabled = false;
  assert.equal(timePlan(p), undefined);
  assert.throws(() => write(p, "exit", "17:00"));
  p.tracking.config.enabled = true;
  assert.equal(journey(day, p).entry.time, "13:02");
});
test("localização considera precisão, remoção e falhas de permissão", async () => {
  const work = { lat: 0, lon: 0 },
    pos = { latitude: 0, longitude: 0, accuracy: 20 };
  assert.equal(proximity(work, pos, 150).state, "Dentro da área");
  assert.equal(proximity(work, { ...pos, accuracy: 500 }, 150).state, "Localização imprecisa");
  assert.equal(proximity(work, { ...pos, latitude: 1 }, 150).state, "Fora da área");
  const p = make();
  write(p, "entry", "13:02");
  p.tracking.days[day].entry.location = { state: "Dentro da área", coords: work };
  assert.equal(stripLocations(p.tracking).days[day].entry.location, undefined);
  await assert.rejects(locate(), /indisponível/);
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: (_, fail) => fail({ code: 1 }) },
  });
  try {
    await assert.rejects(locate(), /não concedida/);
  } finally {
    delete navigator.geolocation;
  }
});
test("backup antigo, ZIP v2, integridade fotográfica e mesclagem atômica pré-validada", async () => {
  assert.equal(readBackup(exportBackup(defaultPreferences), day).tracking, undefined);
  const p = make();
  write(p, "exit", "17:04");
  const blob = new Blob(["imagem sintética"]),
    id = crypto.randomUUID(),
    hash = await fingerprint(blob);
  const r = {
    id,
    date: day,
    time: "17:04",
    side: "exit",
    hash,
    mime: "image/png",
    size: blob.size,
    linked: true,
    checked: true,
    photo: true,
    reason: "",
    added: new Date().toISOString(),
  };
  p.tracking.receipts[id] = r;
  assert.equal(trackerSchema.safeParse(p.tracking).success, true);
  assert.equal(metadataOnly(p).tracking.receipts[id].photo, false);
  const manifest = strToU8(exportBackup(p)),
    path = "imagens/" + photoName(r);
  const zipped = (bytes) => new File([zipSync({ "jour.json": manifest, [path]: bytes })], "backup.zip");
  const restored = await readArchive(zipped(new Uint8Array(await blob.arrayBuffer())), day);
  assert.equal(await restored.photos[id].text(), await blob.text());
  await assert.rejects(readArchive(zipped(new Uint8Array(blob.size)), day), /difere/);
  const local = make();
  write(local, "entry", "12:58");
  const merged = mergeBackup(local, p);
  assert.equal(merged.tracking.receipts[id].linked, false);
  assert.equal(trackerSchema.safeParse(merged.tracking).success, true);
  delete p.tracking.days[day];
  assert.throws(() => readBackup(exportBackup(p), day));
});

test("arquivo em dia de Senac ou em data futura continua disponível sem gerar pendências", () => {
  const p = make();
  for (const d of [senac, "2026-12-08"]) {
    const id = crypto.randomUUID();
    p.tracking.receipts[id] = { id, date: d, linked: false, checked: false };
    assert.deepEqual(issues(d, p, day, "18:00"), []);
  }
  const report = timeStatistics(p, senac, senac, day, "18:00");
  assert.equal(Object.fromEntries(report.stats)["Comprovantes conferidos / arquivados"], "— (0/0)");
  assert.equal(report.rows[0].proof.length, 1);
});

test("início do acompanhamento preserva retroativos e exclui dias vazios dos índices", async () => {
  const { migrateTracking } = await import("../lib/storage.ts");
  const p = make(),
    d = "2026-12-02";
  p.tracking = record(p.tracking, p, d, "entry", mark("13:00"));
  const migrated = migrateTracking(p, day);
  assert.equal(migrated.tracking.config.startDate, day);
  assert.ok(migrated.tracking.config.confirmStart);
  assert.equal(migrateTracking(migrated, senac), migrated);
  assert.equal(journey(d, migrated).entry.time, "13:00");
  assert.deepEqual(issues("2026-12-01", migrated, day, "18:00"), []);
  assert.ok(issues(d, migrated, day, "18:00").includes("Saída pendente"));
  const result = timeStatistics(migrated, "2026-12-01", day, day, "18:00");
  assert.equal(result.past.length, 1);
  assert.ok(result.rows.some((r) => r.d === d));
});
test("aceite da diferença vale apenas para os dois horários revisados", () => {
  const p = make();
  write(p, "exit", "17:02");
  const id = crypto.randomUUID();
  p.tracking.receipts[id] = {
    id,
    date: day,
    side: "exit",
    time: "17:04",
    linked: true,
    checked: true,
    resolution: { personal: "17:02", proof: "17:04", choice: "accepted" },
  };
  assert.ok(!issues(day, p, day, "18:00").includes("Horários divergentes"));
  write(p, "exit", "17:03", "17:02", "Correção");
  assert.ok(issues(day, p, day, "18:00").includes("Horários divergentes"));
});

test("térmico fictício separa identificação, horário impresso e leituras conflitantes",()=>{
  const text="CNPJ: 00.000.000/0000-00    N.S.R: 0000I68\nPIS 00000000000 03/12/2026 12:56\nAUTENTICACAO 03/01/2028 12:58";
  assert.deepEqual(parseSlip(text),{date:day,time:"12:56",nsr:"0000168"});
  assert.deepEqual(compareReading("12:56","12:58"),{value:"",conflict:["12:56","12:58"]});
  assert.equal(parseSlip("NSR\nCNPJ 00000000000000").nsr,"");
  assert.equal(parseSlip("NSR 123/456").nsr,"");
  assert.deepEqual(slipCandidates("PIS 000 03/12/2026 12:56\nPIS 000 03/12/2026 12:58").time,["12:56","12:58"]);
});
test("corrigir um comprovante de 1.9.0 preserva foto, leitura original, registros e divergência aceita",()=>{
  const p=make(); write(p,"entry","12:58");
  const id=crypto.randomUUID(), r={id,date:day,time:"12:56",readTime:"12:58",linked:true,side:"entry",checked:true,
    reason:"",hash:"a".repeat(64),size:10,mime:"image/png",photo:true,added:new Date().toISOString(),
    resolution:{personal:"12:58",proof:"12:56",choice:"accepted"}};
  p.tracking.receipts[id]=r;
  p.tracking.reviews["2026-11-30"]=r.added;
  const edit={date:day,time:"12:56",side:"entry",nsr:"0000168"};
  const t=editReceipt(p.tracking,r,edit);
  assert.equal(trackerSchema.safeParse(t).success,true);
  assert.equal(t.receipts[id].resolution.choice,"accepted");
  assert.deepEqual(t.days[day].entry,p.tracking.days[day].entry);
  assert.deepEqual(t.reviews,{});
  assert.ok(!issues(day,{...p,tracking:t},day,"18:00").includes("Horários divergentes"));
  assert.throws(()=>editReceipt(t,r,edit),/mudou/);
  const moved=editReceipt(t,t.receipts[id],{...edit,date:senac,time:"12:55"});
  assert.equal(moved.receipts[id].linked,false);
  assert.equal(moved.receipts[id].hash,r.hash);
  assert.equal(moved.receipts[id].readTime,"12:58");
  assert.equal(moved.receipts[id].corrections.length,2);
  assert.equal(moved.days[day].entry.time,"12:58");
  assert.equal(trackerSchema.safeParse(moved).success,true);
});

test("horário sem separador requer contexto de data e preserva limites civis",()=>{
  assert.equal(parseSlip("PIS: 00000000 29.02.2028 2359").time,"23:59");
  assert.equal(parseSlip("PIS: 00000000 29.02.2027 2359").time,"");
  assert.equal(parseSlip("PIS: 1256").time,"");
  assert.equal(parseSlip("CNPJ: 00000000001256").time,"");
  assert.equal(clockCandidate("IZ;S6"),"12:56");
  assert.equal(clockCandidate("24:00"),"");assert.equal(clockCandidate("00:00"),"00:00");
});
test("NSR fragmentado mantém zeros e não incorpora identificadores vizinhos",()=>{
  assert.equal(parseSlip("CNPJ 00.000.000/0000-00 N.S.R:\n000 5B6").nsr,"000586");
  assert.equal(serialCandidate("000/000"),"");
  assert.equal(parseSlip("NSR 000\n  568").nsr,"000568");
  assert.equal(parseSlip("NSR 000568\n12345678901").nsr,"");
  assert.equal(parseSlip("NSR: EQUIPAMENTO 000056").nsr,"");
  assert.equal(parseSlip("NSR: 000 056 CNPJ: 11111111111111").nsr,"000056");
});
test("separa sinais de dois documentos de horários conflitantes num único papel",()=>{
  assert.equal(multipleSlips("CNPJ: 000\nPIS: 00 03/12/2026 12:56 12:58"),false);
  assert.equal(multipleSlips("COMPROVANTE DE REGISTRO\nCOMPROVANTE DE REGISTRO"),true);
  assert.deepEqual(slipCandidates("PIS: 000 03/12/2026 12:56 12:58").time,["12:56","12:58"]);
});
