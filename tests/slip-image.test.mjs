import assert from "node:assert/strict";
import test from "node:test";
import { dateWarning } from "../lib/receipts.ts";
import { assessSlip, keepsContent } from "../lib/slip-assessment.ts";
import { frameable, scene, scenes, sheet } from "./fixtures/receipt-scene.mjs";
import { paperRegion, photoRegion, textAxis, textRegion } from "../lib/slip-crop.ts";

test("detecta o papel com margem e identifica um contorno em perspectiva", () => {
  const width = 240, height = 180;
  const gray = new Uint8Array(width * height).fill(90);
  for (let y = 25; y < 155; y++) {
    const left = 34 + Math.floor((y - 25) / 12);
    const right = 208 - Math.floor((y - 25) / 8);
    gray.fill(192 + Math.floor(y / 4), y * width + left, y * width + right);
    if (y % 16 === 0) gray.fill(50, y * width + 52, y * width + 155);
  }
  const paper = paperRegion(gray, width, height);
  assert.ok(paper?.quad);
  assert.ok(paper.box.x0 < 34 && paper.box.y0 < 25 && paper.box.x1 > 208 && paper.box.y1 > 155);
});

test("mantém o enquadramento quando o contorno é fraco ou há dois papéis comparáveis", () => {
  const width = 240, height = 180;
  const gray = new Uint8Array(width * height).fill(222);
  for (let y = 20; y < 80; y++) gray.fill(234, y * width + 27, y * width + 213);
  assert.equal(paperRegion(gray, width, height), undefined);
  gray.fill(75);
  for (let y = 12; y < 72; y++) gray.fill(235, y * width + 27, y * width + 213);
  for (let y = 94; y < 165; y++) gray.fill(230, y * width + 38, y * width + 205);
  assert.equal(paperRegion(gray, width, height), undefined);
});

test("recorta a região de texto com folga e converte as coordenadas das quatro orientações", () => {
  const lines = [20, 40, 60].map(y => ({ x0: 30, y0: y, x1: 120, y1: y + 10 }));
  assert.deepEqual(textRegion(lines, 180, 120), { x0: 18, y0: 8, x1: 132, y1: 82 });
  assert.equal(textRegion(lines.slice(0, 2), 180, 120), undefined);
  const expected = { x0: 15, y0: 20, x1: 50, y1: 70 };
  for (const [turn, box] of [
    [0, expected], [90, { x0: 30, y0: 15, x1: 80, y1: 50 }],
    [180, { x0: 130, y0: 30, x1: 165, y1: 80 }], [270, { x0: 20, y0: 130, x1: 70, y1: 165 }],
  ]) assert.deepEqual(photoRegion(box, 180, 100, turn), expected);
});

test("prioriza dados válidos do ponto e conserva as leituras divergentes", () => {
  const receipt = "COMPROVANTE DE REGISTRO DE PONTO\nEMPRESA: Hospital Fictício\nTipo: Saída\nPIS: 0000000 03/12/2026\nHorário: 17:08:23\nNSR: 000087";
  const good = assessSlip({ text: receipt, confidence: 85 });
  assert.deepEqual(good.values, { date: ["2026-12-03"], time: ["17:08"], nsr: ["000087"] });
  assert.equal(good.clues.organization, "Hospital Fictício");
  assert.equal(good.clues.side, "exit");
  assert.ok(good.complete);
  const invalid = assessSlip({ text: "Texto de fundo com muitas palavras e boa confiança. 31/02/2026 25:78", confidence: 96 });
  assert.ok(good.score > invalid.score);
  assert.equal(invalid.complete, false);
  const conflict = assessSlip({ text: receipt + "\nHorário: 17:06", confidence: 88 });
  assert.deepEqual(conflict.values.time, ["17:08", "17:06"]);
  assert.equal(conflict.complete, false);
});

const plane = ({ width, height, rgba }, pick) => Uint8Array.from({ length: width * height }, (_, i) =>
  Math.round(pick(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])));
const detect = photo => paperRegion(
  [plane(photo, (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b), plane(photo, Math.min)], photo.width, photo.height);
// Whether every corner of the sheet stays inside the crop.
const whole = (box, corners) => corners.every(p => p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1);

test("enquadra o papel inteiro nas fotografias em que ele é distinguível", async t => {
  for (const [name, make] of Object.entries(scenes)) {
    if (!frameable[name]) continue;
    await t.test(name, () => {
      const photo = make(), paper = detect(photo);
      assert.ok(paper?.sure, "não enquadrou");
      assert.ok(whole(paper.box, photo.sheets[0].corners), "cortou o papel");
      const share = (paper.box.x1 - paper.box.x0) * (paper.box.y1 - paper.box.y0) / (photo.width * photo.height);
      assert.ok(share < 0.55, "sobrou fundo demais");
    });
  }
});

test("não aplica recorte em fotografias ambíguas ou sem comprovante", async t => {
  for (const [name, make] of Object.entries(scenes)) {
    if (frameable[name]) continue;
    await t.test(name, () => assert.ok(!detect(make())?.sure));
  }
});

test("uma sombra forte vira sugestão em vez de cortar parte do papel", () => {
  const photo = scene({
    background: [123, 123, 123], sheets: [sheet({ x: 186, y: 229, w: 139, h: 358, angle: 1, color: [220, 218, 205] })],
    shadow: { dx: 0.1, dy: 1, at: 0.45, slope: 1.2, depth: 0.55 },
  });
  const paper = detect(photo);
  assert.ok(!paper?.sure || whole(paper.box, photo.sheets[0].corners.map(p => ({ x: p.x, y: Math.min(p.y, photo.height - 1) }))));
});

test("só desfaz o recorte quando a foto inteira lê algo que ele perdeu", () => {
  const full = ["COMPROVANTE DE REGISTRO DE PONTO", "EMPRESA: Hospital Fictício", "PIS: 0000000 03/12/2026 17:08", "NSR: 000087"];
  const text = lines => lines.join(String.fromCharCode(10));
  const weak = assessSlip({ text: text(full), confidence: 41 }), strong = assessSlip({ text: text(full), confidence: 90 });
  assert.ok(keepsContent(weak, strong), "confiança baixa não basta para rejeitar o recorte");
  const cut = assessSlip({ text: text(full.slice(1, 3)), confidence: 95 });
  assert.equal(keepsContent(cut, weak), false, "perdeu o NSR");
  const nothing = assessSlip({ text: "", confidence: 0 });
  assert.ok(keepsContent(nothing, nothing));
  assert.equal(keepsContent(nothing, strong), false);
});

test("sinaliza datas implausíveis sem substituí-las", () => {
  assert.match(dateWarning("2028-12-03", "2026-12-09"), /futuro/);
  assert.match(dateWarning("2020-12-03", "2026-12-09"), /um ano/);
  assert.equal(dateWarning("2026-12-03", "2026-12-09"), "");
  assert.equal(dateWarning("", "2026-12-09"), "");
});

test("estima a direção das linhas impressas para ler primeiro a orientação provável", () => {
  for (const [name, expected] of [["centralizado", "horizontal"], ["deslocado", "horizontal"], ["deitado", "vertical"]]) {
    const photo = scenes[name](), gray = plane(photo, (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b);
    const xs = photo.sheets[0].corners.map(p => p.x), ys = photo.sheets[0].corners.map(p => p.y);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const width = Math.min(photo.width, Math.ceil(Math.max(...xs))) - x0;
    const height = Math.min(photo.height, Math.ceil(Math.max(...ys))) - y0;
    const cut = new Uint8Array(width * height);
    for (let y = 0; y < height; y++)
      cut.set(gray.subarray((y + y0) * photo.width + x0, (y + y0) * photo.width + x0 + width), y * width);
    assert.equal(textAxis(cut, width, height), expected, name);
  }
});
