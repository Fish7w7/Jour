import { useMemo, useState, type ReactNode } from "react";
import { calendarLookup, shiftPeriod, simultaneous, type CalendarItem } from "../lib/calendar";
import { capitalize, countdown, formatDate, longDate, shortDate } from "../lib/dates";
import { agendaDay, upcomingDates, type Birthday, type Preferences } from "../lib/schedule";
import { activityMoment, birthdayOccurrences, contractStatus, nextRoutine, relativeDay, shortDuration, todayTracking, type TrackingTarget } from "../lib/today";
import { timeNow } from "../lib/time-tracking";
import { reviewPrompt } from "../lib/weekly-review";
import type { Appearance } from "../lib/appearance";
import { calendarColors } from "./calendar-indicators";
import { useCivilMinute } from "./civil-clock";
import { DateHeading, Hero, SectionHeading, WeekStrip, type Entry } from "./schedule-views";
import { JourneyMeter } from "./journey-meter";
import { Button } from "./ui";
import { RoutineRow } from "./routine-row";
import { Icon } from "./icon";

type ImportantDate = ReturnType<typeof upcomingDates>[number];

export function TodayView({ active = true, today, date, onSelect, preferences, style, onDetails, onItem, onCreate, onTracking, onDates, onImportant, onBirthday, notices }: {
  active?: boolean; today: string; date: string; onSelect: (date: string) => void; preferences: Preferences; style: Appearance["cardStyle"];
  onDetails: (date: string) => void; onItem: (item: CalendarItem) => void; onCreate: (date: string) => void;
  onTracking: (date: string, target: TrackingTarget) => void; onDates: () => void;
  onImportant: (item: ImportantDate) => void; onBirthday: (birthday: Birthday) => void; notices?: ReactNode;
}) {
  const { birthdays, overrides, dates, personalEvents } = preferences;
  const lookup = useMemo(() => calendarLookup({ birthdays, overrides, dates, personalEvents }), [birthdays, overrides, dates, personalEvents]);
  const entry = agendaDay(date, overrides);
  const items = lookup(date), simultaneousIds = simultaneous(items);
  const [now, setNow] = useState<string>();
  useCivilMinute(at => setNow(timeNow(at)), active && date === today);
  const next = nextRoutine(date, date === today ? now : undefined, preferences, lookup);
  // The day card and the next commitment already show their item, so the programme lists the others.
  const additionalItems = items.filter(item => item.id !== "schedule:" + date && item.id !== next?.id);
  const favorite = upcomingDates(today).find(item => dates[item.title]?.favorite);
  const birthday = birthdayOccurrences(birthdays, today)[0];
  const contract = contractStatus(today);
  const add = <Button variant="text" aria-haspopup="dialog" onClick={e => {
    e.currentTarget.focus({ preventScroll: true }); onCreate(date);
  }}><Icon name="plus" size={17} /> {additionalItems.length ? "Adicionar" : "Adicionar à programação"}</Button>;
  return <div className="routine-page" style={calendarColors(preferences.calendar?.colors ?? {})}>
    <DateHeading today={today} date={date} onReset={() => onSelect(today)} />
    <div className="routine-layout">
      <WeekStrip selected={date} today={today} lookup={day => agendaDay(day, overrides)} items={lookup}
        onSelect={onSelect} onMove={step => onSelect(shiftPeriod(date, "week", step))} />
      <LiveRoutine active={active} key={date === today ? "live" : "static"} entry={entry} today={today} preferences={preferences} style={style}
        onDetails={onDetails} onTracking={onTracking}>
        {!additionalItems.length && <div className="routine-add">{add}</div>}
      </LiveRoutine>
      {additionalItems.length > 0 && <section className="routine-program" aria-label="Programação do dia">
        <SectionHeading title="Programação do dia">{add}</SectionHeading>
        <ul className="routine-list date-reveal" key={date}>{additionalItems.map(item =>
          <li key={item.id}><RoutineRow item={item} simultaneous={simultaneousIds.has(item.id)} onOpen={onItem} /></li>
        )}</ul>
      </section>}
      {next && <section className="routine-next" aria-label={date === today ? "Próximo compromisso" : "Depois desta data"}>
        <SectionHeading title={date === today ? "Próximo compromisso" : "Depois desta data"} />
        <div className="routine-next-card">
          <time dateTime={next.date}>{next.date === date ? relativeDay(date, next.date) :
            date === today ? <>{relativeDay(date, next.date)} <span>· {longDate(next.date)}</span></> : capitalize(longDate(next.date))}</time>
          <RoutineRow item={next} simultaneous={next.date === date && simultaneousIds.has(next.id)} onOpen={onItem} />
        </div>
      </section>}
      <section className="routine-milestones" aria-label="Marcos e datas">
        <SectionHeading title="Marcos e datas"><Button variant="text" onClick={onDates}>Ver Datas <Icon name="right" size={15} /></Button></SectionHeading>
        <ul className="routine-list">
          <li><Milestone icon="flag" name="Contrato" value={contract.label === "Em vigência" ? contract.days + (contract.days === 1 ? " dia corrido restante" : " dias corridos restantes") : contract.label} onOpen={onDates} /></li>
          {favorite && <li><Milestone icon="dates" name={favorite.title} value={countdown(today, favorite.date)} onOpen={() => onImportant(favorite)} /></li>}
          {birthday && <li><Milestone icon="gift" name={birthday.birthday.name} value={countdown(today, birthday.date)} onOpen={() => onBirthday(birthday.birthday)} /></li>}
        </ul>
      </section>
      {notices && <div className="routine-notices">{notices}</div>}
    </div>
  </div>;
}

function LiveRoutine({ active, entry, today, preferences, style, onDetails, onTracking, children }: {
  active: boolean; entry: Entry; today: string; preferences: Preferences; style: Appearance["cardStyle"];
  onDetails: (date: string) => void; onTracking: (date: string, target: TrackingTarget) => void; children?: ReactNode;
}) {
  const [now, setNow] = useState<string>();
  const { date } = entry.event;
  useCivilMinute(at => setNow(timeNow(at)), active && date === today);
  const moment = now && activityMoment(entry, today, now);
  const tracking = (now || date !== today) ? todayTracking(preferences, date, today, now ?? "00:00") : undefined;
  const departure = preferences.notifications?.departure, official = entry.official;
  const departureTime = date === today && departure?.enabled && official &&
    (official.kind === "hospital" || official.kind === "senac") ? departure[official.kind] : undefined;
  const state = !tracking || tracking.s.waived ? "other" : tracking.s.complete ? "complete" :
    tracking.j.entry && !tracking.j.exit ? "running" : !tracking.j.entry && !tracking.j.exit ? "planned" : "other";
  const hasProof = tracking && (tracking.j.attachment ||
    Object.values(preferences.tracking?.receipts ?? {}).some(receipt => receipt.date === date && receipt.linked));
  const missingMark = tracking?.s.waived ? "—" : "Pendente";
  const punchNow = tracking?.target === "quick";
  // While the journey runs, the exit is still ahead: show the scheduled time instead of a missing record.
  const counting = tracking?.remaining !== undefined && !!tracking.j.entry && !!now;
  const review = date === today && now ? reviewPrompt(preferences, today, now) : undefined;
  return <div className="routine-day">
    <Hero entry={entry} style={style} moment={moment ? moment.label : undefined} departure={departureTime && now && now <= departureTime ? departureTime : undefined}
      onDetails={() => onDetails(date)} />
    {tracking && <section className="routine-punch" aria-label="Ponto pessoal" data-state={state} data-warning={tracking.problems.length ? true : undefined}>
      <div className="routine-punch-header">
        <Icon name="punch" size={18} className="routine-punch-icon" />
        <div><h2>Ponto pessoal</h2><strong>{state === "planned" && !tracking.j.occurrence && !tracking.s.problems.length ? "Jornada prevista" : state === "running" && date === today && !tracking.j.occurrence && tracking.punch.state !== "closed" ? "Jornada em andamento" : tracking.label}{tracking.j.checked && " · Dados conferidos"}</strong></div>
        <Button variant="text" onClick={event => { event.currentTarget.focus({ preventScroll: true }); onTracking(date, punchNow ? "journey" : tracking.target); }}>{punchNow ? "Consultar jornada" : tracking.action} <Icon name="right" size={15} /></Button>
      </div>
      <dl className="routine-punch-facts">
        <div><dt>{state === "planned" ? "Entrada prevista" : "Entrada registrada"}</dt><dd>{state === "planned" ? tracking.j.shift.start : tracking.j.entry?.time ?? missingMark}</dd></div>
        {tracking.s.total !== undefined && <div><dt>Duração</dt><dd>{shortDuration(tracking.s.total)}</dd></div>}
        <div><dt>{state === "planned" || counting ? "Saída prevista" : "Saída registrada"}</dt><dd data-planned={counting || undefined} data-missing={(!counting && !tracking.j.exit && state === "running") || undefined}>{state === "planned" || counting ? tracking.j.shift.end : tracking.j.exit?.time ?? missingMark}</dd></div>
      </dl>
      {counting && <JourneyMeter entry={tracking.j.entry!.time} end={tracking.j.shift.end} now={now} />}
      {punchNow ? <div className="quick-punch">
        <Button aria-haspopup="dialog" onClick={event => { event.currentTarget.focus({ preventScroll: true }); onTracking(date, "quick"); }}>{tracking.action}</Button>
        <small>Disponível até {tracking.punch.until}</small>
      </div> : tracking.punch.state === "waiting" ? <p className="muted">Registro rápido de {tracking.punch.side === "entry" ? "entrada" : "saída"} a partir das {tracking.punch.from}.</p> :
        tracking.punch.state === "closed" && <p className="muted">Janela de registro rápido encerrada.</p>}
      {hasProof && <Button variant="text" onClick={event => {
        event.currentTarget.focus({ preventScroll: true }); onTracking(date, "proofs");
      }}><Icon name="archive" size={16} /> Ver comprovante associado</Button>}
      {!!tracking.problems.length && <p className="routine-punch-warning"><Icon name="alert" size={16} />{tracking.problems.join(" · ")}</p>}
    </section>}
    {review && <section className="routine-review" aria-labelledby="routine-review-title">
      <div>
        <h2 id="routine-review-title">Conferência semanal</h2>
        <p>{review.isToday ? "Hoje foi seu último dia de prática desta semana." :
          "Sua última prática da semana foi " + formatDate(review.last, { weekday: "long" }) + "."}{" "}
          {review.open ? "Confira os comprovantes e complete " + (review.open === 1 ? "1 jornada pendente." : review.open + " jornadas pendentes.") :
            review.view.conflicts.length ? "Há divergências para revisar." : "Os horários estão completos: falta confirmar."}</p>
      </div>
      <Button variant="secondary" onClick={event => { event.currentTarget.focus({ preventScroll: true }); onTracking(today, "week"); }}>Conferir semana</Button>
    </section>}
    {children}
  </div>;
}

function Milestone({ icon, name, value, onOpen }: { icon: "flag" | "dates" | "gift"; name: string; value: string; onOpen: () => void }) {
  return <button type="button" className="routine-milestone" onClick={e => { e.currentTarget.focus(); onOpen(); }}>
    <Icon name={icon} size={18} /><span><strong>{name}</strong><small>{value}</small></span><Icon name="right" size={15} />
  </button>;
}
