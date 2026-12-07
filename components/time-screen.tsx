import { DisclosureTitle } from "./disclosure-title";
import { JourneyHistory } from "./journey-history";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  formatDate,
  capitalize,
  longDate,
  monday,
  saoPauloToday,
  shortDate,
  week,
} from "../lib/dates";
import { agendaDay, kinds, schedule, type Preferences } from "../lib/schedule";
import {
  changeDay,
  clock,
  duration,
  issues,
  elapsedPractice,
  journey,
  lastPractice,
  locate,
  minutes,
  practical,
  practiceDates,
  receiptsByDate,
  proximity,
  punctual,
  record,
  status,
  timeNow,
} from "../lib/time-tracking";
import { emptyTracker, occurrences, sides, type Geo, type Side, type WriteTracker } from "../lib/time-model";
import { fingerprint } from "../lib/receipts";
import type { Receipt } from "../lib/time-model";
import { Sheet } from "./sheets";
import { Icon } from "./icon";
import { ReceiptLibrary, Scanner } from "./time-receipts";
import { TimeReport } from "./time-report";

type Area =
  | "Jornada"
  | "Histórico"
  | "Pendências"
  | "Estatísticas"
  | "Digitalização"
  | "Comprovantes"
  | "Conferência semanal";
type Props = {
  scanGuard: React.RefObject<(() => boolean) | null>;
  p: Preferences;
  today: string;
  date: string;
  onDate: (date: string) => void;
  write: WriteTracker;
  pending: boolean;
  error: string;
};
const toolsList = {
  Histórico: "calendar",
  Pendências: "flag",
  Comprovantes: "archive",
  Estatísticas: "dates",
  "Conferência semanal": "check",
} as const;

const weekIcons = {
  Teoria: "book",
  "Sem atividade": "minus",
  Futura: "today",
  Prevista: "today",
  "Registro pendente": "alert",
  Incompleta: "partial",
  "Fora da tolerância": "flag",
  Completa: "complete",
  "Anterior ao acompanhamento": "neutral",
  Dispensada: "minus",
} as const;

export function TimeToday({ p, date, open }: { p: Preferences; date: string; open: () => void }) {
  if (!p.tracking?.config.enabled || !p.tracking.config.today || !practical(date, p.overrides)) return null;
  const j = journey(date, p),
    s = status(date, j, saoPauloToday(), timeNow(), p.tracking?.config.startDate);
  const action =
    date > saoPauloToday()
      ? "Consultar jornada"
      : s.waived || s.complete
        ? "Conferir jornada"
        : j.entry
          ? "Registrar saída"
          : j.exit
            ? "Conferir entrada"
            : "Registrar entrada";
  return (
    <section className="panel time-today">
      <div>
        <h2>Ponto pessoal</h2>
        <p>
          {j.shift.start}–{j.shift.end} · {s.label}
        </p>
        <p>
          Entrada {j.entry?.time ?? "—"} · Saída {j.exit?.time ?? "—"}
          {s.problems.length ? " · " + s.problems.join(", ") : ""}
        </p>
      </div>
      <button className="text-button" onClick={open}>
        {action} <Icon name="right" size={16} />
      </button>
    </section>
  );
}
export function TimeScreen({ scanGuard, p, today, date, onDate, write, pending, error }: Props) {
  const [libraryVisit, setLibraryVisit] = useState(0);
  const [libraryScope, setLibraryScope] = useState<{ ids?: string[]; open?: string }>({});
  const [trail, setTrail] = useState<{ area: Area; date: string; scroll: number }[]>([]);
  const targetScroll = useRef<number | undefined>(undefined);
  const [libraryDate, setLibraryDate] = useState("");
  const [area, setArea] = useState<Area>("Jornada"),
    [panel, setPanel] = useState<"manual" | "occurrence" | undefined>();
  const [now, setNow] = useState(timeNow),
    [msg, message] = useState(""),
    [side, setSide] = useState<Side>("entry"),
    [manual, setManual] = useState(date);
  useEffect(() => {
    if (!msg) return;
    const timer = window.setTimeout(() => message(""), 5000);
    return () => window.clearTimeout(timer);
  }, [msg]);
  const [locating, setLocating] = useState(false),
    [geoError, setGeoError] = useState("");
  const [geo, setGeo] = useState<{ context: string; at: number; value: ReturnType<typeof proximity> }>();
  useEffect(() => {
    const tick = () => setNow(timeNow());
    tick();
    const n = setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(n);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const t = p.tracking ?? emptyTracker,
    c = t.config,
    j = journey(date, p),
    active = practical(date, p.overrides),
    event = agendaDay(date, p.overrides).event,
    s = status(date, j, today, now, c.startDate);
  const geoContext = [date, c.geo, c.workplace?.lat, c.workplace?.lon, c.radius].join("/");
  const next = j.entry ? "exit" : "entry",
    n = minutes(now),
    start = minutes(j.shift.start),
    end = minutes(j.shift.end),
    inWindow = Math.abs(n - start) <= j.shift.early,
    outWindow = Math.abs(n - end) <= j.shift.late;
  const elapsed = j.entry && date === today ? Math.max(0, n - minutes(j.entry.time)) : 0;
  const period = week(date),
    work = period.filter((d) => practical(d, p.overrides));
  const grouped = useMemo(() => receiptsByDate(t.receipts), [t.receipts]);
  const files = grouped.get(date) ?? [];
  const problems = issues(date, p, today, now, files);
  const unresolved = useMemo(
    () =>
      [...new Set([...practiceDates(p), ...Object.keys(t.days), ...grouped.keys()])].filter(
        (d) => d <= today && issues(d, p, today, now, grouped.get(d) ?? []).length,
      ).length,
    [p, t, today, now, grouped],
  );
  const tracked = work.filter((d) => !c.startDate || d >= c.startDate);
  const elapsedDays = tracked.filter((d) => elapsedPractice(d, journey(d, p), today, now, c.startDate));
  const summary = elapsedDays.filter((d) => status(d, journey(d, p), today, now).complete).length;
  useLayoutEffect(() => {
    if (targetScroll.current === undefined) return;
    document.querySelector("main")?.scrollTo({ top: targetScroll.current, behavior: "instant" });
    targetScroll.current = undefined;
  }, [area, trail]);
  function back() {
    if (scanGuard.current && !scanGuard.current()) return;
    const prev = trail.at(-1);
    if (!prev) return;
    targetScroll.current = prev.scroll;
    setTrail(trail.slice(0, -1));
    setArea(prev.area);
    onDate(prev.date);
  }
  function show(d: string) {
    onDate(d);
    if (area !== "Jornada") navigate("Jornada");
    setGeo(undefined);
    message("");
  }
  function navigate(a: Area, replaceCurrent = false) {
    if (a === area) return;
    const previous = trail.findIndex((item) => item.area === a);
    // A day's detail may sit above its originating report or receipt.
    const next =
      previous >= 0 && a !== "Jornada"
        ? trail.slice(0, previous)
        : replaceCurrent
          ? trail
          : [...trail, { area, date, scroll: document.querySelector("main")?.scrollTop ?? 0 }];
    setTrail(next);
    if (a === "Comprovantes") {
      setLibraryVisit((n) => n + 1);
      setLibraryScope({});
      setLibraryDate("");
    }
    targetScroll.current = 0;
    setArea(a);
    message("");
    document.querySelector("main")?.scrollTo(0, 0);
  }
  function edit(d: string, k: Side) {
    setManual(d);
    setSide(k);
    message("");
    setPanel("manual");
  }
  const lastQuickTap = useRef(0);
  async function quick() {
    const instant = new Date(),
      d = saoPauloToday(instant);
    if (d !== date || !active || j[next] || instant.getTime() - lastQuickTap.current < 1500) return;
    lastQuickTap.current = instant.getTime();
    let location: Geo | undefined;
    if (c.geo && c.saveGeo && geo?.context === geoContext && Date.now() - geo.at < 120000)
      location = { state: geo.value.state, ...(c.exact && { coords: geo.value.coords }) };
    const time = timeNow(instant);
    if (await write((t) => record(t, p, d, next, { time, source: "Rápido", location }, undefined)))
      message(sides[next] + " registrada às " + time + ". Você pode corrigir em Registro manual.");
  }
  const header = (
    <div className="time-page-heading">
      {trail.length > 0 && (
        <button
          className="icon-button compact-back"
          aria-label={"Voltar para " + (trail.at(-1)?.area === "Jornada" ? "Ponto" : trail.at(-1)?.area)}
          onClick={back}
        >
          <Icon name="left" size={19} />
        </button>
      )}
      <h1>{area === "Jornada" ? "Ponto pessoal" : area}</h1>
    </div>
  );
  const mj = journey(manual, p);
  return (
    <div className="time-screen">
      {t.config.confirmStart && (
        <p className="time-notice">
          Seu histórico continua disponível. Confira o início do acompanhamento em Ajustes → Ponto pessoal.
        </p>
      )}
      {header}
      {area === "Jornada" && (
        <div className="jour-datebar">
          <button aria-label="Dia anterior" onClick={() => show(addDays(date, -1))}>
            <Icon name="left" />
          </button>
          <label>
            <small>
              {date === today ? "Hoje" : date < today ? "Jornada anterior" : "Jornada futura"} ·{" "}
              {formatDate(date, { weekday: "long" })}
            </small>
            <b>{formatDate(date, { day: "numeric", month: "long", year: "numeric" })}</b>
            <input
              aria-label="Data da jornada"
              type="date"
              value={date}
              onChange={(e) => e.target.value && show(e.target.value)}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {}
              }}
            />
          </label>
          <button aria-label="Próximo dia" onClick={() => show(addDays(date, 1))}>
            <Icon name="right" />
          </button>
          <button className="text-button" onClick={() => show(today)}>
            Hoje
          </button>
        </div>
      )}
      {area === "Jornada" ? (
        <div className="time-layout">
          <div className="stack">
            <section className="time-card time-shift">
              <span className="time-kicker">
                <Icon name={kinds[event.kind].icon} size={16} />
                {kinds[event.kind].label}
              </span>
              <h2>{active ? j.title : "Registro dispensado"}</h2>
              <p>
                {active
                  ? j.shift.start + " – " + j.shift.end + " · " + duration(end - start)
                  : event.kind === "senac"
                    ? "Atividade teórica no Senac. Não é necessário bater ponto."
                    : date > schedule.contract.end
                      ? "Contrato encerrado. Seu histórico continua disponível."
                      : event.title}
              </p>
              {(active || t.days[date]) && (
                <>
                  <div className="time-pair">
                    {(["entry", "exit"] as const).map((k) => (
                      <div key={k}>
                        <span>{sides[k]}</span>
                        <strong>{j[k]?.time ?? "—"}</strong>
                        <small>
                          {j[k] && (
                            <Icon
                              name={punctual(k, j[k], j) === "Dentro da tolerância" ? "check" : "flag"}
                              size={13}
                            />
                          )}{" "}
                          {j[k] ? punctual(k, j[k], j) : "Sem registro"}
                        </small>
                      </div>
                    ))}
                  </div>
                  <p>
                    {j.occurrence ?? s.label}
                    {s.total !== undefined
                      ? " · " +
                        duration(s.total) +
                        " registrados · diferença de " +
                        ((s.total - end + start)>0?"+":(s.total - end + start)<0?"−":"")+ Math.abs(s.total-end+start) +
                        " min"
                      : ""}
                  </p>
                  {date === today && !j.exit && !s.waived && active && (
                    <>
                      {j.entry ? (
                        <>
                          <div className="shift-meter">
                            <small>Tempo até a saída</small>
                            <strong>{duration(Math.max(0, end - n))}</strong>
                            <progress
                              aria-label="Progresso até a saída prevista"
                              value={Math.min(elapsed, Math.max(1, end - minutes(j.entry.time)))}
                              max={Math.max(1, end - minutes(j.entry.time))}
                            />
                            <small>
                              {duration(elapsed)} decorridos ·{" "}
                              {Math.min(
                                100,
                                Math.round((100 * elapsed) / Math.max(1, end - minutes(j.entry.time))),
                              )}
                              % · saída às {j.shift.end}
                            </small>
                          </div>
                        </>
                      ) : (
                        <p>
                          {inWindow
                            ? "Dentro da tolerância de entrada"
                            : n < start - j.shift.early
                              ? (start - j.shift.early - n < 60
                                  ? start - j.shift.early - n + " min"
                                  : duration(start - j.shift.early - n)) + " até a tolerância de entrada"
                              : "Entrada ainda não registrada"}
                        </p>
                      )}
                      {outWindow && <p>Dentro da tolerância de saída</p>}
                    </>
                  )}
                  <small>
                    Tolerância · Entrada {clock(Math.max(0, start - j.shift.early))}–
                    {clock(Math.min(1439, start + j.shift.early))} · Saída{" "}
                    {clock(Math.max(0, end - j.shift.late))}–{clock(Math.min(1439, end + j.shift.late))}
                  </small>
                  {active && date === today && !s.waived && !j[next] && (
                    <button className="primary-button" disabled={pending} onClick={quick}>
                      Registrar {sides[next].toLowerCase()} agora
                    </button>
                  )}
                  {active && date <= today && (
                    <div className="time-buttons">
                      <button className="text-button" onClick={() => setPanel("occurrence")}>
                        Ocorrência / observação
                      </button>
                    </div>
                  )}
                  {s.complete && (
                    <small>
                      {(["entry", "exit"] as const).every(
                        (k) => punctual(k, j[k], j) === "Dentro da tolerância",
                      )
                        ? "Entrada e saída dentro da tolerância"
                        : "Jornada completa com horário fora da tolerância"}{" "}
                      · {files.filter((r) => r.linked).length}{" "}
                      {files.filter((r) => r.linked).length === 1
                        ? "comprovante associado"
                        : "comprovantes associados"}
                    </small>
                  )}
                  {j.note && <p>{j.note}</p>}
                  {problems.length > 0 && <p className="time-notice">{problems.join(" · ")}</p>}
                </>
              )}
            </section>
            <div className="jour-shortcuts">
              <button onClick={() => navigate("Digitalização")}>
                <Icon name="scan" /> Digitalizar comprovante
              </button>
              {active && date <= today && (
                <button onClick={() => edit(date, next)}>
                  <Icon name="punch" /> Registro manual
                </button>
              )}
            </div>
            {active && c.geo && (
              <section className="time-card geo-small">
                <h2>
                  <Icon name="pin" size={16} /> Assistência por localização
                </h2>
                <small>
                  Consulta pessoal de proximidade. A presença oficial é registrada no relógio de ponto.
                </small>
                <p>
                  {locating
                    ? "Consultando localização…"
                    : geoError ||
                      (!c.workplace
                        ? "Configure o local de trabalho nos ajustes."
                        : geo?.context === geoContext
                          ? geo.value.state +
                            " · cerca de " +
                            geo.value.distance +
                            " m (precisão ±" +
                            Math.round(geo.value.accuracy) +
                            " m)"
                          : "Consulte sua proximidade com o local de trabalho.")}
                </p>
                {c.workplace && (
                  <button
                    className="text-button"
                    onClick={async () => {
                      try {
                        setLocating(true);
                        setGeoError("");
                        const pos = await locate();
                        setGeo({
                          context: geoContext,
                          at: Date.now(),
                          value: proximity(c.workplace!, pos.coords, c.radius),
                        });
                        message("");
                      } catch (e) {
                        setGeo(undefined);
                        setGeoError((e as Error).message);
                      } finally {
                        setLocating(false);
                      }
                    }}
                  >
                    Verificar proximidade
                  </button>
                )}
                {date === today &&
                  (inWindow || outWindow) &&
                  geo?.context === geoContext &&
                  ["Dentro da área", "Próximo ao local"].includes(geo.value.state) && (
                    <p>Lembre-se de bater o ponto oficial.</p>
                  )}
              </section>
            )}
            <details className="time-card">
              <DisclosureTitle>Detalhes e alterações da jornada</DisclosureTitle>
              {(["entry", "exit"] as const).map(
                (k) =>
                  j[k] && (
                    <p key={k}>
                      {sides[k]} · {j[k]!.time} · {j[k]!.source} {j[k]!.location?.state}
                    </p>
                  ),
              )}
              <JourneyHistory history={j.history} />
              {!!t.days[date] && (
                <button
                  className="text-button danger"
                  onClick={async () => {
                    if (
                      confirm(
                        "Excluir os horários, ocorrências e histórico desta data? Os comprovantes continuarão arquivados.",
                      ) &&
                      (await write((t) => {
                        const days = { ...t.days },
                          reviews = { ...t.reviews };
                        delete days[date];
                        delete reviews[monday(date)];
                        return {
                          ...t,
                          days,
                          reviews,
                          receipts: Object.fromEntries(
                            Object.entries(t.receipts).map(([id, r]) => [
                              id,
                              r.date === date ? { ...r, linked: false, checked: false } : r,
                            ]),
                          ),
                        };
                      }))
                    )
                      message("Jornada excluída.");
                  }}
                >
                  Excluir jornada
                </button>
              )}
            </details>
          </div>
          <div className="stack">
            <section className="time-card">
              <h2>Sua semana</h2>
              <div className="jour-week">
                {period.map((d) => {
                  const row = journey(d, p),
                    w = practical(d, p.overrides),
                    st = status(d, row, today, now),
                    kind = agendaDay(d, p.overrides).event.kind;
                  const outside = (["entry", "exit"] as const).some(
                    (k) => row[k] && punctual(k, row[k], row) !== "Dentro da tolerância",
                  );
                  const state = !w
                    ? kind === "senac"
                      ? "Teoria"
                      : "Sem atividade"
                    : c.startDate && d < c.startDate
                      ? "Anterior ao acompanhamento"
                      : d > today
                        ? "Futura"
                        : outside
                          ? "Fora da tolerância"
                          : st.complete
                            ? "Completa"
                            : row.entry || row.exit
                              ? "Incompleta"
                              : st.waived
                                ? "Dispensada"
                                : st.problems.length
                                  ? "Registro pendente"
                                  : "Prevista";
                  return (
                    <button
                      key={d}
                      data-today={d === today}
                      aria-pressed={d === date}
                      aria-label={longDate(d) + ", " + state}
                      onClick={() => show(d)}
                    >
                      <small>{formatDate(d, { weekday: "short" }).slice(0, 3)}</small>
                      <b>{Number(d.slice(-2))}</b>
                      <span title={state} data-state={state}>
                        <Icon name={weekIcons[state]} size={17} />
                      </span>
                    </button>
                  );
                })}
              </div>
              <p>
                {shortDate(period[0])} – {shortDate(period[6])}
              </p>
              <strong>
                {summary} de {elapsedDays.length}{" "}
                {elapsedDays.length === 1
                  ? "jornada acompanhada concluída"
                  : "jornadas acompanhadas concluídas"}
              </strong>
              <small>
                {work.length} práticas previstas · {tracked.length} no acompanhamento · {elapsedDays.length}{" "}
                {elapsedDays.length === 1 ? "decorrida" : "decorridas"}
              </small>
              <details>
                <DisclosureTitle>Legenda da semana</DisclosureTitle>
                <ul className="week-key">
                  {Object.entries(weekIcons).map(([label, icon]) => (
                    <li key={label}>
                      <Icon name={icon} size={16} />
                      {label}
                    </li>
                  ))}
                </ul>
              </details>
              <button
                className="text-button"
                onClick={() => {
                  navigate("Comprovantes");
                  setLibraryDate(date);
                }}
              >
                {files.length===0?"Nenhum comprovante":files.length===1?"1 comprovante":files.length+" comprovantes"} nesta data
              </button>
            </section>
            <div className="time-card">
              {(Object.keys(toolsList) as (keyof typeof toolsList)[]).map((a) => (
                <button className="time-row" key={a} aria-label={a} onClick={() => navigate(a)}>
                  <span>
                    <Icon name={toolsList[a]} size={18} /> {a}
                    {a === "Pendências" && unresolved > 0 && (
                      <small>
                        {unresolved} {unresolved === 1 ? "dia" : "dias"}
                      </small>
                    )}
                  </span>
                  <Icon name="right" size={15} />
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : area === "Digitalização" ? (
        <Scanner
          p={p}
          write={write}
          today={today}
          scanGuard={scanGuard}
          onFinish={back}
          onDay={(d) => {
            setTrail([]);
            targetScroll.current = 0;
            onDate(d);
            setArea("Jornada");
          }}
          onLibrary={(ids, open) => {
            navigate("Comprovantes", true);
            setLibraryScope({ ids, open });
          }}
        />
      ) : area === "Conferência semanal" ? (
        <section className="time-card form-stack">
          <label>
            Semana de
            <input type="date" value={date} onChange={(e) => e.target.value && onDate(e.target.value)} />
          </label>
          <p>
            {shortDate(period[0])} – {shortDate(period[6])} · Última prática:{" "}
            {lastPractice(date, p) ? shortDate(lastPractice(date, p)!) : "Nenhuma"}
          </p>
          <div className="week-progress">
            <b>Conferência dos registros</b>
            <small>Inclui horários e comprovantes existentes, inclusive retroativos.</small>
            {(() => {
              const items = period
                .flatMap((d) => [t.days[d]?.entry, t.days[d]?.exit, ...(grouped.get(d) ?? [])])
                .filter(Boolean);
              const done = items.filter((m) => m?.checked).length;
              return (
                <>
                  <span>
                    {done} de {items.length} conferidos
                  </span>
                  <progress aria-label="Conferência semanal" value={done} max={items.length || 1} />
                </>
              );
            })()}
          </div>
          {period.map((d) => {
            const row = journey(d, p),
              req = practical(d, p.overrides),
              proof = Object.values(t.receipts).filter((r) => r.date === d);
            return (
              <div key={d} className="time-review-day">
                <button className="time-row" onClick={() => show(d)}>
                  <b>
                    {shortDate(d)} · {kinds[agendaDay(d, p.overrides).event.kind].label}
                  </b>
                  <span>
                    {req
                      ? (row.entry?.time ?? "—") + " / " + (row.exit?.time ?? "—")
                      : kinds[agendaDay(d, p.overrides).event.kind].label + " · dispensado"}
                  </span>
                </button>
                {req && (
                  <>
                    <small>{[row.occurrence, ...issues(d, p, today, now)].filter(Boolean).join(" · ")}</small>
                    {(["entry", "exit"] as const).map((side) => {
                      const mark = row[side];
                      return (
                        mark && (
                          <div className="time-review-mark" key={side}>
                            <span>
                              {sides[side]} · {punctual(side, mark, row)}
                            </span>
                            <button
                              className="text-button"
                              disabled={!!mark.checked}
                              onClick={() =>
                                void write((t) => {
                                  const day = t.days[d],
                                    latest = day?.[side];
                                  if (!latest || latest.time !== mark.time) throw Error("O registro mudou.");
                                  const at = new Date().toISOString(),
                                    result = { ...day, [side]: { ...latest, checked: at } };
                                  if (result.entry?.checked && result.exit?.checked) result.checked = at;
                                  return { ...t, days: { ...t.days, [d]: result } };
                                })
                              }
                            >
                              {mark.checked ? "Conferido" : "Conferir"}
                            </button>
                          </div>
                        )
                      );
                    })}
                    {proof.length > 0 && (
                      <small>
                        {proof.filter((r) => r.checked).length} de {proof.length} comprovantes conferidos
                        {proof.some((r) => r.resolution) ? " · diferença revisada" : ""}
                      </small>
                    )}
                    {req &&
                      d <= today &&
                      (!c.startDate || d >= c.startDate || !!t.days[d]) &&
                      (!row.entry || !row.exit) && (
                        <button
                          className="text-button"
                          onClick={() => edit(d, !row.entry ? "entry" : "exit")}
                        >
                          Completar horário
                        </button>
                      )}
                    {proof.length > 0 && (
                      <button
                        className="text-button"
                        onClick={() => {
                          navigate("Comprovantes");
                          setLibraryDate(d);
                        }}
                      >
                        Ver comprovantes ({proof.length})
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
          <p>
            {t.reviews[monday(date)]
              ? "Semana conferida em " + new Date(t.reviews[monday(date)]).toLocaleString("pt-BR")
              : "Conferência semanal pendente"}
          </p>
          <button
            className="primary-button"
            disabled={!work.length || work.at(-1)! > today}
            onClick={() =>
              void write((t) => ({
                ...t,
                reviews: { ...t.reviews, [monday(date)]: new Date().toISOString() },
              }))
            }
          >
            Confirmar revisão da semana
          </button>
        </section>
      ) : null}
      {(area === "Comprovantes" || trail.some((x) => x.area === "Comprovantes")) && (
        <div hidden={area !== "Comprovantes"}>
          <ReceiptLibrary
            key={libraryVisit}
            initialDate={libraryDate}
            initialOpen={libraryScope.open}
            ids={libraryScope.ids}
            visible={area === "Comprovantes"}
            p={p}
            write={write}
            onDay={show}
          />
        </div>
      )}
      {(["Histórico", "Estatísticas", "Pendências"] as const)
        .filter((mode) => mode === area || trail.some((x) => x.area === mode))
        .map((mode) => (
          <TimeReport
            key={mode}
            visible={area === mode}
            p={p}
            today={today}
            date={date}
            now={now}
            mode={mode}
            onDay={show}
            onResolve={(d, issue) => {
              if (/comprovante|divergentes|duplicidade/i.test(issue)) {
                navigate("Comprovantes");
                setLibraryDate(d);
              } else {
                show(d);
                if (/pendente|inconsistente/i.test(issue))
                  edit(d, issue.startsWith("Entrada") ? "entry" : "exit");
              }
            }}
          />
        ))}
      {msg && (
        <p role="status" className="time-feedback">
          {msg}
        </p>
      )}
      {panel && (
        <Sheet
          title={panel === "manual" ? "Registro manual" : "Ocorrência pessoal"}
          onClose={() => !pending && setPanel(undefined)}
        >
          {panel === "manual" ? (
            <form
              className="form-stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  value = String(f.get("time")),
                  reason = String(f.get("reason") ?? "").trim();
                if (
                  mj[side] &&
                  mj[side]?.time !== value &&
                  !confirm("Confirmar correção de " + mj[side]?.time + " para " + value + "?")
                )
                  return;
                if (
                  await write((t) =>
                    record(t, p, manual, side, { time: value, source: "Manual" }, mj[side]?.time, reason),
                  )
                ) {
                  setPanel(undefined);
                  show(manual);
                  message("Registro manual salvo.");
                }
              }}
            >
              <label>
                Data
                <input
                  type="date"
                  min={schedule.contract.start}
                  max={today}
                  required
                  value={manual}
                  onChange={(e) => setManual(e.target.value)}
                />
              </label>
              <label>
                Tipo
                <select value={side} onChange={(e) => setSide(e.target.value as Side)}>
                  <option value="entry">Entrada</option>
                  <option value="exit">Saída</option>
                </select>
              </label>
              <label>
                Horário
                <input key={manual + side} type="time" name="time" required defaultValue={mj[side]?.time} />
              </label>
              <label>
                {mj[side] ? "Motivo da correção" : "Observação opcional"}
                <input name="reason" maxLength={1000} required={!!mj[side]} />
              </label>
              <p>{practical(manual, p.overrides) ? mj.title : "Registro dispensado nesta data."}</p>
              <button className="primary-button" disabled={pending || !practical(manual, p.overrides)}>
                Salvar horário
              </button>
            </form>
          ) : (
            <form
              className="form-stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  note = String(f.get("note")),
                  occurrence = String(f.get("kind")) as (typeof occurrences)[number];
                const file = f.get("attachment") as File | null;
                let receipt: Receipt | undefined;
                if (file?.size) {
                  if (
                    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
                    file.size > 20 * 1024 * 1024
                  ) {
                    message("Escolha uma imagem JPEG, PNG ou WebP de até 20 MB.");
                    return;
                  }
                  try {
                    receipt = {
                      id: crypto.randomUUID(),
                      date,
                      hash: await fingerprint(file),
                      mime: file.type as Receipt["mime"],
                      size: file.size,
                      photo: true,
                      checked: true,
                      linked: false,
                      reason: "Anexo da ocorrência",
                      added: new Date().toISOString(),
                    };
                  } catch {
                    message("Não foi possível ler o anexo.");
                    return;
                  }
                }
                if (
                  await write(
                    (t) => {
                      const j = journey(date, { ...p, tracking: t }),
                        next = changeDay(
                          t,
                          date,
                          {
                            ...j,
                            attachment: receipt?.id ?? j.attachment,
                            occurrence: occurrence || undefined,
                            note,
                          },
                          "Ocorrência · " + (occurrence || "observação"),
                          note,
                        );
                      return receipt
                        ? { ...next, receipts: { ...next.receipts, [receipt.id]: receipt } }
                        : next;
                    },
                    receipt && file ? { [receipt.id]: file } : undefined,
                  )
                )
                  setPanel(undefined);
              }}
            >
              <p>{capitalize(longDate(date))}</p>
              <label>
                Tipo
                <select name="kind" defaultValue={j.occurrence ?? ""}>
                  <option value="">Somente observação</option>
                  {occurrences.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label>
                Justificativa
                <textarea name="note" maxLength={1000} defaultValue={j.note} />
              </label>
              <label>
                Anexo opcional
                <input type="file" name="attachment" accept="image/jpeg,image/png,image/webp" />
              </label>
              {msg && <p role="status">{msg}</p>}
              <button className="primary-button" disabled={pending}>
                Salvar ocorrência
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </Sheet>
      )}
    </div>
  );
}
