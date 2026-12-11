import { monday } from "./dates.ts";
import { currentImage } from "./receipt-storage.ts";
import { exportBackup, readBackup } from "./backup.ts";
import { readPhoto } from "./storage.ts";
import { fingerprint } from "./receipts.ts";
import { reopenWeek } from "./time-tracking.ts";
import type { Preferences } from "./schedule.ts";
import { trackerSchema, type Receipt } from "./time-model.ts";

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const photoName = (r: Receipt) =>
  [
    r.date,
    r.side === "entry" ? "Entrada" : r.side === "exit" ? "Saida" : "Arquivo",
    r.time?.replace(":", "-"),
    r.id,
  ]
    .filter(Boolean)
    .join("_") +
  "." +
  currentImage(r).mime.split("/")[1].replace("jpeg", "jpg");
export async function generateArchive(rows: Receipt[], preferences?: Preferences, progress?: (done: number) => void) {
  const { zipSync, strToU8 } = await import("fflate"),
    files: Record<string, Uint8Array> = {};
  let size = 0, count = 0;
  const selected = new Set(rows.map(r => r.id));
  const receipts = Object.fromEntries(Object.entries(preferences?.tracking?.receipts ?? {}).map(([id, r]) =>
    [id, r.photo && !selected.has(id) ? { ...r, photo: false, absence: "omitted" as const } : r]));
  for (const r of rows.filter((r) => r.photo)) {
    const blob = await readPhoto(r.id);
    if (!blob) {
      if (!preferences) throw Error("Uma fotografia ficou indisponível. Revise a seleção.");
      receipts[r.id] = { ...r, photo: false, absence: "unavailable" };
      continue;
    }
    const identity = currentImage(r);
    if (blob.size !== identity.size || blob.type !== identity.mime) throw Error("A fotografia difere do comprovante. Revise a exportação.");
    size += blob.size;
    if (size > 128 * 1024 * 1024) throw Error("Exporte as fotos por períodos menores (até 128 MB).");
    if ((await fingerprint(blob)) !== identity.hash) throw Error("A fotografia mudou ou difere do manifesto. Revise a exportação.");
    files["imagens/" + photoName(r)] = new Uint8Array(await blob.arrayBuffer());
    count++;
    progress?.(count);
  }
  if (preferences) {
    files["jour.json"] = strToU8(exportBackup(preferences.tracking ? {
      ...preferences, tracking: { ...preferences.tracking, receipts },
    } : preferences));
    if (files["jour.json"].length + size > 145 * 1024 * 1024) throw Error("O backup ultrapassa 145 MB.");
  }
  const blob = new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" });
  if (blob.size > 145 * 1024 * 1024) throw Error("O arquivo ZIP ultrapassa 145 MB.");
  return { blob, count };
}
export async function archive(rows: Receipt[], preferences?: Preferences) {
  return (await generateArchive(rows, preferences)).blob;
}
export function metadataOnly(p: Preferences, files?: Record<string, { size: number; mime: string }>): Preferences {
  if (!p.tracking) return p;
  return {
    ...p,
    tracking: {
      ...p.tracking,
      receipts: Object.fromEntries(
        Object.entries(p.tracking.receipts).map(([id, r]) => {
          const image = currentImage(r);
          const missing = files && (files[id]?.size !== image.size || files[id]?.mime !== image.mime);
          return [id, r.photo ? { ...r, photo: false, absence: missing ? "unavailable" : "omitted" } : r];
        }),
      ),
    },
  };
}
export async function readArchive(file: File, today: string) {
  const { unzipSync, strFromU8 } = await import("fflate");
  if (file.size > 145 * 1024 * 1024) throw Error("Backup excede 145 MB.");
  let total = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      total += entry.originalSize;
      if (total > 145 * 1024 * 1024) throw Error("Backup muito grande.");
      return entry.name === "jour.json" || entry.name.startsWith("imagens/");
    },
  });
  if (!files["jour.json"]) throw Error("Manifesto ausente.");
  const preferences = readBackup(strFromU8(files["jour.json"]), today);
  const photos: Record<string, Blob> = {};
  for (const r of Object.values(preferences.tracking?.receipts ?? {}).filter((r) => r.photo)) {
    const bytes = files["imagens/" + photoName(r)];
    const image = currentImage(r);
    if (!bytes?.length || bytes.length !== image.size) throw Error("Imagem ausente ou incompleta.");
    const blob = new Blob([new Uint8Array(bytes)], { type: image.mime });
    if ((await fingerprint(blob)) !== image.hash) throw Error("A imagem difere do manifesto.");
    photos[r.id] = blob;
  }
  return { preferences, photos };
}
// Conflicting dates and IDs retain the destination's records and images.
export function canRecover(local: Receipt | undefined, incoming: Receipt, missing = false) {
  return !local || ((!local.photo || missing) && local.absence !== "removed" && local.absence !== "data-only" &&
    local.hash === incoming.hash && currentImage(local).hash === currentImage(incoming).hash);
}
export function mergeBackup(current: Preferences, incoming: Preferences, missing: Set<string> = new Set()): Preferences {
  const local = current.tracking,
    other = incoming.tracking;
  const tracking =
    local && other
      ? {
          ...local,
          days: { ...other.days, ...local.days },
          reviews: { ...other.reviews, ...local.reviews },
          receipts: { ...other.receipts, ...local.receipts },
        }
      : (local ?? other);
  const byId = <T extends { id: string }>(a: T[], b: T[]) =>
    Array.from(new Map([...b, ...a].map((v) => [v.id, v])).values());
  const result = {
    ...incoming,
    ...current,
    tracking,
    overrides: { ...incoming.overrides, ...current.overrides },
    dates: { ...incoming.dates, ...current.dates },
    birthdays: byId(current.birthdays, incoming.birthdays),
    personalEvents: byId(current.personalEvents ?? [], incoming.personalEvents ?? []),
  };
  if (tracking && other && local) {
    // Dates whose week gains or contradicts data, so its confirmation has to be redone.
    const changed: string[] = [];
    for (const [d, j] of Object.entries(other.days)) {
      if (local.days[d] && JSON.stringify(local.days[d]) !== JSON.stringify(j)) changed.push(d);
      if (!local.days[d] && local.reviews[monday(d)]) changed.push(d);
    }
    for (const [id, r] of Object.entries(other.receipts)) {
      const existing = local.receipts[id];
      if (existing && r.photo && canRecover(existing, r, missing.has(id)))
        tracking.receipts[id] = { ...existing, photo: true, absence: undefined };
      if (!existing && local.reviews[monday(r.date)]) changed.push(r.date);
      if (!local.receipts[id] && r.linked && r.side && !tracking.days[r.date]?.[r.side])
        tracking.receipts[id] = { ...r, linked: false };
    }
    result.tracking = changed.reduce(reopenWeek, tracking);
  }
  if (result.tracking && !trackerSchema.safeParse(result.tracking).success)
    throw Error("Os dados mesclados contêm referências incompatíveis. Nada foi restaurado.");
  return result;
}
