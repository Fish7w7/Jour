import assert from "node:assert/strict";
import test from "node:test";
import { associate, itemLabel, itemWarnings, newDraft, nextItem, restoreQueue, withReading } from "../lib/scan-queue.ts";
import { defaultPreferences } from "../lib/schedule.ts";
import { emptyTracker } from "../lib/time-model.ts";
import { record } from "../lib/time-tracking.ts";

const today = "2026-12-10", week = "2026-12-07";
const prefs = (tracker = {}) => ({
  ...structuredClone(defaultPreferences),
  tracking: { ...structuredClone(emptyTracker), config: { ...emptyTracker.config, enabled: true, startDate: "2026-11-30" }, ...tracker },
});
const fields = (date = "", time = "", nsr = "") => ({ date, time, nsr });
const item = (id, draft, extra = {}) => ({ id, hash: id.repeat(8), status: "read", draft: { ...newDraft(), review: true, ...draft }, ...extra });

test("a reading fills the fields, suggests the punch and offers to record a missing mark", () => {
  const draft = withReading(newDraft(), fields("2026-12-10", "17:01"), undefined, prefs(), today);
  assert.deepEqual([draft.date, draft.time, draft.side, draft.decision], ["2026-12-10", "17:01", "exit", "use"]);
  assert.equal(draft.nsr, "", "NSR não lido continua vazio");
  assert.equal(draft.review, true);
});

test("reading again keeps what the person typed", () => {
  const typed = { ...newDraft(), time: "12:59", side: "entry", edited: ["time", "side"] };
  const draft = withReading(typed, fields("2026-12-10", "17:01", "123"), "exit", prefs(), today);
  assert.deepEqual([draft.date, draft.time, draft.side, draft.nsr], ["2026-12-10", "12:59", "entry", "123"]);
});

test("a missing date is never invented, and the type is asked for", () => {
  const draft = withReading(newDraft(), fields("", "17:01"), undefined, prefs(), today);
  assert.deepEqual([draft.date, draft.side, draft.decision], ["", "", "archive"]);
  const warnings = itemWarnings(item("a", draft), [item("a", draft)], prefs(), today, week);
  assert.ok(warnings.includes("sem data"));
  assert.ok(warnings.includes("falta escolher entrada ou saída"));
});

test("a receipt keeps its own date when it belongs to another week", () => {
  const draft = withReading(newDraft(), fields("2026-12-01", "13:00"), undefined, prefs(), today);
  assert.equal(draft.date, "2026-12-01");
  assert.deepEqual(itemWarnings(item("a", draft), [item("a", draft)], prefs(), today, week), ["de outra semana"]);
  assert.deepEqual(itemWarnings(item("a", draft), [item("a", draft)], prefs(), today), []);
});

test("a recorded mark is never replaced by default, and the difference is shown", () => {
  const p = prefs();
  p.tracking = record(p.tracking, p, "2026-12-09", "exit", { time: "17:00", source: "Manual" });
  const draft = withReading(newDraft(), fields("2026-12-09", "17:04"), undefined, p, today);
  assert.equal(draft.decision, "archive");
  assert.deepEqual(itemWarnings(item("a", draft), [item("a", draft)], p, today, week), ["difere do registro (17:00)"]);
});

test("the same photo twice, or two photos of one mark, are pointed out on the later one", () => {
  const draft = { date: "2026-12-09", time: "17:01", side: "exit" };
  const first = item("a", draft), same = item("b", draft, { hash: first.hash }), other = item("c", draft);
  const queue = [first, same, other];
  assert.deepEqual(itemWarnings(first, queue, prefs(), today, week), []);
  assert.deepEqual(itemWarnings(same, queue, prefs(), today, week), ["foto repetida na fila"]);
  assert.deepEqual(itemWarnings(other, queue, prefs(), today, week), ["outra foto da mesma marcação"]);
});

test("a photo already saved is reported as a possible duplicate", () => {
  const p = prefs({ receipts: { x: { id: "x", date: "2026-12-09", time: "17:01", hash: "a".repeat(8), linked: false, checked: true } } });
  const one = item("a", { date: "2026-12-09", time: "17:01", side: "exit" });
  assert.deepEqual(itemWarnings(one, [one], p, today, week), ["possível duplicidade"]);
});

test("changing the date to a day without practice drops an action that needs one", () => {
  const draft = associate({ ...newDraft(), date: "2026-12-11", time: "17:00", decision: "use", edited: ["decision"] }, prefs(), today);
  assert.equal(draft.decision, "archive");
});

test("statuses use the wording of the queue", () => {
  const waiting = item("a", { review: false }, { status: "waiting" });
  assert.equal(itemLabel(waiting, []).text, "Aguardando");
  assert.equal(itemLabel({ ...waiting, status: "reading" }, [], 40).text, "Processando · 40%");
  assert.equal(itemLabel(item("a", {}), []).text, "Pronto para revisão");
  assert.equal(itemLabel(item("a", {}), ["sem data"]).text, "Conferência necessária");
});

test("after saving, an already read photo opens before one still waiting", () => {
  const queue = [item("a", {}, { status: "saved" }), item("b", {}, { status: "waiting" }), item("c", {})];
  assert.equal(nextItem(queue, "a").id, "c");
  assert.equal(nextItem([item("a", {}, { status: "saved" }), item("b", {}, { status: "skipped" })], "a"), undefined);
});

test("a queue restored after closing resumes the interrupted reading and keeps the drafts", () => {
  const stored = [
    { id: "a", hash: "", status: "saved", draft: newDraft() },
    { id: "b", hash: "", status: "reading", draft: { ...newDraft(), nsr: "7", edited: ["nsr"] } },
    { id: "c", hash: "", status: "read", draft: newDraft() },
    { id: "d", hash: "", status: "waiting", draft: newDraft() },
  ];
  const blob = new Blob(["x"]);
  const restored = restoreQueue(stored, { b: blob, c: blob }, { c: { values: {} } });
  assert.deepEqual(restored.map((i) => i.status), ["saved", "waiting", "read", "skipped"]);
  assert.equal(restored[1].draft.nsr, "7");
});
