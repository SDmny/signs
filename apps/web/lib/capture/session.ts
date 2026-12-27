/**
 * Sesión de grabación: un identificador y el rostro neutral de la persona (AD-08). Las tomas de
 * una misma sentada comparten sesión, porque el modelo se evalúa con sesiones que no vio.
 * Vive en `sessionStorage`: dura lo que la pestaña, aunque se cambie de frase o se recargue.
 */
import type { Calibration } from "@signs/capture";
import type { KeyValueStorage } from "../data/mock-source.ts";

export interface RecordingSession {
  id: string;
  calibration: Calibration;
}

const KEY = "signs-sesion-de-grabacion";

export interface SessionStore {
  /** `null` si esta persona todavía no se calibra. */
  get(signerId: string): RecordingSession | null;
  start(signerId: string, calibration: Calibration): void;
  end(): void;
  subscribe(listener: () => void): () => void;
}

export function createSessionStore(storage: KeyValueStorage, newId: () => string = () => crypto.randomUUID()): SessionStore {
  const listeners = new Set<() => void>();
  const read = (): { signerId: string; session: RecordingSession } | null => {
    try {
      return JSON.parse(storage.getItem(KEY) ?? "null");
    } catch {
      return null;
    }
  };
  let current = read();
  const set = (next: typeof current) => {
    current = next;
    if (next) storage.setItem(KEY, JSON.stringify(next));
    else storage.removeItem(KEY);
    for (const l of listeners) l();
  };
  return {
    get: (signerId) => (current?.signerId === signerId ? current.session : null),
    start: (signerId, calibration) => set({ signerId, session: { id: newId(), calibration } }),
    end: () => set(null),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
