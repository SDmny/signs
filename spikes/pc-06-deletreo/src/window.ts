/**
 * PC-06 · Ventana corta de cuadros convertida en un vector de rasgos.
 *
 * El clasificador no ve cuadros sueltos sino los últimos `windowMs` (0.45 s por
 * defecto), remuestreados por tiempo a `steps` instantes. Así:
 * - una letra quieta se ve igual en todos los instantes,
 * - una letra con movimiento (J, Z...) deja su trayectoria en la ventana,
 * - da igual si la cámara va a 30 fps al grabar y a 12 fps en vivo.
 *
 * Por instante: forma de la mano (63) + posición de la muñeca respecto a la del
 * último instante, en palmas (2). Total: steps × 65 (260 con los valores por defecto).
 */
import { HAND_VALUES, palmSize, shape, wrist, type HandFrame } from "./hand.ts";

export interface WindowOptions {
  windowMs: number;
  steps: number;
}

// Ronda 1 de SD (2026-12-09), palabras armadas con sus repeticiones: 0.45 s y 4 instantes = 39 de 60;
// 0.6 s = 23 de 60 (la ventana larga arrastra la letra anterior); 0.3 s pierde el movimiento de la Ñ.
export const DEFAULT_WINDOW: WindowOptions = { windowMs: 450, steps: 4 };
export const STEP_VALUES = HAND_VALUES + 2;

export function featureSize(opts: WindowOptions = DEFAULT_WINDOW): number {
  return opts.steps * STEP_VALUES;
}

/** Puntos de la mano en el instante t, interpolando entre los dos cuadros vecinos con mano. */
function sampleAt(seen: HandFrame[], t: number, out: number[]): void {
  // `seen` va en orden de tiempo y todos tienen lm.
  if (t <= seen[0].t) return copy(seen[0].lm!, out);
  const last = seen.at(-1)!;
  if (t >= last.t) return copy(last.lm!, out);
  let i = 1;
  while (seen[i].t < t) i++;
  const a = seen[i - 1];
  const b = seen[i];
  const w = (t - a.t) / Math.max(1e-9, b.t - a.t);
  for (let k = 0; k < HAND_VALUES; k++) out[k] = a.lm![k] * (1 - w) + b.lm![k] * w;
}

function copy(src: number[], out: number[]): void {
  for (let k = 0; k < HAND_VALUES; k++) out[k] = src[k];
}

/**
 * Rasgos de la ventana que termina en el cuadro `end`. Devuelve null si en ese
 * cuadro no se ve la mano o si la mano faltó en más de la mitad de la ventana.
 */
export function windowFeatures(frames: HandFrame[], end: number, opts: WindowOptions = DEFAULT_WINDOW): Float32Array | null {
  const last = frames[end];
  if (!last?.lm) return null;
  const tStart = last.t - opts.windowMs;
  const seen: HandFrame[] = [];
  let total = 0;
  for (let i = end; i >= 0 && frames[i].t >= tStart; i--) {
    total++;
    if (frames[i].lm) seen.push(frames[i]);
  }
  if (seen.length * 2 < total) return null;
  seen.reverse();

  const out = new Float32Array(featureSize(opts));
  const palm = Math.max(1e-6, palmSize(last.lm));
  const [ex, ey] = wrist(last.lm);
  const lm = new Array<number>(HAND_VALUES);
  for (let s = 0; s < opts.steps; s++) {
    const t = opts.steps === 1 ? last.t : tStart + (opts.windowMs * s) / (opts.steps - 1);
    sampleAt(seen, t, lm);
    const base = s * STEP_VALUES;
    shape(lm, out, base);
    const [wx, wy] = wrist(lm);
    out[base + HAND_VALUES] = (wx - ex) / palm;
    out[base + HAND_VALUES + 1] = (wy - ey) / palm;
  }
  return out;
}
