import { memo, useEffect, useState } from "react";
import { accentColors, appearanceDefaults, cardStyles, densities, themes, type Appearance } from "../lib/appearance";
import type { CalendarDay, CalendarItem } from "../lib/calendar";
import { addDays } from "../lib/dates";
import { changedSettings } from "../lib/settings-persistence";
import { calendarColors } from "./calendar-indicators";
import { DayGrid, EventList } from "./calendar-views";
import { NavigationItems } from "./navigation";
import { Icon } from "./icon";
import { DateHeading, Hero, WeekStrip, type Entry } from "./schedule-views";
import { useSaveNotice, useSettingsDraft } from "./settings-support";
import { JourneySummary } from "./journey-summary";
import { normalShift } from "../lib/time-model";
import { Button, Feedback, Segmented } from "./ui";

const themeIcons = { light: "sun", dark: "moon", auto: "appearance" } as const;
const pages = { today: "Hoje", calendar: "Calendário", punch: "Ponto" } as const;
type PreviewPage = keyof typeof pages;
const exampleDate = "2027-04-14";
const exampleEvent = { date: exampleDate, kind: "hospital", title: "Atividade prática", startTime: "13:00", endTime: "17:00" } as const;
const exampleEntry: Entry = { event: exampleEvent, official: exampleEvent, personal: undefined };
const exampleWeek: CalendarDay[] = Array.from({ length: 7 }, (_, i) => {
  const date = addDays(exampleDate, i - 2);
  const item: CalendarItem = { id: date, date, title: "Atividade prática", label: "Hospital", category: "hospital", source: "official", startTime: "13:00", endTime: "17:00" };
  const items = i < 5 ? [item] : [];
  return { date, items, visible: items };
});
const ignore = () => {};

const AppearancePreview = memo(function AppearancePreview({ style }: { style: Appearance["cardStyle"] }) {
  const [page, setPage] = useState<PreviewPage>("today");
  return <section className="settings-card appearance-preview" aria-labelledby="appearance-preview-title">
    <div className="appearance-preview-heading"><h3 id="appearance-preview-title" tabIndex={-1} data-setting-target>Prévia do aplicativo</h3><span>Exemplo</span></div>
    <Segmented label="Tela da prévia" value={page} choices={pages} onChange={setPage} />
    <p className="sr-only">{page === "today" ? "Cartão de atividade prática, das 13h às 17h." : page === "calendar"
      ? "Semana de exemplo com quarta-feira selecionada." : "Cartão de jornada com entrada registrada e ação para registrar a saída."}</p>
    <div className="settings-preview-frame" inert>
      {page === "today" && <div className="routine-preview"><DateHeading today={exampleDate} />
        <WeekStrip today={exampleDate} selected={exampleDate} onSelect={ignore} onMove={ignore} lookup={date => ({ ...exampleEntry, event: { ...exampleEvent, date } })} items={() => []} />
        <Hero entry={exampleEntry} style={style} moment="Começa em 40 min" onDetails={ignore} />
      </div>}
      {page === "calendar" && <div className="appearance-calendar panel" style={calendarColors({})}>
        <div className="appearance-example-title"><strong>Abril de 2027</strong><span className="summary-today">Semana</span></div>
        <DayGrid days={exampleWeek} tracking={{}} selected={exampleDate} today={exampleDate} weekly indicator="dots" onSelect={ignore} />
        <EventList items={exampleWeek[2].items} onOpen={ignore} />
      </div>}
      {page === "punch" && <JourneySummary day={{ shift: normalShift, title: "Atividade prática", history: [], entry: { source: "Manual", time: "13:00" } }}
        kind="hospital" title="Atividade prática" plan="Prevista · 13:00–17:00" label="Entrada registrada" tone="info" receipts={[]} showRecords>
        <Button onClick={ignore}>Registrar saída agora</Button>
      </JourneySummary>}
      <NavigationItems tab={page === "punch" ? "tracking" : page} tracking onSelect={ignore} />
    </div>
  </section>;
});

export function AppearanceSettings({ appearance, onPreview, onSave, pending }: {
  appearance: Appearance; onPreview: (value?: Appearance) => void; onSave: (base: Appearance, value: Appearance) => Promise<boolean>; pending: boolean;
}) {
  const [draft, setDraft] = useState<{ base: Appearance; value: Appearance }>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useSaveNotice();
  const value = draft?.value ?? appearance;
  const changed = Boolean(draft && Object.keys(changedSettings(draft.base, value)).length);
  const differsFromDefault = Boolean(Object.keys(changedSettings(appearanceDefaults, value)).length);
  useSettingsDraft(changed, saving);
  useEffect(() => () => onPreview(undefined), [onPreview]);

  function preview(next?: Appearance) {
    const base = draft?.base ?? appearance;
    const changed = next && Boolean(Object.keys(changedSettings(base, next)).length);
    setNotice("");
    setDraft(next && changed ? { base, value: next } : undefined);
    onPreview(changed ? next : undefined);
  }

  return <form className="appearance-form" onSubmit={async event => {
    event.preventDefault();
    if (!changed || !draft || pending || saving) return;
    setSaving(true);
    try {
      if (await onSave(draft.base, value)) {
        preview(undefined);
        setNotice("Aparência salva neste dispositivo.");
      }
    } finally { setSaving(false); }
  }}>
    <AppearancePreview style={value.cardStyle} />
    <fieldset disabled={pending || saving}>
      <legend id="appearance-theme" tabIndex={-1} data-setting-target className="settings-caption">Tema do aplicativo</legend>
      <div className="settings-card appearance-themes">
        {(Object.keys(themes) as Appearance["theme"][]).map(key => <label className="appearance-choice appearance-theme" key={key}>
          <input className="sr-only" type="radio" name="app-theme" checked={value.theme === key} onChange={() => preview({ ...value, theme: key })} />
          <span className="appearance-theme-icon" data-theme-sample={key}><Icon name={themeIcons[key]} size={19} /></span><span>{themes[key]}</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset disabled={pending || saving}>
      <legend id="appearance-accent" tabIndex={-1} data-setting-target className="settings-caption">Cor de destaque</legend>
      <div className="settings-card appearance-accents">
        {(Object.keys(accentColors) as Appearance["accent"][]).map(key => <label className="appearance-choice accent-option" key={key}>
          <input className="sr-only" type="radio" name="app-accent" checked={value.accent === key} onChange={() => preview({ ...value, accent: key })} />
          <span className="accent-swatch" data-accent={key} aria-hidden="true"><Icon name="check" size={17} /></span><span>{accentColors[key]}</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset disabled={pending || saving}>
      <legend id="appearance-cards" tabIndex={-1} data-setting-target className="settings-caption">Estilo do cartão</legend>
      <div className="appearance-styles">
        {(Object.keys(cardStyles) as Appearance["cardStyle"][]).map(key => <label className="settings-card appearance-choice appearance-style" key={key}>
          <input className="sr-only" type="radio" name="app-card-style" checked={value.cardStyle === key} onChange={() => preview({ ...value, cardStyle: key })} />
          <span className="hero-surface appearance-style-swatch" data-kind="hospital" data-card-style={key} aria-hidden="true">
            <Icon name="hospital" size={18} /><span><strong>Hospital</strong><small>13:00–17:00</small></span>
          </span>
          <span className="appearance-style-label">{cardStyles[key]}<Icon name="check" size={16} /></span>
        </label>)}
      </div>
    </fieldset>
    <fieldset disabled={pending || saving}>
      <legend id="appearance-density" tabIndex={-1} data-setting-target className="settings-caption">Densidade visual</legend>
      <div className="settings-card appearance-densities">
        {(Object.keys(densities) as Appearance["density"][]).map(key => <label className="appearance-choice appearance-theme" key={key}>
          <input className="sr-only" type="radio" name="app-density" checked={value.density === key} onChange={() => preview({ ...value, density: key })} />
          {densities[key]}
        </label>)}
      </div>
    </fieldset>
    <Button variant="text" className="appearance-reset" disabled={pending || saving || !differsFromDefault} onClick={() => preview(appearanceDefaults)}>Restaurar padrão</Button>
    {/* Pending choices keep the save action in view at any point of the page. */}
    <div className="appearance-actions" data-changed={changed || undefined}>
      {changed ? <p role="status" className="muted">Alterações ainda não salvas.</p> : <Feedback tone="success">{notice}</Feedback>}
      <div className="appearance-save">
        {changed && <Button variant="text" disabled={pending || saving} onClick={() => preview(undefined)}>Descartar alterações</Button>}
        <Button type="submit" disabled={pending || !changed} busyLabel={saving ? "Salvando aparência…" : undefined}>Salvar aparência</Button>
      </div>
    </div>
  </form>;
}
