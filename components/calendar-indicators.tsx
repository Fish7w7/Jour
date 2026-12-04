import type { CSSProperties } from "react";
import { categories, type CalendarPreferences, type Category, type Indicator } from "../lib/calendar-preferences";

const defaultColors: Record<Category, string> = { hospital: "--jour-blue", senac: "--purple", holiday: "--amber", personal: "--sage" };
export function calendarColors(colors: CalendarPreferences["colors"]): CSSProperties {
  return Object.fromEntries(categories.map(category => {
    const choice = colors[category];
    const token = choice === "original" ? "--jour-blue" : choice ? "--" + choice : defaultColors[category];
    return ["--cal-" + category, "var(" + token + ")"];
  }));
}

export function Indicators({ kinds, style }: { kinds: Category[]; style: Indicator }) {
  const visible = categories.filter(category => kinds.includes(category));
  const extra = kinds.length - visible.length;
  return <span aria-hidden="true" className="cal-marks" data-style={style} data-single={visible.length === 1}>
    <span className="cal-segments">{visible.map(category => <i data-category={category} key={category} />)}</span>
    {extra > 0 && <small>{extra > 99 ? "99+" : "+" + extra}</small>}
  </span>;
}
