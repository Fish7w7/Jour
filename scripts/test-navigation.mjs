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
const screenshotDir = "docs/screenshots/navigation";
const routed = process.env.JOUR_ROUTE_EXPORT === "1";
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
if (!routed) await new Promise(done => server.listen(0,"127.0.0.1",done));
const url = routed ? "http://localhost/" : "http://127.0.0.1:" + server.address().port + "/";
const date = "2026-12-03", proofID = crypto.randomUUID();
const fixtures = {
  ...structuredClone(defaultPreferences),
  tracking:{...structuredClone(emptyTracker),config:{...emptyTracker.config,enabled:true,startDate:"2026-12-02"},
    days:{[date]:{title:"Atividade prática 21",officialStart:"13:00",officialEnd:"17:00",shift:emptyTracker.config.shift,history:[],
      entry:{time:"13:02",source:"Manual"},exit:{time:"17:03",source:"Manual"}},
      "2026-12-02":{title:"Atividade prática 20",officialStart:"13:00",officialEnd:"17:00",shift:emptyTracker.config.shift,history:[],
        entry:{time:"13:00",source:"Manual"},exit:{time:"17:00",source:"Manual"}}},
    receipts:{[proofID]:{id:proofID,date,time:"13:02",nsr:"0012345",side:"entry",hash:"b".repeat(64),mime:"image/png",size:100,
      photo:false,absence:"data-only",linked:true,checked:true,added:date+"T20:00:00.000Z",reason:"Exemplo fictício"}}},
  personalEvents:[{id:crypto.randomUUID(),date,type:"appointment",title:"Revisar plano de estudos",startTime:"12:30",endTime:"13:10"}],
};
let context;
try {
  await mkdir(".work",{recursive:true});
  context = await engine.launchPersistentContext(await mkdtemp(resolve(".work/jr-")), {
    executablePath:name === "chromium" ? process.env.CHROMIUM_PATH : undefined, viewport:{width:414,height:896},
    hasTouch:true,isMobile:true,locale:"pt-BR",timezoneId:"America/Sao_Paulo",reducedMotion:"reduce",colorScheme:"light",
    serviceWorkers:routed ? "block" : "allow",
  });
  if (routed) await context.route(url + "**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith("/ocr-v1/")) ocrRequests++;
    try { await route.fulfill({ path: "out" + (path === "/" ? "/index.html" : path) }); }
    catch { await route.fulfill({ status:404 }); }
  });
  const page = await context.newPage();
  const errors=[];
  page.setDefaultTimeout(9500);
  page.on("pageerror", error=>errors.push(error.message));
  await page.clock.setFixedTime(new Date(date+"T20:10:00Z"));
  await page.goto(url);
  if (!routed) await page.waitForFunction(()=>!!navigator.serviceWorker.controller,undefined,{polling:150,timeout:20000});
  assert.equal(ocrRequests,0);
  const nav=page.getByRole("navigation",{name:"Navegação principal"});
  const btn=(label, scope=page)=>scope.getByRole("button",{name:label,exact:typeof label==="string"});
  const tap=(label,scope)=>btn(label,scope).click();
  const screen=label=>page.getByRole("heading",{name:label,level:1,exact:true});
  const sheet=page.getByRole("dialog");
  const back=()=>page.evaluate(()=>history.back());
  const selected=()=>nav.locator('[aria-current="page"]').innerText();
  const focus=selector=>page.waitForFunction(selector=>document.activeElement?.matches(selector),selector);
  const put=async value=>{
    await page.evaluate(value=>new Promise((resolve,reject)=>{
      const req=indexedDB.open("rotina-aprendiz",1);
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction("local","readwrite");tx.objectStore("local").put(value,"preferences");
        tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
      };req.onerror=()=>reject(req.error);
    }),value);
    await page.reload();
  };
  if (process.env.JOUR_CAPTURES) await mkdir(screenshotDir,{recursive:true});
  const shot=async label=>{
    if(!process.env.JOUR_CAPTURES || (name==="webkit") !== (label==="escuro")) return;
    await page.evaluate(()=>{document.activeElement?.blur();document.querySelector("main")?.scrollTo(0,0);});
    await page.screenshot({path:screenshotDir+"/"+label+".png",scale:"css"});
  };
  const layout=async(width,height,rail)=>{
    await page.setViewportSize({width,height});
    await page.waitForFunction(rail=>getComputedStyle(document.querySelector(".app-chrome")).display===(rail?"flex":"contents"),rail);
    assert.equal(await nav.count(),1);
  };
  const reflow=async scope=>{
    const measure=await scope.evaluate(el=>({actual:el.scrollWidth,available:el.clientWidth}));
    assert.ok(measure.actual <= measure.available+1,JSON.stringify(measure));
  };
  await nav.waitFor();
  assert.equal(await nav.getByRole("button").count(),3);
  const dock = await nav.boundingBox(), content=await page.locator("main").boundingBox();
  assert.ok(dock.y >= content.y + content.height - 1);
  // The compact dock is a floating capsule with a filled selection, not an edge-to-edge bar.
  const capsule = await page.locator(".tab-bar").evaluate(node => {
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    return { left:box.left, right:innerWidth - box.right, bottom:innerHeight - box.bottom, radius:parseFloat(style.borderRadius),
      shadow:style.boxShadow, selected:getComputedStyle(node.querySelector('[aria-current="page"]')).backgroundColor };
  });
  assert.ok(capsule.left >= 8 && capsule.right >= 8 && capsule.bottom >= 8 && capsule.radius >= 16, JSON.stringify(capsule));
  assert.notEqual(capsule.shadow,"none");
  assert.notEqual(capsule.selected,"rgba(0, 0, 0, 0)");
  if(name==="chromium") await page.keyboard.press("Tab");
  else await page.locator(".skip-main").focus();
  await focus(".skip-main");
  await page.keyboard.press("Enter");await focus("main");
  await btn("Hoje",nav).focus();
  assert.ok(await btn("Hoje",nav).evaluate(el=>el.matches(":focus-visible") && getComputedStyle(el).outlineStyle==="solid"));
  await put(fixtures);await btn("Ponto",nav).waitFor();
  assert.equal(await nav.getByRole("button").count(),4);
  await shot("mobile");

  // The contextual return retains the inspected date, scroll position and the originating focus.
  const friday=page.locator(".routine-week button").filter({has:page.locator("strong",{hasText:/^2$/})});
  await friday.click();
  const inspected=page.getByRole("heading",{level:1,name:/2 de dezembro/});
  await inspected.waitFor();
  assert.equal(await screen("Hoje").count(),0);
  const point=page.locator(".routine-punch button").first();
  await point.click();await screen("Ponto pessoal").waitFor();
  assert.equal(await page.getByLabel("Data da jornada").inputValue(),"2026-12-02");
  await back();await inspected.waitFor();
  assert.equal(await friday.getAttribute("aria-pressed"),"true");
  await focus(".routine-punch button");
  await tap("Voltar para hoje");
  await screen("Hoje").waitFor();
  await layout(414,740,false);
  const main = page.locator("main");
  const normalTop = (await main.boundingBox()).y;
  await main.evaluate(node=>node.scrollTop=130);
  await page.waitForFunction(()=>document.querySelector(".app-frame").hasAttribute("data-compact-header"));
  // Scrolling must not resize the header, or the content moves under the finger.
  assert.equal((await main.boundingBox()).y, normalTop);
  const top = await main.evaluate(node=>node.scrollTop);
  await tap("Datas",nav);await screen("Datas").waitFor();
  const contract = page.locator(".contract-overview");
  await contract.getByRole("progressbar").waitFor();
  assert.equal(await contract.getByText("Término",{exact:true}).isVisible(),false);
  await contract.getByText("Detalhes do contrato",{exact:true}).click();
  await contract.getByText("Término",{exact:true}).waitFor();
  await tap("Hoje",nav);await screen("Hoje").waitFor();
  await page.waitForFunction(top=>Math.abs(document.querySelector("main").scrollTop-top)<3,top);
  await main.evaluate(node=>node.scrollTop=0);
  await page.waitForFunction(()=>!document.querySelector(".app-frame").hasAttribute("data-compact-header"));
  await tap("Ver comprovante associado");await screen("Comprovantes").waitFor();
  await tap("Voltar para Hoje");await screen("Hoje").waitFor();

  await tap("Calendário",nav);
  await tap("Semana");await tap("Por dia");
  const filter = btn("Pessoal",page.getByRole("group",{name:"Filtros por categoria"}));
  await filter.click();assert.equal(await filter.getAttribute("aria-pressed"),"false");
  await tap("Datas",nav);await tap("Calendário",nav);
  assert.equal(await filter.getAttribute("aria-pressed"),"false");
  await btn("Semana",page.getByRole("group",{name:"Visualização do calendário"})).focus();
  for(const width of [1024,1088,1280,1600,414]){
    await layout(width,900,width>=1088);
    assert.equal(await selected(),"Calendário");
    assert.equal(await btn("Por dia").getAttribute("aria-pressed"),"true");
    assert.equal(await filter.getAttribute("aria-pressed"),"false");
    await focus('.cal-modes [aria-pressed="true"]');
  }
  await page.locator(".time-cal").click();await screen("Ponto pessoal").waitFor();
  await tap("Voltar para Calendário");await screen("Calendário").waitFor();
  await focus(".time-cal");assert.equal(await btn("Por dia").getAttribute("aria-pressed"),"true");
  assert.equal(await filter.getAttribute("aria-pressed"),"false");await filter.click();
  await tap("Mês");await shot("calendario");
  const monthly = page.locator(".cal-summary");
  await monthly.getByText("Dias no Hospital",{exact:true}).waitFor();
  assert.equal(await monthly.getByText("Dias com programação oficial",{exact:true}).isVisible(),false);
  await monthly.getByText("Mais do período",{exact:true}).click();
  await monthly.getByText("Dias com programação oficial",{exact:true}).waitFor();
  await layout(1360,900,true);await shot("lateral");

  await tap(/Abrir ajustes/);
  await page.locator("#settings-link-appearance").click();
  await page.getByRole("radio",{name:"Lavanda",exact:true}).press("Space");
  await sheet.getByText("Alterações ainda não salvas.").waitFor();
  await layout(375,812,false);await layout(1088,900,true);
  await sheet.getByText("Alterações ainda não salvas.").waitFor();
  await back();await sheet.getByText("Descartar alterações?",{exact:true}).waitFor();
  await tap("Continuar editando",sheet);await sheet.getByText("Alterações ainda não salvas.").waitFor();
  await back();await sheet.getByText("Descartar alterações?",{exact:true}).waitFor();
  await tap("Descartar e sair",sheet);
  await sheet.getByRole("heading",{name:"Ajustes",exact:true}).waitFor();
  await back();await sheet.waitFor({state:"hidden"});await focus(".settings-button");
  await tap(/Abrir ajustes/);await page.keyboard.press("Escape");await sheet.waitFor({state:"hidden"});

  await layout(414,896,false);
  if(name==="chromium"){
    await tap(/Abrir ajustes/);await sheet.getByRole("searchbox").focus();
    assert.ok(await page.evaluate(()=>matchMedia("(any-pointer: coarse)").matches));
    await page.evaluate(()=>{
      Object.defineProperty(visualViewport,"height",{configurable:true,value:innerHeight-280});
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await page.waitForFunction(()=>document.documentElement.hasAttribute("data-jour-keyboard"));
    assert.equal(await page.locator(".tab-dock").evaluate(el=>getComputedStyle(el).display),"none");
    assert.ok((await sheet.boundingBox()).height<=616);
    await page.evaluate(()=>{
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await page.waitForFunction(()=>!document.documentElement.hasAttribute("data-jour-keyboard"));
    await page.keyboard.press("Escape");await sheet.waitFor({state:"hidden"});
  }
  await tap("Ponto",nav);await screen("Ponto pessoal").waitFor();await shot("ponto");
  const Ponto=page.locator(".time-screen");
  await tap("Registro manual",Ponto);
  const timeField=sheet.locator('input[name="time"]');
  await timeField.fill("13:14");
  async function guard(accept) {
    const handled=page.waitForEvent("dialog");
    const requested=back();
    const prompt=await handled;assert.match(prompt.message(),/Descartar/);
    await (accept?prompt.accept():prompt.dismiss());await requested;
  }
  await guard(false);assert.equal(await timeField.inputValue(),"13:14");
  await guard(true);await sheet.waitFor({state:"hidden"});
  await tap("Digitalizar comprovante",Ponto);
  await page.locator(".scan-steps").waitFor();
  const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement("canvas");c.width=240;c.height=80;
    const g=c.getContext("2d");g.fillStyle="white";g.fillRect(0,0,240,80);g.fillStyle="black";g.fillText("Comprovante fictício",12,32);return c.toDataURL().split(",")[1];}),"base64");
  await page.locator('input[type=file][multiple]').setInputFiles({name:"ficticio.png",mimeType:"image/png",buffer:png});
  await page.getByText("Ajustar manualmente",{exact:true}).click();
  await tap("Girar 90°");
  await page.getByAltText("Imagem ajustada",{exact:true}).waitFor();
  await tap("Original");await page.getByAltText("Foto original",{exact:true}).waitFor();
  await tap("Ajustada");
  assert.equal(await page.getByRole("link",{name:"Ampliar fotografia em nova aba"}).getAttribute("target"),"_blank");
  await page.getByText("Ajustar manualmente",{exact:true}).click();
  await tap("Preencher manualmente");await guard(false);await page.getByLabel("Data confirmada").waitFor();
  for (const width of [320,375,414,1280]) {
    await layout(width,800,width>=1088);
    await reflow(page.locator(".scan-review"));
    assert.ok((await page.locator(".slip-review-preview img").boundingBox()).height <= 144);
    await page.getByLabel("NSR (opcional)").waitFor();
    const confirm = btn("Confirmar e salvar");
    await confirm.scrollIntoViewIfNeeded();
    const action = await confirm.boundingBox(), viewport = await main.boundingBox();
    assert.ok(action.y >= viewport.y - 1 && action.y + action.height <= viewport.y + viewport.height + 1);
  }
  await layout(414,896,false);
  await guard(true);await screen("Ponto pessoal").waitFor();

  await tap("Comprovantes",Ponto);await page.getByText("Fotografia não armazenada",{exact:true}).waitFor();
  await tap("Lista");
  await page.getByText("Buscar e filtrar",{exact:true}).click();
  const libraryFilter = page.getByRole("combobox",{name:"Filtrar",exact:true});
  await libraryFilter.selectOption("linked");
  await shot("biblioteca");
  await page.locator(".proof-open").click();await sheet.getByText("0012345",{exact:true}).waitFor();
  await sheet.getByText("Editar informações",{exact:true}).click();
  await sheet.getByLabel("NSR (opcional)").fill("000556");
  await tap("Abrir jornada",sheet);await screen("Ponto pessoal").waitFor();
  await tap("Voltar para Comprovantes");
  await sheet.getByLabel("NSR (opcional)").waitFor();
  assert.equal(await sheet.getByLabel("NSR (opcional)").inputValue(),"000556");
  await back();await sheet.waitFor({state:"hidden"});await focus(".proof-open");
  assert.equal(await libraryFilter.inputValue(),"linked");
  assert.equal(await btn("Lista").getAttribute("aria-pressed"),"true");
  await back();await screen("Ponto pessoal").waitFor();
  await tap("Estatísticas",Ponto);await page.locator(".stats-lead").waitFor();await shot("estatisticas");
  await back();await screen("Ponto pessoal").waitFor();
  await tap("Datas",nav); await tap("Ver todas");
  await screen("Todas as datas").waitFor();await back();await screen("Datas").waitFor();
  await focus(".upcoming-dates button");

  const ratios=await page.evaluate(()=>{
    const root=document.documentElement, previous={theme:root.dataset.theme,accent:root.dataset.accent};
    const light=value=>{
      const rgb=/^#([\da-f]{3}|[\da-f]{6})$/i.exec(value)?.[1];
      if(!rgb) throw new Error("Cor sRGB opaca esperada: "+value);
      const pairs=rgb.length===3?[...rgb].map(digit=>digit.repeat(2)):rgb.match(/../g);
      return pairs.map(pair=>parseInt(pair,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
        .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    };
    const pairs=[
      ["ink","bg",4.5],["muted","surface",4.5],["accent","accent-bg",4.5],["on-action","action",4.5],
      ["accent","surface",3],["control-border","bg",3],["info","info-bg",4.5],["success","success-bg",4.5],
      ["warning","warning-bg",4.5],["danger","danger-bg",4.5],["purple","surface",3],["amber","surface",3],
    ];
    const result=[];
    for(const theme of ["light","dark"]) for(const accent of ["original","lavender","sage","coral","graphite"]){
      root.dataset.theme=theme;root.dataset.accent=accent;
      const style=getComputedStyle(root);
      for(const [fore,back,minimum] of pairs){
        const a=light(style.getPropertyValue("--"+fore).trim()), b=light(style.getPropertyValue("--"+back).trim());
        result.push({theme,accent,pair:fore+"/"+back,value:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),minimum});
      }
    }
    root.dataset.theme=previous.theme;root.dataset.accent=previous.accent;
    return result;
  });
  assert.deepEqual(ratios.filter(row=>row.value<row.minimum),[]);
  for(const width of [320,375,414,768,1024,1088,1440,1920]){
    await layout(width,900,width>=1088); await reflow(page.locator("main"));
  }
  await layout(320,760,false);await page.addStyleTag({content:"html{font-size:200%}"});
  for(const tab of ["Hoje","Calendário","Ponto","Datas"]){
    await tap(tab,nav);await reflow(page.locator("main"));
  }
  await tap(/Abrir ajustes/);await reflow(sheet.locator(".sheet-body"));
  assert.equal(await sheet.evaluate(el=>getComputedStyle(el).animationName),"none");
  await page.keyboard.press("Escape");await sheet.waitFor({state:"hidden"});
  await page.emulateMedia({reducedMotion:"no-preference"});
  await tap(/Abrir ajustes/);
  assert.equal(await sheet.evaluate(el=>getComputedStyle(el).animationName),"sheet-in");
  await page.keyboard.press("Escape");await sheet.waitFor({state:"hidden"});
  await page.emulateMedia({reducedMotion:"reduce"});
  await layout(844,390,false);await tap("Calendário",nav);await reflow(page.locator("main"));

  await put({...fixtures,tracking:{...fixtures.tracking,days:{...fixtures.tracking.days,
    [date]:{...fixtures.tracking.days[date],exit:undefined},
  }}});
  const punch = page.getByRole("region",{name:"Ponto pessoal"});
  await punch.getByText("Jornada em andamento",{exact:true}).waitFor();
  await punch.getByText("Pendente",{exact:true}).waitFor();
  const daysWithoutRecords = {...fixtures.tracking.days};
  delete daysWithoutRecords[date];
  await put({...fixtures,tracking:{...fixtures.tracking,days:daysWithoutRecords}});
  await punch.getByText("Entrada prevista",{exact:true}).waitFor();
  await punch.getByText("Sem registros efetivos.",{exact:true}).waitFor();

  await put({...fixtures,tracking:{...fixtures.tracking,days:{...daysWithoutRecords,
    [date]:{...fixtures.tracking.days[date],entry:undefined,exit:undefined,occurrence:"Dispensa informada"},
  }}});
  await punch.getByText("Dispensa informada",{exact:true}).waitFor();
  assert.equal(await punch.getByText("Pendente",{exact:true}).count(),0);

  await put({...fixtures,theme:"dark",accent:"lavender",density:"compact"});
  await layout(414,896,false);await btn("Ponto",nav).waitFor();
  await page.waitForFunction(()=>document.documentElement.dataset.theme==="dark");
  await shot("escuro");
  if (!routed) {
    offline=true;if(name==="chromium")await context.setOffline(true);
    await page.reload();await btn("Ponto",nav).waitFor();await tap("Ponto",nav);await screen("Ponto pessoal").waitFor();
    await tap("Comprovantes");await page.getByText("Fotografia não armazenada",{exact:true}).waitFor();
  }
  assert.equal(ocrRequests,0);
  assert.deepEqual(errors,[]);
  console.log(name+": navegação, foco, rascunhos, "+(routed ? "exportação interceptada, " : "offline, ")+ratios.length+" verificações de contraste.");
} finally {await context?.close();if (server.listening) { server.closeAllConnections();server.close(); }}
