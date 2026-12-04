import type { Preferences } from "./schedule.ts";
import {
  clock,
  duration,
  issues,
  journey,
  minutes,
  practical,
  practiceDates,
  receiptsByDate,
  punctual,
  status,
} from "./time-tracking.ts";
import { occurrences } from "./time-model.ts";
const ratio = (n: number, total: number) =>
  total ? Math.round((n / total) * 100) + "% (" + n + "/" + total + ")" : "— (0/0)";
export function timeStatistics(p: Preferences, start: string, end: string, today: string, now: string) {
  const proofsByDay = receiptsByDate(p.tracking?.receipts ?? {});
  const dates = [
    ...new Set([...practiceDates(p), ...Object.keys(p.tracking?.days ?? {}), ...proofsByDay.keys()]),
  ]
    .sort()
    .filter((d) => d >= start && d <= end);
  const rows = dates.map((d) => {
    const j = journey(d, p),
      s = status(d, j, today, now, p.tracking?.config.startDate);
    return {
      d,
      j,
      s,
      work: practical(d, p.overrides),
      problems: issues(d, p, today, now, proofsByDay.get(d) ?? []),
      proof: proofsByDay.get(d) ?? [],
    };
  });
  const work = rows.filter((r) => r.work),
    past = work.filter(
      (r) =>
        (!p.tracking?.config.startDate || r.d >= p.tracking.config.startDate) &&
        (r.d < today ||
          (r.d === today && (minutes(now) > minutes(r.j.shift.end) + r.j.shift.late || r.s.complete))),
    );
  const complete = past.filter((r) => r.s.complete),
    eligible = past.filter((r) => !r.s.waived),
    regular = eligible.filter(
      (r) =>
        r.s.complete &&
        punctual("entry", r.j.entry, r.j) === "Dentro da tolerância" &&
        punctual("exit", r.j.exit, r.j) === "Dentro da tolerância",
    );
  const hours = (list: typeof rows) =>
    duration(list.reduce((n, r) => n + minutes(r.j.shift.end) - minutes(r.j.shift.start), 0));
  const covered = past
    .flatMap((r) => [
      r.j.entry && r.proof.some((x) => x.linked && x.side === "entry"),
      r.j.exit && r.proof.some((x) => x.linked && x.side === "exit"),
    ])
    .filter((x) => x !== undefined);
  const stats: [string, string | number][] = [
    ["Práticas previstas", work.length],
    ["Práticas decorridas", past.length],
    ["Jornadas completas", complete.length],
    ["Jornadas incompletas", past.filter((r) => !r.s.complete && (r.j.entry || r.j.exit)).length],
    ["Dias sem registro", past.filter((r) => !r.j.entry && !r.j.exit).length],
    ["Horas previstas no período", hours(work)],
    ["Horas previstas nas jornadas decorridas", hours(past)],
    ["Tempo registrado", duration(complete.reduce((n, r) => n + r.s.total!, 0))],
    ["Completude · completas / decorridas", ratio(complete.length, past.length)],
    [
      "Regularidade · completas na tolerância / decorridas não dispensadas",
      ratio(regular.length, eligible.length),
    ],
    [
      "Cobertura · registros com comprovante / registros",
      ratio(covered.filter(Boolean).length, covered.length),
    ],
  ];
  for (const side of ["entry", "exit"] as const) {
    const recorded = past.filter((r) => r.j[side]),
      n = recorded.length;
    for (const label of [
      "Dentro da tolerância",
      side === "entry" ? "Entrada antecipada" : "Saída antecipada",
      side === "entry" ? "Entrada atrasada" : "Saída tardia",
    ]) {
      stats.push([
        (side === "entry" ? "Entrada" : "Saída") + " · " + label,
        ratio(recorded.filter((r) => punctual(side, r.j[side], r.j) === label).length, n),
      ]);
    }
    stats.push([
      side === "entry" ? "Média de entrada" : "Média de saída",
      n ? clock(Math.round(recorded.reduce((sum, r) => sum + minutes(r.j[side]!.time), 0) / n)) : "—",
    ]);
  }
  for (const o of occurrences.slice(0, 3)) stats.push([o, past.filter((r) => r.j.occurrence === o).length]);
  const proofs = work.flatMap((r) => r.proof);
  stats.push([
    "Comprovantes conferidos / arquivados",
    ratio(proofs.filter((r) => r.checked).length, proofs.length),
  ]);
  return { rows, stats, past };
}
