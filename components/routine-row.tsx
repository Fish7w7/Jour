import type { CalendarItem } from "../lib/calendar";
import { routineHours } from "../lib/today";
import { Icon } from "./icon";

const kindIcons = { hospital: "hospital", senac: "book", holiday: "sparkles", personal: "dates" } as const;
const personalIcons = { appointment: "calendar", reminder: "bell", note: "edit" } as const;

export function RoutineRow({ item, simultaneous, notes, onOpen }: {
  item: CalendarItem; simultaneous?: boolean; notes?: boolean; onOpen: (item: CalendarItem) => void;
}) {
  const icon = item.source === "birthday" ? "gift" : item.personalType ? personalIcons[item.personalType] : kindIcons[item.category];
  return <button type="button" className="routine-row" aria-haspopup="dialog" data-category={item.category} onClick={event => {
    event.currentTarget.focus({ preventScroll: true }); onOpen(item);
  }}>
    <span className="routine-slot"><Icon name={icon} size={17} /><span>{routineHours(item)}</span></span>
    <span className="routine-row-copy">
      <strong>{item.title}</strong><small>{item.label}{simultaneous && " · Simultâneo"}</small>
      {notes && item.notes && <small className="cal-note-excerpt">{item.notes}</small>}
    </span>
    <Icon name="right" className="routine-row-arrow" size={15} />
  </button>;
}
