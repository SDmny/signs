/**
 * PC-01 · Medidor de rendimiento: fps, latencia y detección por capa.
 * Funciones puras, sin DOM, para poder probarlas con node --test.
 */

export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/** Percentil por rango más cercano (p de 0 a 100). */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

/** Qué detectó MediaPipe en un cuadro. */
export interface FrameDetections {
  pose: boolean;
  face: boolean;
  leftHand: boolean;
  rightHand: boolean;
  points: number; // puntos recibidos en el cuadro (553 si están las cuatro capas)
  blendshapes: number; // 52 si hay rostro
}

export interface Summary {
  durationS: number;
  frames: number;
  fpsMean: number; // media de los fps de cada segundo completo
  fpsP5: number; // percentil 5: el peor 5 % de los segundos
  latencyMeanMs: number; // tiempo de detectForVideo por cuadro
  latencyP95Ms: number;
  cameraFps: number; // cuadros que entregó la cámara por segundo
  poseRatio: number;
  faceRatio: number;
  leftHandRatio: number;
  rightHandRatio: number;
  maxPoints: number;
  maxBlendshapes: number;
}

/**
 * Acumula cuadros. Los fps se cuentan por segundo completo (cubetas de 1 s)
 * para poder sacar la media y el percentil 5; los fps "en vivo" son la media
 * de los últimos 10 s, como pide el ticket.
 */
export class Meter {
  private startMs: number | null = null;
  private lastMs = 0;
  private readonly frameTimes: number[] = [];
  private readonly latencies: number[] = [];
  private readonly buckets: number[] = [];
  private cameraFrames = 0;
  private counts = { pose: 0, face: 0, leftHand: 0, rightHand: 0 };
  private maxPoints = 0;
  private maxBlendshapes = 0;

  private readonly liveWindowMs: number;

  constructor(liveWindowMs = 10_000) {
    this.liveWindowMs = liveWindowMs;
  }

  /** Registra un cuadro procesado. `cameraFramesSinceLast` sale de requestVideoFrameCallback. */
  addFrame(nowMs: number, latencyMs: number, det: FrameDetections, cameraFramesSinceLast = 1): void {
    this.startMs ??= nowMs;
    this.lastMs = nowMs;
    const bucket = Math.floor((nowMs - this.startMs) / 1000);
    while (this.buckets.length <= bucket) this.buckets.push(0);
    this.buckets[bucket]++;
    this.frameTimes.push(nowMs);
    this.latencies.push(latencyMs);
    this.cameraFrames += cameraFramesSinceLast;
    if (det.pose) this.counts.pose++;
    if (det.face) this.counts.face++;
    if (det.leftHand) this.counts.leftHand++;
    if (det.rightHand) this.counts.rightHand++;
    this.maxPoints = Math.max(this.maxPoints, det.points);
    this.maxBlendshapes = Math.max(this.maxBlendshapes, det.blendshapes);
  }

  get frames(): number {
    return this.frameTimes.length;
  }

  get elapsedMs(): number {
    return this.startMs === null ? 0 : this.lastMs - this.startMs;
  }

  /** fps medidos sobre la ventana en vivo (por defecto los últimos 10 s). */
  liveFps(): number {
    const n = this.frameTimes.length;
    if (n < 2) return 0;
    const from = this.lastMs - this.liveWindowMs;
    let first = n - 1;
    while (first > 0 && this.frameTimes[first - 1] >= from) first--;
    const span = this.frameTimes[n - 1] - this.frameTimes[first];
    return span > 0 ? ((n - 1 - first) * 1000) / span : 0;
  }

  /** Latencia media de los últimos `n` cuadros. */
  recentLatency(n = 30): number {
    return mean(this.latencies.slice(-n));
  }

  summary(): Summary {
    const frames = this.frames;
    // La última cubeta casi nunca es un segundo completo: no cuenta para fps.
    const full = this.buckets.length > 1 ? this.buckets.slice(0, -1) : this.buckets;
    const durationS = this.elapsedMs / 1000;
    const ratio = (k: number) => (frames === 0 ? 0 : k / frames);
    return {
      durationS,
      frames,
      fpsMean: mean(full),
      fpsP5: percentile(full, 5),
      latencyMeanMs: mean(this.latencies),
      latencyP95Ms: percentile(this.latencies, 95),
      cameraFps: durationS > 0 ? this.cameraFrames / durationS : 0,
      poseRatio: ratio(this.counts.pose),
      faceRatio: ratio(this.counts.face),
      leftHandRatio: ratio(this.counts.leftHand),
      rightHandRatio: ratio(this.counts.rightHand),
      maxPoints: this.maxPoints,
      maxBlendshapes: this.maxBlendshapes,
    };
  }
}
