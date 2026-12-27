/**
 * Junta los resultados de PoseLandmarker, HandLandmarker y FaceLandmarker en un solo cuadro.
 * Viene de PC-01 (`spikes/pc-01-holistic/src/combine.ts`).
 */
import { POSE, type LiveFrame, type Point } from "./types.ts";

export interface HandDetection {
  landmarks: Point[];
  /** "Left" o "Right" según HandLandmarker: mano de la persona si la imagen no va en espejo (1.3.0). */
  label: string;
}

export interface FaceDetection {
  landmarks: Point[];
  blendshapes: number[];
}

interface Hands {
  left: Point[] | null;
  right: Point[] | null;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function byWrist(hands: HandDetection[], leftWrist: Point, rightWrist: Point): Hands {
  const [a, b] = hands.map((h) => h.landmarks);
  if (!b) return dist(a[0], leftWrist) <= dist(a[0], rightWrist) ? { left: a, right: null } : { left: null, right: a };
  const straight = dist(a[0], leftWrist) + dist(b[0], rightWrist);
  const crossed = dist(b[0], leftWrist) + dist(a[0], rightWrist);
  return straight <= crossed ? { left: a, right: b } : { left: b, right: a };
}

function byLabel(hands: HandDetection[]): Hands {
  const out: Hands = { left: null, right: null };
  for (const { label, landmarks } of hands) {
    const wanted = label === "Right" ? "right" : "left";
    const other = wanted === "right" ? "left" : "right";
    out[out[wanted] ? other : wanted] = landmarks;
  }
  return out;
}

/**
 * Decide qué mano es la izquierda y cuál la derecha de la persona.
 * Con pose: la que tenga la muñeca (punto 0) más cerca de la muñeca de la pose.
 * Sin pose: la etiqueta de HandLandmarker.
 */
export function assignHands(hands: HandDetection[], pose: Point[] | null): Hands {
  const two = hands.slice(0, 2);
  if (two.length === 0) return { left: null, right: null };
  if (pose && pose.length > POSE.rightWrist) return byWrist(two, pose[POSE.leftWrist], pose[POSE.rightWrist]);
  return byLabel(two);
}

export function combine(pose: Point[] | null, hands: HandDetection[], face: FaceDetection | null): LiveFrame {
  const { left, right } = assignHands(hands, pose);
  return { pose, face: face?.landmarks ?? null, leftHand: left, rightHand: right, blendshapes: face?.blendshapes ?? [] };
}

/** Corre una tarea solo cada `every` cuadros y reutiliza el último resultado en los demás. */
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
