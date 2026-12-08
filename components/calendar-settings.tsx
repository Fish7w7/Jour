import { useRef, useState } from "react";
import { accentColors, type Appearance } from "../lib/appearance";
import { categories, categoryLabels, indicatorLabels, viewLabels, type CalendarPreferences, type CalendarView, type Indicator } from "../lib/calendar-preferences";
import { changedSettings, mergeSettings } from "../lib/settings-persistence";
import { calendarColors, Indicators } from "./calendar-indicators";
import { DisclosureTitle } from "./disclosure-title";
import { Icon } from "./icon";
import { useSaveNotice, useSettingsDraft } from "./settings-support";
import { Button, Feedback, SwitchRow } from "./ui";

type Visual = Pick<CalendarPreferences, "indicator" | "colors">;
type Patch = Partial<CalendarPreferences>;

export function CalendarSettings({ value, pending, onSave }: {
  value: CalendarPreferences; pending: boolean; onSave: (value: Patch | ((current: CalendarPreferences) => CalendarPreferences)) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<{ base: Visual; value: Visual }>();
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState<Patch>();
  const [notice, setNotice] = useSaveNotice();
  const lock = useRef(false);
  const visual = draft?.value ?? value;
  const visualChanges = draft && changedSettings(draft.base, draft.value);
  const dirty = Boolean(visualChanges && Object.keys(visualChanges).length);
  useSettingsDraft(dirty, saving);

  function edit(patch: Partial<Visual>) {
    const base = { indicator: value.indicator, colors: value.colors };
    setNotice("");
    setDraft(current => ({ base: current?.base ?? base, value: { ...(current?.value ?? base), ...patch } }));
  }

  async function save(change: Parameters<typeof onSave>[0]) {
    if (lock.current || pending) return false;
    lock.current = true;
    setSaving(true);
    try { return await onSave(change); }
    finally { lock.current = false; setSaving(false); }
  }

  async function immediate(patch: Patch) {
    if (lock.current || pending) return;
    setRetry(undefined);
    setNotice("");
    if (await save(current => mergeSettings(current, value, patch))) setNotice("Preferência do calendário salva.");
    else setRetry(patch);
  }

  async function saveVisual() {
    if (!draft || !dirty) return;
    const { base, value: next } = draft;
    const colorChanges = changedSettings(base.colors, next.colors);
    if (await save(current => {
      const colors = mergeSettings(current.colors, base.colors, colorChanges);
      for (const category of categories) if (!colors[category]) delete colors[category];
      const indicator = mergeSettings({ indicator: current.indicator }, { indicator: base.indicator },
        changedSettings({ indicator: base.indicator }, { indicator: next.indicator })).indicator;
      return { ...current, colors, indicator };
    })) { setDraft(undefined); setNotice("Aparência do calendário salva."); }
  }

  return <form className="form-stack cal-settings" style={calendarColors(visual.colors)} onSubmit={event => { event.preventDefault(); void saveVisual(); }}>
    <fieldset className="settings-card settings-block" disabled={pending || saving}>
      <legend className="settings-caption">Ao abrir o calendário</legend>
      <div className="settings-option-group">
        <SwitchRow id="calendar-remember" name="rememberView" icon="calendar" checked={value.rememberView}
          onChange={rememberView => void immediate({ rememberView })}>Lembrar última visualização</SwitchRow>
        <SwitchRow id="calendar-week" name="rememberWeekMode" icon="calendar" checked={value.rememberWeekMode ?? true}
          onChange={rememberWeekMode => void immediate({ rememberWeekMode })}>Lembrar último modo semanal</SwitchRow>
        <SwitchRow id="calendar-filters" name="rememberFilters" icon="dates" checked={value.rememberFilters}
          onChange={rememberFilters => void immediate({ rememberFilters })}>Lembrar filtros ao abrir</SwitchRow>
      </div>
      <h3 id="calendar-default" tabIndex={-1} data-setting-target>Visualização padrão</h3>
      <p id="calendar-default-help" className="muted">{value.rememberView
        ? `O calendário abre em ${viewLabels[value.lastView]}, a última visualização usada. O padrão abaixo será usado se você desativar essa opção.`
        : "O calendário abre na visualização escolhida abaixo."}</p>
      <div className="cal-modes" role="group" aria-labelledby="calendar-default" aria-describedby="calendar-default-help">
        {(Object.entries(viewLabels) as [CalendarView, string][]).map(([view, label]) =>
          <button key={view} type="button" aria-pressed={view === value.defaultView} onClick={() => {
            if (view !== value.defaultView) void immediate({ defaultView: view });
          }}>{label}</button>)}
      </div>
    </fieldset>
    <fieldset className="settings-card settings-block" disabled={pending || saving}>
      <legend className="settings-caption">Exibição e navegação</legend>
      <div className="settings-option-group">
        <SwitchRow id="calendar-summary" name="showSummary" icon="calendar" checked={value.showSummary}
          onChange={showSummary => void immediate({ showSummary })}>Mostrar resumo mensal</SwitchRow>
        <SwitchRow id="calendar-gestures" name="gestures" icon="arrow" checked={value.gestures}
          onChange={gestures => void immediate({ gestures })}>Deslizar para mudar de período</SwitchRow>
      </div>
    </fieldset>
    {retry && <div className="settings-action-note">
      <Feedback tone="error">A mudança ficou pendente. O valor anterior continua ativo.</Feedback>
      <Button variant="text" disabled={pending || saving} onClick={() => void immediate(retry)}>Tentar novamente</Button>
    </div>}
    <fieldset className="settings-block settings-card" disabled={pending || saving}>
      <legend className="settings-caption" id="calendar-indicator" tabIndex={-1} data-setting-target>Indicadores dos dias</legend>
      <div className="cal-previews">{(Object.entries(indicatorLabels) as [Indicator, string][]).map(([style, label]) =>
        <label className="appearance-choice settings-card" key={style}>
          <input className="sr-only" type="radio" name="indicator" aria-label={label} checked={visual.indicator === style} onChange={() => edit({ indicator: style })} />
          <span className="cal-preview" aria-hidden="true"><b>12</b><Indicators kinds={["hospital", "personal", "personal"]} style={style} /></span>
          <span className="cal-choice-label">{label}{visual.indicator === style && <Icon name="check" size={13} />}</span>
        </label>)}</div>
      <p className="muted">Cada marca indica uma categoria. O contador soma os itens extras.</p>
    </fieldset>
    <details className="settings-card cal-color-settings">
      <DisclosureTitle id="calendar-colors">Cores das categorias<span className="cal-palette" aria-hidden="true">{categories.map(category => <i className="cal-dot" key={category} data-category={category} />)}</span></DisclosureTitle>
      {categories.map(category => <label key={category}><span><i className="cal-dot" data-category={category} />{categoryLabels[category]}</span>
        <select disabled={pending || saving} value={visual.colors[category] ?? ""} onChange={event => {
          const colors = { ...visual.colors };
          if (event.target.value) colors[category] = event.target.value as Appearance["accent"];
          else delete colors[category];
          edit({ colors });
        }}>
          <option value="">Padrão da categoria</option>
          {Object.entries(accentColors).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>)}
    </details>
    <Feedback tone="success">{notice}</Feedback>
    {dirty && <div className="settings-actions">
      <Button type="submit" disabled={pending || saving}>Salvar aparência do calendário</Button>
      <Button variant="text" disabled={pending || saving} onClick={() => setDraft(undefined)}>Descartar alterações</Button>
    </div>}
  </form>;
}
