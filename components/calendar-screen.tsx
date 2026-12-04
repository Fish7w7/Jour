import { useMemo, useRef, useState } from "react";
import { capitalize, longDate, monthGrid, monthLabel, shortDate } from "../lib/dates";
import { calendarDays, calendarLookup, emptyDay, filterDays, monthSummary, periodDates, personalLabels, shiftPeriod, type CalendarItem, type PersonalEvent } from "../lib/calendar";
import { calendarDefaults, categories, viewLabels, type CalendarPreferences, type CalendarView, type Category, type WeekMode } from "../lib/calendar-preferences";
import type { Preferences } from "../lib/schedule";
import { CalendarPeriodForm, Sheet } from "./sheets";
import { CreationOptions, DayActions, ItemDetails, PersonalForm } from "./calendar-actions";
import { useCalendarGestures } from "./calendar-gestures";
import { calendarColors } from "./calendar-indicators";
import { AgendaList, CalendarFilters, DayGrid, DayPanel, EventList, MonthSummary, WeekOverview } from "./calendar-views";
import { issues, journey, practical, punctual, status, timeNow } from "../lib/time-tracking";
import { Icon } from "./icon";

type Panel = { kind: "create" } | { kind: "period" } | { kind: "actions" } | { kind: "day" } | { kind: "detail"; item: CalendarItem } |
  { kind: "edit"; type: PersonalEvent["type"]; initial?: PersonalEvent };

export function CalendarScreen({ today, selected, onSelect, preferences, pending, saving, error, onSettings, onWrite, onLegacyEdit, onAdjust, onBirthday, onTracking }: {
  today: string; selected: string; onSelect: (date: string) => void; preferences: Preferences; pending: boolean; saving: boolean; error: string;
  onSettings: (patch: Partial<CalendarPreferences>) => void;
  onWrite: (update: (current: Preferences) => Preferences) => Promise<boolean>;
  onTracking:(date:string)=>void;
  onBirthday: (date: string) => void;
  onLegacyEdit: (item: CalendarItem) => void; onAdjust: (date: string) => void;
}) {
  const settings = preferences.calendar ?? calendarDefaults;
  const [activeView, setActiveView] = useState<CalendarView>();
  const mode = activeView ?? (settings.rememberView ? settings.lastView : settings.defaultView);
  const [sessionWeekMode, setSessionWeekMode] = useState<WeekMode>();
  const rememberWeek = settings.rememberWeekMode ?? true;
  const weekMode = sessionWeekMode ?? (rememberWeek ? settings.lastWeekMode ?? "overview" : "overview");
  function changeWeekMode(next: WeekMode) {
    setSessionWeekMode(next);
    if (rememberWeek) onSettings({ lastWeekMode: next });
  }
  const [activeFilters, setActiveFilters] = useState<Category[]>();
  const filters = activeFilters ?? (settings.rememberFilters ? settings.filters : categories);
  const [agendaFrom, setAgendaFrom] = useState<string>();
  const [panel, setPanel] = useState<Panel>();
  const menuFallback = useRef<HTMLButtonElement>(null);
  const month = selected.slice(0, 7);
  const grid = useMemo(() => monthGrid(month + "-01"), [month]);
  const { birthdays, dates, overrides, personalEvents } = preferences;
  const lookup = useMemo(() => calendarLookup({ birthdays, dates, overrides, personalEvents }), [birthdays, dates, overrides, personalEvents]);
  const allDays = useMemo(() => calendarDays(grid, lookup), [grid, lookup]);
  const days = useMemo(() => filters.length === categories.length ? allDays : filterDays(allDays, filters), [allDays, filters]);
  const byDate = useMemo(() => new Map(days.map(day => [day.date, day])), [days]);
  const period = periodDates(selected, mode, grid).map(date => byDate.get(date)!);
  const tracking:Record<string,{label:string;symbol:string}>={};
  if(preferences.tracking?.config.enabled && preferences.tracking.config.calendar){
    const now=timeNow();
    for(const d of grid){
      if(!practical(d,overrides)&&!preferences.tracking.days[d])continue;
      const j=journey(d,preferences),s=status(d,j,today,now,preferences.tracking?.config.startDate);
      const irregular=(["entry","exit"] as const).some(k=>j[k]&&punctual(k,j[k],j)!=="Dentro da tolerância");
      const problems=issues(d,preferences,today,now);if(preferences.tracking.config.startDate && d<preferences.tracking.config.startDate && !preferences.tracking.days[d])continue;
      const label=j.occurrence??(j.checked?"Conferido":irregular?"Fora da tolerância":problems[0]??s.label);
      tracking[d]={label,symbol:j.occurrence?"◇":irregular||problems.length?"!":s.complete?"✓":""};
    }
  }
  const day = byDate.get(selected)!;
  const counts = useMemo(() => monthSummary(allDays, month), [allDays, month]);
  const start = agendaFrom && agendaFrom < selected && agendaFrom.startsWith(month) ? agendaFrom : selected;
  function changeView(next: CalendarView) {
    if (next === mode) return;
    setActiveView(next);
    if (next === "agenda") setAgendaFrom(selected);
    if (settings.rememberView) onSettings({ lastView: next });
  }
  function changeFilters(next: Category[]) {
    setActiveFilters(next);
    if (settings.rememberFilters) onSettings({ filters: next });
  }
  function go(date: string, from = date) {
    onSelect(date);
    setAgendaFrom(from);
  }
  function move(step: number) {
    const date = shiftPeriod(selected, mode, step);
    if (date !== selected) go(date, date.slice(0, 7) + "-01");
  }
  function actions(date: string) { if (mode === "agenda") setAgendaFrom(start); onSelect(date); setPanel({ kind: "actions" }); }
  function openItem(item: CalendarItem) {
    onSelect(item.date);
    if (mode === "agenda") setAgendaFrom(start);
    setPanel({ kind: "detail", item });
  }
  const gestures = useCalendarGestures(settings.gestures && mode !== "agenda", move, actions);
  function close() {
    if (saving && panel?.kind === "edit") return;
    setPanel(undefined);
    // A selected date or item may disappear after a month change, filtering or deletion.
    requestAnimationFrame(() => { if (document.activeElement === document.body) menuFallback.current?.focus({ preventScroll: true }); });
  }
  async function write(update: (current: Preferences) => Preferences, date?: string) {
    if (await onWrite(update)) {
      if (date && date !== selected) go(date);
      setPanel(undefined);
    }
  }

  const periodLabel = mode === "week" ? shortDate(period[0].date) + " – " + shortDate(period[6].date) + " · " + period[6].date.slice(0, 4) : capitalize(monthLabel(selected));
  const periodWord = mode === "week" ? "Semana" : "Mês";
  return <div className="jour-calendar" style={calendarColors(settings.colors)}>
    <div className="cal-title"><h1>Calendário</h1><div className="cal-title-actions"><button className="text-button" type="button" aria-label="Ir para hoje" onClick={() => go(today)}><Icon name="calendar" size={16} />Hoje</button>
      <button type="button" className="icon-button cal-add" aria-label="Adicionar à data" aria-haspopup="dialog" onClick={e => { e.currentTarget.focus(); setPanel({ kind: "create" }); }}><Icon name="plus" size={20} /></button></div></div>
    <div className="cal-layout">
      <div className="cal-primary">
        <section className="panel cal-picker" aria-label="Navegação do calendário">
          <div className="segmented cal-modes" role="group" aria-label="Visualização do calendário">
            {(Object.entries(viewLabels) as [CalendarView, string][]).map(([view, label]) =>
              <button key={view} type="button" aria-pressed={mode === view} onClick={() => changeView(view)}>{label}</button>)}
          </div>
          <div className="cal-period">
            <h2 aria-live="polite"><button type="button" ref={menuFallback} aria-haspopup="dialog" onClick={event => {
              event.currentTarget.focus({ preventScroll: true }); setPanel({ kind: "period" });
            }}>{periodLabel}<span className="sr-only">, escolher mês e ano</span><Icon name="right" size={14} /></button></h2>
            <div><button type="button" className="icon-button" disabled={shiftPeriod(selected, mode, -1) === selected} aria-label={periodWord + " anterior"} onClick={() => move(-1)}><Icon name="left" size={18} /></button>
            <button type="button" className="icon-button" disabled={shiftPeriod(selected, mode, 1) === selected} aria-label={mode === "week" ? "Próxima semana" : "Próximo mês"} onClick={() => move(1)}><Icon name="right" size={18} /></button></div>
          </div>
          {mode !== "agenda" && <div className="cal-touch" {...gestures}><DayGrid days={period} today={today} selected={selected} weekly={mode === "week"}
            tracking={tracking} indicator={settings.indicator} onSelect={date => go(date)} /></div>}
          <CalendarFilters filters={filters} onChange={changeFilters} />
        </section>
      </div>
      <div className="cal-secondary cal-touch" key={mode} {...gestures}>
        {tracking[selected]&&<button className="time-row time-cal" onClick={()=>onTracking(selected)}><span><Icon name="flag" size={16}/> Ponto pessoal · {shortDate(selected)}</span><b>{tracking[selected].label} ›</b></button>}
        {mode === "week" && <div className="cal-week-mode" role="group" aria-label="Modo semanal">
          <button type="button" aria-pressed={weekMode === "overview"} onClick={() => changeWeekMode("overview")}>Visão geral</button>
          <button type="button" aria-pressed={weekMode === "day"} onClick={() => changeWeekMode("day")}>Por dia</button>
        </div>}
        {mode === "week" && weekMode === "overview" ? <WeekOverview days={period} today={today} selected={selected}
          onSelect={go} onOpen={openItem} onActions={actions} /> : mode === "agenda" ? <AgendaList tracking={tracking} onTracking={onTracking} days={period} start={start} selected={selected} today={today} onEarlier={() => setAgendaFrom(period[0].date)}
          onActions={actions} onOpen={openItem} /> :
          <DayPanel key={selected} day={day} today={today} timeline={mode === "week"} onActions={actions} onOpen={openItem} />
        }
      </div>
      {settings.showSummary && <MonthSummary counts={counts} date={selected} />}
    </div>
    {panel && <Sheet title={panel.kind === "create" ? "Adicionar à data" : panel.kind === "period" ? "Escolher mês e ano" : panel.kind === "actions" ? "Ações do dia" :
      panel.kind === "day" ? "Programação do dia" : panel.kind === "detail" ? "Detalhes do compromisso" :
      (panel.initial ? "Editar " : "Adicionar ") + personalLabels[panel.type].toLowerCase()} onClose={close}>
      {error && <p className="form-error" role="alert">{error}</p>}
      {panel.kind === "create" && <div className="cal-actions"><p className="muted">{capitalize(longDate(selected))}</p>
        <CreationOptions onAdd={type => setPanel({ kind: "edit", type })} />
        <button type="button" onClick={() => { setPanel(undefined); onBirthday(selected); }}><Icon name="gift" size={18} />Aniversário</button>
      </div>}
      {panel.kind === "period" && <CalendarPeriodForm selected={selected} onSelect={date => { go(date); close(); }} />}
      {panel.kind === "actions" && <DayActions day={day} onShow={() => setPanel({ kind: "day" })} onAdd={type => setPanel({ kind: "edit", type })}
        onAdjust={() => { setPanel(undefined); onAdjust(selected); }} />}
      {panel.kind === "day" && <><p className="summary-date">{capitalize(longDate(selected))}</p>
        {day.visible.length ? <EventList items={day.visible} timeline onOpen={openItem} /> : <p>{emptyDay(day)}</p>}</>}
      {panel.kind === "detail" && <ItemDetails item={panel.item} onEdit={() => {
        const item = panel.item;
        if (item.source === "personal") {
          const initial = personalEvents?.find(event => event.id === item.sourceId);
          if (initial) setPanel({ kind: "edit", type: initial.type, initial });
        } else { setPanel(undefined); onLegacyEdit(item); }
      }} />}
      {panel.kind === "edit" && <PersonalForm type={panel.type} date={selected} initial={panel.initial} pending={pending}
        count={personalEvents?.length ?? 0} onSave={value => void write(current => ({
          ...current, personalEvents: [...(current.personalEvents ?? []).filter(item => item.id !== value.id), value],
        }), value.date)} onDelete={() => void write(current => ({ ...current, personalEvents: current.personalEvents?.filter(item => item.id !== panel.initial?.id) }))} />}
    </Sheet>}
  </div>;
}
