"use client";

import { useEffect, useRef, useState } from "react";
import { resolveAppearance, type Appearance } from "../lib/appearance";
import { annualDate, capitalize, formatDate, saoPauloToday, week } from "../lib/dates";
import { notificationDefaults } from "../lib/notifications";
import { agendaDay, defaultDatePreference, defaultPreferences, nextCommitment, upcomingDates, type Birthday, type Preferences } from "../lib/schedule";
import { storageMessage, readPreferences, savePreferences } from "../lib/storage";
import { usePwa } from "../lib/use-pwa";
import { usePush } from "../lib/use-push";
import { BackupPanel } from "./backup-panel";
import { DatesView } from "./dates-view";
import { Icon } from "./icon";
import { InstallGuide, InstallInvite } from "./install-guide";
import { NotificationPanel } from "./notification-settings";
import { CalendarScreen } from "./calendar-screen";
import { TimeScreen,TimeToday } from "./time-screen";
import { TimeSettings } from "./time-settings";
import { emptyTracker,type WriteTracker } from "../lib/time-model";
import { mergeBackup } from "../lib/time-files";
import { CalendarSettings } from "./calendar-settings";
import { calendarDefaults, type CalendarPreferences } from "../lib/calendar-preferences";
import { CountSummary, Following, Hero, SectionHeading, WeekStrip } from "./schedule-views";
import { BirthdayForm, DateForm, Details, OverrideForm, Sheet } from "./sheets";
import { Settings, type Release } from "./settings";

const tabs = [
  { id: "today", name: "Hoje" },
  { id: "calendar", name: "Calendário" },
  { id: "tracking", name: "Ponto" },
  { id: "dates", name: "Datas" },
] as const;
type Tab = typeof tabs[number]["id"];
type Overlay =
  | { kind: "settings" }
  | { kind: "install" }
  | { kind: "details" | "override"; date: string }
  | { kind: "birthday"; birthday?: Birthday; date?: string }
  | { kind: "important"; title: string; date: string };

export function Agenda({ initialToday, releases }: { initialToday: string; releases: Release[] }) {
  const [today, setToday] = useState(initialToday);
  const [tab, setTab] = useState<Tab>("today");
  const [weekDate, setWeekDate] = useState<string>();
  const [calendarDate, setCalendarDate] = useState<string>();
  const [calendarRevision, setCalendarRevision] = useState(0);
  const [trackingDate,setTrackingDate]=useState<string>();
  const [overlay, setOverlay] = useState<Overlay>();
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [appearancePreview, setAppearancePreview] = useState<Appearance>();
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState("");
  const mainRef = useRef<HTMLElement>(null);
  const savingRef = useRef(false);
  const pwa = usePwa();
  const push = usePush(pwa, preferences, ready);
  const appearance = resolveAppearance(preferences);
  const { theme, accent, cardStyle } = appearancePreview ?? appearance;

  useEffect(() => {
    const update = () => setToday(saoPauloToday());
    update();
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void readPreferences().then((stored) => {
      if (!active) return;
      if (stored) setPreferences(stored);
      setReady(true);
    }).catch(() => {
      if (active) setStorageError("O armazenamento local está indisponível neste navegador.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const system = matchMedia("(prefers-color-scheme: dark)");
    const setColor = () => {
      const dark = theme === "dark" || (theme === "auto" && system.matches);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#10151f" : "#f7f8fb");
    };
    setColor();
    system.addEventListener("change", setColor);
    return () => system.removeEventListener("change", setColor);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);

  async function persist(update: (current: Preferences) => Preferences, close = true, photos:Record<string,Blob>={}) {
    if (!ready || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setStorageError("");
    try {
      const saved=await savePreferences(update, defaultPreferences,photos);
      setPreferences(saved);
      if(tab==="tracking"&&!saved.tracking?.config.enabled)setTab("today");
      if (close) setOverlay(undefined);
      return true;
    } catch (e) {
      setStorageError(storageMessage(e));
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function saveCalendar(patch: Partial<CalendarPreferences>) {
    if (!ready) return false;
    // Each transaction merges its own changes with the latest committed preferences.
    try {
      const stored = await savePreferences(current => ({
        ...current, calendar: { ...(current.calendar ?? calendarDefaults), ...patch },
      }), defaultPreferences);
      setPreferences(stored);
      setStorageError("");
      return true;
    } catch {
      setStorageError("Não foi possível salvar as preferências do calendário.");
      return false;
    }
  }

  const scanGuard = useRef<(() => boolean) | null>(null);
  function navigate(target: Tab) {
    if (target !== tab && scanGuard.current && !scanGuard.current()) return;
    if (target === "today") setWeekDate(undefined);
    setTab(target);
    mainRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }

  const writeTracker:WriteTracker=(update,photos)=>persist(current=>{
    if(JSON.stringify(current.overrides)!==JSON.stringify(preferences.overrides))throw Error("A programação mudou. Recarregue antes de registrar.");
    if(current.tracking?.config.enabled!==preferences.tracking?.config.enabled)throw Error("O módulo mudou em outra aba. Recarregue antes de salvar.");
    return {...current,tracking:update(current.tracking??emptyTracker)};
  },false,photos);
  function openTracking(date:string){setTrackingDate(date);navigate("tracking");}
  function openDetails(date: string) {
    setOverlay({ kind: "details", date });
  }

  const lookup = (date: string) => agendaDay(date, preferences.overrides);
  const birthdaysOn = (date: string) => preferences.birthdays.filter((birthday) =>
    birthday.showInCalendar && annualDate(Number(date.slice(0, 4)), birthday.month, birthday.day) === date &&
    (birthday.year === undefined || birthday.year <= Number(date.slice(0, 4))));
  const extraDatesOn = (date: string) => upcomingDates(date).filter((item) =>
    item.date === date && preferences.dates[item.title]?.showInCalendar !== false &&
    lookup(date).event.title !== item.title);
  const getDayDates = (date: string) => ({
    birthdayNames: birthdaysOn(date).map(({ name }) => name),
    extraDates: extraDatesOn(date).map(({ title }) => title),
  });
  const selectedWeek = weekDate && week(today).includes(weekDate) ? weekDate : today;
  const heroEntry = lookup(selectedWeek);
  const hasHeroDetails = tab === "today" && (
    heroEntry.event.kind !== "free" || heroEntry.personal || heroEntry.event.notes?.trim() ||
    birthdaysOn(selectedWeek).length > 0 || extraDatesOn(selectedWeek).length > 0
  );
  const isOtherDay = tab === "today" && selectedWeek !== today;
  const important = upcomingDates(today);
  const blocked = !ready || saving;
  const closeOverlay = () => { if (!savingRef.current) setOverlay(undefined); };

  function getSheet() {
    switch (overlay?.kind) {
      case "install":
        return { title: "Como instalar", content: <InstallGuide pwa={pwa} /> };
      case "details": {
        const { date } = overlay;
        return {
          title: "Detalhes do dia",
          content: <Details entry={lookup(date)} {...getDayDates(date)}
            onEdit={() => setOverlay({ kind: "override", date })} />,
        };
      }
      case "override": {
        const { date } = overlay;
        const entry = lookup(date);
        return {
          title: entry.personal ? "Editar ajuste pessoal" : "Novo ajuste pessoal",
          content: <OverrideForm entry={entry} pending={blocked}
            onSave={(value) => void persist((current) => ({ ...current, overrides: { ...current.overrides, [date]: value } }))}
            onDelete={() => void persist((current) => {
              const overrides = { ...current.overrides };
              delete overrides[date];
              return { ...current, overrides };
            })} />,
        };
      }
      case "birthday": {
        const { birthday } = overlay;
        return {
          title: birthday ? "Editar aniversário" : "Novo aniversário",
          content: <BirthdayForm birthday={birthday} initialDate={overlay.date} today={today} pending={blocked}
            onSave={async value => {
              const saved = await persist(current => ({
                ...current, birthdays: [...current.birthdays.filter(({ id }) => id !== value.id), value],
              }));
              if (saved && overlay.date) setCalendarDate(annualDate(Number(overlay.date.slice(0, 4)), value.month, value.day));
            }}
            onDelete={() => void persist((current) => ({
              ...current, birthdays: current.birthdays.filter(({ id }) => id !== birthday?.id),
            }))} />,
        };
      }
      case "important": {
        const { title, date } = overlay;
        return {
          title,
          content: <DateForm date={date} today={today} pending={blocked} preference={preferences.dates[title] ?? defaultDatePreference}
            onSave={(value) => void persist((current) => ({ ...current, dates: { ...current.dates, [title]: value } }))} />,
        };
      }
    }
  }

  const sheet = getSheet();

  return <div className="app-frame">
    <header className="app-header">
      <div className="brand"><img className="brand-icon" alt="" src="/icon-192.png" width="38" height="38" />
        <span><strong>Jour</strong></span>
      </div>
      <div className="flex items-center gap-3">
        {!pwa.online && <span className="offline-pill" role="status"><Icon name="offline" size={16} /> Offline</span>}
        <button type="button" className="icon-button settings-button" aria-label={pwa.updateAvailable ?
          "Abrir ajustes, atualização disponível" : "Abrir ajustes"} onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setOverlay({ kind: "settings" });
        }}><Icon name="settings" />
          {pwa.updateAvailable && <span className="update-dot" aria-hidden="true" />}
        </button>
      </div>
    </header>
    <main className="app-main" id="main" ref={mainRef}>
      {tab === "today" && <div className="page-heading">
        <div className={isOtherDay ? "selected-day-heading" : undefined}>
          <p className="eyebrow">{formatDate(selectedWeek, { weekday: "long", day: "numeric", month: "long" })}</p>
          {isOtherDay && <button type="button" className="text-button" onClick={() => setWeekDate(undefined)}>
            Voltar para hoje
          </button>}
        </div>
        <h1>{isOtherDay ? "Dia selecionado" : tabs.find(({ id }) => id === tab)?.name}</h1>
      </div>}
      {storageError && !overlay && <p role="alert" className="storage-alert">{storageError}</p>}
      {tab === "today" && <div className="today-layout">
        <div className="stack">
          <Hero today={today} selected={selectedWeek} entry={heroEntry} style={cardStyle}
            onDetails={hasHeroDetails ? () => openDetails(selectedWeek) : undefined} />
          <section>
            <SectionHeading title="Sua semana" />
            <WeekStrip selected={selectedWeek} today={today} onSelect={setWeekDate} lookup={lookup} />
          </section>
          {pwa.showUpdateCard && <section className="update-card" aria-labelledby="update-title">
            <span className="install-tile"><Icon name="download" size={21} /></span>
            <div className="update-copy">
              <h2 id="update-title">Atualização pronta</h2>
              <p role="status">{pwa.applyingUpdate ? "Atualizando o aplicativo…" : pwa.online ?
                "Carregue a nova versão da agenda quando quiser." : "Conecte-se à internet para atualizar."}</p>
              {pwa.updateError && <p role="alert" className="form-error">{pwa.updateError}</p>}
              <div className="update-actions">
                <button type="button" className="secondary-button" disabled={!pwa.onUpdate || blocked || push.busy || pwa.applyingUpdate}
                  onClick={pwa.onUpdate}>Atualizar agora</button>
                <button type="button" className="text-button" disabled={pwa.applyingUpdate}
                  onClick={pwa.deferUpdate}>Depois</button>
              </div>
            </div>
          </section>}
          {!pwa.updateAvailable && !pwa.applyingUpdate && pwa.updateError && <p role="alert" className="form-error">{pwa.updateError}</p>}
          {!pwa.showUpdateCard && pwa.showInstallInvite && <InstallInvite onOpen={() => setOverlay({ kind: "install" })}
            onDismiss={pwa.dismissInstallInvite} />}
        </div>
        <div className="stack">
          <TimeToday p={preferences} date={selectedWeek} open={()=>openTracking(selectedWeek)}/>
          <Following entry={nextCommitment(selectedWeek, preferences.overrides)} onOpen={openDetails} />
          <CountSummary today={today} next={important[0]} onDates={() => navigate("dates")} />
        </div>
      </div>}
      {tab === "calendar" && <CalendarScreen key={[calendarRevision, preferences.calendar?.defaultView ?? "month", preferences.calendar?.rememberView ?? false, preferences.calendar?.rememberFilters ?? true].join("-")} today={today} preferences={preferences} pending={blocked} saving={saving}
        selected={calendarDate ?? today} onSelect={date => setCalendarDate(date === today ? undefined : date)} error={storageError}
        onWrite={update => persist(update, false)} onSettings={patch => void saveCalendar(patch)}
        onTracking={openTracking}
        onBirthday={date => setOverlay({ kind: "birthday", date })}
        onAdjust={date => setOverlay({ kind: "override", date })} onLegacyEdit={item => {
          if (item.source === "birthday") {
            const birthday = preferences.birthdays.find(value => value.id === item.sourceId);
            if (birthday) setOverlay({ kind: "birthday", birthday });
          } else if (item.source === "important") setOverlay({ kind: "important", date: item.date, title: item.title });
          else setOverlay({ kind: "override", date: item.date });
        }} />}
      {tab==="tracking"&&preferences.tracking?.config.enabled&&<TimeScreen scanGuard={scanGuard} today={today} date={trackingDate??today} onDate={setTrackingDate} p={preferences} write={writeTracker} pending={blocked} error={storageError}/>}
      {tab === "dates" && <DatesView today={today} important={important} preferences={preferences}
        onDate={(item) => setOverlay({ kind: "important", ...item })} onBirthday={(birthday) => setOverlay({ kind: "birthday", birthday })} />}
    </main>
    <nav className="tab-dock" aria-label="Navegação principal">
      <div className="tab-bar" data-ponto={!!preferences.tracking?.config.enabled}>
        {tabs.filter(t=>t.id!=="tracking"||preferences.tracking?.config.enabled).map(({ id, name }) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined}
          onClick={() => navigate(id)}><Icon name={id==="tracking"?"punch":id} size={23} /><span>{name}</span></button>)}
      </div>
    </nav>
    {overlay?.kind === "settings" ? <Settings appearance={appearance} previewKind={heroEntry.event.kind}
      onAppearancePreview={setAppearancePreview} pending={blocked || push.busy} pwa={pwa} push={push} releases={releases}
      error={storageError} onClose={closeOverlay}
      onAppearanceSave={(value) => persist((current) => ({ ...current, ...value }), false)}
      tracking={<TimeSettings beforeDisable={()=>scanGuard.current?.() ?? true} t={preferences.tracking??emptyTracker} write={writeTracker} pending={blocked}/>}
      calendar={<CalendarSettings value={preferences.calendar ?? calendarDefaults} pending={blocked} onSave={saveCalendar} />}
      notifications={<NotificationPanel push={push} online={pwa.online} pending={blocked} settings={preferences.notifications}
        onSave={(updates) => void persist((current) => ({
          ...current, notifications: { ...(current.notifications ?? notificationDefaults), ...updates },
        }), false)} />}
      backup={<BackupPanel today={today} preferences={preferences} pending={blocked}
        onImport={async (imported,photos,merge) => {
          if (scanGuard.current && !scanGuard.current()) return false;
          const success = await persist(current=>{
            if(JSON.stringify(current)!==JSON.stringify(preferences))throw Error("Os dados mudaram durante a revisão. Reabra o backup antes de restaurar.");
            return merge?mergeBackup(current,imported):imported;
          }, false,photos);
          if (success) setCalendarRevision(current => current + 1);
          return success;
        }} />} /> : sheet && <Sheet title={capitalize(sheet.title)}
      variant={overlay?.kind === "important" ? "important-date" : undefined} onClose={closeOverlay}>
      {storageError && <p role="alert" className="storage-alert">{storageError}</p>}
      {sheet.content}
    </Sheet>}
  </div>;
}
