import { useEffect, useRef, useState } from "react";
import { Icon } from "./icon";
import { Sheet } from "./sheets";
import type { Worker } from "tesseract.js";
import { isCivilDate, monday, saoPauloToday } from "../lib/dates";
import { parseSlip, duplicates, suggestSide, fingerprint } from "../lib/receipts";
import { imageDefaults, openOCR, processedImage } from "../lib/slip-image";
import { readPhoto } from "../lib/storage";
import { archive, download, photoName } from "../lib/time-files";
import { discrepancy, changeDay, journey, practical, punctual, record, minutes } from "../lib/time-tracking";
import { emptyTracker, sides, type Side, type WriteTracker, type Receipt } from "../lib/time-model";
import type { Preferences } from "../lib/schedule";

function Photo({ blob, alt, zoom = false }: { blob?: Blob; alt: string; zoom?: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url ? (
    <>
      <img className="slip-photo" src={url} alt={alt} />
      {zoom && (
        <a className="time-photo-zoom" href={url} target="_blank" rel="noopener noreferrer">
          Ampliar fotografia
        </a>
      )}
    </>
  ) : null;
}
function StoredPhoto({ r }: { r: Receipt }) {
  const [blob, setBlob] = useState<Blob>();
  useEffect(() => {
    let live = true;
    setBlob(undefined);
    if (r.photo)
      void readPhoto(r.id)
        .then((v) => {
          if (live) setBlob(v);
        })
        .catch(() => {
          if (live) setBlob(undefined);
        });
    return () => {
      live = false;
    };
  }, [r.id, r.hash, r.photo]);
  return (
    <>
      <Photo blob={blob} zoom alt="Comprovante original" />
      {blob ? (
        <button className="text-button" onClick={() => download(blob, photoName(r))}>
          Exportar imagem
        </button>
      ) : (
        <p>Fotografia indisponível neste dispositivo.</p>
      )}
    </>
  );
}
const mimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export function Scanner({ p, write, today }: { p: Preferences; write: WriteTracker; today: string }) {
  const [queue, setQueue] = useState<File[]>([]),
    [index, setIndex] = useState(0),
    file = queue[index];
  const [opts, setOpts] = useState({ ...imageDefaults, gray: p.tracking?.config.grayscale ?? true });
  const [preview, setPreview] = useState<Blob>(),
    [original, setOriginal] = useState(false),
    [hash, setHash] = useState("");
  const [date, setDate] = useState(""),
    [time, setTime] = useState(""),
    [nsr, setNsr] = useState(""),
    [side, setSide] = useState<Side | "">("");
  const [recognized, setRecognized] = useState<{ date?: string; time?: string; confidence?:number }>({});
  const [personalTime, setPersonalTime] = useState("");
  const [decision, setDecision] = useState("archive"),
    [reason, setReason] = useState(""),
    [dup, setDup] = useState(""),
    [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [percent, setPercent] = useState(0);
  const worker = useRef<Worker | undefined>(undefined),
    generation = useRef(0),
    saveLock = useRef(false);
  const [review, setReview] = useState(false),
    [stage, setStage] = useState("Preparando leitor"),
    [batch, setBatch] = useState<
      Record<number, { processed?: boolean; reviewed?: boolean; duplicate?: boolean; failed?: boolean }>
    >({});
  const counts = Object.values(batch),
    cropStart = useRef<{ x: number; y: number } | null>(null);
  function cancel() {
    generation.current++;
    void worker.current?.terminate();
    worker.current = undefined;
    setBusy(false);
  }
  useEffect(
    () => () => {
      generation.current++;
      void worker.current?.terminate();
    },
    [],
  );
  useEffect(() => {
    let live = true;
    setPreview(undefined);
    if (file)
      void processedImage(file, opts)
        .then((blob) => {
          if (live) setPreview(blob);
        })
        .catch(() => {
          if (live) setMsg("Imagem ilegível. Tente outra fotografia ou ajuste o recorte.");
        });
    return () => {
      live = false;
    };
  }, [file, opts]);
  useEffect(() => {
    setReview(false);
    setDate("");
    setTime("");
    setSide("");
    setNsr("");
    setReason("");
    setDup("");
    setDecision("archive");
    setRecognized({});
    setPersonalTime("");
    setHash("");
    setOpts({ ...imageDefaults, gray: p.tracking?.config.grayscale ?? true });
    let live = true;
    if (file)
      void fingerprint(file).then((h) => {
        if (live) setHash(h);
      });
    return () => {
      live = false;
    };
  }, [file, p.tracking?.config.grayscale]);
  function load(files: FileList | null) {
    setOriginal(false);
    if (!files?.length) return;
    const list = Array.from(files);
    if (
      list.some((f) => !mimeTypes.includes(f.type as (typeof mimeTypes)[number]) || f.size > 20 * 1024 * 1024)
    ) {
      setMsg("Use JPEG, PNG ou WebP de até 20 MB por arquivo.");
      return;
    }
    cancel();
    setBatch({});
    setQueue(list);
    setIndex(0);
    setMsg("");
  }
  const t = p.tracking ?? emptyTracker,
    active = isCivilDate(date) && practical(date, p.overrides),
    j = journey(date, p);
  const matches = duplicates(Object.values(t.receipts), hash, date, time, nsr),
    existing = side ? j[side] : undefined;
  async function recognize() {
    if (!preview || busy) return;
    const token = ++generation.current;
    setBusy(true);
    setPercent(0);
    setMsg("");
    try {
      const w =
        worker.current ??
        (await openOCR((n, status) => {
          setPercent(n);
          setStage(
            status === "recognizing text"
              ? "Lendo caracteres"
              : status === "loading language traineddata"
                ? "Carregando idioma"
                : "Preparando leitor",
          );
        }));
      if (token !== generation.current) {
        await w.terminate();
        return;
      }
      worker.current = w;
      const result = await w.recognize(preview);
      if (token !== generation.current) return;
      let fields = parseSlip(result.data.text);
      if (!fields.date || !fields.time) {
        await w.setParameters({ tessedit_char_whitelist: "0123456789:/.- " });
        try {
          const numeric = await w.recognize(preview, { rotateAuto: true }),
            fallback = parseSlip(numeric.data.text);
          fields = { ...fields, date: fields.date || fallback.date, time: fields.time || fallback.time };
        } finally {
          if (token === generation.current) await w.setParameters({ tessedit_char_whitelist: "" });
        }
      }
      if (token !== generation.current) return;
      setReview(true);
      setBatch((prev) => ({
        ...prev,
        [index]: {
          ...prev[index],
          processed: true,
          failed: !fields.date || !fields.time,
          duplicate:
            duplicates(Object.values(t.receipts), hash, fields.date, fields.time, fields.nsr).length > 0,
        },
      }));
      setRecognized({ date: fields.date || undefined, time: fields.time || undefined,confidence:Number.isFinite(result.data.confidence)?result.data.confidence:undefined });
      setDate(fields.date);
      setTime(fields.time);
      setNsr(fields.nsr);
      const suggested = fields.date ? suggestSide(fields.time, journey(fields.date, p)) : "";
      setSide(suggested);
      setDecision(
        fields.date && practical(fields.date, p.overrides) && suggested && !journey(fields.date, p)[suggested]
          ? "use"
          : "archive",
      );
      setMsg(
        fields.date && fields.time
          ? "Leitura concluída. Confira a foto e confirme os campos."
          : "Leitura parcial. Ajuste o recorte ou preencha os campos legíveis.",
      );
    } catch {
      if (token === generation.current) {
        setReview(true);
        setBatch((prev) => ({ ...prev, [index]: { ...prev[index], processed: true, failed: true } }));
      }
      if (token === generation.current)
        setMsg("OCR indisponível. Tente novamente ou revise os campos manualmente.");
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  function advance() {
    if (index + 1 < queue.length) {
      setIndex(index + 1);
      return;
    }
    cancel();
    setQueue([]);
    setIndex(0);
  }
  async function save() {
    if (saveLock.current || !file) return;
    if (
      !isCivilDate(date) ||
      !hash ||
      (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
      (nsr && !/^\d{1,20}$/.test(nsr))
    )
      return setMsg("Confira data, horário e NSR.");
    const chosen = decision === "manual" ? personalTime : time;
    const writesMark = decision === "use" || decision === "manual";
    const replace = matches.find((r) => r.id === dup);
    if (!replace && writesMark && !/^([01]\d|2[0-3]):[0-5]\d$/.test(chosen))
      return setMsg("Confira o horário pessoal revisado.");
    if (!replace && decision !== "archive" && (!active || !side || !time || date > today))
      return setMsg("Para associar, confirme uma jornada prática já iniciada, o tipo e o horário.");
    if (matches.length && !replace && dup !== "both")
      return setMsg("Escolha como tratar a possível duplicidade.");
    if (
      !replace &&
      (dup === "both" || (writesMark && existing && existing.time !== chosen)) &&
      !reason.trim()
    )
      return setMsg("Informe o motivo antes de confirmar.");
    if (replace && !window.confirm("Substituir a fotografia do comprovante selecionado?")) return;
    if (
      !replace &&
      writesMark &&
      existing &&
      existing.time !== chosen &&
      !confirm("Corrigir o horário pessoal de " + existing.time + " para " + chosen + "?")
    )
      return;
    saveLock.current = true;
    setSaving(true);
    try {
      const id = replace?.id ?? crypto.randomUUID();
      const ok = await write(
        (current) => {
          const actual = duplicates(Object.values(current.receipts), hash, date, time, nsr);
          if (actual.some((r) => !matches.some((m) => m.id === r.id)))
            throw Error("Comprovante semelhante adicionado. Revise a fila.");
          if (replace && current.receipts[id]?.hash !== replace.hash) throw Error("O comprovante mudou.");
          let next = current;
          const link = decision !== "archive" && !!side;
          if (!replace && writesMark && side)
            next = record(
              next,
              p,
              date,
              side,
              { time: chosen, source: decision === "manual" ? "Manual" : "Comprovante" },
              existing?.time,
              reason,
            );
          if (!replace && decision === "keep" && (!side || !next.days[date]?.[side]))
            throw Error("Registro pessoal indisponível.");
          const r: Receipt = replace
            ? {
                ...replace,
                resolution: undefined,
                hash,
                size: file.size,
                mime: file.type as Receipt["mime"],
                photo: true,
                checked: false,
              }
            : {
                id,
                date,
                time: time || undefined,
                resolution:
                  link && existing && existing.time !== time
                    ? {
                        personal: decision === "keep" ? existing.time : chosen,
                        proof: time,
                        choice: decision === "keep" || chosen !== time ? "accepted" : "corrected",
                      }
                    : undefined,
                readDate: recognized.date,
                readTime: recognized.time,
                side: side || undefined,
                nsr: nsr || undefined,
                hash,
                size: file.size,
                mime: file.type as Receipt["mime"],
                photo: true,
                linked: link,
                checked: true,
                reason,
                added: new Date().toISOString(),
              };
          if (!replace && decision === "keep" && side && next.days[date]?.[side]?.time !== existing?.time)
            throw Error("O horário pessoal mudou. Revise novamente.");
          if (r.linked)
            next = changeDay(
              next,
              r.date,
              journey(r.date, { ...p, tracking: next }),
              (replace
                ? "Fotografia substituída · "
                : r.resolution?.choice === "accepted"
                  ? "Diferença aceita · " + r.resolution.personal + " / "
                  : r.resolution?.choice === "corrected"
                    ? "Diferença corrigida · "
                    : "Comprovante associado · ") + (r.time ?? ""),
              reason,
            );
          const reviews = { ...next.reviews };
          delete reviews[monday(r.date)];
          return { ...next, reviews, receipts: { ...next.receipts, [id]: r } };
        },
        { [id]: file },
      );
      if (ok) {
        setBatch((prev) => ({
          ...prev,
          [index]: { ...prev[index], reviewed: true, duplicate: !!matches.length },
        }));
        advance();
        setMsg("Comprovante salvo.");
      }
    } finally {
      setSaving(false);
      saveLock.current = false;
    }
  }
  return (
    <section className="time-card form-stack">
      <ol className="scan-steps">
        {["Captura", "Ajuste", "Leitura", "Revisão"].map((name, i) => (
          <li key={name} aria-current={i === (!file ? 0 : busy ? 2 : review ? 3 : 1) ? "step" : undefined}>
            {name}
          </li>
        ))}
      </ol>
      {!file && (
        <>
          <h2>Adicionar comprovantes</h2>
          <p>Leitura no dispositivo. Conecte-se no primeiro uso para preparar o leitor.</p>
        </>
      )}
      {!!counts.length && (
<dl className="batch-metrics">{[["Processados",counts.filter(x=>x.processed).length],["Revisados",counts.filter(x=>x.reviewed).length],["Duplicidades",counts.filter(x=>x.duplicate).length],["Sem leitura completa",counts.filter(x=>x.failed).length],["A confirmar",file?queue.length-index:0]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      )}
      {!file && (
        <>
          <label className="secondary-button">
            <Icon name="scan" /> Fotografar comprovante
            <input
              className="sr-only"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => load(e.target.files)}
            />
          </label>
          <label className="secondary-button">
            <Icon name="archive" /> Importar uma ou várias imagens
            <input
              className="sr-only"
              type="file"
              accept={mimeTypes.join(",")}
              multiple
              onChange={(e) => load(e.target.files)}
            />
          </label>
        </>
      )}
      {file && (
        <>
          <strong>
            Imagem {index + 1} de {queue.length}
          </strong>
          {queue.length > 1 && <progress aria-label="Progresso do lote" value={index} max={queue.length} />}
          <Photo blob={original ? file : preview} alt={original ? "Foto original" : "Prévia do recorte"} />
          <button className="text-button" onClick={() => setOriginal(!original)}>
            {original ? "Ver imagem preparada" : "Ver original"}
          </button>
          <details>
            <summary>Recorte, orientação e contraste</summary>
            <p>Arraste sobre o original para selecionar a área do comprovante.</p>
            <div
              className="crop-original"
              onPointerDown={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                e.currentTarget.setPointerCapture(e.pointerId);
                cropStart.current = {
                  x: ((e.clientX - box.left) / box.width) * 100,
                  y: ((e.clientY - box.top) / box.height) * 100,
                };
              }}
              onPointerUp={(e) => {
                const a = cropStart.current;
                if (!a) return;
                cropStart.current = null;
                const b = e.currentTarget.getBoundingClientRect(),
                  x = Math.max(0, Math.min(100, ((e.clientX - b.left) * 100) / b.width)),
                  y = Math.max(0, Math.min(100, ((e.clientY - b.top) * 100) / b.height));
                if (Math.abs(x - a.x) > 3 && Math.abs(y - a.y) > 3)
                  setOpts({
                    ...opts,
                    left: Math.round(Math.min(x, a.x)),
                    right: Math.round(Math.max(x, a.x)),
                    top: Math.round(Math.min(y, a.y)),
                    bottom: Math.round(Math.max(y, a.y)),
                  });
              }}
            >
              <Photo blob={file} alt="Original para recorte" />
              <i
                style={{
                  left: opts.left + "%",
                  top: opts.top + "%",
                  width: opts.right - opts.left + "%",
                  height: opts.bottom - opts.top + "%",
                }}
              />
            </div>
            <fieldset disabled={busy} className="form-stack">
              <button
                className="secondary-button"
                onClick={() => setOpts({ ...opts, rotation: (opts.rotation + 90) % 360 })}
              >
                Girar 90°
              </button>
              {(
                [
                  ["left", "Margem esquerda", 0, 95],
                  ["right", "Margem direita", 5, 100],
                  ["top", "Margem superior", 0, 95],
                  ["bottom", "Margem inferior", 5, 100],
                  ["brightness", "Brilho", 50, 180],
                  ["contrast", "Contraste", 60, 220],
                ] as const
              ).map(([key, label, min, max]) => (
                <label key={key}>
                  {label} · {opts[key]}%
                  <input
                    type="range"
                    min={min}
                    max={max}
                    value={opts[key]}
                    onChange={(e) => setOpts({ ...opts, [key]: +e.target.value })}
                  />
                </label>
              ))}
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={opts.gray}
                  onChange={(e) => setOpts({ ...opts, gray: e.target.checked })}
                />
                Escala de cinza
              </label>
            </fieldset>
          </details>
          {busy ? (
            <button className="secondary-button" onClick={cancel}>
              Cancelar OCR · {stage} · {percent}%
            </button>
          ) : (
            <button className="secondary-button" disabled={!preview} onClick={recognize}>
              Reconhecer texto
            </button>
          )}
          {!review && !busy && (
            <button className="text-button" onClick={() => setReview(true)}>
              Preencher manualmente
            </button>
          )}
          <fieldset hidden={!review || busy} className="form-stack" disabled={busy || saving}>
            <legend>Revisão do comprovante</legend>{recognized.confidence!==undefined&&<small>Confiança geral da leitura inicial · {Math.round(recognized.confidence)}%</small>}
            <small>
              {[
                ["Data", date, recognized.date],
                ["Hora", time, recognized.time],
              ]
                .map(
                  ([label, v, read]) =>
                    label +
                    " " +
                    (!v ? "não identificada" : v === read ? "reconhecida" : "informada manualmente"),
                )
                .join(" · ")}
              {side
                ? " · " +
                  (side === suggestSide(recognized.time ?? "", j) ? "tipo sugerido" : "tipo escolhido")
                : ""}
            </small>
            <div className="form-columns">
              <label>
                Data lida
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label>
                Horário lido
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </label>
            </div>

            <label>
              Tipo
              <select value={side} onChange={(e) => setSide(e.target.value as Side | "")}>
                <option value="">Escolher</option>
                <option value="entry">Entrada</option>
                <option value="exit">Saída</option>
              </select>
            </label>
            {date && (
              <p>
                {active
                  ? j.title + " · " + j.shift.start + "–" + j.shift.end
                  : "Sem atividade prática. Disponível para arquivo."}{" "}
                {active && time && side && punctual(side, { time, source: "Comprovante" }, j)}
              </p>
            )}
            {existing && time && (
              <div className="comparison">
                <div>
                  <small>Registro pessoal</small>
                  <b>{existing.time}</b>
                  <small>{punctual(side as Side, existing, j)}</small>
                </div>
                <div>
                  <small>Comprovante</small>
                  <b>{time}</b>
                  <small>{punctual(side as Side, { time, source: "Comprovante" }, j)}</small>
                </div>
                <strong>Diferença de {Math.abs(minutes(time) - minutes(existing.time))} min</strong>
              </div>
            )}
            <label>
              Ao confirmar
              <select value={decision} onChange={(e) => setDecision(e.target.value)}>
                <option value="archive">Apenas arquivar</option>
                {active && <option value="use">Utilizar horário revisado</option>}
                {active && <option value="manual">Revisar horário pessoal manualmente</option>}
                {existing && <option value="keep">Manter horário pessoal e associar</option>}
              </select>
            </label>
            {decision === "manual" && (
              <label>
                Horário pessoal revisado
                <input type="time" value={personalTime} onChange={(e) => setPersonalTime(e.target.value)} />
              </label>
            )}
            <details><summary>Identificação do comprovante</summary>            <label>
              NSR (opcional)
              <input
                inputMode="numeric"
                maxLength={20}
                value={nsr}
                onChange={(e) => setNsr(e.target.value)}
              />
            </label></details>
            {!!matches.length && (
              <div>
                <h3>Possível duplicidade</h3>
                {matches.map((r) => (
                  <details key={r.id}>
                    <summary>
                      {r.date} · {r.time} · Ver anterior
                    </summary>
                    <StoredPhoto r={r} />
                  </details>
                ))}
                <select
                  aria-label="Resolver duplicidade"
                  value={dup}
                  onChange={(e) => setDup(e.target.value)}
                >
                  <option value="">Escolher</option>
                  <option value="both">Manter ambos com justificativa</option>
                  {matches.map((r) => (
                    <option key={r.id} value={r.id}>
                      Substituir foto de {r.date} {r.time}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <label>
              Motivo ou observação
              <input maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <button className="primary-button" onClick={save}>
              Confirmar e salvar
            </button>
            <button className="text-button" onClick={advance}>
              Pular imagem
            </button>
          </fieldset>
          <button
            disabled={saving}
            className="text-button"
            onClick={() => {
              cancel();
              setQueue([]);
              setIndex(0);
            }}
          >
            Cancelar importação
          </button>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}

function ReceiptActions({ r, p, write }: { r: Receipt; p: Preferences; write: WriteTracker }) {
  const [side, setSide] = useState<Side | "">(r.side ?? ""),
    [decision, setDecision] = useState("keep"),
    [reason, setReason] = useState(""),
    [message, setMessage] = useState("");
  const j = journey(r.date, p),
    mark = side ? j[side] : undefined;
  return (
    <div className="form-stack">
      <label className="secondary-button">
        Substituir fotografia
        <input
          type="file"
          accept={mimeTypes.join(",")}
          className="sr-only"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (!mimeTypes.includes(file.type as Receipt["mime"]) || file.size > 20 * 1024 * 1024)
              return setMessage("Escolha uma imagem JPEG, PNG ou WebP de até 20 MB.");
            if (!confirm("Substituir a fotografia deste comprovante?")) return;
            try {
              const hash = await fingerprint(file);
              if (
                await write(
                  (t) => {
                    if (t.receipts[r.id]?.hash !== r.hash)
                      throw Error("O comprovante mudou. Abra-o novamente.");
                    const reviews = { ...t.reviews };
                    delete reviews[monday(r.date)];
                    return {
                      ...t,
                      reviews,
                      receipts: {
                        ...t.receipts,
                        [r.id]: {
                          ...t.receipts[r.id],
                          hash,
                          mime: file.type as Receipt["mime"],
                          size: file.size,
                          photo: true,
                          checked: false,
                        },
                      },
                    };
                  },
                  { [r.id]: file },
                )
              )
                setMessage("Fotografia substituída.");
            } catch {
              setMessage("Não foi possível ler a imagem.");
            }
          }}
        />
      </label>
      {!r.linked &&
        r.time &&
        j.attachment !== r.id &&
        practical(r.date, p.overrides) &&
        r.date <= saoPauloToday() && (
          <>
            <label>
              Associar à jornada
              <select value={side} onChange={(e) => setSide(e.target.value as Side | "")}>
                <option value="">Escolher registro</option>
                <option value="entry">Entrada</option>
                <option value="exit">Saída</option>
              </select>
            </label>
            {side && (
              <>
                <p>
                  Registro pessoal {mark?.time ?? "—"} · Comprovante {r.time}
                </p>
                {mark && (
                  <label>
                    Horário a utilizar
                    <select value={decision} onChange={(e) => setDecision(e.target.value)}>
                      <option value="keep">Manter horário pessoal</option>
                      <option value="use">Utilizar horário do comprovante</option>
                    </select>
                  </label>
                )}
                {mark && decision === "use" && mark.time !== r.time && (
                  <label>
                    Motivo da correção
                    <input value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
                  </label>
                )}
                <button
                  className="secondary-button"
                  onClick={async () => {
                    if (!confirm("Confirmar associação do comprovante à jornada?")) return;
                    if (
                      await write((t) => {
                        if (t.receipts[r.id]?.linked !== false || t.days[r.date]?.[side]?.time !== mark?.time)
                          throw Error("O registro mudou. Confira a jornada.");
                        let next = t;
                        if (!mark || decision === "use")
                          next = record(
                            t,
                            p,
                            r.date,
                            side,
                            { time: r.time!, source: "Comprovante" },
                            mark?.time,
                            reason,
                          );
                        next = changeDay(
                          next,
                          r.date,
                          next.days[r.date],
                          "Comprovante associado · " + r.time,
                          reason,
                        );
                        return {
                          ...next,
                          receipts: {
                            ...next.receipts,
                            [r.id]: {
                              ...next.receipts[r.id],
                              linked: true,
                              side,
                              checked: true,
                              resolution:
                                mark && mark.time !== r.time
                                  ? {
                                      personal: decision === "keep" ? mark.time : r.time!,
                                      proof: r.time!,
                                      choice: decision === "keep" ? "accepted" : "corrected",
                                    }
                                  : undefined,
                            },
                          },
                        };
                      })
                    )
                      setMessage("Comprovante associado.");
                  }}
                >
                  Confirmar associação
                </button>
              </>
            )}
          </>
        )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
function Thumbnail({ r }: { r: Receipt }) {
  const host = useRef<HTMLSpanElement>(null),
    [blob, setBlob] = useState<Blob>();
  useEffect(() => {
    const node = host.current;
    if (!node || !r.photo) return;
    let live = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      void (async () => {
        const original = await readPhoto(r.id);
        if (!live || !original) return;
        const bitmap = await createImageBitmap(original, { resizeWidth: 160 });
        try {
          if (!live) return;
          const c = document.createElement("canvas");
          c.width = 160;
          c.height = 112;
          const g = c.getContext("2d");
          if (!g) return;
          g.fillStyle = "white";
          g.fillRect(0, 0, 160, 112);
          const k = Math.min(160 / bitmap.width, 112 / bitmap.height);
          g.drawImage(bitmap, (160 - bitmap.width * k) / 2, 0, bitmap.width * k, bitmap.height * k);
          c.toBlob(
            (b) => {
              if (live && b) setBlob(b);
            },
            "image/jpeg",
            0.7,
          );
        } finally {
          bitmap.close();
        }
      })().catch(() => {});
    });
    observer.observe(node);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [r.id, r.hash, r.photo]);
  return (
    <span ref={host} className="proof-thumb">
      {blob ? <Photo blob={blob} alt="Miniatura do comprovante" /> : <Icon name="archive" />}
    </span>
  );
}
export function ReceiptLibrary({
  p,
  write,
  onDay,
  initialDate = "",
}: {
  initialDate?: string;
  p: Preferences;
  write: WriteTracker;
  onDay: (d: string) => void;
}) {
  const [opened, setOpened] = useState(""),
    [grid, setGrid] = useState(true),
    [selected, select] = useState<string[]>([]);
  const all = Object.values(p.tracking?.receipts ?? {}),
    current = p.tracking?.receipts[opened];
  function similar(r: Receipt) {
    return duplicates(all, r.hash, r.date, r.time ?? "", r.nsr ?? "").length > 1;
  }
  const [period, setPeriod] = useState(""),
    [date, setDate] = useState(initialDate),
    [filter, setFilter] = useState(""),
    [error, setError] = useState("");
  const rows = Object.values(p.tracking?.receipts ?? {})
    .filter(
      (r) =>
        r.date.startsWith(period) &&
        (!date || r.date === date) &&
        (!filter ||
          r.side === filter ||
          (filter === "linked" && r.linked) ||
          (filter === "unlinked" && !r.linked) ||
          (filter === "checked" && r.checked) ||
          (filter === "different" && !!discrepancy(r, journey(r.date, p))) ||
          (filter === "duplicates" && similar(r)) ||
          (filter === "pending" &&
            (!r.checked || discrepancy(r, journey(r.date, p)) === "Horários divergentes"))),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <section className="time-card form-stack">
      <div className="proof-modes" role="group" aria-label="Visualização dos comprovantes">
        {["Grade", "Lista"].map((v, i) => (
          <button key={v} aria-pressed={grid === (i === 0)} onClick={() => setGrid(i === 0)}>
            {v}
          </button>
        ))}
      </div>
      <details>
        <summary>Buscar e filtrar</summary>
        <div className="form-columns">
          <label>
            Mês
            <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </label>
          <label>
            Data
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <label>
          Filtrar
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            {Object.entries({
              "": "Todos",
              entry: "Entradas",
              exit: "Saídas",
              linked: "Associados",
              unlinked: "Sem associação",
              checked: "Conferidos",
              pending: "A conferir",
              different: "Com divergências",
              duplicates: "Possíveis duplicidades",
            }).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </details>
      <p>
        {rows.length} {rows.length === 1 ? "comprovante" : "comprovantes"} ·{" "}
        {(rows.reduce((s, r) => s + (r.photo ? r.size : 0), 0) / 1048576).toFixed(2)} MB em imagens
      </p>
      <button
        className="secondary-button"
        disabled={!rows.some((r) => r.photo && (!selected.length || selected.includes(r.id)))}
        onClick={async () => {
          try {
            download(
              await archive(rows.filter((r) => !selected.length || selected.includes(r.id))),
              "jour-comprovantes.zip",
            );
          } catch {
            setError("Não foi possível exportar as fotos deste período.");
          }
        }}
      >
        {selected.length ? "Exportar seleção em ZIP" : "Exportar imagens em ZIP"}
      </button>
      {Array.from(new Set(rows.map((r) => r.date.slice(0, 7)))).map((month) => (
        <section key={month}>
          <h3>
            {new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
              new Date(month + "-01T12:00:00Z"),
            )}
          </h3>
          <div className={grid ? "proof-grid" : "proof-list"}>
            {rows
              .filter((r) => r.date.startsWith(month))
              .map((r) => (
                <article key={r.id}>
                  <button className="proof-open" onClick={() => setOpened(r.id)}>
                    <Thumbnail r={r} />
                    <span>
                      <b>
                        {r.date.slice(8)}/{r.date.slice(5, 7)} · {r.time ?? "—"}
                      </b>
                      <small>
                        {r.side ? sides[r.side] : "Arquivo"} · {r.checked ? "Conferido" : "A conferir"}
                      </small>
                      <small>
                        {discrepancy(r, journey(r.date, p)) || (!r.linked ? "Sem associação" : "")}
                        {similar(r) ? " · Possível duplicidade" : ""}
                      </small>
                    </span>
                  </button>
                  <label className="proof-select">
                    <input
                      type="checkbox"
                      aria-label={"Selecionar comprovante " + r.date + " " + r.time}
                      checked={selected.includes(r.id)}
                      onChange={(e) =>
                        select(e.target.checked ? [...selected, r.id] : selected.filter((id) => id !== r.id))
                      }
                    />
                  </label>
                </article>
              ))}
          </div>
        </section>
      ))}
      {!rows.length && <p>Nenhum comprovante neste filtro.</p>}
      {current &&
        [current].map((r) => (
          <Sheet key={r.id} title="Detalhes do comprovante" onClose={() => setOpened("")}>
            <div className="form-stack">
              <h3>
                {r.date.split("-").reverse().join("/")} · {r.time ?? "Sem horário"}
              </h3>
              <small>
                {r.side ? sides[r.side] : "Arquivo"} · NSR {r.nsr ?? "indisponível"}
              </small>
              <StoredPhoto r={r} />
              <ReceiptActions r={r} p={p} write={write} />
              <p>
                {p.tracking?.days[r.date]?.attachment === r.id
                  ? "Anexo da ocorrência"
                  : r.linked
                    ? "Associado à jornada"
                    : "Sem associação"}{" "}
                · {r.checked ? "Conferido" : "A conferir"}
              </p>
              {((r.readDate && r.readDate !== r.date) || (r.readTime && r.readTime !== r.time)) && (
                <p>
                  Leitura inicial · {r.readDate?.split("-").reverse().join("/")} {r.readTime}
                </p>
              )}
              <p>{r.reason}</p>
              <b>{discrepancy(r, journey(r.date, p))}</b>
              {r.linked &&
                r.side &&
                r.time &&
                discrepancy(r, journey(r.date, p)) === "Horários divergentes" && (
                  <button
                    className="secondary-button"
                    onClick={() =>
                      void write((t) => {
                        const j = t.days[r.date],
                          m = j?.[r.side!];
                        if (!m || m.time !== journey(r.date, p)[r.side!]?.time)
                          throw Error("O registro mudou.");
                        return {
                          ...changeDay(t, r.date, j, "Diferença aceita · " + m.time + " / " + r.time),
                          receipts: {
                            ...t.receipts,
                            [r.id]: {
                              ...r,
                              checked: true,
                              resolution: { choice: "accepted", personal: m.time, proof: r.time! },
                            },
                          },
                        };
                      })
                    }
                  >
                    Aceitar diferença e manter horário pessoal
                  </button>
                )}
              <details>
                <summary>Histórico da jornada</summary>
                {journey(r.date, p).history.map((h, i) => (
                  <p key={i}>
                    {h.action} {h.reason}
                  </p>
                ))}
              </details>
              <button className="text-button" onClick={() => onDay(r.date)}>
                Abrir jornada
              </button>
              <button
                className="text-button"
                onClick={() =>
                  void write((t) => {
                    const reviews = { ...t.reviews };
                    delete reviews[monday(r.date)];
                    return {
                      ...t,
                      reviews,
                      receipts: {
                        ...t.receipts,
                        [r.id]: {
                          ...t.receipts[r.id],
                          checked: !r.checked,
                          resolution: r.checked ? undefined : r.resolution,
                        },
                      },
                    };
                  })
                }
              >
                {r.checked ? "Reabrir conferência" : "Marcar conferido"}
              </button>
              <button
                className="text-button danger"
                onClick={() => {
                  if (
                    confirm(
                      "Excluir este comprovante e a fotografia? Os horários registrados serão preservados.",
                    )
                  )
                    void write((t) => {
                      const receipts = { ...t.receipts },
                        reviews = { ...t.reviews };
                      delete receipts[r.id];
                      delete reviews[monday(r.date)];
                      const days = { ...t.days };
                      if (days[r.date]?.attachment === r.id)
                        days[r.date] = { ...days[r.date], attachment: undefined };
                      return { ...t, days, receipts, reviews };
                    });
                }}
              >
                Excluir comprovante
              </button>
            </div>
          </Sheet>
        ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
