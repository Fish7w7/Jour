import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Worker } from "tesseract.js";
import { brDate, saoPauloToday } from "../lib/dates";
import { dateWarning } from "../lib/receipts";
import { openOCR, type SlipOptions } from "../lib/slip-image";
import { readThermal, uniqueValue, fieldTitles, type Field, type ProofReading } from "../lib/slip-ocr";
import { DisclosureTitle } from "./disclosure-title";

export function useProofReader() {
  const engine = useRef<Worker | undefined>(undefined);
  const opening = useRef<Promise<Worker> | undefined>(undefined);
  const active = useRef<AbortController | undefined>(undefined);
  const mounted = useRef(true);
  // Only the latest automatic reading is kept, so no extra photo or canvas stays in memory.
  const previous = useRef<{ file: Blob; key: string; reading: ProofReading } | undefined>(undefined);
  const [reading, setReading] = useState<ProofReading>(),
    [busy, setBusy] = useState(false),
    [stage, setStage] = useState(""),
    [percent, setPercent] = useState(0);
  function release() {
    const controller = active.current;
    active.current = undefined;
    controller?.abort();
    void engine.current?.terminate();
    engine.current = undefined;
  }
  function cancel() {
    release();
    setBusy(false);
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
    };
  }, []);
  async function run(file: Blob, opts: SlipOptions, automatic = true) {
    if (active.current || !mounted.current) return;
    const key = JSON.stringify(opts);
    if (automatic && previous.current?.file === file && previous.current.key === key) {
      // A fresh object, so the screen reacts exactly as it does to a new reading.
      const again = { ...previous.current.reading, adjustment: { ...previous.current.reading.adjustment } };
      setReading(again);
      return again;
    }
    const controller = new AbortController();
    active.current = controller;
    const check = () => {
      if (controller.signal.aborted) throw new DOMException("Cancelado", "AbortError");
    };
    setBusy(true);
    setPercent(0);
    setStage("Preparando leitor");
    async function recognize() {
      if (!engine.current) {
        opening.current ??= openOCR((n, status) => {
          if (active.current && status === "recognizing text") setPercent(n);
        })
          .then((w) => {
            if (active.current && mounted.current) engine.current = w;
            else void w.terminate();
            return w;
          })
          .finally(() => {
            opening.current = undefined;
          });
        await opening.current;
      }
      check();
      // Calls to a terminated engine never settle. Failing them lets the reading release its canvases.
      const stopped = new Promise<never>((_, reject) =>
        controller.signal.addEventListener("abort", () => reject(new DOMException("Cancelado", "AbortError")), { once: true }),
      );
      stopped.catch(() => {});
      const current = engine.current!;
      const guarded = {
        recognize: (...args: Parameters<Worker["recognize"]>) => Promise.race([current.recognize(...args), stopped]),
        setParameters: (...args: Parameters<Worker["setParameters"]>) => Promise.race([current.setParameters(...args), stopped]),
      } as unknown as Worker;
      return readThermal(guarded, file, opts, automatic, check, (s) => {
        check();
        setStage(s);
        setPercent(0);
      });
    }
    // A terminated Tesseract job may never post a final message. Settle the UI immediately.
    const aborted = new Promise<undefined>((resolve) =>
      controller.signal.addEventListener("abort", () => resolve(undefined), { once: true }),
    );
    try {
      const next = await Promise.race([recognize(), aborted]);
      if (!next || controller.signal.aborted) return;
      if (automatic) previous.current = { file, key, reading: next };
      setReading(next);
      return next;
    } catch (e) {
      if (!controller.signal.aborted) {
        release();
        setBusy(false);
        throw e;
      }
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }
  function clear() {
    previous.current = undefined;
    setReading(undefined);
  }
  return { reading, clear, run, busy, stage, percent, cancel };
}
function Evidence({ image, label }: { image: Blob; label: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const src = URL.createObjectURL(image);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [image]);
  return url ? (
    <a
      className="ocr-excerpt"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={"Ampliar " + label + " em nova aba"}
    >
      <img alt={label} src={url} />
    </a>
  ) : null;
}

type Values = Record<Field, string>;
export function ReadingFields({
  reading,
  values,
  onChange,
  previous,
  typeField,
}: {
  reading?: ProofReading;
  values: Values;
  onChange: (key: Field, value: string) => void;
  previous?: Values;
  typeField?: ReactNode;
}) {
  const fieldId = useId();
  const display = (key: Field, value: string) => (key === "date" && value ? brDate(value) : value);
  function field(key: Field) {
    const records = reading?.values[key] ?? [];
    const choices = [...new Set(records.map((r) => r.value))];
    const value = values[key],
      identified = reading ? uniqueValue(reading, key) : "";
    const state =
      choices.length > 1 && (!value || choices.includes(value))
        ? "Leituras divergentes"
        : value && value !== identified && (!previous || previous[key] !== value)
          ? "Corrigido manualmente"
          : !identified
            ? "Não identificado"
            : reading?.uncertain[key]
              ? "Necessita conferência"
              : "Reconhecido";
    const label =
      key === "date" ? "Data confirmada" : key === "time" ? "Horário confirmado" : "NSR (opcional)";
    return (
      <div className="ocr-field" data-field={key} key={key}>
        <label>
          {label}
          <input
            type={key === "date" ? "date" : key === "time" ? "time" : "text"}
            inputMode={key === "nsr" ? "numeric" : undefined}
            maxLength={key === "nsr" ? 20 : undefined}
            aria-describedby={reading && state !== "Reconhecido" ? `${fieldId}-${key}` : undefined}
            value={value}
            onChange={(e) => onChange(key, e.target.value)}
          />
        </label>
        {key === "date" && reading?.rejectedDate && !value && <small className="ocr-field-status" data-warning role="status">
          A leitura indicou {brDate(reading.rejectedDate)}, uma data impossível. Confira na foto e digite a data.
        </small>}
        {key === "date" && reading?.contradictedDate && !value && <small className="ocr-field-status" data-warning role="status">
          A data não foi confirmada: uma leitura indicou {brDate(reading.contradictedDate)}. Confira na foto e digite a data.
        </small>}
        {reading && state !== "Reconhecido" && <small id={`${fieldId}-${key}`} className="ocr-field-status" data-warning={choices.length > 1 || reading.uncertain[key] || undefined}>{state}</small>}
        {key === "date" && dateWarning(value, saoPauloToday()) && <small className="ocr-field-status" data-warning role="status">{dateWarning(value, saoPauloToday())}</small>}
        {previous && <p>Salvo · {display(key, previous[key]) || "Não informado"}</p>}
        {choices.length > 1 ? (
          <div className="ocr-conflict" role="group" aria-label={`Alternativas de ${fieldTitles[key]}`}>
            {choices.map((v) => (
              <button
                type="button"
                key={v}
                className="ocr-option"
                aria-pressed={v === value}
                onClick={() => onChange(key, v)}
              >
                <strong>{display(key, v)}</strong><span className="sr-only"> · </span><small>{records.find((r) => r.value === v)?.source}</small>
              </button>
            ))}
          </div>
        ) : (
          reading && identified && identified !== value && <p>Leitura · {display(key, identified)}</p>
        )}
      </div>
    );
  }
  // Conflicting date or time readings need the full width.
  const conflict = (["date", "time"] as const).some(
    (key) => new Set(reading?.values[key].map((r) => r.value)).size > 1,
  );
  return (
    <div className="ocr-review">
      {reading?.multiple && (
        <p className="time-notice">
          Mais de um comprovante na imagem. Recorte apenas um documento e repita a leitura.
        </p>
      )}
      <div className="ocr-priority" data-conflict={conflict || undefined}>
        {field("date")}
        {field("time")}
        {typeField && <div className="ocr-field" data-field="type">{typeField}</div>}
        {field("nsr")}
      </div>
      {reading?.inconsistent && !reading.multiple && <p className="ocr-field-status">Leitura incerta. Confira os campos sinalizados com a foto.</p>}
      {reading && (
        <details>
          <DisclosureTitle>Trechos e detalhes da leitura</DisclosureTitle>
          {reading.organization && <p>Empresa ou local sugerido · {reading.organization}</p>}
          {reading.side && <p>Tipo identificado no texto · {reading.side === "entry" ? "Entrada" : "Saída"}</p>}
          {reading.quality.map(q => <p key={q}>{q}</p>)}
          <p>Confiança geral da leitura · {Math.round(reading.confidence)}%</p>
          {(["date", "time", "nsr"] as const).map(k => reading.crops[k] &&
            <Evidence key={k} image={reading.crops[k]!.original} label={fieldTitles[k] + " no original"} />)}
          {(["date", "time", "nsr"] as const).map(
            (k) =>
              reading.crops[k]?.processed && (
                <figure key={k}>
                  <figcaption>{fieldTitles[k]} · trecho processado</figcaption>
                  <Evidence image={reading.crops[k]!.processed!} label={fieldTitles[k] + " processado"} />
                </figure>
              ),
          )}
        </details>
      )}
    </div>
  );
}
