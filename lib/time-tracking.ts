import { agendaDay, schedule, scheduleByDate, type Preferences } from "./schedule.ts";
import { monday, week } from "./dates.ts";
import {
  emptyTracker,
  sides,
  type Receipt,
  type Journey,
  type Mark,
  type Side,
  type Tracker,
  type Geo,
} from "./time-model.ts";
export const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export const clock = (n: number) =>
  [Math.floor(n / 60), Math.floor(n % 60)].map((v) => String(v).padStart(2, "0")).join(":");
export const duration = (n: number) => Math.floor(n / 60) + "h" + String(n % 60).padStart(2, "0") + "min";
const zone = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const timeNow = (now = new Date()) => zone.format(now);
export function practical(date: string, overrides: Preferences["overrides"]) {
  return scheduleByDate.has(date) && agendaDay(date, overrides).event.kind === "hospital";
}
export function planned(date: string, p: Preferences) {
  const t = p.tracking ?? emptyTracker;
  const override = p.overrides[date];
  return (
    t.config.exceptions[date] ??
    (override?.kind === "hospital" && override.startTime && override.endTime
      ? { ...t.config.shift, start: override.startTime, end: override.endTime }
      : t.config.shift)
  );
}
export function journey(date: string, p: Preferences): Journey {
  const official = agendaDay(date, p.overrides).event;
  return (
    p.tracking?.days[date] ?? {
      shift: planned(date, p),
      title: official.title,
      officialStart: official.startTime,
      officialEnd: official.endTime,
      history: [],
    }
  );
}
export function punctual(side: Side, m: Mark | undefined, j: Journey) {
  if (!m) return "Não avaliável";
  const delta = minutes(m.time) - minutes(side === "entry" ? j.shift.start : j.shift.end);
  if (Math.abs(delta) <= (side === "entry" ? j.shift.early : j.shift.late)) return "Dentro da tolerância";
  if (side === "entry") return delta < 0 ? "Entrada antecipada" : "Entrada atrasada";
  return delta < 0 ? "Saída antecipada" : "Saída tardia";
}
export function status(date: string, j: Journey, today: string, now: string, startDate?: string) {
  const a = j.entry?.time,
    b = j.exit?.time;
  const due = (at: string, tolerance: number) =>
    (!startDate || date >= startDate || !!a || !!b) &&
    (date < today || (date === today && minutes(now) > minutes(at) + tolerance));
  const waived = ["Falta informada", "Falta justificada", "Dispensa informada"].includes(j.occurrence ?? "");
  const problems: string[] = [];
  if (!waived && !a && due(j.shift.start, j.shift.early)) problems.push("Entrada pendente");
  if (!waived && !b && due(j.shift.end, j.shift.late)) problems.push("Saída pendente");
  if (a && b && b <= a) problems.push("Sequência inconsistente");
  if (waived && (a || b)) problems.push("Conferir ocorrência e horários");
  const complete = !!a && !!b && b > a;
  const label = complete
    ? "Completo"
    : a && b
      ? "Inconsistente"
      : a || b
        ? problems.length
          ? "Incompleto"
          : a
            ? "Entrada registrada"
            : "Saída registrada"
        : waived
          ? "Sem registro"
          : problems.length
            ? "Sem registro"
            : "Aguardando";
  return { label, complete, problems, waived, total: complete ? minutes(b!) - minutes(a!) : undefined };
}
export function elapsedPractice(date: string, day: Journey, today: string, now: string, startDate?: string) {
  return (!startDate || date >= startDate) && (date < today || (date === today &&
    (minutes(now) > minutes(day.shift.end) + day.shift.late || status(date, day, today, now).complete)));
}

export function changeDay(t: Tracker, date: string, j: Journey, action: string, reason = "") {
  const reviews = { ...t.reviews };
  delete reviews[monday(date)];
  return {
    ...t,
    reviews,
    days: {
      ...t.days,
      [date]: {
        ...j,
        checked: undefined,
        history: [...j.history, { at: new Date().toISOString(), action, reason }],
      },
    },
  };
}
export function record(
  t: Tracker,
  p: Preferences,
  date: string,
  side: Side,
  value: Mark,
  expected: string | undefined,
  reason = "",
) {
  if (!t.config.enabled || !practical(date, p.overrides)) throw Error("Registro dispensado nesta data.");
  const j = journey(date, { ...p, tracking: t });
  if (j[side]?.time !== expected) throw Error("O registro mudou. Reabra a jornada antes de corrigir.");
  if (expected && expected !== value.time && !reason.trim()) throw Error("Informe o motivo da correção.");
  if (j[side]?.time === value.time) return t;
  const receipts = { ...t.receipts };
  for (const r of Object.values(receipts)) {
    if (r.linked && r.date === date && r.side === side && r.resolution)
      receipts[r.id] = { ...r, resolution: undefined, checked: false };
  }
  return changeDay(
    { ...t, receipts },
    date,
    { ...j, [side]: value },
    sides[side] + " · " + (expected ? expected + " → " : "") + value.time + " · " + value.source,
    reason,
  );
}
export function practiceDates(p: Preferences) {
  return schedule.days.filter((d) => practical(d.date, p.overrides)).map((d) => d.date);
}
export function lastPractice(date: string, p: Preferences) {
  return week(date)
    .filter((d) => practical(d, p.overrides))
    .at(-1);
}
export function discrepancy(r: Receipt, j: Journey) {
  if (!r.linked || !r.side || !r.time) return "";
  const personal = j[r.side]?.time;
  if (r.resolution && r.resolution.personal === personal && r.resolution.proof === r.time)
    return r.resolution.choice === "accepted" ? "Diferença aceita" : "Diferença corrigida";
  return personal !== r.time ? "Horários divergentes" : "";
}
export function receiptsByDate(receipts: Record<string, Receipt>) {
  const grouped = new Map<string, Receipt[]>();
  for (const receipt of Object.values(receipts)) {
    const group = grouped.get(receipt.date);
    if (group) group.push(receipt);
    else grouped.set(receipt.date, [receipt]);
  }
  return grouped;
}
export function issues(
  date: string,
  p: Preferences,
  today: string,
  now: string,
  receipts = Object.values(p.tracking?.receipts ?? {}).filter((r) => r.date === date),
) {
  const t = p.tracking ?? emptyTracker,
    j = journey(date, p);
  if (date > today) return [];
  const active = practical(date, p.overrides);
  const tracked = !t.config.startDate || date >= t.config.startDate;
  const problems =
    active && (tracked || !!t.days[date]?.entry || !!t.days[date]?.exit)
      ? status(date, j, today, now).problems
      : [];
  const event = agendaDay(date, p.overrides).event;
  if (
    t.days[date] &&
    (!active ||
      j.title !== event.title ||
      j.officialStart !== event.startTime ||
      j.officialEnd !== event.endTime)
  )
    problems.push("Programação alterada");
  if (!active) return problems;
  const serials = new Set<string>(),
    times = new Set<string>(),
    hashes = new Set<string>();
  for (const r of receipts) {
    if (!r.checked && (hashes.has(r.hash) || (r.nsr && serials.has(r.nsr)) || (r.time && times.has(r.time))))
      problems.push("Possível duplicidade");
    hashes.add(r.hash);
    if (r.nsr) serials.add(r.nsr);
    if (r.time) times.add(r.time);
    if (!r.linked && j.attachment !== r.id) problems.push("Comprovante sem associação");
    else if (discrepancy(r, j) === "Horários divergentes") problems.push("Horários divergentes");
    if (!r.checked) problems.push("Comprovante a conferir");
  }
  return [...new Set(problems)];
}
export function proximity(
  work: { lat: number; lon: number },
  position: GeolocationCoordinates,
  radius: number,
) {
  const rad = Math.PI / 180,
    lat = position.latitude,
    lon = position.longitude;
  const h =
    Math.sin(((lat - work.lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(work.lat * rad) * Math.sin(((lon - work.lon) * rad) / 2) ** 2;
  const distance = Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))));
  const accuracy = position.accuracy;
  const state =
    accuracy > radius
      ? "Localização imprecisa"
      : distance + accuracy <= radius
        ? "Dentro da área"
        : distance - accuracy <= radius * 2
          ? "Próximo ao local"
          : "Fora da área";
  return { distance, accuracy, state, coords: { lat, lon } };
}
export function locate(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Error("Localização indisponível."));
    navigator.geolocation.getCurrentPosition(
      resolve,
      (e) => reject(Error(e.code === 1 ? "Permissão não concedida." : "Localização indisponível.")),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  });
}
export function stripLocations(t: Tracker): Tracker {
  const clean = (m?: Mark) => m && { ...m, location: undefined as Geo | undefined };
  return {
    ...t,
    config: { ...t.config, workplace: undefined, geo: false, exact: false, saveGeo: false },
    days: Object.fromEntries(
      Object.entries(t.days).map(([d, j]) => [d, { ...j, entry: clean(j.entry), exit: clean(j.exit) }]),
    ),
  };
}
