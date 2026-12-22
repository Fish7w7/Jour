import { useState } from "react";
import { punchStep } from "../lib/punch-notice";
import type { Preferences } from "../lib/schedule";
import { sides, type Side } from "../lib/time-model";
import { duration, journey, status, timeNow } from "../lib/time-tracking";
import { useCivilMinute } from "./civil-clock";
import { JourneyMeter } from "./journey-meter";
import { Sheet } from "./sheets";
import { Button, Feedback } from "./ui";

export function PunchSheet({ preferences, today, pending, error, onRecord, onManual, onClose }: {
  preferences: Preferences; today: string; pending: boolean; error: string;
  onRecord: (side: Side, instant: Date) => Promise<boolean>;
  /** Absent when leaving this panel would disturb what is open behind it. */
  onManual?: (side: Side) => void; onClose: () => void;
}) {
  const [now, setNow] = useState(timeNow);
  const [recorded, setRecorded] = useState<Side>();
  useCivilMinute(at => setNow(timeNow(at)));
  const day = journey(today, preferences);
  const step = punchStep(preferences, today, now);
  const side = step.side && sides[step.side].toLowerCase();
  const total = status(today, day, today, now, preferences.tracking?.config.startDate).total;
  // Right after a tap the panel only confirms, so a second tap cannot reach another punch.
  const confirmed = recorded && day[recorded];
  const state = confirmed ? "recorded" : step.state;

  async function punch() {
    if (!step.side) return;
    const instant = new Date();
    // The panel may have been in the background: the record always uses the time of the tap.
    setNow(timeNow(instant));
    if (await onRecord(step.side, instant)) setRecorded(step.side);
  }

  return <Sheet title="Ponto pessoal" onClose={onClose}>
    <div className="punch-panel" data-state={state}>
      <div role="status" className="punch-panel-status">
        {confirmed ? <><span>{sides[recorded]} registrada às</span><strong>{confirmed.time}</strong></> :
          state === "open" ? <><span>Agora são</span><strong>{now}</strong></> :
          state === "running" ? <><span>Entrada registrada às</span><strong>{day.entry?.time}</strong></> :
          state === "waiting" ? <><span>Entrada prevista às</span><strong>{day.shift.start}</strong></> :
          state === "missed" ? <><span>{sides[step.side!]} sem registro</span><strong>{step.side === "entry" ? day.shift.start : day.shift.end}</strong></> :
          state === "done" ? <span>Entrada às {day.entry?.time} e saída às {day.exit?.time}.</span> :
          <span>Não há ponto para registrar hoje.</span>}
      </div>
      {day.entry && !day.exit && state !== "open" && state !== "missed" && <JourneyMeter entry={day.entry.time} end={day.shift.end} now={now} />}
      {day.exit && total !== undefined && <p className="punch-panel-total"><strong>{duration(total)}</strong> registrados hoje</p>}
      {/* The missed state already explains a tap that came too late. */}
      <Feedback tone="error">{state === "missed" ? null : error}</Feedback>
      {state === "open" && <>
        <Button className="punch-panel-action" disabled={pending} onClick={punch}>Registrar {side}</Button>
        <p className="muted">Previsto às {step.side === "entry" ? day.shift.start : day.shift.end}. Disponível até {step.until}.</p>
      </>}
      {(state === "running" || state === "waiting") && <p className="muted">Registro rápido de {side} a partir das {step.from}.</p>}
      {state === "missed" && <>
        <p className="muted">O registro rápido já encerrou. {onManual ? "Informe o horário que você bateu." : "Use o registro manual na aba Ponto."}</p>
        {onManual && <Button onClick={() => onManual(step.side!)}>Registrar {side} manualmente</Button>}
      </>}
      {state !== "open" && state !== "missed" && <Button variant="secondary" onClick={onClose}>Concluir</Button>}
      {(state === "open" || confirmed) && <small className="muted">O registro no Jour é pessoal. Bata também o ponto oficial.</small>}
    </div>
  </Sheet>;
}
