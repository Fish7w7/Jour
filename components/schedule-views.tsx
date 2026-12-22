import { useId } from "react";
import type { Appearance } from "../lib/appearance";
import type { CalendarItem } from "../lib/calendar";
import { capitalize, formatDate, longDate, week, weekRange } from "../lib/dates";
import { agendaDay, contractProgress, eventHours, kinds } from "../lib/schedule";
import { routineKind } from "../lib/today";
import { useCalendarGestures } from "./calendar-gestures";
import { Icon } from "./icon";
import { Button } from "./ui";

export type Entry = Omit<ReturnType<typeof agendaDay>, "personal"> & { personal?: ReturnType<typeof agendaDay>["personal"] };
export type DayLookup = (date: string) => Entry;
const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export function SectionHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="section-heading"><h2>{title}</h2>{children}</div>;
}

export function WeekStrip({ selected, today, onSelect, onMove, lookup, items }: {
  selected: string; today: string; onSelect: (date: string) => void; onMove: (step: number) => void;
  lookup: DayLookup; items: (date: string) => CalendarItem[];
}) {
  const dates = week(selected);
  const gestures = useCalendarGestures(true, onMove, () => {});
  return <section className="routine-week" aria-label="Sua semana">
    <div className="routine-week-heading">
      <strong>{weekRange(dates[0], dates[6], today)}</strong>
      <div>
        <Button variant="icon" aria-label="Semana anterior" onClick={() => onMove(-1)}><Icon name="left" size={17} /></Button>
        <Button variant="icon" aria-label="Próxima semana" onClick={() => onMove(1)}><Icon name="right" size={17} /></Button>
      </div>
    </div>
    <div className="week-strip grid grid-cols-7" {...gestures}>
      {dates.map((date, i) => {
        const entry = lookup(date), kind = routineKind(entry);
        const personal = items(date).some(item => item.source === "personal" || item.source === "birthday");
        return <button type="button" key={date} className="week-day" aria-pressed={date === selected}
          aria-current={date === today ? "date" : undefined}
          aria-label={`${longDate(date)} · ${kind}${entry.personal ? " · Ajuste pessoal" : ""}${personal ? " · Item pessoal" : ""}`}
          onClick={() => onSelect(date)}>
          <span>{weekdays[i]}</span><strong>{Number(date.slice(-2))}</strong>
          <span className="week-categories" data-kind={entry.event.kind}>
            <Icon name={!entry.official && !entry.personal ? "minus" : kinds[entry.event.kind].icon} size={13} />
            {personal && <span className="personal-marker" aria-hidden="true" />}
          </span>
        </button>;
      })}
    </div>
  </section>;
}

export function DateHeading({ today, date = today, onReset }: { today: string; date?: string; onReset?: () => void }) {
  return <div className="routine-heading" data-consulting={date !== today || undefined}>
    <div><h1 tabIndex={-1}>{date === today ? "Hoje" : <time dateTime={date}>{capitalize(longDate(date))}</time>}</h1>
      {date === today && <time dateTime={today}>{capitalize(formatDate(today, { weekday: "long", day: "numeric", month: "long" }))}</time>}</div>
    {date !== today && (
      <Button variant="text" onClick={event => {
        event.currentTarget.parentElement?.querySelector("h1")?.focus({ preventScroll: true });
        onReset?.();
      }}>Voltar para hoje</Button>
    )}
  </div>;
}

export function Hero({ entry, style, moment, departure, onDetails }: {
  entry: Entry; style: Appearance["cardStyle"]; moment?: string; departure?: string; onDetails?: () => void;
}) {
  const { event, personal } = entry;
  const hours = eventHours(event), kind = routineKind(entry);
  const title = !entry.official && !personal ? kind : event.title;
  const titleId = useId();
  return <section className="hero hero-surface routine-hero" data-kind={event.kind} data-quiet={!hours && !personal ? true : undefined}
    data-card-style={style} aria-labelledby={titleId}>
    <div className="routine-hero-label"><Icon name={kinds[event.kind].icon} size={20} />
      <span>{kind === title ? "Programação do dia" : kind}{personal && " · Ajuste pessoal"}</span>
    </div>
    <div className="date-reveal" key={event.date}>
      <h2 id={titleId}>{title}</h2>
      {hours && <p className="routine-hero-hours"><span>{hours}</span>{moment && <small>{moment}</small>}</p>}
    </div>
    {(departure || onDetails) && <div className="routine-hero-footer">
      {departure && <span><Icon name="bell" size={16} /> Hora de sair · {departure}</span>}
      {onDetails && <button type="button" className="hero-action" aria-haspopup="dialog" onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        onDetails();
      }}>Ver detalhes <Icon name="arrow" size={17} /></button>}
    </div>}
  </section>;
}

export function Progress({ today }: { today: string }) {
  const value = Math.round(contractProgress(today) * 100);
  return <progress value={value} max={100} aria-label="Tempo de vigência do contrato decorrido" />;
}
