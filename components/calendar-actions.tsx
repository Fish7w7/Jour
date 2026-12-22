import { useState, type FormEvent } from "react";
import { capitalize, longDate } from "../lib/dates";
import { firstCalendarDate, lastCalendarDate, emptyDay, maxPersonalEvents, personalLabels, type CalendarDay, type CalendarItem, type PersonalEvent } from "../lib/calendar";
import { schedule, scheduleByDate } from "../lib/schedule";
import { routineHours } from "../lib/today";
import { Button, Feedback } from "./ui";
import { Icon } from "./icon";

export function DayActions({ day, onShow, onAdd, onAdjust }: {
  day: CalendarDay; onShow: () => void; onAdd: (type: PersonalEvent["type"]) => void; onAdjust: () => void;
}) {
  const [copy, setCopy] = useState<"done" | "manual">();
  const text = [capitalize(longDate(day.date)), ...(day.items.length ? day.items.map(item =>
    routineHours(item) + " · " + item.label + " · " + item.title + (item.notes ? "\n" + item.notes : "")) : [emptyDay(day)])].join("\n");
  return <div className="cal-actions">
    <p className="muted">{capitalize(longDate(day.date))}</p>
    <button type="button" onClick={onShow}><Icon name="calendar" size={18} />Visualizar programação</button>
    <CreationOptions onAdd={onAdd} />
    {!day.items.some(item => item.source === "official" || item.source === "override") &&
      <button type="button" onClick={onAdjust}><Icon name="edit" size={18} />Criar ajuste pessoal do dia</button>}
    <button type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setCopy("done"); }
      catch { setCopy("manual"); }
    }}><Icon name="share" size={18} />Copiar programação completa</button>
    {copy === "done" && <p role="status">Programação copiada.</p>}
    {copy === "manual" && <label className="cal-copy">Selecione e copie a programação<textarea readOnly value={text} onFocus={e => e.target.select()} /></label>}
  </div>;
}

export function ItemDetails({ item, onEdit }: { item: CalendarItem; onEdit: () => void }) {
  const official = scheduleByDate.get(item.date);
  return <div className="day-details">
    <div className="day-overview"><p className="summary-date">{capitalize(longDate(item.date))}</p>
      <p className="cal-event-label" data-category={item.category}>{item.label}</p>
      <h3>{item.title}</h3><p className="day-hours"><Icon name="today" size={16} />{routineHours(item)}</p>
    </div>
    {item.notes && <div className="day-notes"><h4>Observações</h4><p>{item.notes}</p></div>}
    {official && (item.source === "official" || item.source === "override") && <dl className="detail-list">
      <div><dt>Programação oficial</dt><dd>{official.original ?? official.title}</dd></div>
      {official.ucCode && <div><dt>Unidade curricular</dt><dd>{official.ucCode}</dd></div>}
      <div><dt>Origem</dt><dd>{schedule.source}</dd></div>
    </dl>}
    <button type="button" className="secondary-button" onClick={onEdit}><Icon name="edit" size={16} />
      {item.source === "official" ? "Criar ajuste pessoal" : item.source === "important" ? "Preferências da data" : "Editar " + (item.source === "override" ? "ajuste pessoal" : item.label.toLocaleLowerCase("pt-BR"))}
    </button>
  </div>;
}

export function PersonalForm({ date, type, initial, count, pending, onSave, onDelete }: {
  date: string; type: PersonalEvent["type"]; initial?: PersonalEvent; count: number; pending: boolean;
  onSave: (item: PersonalEvent) => void; onDelete: () => void;
}) {
  const [timed, setTimed] = useState(Boolean(initial?.startTime));
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get("title") ?? "").trim();
    const notes = String(fields.get("notes") ?? "").trim();
    const startTime = String(fields.get("start") ?? "");
    const endTime = String(fields.get("end") ?? "");
    if (!title) return setError("Informe um título.");
    if (!initial && count >= maxPersonalEvents) return setError("O calendário atingiu o limite de itens pessoais.");
    if (endTime && endTime <= startTime) return setError("O fim deve ser depois do início.");
    onSave({ id: initial?.id ?? crypto.randomUUID(), date: String(fields.get("date") ?? date), type, title, ...(notes && { notes }), ...(startTime && { startTime }), ...(endTime && { endTime }) });
  }
  return <form className="form-stack calendar-personal-form" onSubmit={submit} onChange={() => setError("")}>
    {initial ? <p className="muted">{capitalize(longDate(date))}</p> :
      <label>Data<input required type="date" name="date" defaultValue={date} min={firstCalendarDate} max={lastCalendarDate} /></label>}
    <label>Título<input name="title" required maxLength={100} defaultValue={initial?.title} /></label>
    {type === "appointment" && <label className="check-row"><input type="checkbox" checked={!timed} onChange={e => setTimed(!e.target.checked)} />Dia inteiro</label>}
    {type === "appointment" && timed && <div className="form-columns">
      <label>Início<input type="time" required name="start" defaultValue={initial?.startTime ?? "13:00"} /></label>
      <label>Fim<input type="time" required name="end" defaultValue={initial?.endTime ?? "14:00"} /></label>
    </div>}
    {type === "reminder" && <>
      <label>Horário do lembrete<input type="time" required name="start" defaultValue={initial?.startTime ?? "09:00"} /></label>
      <p className="muted">Horário de São Paulo. Para receber o aviso, ative as notificações em Ajustes.</p>
    </>}
    <label>{type === "note" ? "Texto da anotação" : "Observações"}<textarea name="notes" rows={3} maxLength={500} defaultValue={initial?.notes} /></label>
    <Feedback tone="error">{error}</Feedback>
    <Button type="submit" disabled={pending}>Salvar {personalLabels[type].toLowerCase()}</Button>
    {initial && (confirm ? <div className="form-columns">
      <button className="text-button danger" type="button" disabled={pending} onClick={onDelete}>Confirmar exclusão</button>
      <button className="text-button" type="button" onClick={() => setConfirm(false)}>Cancelar</button>
    </div> : <button className="text-button danger" type="button" disabled={pending} onClick={() => setConfirm(true)}>Excluir {personalLabels[type].toLowerCase()}</button>)}
  </form>;
}

export function CreationOptions({ onAdd }: { onAdd: (type: PersonalEvent["type"]) => void }) {
  return <>
    <button type="button" onClick={() => onAdd("appointment")}><Icon name="calendar" size={18} />Adicionar compromisso pessoal</button>
    <button type="button" onClick={() => onAdd("note")}><Icon name="edit" size={18} />Adicionar anotação</button>
    <button type="button" onClick={() => onAdd("reminder")}><Icon name="bell" size={18} />Adicionar lembrete</button>
  </>;
}
