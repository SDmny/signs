/**
 * PC-04 · Retroalimentación por plantillas (AD-08), igual que `ml/lsm_pc04/dtw.py`.
 *
 * DTW (dynamic time warping, "alineación temporal dinámica") empareja cada cuadro del
 * intento con el cuadro equivalente de la plantilla aunque la persona haya señado más
 * rápido o más lento. Se alinea una vez con manos y trayectoria, y sobre ese camino se
 * mide cada capa por separado para poder decir qué parte falló.
 */
import { FEATURES, RANGES } from "./features.ts";

export const BAND = 16;
const ALIGN_END = 327; // pose + manos
export const LAYERS = {
  manos: [201, 327],
  trayectoria: [0, 201],
  rostro: [328, 379],
} as const;
export type LayerName = keyof typeof LAYERS;
export const LAYER_NAMES = Object.keys(LAYERS) as LayerName[];

export const BROWS = {
  arriba: [3, 4, 5],
  fruncidas: [1, 2],
} as const;
export type BrowKind = keyof typeof BROWS;

export type Grade = "verde" | "amarillo" | "rojo";
export interface LayerThreshold {
  mean: number;
  std: number;
  green: number;
  yellow: number;
}
export interface EntryThresholds {
  layers: Record<LayerName, LayerThreshold>;
  brows: { kind: BrowKind; template: number; message: string };
}

/** Camino de DTW entre la plantilla `a` y el intento `b` (n × FEATURES cada uno). */
export function align(a: Float64Array, b: Float64Array, width = FEATURES, band = BAND): { path: Array<[number, number]>; cost: number } {
  const n = a.length / width;
  const m = b.length / width;
  const cost = (i: number, j: number) => {
    let s = 0;
    const ai = i * width;
    const bj = j * width;
    for (let d = 0; d < ALIGN_END; d++) {
      const x = a[ai + d] - b[bj + d];
      s += x * x;
    }
    return Math.sqrt(s);
  };
  const W = m + 1;
  const acc = new Float64Array((n + 1) * W).fill(Infinity);
  acc[0] = 0;
  for (let i = 1; i <= n; i++) {
    const lo = Math.max(1, i - band);
    const hi = Math.min(m, i + band);
    for (let j = lo; j <= hi; j++) {
      const best = Math.min(acc[(i - 1) * W + j - 1], acc[(i - 1) * W + j], acc[i * W + j - 1]);
      acc[i * W + j] = cost(i - 1, j - 1) + best;
    }
  }
  let i = n;
  let j = m;
  const path: Array<[number, number]> = [[i - 1, j - 1]];
  while (i > 1 || j > 1) {
    const diag = acc[(i - 1) * W + j - 1];
    const up = acc[(i - 1) * W + j];
    const left = acc[i * W + j - 1];
    if (diag <= up && diag <= left) {
      i--;
      j--;
    } else if (up <= left) {
      i--;
    } else {
      j--;
    }
    path.push([i - 1, j - 1]);
  }
  path.reverse();
  return { path, cost: acc[n * W + m] / path.length };
}

/** Distancia por capa: raíz del error cuadrático medio de la capa, promediada sobre el camino. */
export function layerDistances(template: Float64Array, attempt: Float64Array, width = FEATURES): Record<LayerName, number> {
  const { path } = align(template, attempt, width);
  const out = {} as Record<LayerName, number>;
  for (const name of LAYER_NAMES) {
    const [from, to] = LAYERS[name];
    let total = 0;
    for (const [i, j] of path) {
      let s = 0;
      for (let d = from; d < to; d++) {
        const x = template[i * width + d] - attempt[j * width + d];
        s += x * x;
      }
      total += Math.sqrt(s / (to - from));
    }
    out[name] = total / path.length;
  }
  return out;
}

export function browScore(seq: Float64Array, kind: BrowKind, width = FEATURES): number {
  const cols = BROWS[kind].map((k) => RANGES.blend[0] + k);
  const n = seq.length / width;
  let s = 0;
  for (let f = 0; f < n; f++) for (const c of cols) s += seq[f * width + c];
  return s / (n * cols.length);
}

export function grade(dist: number, th: LayerThreshold): Grade {
  if (dist <= th.green) return "verde";
  if (dist <= th.yellow) return "amarillo";
  return "rojo";
}

const LAYER_MESSAGES: Record<LayerName, string> = {
  manos: "Revisa la forma de la mano (configuración).",
  trayectoria: "Revisa el movimiento y el lugar donde haces la seña.",
  rostro: "Revisa la expresión de la cara.",
};

export interface Feedback {
  distances: Record<LayerName, number>;
  grades: Record<LayerName, Grade>;
  brows: { kind: BrowKind; score: number; template: number; ok: boolean };
  messages: string[];
}

/** La regla de cejas: falla si el intento llega a menos de la mitad de lo que muestra la plantilla. */
export function feedback(template: Float64Array, attempt: Float64Array, th: EntryThresholds): Feedback {
  const distances = layerDistances(template, attempt);
  const grades = {} as Record<LayerName, Grade>;
  const messages: string[] = [];
  for (const name of LAYER_NAMES) {
    grades[name] = grade(distances[name], th.layers[name]);
    if (grades[name] === "rojo") messages.push(LAYER_MESSAGES[name]);
  }
  const score = browScore(attempt, th.brows.kind);
  const ok = th.brows.template < 0.05 || score >= 0.5 * th.brows.template;
  if (!ok) messages.unshift(th.brows.message);
  return { distances, grades, brows: { kind: th.brows.kind, score, template: th.brows.template, ok }, messages };
}

/** float16 little-endian → número (las plantillas se guardan así para pesar la mitad). */
export function halfToFloat(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exp = (h >> 10) & 0x1f;
  const frac = h & 0x3ff;
  if (exp === 0) return sign * 2 ** -14 * (frac / 1024);
  if (exp === 31) return frac ? Number.NaN : sign * Infinity;
  return sign * 2 ** (exp - 15) * (1 + frac / 1024);
}

export function decodeF16(bytes: Uint8Array): Float64Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float64Array(bytes.byteLength / 2);
  for (let i = 0; i < out.length; i++) out[i] = halfToFloat(view.getUint16(i * 2, true));
  return out;
}
