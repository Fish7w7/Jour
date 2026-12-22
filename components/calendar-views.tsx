import { DisclosureTitle } from "./disclosure-title";
import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { addDays, capitalize, formatDate, longDate, monday, monthLabel } from "../lib/dates";
import { emptyDay, simultaneous, withinCalendar, type CalendarDay, type CalendarItem, type monthSummary } from "../lib/calendar";
import { categories, categoryLabels, type Category, type Indicator } from "../lib/calendar-preferences";
import { Indicators } from "./calendar-indicators";
import { RoutineRow } from "./routine-row";
import { Icon } from "./icon";

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const icons = { hospital: "hospital", senac: "book", holiday: "sparkles", personal: "dates" } as const;
export function CalendarFilters({ filters, onChange }: { filters: Category[]; onChange: (filters: Category[]) => void }) {
  return <div className="cal-filters" role="group" aria-label="Filtros por categoria">
    {categories.map(category => {
      const active = filters.includes(category);
      return <button type="button" key={category} data-category={category} aria-pressed={active} onClick={() =>
        onChange(active ? filters.filter(value => value !== category) : [...filters, category])}>
        <span className="cal-filter-check"><Icon name={active ? "check" : icons[category]} size={13} /></span>{categoryLabels[category]}
      </button>;
    })}
    {!filters.length && <p role="status" className="cal-filter-empty">Ative uma categoria para ver os compromissos.</p>}
    {filters.length < categories.length && <button type="button" className="cal-reset" onClick={() => onChange(categories)}>Mostrar todas</button>}
  </div>;
}

export function DayGrid({ days, selected, today, weekly, indicator, onSelect, tracking }: {
  tracking:Record<string,{label:string;symbol:string}>;
  days: CalendarDay[]; selected: string; today: string; weekly: boolean; indicator: Indicator; onSelect: (date: string) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const keyboardTarget = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (keyboardTarget.current === selected) {
      grid.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      keyboardTarget.current = null;
    }
  }, [selected]);
  function keyDown(event: KeyboardEvent, date: string) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const offset = offsets[event.key];
    const next = offset !== undefined ? addDays(date, offset) : event.key === "Home" ? monday(date) :
      event.key === "End" ? addDays(monday(date), 6) : undefined;
    if (!next) return;
    event.preventDefault();
    if (withinCalendar(next)) { keyboardTarget.current = next; onSelect(next); }
  }
  return <div ref={grid} className="cal-grid-wrap" role="group" aria-label={weekly ? "Dias da semana" : "Dias do mês"}>
    <div className="cal-weekdays" aria-hidden="true">{weekdays.map(name => <span key={name}>{name}</span>)}</div>
    <div key={days[0].date} className="cal-grid date-reveal" data-week={weekly} style={{ "--weeks": days.length / 7 } as CSSProperties}>
      {days.map(({ date, items, visible }, index) => {
        const adjacent = !weekly && date.slice(0, 7) !== selected.slice(0, 7);
        const labels = [...new Set(visible.map(item => categoryLabels[item.category]))];
        const description = visible.length > 1 ? visible.length + " itens. " + labels.join(", ") :
          visible.length === 1 ? visible[0].label + " · " + visible[0].title :
          items.length ? "Compromissos ocultos pelos filtros" : "Sem compromissos";
        return <button type="button" key={date} className="cal-day" data-press-date={date} data-adjacent={adjacent} data-weekend={index % 7 >= 5}
          tabIndex={selected === date ? 0 : -1} disabled={!withinCalendar(date)} aria-current={today === date ? "date" : undefined}
          aria-pressed={selected === date} aria-label={longDate(date) + ". " + description+(tracking[date]?". Ponto: "+tracking[date].label:"")}
          onKeyDown={e => keyDown(e, date)} onClick={() => onSelect(date)}>
          <span className="cal-number">{Number(date.slice(-2))}</span>
          {tracking[date]?.symbol&&<small className="time-cal-mark" data-tone={tracking[date].symbol === "!" ? "attention" : tracking[date].symbol === "✓" ? "done" : undefined} aria-hidden="true">{tracking[date].symbol}</small>}
          <Indicators style={indicator} kinds={visible.map(item => item.category)} />
        </button>;
      })}
    </div>
  </div>;
}

export function EventList({ items, onOpen }: { items: CalendarItem[]; onOpen: (item: CalendarItem) => void }) {
  const overlaps = simultaneous(items);
  return <ul className="cal-events routine-list" role="list">
    {items.map(item => <li key={item.id}><RoutineRow item={item} notes simultaneous={overlaps.has(item.id)} onOpen={onOpen} /></li>)}
  </ul>;
}

export function DayHeading({ date, today, onActions }: { date: string; today: string; onActions: (date: string) => void }) {
  return <div className="cal-day-heading">
    <div data-press-date={date}><p>{capitalize(formatDate(date, { weekday: "long" }))}
      {date === today && <span className="summary-today">Hoje</span>}</p>
      <h3><time dateTime={date}>{formatDate(date, { day: "numeric", month: "long" })}</time></h3>
    </div>
    <button className="icon-button" type="button" aria-label={"Ações para " + longDate(date)} aria-haspopup="dialog" onClick={event => {
      event.currentTarget.focus({ preventScroll: true }); onActions(date);
    }}><Icon name="more" size={20} /></button>
  </div>;
}

export function DayPanel({ day, today, onActions, onOpen }: {
  day: CalendarDay; today: string; onActions: (date: string) => void; onOpen: (item: CalendarItem) => void;
}) {
  return <section className="cal-day-panel panel date-reveal" aria-label="Programação do dia">
    <DayHeading date={day.date} today={today} onActions={onActions} />
    {day.visible.length ? <EventList items={day.visible} onOpen={onOpen} /> : <p className="cal-empty">{emptyDay(day)}</p>}
  </section>;
}

export function AgendaList({ days, start, selected, today, onEarlier, onActions, onOpen, tracking, onTracking }: {
  tracking:Record<string,{label:string;symbol:string}>; onTracking:(date:string)=>void;
  days: CalendarDay[]; start: string; selected: string; today: string; onEarlier: () => void; onActions: (date: string) => void; onOpen: (item: CalendarItem) => void;
}) {
  const range = days.filter(day => day.date >= start);
  const groups = range.filter(day => day.visible.length);
  return <section className="panel cal-agenda date-reveal" aria-label="Compromissos em ordem cronológica">
    {start > days[0].date && <button className="text-button cal-earlier" type="button" onClick={onEarlier}>Ver dias anteriores do mês</button>}
    {!groups.some(day => day.date === selected) && <><DayHeading date={selected} today={today} onActions={onActions} />
      {groups.length > 0 && <p className="cal-empty">{emptyDay(days.find(day => day.date === selected)!)}</p>}</>}
    {groups.map(day => <section key={day.date} data-selected={day.date === selected}>
      <DayHeading date={day.date} today={today} onActions={onActions} />
      <EventList items={day.visible} onOpen={onOpen} />
      {tracking[day.date]&&<button className="text-button cal-agenda-punch" onClick={event => { event.currentTarget.focus(); onTracking(day.date); }}><Icon name="punch" size={16} />Ponto: {tracking[day.date].label} <Icon name="right" size={14} /></button>}
    </section>)}
    {!groups.length && <p className="cal-empty">{range.some(day => day.items.length)
      ? "Os filtros ocultaram todos os compromissos deste período." : "Nenhum compromisso registrado neste período."}</p>}
  </section>;
}

export function MonthSummary({ counts, date }: { counts: ReturnType<typeof monthSummary>; date: string }) {
  const rows = [
    ["Dias no Hospital", counts.hospital], ["Dias no Senac", counts.senac], ["Feriados oficiais", counts.holiday],
    ["Compromissos pessoais", counts.appointments], ["Outros itens pessoais", counts.personal], ["Dias com programação oficial", counts.official],
    ["Dias sem atividade no Hospital ou Senac", counts.inactive], ["Sábados e domingos", counts.weekend],
    ...(counts.outside ? [["Dias fora do período oficial", counts.outside]] : []),
  ];
  const [primary, secondary] = [rows.slice(0,4), rows.slice(4)];
  return <section className="panel cal-summary">
    <header><h2>Resumo mensal</h2><p>{capitalize(monthLabel(date))} · Todas as categorias</p></header>
    <dl className="cal-summary-primary">{primary.map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
    <details><DisclosureTitle>Mais do período</DisclosureTitle>
      <dl>{secondary.map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
    </details>
  </section>;
}

export function WeekOverview({ days, selected, today, onSelect, onOpen, onActions }: {
  days: CalendarDay[]; selected: string; today: string; onSelect: (date: string) => void;
  onOpen: (item: CalendarItem) => void; onActions: (date: string) => void;
}) {
  return <section className="panel cal-overview date-reveal" aria-label="Programação dos sete dias">
    <div className="cal-overview-head"><h3>Programação semanal</h3>
      <button type="button" className="icon-button" aria-label={"Ações para " + longDate(selected)} onClick={() => onActions(selected)}><Icon name="more" size={18} /></button>
    </div>
    {days.map(day => <div className="cal-plan-day" key={day.date} data-selected={day.date === selected}>
      <button type="button" className="cal-plan-date" data-press-date={day.date} aria-label={longDate(day.date)} aria-pressed={day.date === selected}
        aria-current={day.date === today ? "date" : undefined} disabled={!withinCalendar(day.date)} onClick={() => onSelect(day.date)}>
        <span>{capitalize(formatDate(day.date, { weekday: "short" })).replace(".", "")}</span><b>{Number(day.date.slice(-2))}</b>
        {day.date === today && <small>Hoje</small>}
      </button>
      <div className="cal-plan-items">{day.visible.length ? <EventList items={day.visible} onOpen={onOpen} /> :
        <p>{day.items.length ? "Oculto pelos filtros" : emptyDay(day)}</p>}</div>
    </div>)}
  </section>;
}
