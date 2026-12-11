import assert from "node:assert/strict";
import test from "node:test";
import { agreedDate, dateWarning, impossibleDate, slipCandidates } from "../lib/receipts.ts";
import { assessSlip, keepsContent, printShape } from "../lib/slip-assessment.ts";
import { luminance, neutrality, whiteness } from "../lib/slip-image.ts";
import { frameable, lamplit, scene, scenes, sheet, tablecloth } from "./fixtures/receipt-scene.mjs";
import { paperRegion, photoRegion, printBlock, sheetAroundPrint, textAxis, textRegion } from "../lib/slip-crop.ts";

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

test("separa o papel de um tecido estampado claro sem cortar o comprovante", () => {
  for (const angle of [-3, 3, 6]) {
    const photo = tablecloth(angle);
    const canvas = { width: photo.width, height: photo.height, getContext: () => ({ getImageData: () => ({ data: photo.rgba }) }) };
    const channels = [luminance(canvas), whiteness(canvas)];
    assert.ok(!paperRegion(channels, photo.width, photo.height)?.sure, "só com brilho o estampado se confunde com o papel");
    const paper = paperRegion(channels, photo.width, photo.height, () => neutrality(canvas));
    assert.ok(paper?.sure && paper.patterned);
    for (const { x, y } of photo.sheets[0].corners)
      assert.ok(x >= paper.box.x0 && x <= paper.box.x1 && y >= paper.box.y0 && y <= paper.box.y1, "papel inteiro no recorte");
    const area = (paper.box.x1 - paper.box.x0) * (paper.box.y1 - paper.box.y0);
    assert.ok(area < photo.width * photo.height * 0.45, "o fundo ficou de fora");
  }
});

test("um ano impossível nunca conta como data reconhecida", () => {
  const today = "2026-12-10";
  for (const date of ["8086-12-09", "2626-12-09", "2026-12-11", "2008-12-09"]) assert.ok(impossibleDate(date, today), date);
  for (const date of ["2026-12-10", "2026-12-09", "2024-01-15"]) assert.ok(!impossibleDate(date, today), date);
  const reading = assessSlip({ text: "COMPROVANTE DE REGISTRO DE PONTO\nPIS: 000000000000 09/12/8086 12:57", confidence: 95 });
  assert.equal(reading.complete, false, "pede outras leituras em vez de encerrar");
});

test("NSR na linha do CNPJ mantém os zeros e ignora uma sujeira no fim", () => {
  const nsr = text => slipCandidates(text).nsr;
  assert.deepEqual(nsr("CNPJ: 00000000000191 NSR: 000123456"), ["000123456"]);
  assert.deepEqual(nsr("CNPJ: 00000000000191 NSR: 000123456 t"), ["000123456"]);
  assert.deepEqual(nsr("CNPJ: 00000000000191 NSR: 000123456 :)"), ["000123456"]);
  assert.deepEqual(nsr("NSR: 000 123 456"), ["000123456"]);
  assert.deepEqual(nsr("CNPJ: 00000000000191\nPIS: 000000000000"), []);
});

test("reconhece letras estreitas e mede a inclinação das linhas", () => {
  const line = (width, drop = 0) => ({
    confidence: 80, baseline: { x0: 0, y0: 0, x1: 400, y1: drop },
    words: Array.from({ length: 6 }, () => ({ text: "PONTO", confidence: 80, bbox: { x0: 0, y0: 0, x1: width, y1: 30 } })),
  });
  assert.equal(printShape([line(60)]).narrow, true);
  assert.equal(printShape([line(120)]).narrow, false);
  assert.ok(Math.abs(printShape([line(60, 20)]).tilt - 2.86) < 0.1);
  assert.equal(printShape([]).narrow, false);
});

test("localiza o bloco impresso mesmo com sombra cortando o papel", () => {
  const width = 360, height = 480;
  // Lines of narrow strokes on paper whose right half is in shadow, over a plain background with a few lines.
  const photo = blocks => {
    const gray = new Uint8Array(width * height).fill(120);
    for (let y = 0; y < height; y += 90) gray.fill(70, y * width, (y + 3) * width);
    for (const { x0, y0, x1, y1 } of blocks) {
      for (let y = y0 - 8; y < y1 + 8; y++) for (let x = x0 - 8; x < x1 + 8; x++) {
        const ink = y >= y0 && y < y1 && x >= x0 && x < x1 && (y - y0) % 13 < 9 && (x - x0) % 4 < 2;
        gray[y * width + x] = (ink ? 60 : 215) * (x > (x0 + x1) / 2 ? 0.6 : 1);
      }
    }
    return gray;
  };
  const print = { x0: 80, y0: 190, x1: 270, y1: 360 };
  const box = printBlock(photo([print]), width, height);
  assert.ok(box && box.x0 < print.x0 && box.y0 < print.y0 && box.x1 > print.x1 && box.y1 > print.y1, "todo o texto no recorte");
  assert.ok((box.x1 - box.x0) * (box.y1 - box.y0) < width * height * 0.5, "o fundo ficou de fora");
  assert.equal(printBlock(photo([]), width, height), undefined, "sem texto não há recorte");
  const two = [{ x0: 40, y0: 40, x1: 200, y1: 150 }, { x0: 120, y0: 300, x1: 300, y1: 420 }];
  assert.equal(printBlock(photo(two), width, height), undefined, "dois blocos: nenhum é descartado");
});

test("acha o papel pela cor ao redor das letras quando ele não é o mais claro da foto", () => {
  for (const options of [{ angle: -3 }, { angle: 2 }, { angle: 5 }, { sideLight: true }]) {
    const photo = lamplit(options), label = JSON.stringify(options);
    const canvas = { width: photo.width, height: photo.height, getContext: () => ({ getImageData: () => ({ data: photo.rgba }) }) };
    const byBrightness = paperRegion([luminance(canvas), whiteness(canvas)], photo.width, photo.height, () => neutrality(canvas));
    assert.ok(!byBrightness?.sure, "só com brilho e brancura o papel não aparece " + label);
    const paper = sheetAroundPrint(photo.rgba, photo.width, photo.height);
    assert.ok(paper?.sure && paper.quad, "encontrado " + label);
    for (const { x, y } of photo.sheets[0].corners)
      assert.ok(x >= paper.box.x0 - 2 && x <= paper.box.x1 + 2 && y >= paper.box.y0 - 2 && y <= paper.box.y1 + 2, "papel inteiro " + label);
    const area = (paper.box.x1 - paper.box.x0) * (paper.box.y1 - paper.box.y0);
    assert.ok(area < photo.width * photo.height * 0.4, "o fundo ficou de fora " + label);
  }
});

test("sem um bloco de texto, a busca pela cor não inventa um recorte", () => {
  for (const name of ["sem-comprovante", "fundo-parecido", "duas-folhas"]) {
    const photo = scenes[name]();
    assert.equal(sheetAroundPrint(photo.rgba, photo.width, photo.height), undefined, name);
  }
});

test("em letras estreitas a data só vale quando as leituras concordam", () => {
  const today = "2026-12-10", date = "2026-12-09";
  const agreed = (pages, closeups = []) => agreedDate(date, pages, closeups, today);
  assert.ok(agreed([date, date]));
  assert.ok(agreed([date], [date]));
  assert.equal(agreed([date]), false, "uma leitura só não basta");
  assert.equal(agreed([], [date, date, date]), false, "releituras da mesma linha podem errar juntas");
  assert.equal(agreed([date, date], ["2026-12-03"]), false, "outra data possível");
  assert.ok(agreed([date, date], ["2088-12-09", "2026-12-19"]), "datas impossíveis não contradizem");
  assert.equal(agreed([date, date], ["2088-12-03", "8026-12-03"]), false, "outro dia visto tantas vezes quanto este");
});
