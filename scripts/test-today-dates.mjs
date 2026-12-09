// Uses the production export, synthetic preferences, and isolated browser profiles.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { notificationDefaults } from "../lib/notifications.ts";
import { emptyTracker } from "../lib/time-model.ts";
import { defaultPreferences } from "../lib/schedule.ts";

const name = process.env.JOUR_BROWSER || "chromium";
const engine = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright")[name];
const screenshotDir = "docs/screenshots/today-dates";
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
const date = "2026-12-03", at = date + "T16:02:00.000Z";
const id = () => crypto.randomUUID();
const birthday = (name, day, month, year) => ({id:id(),name,day,month,year,showInCalendar:true,reminder:false});
const personal = (title, type, date, startTime, endTime) => ({id:id(),date,type,title,startTime,endTime});
const proofId = id();
const birthdays = [birthday("Lia Monteiro",3,12,2004),birthday("Caio Lima",18,12,2002),birthday("Bia Martins",4,1)];
const p = {
  ...structuredClone(defaultPreferences), birthdays,
  dates: { Natal:{favorite:true,showInCalendar:true,reminder:false}, "Ano Novo":{favorite:true,showInCalendar:true,reminder:false} },
  personalEvents: [
    personal("Separar caderno de prática", "note", date),
    personal("Almoço com Clara", "appointment", date, "12:30", "13:10"),
    personal("Ligar para Nina", "reminder", date, "15:30"),
    personal("Feira do bairro", "appointment", "2026-12-05"),
  ],
  notifications:{...notificationDefaults,departure:{enabled:true,hospital:"12:05"}},
  tracking:{...structuredClone(emptyTracker),config:{...emptyTracker.config,enabled:true,startDate:"2026-12-01"}},
};
const afterEntry = structuredClone(p);
afterEntry.tracking.days[date] = {title:"Atividade prática 21",officialStart:"13:00",officialEnd:"17:00",
  shift:emptyTracker.config.shift,history:[],entry:{time:"13:02",source:"Comprovante"}};
afterEntry.tracking.receipts[proofId] = {id:proofId,date,time:"13:02",side:"entry",nsr:"0007",hash:"a".repeat(64),mime:"image/png",
  size:100,linked:true,photo:false,absence:"data-only",checked:true,reason:"Fictício",added:at};
const completed = structuredClone(afterEntry);
completed.tracking.days[date].exit = {time:"17:00",source:"Manual"};
let context;
try {
  await mkdir(".work",{recursive:true});
  context = await engine.launchPersistentContext(await mkdtemp(resolve(".work/jr-")), {
    executablePath: name === "chromium" ? process.env.CHROMIUM_PATH : undefined, viewport:{width:414,height:896},
    hasTouch:true,isMobile:true,locale:"pt-BR",timezoneId:"America/Sao_Paulo",reducedMotion:"reduce",colorScheme:"light",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const acceptedPrompts = [];
  page.on("dialog", async dialog => { acceptedPrompts.push(dialog.message()); await dialog.accept(); });
  await page.clock.setFixedTime(new Date(date + "T14:50:00Z"));
  await page.goto(url);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {polling:150,timeout:20000});
  const write = async (preferences, instant) => {
    if (instant) await page.clock.setFixedTime(new Date(instant));
    await page.evaluate(preferences => new Promise((ok, fail) => {
      const request = indexedDB.open("rotina-aprendiz",1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("local","readwrite");
        tx.objectStore("local").put(preferences,"preferences");
        tx.oncomplete = () => { db.close(); ok(); };
        tx.onabort = () => { db.close(); fail(tx.error); };
      };
      request.onerror = () => fail(request.error);
    }),preferences);
    await page.reload();
    if (preferences.tracking.config.enabled) await button("Ponto").waitFor();
    else await page.waitForFunction(() => document.documentElement.dataset.density !== undefined);
  };
  const button = (label, scope = page) => scope.getByRole("button",{name:label,exact:typeof label === "string"});
  const tap = label => button(label).click();
  const heading = label => page.getByRole("heading",{name:label,exact:true});
  const hero = page.locator(".routine-hero"), next = page.locator(".routine-next"), punch = page.locator(".routine-punch");
  const datesTab = () => tap("Datas");
  const select = date => page.locator(".week-day").filter({has:page.locator("strong",{hasText:new RegExp("^" + Number(date.slice(-2)) + "$")})}).click();
  const close = () => tap("Fechar painel");
  async function contrast() {
    const ratios = await page.evaluate(() => {
      const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
      const light = color => {
        ctx.clearRect(0,0,1,1);
        ctx.fillStyle = color;
        ctx.fillRect(0,0,1,1);
        return Array.from(ctx.getImageData(0,0,1,1).data.slice(0,3))
          .map(value => value / 255)
          .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
          .reduce((sum,value,i) => sum + value * [.2126,.7152,.0722][i],0);
      };
      const ratio = (a,b) => (Math.max(a,b) + .05) / (Math.min(a,b) + .05);
      const body = getComputedStyle(document.body);
      const card = getComputedStyle(document.querySelector(".routine-hero"));
      const selected = getComputedStyle(document.querySelector('.week-day[aria-current="date"] strong'));
      const day = getComputedStyle(document.querySelector('.week-day[aria-current="date"]'));
      return [ratio(light(body.getPropertyValue("--muted").trim()),light(body.backgroundColor)),
        ratio(light(card.color),light(card.getPropertyValue("--hero-start").trim())),
        ratio(light(selected.color),light(day.backgroundColor))];
    });
    assert.ok(ratios.every(value => value >= 4.5), JSON.stringify(ratios));
    console.log(name + " contraste: " + ratios.map(value => value.toFixed(2)).join(", "));
  }
  if (process.env.JOUR_CAPTURES) await mkdir(screenshotDir,{recursive:true});
  const shot = async (file) => {
    if (!process.env.JOUR_CAPTURES || (name === "webkit" ? file !== "hoje-escuro" : file === "hoje-escuro")) return;
    await page.evaluate(() => { document.activeElement?.blur(); document.querySelector("main")?.scrollTo(0,0); });
    await page.screenshot({path:screenshotDir+"/"+file+".png",scale:"css"});
  };
  await write(p);
  await hero.getByText("Começa em 1h10min").waitFor();
  await hero.getByText("Hora de sair · 12:05").waitFor();
  const program = page.locator(".routine-program");
  await next.getByText("Almoço com Clara").waitFor();
  // Each item appears once: day card, next commitment or programme.
  assert.equal(await program.getByText("Almoço com Clara").count(),0);
  assert.equal(await next.getByText("Atividade prática 21").count(),0);
  assert.equal(await program.getByText("Atividade prática 21").count(),0);
  await contrast();
  // The overlapping main activity stays in the day card; the lunch is marked in the next commitment.
  await next.getByText(/Simultâneo/).waitFor();
  assert.equal(await page.locator(".routine-program li").filter({hasText:/Simultâneo/}).count(),1);
  await page.locator(".routine-program").getByText("Sem horário",{exact:true}).waitFor();
  await shot("hoje-antes");
  await button(/Almoço com Clara/,next).click(); await page.getByRole("dialog").getByText("Almoço com Clara",{exact:true}).waitFor();
  await close(); assert.equal(await button(/Almoço com Clara/,next).evaluate(node => node === document.activeElement),true);
  await tap("Registrar entrada");
  const quick = button("Registrar entrada agora");
  await quick.waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent?.includes("Registrar entrada agora"));
  await page.getByLabel("Data da jornada").waitFor();
  assert.equal(await page.getByLabel("Data da jornada").inputValue(),date);

  await write(afterEntry,date+"T17:20:00Z");
  await hero.getByText("Em andamento na programação").waitFor();
  await punch.getByText("13:02",{exact:true}).waitFor();
  await punch.getByText("2h40min",{exact:true}).waitFor();
  await shot("hoje-durante");
  await page.setViewportSize({width:1280,height:1080});
  assert.ok(await hero.evaluate(node => node.getBoundingClientRect().right < document.querySelector(".routine-next").getBoundingClientRect().left));
  await shot("hoje-desktop");
  await page.setViewportSize({width:414,height:896});
  await select("2026-12-04"); await hero.getByText("Senac",{exact:true}).waitFor();
  assert.equal(await punch.count(),0);
  // A day with nothing beyond its main activity keeps the add action without an empty section.
  assert.equal(await page.getByRole("heading",{name:"Programação do dia",exact:true}).count(),0);
  await button("Adicionar à programação",page.locator(".routine-add")).waitFor();
  assert.equal(await hero.getByText(/Começa em|andamento|encerrado/i).count(),0);
  await shot("hoje-senac");
  await select("2026-12-05"); await hero.getByText("Folga",{exact:true}).waitFor();
  await page.locator(".routine-program").getByText("Dia inteiro",{exact:true}).waitFor();
  await shot("hoje-livre");
  await tap("Próxima semana"); await button("Voltar para hoje").waitFor();
  await tap("Voltar para hoje"); await hero.getByText("Atividade prática 21").waitFor();
  assert.equal(await page.locator('.week-day[aria-current="date"]').getAttribute("aria-pressed"),"true");

  await datesTab();
  await heading("Favoritas").waitFor();
  assert.ok(await page.locator(".contract-overview").evaluate(node => node.getBoundingClientRect().bottom <= document.querySelector(".date-favorites").getBoundingClientRect().top));
  await page.locator(".dates-birthdays").getByText("Lia Monteiro",{exact:true}).waitFor();
  await page.locator(".dates-birthdays").getByText(/22 anos/).waitFor();
  await shot("datas");
  await tap("Ver todas"); await heading("Todas as datas").waitFor();
  assert.equal(await heading("Todas as datas").evaluate(node => node === document.activeElement),true);
  await shot("diretorio");
  const search = page.getByRole("searchbox",{name:"Buscar por nome ou mês"});
  await search.fill("pascoa"); await button(/Páscoa/).waitFor();
  await search.fill(""); await tap("Favoritas");
  assert.equal(await page.locator(".important-date-row").count(),2);
  await tap("Voltar para Datas");
  assert.equal(await button("Ver todas").evaluate(node => node === document.activeElement),true);
  await button(/Natal/,page.locator(".date-favorites")).click();
  await page.getByText("Marcar como favorita",{exact:true}).click();
  await close();
  assert.match(acceptedPrompts.at(-1),/Descartar/);
  assert.equal(await button(/Natal/,page.locator(".date-favorites")).count(),1);
  await button(/Natal/,page.locator(".date-favorites")).click();
  await page.getByRole("dialog").getByRole("switch",{name:"Marcar como favorita"}).press("Space");
  await tap("Salvar preferências");
  await page.getByRole("dialog").waitFor({state:"hidden"});
  assert.equal(await button(/Natal/,page.locator(".date-favorites")).count(),0);
  await tap("Adicionar");
  await page.getByLabel("Nome").fill("Nina Dias");
  await page.getByLabel("Dia",{exact:true}).fill("9");
  await page.getByLabel("Mês",{exact:true}).selectOption("12");
  await tap("Salvar aniversário");
  await page.locator(".dates-birthdays").getByText("Nina Dias",{exact:true}).waitFor();
  await button(/Nina Dias/,page.locator(".dates-birthdays")).click(); await page.getByLabel("Nome").fill("Nina Alves"); await tap("Salvar aniversário");
  await page.locator(".dates-birthdays").getByText("Nina Alves",{exact:true}).waitFor();

  await tap("Hoje"); await button("Adicionar",page.locator(".routine-program")).click();
  await tap("Adicionar anotação"); await page.getByLabel("Título").fill("Revisar cronograma");
  await tap("Salvar anotação"); await button(/Revisar cronograma/).waitFor();
  await button(/Revisar cronograma/).click(); await tap("Editar anotação");
  await page.getByLabel("Título").fill("Organizar cronograma"); await tap("Salvar anotação");
  await button(/Organizar cronograma/).waitFor();
  await tap("Calendário"); await page.locator(".jour-calendar").getByText("Organizar cronograma",{exact:true}).waitFor();

  await write(completed,date+"T21:00:00Z"); await punch.getByText("Jornada completa").waitFor();
  await punch.getByText("3h58min",{exact:true}).waitFor();
  await write(afterEntry,date+"T21:00:00Z"); await punch.getByText(/Saída pendente/).waitFor();
  await write({...p,tracking:{...p.tracking,config:{...p.tracking.config,today:false}}});
  assert.equal(await punch.count(),0);
  await write({...p,tracking:{...p.tracking,config:{...p.tracking.config,enabled:false}}});
  assert.equal(await punch.count(),0);
  await write(p,"2026-12-31T02:58:00Z");
  const headerDate = () => page.locator(".routine-heading time").first().getAttribute("datetime");
  assert.equal(await headerDate(),"2026-12-30");
  await page.clock.setFixedTime(new Date("2026-12-31T03:00:00Z"));
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await page.waitForFunction(() => document.querySelector(".routine-heading time")?.dateTime === "2026-12-31");

  await write({...afterEntry,theme:"dark",accent:"lavender",density:"compact"},date+"T17:20:00Z");
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await contrast();
  await shot("hoje-escuro");
  await page.setViewportSize({width:320,height:760});
  await page.addStyleTag({content:"html {font-size:200%}"});
  assert.equal(await page.locator("main").evaluate(node => node.scrollWidth <= node.clientWidth),true);
  await tap("Datas");
  assert.equal(await page.locator("main").evaluate(node => node.scrollWidth <= node.clientWidth),true);

  offline = true;
  if (name === "chromium") await context.setOffline(true);
  await page.reload(); await hero.getByText("Atividade prática 21").waitFor();
  await datesTab(); await heading("Favoritas").waitFor();
  assert.deepEqual(errors,[]);
  assert.equal(ocrRequests,0);
  console.log(name + ": Hoje, Datas, persistência, largura, foco e navegação offline verificados.");
} finally { await context?.close(); server.closeAllConnections(); server.close(); }
