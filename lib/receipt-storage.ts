import type { Receipt, TimeConfig, Tracker } from "./time-model.ts";
import { SettingsConflict } from "./settings-persistence.ts";

export const retentionLabels = { photo: "Dados e fotografia", data: "Somente dados", ask: "Perguntar ao salvar" } as const;
export const retentionFor = (config: TimeConfig) => config.retention ?? "photo";
export const currentImage = (r: Receipt) => r.attachedImage ?? r;

export function photoLabel(r: Receipt, available: boolean) {
  if (available) return r.attachedImage ? "Fotografia reanexada" : "Fotografia original";
  if (r.photo || r.absence === "unavailable") return "Fotografia indisponível";
  if (r.absence === "removed") return "Fotografia removida";
  if (r.absence === "data-only") return "Fotografia não armazenada";
  if (r.absence === "omitted") return "Fotografia não incluída no backup";
  return "Sem fotografia";
}

export function countLabel(value: number, singular: string, plural = singular + "s") {
  return value + " " + (value === 1 ? singular : plural);
}

export function formatBytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB"];
  const exponent = bytes < 1 ? 0 : Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(bytes / 1024 ** exponent) + " " + units[exponent];
}

function logStorage(r: Receipt, action: "attached" | "removed", hash: string, origin: "individual" | "batch") {
  if ((r.storageHistory?.length ?? 0) >= 10000) throw Error("Limite do histórico de armazenamento atingido.");
  return [...(r.storageHistory ?? []), { action, origin, hash, at: new Date().toISOString(), revision: crypto.randomUUID() }];
}

export function attachPhoto(r: Receipt, image: NonNullable<Receipt["attachedImage"]>): Receipt {
  return { ...r, photo: true, absence: undefined, attachedImage: image,
    initiallyDataOnly: r.absence === "data-only" || r.initiallyDataOnly || undefined,
    storageHistory: logStorage(r, "attached", image.hash, "individual") };
}

export function removePhotos(t: Tracker, selected: Receipt[], origin: "individual" | "batch"): Tracker {
  const receipts = { ...t.receipts };
  for (const expected of selected) {
    const current = receipts[expected.id];
    const last = current?.storageHistory?.at(-1);
    if (current?.absence === "removed" && last?.action === "removed" &&
        last.hash === currentImage(expected).hash &&
        JSON.stringify(current.storageHistory?.slice(0,-1)) === JSON.stringify(expected.storageHistory ?? [])) continue;
    if (!current?.photo || JSON.stringify(current) !== JSON.stringify(expected))
      throw new SettingsConflict("O comprovante ou a fotografia mudou. Revise a seleção antes de continuar.");
    receipts[current.id] = { ...current, photo: false, absence: "removed",
      storageHistory: logStorage(current, "removed", currentImage(current).hash, origin) };
  }
  return { ...t, receipts };
}

export function storageChoice(keep: boolean): Pick<Receipt, "photo" | "absence"> {
  return keep ? { photo: true } : { photo: false, absence: "data-only" };
}
