import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Worker } from "tesseract.js";
import { brDate } from "../lib/dates";
import { openOCR, type SlipOptions } from "../lib/slip-image";
import { readThermal, uniqueValue, fieldTitles, type Field, type ProofReading } from "../lib/slip-ocr";
import { DisclosureTitle } from "./disclosure-title";

export function useProofReader() {
  const engine = useRef<Worker | undefined>(undefined);
  const opening = useRef<Promise<Worker> | undefined>(undefined);
  const active = useRef<AbortController | undefined>(undefined);
  const mounted = useRef(true);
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
      return readThermal(engine.current!, file, opts, automatic, check, (s) => {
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
  return { reading, clear: () => setReading(undefined), run, busy, stage, percent, cancel };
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
        {reading && state !== "Reconhecido" && <small id={`${fieldId}-${key}`} className="ocr-field-status" data-warning={choices.length > 1 || reading.uncertain[key] || undefined}>{state}</small>}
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
  return (
    <div className="ocr-review">
      {reading?.multiple && (
        <p className="time-notice">
          Mais de um comprovante na imagem. Recorte apenas um documento e repita a leitura.
        </p>
      )}
      <div className="ocr-priority">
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
