"use client";

/**
 * Datos que viven solo en el dispositivo del estudiante (perfil, progreso,
 * tarjetas). La arquitectura pide IndexedDB; en la demo basta localStorage
 * con la misma idea: nada de esto viaja a un servidor.
 */
import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const cache = new Map<string, unknown>();

function read<T>(key: string, initial: T): T {
  if (cache.has(key)) return cache.get(key) as T;
  let value = initial;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) value = JSON.parse(raw) as T;
  } catch {
    /* dato dañado: se usa el inicial */
  }
  cache.set(key, value);
  return value;
}

export function useDeviceState<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback((l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  const value = useSyncExternalStore(
    subscribe,
    () => read(key, initial),
    () => initial,
  );
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = read(key, initial);
      const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      cache.set(key, resolved);
      window.localStorage.setItem(key, JSON.stringify(resolved));
      for (const l of listeners) l();
    },
    [key, initial],
  );
  return [value, set];
}

let mountTime: number | null = null;
const noop = () => () => undefined;

/**
 * Hora en que se abrió la app en este navegador (null en el servidor). Sirve
 * para "qué tarjetas tocan hoy" sin romper la hidratación.
 */
export function useMountTime(): number | null {
  return useSyncExternalStore(
    noop,
    () => (mountTime ??= Date.now()),
    () => null,
  );
}

export function clearDeviceState(prefix: string) {
  for (const k of Object.keys(window.localStorage)) if (k.startsWith(prefix)) window.localStorage.removeItem(k);
  cache.clear();
  for (const l of listeners) l();
}
