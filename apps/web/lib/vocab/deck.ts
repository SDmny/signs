/**
 * Mazos y tarjetas del modo vocabulario (Épica 3).
 * - Un mazo por paquete con sus señas sueltas y las que usan sus frases.
 * - Tarjeta de reconocimiento: video maestro y cuatro opciones; los distractores
 *   salen de la misma categoría para que no sea obvio.
 */
import type { Entry } from "../domain/types.ts";

export type CardMode = "reconocimiento" | "produccion";

export interface VocabCard {
  id: string;
  entryId: string;
  mode: CardMode;
}

export function deckEntries(entries: readonly Entry[], packageId: string): Entry[] {
  const inPackage = entries.filter((e) => e.packageId === packageId);
  const used = new Set(inPackage.filter((e) => e.kind === "phrase").flatMap((e) => e.signIds));
  const signs = entries.filter((e) => e.kind === "sign" && e.category !== "Otra cosa" && (e.packageId === packageId || used.has(e.id)));
  return [...new Map(signs.map((s) => [s.id, s])).values()];
}

export function buildDeck(entries: readonly Entry[], packageId: string): VocabCard[] {
  return deckEntries(entries, packageId).flatMap((e) => [
    { id: `${e.id}:reconocimiento`, entryId: e.id, mode: "reconocimiento" as const },
    { id: `${e.id}:produccion`, entryId: e.id, mode: "produccion" as const },
  ]);
}

/** Baraja con un generador dado (Fisher-Yates), para poder probarlo con semilla. */
export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Cuatro opciones: la correcta y tres de la misma categoría. Si la categoría
 * tiene menos de cuatro, se completa con otras señas del mazo.
 */
export function recognitionOptions(target: Entry, pool: readonly Entry[], rand: () => number, count = 4): Entry[] {
  const others = pool.filter((e) => e.id !== target.id);
  const same = shuffle(others.filter((e) => e.category === target.category), rand);
  const rest = shuffle(others.filter((e) => e.category !== target.category), rand);
  const distractors = [...same, ...rest].slice(0, count - 1);
  return shuffle([target, ...distractors], rand);
}
