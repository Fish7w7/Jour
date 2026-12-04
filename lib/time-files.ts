import { monday } from "./dates.ts";
import { exportBackup, readBackup } from "./backup.ts";
import { readPhoto } from "./storage.ts";
import { fingerprint } from "./receipts.ts";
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
  r.mime.split("/")[1].replace("jpeg", "jpg");
export async function archive(rows: Receipt[], preferences?: Preferences) {
  const { zipSync, strToU8 } = await import("fflate"),
    files: Record<string, Uint8Array> = {};
  let size = 0;
  for (const r of rows.filter((r) => r.photo)) {
    const blob = await readPhoto(r.id);
    if (!blob) throw Error("Fotografia indisponível. Exporte os metadados ou revise o comprovante.");
    size += blob.size;
    if (size > 128 * 1024 * 1024) throw Error("Exporte as fotos por períodos menores (até 128 MB).");
    files["imagens/" + photoName(r)] = new Uint8Array(await blob.arrayBuffer());
  }
  if (preferences) files["jour.json"] = strToU8(exportBackup(preferences));
  return new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" });
}
export function metadataOnly(p: Preferences): Preferences {
  if (!p.tracking) return p;
  return {
    ...p,
    tracking: {
      ...p.tracking,
      receipts: Object.fromEntries(
        Object.entries(p.tracking.receipts).map(([id, r]) => [id, { ...r, photo: false }]),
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
    if (bytes?.length !== r.size) throw Error("Imagem ausente ou incompleta.");
    const blob = new Blob([new Uint8Array(bytes)], { type: r.mime });
    if ((await fingerprint(blob)) !== r.hash) throw Error("A imagem difere do manifesto.");
    photos[r.id] = blob;
  }
  return { preferences, photos };
}
// Conflicting dates and IDs retain the destination's records and images.
export function mergeBackup(current: Preferences, incoming: Preferences): Preferences {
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
    for (const [d, j] of Object.entries(other.days)) {
      if (local.days[d] && JSON.stringify(local.days[d]) !== JSON.stringify(j))
        delete tracking.reviews[monday(d)];
      if (!local.days[d] && local.reviews[monday(d)]) delete tracking.reviews[monday(d)];
    }
    for (const [id, r] of Object.entries(other.receipts)) {
      const existing = local.receipts[id];
      if (existing && !existing.photo && r.photo && r.hash === existing.hash)
        tracking.receipts[id] = { ...existing, photo: true };
      if (!existing && local.reviews[monday(r.date)]) delete tracking.reviews[monday(r.date)];
      if (!local.receipts[id] && r.linked && r.side && !tracking.days[r.date]?.[r.side])
        tracking.receipts[id] = { ...r, linked: false };
    }
  }
  if (tracking && !trackerSchema.safeParse(tracking).success)
    throw Error("Os dados mesclados contêm referências incompatíveis. Nada foi restaurado.");
  return result;
}
