/**
 * PC-06 · Vocabulario del paquete "Deletreo y números" (frases-beta.md).
 *
 * - 27 letras (A-Z y Ñ). J, K, Ñ, Q, X y Z llevan movimiento.
 * - Letras dobles (LL, RR...): la misma forma arrastrada a un lado. No son clases
 *   del modelo: se graban para entrenar y calibrar el modificador "doble".
 * - Números: del 0 al 19 tienen seña propia; desde el 20, decenas (20, 30... 90).
 * - "_" es la clase "nada": subir o bajar la mano, transiciones entre letras.
 */

export const LETTERS = [..."ABCDEFGHIJKLMNÑOPQRSTUVWXYZ"] as const;
export const MOVING_LETTERS = new Set(["J", "K", "Ñ", "Q", "X", "Z"]);
/** Las 8 letras que más se duplican en español y en nombres (se graban dobles). */
export const DOUBLE_LETTERS = ["L", "R", "C", "E", "O", "N", "S", "Z"] as const;
export const NUMBERS = [
  ...Array.from({ length: 20 }, (_, i) => String(i)),
  ...Array.from({ length: 8 }, (_, i) => String((i + 2) * 10)),
];
export const NONE = "_";

export type Mode = "deletreo" | "numero";

/** Clases del modelo, en orden fijo: letras, números y "nada". */
export const CLASSES: readonly string[] = [...LETTERS, ...NUMBERS, NONE];

/** Lo que se graba: una entrada por letra, por letra doble y por número. */
export interface Entry {
  id: string; // "A", "doble:L", "31"...
  label: string; // clase con la que se entrena ("doble:L" se entrena como "L")
  kind: "letra" | "doble" | "numero";
  text: string; // cómo se ve en pantalla
}

export const ENTRIES: readonly Entry[] = [
  ...LETTERS.map((l): Entry => ({ id: l, label: l, kind: "letra", text: l })),
  ...DOUBLE_LETTERS.map((l): Entry => ({ id: `doble:${l}`, label: l, kind: "doble", text: `${l}${l}` })),
  ...NUMBERS.map((n): Entry => ({ id: n, label: n, kind: "numero", text: n })),
];

export function entryById(id: string): Entry | undefined {
  return ENTRIES.find((e) => e.id === id);
}

export function isLetter(c: string): boolean {
  return (LETTERS as readonly string[]).includes(c);
}

export function isNumber(c: string): boolean {
  return NUMBERS.includes(c);
}

/** Clases que puede dar el modelo en cada modo (siempre incluye "nada"). */
export function allowedClasses(mode: Mode): boolean[] {
  return CLASSES.map((c) => c === NONE || (mode === "deletreo" ? isLetter(c) : isNumber(c)));
}

export function modeOf(label: string): Mode | null {
  if (isLetter(label)) return "deletreo";
  if (isNumber(label)) return "numero";
  return null;
}

/** Separa un texto esperado en letras: "Llanos" -> ["L", "L", "A", "N", "O", "S"]. */
export function spell(text: string): string[] {
  return [...text.normalize("NFC").toUpperCase()].filter(isLetter);
}
