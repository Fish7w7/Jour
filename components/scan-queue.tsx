import { useEffect, useRef, useState } from "react";
import { isPending, itemLabel, restoreQueue, type Hint, type QueueItem } from "../lib/scan-queue";
import type { ProofReading } from "../lib/slip-ocr";
import { clearScanQueue, loadScanQueue, saveScanQueue } from "../lib/storage";

type Meta = { batchChoice: string; week?: string; hint?: Hint };
type StoredQueue = Meta & { version: 1; items: Omit<QueueItem, "file" | "reading">[] };
export type SavedQueue = Meta & { items: QueueItem[] };

export async function loadQueue(): Promise<SavedQueue | undefined> {
  const found = await loadScanQueue<StoredQueue>();
  if (!found || found.meta.version !== 1) return;
  const files: Record<string, Blob> = {}, readings: Record<string, ProofReading> = {};
  for (const [key, value] of Object.entries(found.values)) {
    if (key.startsWith("file-") && value instanceof Blob) files[key.slice(5)] = value;
    if (key.startsWith("reading-")) readings[key.slice(8)] = value as ProofReading;
  }
  const { version, items: stored, ...meta } = found.meta;
  const items = restoreQueue(stored, files, readings);
  if (items.some(isPending)) return { ...meta, items };
  await clearScanQueue();
}

// Keeps a batch on the device while something is left to review, writing each photo only once.
export function useQueueStore(active: boolean, items: QueueItem[], { batchChoice, week, hint }: Meta) {
  const written = useRef(new Map<string, unknown>());
  const chain = useRef(Promise.resolve());
  const [failed, setFailed] = useState(false);
  function queue(task: () => Promise<void>) {
    chain.current = chain.current.then(task).then(
      () => setFailed(false),
      () => { written.current = new Map(); setFailed(true); },
    );
  }
  function clear() {
    written.current = new Map();
    queue(clearScanQueue);
  }
  useEffect(() => {
    if (!active) return;
    if (!items.some(isPending)) return clear();
    const add: Record<string, unknown> = {}, keep = new Map<string, unknown>();
    for (const item of items.filter(isPending))
      for (const [key, value] of [["file-" + item.id, item.file], ["reading-" + item.id, item.reading]] as const) {
        if (!value) continue;
        keep.set(key, value);
        if (written.current.get(key) !== value) add[key] = value;
      }
    const remove = [...written.current.keys()].filter((key) => !keep.has(key));
    written.current = keep;
    const stored: StoredQueue = {
      version: 1, batchChoice, week, hint,
      items: items.map(({ file, reading, queued, ...rest }) => rest),
    };
    queue(() => saveScanQueue(stored, add, remove));
  }, [active, items, batchChoice, week, hint]);
  return { failed, clear };
}

export type QueueEntry = { item: QueueItem; label: ReturnType<typeof itemLabel> };

export function QueueStrip({ title, entries, current, paused, disabled, onOpen, onPause }: {
  title: string;
  entries: QueueEntry[];
  current: string;
  paused: boolean;
  disabled: boolean;
  onOpen: (id: string) => void;
  onPause: () => void;
}) {
  const items = entries.map((entry) => entry.item);
  const total = items.filter((item) => item.status !== "skipped").length;
  const processed = items.filter((item) => ["read", "failed", "saved"].includes(item.status)).length;
  const saved = items.filter((item) => item.status === "saved").length;
  const unread = items.some((item) => item.status === "reading" || (item.status === "waiting" && !item.draft.review));
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const strip = list.current, chosen = strip?.querySelector<HTMLElement>("[aria-current]")?.parentElement;
    if (strip && chosen) strip.scrollLeft = chosen.offsetLeft - strip.offsetLeft - (strip.clientWidth - chosen.clientWidth) / 2;
  }, [current]);
  return (
    <section className="scan-queue" aria-labelledby="scan-queue-title">
      <div className="scan-queue-heading">
        <h2 id="scan-queue-title">{title}</h2>
        {unread && <button type="button" className="text-button" onClick={onPause}>
          {paused ? "Continuar leitura" : "Pausar após a atual"}
        </button>}
      </div>
      <p role="status">
        {processed} de {total} comprovantes processados
        {saved ? " · " + saved + (saved === 1 ? " salvo" : " salvos") : ""}
        {paused && unread ? " · leitura pausada" : ""}
      </p>
      <progress className="jour-bar" aria-label="Comprovantes processados" value={processed} max={total || 1} />
      <ol ref={list}>
        {entries.map(({ item, label }, index) => item.status !== "skipped" && (
          <li key={item.id}>
            <button type="button" aria-current={item.id === current || undefined}
              disabled={disabled || item.status === "saved"} onClick={() => onOpen(item.id)}>
              <strong>Foto {index + 1}{item.draft.time && " · " + item.draft.time}</strong>
              <small data-tone={label.tone}>{label.text}</small>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
