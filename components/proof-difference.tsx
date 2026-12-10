import { sides, type Journey, type Receipt } from "../lib/time-model";
import { divergences } from "../lib/journey-display";
import { Icon } from "./icon";
import { Button } from "./ui";

// Shows both sides of a mismatch and where each one came from. It never changes a record.
export function ProofDifferences({ receipts, day, onOpen }: {
  receipts: Receipt[]; day: Journey; onOpen: (id: string) => void;
}) {
  return <>{divergences(receipts, day).map(({ id, side, mark, time, gap, markStatus, timeStatus }) =>
    <section key={id} className="proof-difference" aria-label={"Horários divergentes na " + sides[side].toLowerCase()}>
      <h3><Icon name="alert" size={16} />Horários divergentes · {sides[side]}</h3>
      <dl>
        <div>
          <dt>Seu registro{mark ? " · " + mark.source : ""}</dt>
          <dd><strong>{mark?.time ?? "—"}</strong><small>{markStatus ?? "Sem registro"}</small></dd>
        </div>
        <div>
          <dt>Comprovante</dt>
          <dd><strong>{time}</strong><small>{timeStatus}</small></dd>
        </div>
      </dl>
      <p>{gap === undefined ? "A jornada não tem registro de " + sides[side].toLowerCase() + "." : "Diferença de " + gap + " min."} Nada muda até você conferir.</p>
      <Button variant="secondary" onClick={() => onOpen(id)}>Conferir comprovante</Button>
    </section>)}</>;
}
