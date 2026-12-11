import { saoPauloToday } from "./dates.ts";
import type { PhotoChecks } from "./time-model";
import { currentImage } from "./receipt-storage.ts";
import { fingerprint } from "./receipts.ts";
import { SettingsConflict } from "./settings-persistence.ts";
import type { Preferences } from "./schedule";

export type PushDevice = { token: string; wanted: boolean };

let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("rotina-aprendiz", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("local");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

export function migrateTracking(p: Preferences, today: string): Preferences {
  const t = p.tracking;
  if (
    !t ||
    t.config.startDate ||
    (!t.config.enabled && !Object.keys(t.days).length && !Object.keys(t.receipts).length)
  )
    return p;
  return { ...p, tracking: { ...t, config: { ...t.config, startDate: today, confirmStart: true } } };
}
export async function readPreferences() {
  const db = await openDatabase();
  return new Promise<Preferences | undefined>((resolve, reject) => {
    const tx = db.transaction("local", "readwrite"),
      store = tx.objectStore("local"),
      request = store.get("preferences");
    let next: Preferences | undefined;
    request.onsuccess = () => {
      if (request.result) {
        next = migrateTracking(request.result, saoPauloToday());
        if (next !== request.result) {
          store.put(next, "preferences");
          const rev = store.get("push-revision");
          rev.onsuccess = () => store.put((rev.result ?? 0) + 1, "push-revision");
        }
      }
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(tx.error);
    request.onerror = () => reject(request.error);
  });
}

export async function readPhoto(id: string): Promise<Blob | undefined> {
  const db = await openDatabase();
  return result(
    db
      .transaction("local")
      .objectStore("local")
      .get("receipt:" + id),
  );
}

// A batch being digitised is kept until each photo is saved or removed, so closing the app does not lose it.
// It uses its own keys in the same store: records, receipts and backups never see them.
const queueKeys = () => IDBKeyRange.bound("scan-queue", "scan-queue;", false, true);
export async function saveScanQueue(meta: unknown, add: Record<string, unknown>, remove: string[]) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("local", "readwrite"), store = tx.objectStore("local");
    for (const key of remove) store.delete("scan-queue:" + key);
    for (const [key, value] of Object.entries(add)) store.put(value, "scan-queue:" + key);
    store.put(meta, "scan-queue");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
export async function loadScanQueue<T>() {
  const db = await openDatabase();
  const tx = db.transaction("local"), cursor = tx.objectStore("local").openCursor(queueKeys());
  let meta: T | undefined;
  const values: Record<string, unknown> = {};
  return new Promise<{ meta: T; values: Record<string, unknown> } | undefined>((resolve, reject) => {
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      if (row.key === "scan-queue") meta = row.value;
      else values[String(row.key).slice("scan-queue:".length)] = row.value;
      row.continue();
    };
    tx.oncomplete = () => resolve(meta && { meta, values });
    tx.onabort = () => reject(tx.error);
  });
}
export async function clearScanQueue() {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("local", "readwrite");
    tx.objectStore("local").delete(queueKeys());
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export type ExportRecord = { at: string; format: "ZIP" | "JSON"; photos: number };

export async function recordExport(entry: ExportRecord) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("local", "readwrite");
    tx.objectStore("local").put(entry, "last-export");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

// A cursor retains only sizes and MIME types. Image bytes are never decoded here.
export async function photoInventory() {
  const db = await openDatabase();
  const tx = db.transaction("local");
  const store = tx.objectStore("local");
  const last = store.get("last-export");
  const preferences = store.get("preferences");
  const cursor = store.openCursor(IDBKeyRange.bound("receipt:", "receipt;", false, true));
  const files: Record<string, { size: number; mime: string }> = {};
  return new Promise<{ files: typeof files; last?: ExportRecord; preferences?: Preferences }>((resolve, reject) => {
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      if (row.value instanceof Blob && row.value.size) {
        files[String(row.key).slice(8)] = { size: row.value.size, mime: row.value.type };
      }
      row.continue();
    };
    tx.oncomplete = () => resolve({ files, last: last.result, preferences: preferences.result });
    tx.onabort = () => reject(tx.error);
  });
}

export async function savePreferences(
  update: (current: Preferences) => Preferences,
  defaults: Preferences,
  photos: Record<string, Blob> = {},
  checks: PhotoChecks = {},
) {
  const hashes = new Map<string, string>();
  for (const [id, blob] of Object.entries(photos)) hashes.set(id, await fingerprint(blob));
  const db = await openDatabase();
  return new Promise<Preferences>((resolve, reject) => {
    const transaction = db.transaction("local", "readwrite");
    const store = transaction.objectStore("local");
    const request = store.get("preferences");
    const revision = store.get("push-revision");
    let next: Preferences;
    let failure: unknown;
    request.onsuccess = () => {
      try {
        const old: Preferences = request.result ?? defaults;
        next = migrateTracking(update(old), saoPauloToday());
        const receipts = next.tracking?.receipts ?? {};
        for (const [id, expected] of Object.entries(checks)) {
          // An already committed removal is a no-op after removePhotos verifies its history.
          if (!old.tracking?.receipts[id]?.photo && !receipts[id]?.photo) continue;
          const read = store.get("receipt:" + id);
          read.onsuccess = () => {
            const blob = read.result;
            if (expected ? !(blob instanceof Blob && blob.size === expected.size && blob.type === expected.mime) : blob !== undefined) {
              failure = new SettingsConflict("A fotografia mudou em outra aba. Revise o comprovante e tente novamente.");
              transaction.abort();
            }
          };
        }
        for (const [id, r] of Object.entries(old.tracking?.receipts ?? {})) {
          if (r.photo && !receipts[id]?.photo) store.delete("receipt:" + id);
        }
        for (const [id, blob] of Object.entries(photos)) {
          if (!receipts[id]?.photo) throw Error("Imagem sem comprovante correspondente.");
          const image = currentImage(receipts[id]);
          if (hashes.get(id) !== image.hash || blob.size !== image.size || blob.type !== image.mime)
            throw Error("A imagem difere dos dados confirmados. Nenhuma alteração foi salva.");
          store.put(blob, "receipt:" + id);
        }
        store.put(next, "preferences");
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    revision.onsuccess = () => store.put((revision.result ?? 0) + 1, "push-revision");
    transaction.oncomplete = () => resolve(next);
    transaction.onabort = () => reject(failure ?? transaction.error);
  });
}

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readPushSnapshot() {
  const db = await openDatabase();
  const store = db.transaction("local").objectStore("local");
  const [device, preferences, revision] = await Promise.all([
    result<PushDevice | undefined>(store.get("push-device")),
    result<Preferences | undefined>(store.get("preferences")),
    result<number | undefined>(store.get("push-revision")),
  ]);
  return { device, preferences, revision: revision ?? 0 };
}

export async function setPushDevice(update: (current: PushDevice | undefined) => PushDevice | undefined) {
  const db = await openDatabase();
  return new Promise<PushDevice | undefined>((resolve, reject) => {
    const transaction = db.transaction("local", "readwrite");
    const store = transaction.objectStore("local");
    const request = store.get("push-device");
    let device: PushDevice | undefined;
    request.onsuccess = () => {
      device = update(request.result);
      if (device) store.put(device, "push-device");
      else store.delete("push-device");
    };
    transaction.oncomplete = () => resolve(device);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function storageMessage(error:unknown){
  if(error instanceof DOMException){
    if(error.name==="QuotaExceededError")return "O armazenamento atingiu o limite. Libere espaço e tente salvar novamente.";
    if(error.name==="AbortError" || error.name==="TransactionInactiveError")return "A gravação foi interrompida. Tente novamente.";
    if(error.name==="NotAllowedError" || error.name==="SecurityError")return "O navegador bloqueou o armazenamento. Confira as permissões deste site.";
  } else if(error instanceof Error)return error.message;
  return "Não foi possível concluir a gravação. Tente novamente.";
}
