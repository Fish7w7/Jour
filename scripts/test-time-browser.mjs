import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname } from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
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
const out = "screenshots/ponto-polish";
await mkdir(out, { recursive: true });
await mkdir(".work", { recursive: true });
try {
  b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  const ctx = await b.newContext({
    viewport: { width: 414, height: 896 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    reducedMotion: "reduce",
    colorScheme: "light",
    geolocation: { latitude: -22, longitude: -43, accuracy: 10 },
    permissions: ["geolocation"],
  });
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
  page.on("dialog", (d) => d.accept());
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
  await time("15:00");
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await settings();
  await page.getByText("Ativar Controle de Ponto Pessoal", { exact: true }).click();
  await shot("01-configuracoes");
  await page.getByText("Início do acompanhamento", { exact: true }).scrollIntoViewIfNeeded();
  await shot("01-inicio");
  await page.getByText("Assistência por localização", { exact: true }).click();
  await page.getByText("Ativar assistência", { exact: true }).click();
  await click("Usar localização atual como local de trabalho");
  await page.getByText("Local obtido. Salve para confirmar.").waitFor();
  await click("Salvar ajustes de ponto");
  await page.getByText("Preferências de ponto salvas.").waitFor();
  await click("Fechar painel");
  await click("Ponto");
  await shot("02-antes-da-jornada");
  await click("Verificar proximidade");
  await page.getByText(/Dentro da área · cerca de/).waitFor();
  await shot("03-localizacao");
  await time("15:58");
  await click("Registrar entrada agora");
  await button("Registrar saída agora").waitFor();
  await time("17:00");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.locator(".time-shift .shift-meter").scrollIntoViewIfNeeded();
  await page.locator("main").evaluate((n) => n.scrollTo(0, 0));
  await shot("04-em-andamento");
  await time("20:02");
  await click("Registrar saída agora");
  await page.getByText("Completo ·", { exact: false }).waitFor();
  await page.locator("main").evaluate((n) => n.scrollTo(0, 0));
  await shot("05-jornada-concluida");
  await page.locator(".jour-week").scrollIntoViewIfNeeded();
  await shot("05-semana");
  await click("Dia anterior");
  assert.equal(await label("Data da jornada").inputValue(), "2026-12-02");
  await click("Próximo dia");
  await click("Registro manual");
  await shot("06-manual");
  await page.getByRole("dialog").getByRole("button", { name: "Saída", exact: true }).click();
  await label("Horário").fill("17:03");
  await label("Motivo da correção").fill("Conferência fictícia");
  await click("Salvar horário");
  await page.getByText("Registro manual salvo.").waitFor();
  await click("Registro manual");
  await page.getByRole("dialog").getByRole("button", { name: "Saída", exact: true }).click();
  await label("Horário").fill("17:02");
  await label("Motivo da correção").fill("Revisão fictícia");
  await click("Salvar horário");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await label("Data da jornada").fill("2026-12-04");
  await page.getByText("Registro dispensado", { exact: true }).waitFor();
  await shot("07-senac");
  await label("Data da jornada").fill("2026-12-03");
  await click("Digitalizar comprovante");
  await shot("08-digitalizacao");
  const files = [];
  for (const [date, t, serial] of [
    ["03/12/2026", "17:04", "0000001"],
    ["02/12/2026", "12:59", "0000002"],
  ]) {
    const data = await page.evaluate(
      ({ date, t, serial }) => {
        const c = document.createElement("canvas");
        c.width = 1000;
        c.height = 340;
        const g = c.getContext("2d");
        g.fillStyle = "#fff";
        g.fillRect(0, 0, 1000, 340);
        g.fillStyle = "#101010";
        g.font = "34px monospace";
        [
          "COMPROVANTE DE REGISTRO DE PONTO",
          "HOSPITAL DE EXEMPLO",
          "NSR: " + serial,
          "PIS: XXXXXXXXXXX  " + date + " " + t,
          "DOCUMENTO FICTICIO",
        ].forEach((s, i) => g.fillText(s, 30, 54 + i * 56));
        return c.toDataURL().split(",")[1];
      },
      { date, t, serial },
    );
    files.push({
      name: "sintetico-" + serial + ".png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
  }
  await page.locator("input[type=file][multiple]").setInputFiles(files);
  await page.getByAltText("Foto original").waitFor();
  await shot("09-lote");
  await click("Reconhecer texto");
  await page.getByText(/Leitura concluída|Leitura parcial|OCR indisponível/).waitFor({ timeout: 40000 });
  assert.equal(await label("Data confirmada").inputValue(), "2026-12-03");
  assert.equal(await label("Horário confirmado").inputValue(), "17:04");
  await shot("10-revisao-ocr");
  await page.getByRole("combobox", { name: /^Ao confirmar/ }).selectOption("keep");
  await page.getByText(/Diferença de 2 min/).scrollIntoViewIfNeeded();
  await shot("11-divergencia");
  await click("Confirmar e salvar");
  await page.getByText("Imagem 2 de 2").waitFor();
  await ctx.setOffline(true);
  await click("Reconhecer texto");
  await page.getByText(/Leitura concluída/).waitFor({ timeout: 75000 });
  assert.equal(await label("Data confirmada").inputValue(), "2026-12-02");
  assert.equal(await label("Horário confirmado").inputValue(), "12:59");
  await click("Confirmar e salvar");
  await button("Voltar para Ponto").click();
  await click("Comprovantes");
  await page.waitForFunction(() => { const thumbs = [...document.querySelectorAll(".proof-grid .proof-thumb img")]; return thumbs.length === 2 && thumbs.every(img => img.complete && img.naturalWidth > 0); });
  await shot("12-grade");
  await click("Lista");
  await shot("12-lista");
  await page.locator(".proof-select input").first().check();
  const selection = page.waitForEvent("download");
  await click("Exportar seleção em ZIP");
  await selection;
  await page.locator(".proof-select input").first().uncheck();
  await page.locator(".proof-open").first().click();
  await page.getByAltText("Fotografia original").waitFor();
  await shot("12-central-comprovantes");
  await click("Fechar painel");
  const filesDownload = page.waitForEvent("download");
  await click("Exportar imagens em ZIP");
  assert.match((await filesDownload).suggestedFilename(), /zip$/);
  await click("Voltar para Ponto");
  for (const [area, name] of [
    ["Pendências", "13-pendencias"],
    ["Histórico", "14-historico"],
    ["Conferência semanal", "15-conferencia"],
    ["Estatísticas", "16-estatisticas"],
  ]) {
    await click(area);
    await shot(name);
    if (area === "Estatísticas") {
      const dl = page.waitForEvent("download");
      await click("Exportar CSV");
      assert.match((await dl).suggestedFilename(), /csv$/);
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.locator(".time-print").isVisible(), true);
      await page.pdf({ path: out + "/relatorio-jornada.pdf", preferCSSPageSize: true });
      await page.emulateMedia({ media: "screen" });
    }
    await click("Voltar para Ponto");
  }
  await page.reload();
  await click("Ponto");
  assert.equal(await page.locator(".time-pair strong").last().innerText(), "17:02");
  await click("Digitalizar comprovante");
  await page.locator("input[type=file][multiple]").setInputFiles(files[0]);
  await click("Reconhecer texto");
  await page.getByText(/Leitura concluída/).waitFor({ timeout: 40000 });
  assert.equal(await label("Horário confirmado").inputValue(), "17:04");
  await page.getByText("Possível duplicidade", { exact: true }).waitFor();
  await click("Confirmar e salvar");
  await page.getByText("Escolha como tratar a possível duplicidade.").waitFor();
  await click("Cancelar importação");
  await page.locator("input[type=file][multiple]").setInputFiles(files[1]);
  await click("Reconhecer texto");
  await page.getByRole("button", { name: /Cancelar OCR/ }).click();
  await button("Reconhecer texto").waitFor();
  await click("Cancelar importação");
  await click("Voltar para Ponto");
  const blank = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 160;
    c.height = 100;
    const g = c.getContext("2d");
    g.fillStyle = "white";
    g.fillRect(0, 0, 160, 100);
    return c.toDataURL().split(",")[1];
  });
  await click("Digitalizar comprovante");
  await page
    .locator("input[type=file][multiple]")
    .setInputFiles({ name: "ilegivel.png", mimeType: "image/png", buffer: Buffer.from(blank, "base64") });
  await click("Reconhecer texto");
  await page.getByText(/Leitura parcial/).waitFor({ timeout: 40000 });
  assert.equal(await label("Data confirmada").inputValue(), "");
  assert.equal(await label("Horário confirmado").inputValue(), "");
  await click("Cancelar importação");
  await click("Voltar para Ponto");
  await click("Calendário");
  await shot("17-calendario");
  await click("Ponto");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("18-escuro");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1280, height: 880 });
  await shot("19-desktop");
  for (const [width, height] of [
    [320, 650],
    [896, 414],
    [460, 900],
  ]) {
    await page.setViewportSize({ width, height });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.setViewportSize({ width: 414, height: 896 });
  await page.addStyleTag({ content: "html{font-size:125%}" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await click("Abrir ajustes");
  await click(/Dados e armazenamento/, page.getByRole("dialog"));
  await label("Formato do backup").selectOption("zip");
  const zip = page.waitForEvent("download");
  await click("Exportar backup ZIP");
  const archive = await zip;
  await archive.saveAs(".work/ponto-backup.zip");
  await page.locator("input[type=file]").setInputFiles(".work/ponto-backup.zip");
  await page.getByText(/2 jornadas · 2 comprovantes · 2 fotografias/).waitFor();
  await click("Substituir dados");
  await page.getByText("Backup importado.").waitFor();
  await click("Fechar painel");
  await settings();
  await page.getByText("Ativar Controle de Ponto Pessoal", { exact: true }).click();
  await click("Salvar ajustes de ponto");
  await page.getByText("Preferências de ponto salvas.").waitFor();
  await click("Fechar painel");
  assert.equal(await button("Ponto").count(), 0);
  await settings();
  await page.getByText("Ativar Controle de Ponto Pessoal", { exact: true }).click();
  await click("Salvar ajustes de ponto");
  await page.getByText("Preferências de ponto salvas.").waitFor();
  await click("Fechar painel");
  await click("Ponto");
  assert.equal(await page.locator(".time-pair strong").last().innerText(), "17:02");
  assert.deepEqual(errors, []);
  console.log("Cenários de Ponto concluídos.");
} catch (e) {
  if (page) {
    console.log((await page.locator("body").innerText()).slice(-1400));
  }
  throw e;
} finally {
  await b?.close();
  await new Promise((r) => server.close(r));
}
