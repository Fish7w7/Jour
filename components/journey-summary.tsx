import type { ReactNode } from "react";
import { sides, type Journey, type Receipt } from "../lib/time-model";
import { punctual } from "../lib/time-tracking";
import type { ScheduleKind } from "../lib/schedule";
import { kinds } from "../lib/schedule";
import { Icon } from "./icon";

export function JourneySummary({ day, kind, title, plan, label, tone, receipts, showRecords, expected, waived, children }: {
  day: Journey; kind: ScheduleKind; title: string; plan: string; label: string;
  tone: "complete" | "warning" | "info"; receipts: Receipt[]; showRecords: boolean;
  /** Show the scheduled time under a side that has no record. */
  expected?: boolean;
  /** Absence or dismissal was reported: an empty day has nothing pending. */
  waived?: boolean;
  children?: ReactNode;
}) {
  const nothingDue = waived && !day.entry && !day.exit;
  return <section className="time-card time-shift" data-tone={tone} data-kind={kind}>
    <header className="time-shift-intro">
      <div className="shift-context">
        <span className="time-kicker"><Icon name={kinds[kind].icon} size={17} />{kinds[kind].label}</span>
        <h2>{title}</h2>
      </div>
      <div className="shift-state"><Icon name={tone === "complete" ? "complete" : tone === "warning" ? "alert" : "today"} size={16} />{label}</div>
      {plan && <p className="shift-plan">{plan}</p>}
    </header>
    {showRecords && nothingDue && <p className="shift-waived">Não há entrada nem saída pendente nesta data.</p>}
    {showRecords && !nothingDue && <div className="time-pair">
      {(["entry", "exit"] as const).map(side => {
        const mark = day[side];
        const linked = receipts.filter(receipt => receipt.linked && receipt.side === side);
        const classification = mark && punctual(side, mark, day);
        return <div key={side} data-missing={!mark}>
          <span>{sides[side]}</span><strong>{mark?.time ?? "Sem registro"}</strong>
          {mark ? <small><Icon name={classification === "Dentro da tolerância" ? "check" : "flag"} size={14} />{classification}</small>
            : expected && <small>Previsto {side === "entry" ? day.shift.start : day.shift.end}</small>}
          {mark?.checked && <small>Registro conferido</small>}
          {!!linked.length && <small>{linked.length === 1 ? "Comprovante associado" : linked.length + " comprovantes associados"}</small>}
        </div>;
      })}
    </div>}
    {children}
  </section>;
}
