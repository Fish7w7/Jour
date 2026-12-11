import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, brDate, capitalize, formatDate, monday, saoPauloToday } from "../lib/dates";
import { kinds, type Preferences } from "../lib/schedule";
import { sides, type Side, type WriteTracker } from "../lib/time-model";
import { duration, punctual, timeNow } from "../lib/time-tracking";
import {
  applyEntries, checkDay, confirmWeek, planEntries, weekReview, weekSignature, weekStateLabels,
  type EntryValues, type WeekDay, type WeekReview as Week,
} from "../lib/weekly-review";
import { DisclosureTitle } from "./disclosure-title";
import { Icon } from "./icon";
import { Sheet } from "./sheets";
import { Button } from "./ui";
import { dayMark, outsideTolerance } from "./week-status";

const both = ["entry", "exit"] as const;
const count = (n: number, one: string, many: string) => n + " " + (n === 1 ? one : many);
const weekday = (date: string) => capitalize(formatDate(date, { weekday: "long" })).replace("-feira", "");
const month = (date: string) => formatDate(date, { month: "short" }).replace(".", "");
const dayName = (date: string) => weekday(date) + ", " + Number(date.slice(8)) + " " + month(date);

// The year only appears when it is not the current one, or when the week crosses into another.
export function weekRange(start: string, end: string, today: string) {
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const to = { day: "numeric", month: "long" } as const;
  const full = { ...to, year: "numeric" } as const;
  const from = start.slice(0, 7) === end.slice(0, 7) ? String(Number(start.slice(8)))
    : formatDate(start, sameYear ? to : full);
  return from + " a " + formatDate(end, sameYear && end.slice(0, 4) === today.slice(0, 4) ? to : full);
}

const hasMarks = (d: WeekDay) => !!(d.day.entry || d.day.exit);
const openReceipts = (d: WeekDay) =>
  d.receipts.filter((r) => !r.checked || (!r.linked && d.day.attachment !== r.id));

// Where each day goes. Days keep their chronological order inside a group.
function grouped(days: WeekDay[], today: string) {
  const attention: WeekDay[] = [], done: WeekDay[] = [], upcoming: WeekDay[] = [], free: WeekDay[] = [];
  for (const d of days) {
    const waiting = openReceipts(d).length > 0;
    if (!d.required && !hasMarks(d) && !d.conflicts.length && !waiting) free.push(d);
    else if (d.complete && d.checked && !d.conflicts.length && !waiting) done.push(d);
    else if (!hasMarks(d) && !d.receipts.length && !d.conflicts.length && !d.missing.length && d.date >= today) upcoming.push(d);
    else attention.push(d);
  }
  return { attention, done, upcoming, free };
}

function need(d: WeekDay): { text: string; tone?: "attention" } {
  if (d.conflicts.length) return { text: "Com divergência", tone: "attention" };
  if (d.missing.length) return {
    text: d.missing.length === 2 ? "Faltam entrada e saída" : "Falta a " + sides[d.missing[0]].toLowerCase(),
    tone: "attention",
  };
  if (d.complete && !d.checked) return { text: "Completa, a conferir" };
  if (openReceipts(d).length) return { text: "Comprovante a revisar", tone: "attention" };
  return { text: dayMark(d).label };
}

export function WeekReview({ p, today, now, date, onDate, write, pending, onDay, onProofs, onScan }: {
  p: Preferences; today: string; now: string; date: string; onDate: (date: string) => void;
  write: WriteTracker; pending: boolean;
  onDay: (date: string) => void; onProofs: (date: string) => void; onScan: (weekStart: string) => void;
}) {
  const view = useMemo(() => weekReview(p, date, today, now), [p, date, today, now]);
  const [entry, setEntry] = useState<{ focus?: string }>();
  const [summary, setSummary] = useState<string>();
  const { attention, done, upcoming, free } = grouped(view.days, today);
  const open = view.days.filter((d) => d.practice && !d.waived && !d.future);
  const unreached = view.days.filter((d) => d.required && d.future && !d.complete).length;
  const toCheck = view.complete - view.reviewedDays;
  const reviewed = view.state === "reviewed";
  // Reading the receipts is the main path while something is still to be recorded.
  const scanFirst = !reviewed && !view.canConfirm && view.state !== "empty";
  const proofsButton = (d: WeekDay) => d.receipts.length > 0 &&
    <Button variant="text" onClick={() => onProofs(d.date)}>
      {d.conflicts.length ? "Resolver nos comprovantes" : count(d.receipts.length, "comprovante", "comprovantes")}
    </Button>;
  return (
    <div className="week-review">
      <header className="week-header">
        <div className="week-nav">
          <Button variant="icon" aria-label="Semana anterior" onClick={() => onDate(addDays(view.start, -7))}>
            <Icon name="left" size={19} />
          </Button>
          <h2 aria-live="polite">{weekRange(view.start, view.end, today)}</h2>
          <Button variant="icon" aria-label="Próxima semana" onClick={() => onDate(addDays(view.start, 7))}>
            <Icon name="right" size={19} />
          </Button>
        </div>
        {(view.lastPractice || view.start !== monday(today)) && <div className="week-context">
          {view.lastPractice && <p>
            Último dia de prática: {formatDate(view.lastPractice, { weekday: "long" }).replace("-feira", "")}, {Number(view.lastPractice.slice(8))}
            {view.lastScheduled && view.lastScheduled > view.lastPractice &&
              <> (a programação oficial ia até {formatDate(view.lastScheduled, { weekday: "long" }).replace("-feira", "")})</>}
          </p>}
          {view.start !== monday(today) && <Button variant="text" onClick={() => onDate(today)}>Semana atual</Button>}
        </div>}
      </header>

      <section className="week-summary" data-state={view.state} aria-label="Resumo do progresso">
        <p className="week-state">
          <Icon name={reviewed ? "complete" : view.state === "pending" || view.state === "reopened" ? "alert" : "today"} size={16} />
          {reviewed
            ? "Semana conferida em " + new Date(view.reviewedAt!).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
            : weekStateLabels[view.state]}
        </p>
        {view.journeys > 0 ? <>
          <p className="week-headline"><b>{view.reviewedDays} de {view.journeys}</b> {view.journeys === 1 ? "jornada conferida" : "jornadas conferidas"}</p>
          <progress className="jour-bar" aria-label="Jornadas conferidas" value={view.reviewedDays} max={view.journeys} />
        </> : <p className="week-note">Nenhuma jornada desta semana exige ponto.</p>}
        {view.state !== "empty" && <p className="week-facts">
          <span data-attention={view.missing > 0 || undefined}>
            {view.missing ? count(view.missing, "marcação pendente", "marcações pendentes") : "Nenhuma marcação pendente"}
          </span>
          <span data-attention={view.conflicts.length > 0 || undefined}>
            {view.conflicts.length ? count(view.conflicts.length, "divergência", "divergências") : "Nenhuma divergência"}
          </span>
          {toCheck > 0 && <span>{count(toCheck, "jornada completa a conferir", "jornadas completas a conferir")}</span>}
        </p>}
        {view.pendingReceipts.length > 0 && <p className="week-note">
          {count(view.pendingReceipts.length, "comprovante aguarda", "comprovantes aguardam")} revisão ou associação.
        </p>}
        {view.state === "reopened" && <p className="week-note">Há algo novo ou pendente desde a última conferência. O que não mudou continua conferido.</p>}
      </section>

      <div className="week-actions">
        <Button variant={scanFirst ? "primary" : "secondary"} onClick={() => onScan(view.start)}>
          <Icon name="scan" size={18} /> Digitalizar comprovantes
        </Button>
        <Button variant="text" disabled={!open.length} onClick={() => setEntry({})}>
          <Icon name="edit" size={16} /> Lançar horários manualmente
        </Button>
      </div>

      {attention.length > 0 && <section className="week-group" aria-labelledby="week-attention">
        <h3 id="week-attention">Precisam de atenção</h3>
        <ul className="week-list">
          {attention.map((d) => {
            const state = need(d);
            const absent = both.filter((side) => !d.day[side]);
            const canFill = d.practice && !d.waived && !d.future && absent.length > 0;
            return (
              <li key={d.date} className="week-pending" data-today={d.date === today || undefined}>
                <div className="week-day-heading">
                  <button type="button" className="week-day-title" onClick={() => onDay(d.date)}>
                    <h4>{dayName(d.date)}</h4>
                    <Icon name="right" size={14} />
                  </button>
                  <span data-tone={state.tone}>{state.text}</span>
                </div>
                <dl className="week-times">
                  {both.map((side) => {
                    const mark = d.day[side];
                    const classification = mark && punctual(side, mark, d.day);
                    const note = mark ? classification !== "Dentro da tolerância" && classification
                      : d.practice && !d.waived && "previsto " + (side === "entry" ? d.day.shift.start : d.day.shift.end);
                    return (
                      <div key={side}>
                        <dt>{sides[side]}</dt>
                        <dd data-missing={!mark || undefined}>{mark?.time ?? "—"}{!mark && <span className="sr-only">sem registro</span>}</dd>
                        {note && <dd className="week-time-note">{note}</dd>}
                      </div>
                    );
                  })}
                </dl>
                {(d.conflicts.length > 0 || d.notes.length > 0) &&
                  <p className="week-problem"><Icon name="alert" size={15} />{[...d.conflicts, ...d.notes].join(" · ")}</p>}
                <div className="week-day-actions">
                  {canFill && <Button variant="text" className="week-act" onClick={() => setEntry({ focus: d.date })}>
                    {absent.length === 2 ? "Lançar horários" : "Completar " + sides[absent[0]].toLowerCase()}
                  </Button>}
                  {d.complete && !d.checked && !d.conflicts.length &&
                    <Button variant="text" className="week-act" disabled={pending} onClick={() => void write((t) => checkDay(t, d.date, d.day))}>
                      <Icon name="check" size={16} /> Conferir<span className="sr-only"> {dayName(d.date)}</span>
                    </Button>}
                  {d.conflicts.length > 0 && d.receipts.length === 0 &&
                    <Button variant="text" className="week-act" onClick={() => onDay(d.date)}>Resolver</Button>}
                  {proofsButton(d)}
                </div>
              </li>
            );
          })}
        </ul>
      </section>}

      {done.length > 0 && <section className="week-group" aria-labelledby="week-done">
        <h3 id="week-done">Conferidas</h3>
        <ul className="week-list">
          {done.map((d) => <li key={d.date}>
            <details className="week-checked">
              <summary>
                <Icon name="complete" size={18} />
                <span className="week-checked-day">{dayName(d.date)}
                  {outsideTolerance(d) && <small>Fora da tolerância</small>}
                </span>
                <span className="week-checked-times">{d.day.entry?.time} – {d.day.exit?.time}</span>
                <span className="sr-only">Conferida</span>
                <Icon name="down" size={15} className="week-chevron" />
              </summary>
              <div className="week-checked-body">
                <dl>
                  {both.map((side) => d.day[side] && <div key={side}>
                    <dt>{sides[side]} · {d.day[side]!.time}</dt>
                    <dd>{punctual(side, d.day[side]!, d.day)} · {d.day[side]!.source}</dd>
                  </div>)}
                </dl>
                {d.day.note && <p className="week-note">{d.day.note}</p>}
                {d.notes.length > 0 && <p className="week-problem"><Icon name="alert" size={15} />{d.notes.join(" · ")}</p>}
                <div className="week-day-actions">
                  <Button variant="text" onClick={() => onDay(d.date)}>Abrir o dia</Button>
                  {proofsButton(d)}
                </div>
              </div>
            </details>
          </li>)}
        </ul>
      </section>}

      {upcoming.length > 0 && <section className="week-group" aria-labelledby="week-upcoming">
        <h3 id="week-upcoming">Próximas jornadas</h3>
        <ul className="week-list">
          {upcoming.map((d) => <li key={d.date}>
            <button type="button" className="week-line" onClick={() => onDay(d.date)}>
              <span>{dayName(d.date)}</span>
              <span>{d.day.shift.start} – {d.day.shift.end}</span>
              <Icon name="right" size={14} />
            </button>
          </li>)}
        </ul>
      </section>}

      {free.length > 0 && <details className="week-others">
        <DisclosureTitle>Dias sem obrigação de ponto ({free.length})</DisclosureTitle>
        <ul>{free.map((d) => <li key={d.date}>
          <button type="button" className="week-line" onClick={() => onDay(d.date)}>
            <span>{dayName(d.date)}</span>
            <span>{d.waived ? d.day.occurrence : d.practice ? "Anterior ao acompanhamento" : kinds[d.kind].label}</span>
            <Icon name="right" size={14} />
          </button>
          {proofsButton(d)}
        </li>)}</ul>
      </details>}

      {view.state !== "empty" && !reviewed && <section className="week-finish" aria-label="Conclusão da conferência">
        {!view.canConfirm && <p className="week-note">
          {view.missing || view.conflicts.length ? "Resolva as pendências para concluir."
            : unreached ? (unreached === 1 ? "Ainda falta chegar 1 jornada." : "Ainda faltam chegar " + unreached + " jornadas.")
            : "Complete os registros para concluir."} O que você já lançou está salvo.
        </p>}
        <Button variant={view.canConfirm ? "primary" : "secondary"} disabled={!view.canConfirm || pending}
          onClick={() => setSummary(weekSignature(view))}>Concluir conferência</Button>
      </section>}

      {entry && <WeekEntry p={p} view={view} focus={entry.focus} write={write} pending={pending} onClose={() => setEntry(undefined)} />}
      {summary && <Sheet title="Resumo da semana" onClose={() => setSummary(undefined)}
        actions={<Button disabled={pending || !view.canConfirm} onClick={async () => {
          if (await write((t) => confirmWeek(t, p, view.start, saoPauloToday(), timeNow(), summary))) setSummary(undefined);
        }}>Confirmar conferência</Button>}>
        <div className="week-confirm">
          <div className="week-confirm-lead">
            <p>{weekRange(view.start, view.end, today)}</p>
            <p><b>{count(view.journeys, "jornada prática", "jornadas práticas")}</b> · <b>{duration(view.total)}</b> registradas</p>
          </div>
          <dl>{view.days.filter(hasMarks).map((d) =>
            <div key={d.date}><dt>{dayName(d.date)}</dt><dd>{d.day.entry?.time ?? "—"} – {d.day.exit?.time ?? "—"}</dd></div>)}</dl>
          <ul className="week-checklist">
            {[
              count(view.recorded, "horário registrado", "horários registrados"),
              view.recorded - view.checked > 0
                ? count(view.recorded - view.checked, "marcação será conferida agora", "marcações serão conferidas agora")
                : count(view.checked, "marcação conferida", "marcações conferidas"),
              "Nenhuma divergência pendente",
            ].map((text) => <li key={text}><Icon name="check" size={16} />{text}</li>)}
          </ul>
          {view.pendingReceipts.length > 0 && <p className="week-note">
            {count(view.pendingReceipts.length, "comprovante continua arquivado", "comprovantes continuam arquivados")} sem associação.
          </p>}
        </div>
      </Sheet>}
    </div>
  );
}

// Several days at once. Fields start with what is recorded and stay empty otherwise: the scheduled time is
// never filled in for the person.
function WeekEntry({ p, view, focus, write, pending, onClose }: {
  p: Preferences; view: Week; focus?: string; write: WriteTracker; pending: boolean; onClose: () => void;
}) {
  // The records as they were when the form opened. Only fields the person changed are saved.
  const [days] = useState(() => view.days.filter((d) => d.practice && !d.waived && !d.future));
  const [initial] = useState<EntryValues>(() => Object.fromEntries(days.map((d) =>
    [d.date, { entry: d.day.entry?.time ?? "", exit: d.day.exit?.time ?? "", note: d.day.note ?? "" }])));
  const [values, setValues] = useState(initial);
  const [reviewing, setReviewing] = useState(false);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [noted, setNoted] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const changed: EntryValues = Object.fromEntries(days.map((d) => {
    const was = initial[d.date], is = values[d.date];
    return [d.date, {
      entry: is.entry !== was.entry ? is.entry : "",
      exit: is.exit !== was.exit ? is.exit : "",
      note: is.note !== was.note ? is.note : p.tracking?.days[d.date]?.note ?? "",
    }];
  }));
  const plan = planEntries(p, changed, saoPauloToday(), timeNow());
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useEffect(() => {
    if (!focus) return;
    // The sheet focuses its title when it opens; the chosen day comes right after.
    const frame = requestAnimationFrame(() => {
      const fields = [...(form.current?.querySelectorAll<HTMLInputElement>(`[data-day="${focus}"] input[type=time]`) ?? [])];
      const target = fields.find((field) => !field.value) ?? fields[0];
      target?.closest("fieldset")?.scrollIntoView({ block: "center" });
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);
  const set = (date: string, key: Side | "note", value: string) => {
    setValues((all) => ({ ...all, [date]: { ...all[date], [key]: value } }));
    setErrors((all) => ({ ...all, [date]: "" }));
  };
  const close = () => {
    if (!pending && (!dirty || window.confirm("Descartar os horários digitados e ainda não salvos?"))) onClose();
  };
  const total = plan.changes.length + plan.notes.length;
  return (
    <Sheet title={reviewing ? "Confirmar lançamento" : "Lançar horários"} onClose={close}
      onBack={reviewing ? () => setReviewing(false) : undefined} backLabel="Voltar para o lançamento"
      actions={reviewing
        ? <Button disabled={pending || !total || (plan.corrections.length > 0 && !reason.trim())} onClick={async () => {
            if (await write((t) => applyEntries(t, p, plan, reason))) onClose();
            else setFailed(true);
          }}>Confirmar e salvar</Button>
        : <Button type="submit" form="week-entry-form">Revisar alterações</Button>}>
      {reviewing ? (
        <div className="week-confirm form-stack">
          <ul className="week-changes">
            {plan.changes.map((c) => <li key={c.date + c.side}>
              <span>{dayName(c.date)} · {sides[c.side]}</span>
              <b>{c.before ? c.before + " → " : ""}{c.after}</b>
              <small>{c.before ? "Correção · " : ""}{c.classification}</small>
            </li>)}
            {plan.notes.map((n) => <li key={n.date}>
              <span>{dayName(n.date)} · Observação</span><small>{n.after || "Será apagada"}</small>
            </li>)}
          </ul>
          {plan.corrections.length > 0 && <label>
            Motivo {plan.corrections.length === 1 ? "da correção" : "das correções"}
            <input value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
          </label>}
          <p className="week-note">Os horários entram como registro manual, com a data de hoje no histórico.</p>
          {failed && <p role="alert" className="form-error">Nada foi salvo. Os registros podem ter mudado: feche e abra o lançamento de novo.</p>}
        </div>
      ) : (
        <form ref={form} id="week-entry-form" className="week-entry form-stack" noValidate onSubmit={(event) => {
          event.preventDefault();
          setErrors(plan.errors);
          setFailed(false);
          if (Object.keys(plan.errors).length) return;
          if (!total) return setErrors({ form: "Nenhum horário novo para salvar." });
          setReviewing(true);
        }}>
          <p className="week-note">Copie os horários dos comprovantes. O que ficar vazio continua pendente.</p>
          {days.map((d) => <fieldset key={d.date} data-day={d.date} aria-describedby={errors[d.date] ? "week-error-" + d.date : undefined}>
            <legend>{dayName(d.date)} <small>Previsto {d.day.shift.start}–{d.day.shift.end}</small></legend>
            <div className="week-entry-times">
              {both.map((side) => <label key={side}>
                {sides[side]}
                <input type="time" value={values[d.date][side]} aria-invalid={errors[d.date] ? true : undefined}
                  onChange={(e) => set(d.date, side, e.target.value)} />
                {initial[d.date][side] && !values[d.date][side] && <small>{initial[d.date][side]} será mantido</small>}
              </label>)}
            </div>
            {noted[d.date] || values[d.date].note ? <label>
              Observação
              <input value={values[d.date].note} maxLength={1000} onChange={(e) => set(d.date, "note", e.target.value)} />
            </label> : <Button variant="text" onClick={() => setNoted((all) => ({ ...all, [d.date]: true }))}>
              Adicionar observação
            </Button>}
            {errors[d.date] && <p id={"week-error-" + d.date} role="alert" className="form-error">{errors[d.date]}</p>}
          </fieldset>)}
          {errors.form && <p role="alert" className="form-error">{errors.form}</p>}
          {Object.keys(errors).some((key) => key !== "form" && errors[key]) &&
            <p role="alert" className="form-error">Corrija {Object.keys(errors).filter((k) => errors[k]).map((k) => brDate(k).slice(0, 5)).join(", ")} para continuar.</p>}
        </form>
      )}
    </Sheet>
  );
}
