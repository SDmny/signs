/**
 * Calibración de la sesión (AD-08): distancia ceja-ojo con el rostro neutral. Es la referencia
 * contra la que se mide si alguien subió o frunció las cejas.
 */
import type { Point } from "./types.ts";

export const CALIBRATION_MS = 2000;
/** Rostros distintos que hacen falta; en vivo solo se analiza uno de cada 3 cuadros. */
export const MIN_CALIBRATION_FACES = 4;

/** Índices de la malla de 478 puntos: borde superior de cada ceja y las dos comisuras de su ojo. */
const SIDES = [
  { brow: [70, 63, 105, 66, 107], eye: [33, 133] },
  { brow: [300, 293, 334, 296, 336], eye: [263, 362] },
] as const;
const OUTER_CORNERS = [33, 263] as const;

/**
 * Distancia del centro de la ceja al centro del ojo, promedio de los dos lados, dividida entre la
 * distancia de comisura a comisura: así no cambia al acercarse a la cámara. El centro del ojo sale
 * de las comisuras y no de los párpados, para que parpadear no cuente.
 */
export function browEye(face: Point[], aspect: number): number {
  const center = (ids: readonly number[]) => ({
    x: (ids.reduce((sum, i) => sum + face[i].x, 0) / ids.length) * aspect,
    y: ids.reduce((sum, i) => sum + face[i].y, 0) / ids.length,
  });
  const dist = (a: readonly number[], b: readonly number[]) => {
    const [p, q] = [center(a), center(b)];
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  const width = dist([OUTER_CORNERS[0]], [OUTER_CORNERS[1]]);
  if (width < 1e-6) return 0;
  return SIDES.reduce((sum, { brow, eye }) => sum + dist(brow, eye), 0) / SIDES.length / width;
}

/** Igual que `capture.calibration` del esquema de toma. */
export interface Calibration {
  brow_eye: number;
  frames: number;
}

/** Junta rostros neutrales hasta tener 2 s y suficientes muestras. */
export class CalibrationWindow {
  private readonly values: number[] = [];
  private startedAt: number | null = null;
  private last: Point[] | null = null;

  add(at: number, face: Point[] | null, aspect: number): void {
    // El motor en vivo repite el último rostro entre análisis: solo cuenta la primera vez.
    if (!face || face === this.last) return;
    this.startedAt ??= at;
    this.last = face;
    const value = browEye(face, aspect);
    if (value > 0) this.values.push(value);
  }

  /** De 0 a 1. */
  progress(now: number): number {
    if (this.startedAt === null) return 0;
    return Math.min(1, (now - this.startedAt) / CALIBRATION_MS, this.values.length / MIN_CALIBRATION_FACES);
  }

  result(now: number): Calibration | null {
    if (this.progress(now) < 1) return null;
    const mean = this.values.reduce((a, b) => a + b, 0) / this.values.length;
    return { brow_eye: Math.round(mean * 1e4) / 1e4, frames: this.values.length };
  }
}
