import { isCivilDate, monday } from "./dates.ts";
import { dateWarning, duplicates, suggestSide } from "./receipts.ts";
import type { Preferences } from "./schedule.ts";
import type { SlipOptions } from "./slip-image";
import type { ProofReading } from "./slip-ocr";
import { emptyTracker, type Side } from "./time-model.ts";
import { journey, practical } from "./time-tracking.ts";

// The receipts being digitised. Everything about one photo lives in its own item, found by id, so a reading
// can never land on another photo and what was typed survives moving around the queue.

export type Edited = "date" | "time" | "nsr" | "side" | "decision";
export type Hint = { date: string; side: Side };
export type Draft = {
  date: string; time: string; nsr: string; side: Side | "";
  decision: string; personalTime: string; reason: string; duplicate: string;
  /** Storage chosen for this receipt only. */
  storage: string;
  review: boolean;
  /** Fields the person changed. Reading the photo again keeps them. */
  edited: Edited[];
  manualOptions?: SlipOptions;
};
export type QueueItem = {
  id: string;
  file?: Blob;
  hash: string;
  status: "waiting" | "reading" | "read" | "failed" | "saved" | "skipped";
  /** Asked for by the person: read next, even with the queue paused. */
  queued?: boolean;
  draft: Draft;
  reading?: ProofReading;
  problem?: "leitura" | "gravação";
  saved?: string;
  keptPhoto?: boolean;
  duplicate?: boolean;
  updated?: string;
};
export const isPending = (item: QueueItem) => item.status !== "saved" && item.status !== "skipped";

export function newDraft(hint?: Hint): Draft {
  return {
    date: hint?.date ?? "", time: "", nsr: "", side: hint?.side ?? "", decision: "archive", personalTime: "",
    reason: "", duplicate: "", storage: "", review: false, edited: [],
  };
}

// Suggests the punch type and what to do on confirming, from the date and time on the receipt itself. Never
// replaces a type or an action the person chose.
export function associate(draft: Draft, p: Preferences, today: string, options: { readSide?: Side; side?: Side | ""; hint?: Hint } = {}): Draft {
  const valid = isCivilDate(draft.date);
  const suggested = valid && draft.time ? options.readSide ?? suggestSide(draft.time, journey(draft.date, p)) : "";
  const side = options.side ?? (draft.edited.includes("side") ? draft.side
    : suggested || (options.hint?.date === draft.date ? options.hint.side : ""));
  const open = valid && !dateWarning(draft.date, today) && practical(draft.date, p.overrides);
  const decision = !draft.edited.includes("decision") ? (open && side && !journey(draft.date, p)[side] ? "use" : "archive")
    // A chosen action that needs a practical day cannot survive a date without one.
    : open ? draft.decision : "archive";
  return { ...draft, side, decision };
}

export function withReading(
  draft: Draft, fields: { date: string; time: string; nsr: string }, readSide: Side | undefined,
  p: Preferences, today: string, hint?: Hint,
): Draft {
  const keep = (key: "date" | "time" | "nsr") => (draft.edited.includes(key) ? draft[key] : fields[key]);
  return associate({ ...draft, date: keep("date"), time: keep("time"), nsr: keep("nsr"), review: true },
    p, today, { readSide, hint });
}

// Why a read receipt needs a closer look. An empty list means it only needs to be confirmed.
export function itemWarnings(item: QueueItem, items: QueueItem[], p: Preferences, today: string, week?: string) {
  const { draft, reading } = item;
  const receipts = Object.values(p.tracking?.receipts ?? emptyTracker.receipts);
  const warnings: string[] = [];
  if (reading?.multiple) warnings.push("mais de um comprovante na foto");
  if (!draft.date) warnings.push("sem data");
  else if (dateWarning(draft.date, today)) warnings.push("data a conferir");
  else {
    if (week && monday(draft.date) !== week) warnings.push("de outra semana");
    if (!practical(draft.date, p.overrides)) warnings.push("dia sem prática");
    else if (reading?.uncertain.date && !draft.edited.includes("date")) warnings.push("confirme a data");
  }
  if (!draft.time) warnings.push("sem horário");
  else if (reading?.uncertain.time && !draft.edited.includes("time")) warnings.push("confirme o horário");
  if (!draft.side) warnings.push("falta escolher entrada ou saída");
  const earlier = items.slice(0, items.findIndex((other) => other.id === item.id));
  if (item.hash && earlier.some((other) => other.hash === item.hash)) warnings.push("foto repetida na fila");
  else if (duplicates(receipts, item.hash, draft.date, draft.time, draft.nsr).length) warnings.push("possível duplicidade");
  else if (draft.date && draft.side && earlier.some((other) =>
    isPending(other) && other.draft.date === draft.date && other.draft.side === draft.side))
    warnings.push("outra foto da mesma marcação");
  const recorded = draft.date && draft.side ? journey(draft.date, p)[draft.side] : undefined;
  if (recorded && draft.time && recorded.time !== draft.time) warnings.push("difere do registro (" + recorded.time + ")");
  return warnings;
}

export function itemLabel(item: QueueItem, warnings: string[], percent?: number): { text: string; tone?: "done" | "attention" } {
  if (item.status === "waiting") return { text: item.queued ? "É a próxima" : item.draft.review ? "Preenchimento manual" : "Aguardando" };
  if (item.status === "reading") return { text: "Processando" + (percent ? " · " + percent + "%" : "") };
  if (item.status === "failed") return { text: "Leitura falhou", tone: "attention" };
  if (item.status === "saved") return { text: "Salvo", tone: "done" };
  if (item.status === "skipped") return { text: "Removido" };
  return warnings.length ? { text: "Conferência necessária", tone: "attention" } : { text: "Pronto para revisão", tone: "done" };
}

// What to open after saving or removing an item: the next one already read, else the next one waiting.
export function nextItem(items: QueueItem[], from: string) {
  const at = items.findIndex((item) => item.id === from);
  const ordered = [...items.slice(at + 1), ...items.slice(0, at + 1)].filter(isPending);
  return ordered.find((item) => item.status === "read") ?? ordered[0];
}

// A queue found after the app was closed: a reading cut short goes back to waiting, and photos that are
// gone from storage cannot be offered again.
export function restoreQueue(items: Omit<QueueItem, "file" | "reading">[], files: Record<string, Blob>, readings: Record<string, ProofReading>): QueueItem[] {
  return items.map((item) => {
    const restored: QueueItem = { ...item, queued: false, file: files[item.id], reading: readings[item.id] };
    if (!isPending(restored)) return restored;
    if (!restored.file) return { ...restored, status: "skipped" };
    if (restored.status === "reading") restored.status = restored.reading ? "read" : "waiting";
    return restored;
  });
}
