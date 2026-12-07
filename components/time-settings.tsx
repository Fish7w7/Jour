import { DisclosureTitle } from "./disclosure-title";
import { useState } from "react";
import { DateSwitch } from "./sheets";
import {
  emptyTracker,
  reminderNames,
  shiftSchema,
  type TimeConfig,
  type Shift,
  type Tracker,
  type WriteTracker,
} from "../lib/time-model";
import { locate, stripLocations } from "../lib/time-tracking";
import { prepareOCR } from "../lib/slip-image";

export function ShiftFields({ value, onChange }: { value: Shift; onChange: (v: Shift) => void }) {
  return (
    <div className="form-columns">
      {(["start", "end", "early", "late"] as const).map((k, i) => (
        <label key={k}>
          {
            [
              "Entrada prevista",
              "Saída prevista",
              "Tolerância na entrada (min)",
              "Tolerância na saída (min)",
            ][i]
          }
          <input
            required
            type={i < 2 ? "time" : "number"}
            min={i < 2 ? undefined : 0}
            max={i < 2 ? undefined : 120}
            value={value[k]}
            onChange={(e) => onChange({ ...value, [k]: i < 2 ? e.target.value : Number(e.target.value) })}
          />
        </label>
      ))}
    </div>
  );
}
import { brDate,saoPauloToday } from "../lib/dates";
import { schedule } from "../lib/schedule";
export function TimeSettings({ t, write, pending, beforeDisable }: { beforeDisable:()=>boolean; t: Tracker; write: WriteTracker; pending: boolean }) {
  const [c, set] = useState<TimeConfig>(t.config),
    [date, setDate] = useState(""),
    [ex, setEx] = useState(c.shift),
    [msg, message] = useState("");
  const today = saoPauloToday();
  const [startMode, setStartMode] = useState(
    t.config.startDate === schedule.contract.start
      ? "contract"
      : t.config.startDate && t.config.startDate !== today
        ? "custom"
        : "today",
  );
  const patch = (value: Partial<TimeConfig>) => {
    set({ ...c, ...value });
    message("");
  };
  function toggle(
    k: "enabled" | "today" | "calendar" | "geo" | "saveGeo" | "exact" | "images" | "grayscale",
    label: string,
  ) {
    return (
      <DateSwitch
        name={k}
        icon={k === "geo" ? "flag" : "today"}
        checked={c[k]}
        onChange={(v) => patch({ [k]: v })}
      >
        {label}
      </DateSwitch>
    );
  }
  return (
    <form
      className="form-stack time-settings"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!c.enabled && !beforeDisable()) return;
        if (!shiftSchema.safeParse(c.shift).success)
          return message("A saída prevista deve ocorrer depois da entrada.");
        if (
          await write((t) => ({
            ...t,
            config: { ...c, startDate: c.startDate ?? (c.enabled ? today : undefined), confirmStart: false },
          }))
        )
          message("Preferências de ponto salvas.");
      }}
    >
      <p>
        Acompanhe seu ponto pessoal no Hospital. Continue usando o relógio oficial do empregador. Registre
        rapidamente, informe um horário ou revise um comprovante.
      </p>
      <div className="date-option-card">
        {toggle("enabled", "Ativar Controle de Ponto Pessoal")}
        {toggle("today", "Mostrar cartão em Hoje")}
        {toggle("calendar", "Mostrar ponto no calendário")}
      </div>
      {c.enabled && (
        <section className="track-start">
          <h3>Início do acompanhamento</h3>
          {c.confirmStart && <p>Seu histórico foi preservado. Confira a data inicial dos indicadores.</p>}
          <label>
            Contar jornadas
            <select
              value={startMode}
              onChange={(e) => {
                const v = e.target.value;
                setStartMode(v);
                patch({
                  startDate:
                    v === "contract"
                      ? schedule.contract.start
                      : v === "today"
                        ? today
                        : (c.startDate ?? today),
                });
              }}
            >
              <option value="today">A partir de hoje</option>
              <option value="contract">Desde o início do contrato</option>
              <option value="custom">Escolher data</option>
            </select>
          </label>
          {startMode === "custom" && (
            <label>
              Data inicial
              <input
                type="date"
                required
                value={c.startDate ?? today}
                onChange={(e) => patch({ startDate: e.target.value })}
              />
            </label>
          )}
          <small>
            Pendências e índices a partir de {brDate(c.startDate ?? today)}. Registros anteriores continuam no histórico.
          </small>
        </section>
      )}
      <details open>
        <DisclosureTitle>Jornada prevista</DisclosureTitle>
        <ShiftFields value={c.shift} onChange={(shift) => patch({ shift })} />
        <p>Os registros guardam a previsão e a tolerância vigentes no momento da criação.</p>
      </details>
      <details>
        <DisclosureTitle>Exceções por data</DisclosureTitle>
        <label>
          Data da exceção
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setEx(c.exceptions[e.target.value] ?? c.shift);
            }}
          />
        </label>
        <ShiftFields value={ex} onChange={setEx} />
        <button
          type="button"
          className="secondary-button"
          disabled={!date || !shiftSchema.safeParse(ex).success}
          onClick={() => patch({ exceptions: { ...c.exceptions, [date]: ex } })}
        >
          Adicionar exceção
        </button>
        {Object.entries(c.exceptions).map(([d, s]) => (
          <button
            className="text-button"
            type="button"
            key={d}
            onClick={() => {
              const exceptions = { ...c.exceptions };
              delete exceptions[d];
              patch({ exceptions });
            }}
          >
            {brDate(d)} · {s.start}–{s.end} · Remover
          </button>
        ))}
      </details>
      <details>
        <DisclosureTitle>Lembretes de ponto</DisclosureTitle>
        <p>
          Ative Web Push em Notificações. O serviço recebe horários previstos, opções de aviso, datas de
          conferência e quais avisos suprimir. Após sincronização, a desativação remove o plano de ponto.
          Offline, o plano anterior pode continuar ativo.
        </p>
        <div className="date-option-card">
          {(Object.keys(reminderNames) as (keyof typeof reminderNames)[]).map((k) => (
            <DateSwitch
              key={k}
              name={k}
              icon="bell"
              checked={c.rules.flags.includes(k)}
              onChange={(on) =>
                patch({
                  rules: {
                    ...c.rules,
                    flags: on ? [...c.rules.flags, k] : c.rules.flags.filter((x) => x !== k),
                  },
                })
              }
            >
              {reminderNames[k]}
            </DateSwitch>
          ))}
        </div>
        <label>
          Antecedência (min)
          <input
            type="number"
            min="1"
            max="120"
            value={c.rules.before}
            onChange={(e) => patch({ rules: { ...c.rules, before: +e.target.value } })}
          />
        </label>
        <label>
          Horário de conferência
          <input
            type="time"
            required
            value={c.rules.review}
            onChange={(e) => patch({ rules: { ...c.rules, review: e.target.value } })}
          />
        </label>
      </details>
      <details>
        <DisclosureTitle>Assistência por localização</DisclosureTitle>
        <p>
          A consulta ocorre ao tocar em verificar, com o Jour aberto. O iPhone bloqueado ou o PWA fechado não
          monitora aproximações. Os lembretes por horário funcionam independentemente do GPS.
        </p>
        <div className="date-option-card">
          {toggle("geo", "Ativar assistência")}
          {toggle("saveGeo", "Associar proximidade ao registro rápido")}
          {toggle("exact", "Incluir coordenadas exatas no registro")}
        </div>
        <button
          className="secondary-button"
          type="button"
          onClick={async () => {
            try {
              const { coords } = await locate();
              patch({ workplace: { lat: coords.latitude, lon: coords.longitude } });
              message("Local obtido. Salve para confirmar.");
            } catch (e) {
              message((e as Error).message);
            }
          }}
        >
          Usar localização atual como local de trabalho
        </button>
        <div className="form-columns">
          {(["lat", "lon"] as const).map((k) => (
            <label key={k}>
              {k === "lat" ? "Latitude" : "Longitude"}
              <input
                type="number"
                step="any"
                min={k === "lat" ? -90 : -180}
                max={k === "lat" ? 90 : 180}
                value={c.workplace?.[k] ?? ""}
                onChange={(e) =>
                  patch({ workplace: { lat: 0, lon: 0, ...c.workplace, [k]: Number(e.target.value) } })
                }
              />
            </label>
          ))}
        </div>
        <label>
          Raio de proximidade (m)
          <input
            type="number"
            min="10"
            max="10000"
            required
            value={c.radius}
            onChange={(e) => patch({ radius: +e.target.value })}
          />
        </label>
        <button
          type="button"
          className="text-button danger"
          onClick={async () => {
            if (
              confirm("Remover o local de trabalho e a localização de todos os registros?") &&
              (await write(stripLocations))
            ) {
              set(stripLocations(t).config);
              message("Localizações removidas.");
            }
          }}
        >
          Apagar informações de localização
        </button>
      </details>
      <details>
        <DisclosureTitle>Comprovantes e armazenamento</DisclosureTitle>
        <div className="date-option-card">
          {toggle("images", "Incluir fotos ao exportar backup")}
          {toggle("grayscale", "Preparar imagens em escala de cinza")}
        </div>
        <p>As imagens originais ficam neste navegador. Guarde também um backup com fotos.</p>
        <button
          className="secondary-button"
          type="button"
          onClick={async () => {
            message("Preparando leitor…");
            try {
              await prepareOCR();
              message("Recursos do leitor disponíveis offline.");
            } catch {
              message("Conecte-se para preparar o leitor.");
            }
          }}
        >
          Preparar OCR offline
        </button>
        <button
          type="button"
          className="text-button"
          onClick={async () =>
            message(
              (await navigator.storage?.persist?.().catch(() => false))
                ? "Armazenamento persistente concedido."
                : "Armazenamento persistente indisponível.",
            )
          }
        >
          Solicitar armazenamento persistente
        </button>
      </details>
      <button disabled={pending} className="primary-button">
        Salvar ajustes de ponto
      </button>
      <button
        type="button"
        className="text-button danger"
        onClick={async () => {
          if (
            confirm("Apagar todos os registros, fotos, conferências e ajustes de ponto deste dispositivo?") &&
            beforeDisable() && (await write(() => structuredClone(emptyTracker)))
          ) {
            set(emptyTracker.config);
            message("Dados de ponto apagados.");
          }
        }}
      >
        Apagar dados de ponto
      </button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
