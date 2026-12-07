import type { Journey } from "../lib/time-model";
import { Icon } from "./icon";

type Event = Journey["history"][number];

function eventGroups(history: Event[]) {
  const groups: Event[][] = [];
  for (const event of history) {
    const previous = groups.at(-1);
    const mark = previous?.length === 1 && /^(Entrada|Saída) · /.test(previous[0].action);
    const proof = /^(Comprovante associado|Diferença aceita|Diferença corrigida) · /.test(event.action);
    const elapsed = previous ? Date.parse(event.at) - Date.parse(previous[0].at) : Infinity;
    if (previous && mark && proof && elapsed >= 0 && elapsed <= 1000) previous.push(event);
    else groups.push([event]);
  }
  return groups;
}

export function JourneyHistory({ history }: { history: Event[] }) {
  if (!history.length) return <p>Nenhuma alteração registrada.</p>;
  return (
    <ol className="journey-timeline">
      {eventGroups(history).map((group, index) => (
        <li key={index}>
          <Icon name={/^(Entrada|Saída)/.test(group[0].action) ? "punch" : "archive"} size={16} />
          <div>
            {group.map((event, i) => {
              const mark = /^(Entrada|Saída) · (.+) · (Manual|Rápido|Comprovante)$/.exec(event.action);
              return (
                <div key={i} className="timeline-event">
                  <b>{mark ? mark[1] + " · " + mark[2] : event.action}</b>
                  {mark && <small>Origem · {mark[3]}</small>}
                  {event.reason && <p>{event.reason}</p>}
                  <small>
                    Alterado no Jour ·{" "}
                    <time dateTime={event.at}>{new Date(event.at).toLocaleString("pt-BR")}</time>
                  </small>
                </div>
              );
            })}
          </div>
        </li>
      ))}
    </ol>
  );
}
