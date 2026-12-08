import type { ReactNode } from "react";
import { sides, type Journey, type Receipt } from "../lib/time-model";
import { punctual } from "../lib/time-tracking";
import type { ScheduleKind } from "../lib/schedule";
import { kinds } from "../lib/schedule";
import { Icon } from "./icon";

export function JourneySummary({ day, kind, title, plan, label, tone, receipts, showRecords, children }: {
  day: Journey; kind: ScheduleKind; title: string; plan: string; label: string;
  tone: "complete" | "warning" | "info"; receipts: Receipt[]; showRecords: boolean; children?: ReactNode;
}) {
  return <section className="time-card time-shift" data-tone={tone} data-kind={kind}>
    <header className="time-shift-intro">
      <span className="time-kicker"><Icon name={kinds[kind].icon} size={17} />{kinds[kind].label}</span>
      <h2>{title}</h2>
      <div className="shift-state"><Icon name={tone === "complete" ? "complete" : tone === "warning" ? "alert" : "today"} size={16} />{label}</div>
      <p className="shift-plan">{plan}</p>
    </header>
    {showRecords && <div className="time-pair">
      {(["entry", "exit"] as const).map(side => {
        const mark = day[side];
        const linked = receipts.filter(receipt => receipt.linked && receipt.side === side);
        const classification = mark && punctual(side, mark, day);
        return <div key={side} data-missing={!mark}>
          <span>{sides[side]}</span><strong>{mark?.time ?? "—"}</strong>
          <small>{mark ? <><Icon name={classification === "Dentro da tolerância" ? "check" : "flag"} size={14} />{classification}</> : "Sem registro"}</small>
          {mark?.checked && <small>Registro conferido</small>}
          {!!linked.length && <small>{linked.length === 1 ? "Comprovante associado" : linked.length + " comprovantes associados"}</small>}
        </div>;
      })}
    </div>}
    {children}
  </section>;
}
