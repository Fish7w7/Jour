import { useMemo, useRef, useState } from "react";
import { capitalize, longDate, monthGrid, monthLabel, weekRange } from "../lib/dates";
import { calendarDays, calendarLookup, maxPersonalEvents, emptyDay, filterDays, monthSummary, periodDates, personalLabels, shiftPeriod, type CalendarItem, type PersonalEvent } from "../lib/calendar";
import { calendarDefaults, categories, viewLabels, type CalendarPreferences, type CalendarView, type Category, type WeekMode } from "../lib/calendar-preferences";
import type { Preferences } from "../lib/schedule";
import { CalendarPeriodForm, Sheet } from "./sheets";
import { CreationOptions, DayActions, ItemDetails, PersonalForm } from "./calendar-actions";
import { useCalendarGestures } from "./calendar-gestures";
import { calendarColors } from "./calendar-indicators";
import { AgendaList, CalendarFilters, DayGrid, DayPanel, EventList, MonthSummary, WeekOverview } from "./calendar-views";
import { issues, journey, practical, punctual, receiptsByDate, status, timeNow } from "../lib/time-tracking";
import { useCivilMinute } from "./civil-clock";
import { SettingsConflict } from "../lib/settings-persistence";
import { Button, Feedback, Segmented } from "./ui";
import { useSaveNotice } from "./settings-support";
import { Icon } from "./icon";

type Panel = { kind: "create" } | { kind: "period" } | { kind: "actions" } | { kind: "day" } | { kind: "detail"; item: CalendarItem } |
  { kind: "edit"; type: PersonalEvent["type"]; initial?: PersonalEvent };

export function CalendarScreen({ active = true, today, selected, onSelect, preferences, pending, saving, error, onSettings, onWrite, onLegacyEdit, onAdjust, onBirthday, onTracking }: {
  active?: boolean; today: string; selected: string; onSelect: (date: string) => void; preferences: Preferences; pending: boolean; saving: boolean; error: string;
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
  const dirty = useRef(false);
  const [notice, setNotice] = useSaveNotice();
  const menuFallback = useRef<HTMLButtonElement>(null);
  const month = selected.slice(0, 7);
  const grid = useMemo(() => monthGrid(month + "-01"), [month]);
  const { birthdays, dates, overrides, personalEvents } = preferences;
  const lookup = useMemo(() => calendarLookup({ birthdays, dates, overrides, personalEvents }), [birthdays, dates, overrides, personalEvents]);
  const allDays = useMemo(() => calendarDays(grid, lookup), [grid, lookup]);
  const days = useMemo(() => filters.length === categories.length ? allDays : filterDays(allDays, filters), [allDays, filters]);
  const byDate = useMemo(() => new Map(days.map(day => [day.date, day])), [days]);
  const period = periodDates(selected, mode, grid).map(date => byDate.get(date)!);
  const [now, setNow] = useState("00:00");
  useCivilMinute(at => setNow(timeNow(at)), active && !!preferences.tracking?.config.enabled && !!preferences.tracking.config.calendar);
  const tracking = useMemo(() => {
    const result: Record<string, { label: string; symbol: string }> = {};
    const tracker = preferences.tracking;
    if (!tracker?.config.enabled || !tracker.config.calendar) return result;
    const grouped = receiptsByDate(tracker.receipts);
    for (const date of grid) {
      if (!practical(date, overrides) && !tracker.days[date]) continue;
      if (tracker.config.startDate && date < tracker.config.startDate && !tracker.days[date]) continue;
      const day = journey(date, preferences);
      const state = status(date, day, today, now, tracker.config.startDate);
      const irregular = (["entry", "exit"] as const).some(side => day[side] && punctual(side, day[side], day) !== "Dentro da tolerância");
      const problems = issues(date, preferences, today, now, grouped.get(date) ?? []);
      result[date] = {
        label: day.occurrence ?? (day.checked ? "Conferido" : irregular ? "Fora da tolerância" : problems[0] ?? state.label),
        symbol: day.occurrence ? "◇" : irregular || problems.length ? "!" : state.complete ? "✓" : "",
      };
    }
    return result;
  }, [grid, now, overrides, preferences, today]);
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
    if (panel?.kind === "edit" && dirty.current && !window.confirm("Descartar as alterações do item?")) return;
    dirty.current = false;
    setPanel(undefined);
    // A selected date or item may disappear after a month change, filtering or deletion.
    requestAnimationFrame(() => { if (document.activeElement === document.body) menuFallback.current?.focus({ preventScroll: true }); });
  }
  async function write(update: (current: Preferences) => Preferences, date?: string) {
    if (await onWrite(update)) {
      if (date && date !== selected) go(date);
      dirty.current = false;
      setPanel(undefined);
      setNotice(date ? "Item salvo no calendário." : "Item excluído do calendário.");
      requestAnimationFrame(() => { if (document.activeElement === document.body) menuFallback.current?.focus({ preventScroll: true }); });
    }
  }

  const periodLabel = mode === "week" ? weekRange(period[0].date, period[6].date, today) : capitalize(monthLabel(selected));
  const periodWord = mode === "week" ? "Semana" : "Mês";
  const checkItem = (current: Preferences, initial: PersonalEvent | undefined) => {
    if (initial && JSON.stringify(current.personalEvents?.find(item => item.id === initial.id)) !== JSON.stringify(initial))
      throw new SettingsConflict("O item mudou. Reabra os detalhes para editar.");
  };
  return <div className="jour-calendar" style={calendarColors(settings.colors)}>
    <div className="cal-title"><h1>Calendário</h1><div className="cal-title-actions"><Button variant="text" aria-label="Ir para hoje" data-current={selected === today || undefined} onClick={() => go(today)}><Icon name="calendar" size={16} />Hoje</Button>
      <Button variant="icon" className="cal-add" aria-label="Adicionar à data" aria-haspopup="dialog" onClick={e => { e.currentTarget.focus(); setPanel({ kind: "create" }); }}><Icon name="plus" size={20} /></Button></div></div>
    <Feedback tone="success">{notice}</Feedback>
    <div className="cal-layout" data-view={mode}>
      <div className="cal-primary">
        <section className="panel cal-picker" aria-label="Navegação do calendário">
          <Segmented label="Visualização do calendário" value={mode} choices={viewLabels} onChange={changeView} />
          <div className="cal-period">
            <h2 aria-live="polite"><button type="button" ref={menuFallback} aria-haspopup="dialog" aria-label={periodLabel + ", escolher mês e ano"} onClick={event => {
              event.currentTarget.focus({ preventScroll: true }); setPanel({ kind: "period" });
            }}>{periodLabel}<Icon name="right" size={14} /></button></h2>
            <div><button type="button" className="icon-button" disabled={shiftPeriod(selected, mode, -1) === selected} aria-label={periodWord + " anterior"} onClick={() => move(-1)}><Icon name="left" size={18} /></button>
            <button type="button" className="icon-button" disabled={shiftPeriod(selected, mode, 1) === selected} aria-label={mode === "week" ? "Próxima semana" : "Próximo mês"} onClick={() => move(1)}><Icon name="right" size={18} /></button></div>
          </div>
          {mode !== "agenda" && <div className="cal-touch" {...gestures}><DayGrid days={period} today={today} selected={selected} weekly={mode === "week"}
            tracking={tracking} indicator={settings.indicator} onSelect={date => go(date)} /></div>}
          <CalendarFilters filters={filters} onChange={changeFilters} />
        </section>
      </div>
      <div className="cal-secondary cal-touch" key={mode} {...gestures}>
        {mode !== "agenda" && tracking[selected]&&<button className="time-row time-cal" onClick={event => { event.currentTarget.focus(); onTracking(selected); }}><span><Icon name="punch" size={17}/> Ponto pessoal</span><b>{tracking[selected].label} <Icon name="right" size={15}/></b></button>}
        {mode === "week" && <Segmented label="Modo semanal" className="cal-week-mode" value={weekMode}
          choices={{ overview: "Visão geral", day: "Por dia" }} onChange={changeWeekMode} />}
        {mode === "week" && weekMode === "overview" ? <WeekOverview days={period} today={today} selected={selected}
          onSelect={go} onOpen={openItem} onActions={actions} /> : mode === "agenda" ? <AgendaList tracking={tracking} onTracking={onTracking} days={period} start={start} selected={selected} today={today} onEarlier={() => setAgendaFrom(period[0].date)}
          onActions={actions} onOpen={openItem} /> :
          <DayPanel key={selected} day={day} today={today} onActions={actions} onOpen={openItem} />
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
        {day.visible.length ? <EventList items={day.visible} onOpen={openItem} /> : <p>{emptyDay(day)}</p>}</>}
      {panel.kind === "detail" && <ItemDetails item={panel.item} onEdit={() => {
        const item = panel.item;
        if (item.source === "personal") {
          const initial = personalEvents?.find(event => event.id === item.sourceId);
          if (initial) setPanel({ kind: "edit", type: initial.type, initial });
        } else { setPanel(undefined); onLegacyEdit(item); }
      }} />}
      {panel.kind === "edit" && <div onChange={() => { dirty.current = true; }}>
        <PersonalForm type={panel.type} date={selected} initial={panel.initial} pending={pending}
          count={personalEvents?.length ?? 0} onSave={value => void write(current => {
            checkItem(current, panel.initial);
            const others = (current.personalEvents ?? []).filter(item => item.id !== value.id);
            if (others.length >= maxPersonalEvents) throw Error("O calendário atingiu o limite de itens pessoais.");
            return { ...current, personalEvents: [...others, value] };
          }, value.date)} onDelete={() => void write(current => {
            checkItem(current, panel.initial);
            return { ...current, personalEvents: current.personalEvents?.filter(item => item.id !== panel.initial?.id) };
          })} />
      </div>}
    </Sheet>}
  </div>;
}
