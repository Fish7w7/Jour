import { minutes } from "../lib/time-tracking";
import { shortDuration } from "../lib/today";

/** Countdown from the recorded entry to the scheduled exit. Nothing is left to count after it. */
export function JourneyMeter({ entry, end, now }: { entry: string; end: string; now: string }) {
  const left = minutes(end) - minutes(now);
  if (left <= 0) return null;
  const total = Math.max(1, minutes(end) - minutes(entry));
  const elapsed = Math.max(0, minutes(now) - minutes(entry));
  return <div className="shift-meter">
    <progress aria-label="Tempo decorrido até a saída prevista" value={Math.min(elapsed, total)} max={total} />
    <div className="shift-meter-line">
      <span>{left === 1 ? "Falta" : "Faltam"} <strong>{shortDuration(left)}</strong> para sair</span>
      <small>{shortDuration(elapsed)} decorridos</small>
    </div>
  </div>;
}
