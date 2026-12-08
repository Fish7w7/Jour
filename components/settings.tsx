import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import appPackage from "../package.json";
import { themes, type Appearance } from "../lib/appearance";
import { calendarDefaults, viewLabels } from "../lib/calendar-preferences";
import { formatDate } from "../lib/dates";
import { schedule, type Preferences } from "../lib/schedule";
import { searchSettings, settingsGroups, settingsIndex, settingsPages, type SettingLink, type SettingsPage } from "../lib/settings-search";
import type { usePwa } from "../lib/use-pwa";
import type { usePush } from "../lib/use-push";
import { AppearanceSettings } from "./appearance-settings";
import { DisclosureTitle } from "./disclosure-title";
import { Icon } from "./icon";
import { notificationDevice } from "./notification-settings";
import { InstallationSettings, PrivacySettings } from "./device-settings";
import { SettingsNavigation, SettingHeading } from "./settings-support";
import { Sheet } from "./sheets";
import { Button, Feedback } from "./ui";

type Pwa = ReturnType<typeof usePwa>;
type Push = ReturnType<typeof usePush>;
export type Release = { title: string; notes: string[] };
type View = { page?: SettingsPage; focusId?: string; scrollTop?: number };
const version = appPackage.version;

function SettingsRow({ page, id, title, detail, onClick }: {
  page: SettingsPage; id: string; title: string; detail?: string; onClick: () => void;
}) {
  const { icon, tint } = settingsPages[page];
  return <li><button type="button" className="settings-row" id={id} onClick={onClick}>
    <span className={`settings-tile ${tint}`}><Icon name={icon} size={18} /></span>
    <span className="settings-row-label"><strong>{title}</strong>{detail && <span>{detail}</span>}</span>
    <Icon name="right" size={15} className="settings-chevron" />
  </button></li>;
}

function SettingsIndex({ query, setQuery, details, trackingEnabled, open }: {
  query: string; setQuery: (query: string) => void; details: Record<SettingsPage, string | undefined>;
  trackingEnabled: boolean; open: (page: SettingsPage, fromId: string, target?: string) => void;
}) {
  const search = useRef<HTMLInputElement>(null);
  const searching = Boolean(query.trim());
  const results = searching ? searchSettings(query, trackingEnabled) : [];
  return <div className="settings-index">
    <div className="settings-search" role="search" aria-label="Busca em Ajustes">
      <label htmlFor="settings-query" className="sr-only">Buscar nos ajustes</label>
      <Icon name="search" size={20} />
      <input id="settings-query" ref={search} type="search" value={query} autoComplete="off"
        placeholder="Buscar nos ajustes" enterKeyHint="search" onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Escape" && query) { event.preventDefault(); setQuery(""); }
          if (event.key === "Enter" && results[0]) { event.preventDefault(); document.getElementById(`result-${results[0].id}`)?.focus(); }
        }} />
      {query && <Button variant="icon" aria-label="Limpar busca" onClick={() => {
        setQuery("");
        search.current?.focus();
      }}><Icon name="close" size={17} /></Button>}
    </div>
    <p role="status" className="sr-only">{searching ? `${results.length} ${results.length === 1 ? "resultado" : "resultados"}.` : ""}</p>
    {searching ? <section className="settings-group" aria-labelledby="settings-results">
      <h3 id="settings-results" className="settings-caption">Resultados</h3>
      {results.length ? <ul className="settings-card settings-list" role="list">
        {results.map(result => <SettingsRow key={result.id} page={result.page} id={`result-${result.id}`}
          title={result.label} detail={result.path} onClick={() => open(result.page, `result-${result.id}`, result.id)} />)}
      </ul> : <Feedback tone="empty">Nenhum ajuste encontrado. Tente outro termo.</Feedback>}
    </section> : settingsGroups.map(({ title, pages }, index) => <section className="settings-group" key={title} aria-labelledby={`settings-group-${index}`}>
      <h3 id={`settings-group-${index}`} className="settings-caption">{title}</h3>
      <ul className="settings-card settings-list" role="list">{pages.map(page => <SettingsRow key={page}
        page={page} title={settingsPages[page].title} detail={details[page]} id={`settings-link-${page}`}
        onClick={() => open(page, `settings-link-${page}`)} />)}</ul>
    </section>)}
  </div>;
}

export function Settings({ appearance, preferences, onAppearancePreview, onAppearanceSave, pending, pwa, push,
  calendar, tracking, notifications, backup, photos, error, onClose, onOpenModule, releases }: {
  appearance: Appearance; preferences: Preferences; onAppearancePreview: (value?: Appearance) => void;
  onAppearanceSave: (base: Appearance, value: Appearance) => Promise<boolean>; pending: boolean;
  pwa: Pwa; push: Push; calendar: ReactNode; tracking: ReactNode; notifications: ReactNode; backup: ReactNode; photos: ReactNode;
  error: string; onClose: () => void; onOpenModule: (module: "dates" | "personal-calendar") => void; releases: Release[];
}) {
  const [history, setHistory] = useState<View[]>([{}]);
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState(false);
  const draft = useRef({ dirty: false, saving: false });
  const requested = useRef<(() => void) | null>(null);
  const confirmHeading = useRef<HTMLHeadingElement>(null);
  const confirmOrigin = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const { page, focusId, scrollTop } = history[history.length - 1];
  const previous = history.at(-2)?.page;
  const reportDraft = useCallback((dirty: boolean, saving: boolean) => { draft.current = { dirty, saving }; }, []);

  useLayoutEffect(() => {
    if (confirming) confirmHeading.current?.focus();
    else if (confirmOrigin.current) {
      confirmOrigin.current.focus({ preventScroll: true });
      confirmOrigin.current = null;
    }
  }, [confirming]);

  function cancelLeave() {
    requested.current = null;
    setConfirming(false);
  }

  function requestLeave(action: () => void) {
    if (draft.current.saving) return;
    if (!draft.current.dirty) { action(); return; }
    requested.current = action;
    confirmOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConfirming(true);
  }

  function open(next: SettingsPage, fromId: string, target?: string) {
    const fromScroll = content.current?.parentElement?.scrollTop;
    requestLeave(() => setHistory(history => [
      ...history.slice(0, -1), { ...history[history.length - 1], focusId: fromId, scrollTop: fromScroll }, { page: next, focusId: target },
    ]));
  }

  function follow(destination: SettingLink, fromId: string) {
    if (destination === "dates" || destination === "personal-calendar") requestLeave(() => onOpenModule(destination));
    else open(settingsIndex[destination].page, fromId, destination);
  }

  const calendarValue = preferences.calendar ?? calendarDefaults;
  const trackingEnabled = preferences.tracking?.config.enabled ?? false;
  const details = {
    appearance: themes[appearance.theme],
    calendar: calendarValue.rememberView ? `Última visualização · ${viewLabels[calendarValue.lastView]}` : viewLabels[calendarValue.defaultView],
    tracking: trackingEnabled ? "Ativado" : "Desativado",
    notifications: notificationDevice(push, pwa.online).title,
    privacy: undefined,
    backup: "Espaço, fotografias e backup",
    photos: undefined,
    installation: pwa.applyingUpdate ? "Atualizando" : pwa.updateAvailable ? "Atualização disponível" :
      pwa.installed ? "Em modo instalado" : pwa.onInstall ? "Instalação disponível" : undefined,
    about: `Versão ${version}`,
  };

  return <Sheet settings title={page ? settingsPages[page].title : "Ajustes"}
    onClose={() => confirming ? cancelLeave() : requestLeave(onClose)}
    onBack={page ? () => confirming ? cancelLeave() : requestLeave(() => setHistory(history => history.slice(0, -1))) : undefined}
    backLabel={previous ? `Voltar para ${settingsPages[previous].title}` : "Voltar para Ajustes"}
    returnFocusId={focusId} restoreScrollTop={scrollTop}>
    {confirming && <section className="settings-card settings-block settings-discard" aria-labelledby="settings-discard-title">
      <h3 id="settings-discard-title" ref={confirmHeading} tabIndex={-1}>Descartar alterações?</h3>
      <p>As alterações desta tela ainda não foram salvas.</p>
      <div className="settings-actions">
        <Button variant="secondary" onClick={cancelLeave}>Continuar editando</Button>
        <Button variant="text" destructive onClick={() => {
          const action = requested.current;
          confirmOrigin.current = null;
          cancelLeave();
          action?.();
        }}>Descartar e sair</Button>
      </div>
    </section>}
    <div ref={content} hidden={confirming}>
      <Feedback tone="error">{error}</Feedback>
      <SettingsNavigation.Provider value={{ follow, reportDraft }}>
        <div className="settings-content" key={page ?? "index"}>
          {!page && <SettingsIndex query={query} setQuery={setQuery} details={details} trackingEnabled={trackingEnabled} open={open} />}
          {page === "appearance" && <AppearanceSettings appearance={appearance} onPreview={onAppearancePreview} onSave={onAppearanceSave} pending={pending} />}
          {page === "tracking" && tracking}
          {page === "calendar" && calendar}
          {page === "notifications" && notifications}
          {page === "privacy" && <PrivacySettings push={push} />}
          {page === "installation" && <InstallationSettings pwa={pwa} pending={pending} />}
          {page === "backup" && backup}
          {page === "photos" && photos}
          {page === "about" && <About releases={releases} />}
        </div>
      </SettingsNavigation.Provider>
    </div>
  </Sheet>;
}

function About({ releases }: { releases: Release[] }) {
  const date = (value: string) => formatDate(value, { day: "2-digit", month: "2-digit", year: "numeric" });
  return <>
    <div className="settings-card settings-brand">
      {/* The manifest icon is also available offline. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src="/icon-192.png" width="64" height="64" />
      <div><SettingHeading id="app-about">Jour</SettingHeading><p>Versão {version}</p></div>
    </div>
    <section className="settings-card settings-block" aria-labelledby="app-changelog">
      <SettingHeading id="app-changelog" icon="sparkles">Novidades da versão {version}</SettingHeading>
      <ul className="settings-release-notes">{releases[0]?.notes.map(note => <li key={note}>{note}</li>)}</ul>
      {releases.length > 1 && <details className="release-history">
        <DisclosureTitle>Histórico de versões</DisclosureTitle>
        {releases.slice(1).map(({ title, notes }) => <div key={title}>
          <strong>{title}</strong><ul className="settings-release-notes">{notes.map(note => <li key={note}>{note}</li>)}</ul>
        </div>)}
      </details>}
    </section>
    <details className="settings-card settings-block settings-disclosure">
      <DisclosureTitle id="app-schedule">Agenda oficial</DisclosureTitle>
      <p>{schedule.source}</p>
      <dl className="settings-facts">
        <div><dt>Período</dt><dd>{date(schedule.contract.start)} a {date(schedule.contract.end)}</dd></div>
        <div><dt>Versão dos dados</dt><dd>{schedule.version}</dd></div>
        <div><dt>Atualizada em</dt><dd>{date(schedule.updatedAt)}</dd></div>
      </dl>
    </details>
  </>;
}
