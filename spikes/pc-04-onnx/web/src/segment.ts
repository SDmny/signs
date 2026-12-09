/**
 * PC-04 · Segmentación por pose neutra (arquitectura, "Reconocimiento y retroalimentación").
 *
 * Pose neutra = las dos manos abajo (muñeca muy por debajo de los hombros o fuera de cuadro).
 * La seña empieza cuando una mano sube y termina tras 0.5 s de vuelta a la pose neutra;
 * lo que dure menos de 0.4 s se ignora.
 */
import { ASPECT } from "./features.ts";

export interface SegmentOptions {
  /** Cuántos anchos de hombro bajo los hombros cuenta como "mano abajo". */
  drop: number;
  minVisibility: number;
  endHoldMs: number;
  minMs: number;
  maxMs: number;
  /** Cuadros seguidos con la mano arriba para empezar (evita falsos inicios). */
  startFrames: number;
}

export const DEFAULTS: SegmentOptions = {
  drop: 1.4,
  minVisibility: 0.5,
  endHoldMs: 500,
  minMs: 400,
  maxMs: 10_000,
  startFrames: 2,
};

export interface Segment {
  start: number; // primer cuadro con la mano arriba
  end: number; // último cuadro con la mano arriba
  startMs: number;
  endMs: number;
}

/** ¿Alguna mano está arriba en este cuadro? `pose` es la de 33 puntos (x, y, z) y `vis` su visibilidad. */
export function handsUp(pose: ArrayLike<number>, vis: ArrayLike<number>, base: number, visBase: number, opt: SegmentOptions = DEFAULTS): boolean {
  const lx = pose[base + 33] * ASPECT;
  const ly = pose[base + 34];
  const rx = pose[base + 36] * ASPECT;
  const ry = pose[base + 37];
  const width = Math.hypot(lx - rx, ly - ry);
  if (!(width > 1e-6)) return false; // sin pose
  const shoulderY = (ly + ry) / 2;
  for (const wrist of [15, 16]) {
    if (vis[visBase + wrist] < opt.minVisibility) continue;
    const wy = pose[base + wrist * 3 + 1];
    if (wy - shoulderY < opt.drop * width) return true;
  }
  return false;
}

/** Máquina de estados que recibe un cuadro a la vez y avisa cuando termina una seña. */
export class Segmenter {
  private upRun = 0;
  private start = -1;
  private lastUp = -1;
  private lastUpMs = 0;
  private startMs = 0;
  private runStartMs = 0;
  readonly opt: SegmentOptions;

  constructor(opt: Partial<SegmentOptions> = {}) {
    this.opt = { ...DEFAULTS, ...opt };
  }

  get signing(): boolean {
    return this.start >= 0;
  }

  reset(): void {
    this.upRun = 0;
    this.start = -1;
    this.lastUp = -1;
  }

  /** Cuadro `index` en el tiempo `ms`. Devuelve la seña si acaba de terminar. */
  push(index: number, ms: number, up: boolean): Segment | null {
    if (up) {
      this.upRun++;
      if (this.upRun === 1) this.runStartMs = ms;
      if (this.start < 0 && this.upRun >= this.opt.startFrames) {
        this.start = index - this.upRun + 1;
        this.startMs = this.runStartMs;
      }
      this.lastUp = index;
      this.lastUpMs = ms;
      if (this.start >= 0 && ms - this.startMs >= this.opt.maxMs) return this.finish();
      return null;
    }
    this.upRun = 0;
    if (this.start >= 0 && ms - this.lastUpMs >= this.opt.endHoldMs) return this.finish();
    return null;
  }

  /** Cierra la seña en curso (también lo usa el botón manual). */
  finish(): Segment | null {
    if (this.start < 0) return null;
    const seg = { start: this.start, end: this.lastUp, startMs: this.startMs, endMs: this.lastUpMs };
    this.reset();
    return seg.endMs - seg.startMs >= this.opt.minMs && seg.end > seg.start ? seg : null;
  }
}

/** Segmenta una toma completa (Studio) y devuelve la seña más larga, o null. */
export function segmentTake(
  src: { frameCount: number; timestampsMs: ArrayLike<number>; pose: ArrayLike<number>; poseVisibility: ArrayLike<number> },
  opt: Partial<SegmentOptions> = {},
): Segment | null {
  const seg = new Segmenter(opt);
  let best: Segment | null = null;
  const consider = (s: Segment | null) => {
    if (s && (!best || s.end - s.start > best.end - best.start)) best = s;
  };
  for (let f = 0; f < src.frameCount; f++) {
    consider(seg.push(f, src.timestampsMs[f], handsUp(src.pose, src.poseVisibility, f * 99, f * 33, seg.opt)));
  }
  consider(seg.finish());
  return best;
}
