import type { CalendarItem } from "../lib/calendar";
import { Icon } from "./icon";

const kindIcons = { hospital: "hospital", senac: "book", holiday: "sparkles", personal: "dates" } as const;
const personalIcons = { appointment: "calendar", reminder: "bell", note: "edit" } as const;

export function RoutineRow({ item, simultaneous, notes, onOpen }: {
  item: CalendarItem; simultaneous?: boolean; notes?: boolean; onOpen: (item: CalendarItem) => void;
}) {
  const icon = item.source === "birthday" ? "gift" : item.personalType ? personalIcons[item.personalType] : kindIcons[item.category];
  // Two short lines keep every start time in the same narrow column, leaving the width to the title.
  const [first, second] = item.startTime ? [item.startTime, item.endTime] : item.personalType === "note" ? ["Sem", "horário"] : ["Dia", "inteiro"];
  return <button type="button" className="routine-row" aria-haspopup="dialog" data-category={item.category} onClick={event => {
    event.currentTarget.focus({ preventScroll: true }); onOpen(item);
  }}>
    <span className="routine-slot" data-timed={item.startTime ? true : undefined}>
      <span>{first}</span>{second && <span>{item.startTime && <span className="sr-only">até </span>}{second}</span>}
    </span>
    <span className="routine-row-copy">
      <strong>{item.title}</strong>
      <small className="routine-row-kind"><Icon name={icon} size={14} />{item.label}{simultaneous && " · Simultâneo"}</small>
      {notes && item.notes && <small className="cal-note-excerpt">{item.notes}</small>}
    </span>
    <Icon name="right" className="routine-row-arrow" size={15} />
  </button>;
}
