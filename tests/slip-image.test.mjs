import assert from "node:assert/strict";
import test from "node:test";
import { assessSlip } from "../lib/slip-assessment.ts";
import { paperRegion, photoRegion, textRegion } from "../lib/slip-crop.ts";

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
