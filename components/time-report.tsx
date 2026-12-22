import { availableFile, usePhotoInventory } from "./photo-manager";
import { Button } from "./ui";
import { Icon } from "./icon";
import { DisclosureTitle } from "./disclosure-title";
import { useMemo, useState } from "react";
import { brDate,addDays, capitalize, longDate, moveMonth, formatDate, monthGrid, monthLabel, week, weekRange } from "../lib/dates";
import { schedule, type Preferences } from "../lib/schedule";
import { timeStatistics } from "../lib/time-statistics";
import { duration, punctual } from "../lib/time-tracking";
import { download } from "../lib/time-files";
import { occurrences } from "../lib/time-model";



export function TimeReport({
  p,
  date,
  today,
  now,
  mode,
  visible,
  onDay,
  onResolve,
}: {
  p: Preferences;
  date: string;
  today: string;
  now: string;
  visible:boolean;
  mode: "Histórico" | "Estatísticas" | "Pendências";
  onDay: (d: string) => void;
  onResolve: (d: string, issue: string) => void;
}) {
  const [range, setRange] = useState(mode === "Pendências" ? "Contrato" : "Mês"),
    [from, setFrom] = useState(date),
    [to, setTo] = useState(date),
    [anchor, setAnchor] = useState(mode === "Histórico" && date > today ? today : date);
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [notes, setNotes] = useState(false),
    [showProof, setProof] = useState(false);
  const [future, setFuture] = useState(false),
    [summary, setSummary] = useState(true),
    [metrics, setMetrics] = useState(true),
    [details, setDetails] = useState(true),
    [observations, setObservations] = useState(false);
  const ds =
    range === "Semana"
      ? week(anchor || date)
      : monthGrid(anchor || date).filter((d) => d.startsWith((anchor || date).slice(0, 7)));
  const [start, end] =
    range === "Contrato"
      ? [schedule.contract.start, schedule.contract.end]
      : range === "Personalizado"
        ? [from, to]
        : [ds[0], ds.at(-1)!];
  const { rows, stats, past } = useMemo(() => timeStatistics(p, start, end, today, now), [p, start, end, today, now]);
  const inventory = usePhotoInventory(p, visible && mode === "Estatísticas");
  const shown = rows.filter(
    (r) =>
      (mode !== "Estatísticas" || r.work) &&
      (mode !== "Histórico" || future || r.d <= today) &&
      (mode!=="Histórico" || r.d>=(p.tracking?.config.startDate??start) || !!p.tracking?.days[r.d] || !!r.proof.length) &&
      (!search || search === r.d) &&
      (mode !== "Pendências" || r.problems.length) &&
      (!filter ||
        [
          r.s.label,
          r.j.occurrence,
          punctual("entry", r.j.entry, r.j),
          punctual("exit", r.j.exit, r.j),
          r.proof.length ? "Com foto ou metadados" : "Sem comprovante",
        ].includes(filter)),
  );
  const header = [
    "Data",
    "Prevista",
    "Tolerância entrada/saída (min)",
    "Entrada",
    "Saída",
    "Tempo",
    "Situação",
    "Pontualidade entrada",
    "Pontualidade saída",
    ...(notes ? ["Justificativa"] : []),
    ...(observations ? ["Observação"] : []),
    ...(showProof ? ["Comprovantes"] : []),
  ];
  const data = shown.map(({ d, j, s, proof }) => [
    brDate(d),
    j.shift.start + "–" + j.shift.end,
    j.shift.early + "/" + j.shift.late,
    j.entry?.time ?? "",
    j.exit?.time ?? "",
    s.total === undefined ? "" : duration(s.total),
    s.label,
    punctual("entry", j.entry, j),
    punctual("exit", j.exit, j),
    ...(notes ? [j.occurrence ?? ""] : []),
    ...(observations ? [j.note ?? ""] : []),
    ...(showProof ? [String(proof.length)] : []),
  ]);
  const values = Object.fromEntries(stats),
    proofs = rows.filter((r) => r.work).flatMap((r) => r.proof);
  const periodProofs = rows.flatMap(row => row.proof);
  const photos = inventory.data && periodProofs.filter(proof => availableFile(proof, inventory.data?.files)).length;
  const pendingDays = rows.filter(row => row.problems.length > 0).length;
  const historyByMonth = new Map<string, typeof shown>();
  if (mode === "Histórico") for (const row of [...shown].reverse()) {
    const month = row.d.slice(0, 7), group = historyByMonth.get(month);
    if (group) group.push(row);
    else historyByMonth.set(month, [row]);
  }
  const highlights = [
    ["Práticas previstas", values["Práticas previstas"]],
    ["Jornadas completas", values["Jornadas completas"]],
    ["Tempo registrado", values["Tempo registrado"]],
    ["Comprovantes", proofs.length],
  ];
  const groups: Record<string, number> = {
    Completas: 0,
    Incompletas: 0,
    "Sem registro": 0,
    "Faltas informadas": 0,
    Dispensas: 0,
  };
  for (const { j, s } of past) {
    const k = s.waived
      ? j.occurrence === "Dispensa informada"
        ? "Dispensas"
        : "Faltas informadas"
      : s.complete
        ? "Completas"
        : j.entry || j.exit
          ? "Incompletas"
          : "Sem registro";
    groups[k]++;
  }
  const cards = (
    <dl className="report-kpis">
      {highlights.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
  const display = (k: string) =>
    k.replace(
      "Regularidade · completas na tolerância / decorridas não dispensadas",
      "Jornadas completas na tolerância / jornadas não dispensadas",
    );
  const title = "Relatório pessoal de acompanhamento de jornada — Jour";
  function csv() {
    const quote = (s: string) => '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
    download(
      new Blob(
        [
          "\ufeff" +
            [
              [title],
              ["O documento não substitui o espelho de ponto oficial do empregador."],
              [brDate(start), brDate(end)],
              ...stats.map(([k, v]) => [k, String(v)]),
              header,
              ...data,
            ]
              .map((row) => row.map(quote).join(";"))
              .join("\r\n"),
        ],
        { type: "text/csv;charset=utf-8" },
      ),
      "jour-jornadas.csv",
    );
  }
  return (
    <section hidden={!visible} className="time-card form-stack report-screen">
      <div className="period-control">
        <button
          disabled={!["Mês", "Semana"].includes(range)}
          aria-label="Período anterior"
          onClick={() =>
            setAnchor(range === "Mês" ? moveMonth(anchor || date, -1) : addDays(anchor || date, -7))
          }
        >
          <Icon name="left" size={18} />
        </button>
        <b aria-live="polite">
          {range === "Mês" ? capitalize(monthLabel(start)) : range === "Semana" ? weekRange(start, end, today) :
            range === "Contrato" ? "Todo o contrato" : brDate(start) + " – " + brDate(end)}
        </b>
        <button
          disabled={!["Mês", "Semana"].includes(range)}
          aria-label="Próximo período"
          onClick={() =>
            setAnchor(range === "Mês" ? moveMonth(anchor || date, 1) : addDays(anchor || date, 7))
          }
        >
          <Icon name="right" size={18} />
        </button>
      </div>
      <details>
        <DisclosureTitle>Período e filtros</DisclosureTitle>
        <div className="form-columns">
          <label>
            Período
            <select value={range} onChange={(e) => setRange(e.target.value)}>
              {["Semana", "Mês", "Personalizado", "Contrato"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {range !== "Contrato" && range !== "Personalizado" && (
            <label>
              Data de referência
              <input type="date" value={anchor} onChange={(e) => setAnchor(e.target.value)} />
            </label>
          )}
        </div>
        {range === "Personalizado" && (
          <div className="form-columns">
            <label>
              De
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              Até
              <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
        )}
        {mode!=="Estatísticas"&&<>          <label>
            Buscar data no período
            <input type="date" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label>
            Filtrar registros
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Todos</option>
              {[
                "Aguardando",
                "Sem registro",
                "Completo",
                "Incompleto",
                "Inconsistente",
                "Entrada registrada",
                "Saída registrada",
                "Dentro da tolerância",
                "Entrada atrasada",
                "Entrada antecipada",
                "Saída antecipada",
                "Saída tardia",
                ...occurrences,
                "Sem comprovante",
                "Com foto ou metadados",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {mode === "Histórico" && (
            <label className="check-row">
              <input type="checkbox" checked={future} onChange={(e) => setFuture(e.target.checked)} />
              Mostrar jornadas futuras
            </label>
          )}
</>}
      </details>
      {mode === "Estatísticas" ? (
        <>
          <section className="stats-snapshot" aria-label="Resumo do período">
            <div className="stats-lead"><span>Tempo registrado</span><strong>{values["Tempo registrado"]}</strong><small>Em jornadas completas no período</small></div>
            <dl className="report-kpis">
              {[
                ["Jornadas completas", values["Jornadas completas"]],
                ["Práticas decorridas", values["Práticas decorridas"]],
                ["Datas com pendências", pendingDays],
                ["Comprovantes registrados", periodProofs.length],
                ["Fotografias disponíveis", photos ?? (inventory.error ? "Indisponível" : "Medindo…")],
              ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          </section>
          <small>
            Planejamento do período inteiro · índices acompanhados desde{" "}
            {brDate(p.tracking?.config.startDate ?? schedule.contract.start)}
          </small>
          <section className="stats-section">
            <h3>Situação das jornadas</h3>
            <small>
              {past.length} {past.length===1?"jornada decorrida":"jornadas decorridas"} no acompanhamento · ocorrências de frequência têm prioridade
              na distribuição.
            </small>
            <div className="stat-bars">
              {Object.entries(groups).map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <progress aria-label={k + " · " + v + " de " + past.length + " jornadas"} value={v} max={past.length || 1} />
                  <b>{v}</b>
                </div>
              ))}
            </div>
          </section>
          <section className="stats-section">
            <h3>Pontualidade</h3>
            {(["entry", "exit"] as const).map((k) => {
              const marks = past.filter((r) => r.j[k]),
                n = marks.filter((r) => punctual(k, r.j[k], r.j) === "Dentro da tolerância").length;
              return (
                <div className="punctual-line" key={k}>
                  <b>{k === "entry" ? "Entrada" : "Saída"}</b>
                  <span>{marks.length ? n + " de " + marks.length + " na tolerância" : "Sem registros"}</span>
                  <progress aria-label={(k === "entry" ? "Entrada" : "Saída") + " · " + n + " de " + marks.length + " na tolerância"} max={marks.length || 1} value={n} />
                  <small>Média · {values[k === "entry" ? "Média de entrada" : "Média de saída"]}</small>
                </div>
              );
            })}
          </section>
          <details>
            <DisclosureTitle>Métricas detalhadas</DisclosureTitle>
            <dl className="time-facts">
              {stats.map(([k, v]) => (
                <div key={k}>
                  <dt>{display(k)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p>
              {rows.filter((r) => r.problems.includes("Horários divergentes")).length} jornadas com
              divergências a revisar
            </p>
          </details>
          <details className="stats-section">
            <DisclosureTitle>Personalizar relatório</DisclosureTitle>
            {(
              [
                ["Resumo", summary, setSummary],
                ["Estatísticas", metrics, setMetrics],
                ["Registros detalhados", details, setDetails],
                ["Observações", observations, setObservations],
                ["Jornadas futuras", future, setFuture],
              ] as const
            ).map(([label, v, set]) => (
              <label className="check-row" key={label}>
                <input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} />
                {label}
              </label>
            ))}
            <label className="check-row">
              <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} />
              Incluir justificativas
            </label>
            <label className="check-row">
              <input type="checkbox" checked={showProof} onChange={(e) => setProof(e.target.checked)} />
              Incluir quantidade de comprovantes
            </label>
          </details>
          <div className="form-columns">
            <Button variant="secondary" onClick={csv}>
              Exportar CSV
            </Button>
            <Button variant="secondary" disabled={!summary&&!details&&!metrics} onClick={() => window.print()}>
              Imprimir / salvar PDF
            </Button>
          </div>
          <article className={visible ? "time-print" : "sr-only"} data-summary-only={!details}>
            <header>
              <b>Jour</b>
              <span>Acompanhamento pessoal</span>
            </header>
            <h1>{title}</h1>
            <p>
              {brDate(start)} a {brDate(end)} · Gerado em {brDate(today)} · Acompanhamento desde {brDate(p.tracking?.config.startDate??schedule.contract.start)}
            </p>
            {summary && cards}
            {metrics && (
              <section>
                <h2>Indicadores do período</h2>
                <dl className="print-metrics">
                  {stats.map(([k, v]) => (
                    <div key={k}>
                      <dt>{display(k)}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            {details && (
              <>
                <h2>Registros de jornada</h2>
                <table>
                  <thead>
                    <tr>
                      {header.map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data
                      .filter((_, i) => future || shown[i].d <= today)
                      .map((row) => (
                        <tr key={row[0]}>
                          {row.map((s, i) => (
                            <td key={i}>{s}</td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </>
            )}
            <footer>
              Jour · Relatório pessoal. O documento não substitui o espelho de ponto oficial do empregador.
            </footer>
          </article>
        </>
      ) : (
        <>
          {!shown.length && (
            <div className="empty-report">
              {mode === "Pendências" && <Icon name="complete" className="success-icon" size={32} />}
              <h3>{mode === "Pendências" ? "Tudo em dia" : "Nenhuma jornada"}</h3>
              <p>{mode==="Pendências"?"Nenhuma pendência encontrada neste período.":"Experimente outro período ou filtro."}</p>
            </div>
          )}
          {mode === "Pendências"
            ? Array.from(new Set(shown.flatMap((r) => r.problems))).map((problem) => (
                <section key={problem} className="report-group">
                  <h3>{problem}</h3>
                  {shown
                    .filter((r) => r.problems.includes(problem))
                    .reverse()
                    .map((r) => (
                      <button className="time-row" key={r.d} onClick={event => { event.currentTarget.focus(); onResolve(r.d, problem); }}>
                        <b>{capitalize(formatDate(r.d, { weekday: "long", day: "numeric", month: "long" }))}</b>
                        <span className="report-go">Revisar <Icon name="right" size={15} /></span>
                      </button>
                    ))}
                </section>
              ))
            : [...historyByMonth].map(([month, records]) => <section key={month} className="report-group">
                <div className="report-month">
                  {/* A single month is already named by the period above. */}
                  <h3>{range === "Mês" ? records.length + (records.length === 1 ? " jornada" : " jornadas") : capitalize(monthLabel(records[0].d))}</h3>
                  <small>{duration(records.reduce((sum, r) => sum + (r.s.total ?? 0), 0))} registrados</small>
                </div>
                {records.map(({d,j,s,proof,problems}) => <button key={d} type="button" className="time-row history-row" onClick={event => {
                  event.currentTarget.focus(); onDay(d);
                }}>
                  <span className="history-day"><span className="sr-only">{longDate(d)}</span>
                    <b aria-hidden="true">{Number(d.slice(-2))}</b><small aria-hidden="true">{formatDate(d,{weekday:"short"}).replace(".", "")}</small></span>
                  <span className="history-copy">
                    <b>{j.entry || j.exit ? (j.entry?.time ?? "Sem entrada") + " – " + (j.exit?.time ?? (d === today ? "em andamento" : "sem saída")) : s.label}</b>
                    {problems.length ? <small data-tone="attention"><Icon name="alert" size={14} />{problems.join(", ")}</small> :
                      j.checked ? <small data-tone="done"><Icon name="complete" size={14} />Conferida</small> :
                      (j.entry || j.exit) && <small>{s.label}</small>}
                    {proof.length > 0 && <small><Icon name="archive" size={14} />{proof.length + (proof.length === 1 ? " comprovante" : " comprovantes")}</small>}
                  </span>
                  <span className="history-total">{s.total !== undefined && duration(s.total)}</span>
                  <Icon name="right" size={15} />
                </button>)}
              </section>)}
        </>
      )}
    </section>
  );
}
