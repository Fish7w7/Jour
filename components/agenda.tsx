"use client";

import { useEffect, useRef, useState } from "react";
import { resolveAppearance, type Appearance } from "../lib/appearance";
import { annualDate, capitalize, saoPauloToday } from "../lib/dates";
import { notificationDefaults } from "../lib/notifications";
import { agendaDay, defaultDatePreference, defaultPreferences, upcomingDates, type Birthday, type Preferences } from "../lib/schedule";
import { photoInventory, storageMessage, readPreferences, savePreferences } from "../lib/storage";
import { usePwa } from "../lib/use-pwa";
import { usePush } from "../lib/use-push";
import { PhotoManager } from "./photo-manager";
import { BackupPanel } from "./backup-panel";
import { DatesView } from "./dates-view";
import { Icon } from "./icon";
import { InstallGuide, InstallInvite } from "./install-guide";
import { NotificationPanel } from "./notification-settings";
import { CalendarScreen } from "./calendar-screen";
import dynamic from "next/dynamic";
import { AppNavigation, useVisualKeyboard, type Tab } from "./navigation";
import { AppBack, useBackStep, useBrowserBack } from "./app-back";
import { TimeSettings } from "./time-settings";
import { emptyTracker, type PhotoChecks, type WriteTracker } from "../lib/time-model";
import { canRecover, mergeBackup } from "../lib/time-files";
import { CalendarSettings } from "./calendar-settings";
import { calendarDefaults, type CalendarPreferences } from "../lib/calendar-preferences";
import { PunchSheet } from "./punch-sheet";
import { usePunchNotice } from "./use-punch-notice";
import { punchStep } from "../lib/punch-notice";
import { quickRecord } from "../lib/time-tracking";
import { TodayView } from "./today-view";
import { useCivilMinute } from "./civil-clock";
import { CreationOptions, ItemDetails, PersonalForm } from "./calendar-actions";
import { maxPersonalEvents, personalLabels, type CalendarItem, type PersonalEvent } from "../lib/calendar";
import type { TrackingTarget } from "../lib/today";
import { BirthdayForm, DateForm, Details, OverrideForm, Sheet } from "./sheets";
import { Settings, type Release } from "./settings";
import { Button, Feedback } from "./ui";
import { changedSettings, mergeSettings, SettingsConflict } from "../lib/settings-persistence";

const TimeScreen = dynamic(() => import("./time-screen").then(module => module.TimeScreen), {
  loading: () => <Feedback tone="loading">Abrindo Ponto pessoal…</Feedback>,
});

type Overlay =
  | { kind: "settings" }
  | { kind: "install" }
  | { kind: "details" | "override"; date: string }
  | { kind: "birthday"; birthday?: Birthday; date?: string }
  | { kind: "important"; title: string; date: string }
  | { kind: "routine-create"; date: string }
  | { kind: "routine-item"; item: CalendarItem }
  | { kind: "routine-edit"; date: string; type: PersonalEvent["type"]; initial?: PersonalEvent };

export function Agenda({ initialToday, releases }: { initialToday: string; releases: Release[] }) {
  const [today, setToday] = useState(initialToday);
  const [tab, setTab] = useState<Tab>("today");
  const [visited, setVisited] = useState<Partial<Record<Tab, boolean>>>({ today: true });
  const scrollByTab = useRef<Partial<Record<Tab, number>>>({});
  const [compactHeader, setCompactHeader] = useState(false);
  const [weekDate, setWeekDate] = useState<string>();
  const [calendarDate, setCalendarDate] = useState<string>();
  const [calendarRevision, setCalendarRevision] = useState(0);
  const [trackingDate,setTrackingDate]=useState<string>();
  const [trackingOrigin, setTrackingOrigin] = useState<{ tab: "calendar" | "today"; scroll: number; trigger?: HTMLElement }>();
  const [tabTrail, setTabTrail] = useState<Tab[]>([]);
  const registerBack = useBrowserBack();
  useVisualKeyboard();
  const [trackingTarget, setTrackingTarget] = useState<TrackingTarget>("journey");
  const [overlay, setOverlay] = useState<Overlay>();
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [appearancePreview, setAppearancePreview] = useState<Appearance>();
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState("");
  const mainRef = useRef<HTMLElement>(null);
  const [moduleFocus, setModuleFocus] = useState<"dates" | "personal-calendar">();
  const savingRef = useRef(false);
  const dateDraft = useRef(false);
  const hadOverlay = useRef(false);
  useEffect(() => {
    dateDraft.current = false;
    const closing = hadOverlay.current && !overlay;
    hadOverlay.current = !!overlay;
    if (closing) {
      const frame = requestAnimationFrame(() => {
        if (document.activeElement === document.body)
          Array.from(mainRef.current?.querySelectorAll<HTMLElement>("h1") ?? []).find(heading => !heading.closest("[hidden]"))?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [overlay]);
  const pwa = usePwa();
  const push = usePush(pwa, preferences, ready);
  const appearance = resolveAppearance(preferences);
  const { theme, accent, cardStyle, density } = appearancePreview ?? appearance;

  useCivilMinute(at => setToday(saoPauloToday(at)));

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

  useEffect(() => { document.documentElement.dataset.density = density; }, [density]);

  useEffect(() => {
    if (!moduleFocus || overlay) return;
    const frame = requestAnimationFrame(() => {
      const selector = moduleFocus === "dates" ? "#upcoming-dates-title" : ".cal-add";
      mainRef.current?.querySelector<HTMLElement>(selector)?.focus();
      setModuleFocus(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [moduleFocus, overlay]);

  async function reportStorageFailure(error: unknown) {
    if (error instanceof SettingsConflict) {
      const stored = await readPreferences().catch(() => undefined);
      if (stored) setPreferences(stored);
    }
    setStorageError(storageMessage(error));
  }

  async function persist(update: (current: Preferences) => Preferences, close = true, photos:Record<string,Blob>={}, checks?: PhotoChecks) {
    if (!ready || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setStorageError("");
    try {
      const saved=await savePreferences(update, defaultPreferences,photos,checks);
      setPreferences(saved);
      if(tab==="tracking"&&!saved.tracking?.config.enabled)setTab("today");
      if (close) setOverlay(undefined);
      return true;
    } catch (e) {
      await reportStorageFailure(e);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function saveCalendar(patch: Partial<CalendarPreferences> | ((current: CalendarPreferences) => CalendarPreferences)) {
    if (!ready) return false;
    // Each transaction merges its own changes with the latest committed preferences.
    try {
      const stored = await savePreferences(current => {
        const calendar = current.calendar ?? calendarDefaults;
        return { ...current, calendar: typeof patch === "function" ? patch(calendar) : { ...calendar, ...patch } };
      }, defaultPreferences);
      setPreferences(stored);
      setStorageError("");
      return true;
    } catch (error) {
      await reportStorageFailure(error);
      return false;
    }
  }

  const [punchOpen, setPunchOpen] = useState(false);
  const scanGuard = useRef<(() => boolean) | null>(null);
  function navigate(target: Tab, fromHistory = false): boolean {
    if (target === tab) return true;
    if (scanGuard.current && !scanGuard.current()) return false;
    const returning = trackingOrigin?.tab === target ? trackingOrigin : undefined;
    scrollByTab.current[tab] = mainRef.current?.scrollTop ?? 0;
    if (target !== "tracking") setTrackingOrigin(undefined);
    setTabTrail(trail => fromHistory || (returning && trail.at(-1) === target) ? trail.slice(0, -1) : [...trail, tab]);
    setTab(target);
    setVisited(current => current[target] ? current : { ...current, [target]: true });
    requestAnimationFrame(() => {
      const top = returning?.scroll ?? (target === "tracking" ? 0 : scrollByTab.current[target] ?? 0);
      mainRef.current?.scrollTo({ top, behavior: "instant" });
      setCompactHeader((mainRef.current?.scrollTop ?? 0) > 48);
      if (returning) {
        if (returning.trigger?.isConnected) returning.trigger.focus({ preventScroll: true });
      } else if (fromHistory) {
        document.querySelector<HTMLElement>('[data-destination="' + target + '"]')?.focus({ preventScroll: true });
      }
    });
    return true;
  }

  useBackStep(tabTrail.length > 0, () => {
    const target = tabTrail.at(-1);
    if (target === "tracking" && !preferences.tracking?.config.enabled) {
      setTabTrail(trail => trail.slice(0, -1));
    } else if (target) navigate(target, true);
  }, 0, registerBack);

  const writeTracker:WriteTracker=(update,photos,checks)=>persist(current=>{
    if(JSON.stringify(current.overrides)!==JSON.stringify(preferences.overrides))throw Error("A programação mudou. Recarregue antes de registrar.");
    if(current.tracking?.config.enabled!==preferences.tracking?.config.enabled)throw Error("O módulo mudou em outra aba. Recarregue antes de salvar.");
    return {...current,tracking:update(current.tracking??emptyTracker)};
  },false,photos,checks);
  function openTracking(date: string, target: TrackingTarget = "journey") {
    // The punch panel records on the spot, so there is no need to leave the current screen.
    if (target === "quick" && date === today) {
      setStorageError("");
      setPunchOpen(true);
      return;
    }
    const origin = tab === "calendar" || tab === "today" ? { tab, scroll: mainRef.current?.scrollTop ?? 0,
      trigger: document.activeElement instanceof HTMLElement ? document.activeElement : undefined } : undefined;
    if (!navigate("tracking")) return;
    setTrackingOrigin(origin);
    setTrackingDate(date);
    setTrackingTarget(target);
  }
  usePunchNotice(ready, ({ date, flag }) => {
    if (!preferences.tracking?.config.enabled) return;
    const current = saoPauloToday(new Date());
    if (/^(entry|exit)/.test(flag) && date === current) {
      setToday(current);
      setStorageError("");
      setPunchOpen(true);
    } else if (!overlay && !punchOpen) openTracking(date, flag === "weekly" ? "week" : "journey");
  });
  function editCalendarItem(item: CalendarItem) {
    if (item.source === "birthday") {
      const birthday = preferences.birthdays.find(value => value.id === item.sourceId);
      if (birthday) setOverlay({ kind: "birthday", birthday });
    } else if (item.source === "important") {
      setOverlay({ kind: "important", date: item.date, title: item.title });
    } else if (item.source === "personal" && item.personalType) {
      const initial = preferences.personalEvents?.find(value => value.id === item.sourceId);
      if (initial) setOverlay({ kind: "routine-edit", date: item.date, type: item.personalType, initial });
    } else setOverlay({ kind: "override", date: item.date });
  }
  function openRoutineItem(item: CalendarItem) {
    if (item.source === "personal") setOverlay({ kind: "routine-item", item });
    else if (item.source === "official" || item.source === "override") openDetails(item.date);
    else editCalendarItem(item);
  }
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
  const selectedWeek = weekDate ?? today;
  const important = upcomingDates(today);
  const blocked = !ready || saving;
  const closeOverlay = () => {
    if (savingRef.current || (dateDraft.current && !window.confirm("Descartar as alterações deste formulário?"))) return;
    setOverlay(undefined);
  };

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
      case "routine-create":
        return { title: "Adicionar à programação", content: <div className="cal-actions">
          <CreationOptions onAdd={type => setOverlay({ kind: "routine-edit", date: overlay.date, type })} />
          <button type="button" onClick={() => setOverlay({ kind: "override", date: overlay.date })}><Icon name="today" size={18} />Ajustar programação do dia</button>
        </div> };
      case "routine-item":
        return { title: overlay.item.label, content: <ItemDetails item={overlay.item} onEdit={() => editCalendarItem(overlay.item)} /> };
      case "routine-edit": {
        const { initial, date, type } = overlay;
        const guard = (current: Preferences) => {
          if (initial && JSON.stringify(current.personalEvents?.find(item => item.id === initial.id)) !== JSON.stringify(initial))
            throw new SettingsConflict("O item mudou. Reabra os detalhes para editar.");
        };
        return { title: (initial ? "Editar " : "Adicionar ") + personalLabels[type].toLocaleLowerCase("pt-BR"),
          content: <PersonalForm date={date} type={type} initial={initial} count={preferences.personalEvents?.length ?? 0} pending={blocked}
            onSave={value => void persist(current => {
              guard(current);
              const others = (current.personalEvents ?? []).filter(item => item.id !== value.id);
              if (others.length >= maxPersonalEvents) throw Error("O calendário atingiu o limite de itens pessoais.");
              return { ...current, personalEvents: [...others, value] };
            })}
            onDelete={() => void persist(current => {
              guard(current);
              return { ...current, personalEvents: current.personalEvents?.filter(item => item.id !== initial?.id) };
            })} /> };
      }
      case "birthday": {
        const { birthday } = overlay;
        const checkBirthday = (current: Preferences) => {
          if (birthday && JSON.stringify(current.birthdays.find(value => value.id === birthday.id)) !== JSON.stringify(birthday))
            throw new SettingsConflict("O aniversário mudou. Reabra o painel para editar.");
        };
        return {
          title: birthday ? "Editar aniversário" : "Novo aniversário",
          content: <BirthdayForm birthday={birthday} initialDate={overlay.date} today={today} pending={blocked}
            onSave={async value => {
              const saved = await persist(current => {
                checkBirthday(current);
                return { ...current, birthdays: [...current.birthdays.filter(({ id }) => id !== value.id), value] };
              });
              if (saved && overlay.date) setCalendarDate(annualDate(Number(overlay.date.slice(0, 4)), value.month, value.day));
            }}
            onDelete={() => void persist(current => {
              checkBirthday(current);
              return { ...current, birthdays: current.birthdays.filter(({ id }) => id !== birthday?.id) };
            })} />,
        };
      }
      case "important": {
        const { title, date } = overlay;
        const base = preferences.dates[title] ?? defaultDatePreference;
        return {
          title,
          content: <DateForm id="date-preferences-form" date={date} today={today} preference={base}
            onSave={(value, base) => void persist(current => ({
              ...current, dates: { ...current.dates, [title]: mergeSettings(current.dates[title] ?? defaultDatePreference, base, changedSettings(base, value)) },
            }))} />,
        };
      }
    }
  }

  const sheet = getSheet();

  return <AppBack.Provider value={registerBack}><div className="app-frame" data-compact-header={compactHeader || undefined}>
    <a className="skip-main" href="#main" onClick={event => { event.preventDefault(); mainRef.current?.focus(); }}>Ir para o conteúdo</a>
    <AppNavigation tab={tab} tracking={!!preferences.tracking?.config.enabled} online={pwa.online} update={pwa.updateAvailable}
      punchDue={now => punchStep(preferences, today, now).state === "open"}
      onSettings={() => setOverlay({ kind: "settings" })} onSelect={target => {
        // Tapping the current tab again returns to its top, as phone apps do.
        if (tab === target) mainRef.current?.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
        if (target === "tracking" && tab !== target) setTrackingTarget("journey");
        navigate(target);
      }} />
    <main className="app-main" id="main" ref={mainRef} tabIndex={-1} onScroll={event => {
      const top = event.currentTarget.scrollTop;
      if (top > 48 && !compactHeader) setCompactHeader(true);
      else if (top < 12 && compactHeader) setCompactHeader(false);
    }}>
      <div className="app-content" data-screen={tab}>
      {storageError && !overlay && !punchOpen && <p role="alert" className="storage-alert">{storageError}</p>}
      <div hidden={tab !== "today"}><TodayView active={tab === "today"} today={today} date={selectedWeek} onSelect={date => setWeekDate(date === today ? undefined : date)}
        preferences={preferences} style={cardStyle} onDetails={openDetails} onItem={openRoutineItem}
        onCreate={date => setOverlay({ kind: "routine-create", date })} onTracking={openTracking}
        onDates={() => navigate("dates")} onImportant={item => setOverlay({ kind: "important", ...item })}
        onBirthday={birthday => setOverlay({ kind: "birthday", birthday })}
        notices={(pwa.showUpdateCard || pwa.updateError || pwa.showInstallInvite) && <>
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
        </>} /></div>
      {visited.calendar && <div hidden={tab !== "calendar"}><CalendarScreen active={tab === "calendar"} key={[calendarRevision, preferences.calendar?.defaultView ?? "month", preferences.calendar?.rememberView ?? false, preferences.calendar?.rememberFilters ?? true].join("-")} today={today} preferences={preferences} pending={blocked} saving={saving}
        selected={calendarDate ?? today} onSelect={date => setCalendarDate(date === today ? undefined : date)} error={storageError}
        onWrite={update => persist(update, false)} onSettings={patch => void saveCalendar(patch)}
        onTracking={openTracking}
        onBirthday={date => setOverlay({ kind: "birthday", date })}
        onAdjust={date => setOverlay({ kind: "override", date })} onLegacyEdit={editCalendarItem} /></div>}
      {tab==="tracking"&&preferences.tracking?.config.enabled&&<TimeScreen returnTo={trackingOrigin?.tab === "calendar" ? "Calendário" : trackingOrigin?.tab === "today" ? "Hoje" : undefined}
        onReturn={trackingOrigin ? () => navigate(trackingOrigin.tab) : undefined} initialTarget={trackingTarget} scanGuard={scanGuard} today={today} date={trackingDate??today} onDate={setTrackingDate} p={preferences} write={writeTracker} pending={blocked} error={storageError}/>}
      {visited.dates && <div hidden={tab !== "dates"}><DatesView active={tab === "dates"} today={today} important={important} preferences={preferences}
        onDate={(item) => setOverlay({ kind: "important", ...item })} onBirthday={(birthday) => setOverlay({ kind: "birthday", birthday })} /></div>}
      </div>
    </main>
    {overlay?.kind === "settings" ? <Settings appearance={appearance} preferences={preferences}
      onAppearancePreview={setAppearancePreview} pending={blocked} pwa={pwa} push={push} releases={releases}
      error={storageError} onClose={closeOverlay} onOpenModule={module => {
        if (navigate(module === "dates" ? "dates" : "calendar")) { setModuleFocus(module); closeOverlay(); }
      }}
      onAppearanceSave={(base, value) => persist((current) => ({ ...current,
        ...mergeSettings(resolveAppearance(current), base, changedSettings(base, value)),
      }), false)}
      tracking={<TimeSettings beforeDisable={()=>scanGuard.current?.() ?? true} t={preferences.tracking??emptyTracker} write={writeTracker} pending={blocked}/>}
      calendar={<CalendarSettings value={preferences.calendar ?? calendarDefaults} pending={blocked} onSave={saveCalendar} />}
      notifications={<NotificationPanel push={push} online={pwa.online} pending={blocked} settings={preferences.notifications}
        onSave={(base, updates) => persist((current) => ({
          ...current, notifications: mergeSettings(current.notifications ?? notificationDefaults, base, updates),
        }), false)} />}
      photos={<PhotoManager preferences={preferences} write={writeTracker} />}
      backup={<BackupPanel today={today} preferences={preferences} pending={blocked}
        onImport={async (imported,photos,merge,base) => {
          if (scanGuard.current && !scanGuard.current()) return false;
          let missing = new Set<string>();
          let additions = photos;
          if (merge) {
            try {
              const { files } = await photoInventory();
              missing = new Set(Object.keys(photos).filter(id => !files[id]));
              additions = Object.fromEntries(Object.entries(photos).filter(([id]) =>
                canRecover(base.tracking?.receipts[id], imported.tracking!.receipts[id], missing.has(id))));
            } catch(e) { await reportStorageFailure(e); return false; }
          }
          const success = await persist(current=>{
            if(JSON.stringify(current)!==JSON.stringify(base))throw new SettingsConflict("Os dados mudaram durante a revisão. Reabra o backup antes de restaurar.");
            return merge?mergeBackup(current,imported,missing):imported;
          }, false,additions,merge ? Object.fromEntries(Object.keys(additions).map(id => [id, null])) : undefined);
          if (success) setCalendarRevision(current => current + 1);
          return success;
        }} />} /> : sheet && <Sheet title={capitalize(sheet.title)}
      variant={overlay?.kind === "important" ? "important-date" : undefined} onClose={closeOverlay}
      actions={overlay?.kind === "important" && <Button type="submit" form="date-preferences-form" disabled={blocked}>
        <Icon name="check" size={18} /> Salvar preferências
      </Button>}>
      {storageError && <p role="alert" className="storage-alert">{storageError}</p>}
      <div onChange={() => { if (overlay && ["birthday", "important", "routine-edit", "override"].includes(overlay.kind)) dateDraft.current = true; }}>
        {sheet.content}
      </div>
    </Sheet>}
    {/* Rendered last: it opens above any panel, so a form being edited stays untouched. */}
    {punchOpen && <PunchSheet preferences={preferences} today={today} pending={blocked} error={storageError}
      onClose={() => { setPunchOpen(false); setStorageError(""); }}
      onRecord={(side, instant) => writeTracker(current => quickRecord(current, preferences, side, instant))}
      onManual={overlay || tab === "tracking" ? undefined : side => {
        setPunchOpen(false);
        setStorageError("");
        openTracking(today, side === "entry" ? "manual-entry" : "manual-exit");
      }} />}
  </div></AppBack.Provider>;
}
