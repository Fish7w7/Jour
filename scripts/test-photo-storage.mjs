// Run against the production export, using an isolated browser context and synthetic receipts.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { emptyTracker } from "../lib/time-model.ts";
import { defaultPreferences } from "../lib/schedule.ts";
import { timeStatistics } from "../lib/time-statistics.ts";

const name = process.env.JOUR_BROWSER || "chromium";
const engine = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright")[name];
let offline = false, ocrRequests = 0;
const server = createServer(async (req, res) => {
  if (offline) return req.socket.destroy();
  const path = new URL(req.url, "http://localhost").pathname;
  if (path.startsWith("/ocr-v1/")) ocrRequests++;
  const file = path === "/" ? "/index.html" : path;
  try {
    const bytes = await readFile("out" + file);
    res.writeHead(200, { "Content-Type": ({ ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".webmanifest": "application/manifest+json" })[extname(file)] || "application/octet-stream" }).end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const url = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  await mkdir(".work", {recursive:true});
  const profile = await mkdtemp(resolve(".work/jr-"));
  const context = await engine.launchPersistentContext(resolve(profile), { executablePath: name === "chromium" ? process.env.CHROMIUM_PATH : undefined, viewport: { width: 414, height: 896 }, isMobile: true, hasTouch: true,
    locale: "pt-BR", timezoneId: "America/Sao_Paulo", reducedMotion: "reduce", colorScheme: name === "webkit" ? "dark" : "light" });
  browser = context;
  await context.addInitScript(() => {
    window.withData = async (mode, action) => {
      const db = await new Promise((resolve, reject) => { const req = indexedDB.open("rotina-aprendiz", 1);
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction("local", mode), store = tx.objectStore("local");
          const get = store.get("preferences"); let value;
          get.onsuccess = () => { value = action(store, get.result); };
          tx.oncomplete = () => resolve(value); tx.onabort = () => reject(tx.error);
        });
      } finally { db.close(); }
    };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (key === "preferences" && window.failNextCommit) {
        window.failNextCommit = false;
        throw new DOMException("Quota de teste", "QuotaExceededError");
      }
      return put.apply(this, arguments);
    };
  });
  const other = await context.newPage(), page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => d.accept());
  await page.goto(url);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {polling:150, timeout:15000}).catch(async error => {
    console.log(await page.evaluate(async () => ({ active: (await navigator.serviceWorker.getRegistration())?.active?.state,
      caches: await caches.keys(), title: document.title, registration: await navigator.serviceWorker.register("/sw.js").then(r => r.scope, e => e.message) })));
    throw error;
  });
  await other.goto(url); await page.bringToFront();
  const images = [];
  for (let i = 0; i < 7; i++) {
    const base64 = await page.evaluate(i => {
      const c = document.createElement("canvas"); c.width = 1000; c.height = 340;
      const g = c.getContext("2d"); g.fillStyle = "white"; g.fillRect(0,0,1000,340);
      g.fillStyle = "#111"; g.font = "34px monospace";
      ["COMPROVANTE DE REGISTRO DE PONTO", "HOSPITAL DE EXEMPLO", "NSR: 000000" + i,
       "PIS: XXXXXXXXXXX  03/12/2026 13:0" + i, "DOCUMENTO FICTICIO"].forEach((s,n) => g.fillText(s,30,54 + n * 56));
      return c.toDataURL().split(",")[1];
    }, i);
    images.push(Buffer.from(base64,"base64"));
  }
  const date = "2026-12-03", at = date + "T20:00:00.000Z";
  const ids = Array.from({length:4}, () => crypto.randomUUID());
  const tracking = { ...structuredClone(emptyTracker), config: { ...emptyTracker.config, enabled: true, startDate: date },
    days: { [date]: { title: "Jornada fictícia", shift: emptyTracker.config.shift, checked: at, attachment: ids[0],
      entry: { time: "13:02", source: "Manual", checked: at }, exit: { time: "17:00", source: "Rápido" },
      history: [{ at, action: "Conferência", reason: "Exemplo" }] } }, reviews: { "2026-11-30": at } };
  for (const [i,id] of ids.entries()) {
    tracking.receipts[id] = { id, date, time: "13:0" + i, side: "entry", nsr: "000000" + i, added: at,
      hash: createHash("sha256").update(images[i]).digest("hex"), size: images[i].length, mime: "image/png",
      photo: i !== 3, checked: i === 0, linked: i === 0, readDate: date, readTime: "13:0" + i, reason: "Exemplo",
      ...(i === 0 ? { resolution: { personal: "13:02", proof: "13:00", choice: "accepted" } } : {}) };
  }
  await page.evaluate(({p, files}) => withData("readwrite", store => {
    store.put(p, "preferences");
    for (const [id, s] of files) store.put(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], {type:"image/png"}), "receipt:" + id);
  }), { p: { ...defaultPreferences, tracking }, files: ids.slice(0,2).map((id,i) => [id, images[i].toString("base64")]) });
  await page.reload();
  const get = () => page.evaluate(() => withData("readonly", (store,p) => {
    const value = {p, files:{}};
    for (const id of Object.keys(p.tracking.receipts)) {
      const req = store.get("receipt:" + id); req.onsuccess = () => { if (req.result) value.files[id] = req.result.size; };
    }
    return value;
  }));
  const original = await get();
  const btn = name => page.getByRole("button", {name, exact: true});
  const click = name => btn(name).click();
  const settings = () => page.getByRole("button", {name:/^Abrir ajustes/}).click();
  const center = async () => { await settings(); await page.locator("#settings-link-backup").click(); await page.locator(".storage-total").waitFor(); };
  const close = () => click("Fechar painel");
  const output = "docs/screenshots/data-storage";
  if (process.env.JOUR_CAPTURES) await mkdir(output, {recursive:true});
  const shot = async (file, locator) => {
    if (!process.env.JOUR_CAPTURES || (name === "webkit") !== (file === "central-escura")) return;
    if (locator) await locator.scrollIntoViewIfNeeded();
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0,0); });
    const target = file === "politica" ? page.locator("details").filter({has:policy}) : page;
    await target.screenshot({path: output + "/" + file + ".png", scale:"css"});
  };
  const readDownload = async action => {
    const [dl] = await Promise.all([page.waitForEvent("download"), action()]);
    return readFile(await dl.path());
  };
  const upload = (bytes, type, filename) => ({ name:filename, mimeType:type, buffer:bytes });
  const restore = async bytes => {
    await page.locator(".backup-picker input").setInputFiles(upload(bytes,"application/zip","ficticio.zip"));
    await page.getByText("Backup válido. Restaurar dados?").waitFor();
  };
  const entry = () => page.getByRole("button", {name:"Ponto",exact:true}).click();
  const openProof = i => page.locator(".proof-open").filter({hasText:"13:0" + i}).first().click();
  await center();
  await shot(name === "webkit" ? "central-escura" : "central");
  const json = JSON.parse(await readDownload(() => click("Exportar backup JSON")));
  assert.equal(json.preferences.tracking.receipts[ids[0]].absence, "omitted");
  await page.getByLabel("Formato do backup").selectOption("zip");
  const zip = await readDownload(() => click("Exportar backup ZIP"));
  const archive = unzipSync(zip); assert.equal(Object.keys(archive).length, 3);
  assert.equal(JSON.parse(new TextDecoder().decode(archive["jour.json"])).preferences.tracking.receipts[ids[2]].absence, "unavailable");
  await restore(zip);
  await shot("revisao-backup", btn("Mesclar dados"));
  await click("Cancelar"); await close();
  await settings(); await page.getByRole("searchbox").fill("somente dados");
  await page.locator("#result-tracking-retention").click();
  const policy = page.locator("#tracking-retention select");
  const toleranceTops = await page.locator(".shift-fields").first().locator("input[type=number]").evaluateAll(fields => fields.map(f=>f.getBoundingClientRect().top));
  assert.ok(Math.abs(toleranceTops[0]-toleranceTops[1]) < 1);
  await page.setViewportSize({width:320,height:760});
  const narrow = await page.locator(".shift-fields").first().locator("input[type=number]").evaluateAll(fields => fields.map(f => f.getBoundingClientRect().left));
  assert.ok(Math.abs(narrow[0]-narrow[1]) < 1);
  await page.setViewportSize({width:414,height:896});
  assert.equal(await policy.inputValue(), "photo"); await policy.selectOption("ask");
  await shot("politica", policy); await click("Salvar ajustes de ponto");
  await page.getByText("Preferências de ponto salvas.").waitFor(); await close();
  assert.deepEqual((await get()).files, original.files);
  async function report() {
    await click("Estatísticas");
    const csv = await readDownload(() => click("Exportar CSV"));
    await page.emulateMedia({media:"print"});
    const text = await page.locator(".time-print").innerText();
    assert.match(text, /Acompanhamento pessoal/i);
    if (name === "chromium") assert.equal((await page.pdf()).subarray(0,5).toString(), "%PDF-");
    await page.emulateMedia({media:"screen"}); await click("Voltar para Ponto");
    return {csv:csv.toString("utf8"), text};
  }
  await entry(); const initialReport = await report(); await click("Comprovantes");
  console.log(name + ": backup e política verificados");
  await openProof(2); await page.getByText("Fotografia indisponível", {exact:true}).waitFor();
  assert.equal(await btn("Remover fotografia").count(),0); await close();
  await openProof(0); await click("Remover fotografia");
  await shot("remocao-individual", btn("Confirmar remoção")); await click("Cancelar");
  assert.deepEqual((await get()), {...original, p:{...original.p, tracking:{...original.p.tracking, config:(await get()).p.tracking.config}}});
  await click("Remover fotografia"); await page.evaluate(() => {window.failNextCommit = true;});
  await click("Confirmar remoção"); await page.getByText(/A fotografia não foi removida/).waitFor();
  assert.equal((await get()).p.tracking.receipts[ids[0]].photo,true);
  assert.deepEqual((await get()).files, original.files);
  await click("Confirmar remoção"); await page.getByText("Fotografia removida", {exact:true}).waitFor();
  const removed = await get(), after = removed.p.tracking.receipts[ids[0]];
  const {absence,storageHistory,...rest} = after;
  assert.equal(absence, "removed"); assert.equal(storageHistory.length,1);
  assert.deepEqual({...rest,photo:true},tracking.receipts[ids[0]]);
  assert.deepEqual(removed.p.tracking.days,tracking.days); assert.deepEqual(removed.p.tracking.reviews,tracking.reviews);
  const stats = p => timeStatistics(p,date,date,date,"18:00").stats;
  assert.deepEqual(stats(removed.p),stats(original.p)); assert.equal(removed.files[ids[0]],undefined);
  console.log(name + ": remoção e rollback verificados");
  await shot("sem-fotografia",page.getByText("Fotografia removida",{exact:true}));
  await close();
  await other.evaluate(id => withData("readwrite",store => store.delete("receipt:"+id)),ids[1]);
  await center(); await restore(zip); await click("Mesclar dados"); await page.getByText("Backup mesclado.").waitFor();
  assert.equal((await get()).files[ids[0]],undefined); assert.equal((await get()).files[ids[1]],original.files[ids[1]]); await close();
  await openProof(0);
  await page.getByLabel("Adicionar fotografia").setInputFiles(upload(images[4],"image/png","nova.png"));
  await click("Confirmar fotografia"); await page.getByText("Fotografia reanexada",{exact:true}).waitFor();
  const attached = (await get()).p.tracking.receipts[ids[0]];
  assert.equal(attached.hash,after.hash); assert.notEqual(attached.attachedImage.hash,attached.hash);
  assert.equal(attached.time,after.time); assert.equal(attached.checked,true); assert.deepEqual(attached.resolution,after.resolution);
  assert.equal(ocrRequests,0);
  await page.getByText("Editar informações",{exact:true}).click();
  console.log(name + ": releitura explícita");
  await click("Reler fotografia anexada");
  await page.getByText(/Compare a nova leitura/).waitFor({timeout:120000});
  assert.equal(await page.getByLabel("Horário confirmado").inputValue(),"13:04");
  await click("Descartar nova leitura"); assert.deepEqual((await get()).p.tracking.receipts[ids[0]],attached);
  await close(); await click("Gerenciar fotografias");
  const checks = page.locator(".photo-rows input");
  await checks.first().waitFor(); assert.equal(await checks.first().isChecked(),false);
  await checks.first().check(); await page.getByText("Filtrar fotografias",{exact:true}).click();
  await page.getByLabel("Conferência",{exact:true}).selectOption("checked");
  assert.equal(await checks.count(),1); assert.equal(await checks.first().isChecked(),false);
  await page.getByLabel("Conferência",{exact:true}).selectOption(""); await page.getByText("Filtrar fotografias",{exact:true}).click();
  await click("Selecionar todos os resultados (2)");
  await click("Remover fotografias selecionadas"); await shot("lote",btn("Confirmar remoção"));
  const selective = unzipSync(await readDownload(() => click("Exportar fotografias em ZIP")));
  assert.equal(Object.keys(selective).length,2); assert.equal(selective["jour.json"],undefined);
  const beforeConflict = await get();
  await other.evaluate(id => withData("readwrite",(store,p) => { p.tracking.receipts[id].reason = "Atualizado em outra aba"; store.put(p,"preferences"); }),ids[1]);
  await click("Confirmar remoção"); await page.getByText(/A remoção não foi concluída/).waitFor();
  assert.deepEqual((await get()).files,beforeConflict.files);
  // A second tab can replace or delete a selected file between review and confirmation.
  await click("Selecionar todos os resultados (2)"); await click("Remover fotografias selecionadas");
  const substitute = { hash:createHash("sha256").update(images[5]).digest("hex"), size:images[5].length, mime:"image/png" };
  await other.evaluate(({id,image,bytes}) => withData("readwrite",(store,p) => {
    p.tracking.receipts[id].attachedImage = image;
    store.put(p,"preferences"); store.put(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:image.mime}),"receipt:"+id);
  }),{id:ids[1],image:substitute,bytes:images[5].toString("base64")});
  await click("Confirmar remoção"); await page.getByText(/A fotografia mudou ou ficou indisponível/).waitFor();
  assert.equal((await get()).files[ids[1]],images[5].length); assert.equal((await get()).files[ids[0]],images[4].length);
  await click("Selecionar todos os resultados (2)"); await click("Remover fotografias selecionadas");
  await other.evaluate(id => withData("readwrite",(store,p) => {delete p.tracking.receipts[id];store.put(p,"preferences");store.delete("receipt:"+id);}),ids[1]);
  await click("Confirmar remoção"); await page.getByText(/A fotografia mudou ou ficou indisponível/).waitFor();
  assert.equal((await get()).files[ids[0]],images[4].length);
  await click("Selecionar todos os resultados (1)"); await click("Remover fotografias selecionadas");
  await other.evaluate(() => withData("readwrite",(store,p) => {p.density="compact";store.put(p,"preferences");}));
  await click("Confirmar remoção");
  await page.getByText(/fotografia removida/).waitFor();
  assert.deepEqual((await get()).files,{}); assert.equal((await get()).p.density,"compact"); await close();
  await click("Voltar para Ponto"); await click("Digitalizar comprovante");
  await page.locator("input[type=file][multiple]").setInputFiles([4,5].map(i => upload(images[i],"image/png","lote-" + i + ".png")));
  for (const i of [4,5]) {
    await click("Preencher manualmente");
    await page.getByLabel("Data confirmada").fill("2026-12-02");
    await page.getByLabel("Horário confirmado").fill("14:0" + i);
    if (i === 4) {
      assert.equal(await btn("Confirmar e salvar").isDisabled(),true);
      await page.getByLabel("Armazenamento do lote").selectOption("data");
      // The first image matches the reattached evidence. Use the explicit duplicate path.
      if (await page.getByLabel("Resolver duplicidade").count()) {
        await page.getByLabel("Resolver duplicidade").selectOption("both");
        await page.getByLabel("Motivo ou observação").fill("Outro comprovante fictício");
      }
      await shot("digitalizacao-somente-dados",btn("Confirmar e salvar"));
      await page.evaluate(() => {window.failNextCommit = true;}); await click("Confirmar e salvar");
      await page.getByText(/A gravação falhou/).waitFor();
      assert.equal(Object.keys((await get()).p.tracking.receipts).length,3);
    } else {
      assert.equal(await page.getByLabel("Armazenamento deste comprovante").inputValue(),"data");
      await page.getByLabel("Armazenamento deste comprovante").selectOption("photo");
    }
    await click("Confirmar e salvar");
    if (i === 4) await page.getByText("Imagem 2 de 2",{exact:true}).waitFor();
  }
  await page.getByText(/2 de 2 comprovantes salvos · 1 fotografia mantida/).waitFor();
  const scanned = await get(); assert.equal(Object.keys(scanned.files).length,1);
  const one = Object.values(scanned.p.tracking.receipts).find(r => r.time === "14:04");
  assert.equal(one.absence,"data-only"); assert.equal(scanned.files[one.id],undefined);
  await settings(); await page.getByRole("searchbox").fill("retenção"); await page.locator("#result-tracking-retention").click();
  await policy.selectOption("data"); await click("Salvar ajustes de ponto"); await page.getByText("Preferências de ponto salvas.").waitFor(); await close();
  await click("Importar mais imagens"); await page.locator("input[type=file][multiple]").setInputFiles(upload(images[6],"image/png","individual.png"));
  await click("Preencher manualmente"); await page.getByLabel("Data confirmada").fill(date); await page.getByLabel("Horário confirmado").fill("15:06");
  assert.equal(await page.getByLabel("Armazenamento deste comprovante").inputValue(),"data"); await click("Confirmar e salvar");
  await page.getByText("Comprovante salvo!",{exact:true}).waitFor();
  const single = await get(); assert.equal(Object.values(single.p.tracking.receipts).find(r => r.time === "15:06").absence,"data-only");
  assert.deepEqual(single.files,scanned.files);
  await center(); await restore(zip); await click("Substituir dados"); await page.getByText("Backup importado.").waitFor();
  assert.deepEqual((await get()).files,original.files); await close();
  console.log(name + ": lote e substituição verificados");
  offline = true; if (name === "chromium") await context.setOffline(true);
  await page.reload(); await center(); await click("Gerenciar fotografias");
  await click("Selecionar todos os resultados (2)"); await click("Remover fotografias selecionadas"); await click("Confirmar remoção");
  await page.getByText(/fotografias removidas/).waitFor();
  assert.deepEqual((await get()).files,{}); assert.deepEqual((await get()).p.tracking.days,original.p.tracking.days);
  await click("Voltar para Dados e armazenamento"); await page.getByLabel("Formato do backup").selectOption("zip");
  const emptyZip = unzipSync(await readDownload(() => click("Exportar backup ZIP")));
  assert.deepEqual(Object.keys(emptyZip),["jour.json"]);
  await close(); await entry(); assert.deepEqual(await report(),initialReport);
  assert.deepEqual(errors,[]); console.log(name + ": rollback, concorrência, OCR, backup, lote, preservação e remoção offline verificados.");
} finally { await browser?.close(); server.closeAllConnections(); server.close(); }
