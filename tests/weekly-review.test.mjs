import assert from "node:assert/strict";
import test from "node:test";
import { defaultPreferences } from "../lib/schedule.ts";
import { emptyTracker, trackerSchema } from "../lib/time-model.ts";
import { changeDay, journey, record, reopenedAction } from "../lib/time-tracking.ts";
import { mergeBackup } from "../lib/time-files.ts";
import {
  applyEntries, checkDay, confirmWeek, planEntries, reviewPrompt, weekReview, weekSignature,
} from "../lib/weekly-review.ts";

// Week of 7 December 2026: Senac on Monday and Friday, hospital Tuesday to Thursday.
const [mon, tue, wed, thu, fri, sat] = ["07", "08", "09", "10", "11", "12"].map((d) => "2026-12-" + d);
const make = () => ({
  ...structuredClone(defaultPreferences),
  tracking: {
    ...structuredClone(emptyTracker),
    config: { ...structuredClone(emptyTracker.config), enabled: true },
  },
});
const view = (p, date = thu, today = sat, now = "10:00") => weekReview(p, date, today, now);
const row = (entry = "", exit = "", note = "") => ({ entry, exit, note });
function launch(p, values, reason, today = sat, now = "10:00") {
  const plan = planEntries(p, values, today, now);
  assert.deepEqual(plan.errors, {});
  p.tracking = applyEntries(p.tracking, p, plan, reason);
  return plan;
}
const fill = (p) => launch(p, { [tue]: row("12:58", "17:02"), [wed]: row("13:01", "17:00"), [thu]: row("12:59", "17:01") });
const confirm = (p, today = sat) => {
  p.tracking = confirmWeek(p.tracking, p, thu, today, "10:00", weekSignature(view(p, thu, today)));
};
const proof = (date, side, time, extra = {}) => ({
  id: crypto.randomUUID(), date, side, time, hash: crypto.randomUUID().replaceAll("-", "").repeat(2),
  mime: "image/jpeg", size: 0, linked: true, photo: false, absence: "data-only", checked: true, reason: "",
  added: new Date().toISOString(), ...extra,
});

test("a última prática vem do calendário efetivo", () => {
  const p = make();
  assert.equal(view(p).lastPractice, thu, "Senac na sexta");
  assert.equal(view(p, "2026-12-16").lastPractice, "2026-12-18", "terça a sexta no hospital");
  assert.equal(view(p, "2026-12-16").journeys, 4);
  assert.equal(view(p, "2026-12-23").lastPractice, "2026-12-24", "feriado na sexta");

  p.overrides = {
    "2026-12-16": { kind: "senac", title: "Aula" },
    "2026-12-17": { kind: "holiday", title: "Feriado local" },
    "2026-12-18": { kind: "free", title: "Livre" },
  };
  assert.equal(view(p, "2026-12-16").lastPractice, "2026-12-15", "semana encerrada na terça");
  assert.equal(view(p, "2026-12-16").journeys, 1);

  p.overrides = { [fri]: { kind: "hospital", title: "Reposição" } };
  assert.equal(view(p).lastPractice, fri, "um dia acrescentado passa a ser o último");
});

test("com cinco dias de prática, todos contam", () => {
  const p = make();
  p.overrides = { [mon]: { kind: "hospital", title: "Hospital" }, [fri]: { kind: "hospital", title: "Hospital" } };
  assert.equal(view(p).journeys, 5);
  assert.equal(view(p).lastPractice, fri);
});

test("dispensa muda a última prática exigida, sem mudar a programada", () => {
  const p = make();
  p.tracking = changeDay(p.tracking, thu, { ...journey(thu, p), occurrence: "Dispensa informada" }, "Ocorrência");
  const week = view(p);
  assert.equal(week.lastPractice, wed);
  assert.equal(week.lastScheduled, thu);
  assert.equal(week.journeys, 2);
  assert.equal(week.missing, 4, "o dia dispensado não vira pendência");
});

test("semana sem prática não pede conferência", () => {
  const p = make();
  p.overrides = Object.fromEntries([tue, wed, thu].map((d) => [d, { kind: "free", title: "Recesso" }]));
  const week = view(p);
  assert.equal(week.state, "empty");
  assert.equal(week.lastPractice, undefined);
  assert.equal(week.canConfirm, false);
  assert.equal(reviewPrompt(p, sat, "10:00"), undefined);
});

test("semanas que atravessam meses e anos", () => {
  const p = make();
  const months = view(p, "2026-12-02", "2027-01-20");
  assert.deepEqual([months.start, months.end, months.lastPractice], ["2026-11-30", "2026-12-06", "2026-12-03"]);
  const years = view(p, "2027-01-02", "2027-01-20");
  assert.deepEqual([years.start, years.end, years.journeys, years.lastPractice], ["2026-12-28", "2027-01-03", 4, "2026-12-31"]);
});

test("um dia vazio continua pendente mesmo com os outros conferidos", () => {
  const p = make();
  launch(p, { [tue]: row("12:58", "17:02") });
  p.tracking = checkDay(p.tracking, tue, p.tracking.days[tue]);
  const week = view(p);
  assert.deepEqual([week.journeys, week.complete, week.reviewedDays, week.recorded, week.checked, week.missing], [3, 1, 1, 2, 2, 4]);
  assert.equal(week.state, "pending");
  assert.equal(week.canConfirm, false);
  assert.throws(() => confirm(p), /pendências/);
});

test("estados: não iniciada, em andamento, pronta e conferida", () => {
  const p = make();
  assert.equal(view(p, thu, mon).state, "not-started");
  launch(p, { [tue]: row("12:58", "17:02") }, "", wed, "09:00");
  assert.equal(view(p, thu, wed, "09:00").state, "in-progress");
  fill(p);
  assert.equal(view(p).state, "ready");
  assert.equal(view(p).total, 244 + 239 + 242);
  confirm(p);
  const week = view(p);
  assert.equal(week.state, "reviewed");
  assert.deepEqual([week.checked, week.recorded], [6, 6]);
  assert.ok(p.tracking.reviews[mon]);
  assert.ok(trackerSchema.safeParse(p.tracking).success);
});

test("alterar depois de conferir reabre só o que mudou e guarda a conferência anterior", () => {
  const p = make();
  fill(p);
  confirm(p);
  launch(p, { [wed]: row("13:07") }, "Horário do comprovante");
  const week = view(p);
  assert.equal(week.state, "reopened");
  assert.equal(p.tracking.reviews[mon], undefined);
  assert.equal(p.tracking.days[wed].entry.checked, undefined, "a marcação alterada volta a conferir");
  assert.ok(p.tracking.days[wed].exit.checked, "a outra continua conferida");
  assert.ok(p.tracking.days[tue].checked);
  assert.ok(p.tracking.days[wed].history.some((h) => h.action === reopenedAction && h.reason.startsWith("Semana conferida em")));
  assert.equal(week.canConfirm, true);
  confirm(p);
  assert.equal(view(p).state, "reviewed");
});

test("mesclar um backup reabre a semana e guarda que ela já tinha sido conferida", () => {
  const p = make();
  fill(p);
  confirm(p);
  const confirmedAt = p.tracking.reviews[mon];
  const notes = (q) => Object.values(q.tracking.days).flatMap((d) => d.history).filter((h) => h.action === reopenedAction);

  const same = mergeBackup(p, structuredClone(p));
  assert.equal(same.tracking.reviews[mon], confirmedAt, "um backup igual não reabre nada");
  assert.equal(notes(same).length, 0);

  const conflicting = structuredClone(p);
  conflicting.tracking.days[tue].entry.time = "12:40";
  conflicting.tracking.days[wed].entry.time = "12:41";

  const extraReceipt = structuredClone(p);
  const receipt = proof(tue, "entry", "12:58", { linked: false });
  extraReceipt.tracking.receipts[receipt.id] = receipt;

  const unreviewed = make();
  fill(unreviewed);
  unreviewed.tracking.days = { [wed]: unreviewed.tracking.days[wed] };
  const local = structuredClone(p);
  delete local.tracking.days[tue];

  for (const [name, current, incoming] of [
    ["horário diferente", p, conflicting],
    ["comprovante novo", p, extraReceipt],
    ["dia que só o backup tinha", local, unreviewed],
  ]) {
    const merged = mergeBackup(current, incoming);
    assert.equal(merged.tracking.reviews[mon], undefined, name);
    assert.equal(notes(merged).length, 1, name + ": uma anotação só");
    assert.match(notes(merged)[0].reason, /^Semana conferida em /, name);
    assert.equal(view(merged).state, "reopened", name);
    assert.equal(trackerSchema.safeParse(merged.tracking).success, true, name);
  }
  assert.equal(mergeBackup(p, conflicting).tracking.days[tue].entry.time, "12:58", "o registro do aparelho prevalece");
  assert.equal(p.tracking.reviews[mon], confirmedAt, "a mesclagem não altera a origem");
});

test("uma prática acrescentada pelo calendário reabre a semana conferida", () => {
  const p = make();
  fill(p);
  confirm(p);
  p.overrides = { [fri]: { kind: "hospital", title: "Reposição" } };
  const week = view(p);
  assert.equal(week.state, "reopened");
  assert.equal(week.missing, 2);
  assert.equal(week.canConfirm, false);
});

test("um dia que deixa de ser prática mantém os registros", () => {
  const p = make();
  fill(p);
  p.overrides = { [wed]: { kind: "senac", title: "Aula" } };
  const week = view(p);
  assert.equal(week.journeys, 2);
  assert.equal(week.days.find((d) => d.date === wed).day.entry.time, "13:01");
  assert.equal(week.recorded, 6);
});

test("divergência com o comprovante impede a conclusão; ausência de foto, não", () => {
  const p = make();
  fill(p);
  const same = proof(tue, "entry", "12:58");
  p.tracking.receipts[same.id] = same;
  assert.equal(view(p).canConfirm, true);
  const other = proof(wed, "entry", "13:20");
  p.tracking.receipts[other.id] = other;
  const week = view(p);
  assert.equal(week.state, "pending");
  assert.deepEqual(week.conflicts, [{ date: wed, problem: "Horários divergentes" }]);
  assert.throws(() => confirm(p));
});

test("a confirmação não vale se a semana mudou depois do resumo", () => {
  const p = make();
  fill(p);
  const seen = weekSignature(view(p));
  launch(p, { [thu]: row("", "17:30") }, "Correção");
  assert.throws(() => confirmWeek(p.tracking, p, thu, sat, "10:00", seen), /mudou/);
});

test("a sugestão aparece quando a última prática da semana termina", () => {
  const p = make();
  assert.equal(reviewPrompt(p, wed, "18:00"), undefined, "ainda há prática na quinta");
  assert.equal(reviewPrompt(p, thu, "16:59"), undefined);
  const prompt = reviewPrompt(p, thu, "17:00");
  assert.deepEqual([prompt.isToday, prompt.last, prompt.open], [true, thu, 3]);
  assert.equal(reviewPrompt(p, sat, "09:00").isToday, false);
  fill(p);
  assert.equal(reviewPrompt(p, sat, "09:00").open, 0, "falta só confirmar");
  confirm(p);
  assert.equal(reviewPrompt(p, sat, "09:00"), undefined);
});

test("lançamento em lote: vários dias, só entrada, só saída e horários fora da tolerância", () => {
  const p = make();
  const plan = launch(p, { [tue]: row("14:10", ""), [wed]: row("", "15:30"), [thu]: row("12:59", "17:01"), [fri]: row() });
  assert.deepEqual(plan.changes.map((c) => [c.date, c.side, c.after, c.classification]), [
    [tue, "entry", "14:10", "Entrada atrasada"],
    [wed, "exit", "15:30", "Saída antecipada"],
    [thu, "entry", "12:59", "Dentro da tolerância"],
    [thu, "exit", "17:01", "Dentro da tolerância"],
  ]);
  assert.equal(p.tracking.days[tue].entry.time, "14:10");
  assert.equal(p.tracking.days[tue].exit, undefined, "o campo vazio continua vazio");
  assert.equal(p.tracking.days[wed].entry, undefined);
  assert.equal(p.tracking.days[tue].entry.source, "Manual");
  assert.match(p.tracking.days[tue].history.at(-1).action, /Entrada · 14:10 · Manual/);
  assert.ok(Date.parse(p.tracking.days[tue].history.at(-1).at) > 0);
});

test("lançamento em lote: correção pede motivo e preserva o histórico", () => {
  const p = make();
  launch(p, { [tue]: row("12:58", "17:02") });
  const plan = planEntries(p, { [tue]: row("13:02", "17:02") }, sat, "10:00");
  assert.deepEqual(plan.corrections.map((c) => [c.before, c.after]), [["12:58", "13:02"]]);
  assert.throws(() => applyEntries(p.tracking, p, plan), /motivo/);
  p.tracking = applyEntries(p.tracking, p, plan, "Conferido no papel");
  assert.equal(p.tracking.days[tue].history.length, 3);
  assert.equal(p.tracking.days[tue].history.at(-1).reason, "Conferido no papel");
});

test("lançamento em lote: dados inválidos não são gravados", () => {
  const p = make();
  p.tracking = changeDay(p.tracking, wed, { ...journey(wed, p), occurrence: "Dispensa informada" }, "Ocorrência");
  const plan = planEntries(p, {
    [mon]: row("13:00"),
    [tue]: row("17:00", "13:00"),
    [wed]: row("13:00"),
    [thu]: row("13:00", "17:00"),
    "2026-12-15": row("13:00"),
  }, thu, "14:00");
  assert.deepEqual(Object.keys(plan.errors).sort(), [mon, tue, wed, thu, "2026-12-15"]);
  assert.match(plan.errors[thu], /ainda não chegou/);
  assert.equal(plan.changes.length, 0);
  assert.match(planEntries(p, { [tue]: row("25:00") }, sat, "10:00").errors[tue], /inválido/);
});

test("lançamento em lote: uma mudança simultânea cancela o lote inteiro", () => {
  const p = make();
  const plan = planEntries(p, { [tue]: row("12:58"), [wed]: row("13:01") }, sat, "10:00");
  p.tracking = record(p.tracking, p, wed, "entry", { time: "12:50", source: "Comprovante" }, undefined);
  assert.throws(() => applyEntries(p.tracking, p, plan), /mudou/);
  assert.equal(p.tracking.days[tue], undefined);
});

test("observação do dia é salva e entra no histórico", () => {
  const p = make();
  launch(p, { [tue]: row("", "", "Relógio com defeito") });
  assert.equal(p.tracking.days[tue].note, "Relógio com defeito");
  assert.equal(p.tracking.days[tue].history.at(-1).action, "Observação da jornada");
});
