import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { createRequire } from "node:module";
const { webkit, chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.JOUR_BROWSER === "chromium" ? chromium : webkit;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname,
    f = path === "/" ? "/index.html" : path;

  try {
    const b = await readFile("out" + f);
    res
      .writeHead(200, {
        "Content-Type":
          {
            ".html": "text/html;charset=utf-8",
            ".js": "text/javascript",
            ".css": "text/css",
            ".png": "image/png",
            ".webmanifest": "application/manifest+json",
          }[extname(f)] ?? "application/octet-stream",
      })
      .end(b);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
let b, page;
const out = "screenshots/v1.9.1-final";
const baseline = process.argv.includes("--baseline");
const results = [];
await mkdir(out, { recursive: true });

try {
  await mkdir(".work/thermal-fixtures", { recursive: true });
  await mkdir(".work", { recursive: true });
  const profile = await mkdtemp(".work/usability-profile-");
  const ctx = await engine.launchPersistentContext(profile, {
    executablePath: engine === chromium ? process.env.CHROMIUM_PATH : undefined,
    headless: true,
    viewport: { width: 414, height: 896 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    reducedMotion: "reduce",
    colorScheme: "light",
  });
  b = ctx;
  page = await ctx.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("pageerror", e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Failed to load resource"))
      console.log("console", m.text().slice(0, 270));
  });
  let acceptDialog = true;
  page.on("dialog", (d) => (acceptDialog ? d.accept() : d.dismiss()));
  const time = (hour) => page.clock.setFixedTime(new Date("2026-12-03T" + hour + ":00Z"));
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true }),
    click = (name, scope) => button(name, scope).click();
  const shot = async (name) => {
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.screenshot({ path: out + "/" + name + ".png", scale: "css" });
    console.log("captura", name);
  };
  const label = (name) => page.getByLabel(name, { exact: true });
  const settings = async () => {
    await click("Abrir ajustes");
    await click(/^Ponto pessoal/, page.getByRole("dialog"));
  };
  await time("21:00");
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await settings();
  await page.getByText("Ativar Controle de Ponto Pessoal", { exact: true }).click();

  await click("Salvar ajustes de ponto");
  await page.getByText("Preferências de ponto salvas.").waitFor();
  await click("Fechar painel");
  await click("Ponto");
  await click("Digitalizar comprovante");
  const fixtures = [
    { id: "estreito", date: "03/12/2026", time: "12:56", nsr: "0000168" },
    { id: "sombra", date: "02/12/2026", time: "17:08", nsr: "0000086" },
    { id: "inclinacao", date: "01/12/2026", time: "12:58", nsr: "0000316" },
    { id: "espacos", date: "01/12/2026", time: "16:58", nsr: "000568" },
    { id: "apagado", date: "03/12/2026", time: "", nsr: "0000048" },
    { id: "duplo", date: "", time: "", nsr: "" },
    { id: "duvida", date: "03/12/2026", time: "", nsr: "0000166" },
    ...[90, 180, 270].map(turn => ({ id: `rotacao-${turn}`, turn, date: "03/12/2026", time: "12:56", nsr: "0000168" })),
    { id: "texto", date: "03/12/2026", time: "12:56", nsr: "0000168", turn: 90 },
    { id: "sem-contorno", date: "", time: "", nsr: "" },
  ];
  for (const spec of fixtures) {
    const fixture = ".work/thermal-fixtures/" + spec.id + ".png";
    const data = await page.evaluate(({ id, date, time, nsr, turn }) => {
      const c = document.createElement("canvas");
      c.width = 1080;
      c.height = id === "duplo" ? 1260 : 730;
      const g = c.getContext("2d");
      g.fillStyle = ["texto", "sem-contorno"].includes(id) ? "#f7f4ea" : "#68665f";
      g.fillRect(0, 0, c.width, c.height);
      function paper(y, d, t, n) {
        g.save();
        g.translate(52, y);
        g.rotate(id === "inclinacao" ? 0.036 : 0);
        const grad = g.createLinearGradient(0, 0, 950, 150);
        grad.addColorStop(0, id === "sombra" ? "#a79f95" : "#e5e1d9");
        grad.addColorStop(0.6, "#f7f4ea");
        grad.addColorStop(1, "#e6e3da");
        g.fillStyle = id === "texto" ? "#f7f4ea" : grad;
        g.fillRect(0, 0, 950, 570);
        g.scale(0.82, 1);
        g.font = (id === "sombra" ? "24" : "30") + "px monospace";
        g.fillStyle = id === "sombra" ? "#827e78" : "#36352f";
        [
          "COMPROVANTE DE REGISTRO DE PONTO",
          "DO TRABALHADOR",
          "EMPREGADOR FICTICIO",
          "CNPJ: 00.000.000/0000-00  NSR: " + n,
          "EQUIPAMENTO 000000",
          "PIS: 00000000000   " + d + "   " + t,
          "AUTENTICACAO ABCD0000EFGH",
        ].forEach((l, i) => g.fillText(l, 35, 65 + i * 69));
        g.restore();
      }
      if (id === "duplo") {
        paper(35, "03/12/2026", "12:56", "0000168");
        paper(650, "02/12/2026", "17:08", "0000086");
      } else if (id === "sem-contorno") {
        g.font = "30px monospace";
        g.fillStyle = "#444";
        g.fillText("TEXTO ISOLADO", 140, 120);
      } else
        paper(
          45,
          date,
          id === "espacos" ? time.replace(":", "") : id === "duvida" ? "12:56   12:58" : time,
          id === "espacos" ? "000 568" : nsr,
        );
      if (!turn) return c.toDataURL().split(",")[1];
      const rotated = document.createElement("canvas");
      rotated.width = turn % 180 ? c.height : c.width;
      rotated.height = turn % 180 ? c.width : c.height;
      const ctx = rotated.getContext("2d");
      ctx.translate(rotated.width / 2, rotated.height / 2);
      ctx.rotate(turn * Math.PI / 180);
      ctx.drawImage(c, -c.width / 2, -c.height / 2);
      return rotated.toDataURL().split(",")[1];
    }, spec);
    const bytes = Buffer.from(data, "base64");
    if (baseline) await writeFile(fixture, bytes);
    const input = await readFile(fixture).catch(async error=>{
      if(error.code!=="ENOENT")throw error;
      await writeFile(fixture,bytes); return bytes;
    });
    let began = performance.now();
    await page
      .locator("input[type=file][multiple]")
      .setInputFiles({ name: spec.id + ".png", mimeType: "image/png", buffer: input });
    if (!baseline && spec.id === "inclinacao") {
      const shotStart = performance.now();
      await page.getByText("Ajustar manualmente", { exact: true }).click();
      await page.locator(".crop-original").scrollIntoViewIfNeeded();
      await shot("recorte");
      await page.getByText("Ajustar manualmente", { exact: true }).click();
      began += performance.now() - shotStart;
    }
    await click("Reconhecer texto");
    await page
      .getByText(/Leitura concluída|Leitura parcial|Mais de um comprovante|OCR indisponível/, {
        exact: false,
      })
      .last()
      .waitFor({ timeout: 90000 });
    const elapsed = Math.round(performance.now() - began);
    const fields = {
      date: await label("Data confirmada").inputValue(),
      time: await label("Horário confirmado").inputValue(),
      nsr: await label("NSR (opcional)").inputValue(),
    };
    const expected = { date: spec.date.split("/").reverse().join("-"), time: spec.time, nsr: spec.nsr };
    const warnings = await page.locator(".time-notice:visible, .ocr-conflict:visible").allTextContents();
    results.push({ id: spec.id, expected, fields, elapsed, warnings });
    if (!baseline) assert.deepEqual(fields, expected, spec.id);
    if (!baseline && spec.turn) {
      const crop = spec.id === "texto" ? "Recorte pela região de texto" : "Recorte pelo contorno do papel";
      await page.getByText(`${crop} · Rotação de ${360 - spec.turn}°`, { exact: true }).waitFor();
      await click("Original");
      await page.getByAltText("Foto original", { exact: true }).waitFor();
      await click("Ajustada");
      await page.getByAltText("Imagem ajustada", { exact: true }).waitFor();
    }
    if (!baseline && spec.id === "rotacao-90") {
      await page.getByText("Ajustar manualmente", { exact: true }).click();
      const suggestedWidth = await page.locator(".crop-original i").evaluate(element => parseFloat(element.style.width));
      assert.ok(suggestedWidth < 100, "O ajuste manual deve abrir com o recorte sugerido");
      await click("Restaurar enquadramento");
      assert.equal(await page.locator(".crop-original i").evaluate(element => element.style.width), "100%");
      await click("Auto ajustar");
      await page.getByText("Recorte pelo contorno do papel · Rotação de 270°", { exact: true }).waitFor({ timeout: 90000 });
      assert.equal(await label("Horário confirmado").inputValue(), spec.time);
    }
    if (!baseline && spec.id === "sem-contorno") {
      await page.getByText("Sem enquadramento seguro. Foto mantida inteira.", { exact: true }).waitFor();
      await page.getByText(/Leitura incerta/).waitFor();
    }
    if (!baseline && spec.id==="estreito"){
      await page.setViewportSize({width:320,height:720});
      const style=await page.addStyleTag({content:"html{font-size:125%}"});
      const fit=await page.locator(".ocr-priority").evaluate(card=>[...card.querySelectorAll("input,img")].every(el=>{
        const rect=el.getBoundingClientRect();return rect.left>=0 && rect.right<=innerWidth+1;
      }) && document.documentElement.scrollWidth<=innerWidth);
      assert.ok(fit,"Campos e recortes devem caber a 320 px com fonte ampliada");
      await style.evaluate(el=>el.remove());await page.setViewportSize({width:414,height:896});
    }
    console.log(spec.id, JSON.stringify(fields), elapsed);
    if (!baseline && ["estreito", "duvida", "duplo"].includes(spec.id)) {
      if (spec.id === "duvida") await page.emulateMedia({ colorScheme: "dark" });
      await label("Horário confirmado").scrollIntoViewIfNeeded();
      if (spec.id !== "duplo") await shot(spec.id);
      if (spec.id === "duvida") {
        const alternative = page.getByRole("button", { name: /12:58 ·/ });
        await alternative.click();
        assert.equal(await label("Horário confirmado").inputValue(), "12:58");
      }
      if (spec.id === "duplo") assert.deepEqual(fields, { date: "", time: "", nsr: "" });
      await page.emulateMedia({ colorScheme: "light" });
    }
    await click("Cancelar importação");
  }
  await writeFile(
    ".work/thermal-" + (baseline ? "before" : "after") + ".json",
    JSON.stringify(results, null, 2),
  );
  if (!baseline) {
    const files = page.locator("input[type=file][multiple]");
    const input = async (id) => ({
      name: id + ".png",
      mimeType: "image/png",
      buffer: await readFile(".work/thermal-fixtures/" + id + ".png"),
    });
    async function manual(time, side) {
      await click("Preencher manualmente");
      await label("Data confirmada").fill("2026-12-03");
      await label("Horário confirmado").fill(time);
      await page.getByRole("combobox", { name: /^Tipo/ }).selectOption(side);
      await page.getByRole("combobox", { name: /^Ao confirmar/ }).selectOption("use");
    }
    await files.setInputFiles([await input("estreito"), await input("sombra")]);
    await click("Reconhecer texto");
    await page.getByRole("button", { name: /Cancelar OCR/ }).click();
    await manual("12:58", "entry");
    await click("Confirmar e salvar");
    await page.getByText("Imagem 2 de 2").waitFor();
    await manual("17:08", "exit");
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (typeof key === "string" && key.startsWith("receipt:")) {
          IDBObjectStore.prototype.put = put;
          throw new DOMException("Fixture", "QuotaExceededError");
        }
        return put.call(this, value, key);
      };
    });
    await click("Confirmar e salvar");
    await page.getByText(/A gravação falhou/).waitFor();
    await click("Pular imagem");
    await page.getByText("Importação parcialmente concluída", { exact: true }).waitFor();
    await page.getByText("1 de 2 comprovantes salvos · 1 fotografia mantida", { exact: true }).waitFor();
    await shot("lote-parcial");
    await click("Reprocessar imagens com erro");
    await manual("17:08", "exit");
    await click("Confirmar e salvar");
    await page.getByText("Importação concluída", { exact: true }).waitFor();
    await shot("lote-concluido");
    await click("Consultar comprovantes importados");
    await page.locator(".proof-open").filter({ hasText: "12:58" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByText("Editar informações", { exact: true }).click();
    const stop = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await stop;
    await click("Reler fotografia original", dlg);
    await dlg.getByText(/Compare a nova leitura/).waitFor({ timeout: 90000 });
    assert.equal(await dlg.getByLabel("Horário confirmado", { exact: true }).inputValue(), "12:56");
    await dlg.getByText("Salvo · 12:58", { exact: true }).scrollIntoViewIfNeeded();
    await shot("releitura");
    acceptDialog = false;
    await click("Salvar correção", dlg);
    acceptDialog = true;
    await dlg.getByText("Salvo · 12:58", { exact: true }).waitFor();
    await click("Salvar correção", dlg);
    await page.locator(".proof-open").filter({ hasText: "12:56" }).waitFor();
    const snapshot = await page.evaluate(async () => {
      const db = await new Promise((ok) => {
        const r = indexedDB.open("rotina-aprendiz", 1);
        r.onsuccess = () => ok(r.result);
      });
      const get = (key) =>
        new Promise((ok) => {
          const r = db.transaction("local").objectStore("local").get(key);
          r.onsuccess = () => ok(r.result);
        });
      try {
        const p = await get("preferences"),
          r = Object.values(p.tracking.receipts).find((r) => r.side === "entry");
        const blob = await get("receipt:" + r.id);
        return {
          time: r.time,
          mark: p.tracking.days[r.date].entry.time,
          checked: r.checked,
          history: r.corrections.length,
          hash: [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))]
            .map((x) => x.toString(16).padStart(2, "0"))
            .join(""),
        };
      } finally {
        db.close();
      }
    });
    assert.deepEqual(snapshot, {
      time: "12:56",
      mark: "12:58",
      checked: false,
      history: 1,
      hash: createHash("sha256")
        .update((await input("estreito")).buffer)
        .digest("hex"),
    });
  }
  assert.deepEqual(errors, []);
} catch (e) {
  if (page) {
    console.log((await page.locator("body").innerText()).slice(-1400));
  }
  throw e;
} finally {
  await b?.close();
  if (server.listening) await new Promise((r) => server.close(r));
}
