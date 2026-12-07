import { saoPauloToday } from "./dates.ts";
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

export async function savePreferences(
  update: (current: Preferences) => Preferences,
  defaults: Preferences,
  photos: Record<string, Blob> = {},
) {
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
        for (const [id, r] of Object.entries(old.tracking?.receipts ?? {})) {
          if (r.photo && !receipts[id]?.photo) store.delete("receipt:" + id);
        }
        for (const [id, blob] of Object.entries(photos)) {
          if (!receipts[id]?.photo) throw Error("Imagem sem comprovante correspondente.");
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
