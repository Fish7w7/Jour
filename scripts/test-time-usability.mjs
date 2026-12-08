import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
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
const out = "screenshots/v1.9.1";
await mkdir(out, { recursive: true });

try {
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
  await page.getByRole("combobox", { name: /^Contar jornadas/ }).selectOption("custom");
  const start = label("Data inicial");
  await start.fill("2026-12-03");
  async function inside(name) {
    const el = page.getByLabel(name, { exact: true }).filter({ visible: true }).first();
    await el.scrollIntoViewIfNeeded();
    const fit = await el.evaluate((node) => {
      const r = node.getBoundingClientRect(),
        parent = node.parentElement.getBoundingClientRect();
      return (
        r.left >= parent.left - 1 &&
        r.right <= parent.right + 1 &&
        r.right <= innerWidth &&
        r.width > 32 &&
        document.documentElement.scrollWidth <= innerWidth
      );
    });
    assert.ok(fit, name + " excede o contêiner");
  }
  const style = await page.addStyleTag({ content: "html {font-size:125%}" });
  for (const width of [320, 414]) {
    await page.setViewportSize({ width, height: 896 });
    for (const name of ["Data inicial", "Entrada prevista", "Saída prevista"]) await inside(name);
    const fields = await page
      .locator("details[open] input[type=time]")
      .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON()));
    assert.ok(fields[0].right <= fields[1].left || fields[0].bottom <= fields[1].top);
  }
  await style.evaluate((n) => n.remove());
  await label("Data inicial").scrollIntoViewIfNeeded();
  await shot("ajustes");
  const title = page.locator("summary").filter({ hasText: "Jornada prevista" });
  await title.focus();
  await page.keyboard.press("Enter");
  assert.equal(await title.evaluate((s) => s.parentElement.open), false);
  await page.keyboard.press("Space");
  assert.equal(await title.evaluate((s) => s.parentElement.open), true);
  assert.equal(await title.evaluate((s) => getComputedStyle(s).listStyleType), "none");
  await click("Salvar ajustes de ponto");
  await page.getByText("Preferências de ponto salvas.").waitFor();
  await click("Fechar painel");
  await click("Ponto");
  await click("Estatísticas");
  await page.emulateMedia({ media: "print" });
  assert.ok(await page.locator(".time-print").isVisible());
  await page.emulateMedia({ media: "screen" });
  await click("Voltar para Ponto");
  await click("Histórico");
  await page.getByText("Período e filtros", { exact: true }).click();
  await inside("Buscar data no período");
  await shot("historico");
  await click("Voltar para Ponto");

  async function thermal(day, time, serial) {
    const base64 = await page.evaluate(
      ({ day, time, serial }) => {
        const c = document.createElement("canvas");
        c.width = 1080;
        c.height = 840;
        const g = c.getContext("2d");
        g.fillStyle = "#686660";
        g.fillRect(0, 0, c.width, c.height);
        g.translate(74, 55);
        g.rotate(0.004);
        g.shadowBlur = 12;
        g.shadowColor = "#36342e";
        const paper = g.createLinearGradient(0, 0, 920, 240);
        paper.addColorStop(0, "#dfddd2");
        paper.addColorStop(0.32, "#f9f6ea");
        paper.addColorStop(1, "#eeeade");
        g.fillStyle = paper;
        g.fillRect(0, 0, 930, 720);
        g.shadowBlur = 0;
        g.scale(0.88, 1);
        g.fillStyle = "#302f2a";
        g.font = "bold 34px monospace";
        g.fillText("COMPROVANTE DE REGISTRO DE PONTO", 52, 104);
        g.font = "30px monospace";
        [
          "UNIDADE FICTICIA  -  TESTE LOCAL",
          "CNPJ 00.000.000/0000-00  NSR: " + serial,
          "PIS 00000000000   " + day + "  " + time,
          "AUTENTICACAO: ABCD-0000-EFGH",
          "AMOSTRA SEM VALOR DOCUMENTAL",
        ].forEach((line, i) => g.fillText(line, 52, 195 + i * 82));
        return c.toDataURL().split(",")[1];
      },
      { day, time, serial },
    );
    return {
      name: "termico-" + serial + ".png",
      mimeType: "image/png",
      buffer: Buffer.from(base64, "base64"),
    };
  }
  const file = page.locator("input[type=file][multiple]");
  async function manual(day, time, side, decision = "use") {
    await click("Preencher manualmente");
    await label("Data confirmada").fill(day);
    await label("Horário confirmado").fill(time);
    await page.getByRole("combobox", { name: /^Tipo/ }).selectOption(side);
    await page.getByRole("combobox", { name: /^Ao confirmar/ }).selectOption(decision);
  }
  const proof1 = await thermal("03/12/2026", "12:56", "0000168");
  const proof2 = await thermal("02/12/2026", "17:03", "0000169");
  const proof3 = await thermal("03/12/2026", "17:02", "0000170");
  await click("Digitalizar comprovante");
  await file.setInputFiles(proof2);
  await manual("2026-12-02", "17:03", "exit");
  acceptDialog = false;
  await click("Voltar para Ponto");
  await click("Calendário");
  acceptDialog = true;
  assert.equal(await label("Horário confirmado").inputValue(), "17:03");
  await click("Confirmar e salvar");
  await button("Digitalizar entrada").waitFor();
  await shot("saida-primeiro");
  await click("Digitalizar entrada");
  await file.setInputFiles(proof1);
  await click("Reconhecer texto");
  await page.getByText(/Leitura concluída|Leitura parcial|OCR indisponível/).waitFor({ timeout: 90000 });
  assert.equal(await label("Data confirmada").inputValue(), "2026-12-03");
  assert.equal(await label("Horário confirmado").inputValue(), "12:56");
  await page.getByText("Identificação do comprovante", { exact: true }).click();
  assert.equal(await label("NSR (opcional)").inputValue(), "0000168");
  await page.getByText("Revisão do comprovante", { exact: true }).scrollIntoViewIfNeeded();
  await shot("revisao-ocr");
  await click("Confirmar e salvar");
  await button("Digitalizar saída").waitFor();
  await shot("entrada");
  await click("Concluir por enquanto");
  await click("Digitalizar comprovante");
  await file.setInputFiles(proof3);
  await manual("2026-12-03", "17:02", "exit");
  await click("Confirmar e salvar");
  await button("Concluir digitalização").waitFor();
  await shot("ambos");
  await click("Abrir jornada");
  assert.equal(await label("Data da jornada").inputValue(), "2026-12-03");
  await page.getByText("1 de 1 jornada acompanhada concluída").scrollIntoViewIfNeeded();
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("semana-escuro");
  await page.emulateMedia({ colorScheme: "light" });
  await click("Comprovantes");
  await click("Lista");
  await page.locator(".proof-open").first().click();
  await page.getByAltText("Fotografia original", { exact: true }).waitFor();
  await shot("detalhes");
  const dialog = page.getByRole("dialog");
  await click("Jornada", dialog);
  await click("Voltar para Comprovantes");
  await dialog.waitFor();
  await dialog.getByText("Editar informações", { exact: true }).click();
  await dialog.getByText("Identificação do comprovante", {exact:true}).click();
  await dialog.getByLabel("NSR (opcional)", { exact: true }).fill("000555");
  await click("Salvar correção", dialog);
  await dialog.getByText("Informações corrigidas.").waitFor();
  await click("Fechar painel");
  assert.equal(await button("Lista").getAttribute("aria-pressed"), "true");
  await click("Voltar para Ponto");
  await click("Digitalizar comprovante");
  const archive = await thermal("04/12/2026", "12:55", "0000171");
  await file.setInputFiles([archive, proof3, proof2]);
  await manual("2026-12-04", "12:55", "entry", "archive");
  await click("Confirmar e salvar");
  await page.getByText("Imagem 2 de 3").waitFor();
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
  await manual("2026-12-03", "17:02", "exit", "archive");
  await label("Resolver duplicidade").selectOption("both");
  await label("Motivo ou observação").fill("Teste de persistência");
  await click("Confirmar e salvar");
  await page.getByText(/A gravação falhou/).waitFor();
  await click("Pular imagem");
  await page.getByText("Imagem 3 de 3").waitFor();
  await click("Cancelar importação");
  await page.getByText("Importação parcialmente concluída", { exact: true }).waitFor();
  const count = (name) =>
    page.locator(".completion dt").filter({ hasText: name }).locator("..").locator("dd").innerText();
  await page.getByText("1 de 3 comprovantes salvos · 1 fotografia mantida",{exact:true}).waitFor();
  assert.equal(await count("Falhas de gravação"), "1");
  assert.equal(await count("Imagens ignoradas"), "1");
  await shot("lote");
  await click("Reprocessar imagens com erro");
  await page.getByText("Imagem 2 de 3").waitFor();
  await manual("2026-12-03", "17:02", "exit", "archive");
  await label("Resolver duplicidade").selectOption("both");
  await label("Motivo ou observação").fill("Segundo exemplar fictício");
  await click("Confirmar e salvar");
  await page.getByText("Importação parcialmente concluída", { exact: true }).waitFor();
  await page.getByText("2 de 3 comprovantes salvos · 2 fotografias mantidas",{exact:true}).waitFor();
  await click("Consultar comprovantes importados");
  assert.equal(await page.locator(".proof-open").count(), 2);
  await click("Voltar para Ponto");
  // A v1.9.0 proof has no corrections or readNsr fields. Keep it byte-for-byte through startup.
  const legacyId = "73300000-0000-4000-8000-000000000190";
  const readLegacy = async (id, seed) =>
    page.evaluate(
      async ({ id, seed }) => {
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open("rotina-aprendiz", 1);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        try {
          return await new Promise((resolve, reject) => {
            const tx = db.transaction("local", seed ? "readwrite" : "readonly"),
              store = tx.objectStore("local");
            let snapshot;
            const req = store.get("preferences");
            req.onsuccess = () => {
              const prefs = req.result,
                tracker = prefs.tracking;
              const src = seed
                ? Object.values(tracker.receipts).find(
                    (r) => r.linked && r.date === "2026-12-03" && r.side === "entry",
                  )
                : tracker.receipts[id];
              const getBlob = store.get("receipt:" + src.id);
              getBlob.onsuccess = () => {
                const blob = getBlob.result;
                if (seed) {
                  const old = {
                    ...src,
                    id,
                    time: "12:58",
                    checked: true,
                    resolution: { personal: "12:56", proof: "12:58", choice: "accepted" },
                  };
                  delete old.readNsr;
                  delete old.corrections;
                  tracker.receipts[id] = old;
                  store.put(blob, "receipt:" + id);
                  store.put(prefs, "preferences");
                }
                snapshot = { tracker, blob };
              };
            };
            tx.oncomplete = async () =>
              resolve({
                tracker: snapshot.tracker,
                bytes: [
                  ...new Uint8Array(await crypto.subtle.digest("SHA-256", await snapshot.blob.arrayBuffer())),
                ],
              });
            tx.onabort = () => reject(tx.error);
          });
        } finally {
          db.close();
        }
      },
      { id, seed },
    );
  const legacy = await readLegacy(legacyId, true);
  await page.reload();
  await click("Ponto");
  assert.deepEqual(await readLegacy(legacyId, false), legacy);
  await click("Comprovantes");
  assert.equal(await page.locator(".proof-open").count(), 6);
  await click("Voltar para Ponto");
  await click("Digitalizar comprovante");
  // Remove the HTTP origin entirely. This keeps WebKit’s local blob: URLs available.
  const stopped = new Promise((resolve) => server.close(resolve));
  server.closeAllConnections();
  await stopped;
  await file.setInputFiles(proof1);
  await click("Reconhecer texto");
  await page.getByText(/Leitura concluída/).waitFor({ timeout: 90000 });
  assert.equal(await label("Horário confirmado").inputValue(), "12:56");

  assert.deepEqual(errors, []);
  console.log("Fluxos e geometria validados em " + engine.name());
} catch (e) {
  if (page) {
    console.log((await page.locator("body").innerText()).slice(-1400));
  }
  throw e;
} finally {
  await b?.close();
  if (server.listening) await new Promise((r) => server.close(r));
}
