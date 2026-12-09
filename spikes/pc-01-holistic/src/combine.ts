/**
 * PC-01 · Modo "modelos separados": junta los resultados de PoseLandmarker,
 * HandLandmarker y FaceLandmarker en la misma forma que da Holistic, para que
 * el medidor, el dibujo y la toma no cambien.
 */
import type { HolisticLike, Point } from "./take.ts";

/** Índices de las muñecas en la pose de MediaPipe (desde el punto de vista de la persona). */
export const LEFT_WRIST = 15;
export const RIGHT_WRIST = 16;

export interface HandDetection {
  landmarks: Point[];
  /** "Left" o "Right" según HandLandmarker: mano de la persona si la imagen no va en espejo (1.3.0). */
  label: string;
}

export interface FaceDetection {
  landmarks: Point[];
  blendshapes: { score: number }[];
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Decide qué mano es la izquierda y cuál la derecha de la persona.
 * Con pose: la que tenga la muñeca (punto 0) más cerca de la muñeca de la pose.
 * Sin pose: la etiqueta de HandLandmarker (nuestra imagen no va en espejo, así que ya es la de la persona).
 */
export function assignHands(hands: HandDetection[], pose: Point[] | null): { left: Point[] | null; right: Point[] | null } {
  const two = hands.slice(0, 2);
  if (two.length === 0) return { left: null, right: null };
  if (pose && pose.length > RIGHT_WRIST) {
    const lw = pose[LEFT_WRIST];
    const rw = pose[RIGHT_WRIST];
    if (two.length === 1) {
      const h = two[0].landmarks;
      return dist(h[0], lw) <= dist(h[0], rw) ? { left: h, right: null } : { left: null, right: h };
    }
    const [a, b] = two.map((h) => h.landmarks);
    const straight = dist(a[0], lw) + dist(b[0], rw);
    const crossed = dist(b[0], lw) + dist(a[0], rw);
    return straight <= crossed ? { left: a, right: b } : { left: b, right: a };
  }
  let left: Point[] | null = null;
  let right: Point[] | null = null;
  for (const h of two) {
    if (h.label === "Left" && !left) left = h.landmarks;
    else if (h.label === "Right" && !right) right = h.landmarks;
    else if (!left) left = h.landmarks;
    else right ??= h.landmarks;
  }
  return { left, right };
}

export function combine(
  pose: { landmarks: Point[]; world: Point[] } | null,
  hands: HandDetection[],
  face: FaceDetection | null,
): HolisticLike {
  const { left, right } = assignHands(hands, pose?.landmarks ?? null);
  return {
    poseLandmarks: pose ? [pose.landmarks] : [],
    poseWorldLandmarks: pose ? [pose.world] : [],
    faceLandmarks: face ? [face.landmarks] : [],
    faceBlendshapes: face && face.blendshapes.length > 0 ? [{ categories: face.blendshapes }] : [],
    leftHandLandmarks: left ? [left] : [],
    rightHandLandmarks: right ? [right] : [],
  };
}

/** Corre el rostro solo cada `every` cuadros y reutiliza el último resultado en los demás. */
export class EveryN<T> {
  private count = 0;
  private last: T | null = null;
  private readonly every: number;

  constructor(every: number) {
    this.every = Math.max(1, Math.floor(every));
  }

  get(run: () => T | null): T | null {
    if (this.count % this.every === 0) this.last = run();
    this.count++;
    return this.last;
  }
}

/** Garantiza marcas de tiempo estrictamente crecientes, como exige detectForVideo. */
export class MonotonicClock {
  private last = -Infinity;

  next(t: number): number {
    this.last = t > this.last ? t : this.last + 1;
    return this.last;
  }
}
