import assert from "node:assert/strict";
import test from "node:test";
import { zipSync, strToU8 } from "fflate";
import { emptyTracker, trackerSchema } from "../lib/time-model.ts";
import { defaultPreferences } from "../lib/schedule.ts";
import { attachPhoto, currentImage, photoLabel, removePhotos, retentionFor, storageChoice } from "../lib/receipt-storage.ts";
import { duplicates, editReceipt, fingerprint } from "../lib/receipts.ts";
import { metadataOnly, canRecover, mergeBackup, photoName, readArchive } from "../lib/time-files.ts";
import { exportBackup, readBackup } from "../lib/backup.ts";
import { timeStatistics } from "../lib/time-statistics.ts";

const date = "2026-12-03", at = date + "T20:00:00.000Z";
const id = crypto.randomUUID(), hash = "0".repeat(64);
const receipt = { id, date, time: "12:59", side: "entry", nsr: "00017", reason: "Exemplo fictício",
  readTime: "12:58", readDate: date, readNsr: "00017", corrections: [{ at, reason: "Revisão anterior" }],
  linked: true, checked: true, added: at, hash, size: 3, mime: "image/png", photo: true,
  resolution: { personal: "13:01", proof: "12:59", choice: "accepted" } };
const tracking = { ...emptyTracker, receipts: { [id]: receipt }, reviews: { "2026-11-30": at },
  days: { [date]: { shift: emptyTracker.config.shift, title: "Exemplo", checked: at,
    entry: { time: "13:01", source: "Manual", checked: at }, exit: { time: "17:00", source: "Rápido" },
    note: "Observação fictícia", attachment: id, history: [{ at, action: "Conferência", reason: "" }] } } };
const preferences = { ...defaultPreferences, tracking };
const original = structuredClone(tracking);

test("política legada mantém fotos e a preferência de backup é independente", () => {
  assert.equal(retentionFor(readBackup(exportBackup(preferences), date).tracking.config), "photo");
  const configured = { ...tracking, config: { ...tracking.config, retention: "ask", images: false } };
  assert.deepEqual(configured.receipts, original.receipts);
  assert.deepEqual([true, false].map(storageChoice), [{ photo: true }, { photo: false, absence: "data-only" }]);
  assert.equal(trackerSchema.parse(configured).config.retention, "ask");
});

test("remoção preserva campos confirmados, histórico, registros, conferências e estatísticas", () => {
  const removed = removePhotos(tracking, [receipt], "individual");
  const { photo, absence, storageHistory, ...data } = removed.receipts[id];
  assert.deepEqual({ ...data, photo: true }, receipt);
  assert.equal(photo, false); assert.equal(absence, "removed");
  assert.equal(storageHistory.length, 1); assert.equal(storageHistory[0].hash, hash);
  assert.equal(removed.days, tracking.days); assert.equal(removed.reviews, tracking.reviews);
  const stats = t => timeStatistics({ ...preferences, tracking: t }, date, date, date, "18:00").stats;
  assert.deepEqual(stats(removed), stats(tracking));
  assert.deepEqual(removePhotos(removed, [receipt], "individual"), removed);
  assert.deepEqual(tracking, original);
});

test("seleção rejeita imagem substituída, data editada e exclusão concorrente sem mutação parcial", () => {
  const second = { ...receipt, id: crypto.randomUUID() };
  for (const changed of [undefined, { ...second, reason: "Editado em outra aba" },
    attachPhoto(second, { hash, size: 3, mime: "image/png" })]) {
    const t = { ...tracking, receipts: { [id]: receipt, ...(changed && { [second.id]: changed }) } };
    assert.throws(() => removePhotos(t, [receipt, second], "batch"), /mudou/);
    assert.equal(t.receipts[id].photo, true);
  }
  const changed = { ...tracking, config: { ...tracking.config, images: true } };
  assert.equal(removePhotos(changed, [receipt], "batch").config.images, true);
});

test("JSON distingue ausência legada, omissão, falha, remoção e salvamento sem foto", () => {
  for (const [r, state] of [[receipt, "omitted"], [{ ...receipt, photo: false }, undefined],
    [{ ...receipt, ...storageChoice(false) }, "data-only"], [removePhotos(tracking, [receipt], "batch").receipts[id], "removed"],
    [{ ...receipt, photo: false, absence: "unavailable" }, "unavailable"]]) {
    const json = exportBackup(metadataOnly({ ...preferences, tracking: { ...tracking, receipts: { [id]: r } } }));
    const result = readBackup(json, date).tracking.receipts[id];
    assert.equal(result.photo, false); assert.equal(result.absence, state); assert.equal(result.hash, hash);
    assert.deepEqual(result.storageHistory, r.storageHistory);
  }
  assert.equal(metadataOnly(preferences, {}).tracking.receipts[id].absence, "unavailable");
  assert.equal(photoLabel(receipt, false), "Fotografia indisponível");
  assert.equal(photoLabel({ ...receipt, photo: false }, false), "Sem fotografia");
});

test("mesclagem conserva decisões de retenção e recupera ausências compatíveis", () => {
  const incoming = preferences;
  for (const [absence, recover] of [["removed", false], ["data-only", false], ["omitted", true], ["unavailable", true], [undefined, true]]) {
    const local = { ...receipt, photo: false, absence };
    const result = mergeBackup({ ...preferences, tracking: { ...tracking, receipts: { [id]: local } } }, incoming);
    assert.equal(result.tracking.receipts[id].photo, recover);
    assert.equal(canRecover(local, receipt), recover);
  }
  assert.equal(canRecover(receipt, receipt, true), true);
  assert.equal(canRecover({ ...receipt, photo: false }, { ...receipt, hash: "a".repeat(64) }), false);
});

test("reanexação mantém a evidência inicial, o histórico e a deduplicação das duas imagens", () => {
  const removed = removePhotos(tracking, [receipt], "individual").receipts[id];
  const image = { hash: "a".repeat(64), mime: "image/jpeg", size: 6 };
  const attached = attachPhoto(removed, image);
  assert.equal(attachPhoto({ ...receipt, ...storageChoice(false) }, image).initiallyDataOnly, true);
  assert.equal(attached.hash, hash); assert.deepEqual(currentImage(attached), image);
  assert.deepEqual(attached.resolution, receipt.resolution); assert.equal(attached.checked, true);
  assert.deepEqual(attached.storageHistory.map(e => e.action), ["removed", "attached"]);
  for (const key of [hash, image.hash]) assert.equal(duplicates([attached], key, "", "", "").length, 1);
  const t = { ...tracking, receipts: { [id]: attached } };
  const corrected = editReceipt(t, attached, { date, side: "entry", time: "12:57", nsr: receipt.nsr }, true);
  assert.equal(corrected.receipts[id].checked, false); assert.equal(corrected.days[date].entry.time, "13:01");
  assert.equal(corrected.receipts[id].corrections.at(-1).reason.includes("Nova leitura"), true);
  assert.deepEqual(corrected.reviews, {}); assert.deepEqual(corrected.receipts[id].storageHistory, attached.storageHistory);
});

test("ZIP reanexado valida o hash atual e mantém a identidade da evidência original", async () => {
  const bytes = Uint8Array.of(1,2,3,4);
  const image = { hash: await fingerprint(new Blob([bytes])), mime: "image/jpeg", size: bytes.length };
  const attached = attachPhoto(receipt, image);
  const p = { ...preferences, tracking: { ...tracking, receipts: { [id]: attached } } };
  const make = data => new File([zipSync({ "jour.json": strToU8(exportBackup(p)), ["imagens/" + photoName(attached)]: data })], "teste.zip");
  assert.match(photoName(attached), /\.jpg$/);
  const restored = await readArchive(make(bytes), date);
  assert.equal(restored.preferences.tracking.receipts[id].hash, hash);
  assert.equal(await fingerprint(restored.photos[id]), image.hash);
  await assert.rejects(readArchive(make(Uint8Array.of(4,3,2,1)), date), /difere/);
  await assert.rejects(readArchive(make(new Uint8Array()), date), /incompleta/);
});
