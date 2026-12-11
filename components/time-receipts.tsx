import { attachPhoto, countLabel, currentImage, formatBytes, photoLabel, removePhotos, retentionFor, storageChoice } from "../lib/receipt-storage";
import { PhotoManager, usePhotoInventory, availableFile } from "./photo-manager";
import { Button, Feedback, Segmented } from "./ui";
import { SettingsConflict } from "../lib/settings-persistence";
import { DisclosureTitle } from "./disclosure-title";
import { JourneyHistory } from "./journey-history";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icon";
import { Sheet } from "./sheets";
import { ReadingFields, useProofReader } from "./proof-reading";
import { uniqueValue } from "../lib/slip-ocr";
import { addDays, brDate, capitalize, isCivilDate, longDate, monday, monthLabel, saoPauloToday } from "../lib/dates";
import { associate, isPending, itemLabel, itemWarnings, newDraft, nextItem, withReading, type Draft, type Hint, type QueueItem } from "../lib/scan-queue";
import { loadQueue, QueueStrip, useQueueStore, type SavedQueue } from "./scan-queue";
import { dateWarning, editReceipt, duplicates, fingerprint } from "../lib/receipts";
import { Photo, SlipAdjustment } from "./slip-adjustment";
import { imageDefaults, processedImage, type SlipOptions } from "../lib/slip-image";
import { readPhoto } from "../lib/storage";
import { archive, download, photoName } from "../lib/time-files";
import { discrepancy, changeDay, journey, practical, punctual, record, reopenWeek, minutes } from "../lib/time-tracking";
import { ProofDifferences } from "./proof-difference";
import { emptyTracker, sides, type Side, type WriteTracker, type Receipt } from "../lib/time-model";
import type { Preferences } from "../lib/schedule";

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
    {blob && <div className="stored-slip-preview"><Photo blob={blob} zoom alt={photoLabel(r, true)} onError={() => {
      setBlob(undefined); setConfirming(false); onAvailable?.(false);
      setError("Não foi possível abrir esta fotografia. Você pode anexar uma cópia legível.");
    }} /></div>}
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
type ScannerProps = {
  p: Preferences;
  write: WriteTracker;
  today: string;
  /** Monday of the week being reviewed, when the scan starts from the weekly review. */
  week?: string;
  scanGuard: React.RefObject<(() => boolean) | null>;
  onFinish: () => void;
  onDay: (d: string) => void;
  onLibrary: (ids?: string[], open?: string) => void;
};
const dayChip = (date: string) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" });

export function Scanner({ p, write, today, week, scanGuard, onFinish, onDay, onLibrary }: ScannerProps) {
  const [items, setItems] = useState<QueueItem[]>([]),
    [currentId, setCurrentId] = useState(""),
    [finished, setFinished] = useState(false),
    [wasCancelled, setWasCancelled] = useState(false),
    [paused, setPaused] = useState(false),
    [hint, setHint] = useState<Hint>(),
    [batchWeek, setBatchWeek] = useState(week),
    [batchChoice, setBatchChoice] = useState(""),
    [saved, setSaved] = useState<SavedQueue>(),
    [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false),
    saveLock = useRef(false);
  const reader = useProofReader();
  const { busy, stage, percent, cancel } = reader;
  const running = useRef<{ id: string } | null>(null);
  const multi = items.length > 1;
  const current = finished ? undefined : items.find((item) => item.id === currentId);
  const file = current?.file;
  const store = useQueueStore(multi && !finished, items, { batchChoice, week: batchWeek, hint });
  // A reading finishes later: it must see the data as it is then, not as it was when it started.
  const latest = useRef({ p, today, currentId, hint, items });
  latest.current = { p, today, currentId, hint, items };
  const policy = retentionFor(p.tracking?.config ?? emptyTracker.config);
  const gray = p.tracking?.config.grayscale ?? true;
  const finishHeading = useRef<HTMLHeadingElement>(null);

  const patch = (id: string, change: (item: QueueItem) => QueueItem) =>
    setItems((list) => list.map((item) => (item.id === id ? change(item) : item)));
  const edit = (id: string, change: (draft: Draft, item: QueueItem) => Draft) =>
    patch(id, (item) => ({ ...item, draft: change(item.draft, item) }));

  useEffect(() => {
    if (finished) {
      finishHeading.current?.focus({ preventScroll: true });
      document.querySelector("main")?.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [finished]);
  useEffect(() => {
    if (current?.id) document.querySelector("main")?.scrollTo({ top: 0, behavior: "instant" });
  }, [current?.id]);
  useEffect(() => {
    let live = true;
    void loadQueue().then((found) => { if (live) setSaved(found); }).catch(() => {});
    return () => { live = false; };
  }, []);
  // A batch is kept on the device, so leaving does not lose it. A single photo is not.
  const kept = multi && !store.failed;
  useEffect(() => {
    if (!file) return;
    const guard = () =>
      !saveLock.current &&
      (kept || window.confirm("Descartar a revisão e as imagens restantes? Os comprovantes já salvos continuam na biblioteca."));
    const unload = (event: BeforeUnloadEvent) => {
      if (kept) return;
      event.preventDefault();
      event.returnValue = "";
    };
    scanGuard.current = guard;
    window.addEventListener("beforeunload", unload);
    return () => {
      scanGuard.current = null;
      window.removeEventListener("beforeunload", unload);
    };
  }, [file, kept, scanGuard]);
  // What to do on confirming depends on what is already recorded, which changes as receipts are saved.
  useEffect(() => {
    setItems((list) => list.map((item) =>
      isPending(item) && item.draft.review && item.draft.time && !item.draft.edited.includes("decision")
        ? { ...item, draft: associate(item.draft, p, today, { readSide: item.reading?.side, hint: latest.current.hint }) }
        : item));
  }, [p.tracking]);

  async function read(item: QueueItem) {
    const job = { id: item.id };
    running.current = job;
    patch(job.id, (i) => ({ ...i, status: "reading", queued: false }));
    const manual = item.draft.manualOptions;
    try {
      const result = await reader.run(item.file!, manual ?? { ...imageDefaults, gray }, !manual);
      if (running.current !== job) return;
      if (!result) return patch(job.id, (i) => ({ ...i, status: i.reading ? "read" : "waiting" }));
      const fields = {
        date: uniqueValue(result, "date"),
        time: uniqueValue(result, "time"),
        nsr: uniqueValue(result, "nsr"),
      };
      const { p, today, hint, currentId } = latest.current;
      patch(job.id, (i) => ({
        ...i, status: "read", reading: result, problem: undefined,
        draft: withReading(i.draft, fields, result.side, p, today, hint),
      }));
      const draft = latest.current.items.find((i) => i.id === job.id)?.draft;
      if (currentId === job.id) setMsg(
        result.multiple
          ? "Recorte um único documento para continuar."
          : draft?.edited.length
            ? "Nova leitura concluída. Os campos que você alterou foram mantidos."
            : fields.date && fields.time
              ? "Leitura concluída. Confira a foto e confirme os campos."
              : "Leitura parcial. Ajuste a imagem ou complete os campos.",
      );
    } catch {
      if (running.current !== job) return;
      patch(job.id, (i) => ({ ...i, status: "failed", problem: "leitura", draft: { ...i.draft, review: true } }));
      if (latest.current.currentId === job.id) setMsg("OCR indisponível. Tente novamente ou revise os campos manualmente.");
    } finally {
      if (running.current === job) running.current = null;
    }
  }
  // One photo is read at a time: first what the person asked for, then, in a batch, the next one waiting.
  useEffect(() => {
    if (finished || running.current) return;
    const next = items.find((i) => i.file && i.status === "waiting" && i.queued)
      ?? (multi && !paused ? items.find((i) => i.file && i.status === "waiting" && !i.draft.review) : undefined);
    if (next) void read(next);
  });
  function stopReading() {
    const job = running.current;
    running.current = null;
    cancel();
    if (job) patch(job.id, (i) => (i.status === "reading" ? { ...i, status: i.reading ? "read" : "waiting" } : i));
    return job;
  }
  // The system may suspend the reader in the background and never finish it. Read that photo again.
  const resumeReading = useRef(() => {});
  resumeReading.current = () => {
    const job = stopReading();
    if (!job) return;
    patch(job.id, (i) => ({ ...i, status: "waiting", queued: true }));
    setMsg("A leitura foi retomada depois que o Jour ficou em segundo plano.");
  };
  useEffect(() => {
    let hiddenAt = 0;
    const change = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else {
        if (hiddenAt && Date.now() - hiddenAt > 30_000) resumeReading.current();
        hiddenAt = 0;
      }
    };
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);

  function identify(id: string, blob: Blob) {
    void fingerprint(blob).then(
      (hash) => patch(id, (i) => ({ ...i, hash })),
      () => {
        patch(id, (i) => ({ ...i, status: "failed", problem: "leitura", draft: { ...i.draft, review: true } }));
        setMsg("Falha ao identificar a imagem. Tente importá-la novamente.");
      },
    );
  }
  function load(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    if (
      list.some((f) => !mimeTypes.includes(f.type as (typeof mimeTypes)[number]) || f.size > 20 * 1024 * 1024)
    ) {
      setMsg("Use JPEG, PNG ou WebP de até 20 MB por arquivo.");
      return;
    }
    if (saved) {
      if (!window.confirm("Descartar a digitalização que ficou pela metade? Os comprovantes já salvos continuam na biblioteca.")) return;
      store.clear();
      setSaved(undefined);
    }
    stopReading();
    reader.clear();
    const added: QueueItem[] = list.map((f) => ({ id: crypto.randomUUID(), file: f, hash: "", status: "waiting", draft: newDraft(hint) }));
    setWasCancelled(false);
    setPaused(false);
    setBatchChoice("");
    setBatchWeek(week);
    setFinished(false);
    setItems(added);
    setCurrentId(added[0].id);
    setMsg("");
    for (const item of added) identify(item.id, item.file!);
  }
  function resume() {
    if (!saved) return;
    setItems(saved.items);
    setBatchChoice(saved.batchChoice);
    setBatchWeek(saved.week);
    setHint(saved.hint);
    setCurrentId((saved.items.find((i) => i.status === "read") ?? saved.items.find(isPending))!.id);
    setFinished(false);
    setPaused(false);
    setSaved(undefined);
    for (const item of saved.items) if (!item.hash && item.file) identify(item.id, item.file);
  }
  function discard() {
    if (!window.confirm("Descartar as fotos que faltam? Os comprovantes já salvos continuam na biblioteca.")) return;
    store.clear();
    setSaved(undefined);
  }
  function open(id: string) {
    setCurrentId(id);
    setMsg("");
  }
  function request(id: string, automatic = false) {
    setMsg("");
    patch(id, (i) => ({
      ...i, status: "waiting", queued: true,
      draft: automatic ? { ...i.draft, manualOptions: undefined } : i.draft,
    }));
  }
  function close() {
    stopReading();
    reader.clear();
    store.clear();
    setFinished(true);
  }
  // The item is done, saved or removed: its photo leaves memory and the next one opens.
  function settle(id: string, change: Partial<QueueItem>) {
    const done = (i: QueueItem): QueueItem =>
      i.id === id ? { ...i, ...change, file: undefined, reading: undefined, queued: false } : i;
    if (running.current?.id === id) stopReading();
    setItems((list) => list.map(done));
    const following = nextItem(latest.current.items.map(done), id);
    if (following) setCurrentId(following.id);
    else close();
  }
  function reset(nextHint?: Hint) {
    stopReading();
    reader.clear();
    setHint(nextHint);
    setItems([]);
    setCurrentId("");
    setFinished(false);
    setMsg("");
  }
  function cancelAll() {
    if (saveLock.current) return;
    if (!window.confirm("Descartar a revisão e as imagens restantes? Os comprovantes já salvos continuam na biblioteca.")) return;
    if (!multi) return reset();
    // Failed photos stay available until the screen is left, so they can be tried again.
    setItems((list) => list.map((i) =>
      !isPending(i) ? i
        : i.status === "failed" || i.problem ? { ...i, status: "failed" }
          : { ...i, status: "skipped", file: undefined, reading: undefined }));
    setWasCancelled(true);
    close();
  }

  const t = p.tracking ?? emptyTracker,
    draft = current?.draft ?? newDraft(),
    { date, time, nsr, side, decision, personalTime, reason } = draft,
    reading = current?.reading,
    isReading = current?.status === "reading",
    choice = draft.storage || batchChoice || (policy === "ask" ? "" : policy),
    active = isCivilDate(date) && practical(date, p.overrides),
    j = journey(date, p);
  const matches = duplicates(Object.values(t.receipts), current?.hash ?? "", date, time, nsr),
    existing = side ? j[side] : undefined;
  const warnings = current && (multi || batchWeek) && current.status === "read"
    ? itemWarnings(current, items, p, today, batchWeek) : [];
  const weekDays = batchWeek
    ? Array.from({ length: 7 }, (_, n) => addDays(batchWeek, n)).filter((d) => d <= today && practical(d, p.overrides))
    : [];
  function change(key: "date" | "time" | "nsr", value: string) {
    edit(currentId, (d, item) => {
      const next = { ...d, [key]: value, edited: [...new Set([...d.edited, key])] };
      return key === "nsr" ? next : associate(next, p, today, { readSide: item.reading?.side, hint });
    });
  }
  const set = (values: Partial<Draft>) => edit(currentId, (d) => ({ ...d, ...values }));

  async function save() {
    if (saveLock.current || !current?.file) return;
    const { id: itemId, file, hash } = current;
    const dup = draft.duplicate;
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
                readDate: (reading && uniqueValue(reading, "date")) || undefined,
                readTime: (reading && uniqueValue(reading, "time")) || undefined,
                readNsr: (reading && uniqueValue(reading, "nsr")) || undefined,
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
          next = reopenWeek(next, r.date);
          return { ...next, receipts: { ...next.receipts, [id]: r } };
        },
        keepPhoto ? { [id]: file } : {},
      );
      if (ok) {
        setMsg("Comprovante salvo. Revise a próxima imagem.");
        settle(itemId, {
          status: "saved",
          saved: id,
          keptPhoto: keepPhoto,
          problem: undefined,
          duplicate: !!matches.length,
          updated: !replace && decision !== "archive" ? date : undefined,
        });
      } else {
        patch(itemId, (i) => ({ ...i, problem: "gravação" }));
        setMsg("A gravação falhou. Tente salvar novamente ou remova esta foto da fila.");
      }
    } finally {
      setSaving(false);
      saveLock.current = false;
    }
  }
  if (finished) {
    const retained = items.filter((i) => i.keptPhoto).length;
    const done = items.flatMap((i) => (i.saved ? [i.saved] : []));
    const receipt = items.length === 1 && done.length ? t.receipts[done[0]] : undefined;
    const linked = receipt && Object.values(t.receipts).filter((r) => r.linked && r.date === receipt.date);
    const missing = (["entry", "exit"] as const).find((k) => !linked?.some((r) => r.side === k));
    const errors = items.filter((i) => i.status === "failed" && i.file);
    const needsReview = done.filter((id) => {
      const r = t.receipts[id];
      return r && (!r.linked || !r.checked || discrepancy(r, journey(r.date, p)) === "Horários divergentes");
    });
    const ignored = items.filter((i) => i.status === "skipped").length;
    const partial = errors.length > 0 || needsReview.length > 0 || (wasCancelled && done.length > 0);
    const problemCount = errors.length + needsReview.length;
    const title = receipt
      ? "Comprovante salvo!"
      : done.length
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
          name={receipt ? "complete" : partial ? "alert" : done.length ? "complete" : "archive"}
          size={38}
          className={
            receipt || (done.length && !partial) ? "success-icon" : partial ? "warning-icon" : "muted"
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
                {practical(receipt.date, p.overrides) && (
                  <ProofDifferences receipts={[receipt]} day={journey(receipt.date, p)} onOpen={(id) => onLibrary(undefined, id)} />
                )}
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
            {batchWeek && <button className="secondary-button" onClick={onFinish}>Voltar à conferência da semana</button>}
            <button className="text-button" onClick={() => reset()}>
              Digitalizar outro comprovante
            </button>
          </>
        ) : (
          <>
            <strong className="batch-total">
              {done.length} de {items.length} comprovantes salvos · {retained} {retained === 1 ? "fotografia mantida" : "fotografias mantidas"}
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
                ["Jornadas atualizadas", new Set(items.flatMap((i) => (i.updated ? [i.updated] : []))).size],
                ["Imagens ignoradas", ignored],
                ["Possíveis duplicidades", items.filter((i) => i.duplicate).length],
                ["Falhas de leitura", errors.filter((i) => i.problem === "leitura").length],
                ["Falhas de gravação", errors.filter((i) => i.problem === "gravação").length],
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
              {batchWeek ? "Voltar à conferência da semana" : "Concluir"}
            </button>
            {!!done.length && (
              <button className="secondary-button" onClick={() => onLibrary(done)}>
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
                  setItems((list) => list.map((i) => i.status !== "failed" || !i.file ? i
                    : i.reading ? { ...i, status: "read" } : { ...i, status: "waiting", queued: true }));
                  setCurrentId(errors[0].id);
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
  const left = saved?.items.filter(isPending).length ?? 0;
  return (
    <section className="time-card form-stack scanner-surface">
      <ol className="scan-steps" aria-label="Etapas da digitalização">
        {["Captura", "Leitura", "Revisão"].map((name, i) => (
          <li key={name} aria-current={i === (!file ? 0 : draft.review && !isReading ? 2 : 1) ? "step" : undefined}>
            {name}
          </li>
        ))}
      </ol>
      {!file && saved && (
        <div className="scan-resume">
          <h2>Digitalização em andamento</h2>
          <p>{left === 1 ? "Falta revisar 1 comprovante." : `Faltam ${left} comprovantes para revisar.`} As fotos continuam neste aparelho.</p>
          <button className="primary-button" onClick={resume}>Continuar de onde parei</button>
          <button className="text-button" onClick={discard}>Descartar estas fotos</button>
        </div>
      )}
      {!file && (
        <>
          <h2>{week ? "Digitalização semanal" : "Adicionar comprovantes"}</h2>
          <p>
            Enquadre um comprovante por foto, com o papel plano e luz uniforme. Você pode escolher várias
            fotos de uma vez. A leitura é feita no dispositivo; prepare o leitor conectado no primeiro uso.
          </p>
        </>
      )}
      {hint && (
        <p>
          Próxima sugestão · {sides[hint.side]} de {longDate(hint.date)}. Confira a data impressa na nova
          foto.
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
      {current && file && (
        <>
          {multi && <QueueStrip
            title={batchWeek ? "Digitalização semanal" : "Fila de comprovantes"}
            entries={items.map((item) => ({
              item,
              label: itemLabel(item, item.status === "read" ? itemWarnings(item, items, p, today, batchWeek) : [], item.status === "reading" ? percent : undefined),
            }))}
            current={current.id}
            paused={paused}
            disabled={saving}
            onOpen={open}
            onPause={() => setPaused((value) => !value)}
          />}
          {multi && (store.failed || items.some((i) => i.status === "reading")) && <p className="scan-note">
            {store.failed
              ? "Não foi possível guardar a fila neste aparelho. Revise tudo antes de sair desta tela."
              : "Mantenha o Jour aberto durante a leitura. Se sair, a fila continua guardada aqui."}
          </p>}
          {!!warnings.length && <p className="scan-warnings"><Icon name="alert" size={16} /><span>Confira: {warnings.join(" · ")}.</span></p>}
          <SlipAdjustment
            key={current.id}
            file={file}
            gray={gray}
            adjustment={reading?.adjustment}
            manual={draft.manualOptions}
            onManual={(manualOptions) => set({ manualOptions })}
            onAutomatic={() => request(current.id, true)}
            disabled={isReading || saving}
            actions={<>
              {isReading ? (
                <button className="secondary-button" onClick={() => { stopReading(); if (multi) setPaused(true); }}>
                  Cancelar OCR{busy ? ` · ${stage} · ${percent}%` : ""}
                </button>
              ) : (
                <button className={draft.review ? "secondary-button" : "primary-button"} disabled={saving || !!current.queued} onClick={() => request(current.id)}>
                  {current.queued ? "Esta é a próxima a ser lida" : "Reconhecer texto"}
                </button>
              )}
              {!draft.review && !isReading && <button className="text-button" onClick={() => set({ review: true })}>Preencher manualmente</button>}
            </>}
          />
          <fieldset hidden={!draft.review || isReading} className="form-stack scan-review" disabled={isReading || saving}>
            <legend>Revisão do comprovante</legend>
            {!date && !!weekDays.length && (
              <div className="scan-days" role="group" aria-label="Escolher o dia do comprovante">
                <p>De qual dia é este comprovante?</p>
                {weekDays.map((d) => <button type="button" key={d} className="scan-day" onClick={() => change("date", d)}>{dayChip(d)}</button>)}
              </div>
            )}
            <ReadingFields
              reading={reading}
              values={{ date, time, nsr }}
              onChange={change}
              typeField={<label>
                Tipo
                <select value={side} onChange={(e) => {
                  const chosen = e.target.value as Side | "";
                  edit(current.id, (d) => associate({ ...d, edited: [...new Set([...d.edited, "side" as const])] }, p, today, { side: chosen, hint }));
                }}>
                  <option value="">Escolher</option>
                  <option value="entry">Entrada</option>
                  <option value="exit">Saída</option>
                </select>
              </label>}
            />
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
              <select value={decision} onChange={(e) => {
                const chosen = e.target.value;
                edit(current.id, (d) => ({ ...d, decision: chosen, edited: [...new Set([...d.edited, "decision" as const])] }));
              }}>
                <option value="archive">Apenas arquivar</option>
                {active && <option value="use">Utilizar horário revisado</option>}
                {active && <option value="manual">Revisar horário pessoal manualmente</option>}
                {existing && <option value="keep">Manter horário pessoal e associar</option>}
              </select>
            </label>
            {decision === "manual" && (
              <label>
                Horário pessoal revisado
                <input type="time" value={personalTime} onChange={(e) => set({ personalTime: e.target.value })} />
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
                  value={draft.duplicate}
                  onChange={(e) => set({ duplicate: e.target.value })}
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
              <input maxLength={1000} value={reason} onChange={(e) => set({ reason: e.target.value })} />
            </label>
            {multi && <label>Armazenamento do lote
              <select value={batchChoice || (policy === "ask" ? "" : policy)} onChange={e => { setBatchChoice(e.target.value); set({ storage: "" }); }}>
                <option value="" disabled>Escolher para o lote</option><option value="photo">Dados e fotografia</option><option value="data">Somente dados</option>
              </select></label>}
            <label>Armazenamento deste comprovante
              <select value={choice} onChange={e => set({ storage: e.target.value })}>
                <option value="" disabled>Escolher antes de salvar</option><option value="photo">Dados e fotografia</option><option value="data">Somente dados</option>
              </select></label>
            {choice === "data" && <p>Após salvar, a fotografia deixará de estar disponível para consulta e releitura por OCR.</p>}
            <button className="primary-button" disabled={!choice} onClick={save}>
              Confirmar e salvar
            </button>
          </fieldset>
          {msg && <p role="status">{msg}</p>}
          {multi && (
            <button
              className="text-button"
              disabled={saving}
              onClick={() => settle(current.id, { status: "skipped", duplicate: !!matches.length })}
            >
              Remover esta foto da fila
            </button>
          )}
          <button disabled={saving} className="text-button" onClick={cancelAll}>
            Cancelar importação
          </button>
        </>
      )}
      {!file && msg && <p role="status">{msg}</p>}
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
  const [photo, setPhoto] = useState<Blob>();
  const edited = useRef(new Set<"date" | "time" | "nsr">());
  const [manualOptions, setManualOptions] = useState<SlipOptions>();
  const gray = p.tracking?.config.grayscale ?? true;
  async function reread(forceAuto = false) {
    if (reader.busy || loading) return;
    message("");
    setLoading(true);
    try {
      const blob = await readPhoto(r.id);
      if (!blob || await fingerprint(blob) !== currentImage(r).hash) throw Error();
      setPhoto(blob);
      const manual = forceAuto ? undefined : manualOptions;
      const result = await reader.run(blob, manual ?? { ...imageDefaults, gray }, !manual);
      if (!result) return;
      if (!manual) setManualOptions(undefined);
      setReviewing(true);
      setValues((typed) => ({
        date: edited.current.has("date") ? typed.date : result.values.date.length ? uniqueValue(result, "date") : r.date,
        time: edited.current.has("time") ? typed.time : result.values.time.length ? uniqueValue(result, "time") : (r.time ?? ""),
        nsr: edited.current.has("nsr") ? typed.nsr : result.values.nsr.length ? uniqueValue(result, "nsr") : (r.nsr ?? ""),
      }));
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
          if (!isCivilDate(date) || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) || (nsr && !/^\d{1,20}$/.test(nsr)))
            return message("Confira a data, o horário e o NSR.");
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
            <button type="button" className="secondary-button" onClick={() => void reread()} disabled={loading}>
              {r.attachedImage ? "Reler fotografia anexada" : "Reler fotografia original"}
            </button>
          ))}
        {available && photo && <SlipAdjustment
          file={photo}
          gray={gray}
          adjustment={reader.reading?.adjustment}
          manual={manualOptions}
          onManual={setManualOptions}
          onAutomatic={() => void reread(true)}
          disabled={reader.busy || loading}
        />}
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
          onChange={(k, v) => { edited.current.add(k); setValues((prev) => ({ ...prev, [k]: v })); }}
          typeField={<label>
            Tipo de registro
            <select name="side" defaultValue={r.side ?? ""}>
              <option value="">Não identificado</option>
              <option value="entry">Entrada</option>
              <option value="exit">Saída</option>
            </select>
          </label>}
        />
        {reviewing && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setReviewing(false);
              reader.clear();
              setManualOptions(undefined);
              setPhoto(undefined);
              edited.current.clear();
              setValues(previous);
              message("");
            }}
          >
            Descartar nova leitura
          </button>
        )}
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
      {current &&
        [current].map((r) => (
          <Sheet key={r.id} active={visible} title="Detalhes do comprovante" onClose={() => setOpened("")}>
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
              <ReceiptEditor key={JSON.stringify(r)} r={r} p={p} write={write} available={available} />
              <Button variant="text" onClick={() => onDay(r.date)}>Abrir jornada</Button>
              <details open={!r.linked || discrepancy(r, journey(r.date, p)) === "Horários divergentes" || undefined}>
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
                          <dt>Registro pessoal{mark ? " · " + mark.source : ""}</dt>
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
              <details>
                <DisclosureTitle>Conferência</DisclosureTitle>
                <button
                  className="text-button"
                  onClick={() =>
                    void write((current) => {
                      const t = reopenWeek(current, r.date);
                      return {
                        ...t,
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
                      const reopened = reopenWeek(t, r.date);
                      const receipts = { ...reopened.receipts },
                        days = { ...reopened.days };
                      delete receipts[r.id];
                      if (days[r.date]?.attachment === r.id)
                        days[r.date] = { ...days[r.date], attachment: undefined };
                      return { ...reopened, days, receipts };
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
