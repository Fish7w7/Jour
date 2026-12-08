import { attachPhoto, countLabel, currentImage, formatBytes, photoLabel, removePhotos, retentionFor, storageChoice } from "../lib/receipt-storage";
import { PhotoManager, usePhotoInventory, availableFile } from "./photo-manager";
import { Button, Feedback, Segmented } from "./ui";
import { SettingsConflict } from "../lib/settings-persistence";
import { DisclosureTitle } from "./disclosure-title";
import { JourneyHistory } from "./journey-history";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Icon } from "./icon";
import { Sheet } from "./sheets";
import { ReadingFields, useProofReader } from "./proof-reading";
import { uniqueValue } from "../lib/slip-ocr";
import { brDate, capitalize, isCivilDate, longDate, monday, monthLabel, saoPauloToday } from "../lib/dates";
import { editReceipt, duplicates, suggestSide, fingerprint } from "../lib/receipts";
import { imageDefaults, processedImage } from "../lib/slip-image";
import { readPhoto } from "../lib/storage";
import { archive, download, photoName } from "../lib/time-files";
import { discrepancy, changeDay, journey, practical, punctual, record, minutes } from "../lib/time-tracking";
import { emptyTracker, sides, type Side, type WriteTracker, type Receipt } from "../lib/time-model";
import type { Preferences } from "../lib/schedule";

function Photo({ blob, alt, zoom = false, onError }: { blob?: Blob; alt: string; zoom?: boolean; onError?: () => void }) {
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
  if (!url) return null;
  const image = <img className="slip-photo" src={url} alt={alt} onError={onError} />;
  return zoom ? (
    <a
      className="original-photo"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Ampliar fotografia em nova aba"
    >
      {image}
      <span>
        <Icon name="plus" size={16} />
      </span>
    </a>
  ) : (
    image
  );
}
function StoredPhoto({ r, write, onAvailable }: {
  r: Receipt; write?: WriteTracker; onAvailable?: (available: boolean) => void;
}) {
  const [blob, setBlob] = useState<Blob>(), [loading, setLoading] = useState(r.photo);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const [found, setFound] = useState<{ size: number; mime: string } | null>(null);
  const [confirming, setConfirming] = useState(false), [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(""), [error, setError] = useState("");
  useEffect(() => { if (confirming) confirmationHeading.current?.focus(); }, [confirming]);
  useEffect(() => {
    let live = true;
    setLoading(r.photo); setBlob(undefined); setFound(null); setConfirming(false); onAvailable?.(false);
    if (r.photo) void (async () => {
      const value = await readPhoto(r.id);
      if (!live) return;
      if (value instanceof Blob) {
        setFound({ size: value.size, mime: value.type });
        const image = currentImage(r);
        if (value.size === image.size && value.type === image.mime && await fingerprint(value) === image.hash && live) {
          setBlob(value); onAvailable?.(true);
        }
      }
    })().catch(() => { if (live) setError("Falha ao ler a fotografia neste dispositivo."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [r, onAvailable]);
  async function remove() {
    if (!write || !blob || !confirming || busy) return;
    setBusy(true); setError("");
    try {
      if (await write(t => removePhotos(t, [r], "individual"), {}, { [r.id]: found })) {
        setBlob(undefined); onAvailable?.(false); setConfirming(false); setNotice("Fotografia removida. Dados preservados.");
      } else setError("A fotografia não foi removida. Revise o comprovante e tente novamente.");
    } finally { setBusy(false); }
  }
  return <>
    <div className="proof-storage-state"><Icon name="archive" size={18} />
      <strong>{loading ? "Carregando fotografia…" : photoLabel(r, !!blob)}</strong>{blob && <small>{formatBytes(blob.size)}</small>}</div>
    {blob && <Photo blob={blob} zoom alt={photoLabel(r, true)} onError={() => {
      setBlob(undefined); setConfirming(false); onAvailable?.(false);
      setError("Não foi possível abrir esta fotografia. Você pode anexar uma cópia legível.");
    }} />}
    {r.initiallyDataOnly && <small>Na digitalização inicial, foram salvos apenas os dados.</small>}
    {r.attachedImage && blob && <small>{r.attachedImage.hash === r.hash ? "A imagem anexada corresponde à digitalização original." : "A imagem anexada difere da digitalização original."}</small>}
    {confirming && <section className="storage-confirm"><h4 tabIndex={-1} ref={confirmationHeading}>Remover somente a fotografia?</h4>
      <p>{formatBytes(blob?.size ?? 0)} em imagem serão excluídos deste dispositivo. Data, horário e conferências continuarão salvos. Para consultar a foto ou reler por OCR, será preciso anexar uma cópia.</p>
      {!r.checked && <p>A conferência deste comprovante está pendente.</p>}
      <div className="settings-actions">
        <Button variant="secondary" disabled={busy || !blob} onClick={() => blob && download(blob, photoName(r))}>Exportar fotografia</Button>
        <Button variant="secondary" destructive busyLabel={busy ? "Removendo…" : undefined} onClick={remove}>Confirmar remoção</Button>
        <Button variant="text" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
      </div></section>}
    {!confirming && <div className="proof-tools">
      {blob && <Button variant="text" onClick={() => download(blob, photoName(r))}>Exportar fotografia</Button>}
      {write && !loading && <ReplacePhoto r={r} write={write} setMessage={setNotice} available={!!blob} found={found} />}
      {write && blob && <Button variant="text" destructive onClick={() => setConfirming(true)}>Remover fotografia</Button>}
    </div>}
    <Feedback tone="error">{error}</Feedback><Feedback>{notice}</Feedback>
  </>;
}
const mimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;
type BatchItem = {
  processed?: boolean;
  saved?: string;
  keptPhoto?: boolean;
  duplicate?: boolean;
  failed?: boolean;
  problem?: "leitura" | "gravação";
  ignored?: boolean;
  updated?: string;
};
type ScannerProps = {
  p: Preferences;
  write: WriteTracker;
  today: string;
  scanGuard: React.RefObject<(() => boolean) | null>;
  onFinish: () => void;
  onDay: (d: string) => void;
  onLibrary: (ids?: string[], open?: string) => void;
};
export function Scanner({ p, write, today, scanGuard, onFinish, onDay, onLibrary }: ScannerProps) {
  const [finished, setFinished] = useState(false);
  const [hint, setHint] = useState<{ date: string; side: Side }>();
  const reader = useProofReader();
  const { busy, stage, percent, cancel, reading } = reader;
  const [wasCancelled, setWasCancelled] = useState(false);
  const finishHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (finished) {
      finishHeading.current?.focus({ preventScroll: true });
      document.querySelector("main")?.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [finished]);
  const [queue, setQueue] = useState<(File | undefined)[]>([]),
    [index, setIndex] = useState(0),
    file = finished ? undefined : queue[index];
  const policy = retentionFor(p.tracking?.config ?? emptyTracker.config);
  const [batchChoice, setBatchChoice] = useState("");
  const [individualChoice, setIndividualChoice] = useState("");
  const choice = individualChoice || batchChoice || (policy === "ask" ? "" : policy);
  const initialOptions = useEffectEvent(() => ({
    ...imageDefaults,
    gray: p.tracking?.config.grayscale ?? true,
  }));
  const [opts, setOpts] = useState({ ...imageDefaults, gray: p.tracking?.config.grayscale ?? true });
  const [preview, setPreview] = useState<Blob>(),
    [original, setOriginal] = useState(false),
    [hash, setHash] = useState("");
  const [date, setDate] = useState(""),
    [time, setTime] = useState(""),
    [nsr, setNsr] = useState(""),
    [side, setSide] = useState<Side | "">("");
  const recognized = {
    date: (reading && uniqueValue(reading, "date")) || undefined,
    time: (reading && uniqueValue(reading, "time")) || undefined,
    nsr: (reading && uniqueValue(reading, "nsr")) || undefined,
  };
  const [personalTime, setPersonalTime] = useState("");
  const [decision, setDecision] = useState("archive"),
    [reason, setReason] = useState(""),
    [dup, setDup] = useState(""),
    [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false),
    saveLock = useRef(false);
  const [review, setReview] = useState(false),
    [batch, setBatch] = useState<Record<number, BatchItem>>({});
  const [draftCrop, setDraftCrop] = useState<{ left: number; right: number; top: number; bottom: number }>();
  const boxShown = draftCrop ?? opts;
  const previewJobs = useRef(Promise.resolve());
  const counts = Object.values(batch),
    cropStart = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!file) return;
    const guard = () =>
      !saveLock.current &&
      window.confirm(
        "Descartar a revisão e as imagens restantes? Os comprovantes já salvos continuam na biblioteca.",
      );
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    scanGuard.current = guard;
    window.addEventListener("beforeunload", unload);
    return () => {
      scanGuard.current = null;
      window.removeEventListener("beforeunload", unload);
    };
  }, [file, scanGuard]);
  useEffect(() => {
    let live = true;
    setPreview(undefined);
    const timer = window.setTimeout(() => {
      if (!file || !live) return;
      previewJobs.current = previewJobs.current.then(async () => {
        if (!live) return;
        try {
          const blob = await processedImage(file, opts);
          if (live) setPreview(blob);
        } catch {
          if (live) {
            setMsg("Não foi possível preparar a imagem. Confira as margens ou preencha manualmente.");
            setBatch((prev) => ({ ...prev, [index]: { ...prev[index], failed: true, problem: "leitura" } }));
          }
        }
      });
    }, 80);
    return () => {
      window.clearTimeout(timer);
      live = false;
    };
  }, [file, opts, index]);
  useEffect(() => {
    setIndividualChoice("");
    setReview(false);
    setOriginal(false);
    setDate(hint?.date ?? "");
    setTime("");
    setSide(hint?.side ?? "");
    reader.clear();
    setNsr("");
    setReason("");
    setDup("");
    setDecision("archive");
    setPersonalTime("");
    setHash("");
    setOpts(initialOptions());
    let live = true;
    if (file)
      void fingerprint(file)
        .then((h) => {
          if (live) setHash(h);
        })
        .catch(() => {
          if (live) {
            setMsg("Falha ao identificar a imagem. Tente importá-la novamente.");
            setBatch((prev) => ({ ...prev, [index]: { ...prev[index], failed: true, problem: "leitura" } }));
          }
        });
    return () => {
      live = false;
    };
  }, [file, index, hint]);
  useEffect(() => {
    if (file) document.querySelector("main")?.scrollTo({ top: 0, behavior: "instant" });
  }, [file, index]);
  function load(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    if (
      list.some((f) => !mimeTypes.includes(f.type as (typeof mimeTypes)[number]) || f.size > 20 * 1024 * 1024)
    ) {
      setMsg("Use JPEG, PNG ou WebP de até 20 MB por arquivo.");
      return;
    }
    cancel();
    setWasCancelled(false);
    setBatch({});
    setBatchChoice("");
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
    if (!file || !preview || busy) return;
    setMsg("");
    try {
      const result = await reader.run(file, opts);
      if (!result) return;
      const fields = {
        date: uniqueValue(result, "date"),
        time: uniqueValue(result, "time"),
        nsr: uniqueValue(result, "nsr"),
      };
      setReview(true);
      setBatch((prev) => ({
        ...prev,
        [index]: {
          ...prev[index],
          processed: true,
          failed: false,
          duplicate:
            duplicates(Object.values(t.receipts), hash, fields.date, fields.time, fields.nsr).length > 0,
        },
      }));
      setDate(fields.date);
      setTime(fields.time);
      setNsr(fields.nsr);
      const suggested = fields.date ? suggestSide(fields.time, journey(fields.date, p)) : "";
      setSide(suggested || (hint?.date === fields.date ? hint.side : ""));
      setDecision(
        fields.date && practical(fields.date, p.overrides) && suggested && !journey(fields.date, p)[suggested]
          ? "use"
          : "archive",
      );
      setMsg(
        result.multiple
          ? "Recorte um único documento para continuar."
          : fields.date && fields.time
            ? "Leitura concluída. Confira a foto e confirme os campos."
            : "Leitura parcial. Ajuste o recorte ou preencha os campos legíveis.",
      );
    } catch {
      reader.clear();
      setDate("");
      setTime("");
      setNsr("");
      setSide("");
      setDecision("archive");
      setReview(true);
      setBatch((prev) => ({ ...prev, [index]: { ...prev[index], failed: true, problem: "leitura" } }));
      setMsg("OCR indisponível. Tente novamente ou revise os campos manualmente.");
    }
  }
  function advance(item: BatchItem, stop = false) {
    const next = { ...batch, [index]: { ...batch[index], ...item } };
    const remaining = queue
      .map((_, i) => i)
      .filter((i) => i !== index && !next[i]?.saved && !next[i]?.ignored);
    if (stop) for (const i of remaining) next[i] = { ...next[i], ignored: true };
    setQueue(files => files.map((f, i) => next[i]?.saved || (next[i]?.ignored && !next[i]?.failed) ? undefined : f));
    setBatch(next);
    if (busy || stop || !remaining.length) cancel();
    if (stop) setWasCancelled(true);
    if (!stop && remaining.length) setIndex(remaining[0]);
    else setFinished(true);
  }
  function reset(nextHint?: typeof hint) {
    setHint(nextHint);
    setQueue([]);
    setIndex(0);
    setBatch({});
    setFinished(false);
    setMsg("");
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
    if (!choice) return setMsg("Escolha como armazenar o comprovante.");
    const keepPhoto = choice === "photo";
    const chosen = decision === "manual" ? personalTime : time;
    const writesMark = decision === "use" || decision === "manual";
    const replace = matches.find((r) => r.id === dup);
    if (!replace && writesMark && !/^([01]\d|2[0-3]):[0-5]\d$/.test(chosen))
      return setMsg("Confira o horário pessoal revisado.");
    if (!replace && decision !== "archive" && (!active || !side || !time || date > today))
      return setMsg("Para associar, confirme uma jornada prática já iniciada, o tipo e o horário.");
    if (reading?.multiple) return setMsg("Recorte um único comprovante e repita a leitura antes de salvar.");
    if (reading && new Set(reading.values.time.map((r) => r.value)).size > 1 && !time)
      return setMsg("Confirme o horário da fotografia antes de salvar.");
    if (matches.length && !replace && dup !== "both")
      return setMsg("Escolha como tratar a possível duplicidade.");
    if (
      !replace &&
      (dup === "both" || (writesMark && existing && existing.time !== chosen)) &&
      !reason.trim()
    )
      return setMsg("Informe o motivo antes de confirmar.");
    if (replace && !keepPhoto) return setMsg("Para substituir a fotografia, selecione Dados e fotografia.");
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
          if (replace && JSON.stringify(current.receipts[id]) !== JSON.stringify(replace))
            throw Error("O comprovante mudou.");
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
          if (replace) {
            const attached = attachPhoto(replace, { hash, size: file.size, mime: file.type as Receipt["mime"] });
            return { ...next, receipts: { ...next.receipts, [id]: attached } };
          }
          const r: Receipt = {
                id,
                date,
                time: time || undefined,
                resolution:
                  link && (decision === "keep" ? existing?.time : chosen) !== time
                    ? {
                        personal: decision === "keep" ? existing!.time : chosen,
                        proof: time,
                        choice: decision === "keep" || chosen !== time ? "accepted" : "corrected",
                      }
                    : undefined,
                readDate: recognized.date,
                readTime: recognized.time,
                readNsr: recognized.nsr || undefined,
                side: side || undefined,
                nsr: nsr || undefined,
                hash,
                size: file.size,
                mime: file.type as Receipt["mime"],
                ...storageChoice(keepPhoto),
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
              (r.resolution?.choice === "accepted"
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
        keepPhoto ? { [id]: file } : {},
      );
      if (ok) {
        advance({
          saved: id,
          keptPhoto: keepPhoto,
          failed: false,
          duplicate: !!matches.length,
          updated: !replace && decision !== "archive" ? date : undefined,
        });
        setMsg("Comprovante salvo. Revise a próxima imagem.");
      } else {
        setBatch((prev) => ({ ...prev, [index]: { ...prev[index], failed: true, problem: "gravação" } }));
        setMsg("A gravação falhou. Tente salvar novamente ou pule esta imagem para reprocessá-la.");
      }
    } finally {
      setSaving(false);
      saveLock.current = false;
    }
  }
  if (finished) {
    const retained = counts.filter(item => item.keptPhoto).length;
    const saved = counts.flatMap((item) => (item.saved ? [item.saved] : []));
    const receipt = queue.length === 1 && saved.length ? t.receipts[saved[0]] : undefined;
    const linked = receipt && Object.values(t.receipts).filter((r) => r.linked && r.date === receipt.date);
    const missing = (["entry", "exit"] as const).find((k) => !linked?.some((r) => r.side === k));
    const errors = queue.map((_, i) => i).filter((i) => batch[i]?.failed && !batch[i]?.saved);
    const needsReview = saved.filter((id) => {
      const r = t.receipts[id];
      return r && (!r.linked || !r.checked || discrepancy(r, journey(r.date, p)) === "Horários divergentes");
    });
    const ignored = counts.filter((x) => x.ignored && !x.failed).length;
    const partial = errors.length > 0 || needsReview.length > 0 || (wasCancelled && saved.length > 0);
    const problemCount = counts.filter((x) => x.failed || (x.saved && needsReview.includes(x.saved))).length;
    const title = receipt
      ? "Comprovante salvo!"
      : saved.length
        ? partial
          ? "Importação parcialmente concluída"
          : "Importação concluída"
        : errors.length
          ? "Nenhum comprovante salvo"
          : wasCancelled
            ? "Importação cancelada"
            : "Imagens ignoradas";
    return (
      <section className="time-card completion form-stack">
        <Icon
          name={receipt ? "complete" : partial ? "alert" : saved.length ? "complete" : "archive"}
          size={38}
          className={
            receipt || (saved.length && !partial) ? "success-icon" : partial ? "warning-icon" : "muted"
          }
        />
        <h2 ref={finishHeading} tabIndex={-1}>
          {title}
        </h2>
        {receipt ? (
          <>
            <p>{longDate(receipt.date)} · {photoLabel(receipt, receipt.photo)}</p>
            <strong>
              {receipt.side ? sides[receipt.side] : "Arquivo"} · {receipt.time ?? "Horário não informado"}
            </strong>
            {receipt.side && receipt.time && practical(receipt.date, p.overrides) && (
              <small>
                {punctual(
                  receipt.side,
                  { time: receipt.time, source: "Comprovante" },
                  journey(receipt.date, p),
                )}
              </small>
            )}
            {receipt.linked ? (
              <>
                <dl className="time-facts">
                  {(["entry", "exit"] as const).map((k) => (
                    <div key={k}>
                      <dt>{sides[k]}</dt>
                      <dd>
                        {linked?.some((r) => r.side === k) ? "Comprovante associado" : "Sem comprovante"}
                        <small className="personal-mark">
                          Registro pessoal · {journey(receipt.date, p)[k]?.time ?? "sem horário"}
                        </small>
                      </dd>
                    </div>
                  ))}
                </dl>
                {missing && (
                  <>
                    <p>
                      Você pode adicionar o comprovante de {sides[missing].toLowerCase()} agora ou depois.
                    </p>
                    <button
                      className="primary-button"
                      onClick={() => reset({ date: receipt.date, side: missing })}
                    >
                      Digitalizar {sides[missing].toLowerCase()}
                    </button>
                  </>
                )}
                <button
                  className={missing ? "secondary-button" : "primary-button"}
                  onClick={() => onDay(receipt.date)}
                >
                  {missing ? "Concluir por enquanto" : "Concluir digitalização"}
                </button>
                <button className="text-button" onClick={() => onDay(receipt.date)}>
                  Abrir jornada
                </button>
              </>
            ) : (
              <>
                <p>Arquivado sem associação à jornada.</p>
                <button className="primary-button" onClick={() => onLibrary(undefined, receipt.id)}>
                  Revisar associação
                </button>
                <button className="secondary-button" onClick={() => onLibrary()}>
                  Abrir comprovantes
                </button>
                <button className="text-button" onClick={onFinish}>
                  Concluir
                </button>
              </>
            )}
            <button className="text-button" onClick={() => reset()}>
              Digitalizar outro comprovante
            </button>
          </>
        ) : (
          <>
            <strong className="batch-total">
              {saved.length} de {queue.length} comprovantes salvos · {retained} {retained === 1 ? "fotografia mantida" : "fotografias mantidas"}
            </strong>
            {wasCancelled && <p>Você encerrou a fila. Os itens já salvos estão na biblioteca.</p>}
            {problemCount > 0 && (
              <p>
                {problemCount} {problemCount === 1 ? "item precisa" : "itens precisam"} de atenção.{" "}
                {errors.length
                  ? "Tente novamente os itens com erro."
                  : "Confira as associações na biblioteca."}
              </p>
            )}
            <dl className="time-facts">
              {[
                ["Jornadas atualizadas", new Set(counts.flatMap((x) => (x.updated ? [x.updated] : []))).size],
                ["Imagens ignoradas", ignored],
                ["Possíveis duplicidades", counts.filter((x) => x.duplicate).length],
                ["Falhas de leitura", counts.filter((x) => x.failed && x.problem === "leitura").length],
                ["Falhas de gravação", counts.filter((x) => x.failed && x.problem === "gravação").length],
                ["Aguardando associação ou revisão", needsReview.length],
              ]
                .filter(([, v]) => Number(v) > 0)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            <button className="primary-button" onClick={onFinish}>
              Concluir
            </button>
            {!!saved.length && (
              <button className="secondary-button" onClick={() => onLibrary(saved)}>
                Consultar comprovantes importados
              </button>
            )}
            {!!needsReview.length && (
              <button className="text-button" onClick={() => onLibrary(needsReview, needsReview[0])}>
                Resolver pendências
              </button>
            )}
            {!!errors.length && (
              <button
                className="secondary-button"
                onClick={() => {
                  setBatch((prev) => {
                    const next = { ...prev };
                    for (const i of errors) next[i] = { ...next[i], ignored: false };
                    return next;
                  });
                  setIndex(errors[0]);
                  setFinished(false);
                  setMsg("");
                }}
              >
                Reprocessar imagens com erro
              </button>
            )}
            <button className="text-button" onClick={() => reset()}>
              Importar mais imagens
            </button>
          </>
        )}
      </section>
    );
  }
  return (
    <section className="time-card form-stack scanner-surface">
      <ol className="scan-steps" aria-label="Etapas da digitalização">
        {["Captura", "Ajuste", "Leitura", "Revisão"].map((name, i) => (
          <li key={name} aria-current={i === (!file ? 0 : busy ? 2 : review ? 3 : 1) ? "step" : undefined}>
            {name}
          </li>
        ))}
      </ol>
      {!file && (
        <>
          <h2>Adicionar comprovantes</h2>
          <p>
            Enquadre um comprovante por foto, com o papel plano e luz uniforme. A leitura é feita no
            dispositivo. Prepare o leitor conectado no primeiro uso.
          </p>
        </>
      )}
      {hint && (
        <p>
          Próxima sugestão · {sides[hint.side]} de {longDate(hint.date)}. Confira a data impressa na nova
          foto.
        </p>
      )}
      {file && queue.length > 1 && (
        <p role="status">
          {counts.filter((x) => x.saved).length} salvos de {queue.length} imagens
        </p>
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
              onChange={(e) => { load(e.target.files); e.target.value = ""; }}
            />
          </label>
          <label className="secondary-button">
            <Icon name="archive" /> Importar uma ou várias imagens
            <input
              className="sr-only"
              type="file"
              accept={mimeTypes.join(",")}
              multiple
              onChange={(e) => { load(e.target.files); e.target.value = ""; }}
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
          <Photo
            zoom={original}
            blob={original ? file : preview}
            alt={original ? "Foto original" : "Prévia do recorte"}
          />
          <button className="text-button" onClick={() => setOriginal(!original)}>
            {original ? "Ver imagem preparada" : "Ver original"}
          </button>
          <details>
            <DisclosureTitle>Recorte, orientação e contraste</DisclosureTitle>
            <p>
              Toque em Ver original para ampliar. Arraste sobre o original para selecionar a área do
              comprovante.
            </p>
            <div
              className="crop-original"
              onPointerDown={(e) => {
                if (busy || saving) return;
                const box = e.currentTarget.getBoundingClientRect();
                e.currentTarget.setPointerCapture(e.pointerId);
                cropStart.current = {
                  x: ((e.clientX - box.left) / box.width) * 100,
                  y: ((e.clientY - box.top) / box.height) * 100,
                };
              }}
              onPointerCancel={() => {
                cropStart.current = null;
                setDraftCrop(undefined);
              }}
              onPointerMove={(e) => {
                const a = cropStart.current;
                if (!a) return;
                const b = e.currentTarget.getBoundingClientRect(),
                  x = Math.max(0, Math.min(100, ((e.clientX - b.left) * 100) / b.width)),
                  y = Math.max(0, Math.min(100, ((e.clientY - b.top) * 100) / b.height));
                setDraftCrop({
                  left: Math.min(a.x, x),
                  right: Math.max(a.x, x),
                  top: Math.min(a.y, y),
                  bottom: Math.max(a.y, y),
                });
              }}
              onPointerUp={(e) => {
                setDraftCrop(undefined);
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
                  left: boxShown.left + "%",
                  top: boxShown.top + "%",
                  width: boxShown.right - boxShown.left + "%",
                  height: boxShown.bottom - boxShown.top + "%",
                }}
              />
            </div>
            <fieldset disabled={busy || saving} className="form-stack">
              <button
                className="text-button"
                onClick={() =>
                  setOpts((initial) => ({
                    ...initial,
                    left: 0,
                    right: 100,
                    top: 0,
                    bottom: 100,
                    rotation: 0,
                    tilt: 0,
                  }))
                }
              >
                Restaurar enquadramento
              </button>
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
                  ["tilt", "Ajuste de inclinação", -12, 12],
                  ["brightness", "Brilho", 50, 180],
                  ["contrast", "Contraste", 60, 220],
                ] as const
              ).map(([key, label, min, max]) => (
                <label key={key}>
                  {label} · {opts[key]}
                  {key === "tilt" ? "°" : "%"}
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
            <button className="secondary-button" disabled={!preview || saving} onClick={recognize}>
              Reconhecer texto
            </button>
          )}
          {!review && !busy && (
            <button className="text-button" onClick={() => setReview(true)}>
              Preencher manualmente
            </button>
          )}
          <fieldset hidden={!review || busy} className="form-stack scan-review" disabled={busy || saving}>
            <legend>Revisão do comprovante</legend>
            <ReadingFields
              reading={reading}
              values={{ date, time, nsr }}
              onChange={(k, v) => ({ date: setDate, time: setTime, nsr: setNsr })[k](v)}
            />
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
            {!!matches.length && (
              <div>
                <h3>Possível duplicidade</h3>
                {matches.map((r) => (
                  <details key={r.id}>
                    <DisclosureTitle>
                      {brDate(r.date)} · {r.time} · Ver anterior
                    </DisclosureTitle>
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
                      Substituir foto de {brDate(r.date)} {r.time}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <label>
              Motivo ou observação
              <input maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            {queue.length > 1 && <label>Armazenamento do lote
              <select value={batchChoice || (policy === "ask" ? "" : policy)} onChange={e => { setBatchChoice(e.target.value); setIndividualChoice(""); }}>
                <option value="" disabled>Escolher para o lote</option><option value="photo">Dados e fotografia</option><option value="data">Somente dados</option>
              </select></label>}
            <label>Armazenamento deste comprovante
              <select value={choice} onChange={e => setIndividualChoice(e.target.value)}>
                <option value="" disabled>Escolher antes de salvar</option><option value="photo">Dados e fotografia</option><option value="data">Somente dados</option>
              </select></label>
            {choice === "data" && <p>Após salvar, a fotografia deixará de estar disponível para consulta e releitura por OCR.</p>}
            <button className="primary-button" disabled={!choice} onClick={save}>
              Confirmar e salvar
            </button>
          </fieldset>
          {queue.length > 1 && (
            <button
              className="text-button"
              disabled={saving}
              onClick={() =>
                advance({ ignored: true, duplicate: !!matches.length || batch[index]?.duplicate })
              }
            >
              Pular imagem
            </button>
          )}
          <button
            disabled={saving}
            className="text-button"
            onClick={() => {
              if (!scanGuard.current?.()) return;
              if (queue.length > 1)
                advance({ ignored: true, duplicate: !!matches.length || batch[index]?.duplicate }, true);
              else {
                cancel();
                reset();
              }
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

function ReplacePhoto({ r, write, setMessage, available, found }: {
  r: Receipt; write: WriteTracker; setMessage: (s: string) => void; available: boolean;
  found: { size: number; mime: string } | null;
}) {
  const [file, setFile] = useState<File>(), [busy, setBusy] = useState(false);
  async function attach() {
    if (!file || busy) return;
    setBusy(true);
    try {
      const image = { hash: await fingerprint(file), size: file.size, mime: file.type as Receipt["mime"] };
      const ok = await write(t => {
        if (JSON.stringify(t.receipts[r.id]) !== JSON.stringify(r)) throw new SettingsConflict("O comprovante mudou. Revise antes de anexar.");
        return { ...t, receipts: { ...t.receipts, [r.id]: attachPhoto(r, image) } };
      }, { [r.id]: file }, { [r.id]: found });
      if (ok) { setFile(undefined); setMessage("Fotografia anexada. Para comparar os dados, use a releitura em Editar informações."); }
      else setMessage("A imagem não foi anexada. Revise os dados e tente novamente.");
    } catch { setMessage("Não foi possível ler a imagem."); }
    finally { setBusy(false); }
  }
  return <div><label className="text-button proof-tool"><Icon name="upload" size={18} />
    {available ? "Substituir fotografia" : "Adicionar fotografia"}
    <input className="sr-only" type="file" accept={mimeTypes.join(",")} disabled={busy} onChange={async e => {
      const next = e.target.files?.[0]; e.target.value = ""; if (!next) return;
      if (!mimeTypes.includes(next.type as Receipt["mime"]) || !next.size || next.size > 20 * 1024 * 1024)
        return setMessage("Escolha uma imagem JPEG, PNG ou WebP de até 20 MB.");
      try { await processedImage(next, imageDefaults); setFile(next); } catch { setMessage("Não foi possível abrir esta fotografia."); }
    }} /></label>
    {file && <div className="storage-confirm"><Photo blob={file} alt="Prévia da fotografia escolhida" />
      <p>{brDate(r.date)} · {r.time ?? "Sem horário"} · NSR {r.nsr ?? "não identificado"}. Anexar mantém os dados confirmados.</p>
      <Button variant="secondary" busyLabel={busy ? "Anexando…" : undefined} onClick={attach}>Confirmar fotografia</Button>
      <Button variant="text" disabled={busy} onClick={() => setFile(undefined)}>Cancelar</Button></div>}</div>;
}

function ReceiptEditor({ r, p, write, available }: { r: Receipt; p: Preferences; write: WriteTracker; available: boolean }) {
  const [msg, message] = useState("");
  const reader = useProofReader();
  const previous = { date: r.date, time: r.time ?? "", nsr: r.nsr ?? "" };
  const [values, setValues] = useState(previous);
  const [reviewing, setReviewing] = useState(false);
  const [loading, setLoading] = useState(false);
  async function reread() {
    if (reader.busy || loading) return;
    message("");
    setLoading(true);
    try {
      const blob = await readPhoto(r.id);
      if (!blob || await fingerprint(blob) !== currentImage(r).hash) throw Error();
      const result = await reader.run(blob, { ...imageDefaults, gray: p.tracking?.config.grayscale ?? true });
      if (!result) return;
      setReviewing(true);
      setValues({
        date: result.values.date.length ? uniqueValue(result, "date") : r.date,
        time: result.values.time.length ? uniqueValue(result, "time") : (r.time ?? ""),
        nsr: result.values.nsr.length ? uniqueValue(result, "nsr") : (r.nsr ?? ""),
      });
    } catch {
      message("Não foi possível reler a fotografia. Os dados salvos continuam disponíveis para edição.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <details>
      <DisclosureTitle>Editar informações</DisclosureTitle>
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          if (reader.busy || loading || reader.reading?.multiple) return;
          const date = values.date,
            time = values.time || undefined,
            nsr = values.nsr.trim() || undefined;
          if (
            reviewing &&
            reader.reading &&
            new Set(reader.reading.values.time.map((v) => v.value)).size > 1 &&
            !time
          )
            return message("Escolha ou informe o horário impresso.");
          const side = (String(data.get("side")) || undefined) as Side | undefined;
          if (!isCivilDate(date) || (nsr && !/^\d{1,20}$/.test(nsr)))
            return message("Confira a data e o NSR.");
          if (date === r.date && time === r.time && side === r.side && nsr === r.nsr)
            return message("Os campos já estão salvos.");
          const unlink = r.linked && (date !== r.date || side !== r.side || !time);
          const attachment = p.tracking?.days[r.date]?.attachment === r.id && date !== r.date;
          const similar = duplicates(
            Object.values(p.tracking?.receipts ?? {}).filter((x) => x.id !== r.id),
            r.hash,
            date,
            time ?? "",
            nsr ?? "",
          );
          const impact =
            unlink || attachment
              ? "O comprovante será desassociado. Os horários pessoais serão preservados."
              : "Os horários pessoais serão preservados.";
          if (
            !confirm(
              "Salvar a correção e reabrir a conferência? " +
                impact +
                (similar.length ? " Há outro comprovante semelhante." : ""),
            )
          )
            return;
          const ok = await write((t) => editReceipt(t, r, { date, time, side, nsr }, reviewing));
          message(
            ok ? "Informações corrigidas." : "Não foi possível salvar. Reabra os detalhes e tente novamente.",
          );
        }}
      >
        {available &&
          (reader.busy ? (
            <button type="button" className="secondary-button" onClick={reader.cancel}>
              Cancelar OCR · {reader.stage} · {reader.percent}%
            </button>
          ) : (
            <button type="button" className="secondary-button" onClick={reread} disabled={loading}>
              {r.attachedImage ? "Reler fotografia anexada" : "Reler fotografia original"}
            </button>
          ))}
        {reviewing && (
          <p>
            Compare a nova leitura com os valores salvos. A fotografia e os horários pessoais serão
            preservados.
          </p>
        )}
        <ReadingFields
          values={values}
          reading={reader.reading}
          previous={reviewing ? previous : undefined}
          onChange={(k, v) => setValues((prev) => ({ ...prev, [k]: v }))}
        />
        {reviewing && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setReviewing(false);
              reader.clear();
              setValues(previous);
              message("");
            }}
          >
            Descartar nova leitura
          </button>
        )}
        <label>
          Tipo de registro
          <select name="side" defaultValue={r.side ?? ""}>
            <option value="">Não identificado</option>
            <option value="entry">Entrada</option>
            <option value="exit">Saída</option>
          </select>
        </label>
        <button disabled={reader.busy || loading || reader.reading?.multiple} className="secondary-button">
          Salvar correção
        </button>
        {msg && <p role="status">{msg}</p>}
      </form>
    </details>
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
                        if (
                          JSON.stringify(t.receipts[r.id]) !== JSON.stringify(r) ||
                          t.days[r.date]?.[side]?.time !== mark?.time
                        )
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
    setBlob(undefined);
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
  }, [r.id, r.hash, r.photo, r.attachedImage, r.storageHistory]);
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
  initialOpen = "",
  visible = true,
  ids,
}: {
  initialDate?: string;
  initialOpen?: string;
  visible?: boolean;
  ids?: string[];
  p: Preferences;
  write: WriteTracker;
  onDay: (d: string) => void;
}) {
  const inventory = usePhotoInventory(p);
  const [manager, setManager] = useState(false);
  const [available, setAvailable] = useState(false);
  const [opened, setOpened] = useState(initialOpen),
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
        (!ids || ids.includes(r.id)) &&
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
    <section className="time-card form-stack receipt-library">
      <header className="receipt-library-head">
        <div><h2>Biblioteca</h2><p>{rows.length} {rows.length === 1 ? "comprovante no filtro" : "comprovantes no filtro"} ·{" "}
          {inventory.data ? countLabel(rows.filter(r => availableFile(r, inventory.data?.files)).length, "foto disponível", "fotos disponíveis") : inventory.error || "Medindo fotografias…"}</p></div>
        <Button variant="text" onClick={event => { event.currentTarget.focus(); setManager(true); }}><Icon name="archive" size={17} /> Gerenciar fotografias</Button>
      </header>
      {visible && manager && <Sheet title="Gerenciar fotografias" onClose={() => setManager(false)}><PhotoManager preferences={p} write={write} /></Sheet>}
      {ids && <p>Comprovantes desta importação</p>}
      <Segmented label="Visualização dos comprovantes" value={grid ? "grid" : "list"} choices={{ grid: "Grade", list: "Lista" }}
        onChange={value => setGrid(value === "grid")} className="proof-modes" />
      <details>
        <DisclosureTitle>Buscar e filtrar</DisclosureTitle>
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

      <button
        className="secondary-button"
        disabled={!rows.some((r) => availableFile(r, inventory.data?.files) && (!selected.length || selected.includes(r.id)))}
        onClick={async () => {
          try {
            download(
              await archive(rows.filter((r) => availableFile(r, inventory.data?.files) && (!selected.length || selected.includes(r.id)))),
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
{capitalize(monthLabel(month + "-01"))}
          </h3>
          <div className={grid ? "proof-grid" : "proof-list"}>
            {rows
              .filter((r) => r.date.startsWith(month))
              .map((r) => (
                <article key={r.id} data-photo={!!availableFile(r, inventory.data?.files)}>
                  <button className="proof-open" aria-haspopup="dialog" onClick={event => { event.currentTarget.focus(); setOpened(r.id); }}>
                    <Thumbnail r={r} />
                    <span>
                      <b>
                        {r.date.slice(8)}/{r.date.slice(5, 7)} · {r.time ?? "—"}
                      </b>
                      <small>
                        {r.side ? sides[r.side] : "Arquivo"} · {r.checked ? "Conferido" : "A conferir"}
                      </small>
                      <small>{inventory.data ? photoLabel(r, !!availableFile(r, inventory.data.files)) : (r.photo ? "Verificando fotografia…" : photoLabel(r, false))}</small>
                      <small>
                        {discrepancy(r, journey(r.date, p)) || (r.linked ? "Associado à jornada" : p.tracking?.days[r.date]?.attachment === r.id ? "Anexo da ocorrência" : "Sem associação")}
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
      {visible &&
        current &&
        [current].map((r) => (
          <Sheet key={r.id} title="Detalhes do comprovante" onClose={() => setOpened("")}>
            <div className="form-stack receipt-detail">
              <header className="receipt-detail-heading">
                <time dateTime={r.date}>{capitalize(longDate(r.date))}</time>
                <h3>{r.time ?? "Sem horário"}</h3>
                <small>{r.side ? sides[r.side] : "Arquivo"} · {r.checked ? "Dados conferidos" : "A conferir"}</small>
              </header>
              <dl className="settings-facts receipt-detail-facts">
                {!available && <div><dt>NSR</dt><dd>{r.nsr ?? "Não identificado"}</dd></div>}
                <div><dt>Associação</dt><dd>{r.linked ? "Associado à jornada" : p.tracking?.days[r.date]?.attachment === r.id ? "Anexo da ocorrência" : "Sem associação"}</dd></div>
                {r.side && r.time && <div><dt>Classificação</dt><dd>{punctual(r.side, { time: r.time, source: "Comprovante" }, journey(r.date, p))}</dd></div>}
              </dl>
              <StoredPhoto key={r.id} r={r} write={write} onAvailable={setAvailable} />
              <Button variant="text" onClick={() => onDay(r.date)}>Abrir jornada</Button>
              <details open={!r.linked || undefined}>
                <DisclosureTitle>Associação e divergências</DisclosureTitle>
                <p>
                  {p.tracking?.days[r.date]?.attachment === r.id
                    ? "Anexo da ocorrência"
                    : r.linked
                      ? "Associado à jornada"
                      : "Sem associação"}
                </p>
                <ReceiptActions key={r.date + (r.side ?? "")} r={r} p={p} write={write} />
                {r.linked &&
                  r.side &&
                  r.time &&
                  (() => {
                    const j = journey(r.date, p),
                      mark = j[r.side];
                    return (
                      <dl className="time-facts">
                        <div>
                          <dt>Horário do comprovante</dt>
                          <dd>
                            {r.time} · {punctual(r.side, { time: r.time, source: "Comprovante" }, j)}
                          </dd>
                        </div>
                        <div>
                          <dt>Registro pessoal</dt>
                          <dd>
                            {mark?.time ?? "Ausente"} · {punctual(r.side, mark, j)}
                          </dd>
                        </div>
                        {mark && (
                          <div>
                            <dt>Diferença</dt>
                            <dd>{Math.abs(minutes(mark.time) - minutes(r.time))} min</dd>
                          </div>
                        )}
                      </dl>
                    );
                  })()}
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
                          if (
                            JSON.stringify(t.receipts[r.id]) !== JSON.stringify(r) ||
                            !m ||
                            m.time !== journey(r.date, p)[r.side!]?.time
                          )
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
              </details>
              <details>
                <DisclosureTitle>Dados do comprovante</DisclosureTitle>
                <p>NSR {r.nsr ?? "não identificado"}</p>
                <p>
                  Leitura original · {r.readDate ? brDate(r.readDate) : "Data não identificada"} ·{" "}
                  {r.readTime ?? "Horário não identificado"} · NSR {r.readNsr ?? "não identificado"}
                </p>
                {r.storageHistory?.map(event => <p key={event.revision}>{event.action === "attached" ? "Fotografia anexada" : "Fotografia removida"} · {new Date(event.at).toLocaleString("pt-BR")}</p>)}
                {r.corrections?.map((event, i) => (
                  <p key={i}>
                    Correção em {new Date(event.at).toLocaleString("pt-BR")} · {event.reason}
                  </p>
                ))}
                {similar(r) && <p>Possível duplicidade</p>}
              </details>
              <details>
                <DisclosureTitle>Histórico da jornada</DisclosureTitle>
                <JourneyHistory history={journey(r.date, p).history} />
              </details>
              <ReceiptEditor key={JSON.stringify(r)} r={r} p={p} write={write} available={available} />
              <details>
                <DisclosureTitle>Conferência</DisclosureTitle>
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
              </details>
              {error && <p role="status">{error}</p>}
              <button
                className="text-button danger delete-proof"
                onClick={() => {
                  if (
                    confirm(
                      "Excluir este comprovante e a fotografia? Os horários registrados serão preservados.",
                    )
                  )
                    void write((t) => {
                      if (JSON.stringify(t.receipts[r.id]) !== JSON.stringify(r))
                        throw Error("O comprovante mudou. Reabra os detalhes.");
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
      {error && !current && <p role="alert">{error}</p>}
    </section>
  );
}
