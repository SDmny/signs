/**
 * PC-06 · Guarda el conjunto de datos y el modelo en IndexedDB, la base de datos
 * del navegador: sobreviven a recargar la página o cerrar el navegador.
 * Nada sale de la laptop salvo que se use "Exportar".
 */
const DB = "pc06-deletreo";
const STORE = "kv";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("No se pudo abrir IndexedDB"));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Error de IndexedDB"));
    });
  } finally {
    db.close();
  }
}

export const getItem = <T>(key: string) => run<T | undefined>("readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
export const setItem = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key));
export const removeItem = (key: string) => run("readwrite", (s) => s.delete(key));
