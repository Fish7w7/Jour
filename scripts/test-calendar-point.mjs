// Uses the production export, synthetic preferences, and isolated browser profiles.
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { emptyTracker } from "../lib/time-model.ts";
import { defaultPreferences } from "../lib/schedule.ts";

const name = process.env.JOUR_BROWSER || "chromium";
const engine = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright")[name];
const screenshotDir = "docs/screenshots/calendar-point";
let offline = false, ocrRequests = 0;
const server = createServer(async (req, res) => {
  if (offline) return req.socket.destroy();
  const path = new URL(req.url, "http://localhost").pathname;
  if (path.startsWith("/ocr-v1/")) ocrRequests++;
  const file = path === "/" ? "/index.html" : path;
  try {
    const bytes = await readFile("out" + file);
    const mime = { ".js":"text/javascript", ".css":"text/css", ".html":"text/html", ".png":"image/png", ".webmanifest":"application/manifest+json" };
    res.writeHead(200, { "Content-Type":mime[extname(file)] || "application/octet-stream" }).end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0,"127.0.0.1",done));
const url = "http://127.0.0.1:" + server.address().port + "/";
const date = "2026-12-03", stamp = date + "T21:01:00.000Z";
const id = () => crypto.randomUUID();
const events = [
  {id:id(), date, type:"appointment", title:"Visita fictícia", startTime:"12:30", endTime:"13:30"},
  {id:id(), date, type:"note", title:"Ler roteiro", notes:"Nota de demonstração"},
  {id:id(), date, type:"reminder", title:"Separar materiais", startTime:"15:10"},
];
const entryID = id(), otherID = id();
const settings = { defaultView:"month", lastView:"month", rememberView:true, rememberFilters:true, rememberWeekMode:true,
  lastWeekMode:"overview", showSummary:true, gestures:true, indicator:"dots", filters:["hospital","senac","holiday","personal"], colors:{} };
const p = {...structuredClone(defaultPreferences),calendar:settings,personalEvents:events, tracking: {
  ...structuredClone(emptyTracker), config:{...emptyTracker.config, enabled:true, startDate:"2026-12-02", retention:"data"},
}};
const journey = (title, entry, exit) => ({title,officialStart:"13:00",officialEnd:"17:00",shift:emptyTracker.config.shift,history:[],
  entry:entry ? {time:entry,source:"Manual"} : undefined, exit:exit ? {time:exit,source:"Manual"} : undefined});
p.tracking.days["2026-12-02"] = journey("Atividade prática 20","13:12");
let context;
try {
  await mkdir(".work",{recursive:true});
  context = await engine.launchPersistentContext(await mkdtemp(resolve(".work/jr-")), {
    executablePath:name === "chromium" ? process.env.CHROMIUM_PATH : undefined, viewport:{width:414,height:896},
    hasTouch:true,isMobile:true,locale:"pt-BR",timezoneId:"America/Sao_Paulo",reducedMotion:"reduce",colorScheme:"light",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [], prompts = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", async d => {prompts.push(d.message()); await d.accept();});
  const fixTime = async (time) => {
    await page.clock.setFixedTime(new Date(time));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  };
  const button = (label, scope = page) => scope.getByRole("button",{name:label,exact:typeof label === "string"});
  const tap = label => button(label).click();
  const tab = name => button(name, page.getByRole("navigation",{name:"Navegação principal"})).click();
  const close = () => tap("Fechar painel");
  const contrast = (selector, surface) => page.evaluate(({selector,surface}) => {
    const light = value => value.match(/\d+(\.\d+)?/g).slice(0,3)
      .map(number => Number(number)/255)
      .map(value => value <= .04045 ? value/.04045 * .0031308 : ((value+.055)/1.055)**2.4)
      .reduce((sum,value,i)=>sum+value*[.2126,.7152,.0722][i],0);
    const text = light(getComputedStyle(document.querySelector(selector)).color);
    const background = light(getComputedStyle(document.querySelector(surface)).backgroundColor);
    return (Math.max(text,background)+.05)/(Math.min(text,background)+.05);
  },{selector,surface});
  const shot = async label => {
    if (!process.env.JOUR_CAPTURES || (name === "webkit") !== (label === "escuro")) return;
    await page.evaluate(() => { document.activeElement?.blur(); document.querySelector("main").scrollTop=0; });
    await page.screenshot({path:screenshotDir+"/"+label+".png",scale:"css"});
  };
  await fixTime(date+"T15:15:00Z"); await page.goto(url);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined,{timeout:20000,polling:150});
  if (process.env.JOUR_CAPTURES) await mkdir(screenshotDir,{recursive:true});
  const images = [];
  for (let i=0;i<4;i++) {
    images.push(Buffer.from(await page.evaluate(i => {
      const c = document.createElement("canvas"); c.width=420; c.height=170;
      const g=c.getContext("2d");g.fillStyle="white";g.fillRect(0,0,c.width,c.height);g.fillStyle="#17242e";g.font="19px monospace";
      ["PONTO · HOSPITAL DE EXEMPLO",i === 0 ? "02/12/2026   13:12" : "03/12/2026   13:02","NSR 000001"+i,"DOCUMENTO FICTÍCIO"].forEach((line,n)=>g.fillText(line,18,30+n*35));
      return c.toDataURL().split(",")[1];
    },i),"base64"));
  }
  const receipt = (id, photo, day, time, nsr) => ({id,date:day,time,nsr,linked:true,checked:true,side:"entry",added:stamp,
    reason:"Fictício",photo,mime:"image/png",hash:createHash("sha256").update(photo ? images[0] : "comprovante sem foto").digest("hex"),size:images[0].length,
    ...(!photo && {absence:"data-only"})});
  const during = structuredClone(p);
  during.tracking.days[date] = journey("Atividade prática 21","13:02");
  during.tracking.receipts = {[entryID]:receipt(entryID,false,date,"13:02","0000001"), [otherID]:receipt(otherID,true,"2026-12-02","13:12","0000010")};
  const complete = structuredClone(during);
  complete.tracking.days[date].exit={time:"17:03",source:"Manual"};
  const put = async (prefs, time) => {
    if (time) await fixTime(time);
    await page.evaluate(({prefs,id,image}) => new Promise((ok,fail) => {
      const req = indexedDB.open("rotina-aprendiz",1);
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction("local","readwrite"),store=tx.objectStore("local");
        store.put(prefs,"preferences");
        if (prefs.tracking.receipts[id]?.photo) store.put(new Blob([Uint8Array.from(atob(image),char=>char.charCodeAt(0))],{type:"image/png"}),"receipt:"+id);
        tx.oncomplete=()=>{db.close();ok();};tx.onabort=()=>{db.close();fail(tx.error);};
      };
      req.onerror=()=>fail(req.error);
    }),{prefs,id:otherID,image:images[0].toString("base64")});
    await page.reload(); await button("Ponto",page.getByRole("navigation")).waitFor();
  };
  const calendar = () => page.locator(".jour-calendar");
  const cell = day => calendar().locator('.cal-day[data-press-date="'+day+'"]');
  const month = async (m,y) => {
    await button(/escolher mês e ano/i,calendar()).click();
    await page.getByLabel("Mês",{exact:true}).selectOption(String(m));await page.getByLabel("Ano",{exact:true}).fill(String(y));
    await tap("Ir para o período"); await page.getByRole("dialog").waitFor({state:"hidden"});
  };
  const readDownload = async action => {
    const [d] = await Promise.all([page.waitForEvent("download"),action()]);
    return readFile(await d.path(),"utf8");
  };

  await put(p); await tab("Calendário");
  assert.equal(await calendar().locator(".cal-day").count(),35);
  await cell(date).getAttribute("aria-current").then(value=>assert.equal(value,"date"));
  await cell(date).press("ArrowRight");
  assert.equal(await cell("2026-12-04").getAttribute("aria-pressed"),"true");
  assert.equal(await cell("2026-12-04").evaluate(node=>node===document.activeElement),true);
  await tap("Ir para hoje");
  await calendar().getByText("Simultâneo",{exact:false}).first().waitFor();
  await calendar().getByText("Sem horário",{exact:true}).waitFor();
  const selectedContrast = await contrast('.cal-day[aria-pressed="true"] .cal-number','.cal-day[aria-pressed="true"] .cal-number');
  assert.ok(selectedContrast >= 4.5, String(selectedContrast));
  await shot("mes");
  await month(2,2027); assert.equal(await calendar().locator(".cal-day").count(),28);
  await month(5,2027); assert.equal(await calendar().locator(".cal-day").count(),42);
  await tap("Ir para hoje");
  for (const label of ["Hospital","Senac","Feriado","Pessoal"]) {
    const filter=calendar().getByRole("group",{name:"Filtros por categoria"});
    const target=filter.getByRole("button",{name: new RegExp(label,"i")});
    await target.click();
  }
  await calendar().getByText("Ative uma categoria para ver os compromissos.").waitFor();
  await page.waitForFunction(() => new Promise(resolve => {
    const req = indexedDB.open("rotina-aprendiz",1);
    req.onsuccess = () => {
      const db=req.result, read=db.transaction("local").objectStore("local").get("preferences");
      read.onsuccess=()=>{ db.close(); resolve(read.result?.calendar?.filters.length === 0); };
      read.onerror=()=>{ db.close(); resolve(false); };
    };
    req.onerror=()=>resolve(false);
  }),undefined,{polling:150});
  await page.reload(); await tab("Calendário");
  await calendar().getByText("Ative uma categoria para ver os compromissos.").waitFor();
  await tap("Mostrar todas");
  await tap("Semana");await calendar().getByRole("region",{name:"Programação dos sete dias"}).waitFor();
  await shot("semana"); await tap("Por dia"); await calendar().getByRole("region",{name:"Programação do dia"}).waitFor();
  await tap("Ir para hoje"); assert.equal(await button("Por dia").getAttribute("aria-pressed"),"true");
  await calendar().locator(".time-cal").click();
  await page.locator(".time-shift").getByText("Antes do início previsto").waitFor(); await shot("ponto-antes");
  await tap("Voltar para Calendário");
  assert.equal(await button("Por dia").getAttribute("aria-pressed"),"true");
  await page.waitForFunction(() => document.activeElement?.matches(".time-cal"));
  await tap("Agenda");
  await shot("agenda");
  await tap("Adicionar à data"); await tap("Adicionar anotação");
  await page.getByLabel("Título").fill("Rascunho fictício"); await close();
  assert.match(prompts.at(-1),/Descartar/);
  await tap("Adicionar à data"); await tap("Adicionar anotação");
  await page.getByLabel("Título").fill("Plano de estudo");await tap("Salvar anotação");
  await button(/Plano de estudo/,calendar()).waitFor();
  await button(/Plano de estudo/,calendar()).click();await tap("Editar anotação");
  await page.getByLabel("Título").fill("Plano revisado");await tap("Salvar anotação");
  await button(/Plano revisado/,calendar()).waitFor();
  await tap("Mês"); await page.setViewportSize({width:1280,height:1000});
  await shot("calendario-desktop"); await page.setViewportSize({width:414,height:896});
  for (const mode of ["bars","backgrounds"]) {
    await put({...p,calendar:{...settings,indicator:mode,colors:{hospital:"lavender"}}});
    await tab("Calendário");
    await cell(date).locator(`.cal-marks[data-style="${mode}"]`).waitFor();
    assert.equal(await cell(date).locator(".cal-segments i").count(),2);
    assert.match(await cell(date).locator(".cal-marks small").innerText(),/^\+/);
    assert.match(await cell(date).locator('i[data-category="hospital"]').evaluate(node=>getComputedStyle(node).getPropertyValue("--category").trim()),/^#/);
  }
  await page.setViewportSize({width:320,height:760});await page.addStyleTag({content:"html{font-size:200%}"});
  const layout = await page.locator("main").evaluate(node => {
    const overflow = [...node.querySelectorAll("*")].filter(child => child.clientWidth && child.scrollWidth > child.clientWidth + 1)
      .slice(0,12).map(child => [child.tagName, child.getAttribute("class"), child.clientWidth, child.scrollWidth]);
    return { client:node.clientWidth, content:node.scrollWidth, overflow };
  });
  assert.ok(layout.content <= layout.client, JSON.stringify(layout));
  assert.equal(await calendar().locator(".cal-grid").evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(" ").length),7);
  await page.setViewportSize({width:414,height:896});

  await put(during,date+"T18:00:00Z");await tab("Ponto");
  await page.locator(".time-shift").getByText("Entrada registrada",{exact:true}).waitFor();
  await page.getByText("Comprovante associado",{exact:true}).waitFor(); await shot("ponto-durante");
  await page.getByLabel("Data da jornada").fill("2026-12-01");
  await page.locator(".shift-state").getByText("Anterior ao acompanhamento",{exact:true}).waitFor();
  await page.getByLabel("Data da jornada").fill("2026-12-08");
  await page.getByText("Jornada futura",{exact:true}).waitFor();
  assert.equal(await page.locator(".time-shift .shift-meter").count(),0);
  await put(complete,date+"T21:30:00Z");await tab("Ponto");
  await page.getByText("Jornada completa",{exact:true}).waitFor();await shot("ponto-completo");
  await tap("Comprovantes");await page.getByText("Fotografia não armazenada",{exact:false}).first().waitFor();
  await page.getByText("Fotografia original",{exact:false}).first().waitFor();
  await shot("biblioteca");await tap("Lista");
  await page.locator(".proof-open").filter({hasText:"13:02"}).click();assert.equal(await button("Remover fotografia").count(),0);
  await close();await tap("Voltar para Ponto");
  await tap("Histórico");await page.getByText("Dezembro de 2026",{exact:true}).waitFor();
  const historic=page.locator(".history-row").filter({hasText:"3 de dezembro de 2026"});
  await historic.click();await tap("Voltar para Histórico");
  assert.equal(await historic.evaluate(node=>node===document.activeElement),true);
  await tap("Voltar para Ponto");await tap("Pendências");
  await page.getByRole("heading",{name:"Saída pendente",exact:true}).waitFor();
  await tap("Voltar para Ponto");await tap("Conferência semanal");
  await page.getByText("Horários completos",{exact:false}).first().waitFor();
  await page.getByRole("progressbar",{name:"Conferência semanal"}).waitFor();
  await tap("Voltar para Ponto");await tap("Estatísticas");
  await page.locator(".stats-lead strong").getByText("4h01min",{exact:true}).waitFor();
  await page.locator(".stats-snapshot").getByText("Fotografias disponíveis",{exact:true}).waitFor();
  await shot("estatisticas");
  const csv = await readDownload(()=>tap("Exportar CSV"));
  assert.match(csv,/"Tempo registrado";"4h01min"/);
  assert.match(csv,/"Data";"Prevista";"Tolerância entrada\/saída \(min\)";"Entrada";"Saída";"Tempo";"Situação"/);
  assert.match(csv,/"03\/12\/2026";"13:00–17:00";"5\/5";"13:02";"17:03";"4h01min"/);
  await page.emulateMedia({media:"print"});
  assert.equal(await page.locator(".time-print").isVisible(),true);
  if (name==="chromium") assert.equal((await page.pdf()).subarray(0,5).toString(),"%PDF-");
  await page.emulateMedia({media:"screen"});
  await tap("Voltar para Ponto");await tap("Digitalizar comprovante");
  const upload = indices=>page.locator('input[type=file][multiple]').setInputFiles(indices.map(i=>({name:"sintetico-"+i+".png",mimeType:"image/png",buffer:images[i]})));
  const scan = async (day,time) => {
    await tap("Preencher manualmente");await page.getByLabel("Data confirmada").fill(day);
    await page.getByLabel("Horário confirmado").fill(time);
    await tap("Confirmar e salvar");
  };
  await upload([1]);await scan("2026-12-04","09:11");
  await page.getByText("Comprovante salvo!",{exact:true}).waitFor();
  await tap("Digitalizar outro comprovante");await upload([2,3]);await scan("2026-12-04","10:12");
  await page.getByText("Imagem 2 de 2",{exact:true}).waitFor();await scan("2026-12-04","10:13");
  await page.getByText("2 de 2 comprovantes salvos · 0 fotografias mantidas",{exact:true}).waitFor();

  await put({...complete, theme:"dark",density:"compact"});await tab("Ponto");await page.getByText("Jornada completa",{exact:true}).waitFor();
  const darkContrast = await contrast(".shift-state",".time-shift");
  assert.ok(darkContrast >= 4.5, String(darkContrast));
  await shot("escuro");
  await page.setViewportSize({width:320,height:760});
  await page.addStyleTag({content:"html{font-size:200%}"});
  assert.ok(await page.locator("main").evaluate(node=>node.scrollWidth<=node.clientWidth));
  offline=true; if(name==="chromium") await context.setOffline(true);
  await page.reload();await tab("Calendário"); await cell(date).waitFor();
  await tab("Ponto");await page.getByText("Jornada completa",{exact:true}).waitFor();
  assert.equal(ocrRequests,0);assert.deepEqual(errors,[]);
  console.log(name+": calendário, ponto, CSV, impressão, digitalização manual e offline verificados. Contraste: "
    + selectedContrast.toFixed(2) + " / " + darkContrast.toFixed(2));
} finally { await context?.close();server.closeAllConnections();server.close(); }
