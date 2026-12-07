import { DisclosureTitle } from "./disclosure-title";
import { useState } from "react";
import { accentColors, type Appearance } from "../lib/appearance";
import { categories, categoryLabels, indicatorLabels, viewLabels, type CalendarPreferences, type CalendarView, type Indicator } from "../lib/calendar-preferences";
import { DateSwitch } from "./sheets";
import { Icon } from "./icon";
import { calendarColors, Indicators } from "./calendar-indicators";

export function CalendarSettings({ value, pending, onSave }: {
  value: CalendarPreferences; pending: boolean; onSave: (value: CalendarPreferences) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(false);
  const change = (patch: Partial<CalendarPreferences>) => { setSaved(false); setDraft(current => ({ ...current, ...patch })); };
  return <form className="form-stack cal-settings" style={calendarColors(draft.colors)} onSubmit={async event => {
    event.preventDefault();
    if (await onSave(draft)) setSaved(true);
  }}>
    <fieldset className="date-options" disabled={pending}>
      <legend>Ao abrir o calendário</legend>
      <div className="date-option-card">
        <fieldset className="cal-default" disabled={draft.rememberView}>
          <legend>Visualização padrão</legend>
          <div className="cal-modes">{(Object.entries(viewLabels) as [CalendarView, string][]).map(([view, label]) =>
            <button key={view} type="button" aria-pressed={view === draft.defaultView} onClick={() => change({ defaultView: view })}>{label}</button>)}</div>
        </fieldset>
        <DateSwitch name="rememberView" icon="calendar" checked={draft.rememberView} onChange={rememberView => change({ rememberView })}>Lembrar última visualização</DateSwitch>
        <p className="cal-hint">Quando ativado, o calendário abre na última visualização usada.</p>
        <DateSwitch name="rememberWeekMode" icon="calendar" checked={draft.rememberWeekMode ?? true} onChange={rememberWeekMode => change({ rememberWeekMode })}>Lembrar último modo semanal</DateSwitch>
        <DateSwitch name="rememberFilters" icon="dates" checked={draft.rememberFilters} onChange={rememberFilters => change({ rememberFilters })}>Lembrar filtros ao abrir</DateSwitch>
      </div>
    </fieldset>
    <fieldset className="date-options" disabled={pending}>
      <legend>Exibição e navegação</legend>
      <div className="date-option-card">
        <DateSwitch name="showSummary" icon="calendar" checked={draft.showSummary} onChange={showSummary => change({ showSummary })}>Mostrar resumo mensal</DateSwitch>
        <DateSwitch name="gestures" icon="arrow" checked={draft.gestures} onChange={gestures => change({ gestures })}>Deslizar para mudar de período</DateSwitch>
      </div>
    </fieldset>
    <fieldset disabled={pending}>
      <legend className="settings-caption">Indicadores dos dias</legend>
      <div className="cal-previews">{(Object.entries(indicatorLabels) as [Indicator, string][]).map(([style, label]) =>
        <label className="appearance-choice settings-card" key={style}>
          <input className="sr-only" type="radio" name="indicator" aria-label={label} checked={draft.indicator === style} onChange={() => change({ indicator: style })} />
          <span className="cal-preview" aria-hidden="true"><b>12</b><Indicators kinds={["hospital", "personal", "personal"]} style={style} /></span>
          <span className="cal-choice-label">{label}{draft.indicator === style && <Icon name="check" size={13} />}</span>
        </label>)}</div>
      <p className="cal-indicator-help">Cada marca indica uma categoria. O contador soma os itens extras.</p>
    </fieldset>
    <details className="settings-card cal-color-settings">
      <DisclosureTitle>Cores das categorias<span className="cal-palette" aria-hidden="true">{categories.map(category => <i className="cal-dot" key={category} data-category={category} />)}</span></DisclosureTitle>
      {categories.map(category => <label key={category}><span><i className="cal-dot" data-category={category} />{categoryLabels[category]}</span>
        <select value={draft.colors[category] ?? ""} onChange={e => {
          const colors = { ...draft.colors };
          if (e.target.value) colors[category] = e.target.value as Appearance["accent"];
          else delete colors[category];
          change({ colors });
        }}>
          <option value="">Padrão da categoria</option>
          {Object.entries(accentColors).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>)}
    </details>
    <button className="primary-button" disabled={pending}>Salvar preferências</button>
    {saved && <p role="status">Preferências do calendário salvas.</p>}
  </form>;
}
