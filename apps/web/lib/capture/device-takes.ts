/**
 * Tomas guardadas en este equipo (AD-11): los borradores no suben a Storage. En IndexedDB van
 * solo el archivo de puntos y su ficha, nunca el video (INV-2).
 */
import type { Sample } from "../domain/types.ts";

export interface TakeFileInfo {
  bytes: Uint8Array;
  sha256: string;
  frameCount: number;
  extractor: string;
}

export interface DeviceTake {
  id: string;
  signerId: string;
  sessionId: string;
  file: TakeFileInfo;
  sample: Sample;
}

export interface TakeStore {
  put(take: DeviceTake): Promise<void>;
  get(id: string): Promise<DeviceTake | undefined>;
  list(signerId: string): Promise<DeviceTake[]>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

const DB = "signs-tomas";
const STORE = "tomas";

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB falló"));
  });
}

export function createTakeStore(factory: IDBFactory): TakeStore {
  const open = () => {
    const request = factory.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("signerId", "signerId");
    return done(request);
  };
  const within = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    try {
      const tx = db.transaction(STORE, mode);
      // La escritura cuenta cuando termina la transacción: con el disco lleno la petición pasa y la transacción no.
      const committed = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB canceló la escritura"));
      });
      const [result] = await Promise.all([done(work(tx.objectStore(STORE))), committed]);
      return result;
    } finally {
      db.close();
    }
  };
  return {
    put: async (take) => void (await within("readwrite", (s) => s.put(take))),
    get: (id) => within<DeviceTake | undefined>("readonly", (s) => s.get(id)),
    list: (signerId) => within<DeviceTake[]>("readonly", (s) => s.index("signerId").getAll(signerId)),
    delete: async (id) => void (await within("readwrite", (s) => s.delete(id))),
    clear: async () => void (await within("readwrite", (s) => s.clear())),
  };
}

/** Lo mismo en memoria: para el servidor, que no tiene IndexedDB, y para las pruebas. */
export function createMemoryTakes(): TakeStore {
  const takes = new Map<string, DeviceTake>();
  return {
    put: async (take) => void takes.set(take.id, take),
    get: async (id) => takes.get(id),
    list: async (signerId) => [...takes.values()].filter((t) => t.signerId === signerId),
    delete: async (id) => void takes.delete(id),
    clear: async () => takes.clear(),
  };
}
