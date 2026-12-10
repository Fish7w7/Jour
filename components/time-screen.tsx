import { useBackStep } from "./app-back";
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
  discrepancy,
} from "../lib/time-tracking";
import { emptyTracker, occurrences, sides, type Geo, type Side, type WriteTracker } from "../lib/time-model";
import { fingerprint } from "../lib/receipts";
import type { Receipt } from "../lib/time-model";
import { Sheet } from "./sheets";
import { shortDuration } from "../lib/today";
import { journeyLabel } from "../lib/journey-display";
import { useCivilMinute } from "./civil-clock";
import { JourneySummary } from "./journey-summary";
import { Button, Feedback } from "./ui";
import { ProofDifferences } from "./proof-difference";
import { Icon } from "./icon";
import { ReceiptLibrary, Scanner } from "./time-receipts";
import type { TrackingTarget } from "../lib/today";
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
  returnTo?: "Calendário" | "Hoje";
  onReturn?: () => void;
  initialTarget?: TrackingTarget;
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

export function TimeScreen({ returnTo, onReturn, initialTarget, scanGuard, p, today, date, onDate, write, pending, error }: Props) {
  const quickAction = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (initialTarget === "quick") quickAction.current?.focus(); }, [initialTarget]);
  const [libraryVisit, setLibraryVisit] = useState(0);
  const [libraryScope, setLibraryScope] = useState<{ ids?: string[]; open?: string }>({});
  const [trail, setTrail] = useState<{ area: Area; date: string; scroll: number; opener?: HTMLElement }[]>(() => initialTarget === "scan" ? [{ area: "Jornada", date, scroll: 0 }] : []);
  const returnFocus = useRef<HTMLElement | undefined>(undefined);
  const targetScroll = useRef<number | undefined>(undefined);
  const [libraryDate, setLibraryDate] = useState(initialTarget === "proofs" ? date : "");
  const [area, setArea] = useState<Area>(initialTarget === "scan" ? "Digitalização" : initialTarget === "proofs" ? "Comprovantes" : "Jornada"),
    [panel, setPanel] = useState<"manual" | "occurrence" | undefined>(initialTarget === "manual-entry" || initialTarget === "manual-exit" ? "manual" : undefined);
  const panelDraft = useRef(false);
  useEffect(() => { panelDraft.current = false; }, [panel]);
  const [now, setNow] = useState(timeNow),
    [msg, message] = useState(""),
    [side, setSide] = useState<Side>(initialTarget === "manual-exit" ? "exit" : "entry"),
    [manual, setManual] = useState(date);
  useEffect(() => {
    if (!msg) return;
    const timer = window.setTimeout(() => message(""), 5000);
    return () => window.clearTimeout(timer);
  }, [msg]);
  const [locating, setLocating] = useState(false),
    [geoError, setGeoError] = useState("");
  const [geo, setGeo] = useState<{ context: string; at: number; value: ReturnType<typeof proximity> }>();
  useCivilMinute(at => setNow(timeNow(at)));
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
  const different = problems.includes("Horários divergentes");
  const otherProblems = problems.filter((problem) => problem !== "Horários divergentes");
  const canQuick = active && date === today && !s.waived && !j[next];
  const nothingDue = s.waived && !j.entry && !j.exit;
  // Reading the receipt is the suggested path once a side has no proof and nothing is waiting to be associated.
  const scanFirst = !canQuick && !nothingDue && !different && active && date <= today && files.every((r) => r.linked) &&
    (["entry", "exit"] as const).some((k) => !files.some((r) => r.linked && r.side === k));
  const [detailsDate, setDetailsDate] = useState("");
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
    if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true });
    returnFocus.current = undefined;
  }, [area, trail]);
  useBackStep(trail.length > 0, back);
  function back() {
    if (scanGuard.current && !scanGuard.current()) return;
    const prev = trail.at(-1);
    if (!prev) return;
    targetScroll.current = prev.scroll;
    returnFocus.current = prev.opener;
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
          : [...trail, { area, date, scroll: document.querySelector("main")?.scrollTop ?? 0,
              opener: document.activeElement instanceof HTMLElement ? document.activeElement : undefined }];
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
  function openProofs(open?: string) {
    navigate("Comprovantes");
    setLibraryDate(date);
    setLibraryScope({ open });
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
      {!trail.length && onReturn && <Button variant="icon" className="compact-back" aria-label={"Voltar para " + returnTo} onClick={onReturn}>
        <Icon name="left" size={19} />
      </Button>}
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
          <Button variant="text" className="jour-date-today" onClick={() => show(today)} disabled={date === today}>
            {date === today ? <Icon name="today" size={18} /> : "Hoje"}
            {date === today && <span className="sr-only">Data atual</span>}
          </Button>
        </div>
      )}
      {area === "Jornada" ? (
        <div className="time-layout">
          <div className="stack">
            <JourneySummary day={j} kind={event.kind} title={event.title}
              label={journeyLabel({day: j, state: s, date, today, now, startDate: c.startDate, active})}
              tone={problems.length ? "warning" : s.complete ? "complete" : "info"} receipts={files}
              plan={active ? "Prevista · " + j.shift.start + "–" + j.shift.end + " · " + duration(end - start) :
                event.kind === "senac" ? "Atividade teórica no Senac." : date > schedule.contract.end ? "Contrato encerrado." : ""}
              showRecords={active || !!t.days[date]} expected={active} waived={s.waived}>
              {(active || t.days[date]) && <>
                  {different && <ProofDifferences receipts={files} day={j} onOpen={openProofs} />}
                  {s.total !== undefined && <div className="shift-total">
                    <span><strong>{duration(s.total)}</strong> registrados</span>
                    <small>{new Intl.NumberFormat("pt-BR", { signDisplay: "exceptZero" }).format(s.total - (end - start))} min em relação à previsão</small>
                  </div>}
                  {date === today && !j.exit && !s.waived && active && (!c.startDate || date >= c.startDate || !!t.days[date]) && <>
                    {j.entry && n < end && <div className="shift-meter">
                      <span>Faltam <strong>{shortDuration(end - n)}</strong> para a saída prevista</span>
                      <progress aria-label="Tempo decorrido até a saída prevista"
                        value={Math.min(elapsed, Math.max(1, end - minutes(j.entry.time)))} max={Math.max(1, end - minutes(j.entry.time))} />
                      <small>{shortDuration(elapsed)} desde a entrada registrada</small>
                    </div>}
                    {!j.entry && <p className="shift-time-context">{n < start ? "Início previsto em " + shortDuration(start - n) :
                      n < end ? "Atividade prevista em andamento · Entrada sem registro" : "Horário previsto encerrado · Entrada sem registro"}</p>}
                  </>}
                  {j.note && <p className="shift-note">{j.note}</p>}
                  {!!otherProblems.length && <Feedback tone="warning">{otherProblems.join(" · ")}</Feedback>}
                  {canQuick && (
                    <Button ref={quickAction} disabled={pending} onClick={quick}>
                      Registrar {sides[next].toLowerCase()} agora
                    </Button>
                  )}
                </>}
              {!!files.length && (
                <button className="time-row shift-proofs" onClick={() => openProofs()}>
                  <span><Icon name="archive" size={17} />{files.length === 1 ? "1 comprovante" : files.length + " comprovantes"} nesta data</span>
                  <Icon name="right" size={16} />
                </button>
              )}
              {(active || t.days[date]) && (
                <div className="shift-footer">
                  {!nothingDue && <details className="shift-tolerance">
                    <DisclosureTitle>Tolerâncias</DisclosureTitle>
                    <p>Entrada {clock(Math.max(0, start - j.shift.early))}–{clock(Math.min(1439, start + j.shift.early))} · Saída{" "}
                      {clock(Math.max(0, end - j.shift.late))}–{clock(Math.min(1439, end + j.shift.late))}</p>
                  </details>}
                  {active && date <= today && (
                    <button className="text-button" onClick={() => setPanel("occurrence")}>
                      Ocorrência / observação
                    </button>
                  )}
                </div>
              )}
            </JourneySummary>
            <div className="jour-shortcuts">
              <button data-primary={scanFirst} aria-label="Digitalizar comprovante" aria-describedby="scan-hint" onClick={() => navigate("Digitalização")}>
                <Icon name="scan" />
                <span><b>Digitalizar comprovante</b><small id="scan-hint">Lê os dados pela foto do papel</small></span>
              </button>
              {active && date <= today && (
                <button aria-label="Registro manual" aria-describedby="manual-hint" onClick={() => edit(date, next)}>
                  <Icon name="punch" />
                  <span><b>Registro manual</b><small id="manual-hint">Você digita o horário, sem foto</small></span>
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
            <details className="time-card journey-details" open={detailsDate === date}
              onToggle={(e) => setDetailsDate(e.currentTarget.open ? date : "")}>
              <DisclosureTitle>Detalhes e alterações da jornada</DisclosureTitle>
              {(j.entry || j.exit) && <>
                <h3>Registros</h3>
                {(["entry", "exit"] as const).map(
                  (k) =>
                    j[k] && (
                      <p key={k}>
                        {sides[k]} · {j[k]!.time} · {j[k]!.source} {j[k]!.location?.state}
                      </p>
                    ),
                )}
              </>}
              {!!files.length && <>
                <h3>Comprovantes</h3>
                {files.map((r) => (
                  <button key={r.id} className="time-row" onClick={() => openProofs(r.id)}>
                    <span>{r.side ? sides[r.side] : "Arquivo"} · {r.time ?? "sem horário"}</span>
                    <span>{discrepancy(r, j) || (r.linked ? "Associado" : j.attachment === r.id ? "Anexo da ocorrência" : "Sem associação")}</span>
                  </button>
                ))}
              </>}
              <h3>Histórico de alterações</h3>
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
                      aria-current={d === today ? "date" : undefined}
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
            </section>
            <section className="time-card time-resource-list" aria-label="Registros e revisão">
              <h2>Registros e revisão</h2>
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
            </section>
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
        <section className="time-card form-stack time-review">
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
              proof = grouped.get(d) ?? [];
            const dayIssues = issues(d, p, today, now, proof);
            const dayState = status(d, row, today, now, c.startDate);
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
                    <small>{[row.checked ? "Jornada conferida" : dayState.complete ? "Horários completos" : null, row.occurrence, ...dayIssues].filter(Boolean).join(" · ")}</small>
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
          onClose={() => {
            if (!pending && (!panelDraft.current || window.confirm("Descartar as alterações deste formulário?"))) setPanel(undefined);
          }}
        >
          <div onChange={() => { panelDraft.current = true; }}>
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
          </div>
        </Sheet>
      )}
    </div>
  );
}
