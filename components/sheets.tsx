import { useBackStep } from "./app-back";
import { DisclosureTitle } from "./disclosure-title";
import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from "react";
import { capitalize, countdown, dateKey, formatDate, longDate, moveMonth, nextAnnual } from "../lib/dates";
import { eventHours, kinds, schedule, validBirthday, type Birthday, type DatePreference, type Override, type ScheduleKind } from "../lib/schedule";
import { personalReminderTime, validTime } from "../lib/notifications";
import { PersonalReminder } from "./notification-settings";
import { Icon } from "./icon";
import { Button, Feedback, SwitchRow } from "./ui";
import type { Entry } from "./schedule-views";

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
const birthdayMonths = Array.from({ length: 12 }, (_, index) =>
  capitalize(monthFormat.format(new Date(Date.UTC(2000, index, 1))).replace(".", "")));

export function Sheet({ title, children, onClose, settings, onBack, backLabel = "Voltar para Ajustes", returnFocusId, restoreScrollTop, variant, actions, onHistoryBack, active = true }: {
  title: string; children: ReactNode; onClose: () => void; settings?: boolean; onBack?: () => void; backLabel?: string;
  returnFocusId?: string; restoreScrollTop?: number;
  variant?: "important-date"; actions?: ReactNode; onHistoryBack?: () => void;
  active?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const pointerOnBackdrop = useRef(false);
  const suspended = useRef<{ scroll: number; focus: Element | null } | null>(null);
  useBackStep(active, onHistoryBack ?? onBack ?? onClose, 2);
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      queueMicrotask(() => {
        if (opener instanceof HTMLElement && opener.isConnected && !opener.closest("[hidden]")) opener.focus({ preventScroll: true });
      });
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const dialog = ref.current!;
    const content = body.current!;
    dialog.showModal();
    if (suspended.current) {
      content.scrollTop = suspended.current.scroll;
      const focus = suspended.current.focus;
      if (focus instanceof HTMLElement && dialog.contains(focus)) focus.focus({ preventScroll: true });
    }
    return () => {
      suspended.current = { scroll: content.scrollTop, focus: document.activeElement };
      dialog.close();
    };
  }, [active]);
  useEffect(() => {
    if (body.current) body.current.scrollTop = restoreScrollTop ?? 0;
    const target = returnFocusId && body.current?.querySelector(`#${CSS.escape(returnFocusId)}`);
    if (target instanceof HTMLElement) {
      // Reveal the destination and any controls in its section before restoring focus.
      for (let details = target.parentElement?.closest("details"); details; details = details.parentElement?.closest("details")) {
        details.open = true;
      }
      const control = target.querySelector<HTMLElement>("[data-setting-control]:not(:disabled)");
      target.scrollIntoView({ block: restoreScrollTop === undefined ? "center" : "nearest", inline: "nearest" });
      (control ?? target).focus({ preventScroll: true });
    } else heading.current?.focus({ preventScroll: true });
  }, [title, returnFocusId, restoreScrollTop]);
  const datePanel = variant === "important-date";
  // Pulling the heading down closes the panel through onClose, so a draft can still ask before leaving.
  const pull = useRef<{ id: number; y: number; at: number; moved: number } | null>(null);
  function release(event: PointerEvent<HTMLElement>, cancelled = false) {
    const state = pull.current;
    if (!state || state.id !== event.pointerId) return;
    pull.current = null;
    const dialog = ref.current!;
    dialog.style.transform = "";
    const speed = state.moved / Math.max(1, event.timeStamp - state.at);
    if (!cancelled && (state.moved > 120 || (state.moved > 36 && speed > .6))) onClose();
  }
  const pullHandlers = settings ? undefined : {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.pointerType !== "touch" || !event.isPrimary || (event.target as Element).closest("button")) return;
      pull.current = { id: event.pointerId, y: event.clientY, at: event.timeStamp, moved: 0 };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const state = pull.current;
      if (!state || state.id !== event.pointerId) return;
      state.moved = Math.max(0, event.clientY - state.y);
      ref.current!.style.transform = state.moved ? `translateY(${state.moved}px)` : "";
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => release(event),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => release(event, true),
  };
  return <dialog ref={ref} className={settings ? "sheet settings-sheet" : datePanel ? "sheet date-preferences-sheet" : "sheet"} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onPointerDown={(event) => { pointerOnBackdrop.current = event.target === event.currentTarget; }}
    onClick={(event) => { if (pointerOnBackdrop.current && event.target === event.currentTarget) onClose(); }}>
    <div className="sheet-content">
      <div className="sheet-heading" data-pull={settings ? undefined : true} {...pullHandlers}>
        {onBack && <Button variant="icon" className="settings-back" aria-label={backLabel} onClick={onBack}><Icon name="left" /></Button>}
        {datePanel ? <div className="date-preferences-title">
          <span className="date-preferences-icon"><Icon name="calendar" size={21} /></span>
          <div><p className="eyebrow">Data importante</p><h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2></div>
        </div> : <h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2>}
        <Button variant="icon" aria-label="Fechar painel" onClick={onClose}><Icon name="close" /></Button>
      </div>
      <div ref={body} className={settings ? "sheet-body settings-scroll" : "sheet-body"}>{children}</div>
      {actions && <div className="sheet-actions">{actions}</div>}
    </div>
  </dialog>;
}

export function Details({ entry, birthdayNames, extraDates, onEdit }: {
  entry: Entry; birthdayNames: string[]; extraDates: string[]; onEdit: () => void;
}) {
  const { event, official, personal } = entry;
  const hours = eventHours(event);
  return <div className="day-details">
    <div className="day-overview">
      <time className="summary-date" dateTime={event.date}>{capitalize(longDate(event.date))}</time>
      {(official || personal) && event.title !== kinds[event.kind].label &&
        <p className="day-kind" data-kind={event.kind}>{kinds[event.kind].label}</p>}
      <h3>{event.title}</h3>
      {hours && <p className="day-hours"><Icon name="today" size={17} />{hours}</p>}
      {personal && <p className="muted">Ajuste pessoal</p>}
    </div>
    <CalendarDayDates birthdayNames={birthdayNames} extraDates={extraDates} />
    {event.notes && <div className="day-notes"><h4>Observações</h4><p>{event.notes}</p></div>}
    <button type="button" className="secondary-button" onClick={onEdit}><Icon name="edit" size={18} /> {personal ? "Editar ajuste pessoal" : "Criar ajuste pessoal"}</button>
    <details className="day-source">
      <DisclosureTitle>Informações da agenda</DisclosureTitle>
      <dl className="detail-list">
        <div><dt>Origem</dt><dd>{personal ? "Ajuste pessoal" : official ? schedule.source : "Fora do período da agenda"}</dd></div>
        {official && <div><dt>{personal ? "Programação oficial" : "Descrição original"}</dt><dd>{personal ? official.title : official.original}</dd></div>}
      </dl>
    </details>
  </div>;
}

export function OverrideForm({ entry, onSave, onDelete, pending }: {
  entry: Entry; onSave: (value: Override) => void; onDelete: () => void; pending: boolean;
}) {
  const event = entry.event;
  const [kind, setKind] = useState(event.kind);
  const errorId = useId();
  const [error, setError] = useState<"title" | "time">();
  const timed = kind === "hospital" || kind === "senac";
  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const fields = new FormData(formEvent.currentTarget);
    const title = String(fields.get("title")).trim();
    const notes = String(fields.get("notes")).trim();
    const startTime = String(fields.get("startTime") ?? "");
    const endTime = String(fields.get("endTime") ?? "");
    if (!title) {
      setError("title");
      return;
    }
    if (timed && (!startTime || !endTime || startTime >= endTime)) {
      setError("time");
      return;
    }
    setError(undefined);
    onSave({ kind, title, ...(notes && { notes }), ...(timed && { startTime, endTime }) });
  }
  return <form className="form-stack" onSubmit={submit}>
    <p>{capitalize(longDate(event.date))}. O ajuste aparece apenas neste dispositivo.</p>
    <div className="field"><label htmlFor="override-kind">Tipo</label><select id="override-kind" value={kind} onChange={(e) => setKind(e.target.value as ScheduleKind)}>
      {Object.entries(kinds).map(([key, meta]) => <option value={key} key={key}>{meta.label}</option>)}
    </select></div>
    <label>Título<input required maxLength={100} name="title" defaultValue={event.title}
      aria-invalid={error === "title" || undefined} aria-describedby={error === "title" ? errorId : undefined}
      onChange={() => { if (error === "title") setError(undefined); }} /></label>
    {timed && <div className="form-columns">
      <label>Início<input required name="startTime" type="time" defaultValue={event.startTime ?? "13:00"}
        onChange={() => { if (error === "time") setError(undefined); }} /></label>
      <label>Fim<input required name="endTime" type="time" defaultValue={event.endTime ?? "17:00"}
        aria-invalid={error === "time" || undefined} aria-describedby={error === "time" ? errorId : undefined}
        onChange={() => { if (error === "time") setError(undefined); }} /></label>
    </div>}
    <label>Observações<textarea name="notes" maxLength={500} rows={3} defaultValue={event.notes} /></label>
    <Feedback id={errorId} tone="error">{error === "time" ? "O horário final precisa ser depois do início." : error === "title" ? "Preencha o título da atividade." : null}</Feedback>
    <Button type="submit" disabled={pending}>Salvar ajuste</Button>
    {entry.personal && <Button variant="text" destructive disabled={pending} onClick={onDelete}>Restaurar programação oficial</Button>}
  </form>;
}

export function BirthdayForm({ birthday, initialDate, today, onSave, onDelete, pending }: {
  birthday?: Birthday; initialDate?: string; today: string; onSave: (birthday: Birthday) => void; onDelete: () => void; pending: boolean;
}) {
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name")).trim();
    const day = Number(fields.get("day"));
    const month = Number(fields.get("month"));
    const year = fields.get("year") ? Number(fields.get("year")) : undefined;
    const reminderTime = fields.get("reminder-time") ?? birthday?.reminderTime ?? personalReminderTime;
    if (!name || !validBirthday(month, day, year, today)) {
      setError(!name ? "Preencha o nome." : "Informe uma data de nascimento válida.");
      return;
    }
    if (!validTime(reminderTime)) {
      setError("Informe um horário válido para o lembrete.");
      return;
    }
    onSave({
      id: birthday?.id ?? crypto.randomUUID(), name, day, month, year,
      showInCalendar: fields.has("calendar"), reminder: fields.has("reminder"), reminderTime,
    });
  }
  return <form className="form-stack" onSubmit={submit}>
    {birthday && <div className="occasion-meta"><Icon name="gift" size={23} /><div><strong>{birthday.name}</strong>
      <p>{capitalize(longDate(nextAnnual(today, birthday.month, birthday.day)))} · {countdown(today, nextAnnual(today, birthday.month, birthday.day))}</p></div></div>}
    <label>Nome<input name="name" required maxLength={80} defaultValue={birthday?.name} /></label>
    <div className="form-columns birthday-fields">
      <label>Dia<input name="day" type="number" inputMode="numeric" required min={1} max={31} defaultValue={birthday?.day ?? (initialDate && Number(initialDate.slice(-2)))} /></label>
      <div className="field"><label htmlFor="birthday-month">Mês</label><select id="birthday-month" name="month" defaultValue={birthday?.month ?? (initialDate ? Number(initialDate.slice(5, 7)) : 1)}>
        {birthdayMonths.map((month, index) => <option key={index} value={index + 1}>{month}</option>)}
      </select></div>
      <label>Ano (opcional)<input name="year" type="number" inputMode="numeric" min={1} max={Number(today.slice(0, 4))} defaultValue={birthday?.year} /></label>
    </div>
    <p className="muted">Aniversários de 29 de fevereiro aparecem em 28 de fevereiro nos anos não bissextos.</p>
    <label className="check-row"><input name="calendar" type="checkbox" defaultChecked={birthday?.showInCalendar ?? true} /> Mostrar no meu calendário</label>
    <PersonalReminder checked={birthday?.reminder ?? false} time={birthday?.reminderTime ?? personalReminderTime} name="aniversário" />
    {error && <p role="alert" className="form-error">{error}</p>}
    <button className="primary-button" disabled={pending}>Salvar aniversário</button>
    {birthday && (confirmDelete
      ? <div className="form-columns"><button className="text-button danger" type="button" disabled={pending} onClick={onDelete}>Confirmar exclusão</button><button className="text-button" type="button" onClick={() => setConfirmDelete(false)}>Cancelar</button></div>
      : <button className="text-button danger" type="button" onClick={() => setConfirmDelete(true)}>Excluir aniversário</button>)}
  </form>;
}

export function DateForm({ id, date, today, preference, onSave }: {
  id: string; date: string; today: string; preference: DatePreference; onSave: (value: DatePreference, base: DatePreference) => void;
}) {
  const [base] = useState(preference);
  const [error, setError] = useState("");
  const [reminder, setReminder] = useState(preference.reminder);
  const [time, setTime] = useState(preference.reminderTime ?? personalReminderTime);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const reminderTime = fields.get("reminder-time") ?? base.reminderTime ?? personalReminderTime;
    if (!validTime(reminderTime)) {
      setError("Informe um horário válido para o lembrete.");
      return;
    }
    onSave({ favorite: fields.has("favorite"), showInCalendar: fields.has("calendar"), reminder: fields.has("reminder"), reminderTime }, base);
  }

  return <form id={id} className="form-stack date-preferences-form" onSubmit={submit}>
    <div className="date-preferences-meta">
      <Icon name={preference.favorite ? "dates" : "calendar"} size={21} />
      <time dateTime={date}>{capitalize(longDate(date))}</time>
      <span>{date < today ? "Data passada" : countdown(today, date)}</span>
    </div>
    <fieldset className="date-options">
      <legend>Personalização</legend>
      <div className="date-option-card">
        <SwitchRow name="favorite" icon="dates" defaultChecked={preference.favorite}>Marcar como favorita</SwitchRow>
        <SwitchRow name="calendar" icon="calendar" defaultChecked={preference.showInCalendar}>Mostrar no meu calendário</SwitchRow>
        <p className="date-calendar-note">A programação oficial continua visível no calendário.</p>
      </div>
    </fieldset>
    <fieldset className="date-options">
      <legend>Notificações</legend>
      <div className="date-option-card">
        <SwitchRow name="reminder" icon="bell" checked={reminder} onChange={setReminder}>Lembrar no dia</SwitchRow>
        {reminder && <div className="date-reminder-details">
          <label>Horário do lembrete
            <span className="date-reminder-time">
              <input name="reminder-time" type="time" required value={time} onChange={(event) => setTime(event.target.value)} />
            </span>
          </label>
          <p>Horário de São Paulo. O aviso depende da ativação das notificações em Ajustes.</p>
        </div>}
      </div>
    </fieldset>
    {error && <p role="alert" className="form-error">{error}</p>}
  </form>;
}

const months = Array.from({ length: 12 }, (_, index) =>
  capitalize(formatDate(dateKey(2000, index + 1, 1), { month: "long" })));

export function CalendarPeriodForm({ selected, onSelect }: { selected: string; onSelect: (date: string) => void }) {
  const [year, month] = selected.split("-").map(Number);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const nextYear = Number(values.get("year"));
    const nextMonth = Number(values.get("month"));
    onSelect(moveMonth(selected, (nextYear - year) * 12 + nextMonth - month));
  }

  return <form className="form-stack" onSubmit={submit}>
    <div className="form-columns calendar-period-fields">
      <div className="field">
        <label htmlFor="calendar-month">Mês</label>
        <select id="calendar-month" name="month" defaultValue={month}>
          {months.map((name, index) => <option value={index + 1} key={name}>{name}</option>)}
        </select>
      </div>
      <label>Ano<input type="number" name="year" min={100} max={9998} required inputMode="numeric" defaultValue={year} /></label>
    </div>
    <button type="submit" className="primary-button">Ir para o período</button>
  </form>;
}

export function CalendarDayDates({ birthdayNames, extraDates }: { birthdayNames: string[]; extraDates: string[] }) {
  if (!birthdayNames.length && !extraDates.length) return null;

  return <ul className="calendar-day-dates" role="list" aria-label="Aniversários e datas importantes">
    {birthdayNames.map((name, index) => <li key={index}><Icon name="gift" size={16} /><span>Aniversário de {name}</span></li>)}
    {extraDates.map((title) => <li key={title}><Icon name="sparkles" size={16} /><span>{title}</span></li>)}
  </ul>;
}
