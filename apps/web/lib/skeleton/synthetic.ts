/**
 * Esqueleto sintético para la demo: dibuja a una "persona" que hace una seña
 * inventada mientras no existan tomas reales. Usa los mismos índices que
 * MediaPipe (pose de 33 puntos, manos de 21) para que el visor sirva igual
 * cuando lea tomas .lsm.json.gz de verdad.
 *
 * Coordenadas normalizadas de 0 a 1 en x e y, como MediaPipe.
 */
import { rng } from "../data/seed.ts";

export type Point = readonly [number, number];

export interface SkeletonFrame {
  pose: Point[];
  leftHand: Point[] | null;
  rightHand: Point[] | null;
  /** Contorno del rostro, cejas y boca (subconjunto, no los 478 puntos). */
  face: { outline: Point[]; leftBrow: Point[]; rightBrow: Point[]; mouth: Point[] };
}

/** Conexiones de la pose de MediaPipe que se dibujan (solo torso y brazos). */
export const POSE_EDGES: readonly (readonly [number, number])[] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
];

/** Conexiones de la mano de MediaPipe (muñeca 0, pulgar 1-4, índice 5-8…). */
export const HAND_EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

function hashSeed(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/**
 * Mano de 21 puntos desde la muñeca. `angle` es hacia dónde apuntan los dedos
 * (radianes, 0 = arriba) y `curl` de 0 (abierta) a 1 (puño) por dedo.
 */
export function handPoints(wrist: Point, angle: number, curl: readonly number[], size: number, mirror: boolean): Point[] {
  const pts: Point[] = [wrist];
  const s = mirror ? -1 : 1;
  const rot = (dx: number, dy: number): Point => {
    const c = Math.cos(angle);
    const n = Math.sin(angle);
    return [wrist[0] + (dx * c - dy * n) * size * s, wrist[1] + (dx * n + dy * c) * size];
  };
  // Pulgar
  const tc = curl[0];
  pts.push(rot(-0.35, -0.25), rot(-0.6, -0.45 + tc * 0.2), rot(-0.75 + tc * 0.4, -0.6 + tc * 0.35), rot(-0.85 + tc * 0.6, -0.72 + tc * 0.5));
  // Índice, medio, anular, meñique
  const bases = [-0.22, 0, 0.2, 0.38];
  const lengths = [1, 1.08, 1, 0.82];
  bases.forEach((bx, i) => {
    const c = curl[i + 1];
    const len = lengths[i];
    const by = -0.9;
    pts.push(rot(bx, by));
    pts.push(rot(bx, by - 0.4 * len * (1 - c) + 0.1 * c));
    pts.push(rot(bx, by - 0.7 * len * (1 - c) + 0.25 * c));
    pts.push(rot(bx, by - 0.95 * len * (1 - c) + 0.35 * c));
  });
  return pts;
}

function ellipse(cx: number, cy: number, rx: number, ry: number, n: number): Point[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry] as const;
  });
}

export interface SignOptions {
  /** Cejas: 1 arriba (sí/no), -1 fruncidas (qu), 0 neutras. */
  brows?: -1 | 0 | 1;
  frames?: number;
}

/**
 * Genera una seña sintética reproducible a partir de un texto (el id de la
 * entrada): las manos suben desde la pose neutra, hacen un movimiento y bajan.
 */
export function syntheticSign(id: string, { brows = 0, frames = 90 }: SignOptions = {}): SkeletonFrame[] {
  const rand = rng(hashSeed(id));
  const amp = 0.04 + rand() * 0.06;
  const freq = 1 + Math.floor(rand() * 3);
  const twoHands = rand() > 0.4;
  const target: Point = [0.4 + rand() * 0.12, 0.42 + rand() * 0.18];
  const curls = Array.from({ length: 5 }, () => (rand() > 0.5 ? 0.9 : 0.1));
  const out: SkeletonFrame[] = [];

  for (let f = 0; f < frames; f++) {
    const t = f / (frames - 1);
    // 0→1 al subir, 1 en medio, 1→0 al bajar (sube y baja suave).
    const lift = Math.min(1, Math.sin(Math.PI * t) * 1.6);
    const wave = Math.sin(t * Math.PI * 2 * freq) * amp * lift;
    const neutralR: Point = [0.36, 0.92];
    const neutralL: Point = [0.64, 0.92];
    const rw: Point = [neutralR[0] + (target[0] - neutralR[0]) * lift + wave, neutralR[1] + (target[1] - neutralR[1]) * lift + wave * 0.5];
    const lw: Point = [neutralL[0] + (1 - target[0] - neutralL[0]) * lift * (twoHands ? 1 : 0.1) - wave * (twoHands ? 1 : 0), neutralL[1] + (target[1] + 0.05 - neutralL[1]) * lift * (twoHands ? 1 : 0.1)];

    const pose: Point[] = Array.from({ length: 33 }, () => [0.5, 0.5] as const);
    pose[11] = [0.31, 0.5];
    pose[12] = [0.69, 0.5];
    pose[23] = [0.37, 0.98];
    pose[24] = [0.63, 0.98];
    pose[15] = rw;
    pose[16] = lw;
    pose[13] = [Math.min(pose[11][0], rw[0]) - 0.04, (pose[11][1] + rw[1]) / 2 + 0.1];
    pose[14] = [Math.max(pose[12][0], lw[0]) + 0.04, (pose[12][1] + lw[1]) / 2 + 0.1];
    pose[0] = [0.5, 0.26];

    const browLift = brows * 0.02 * lift;
    const faceCx = 0.5;
    const faceCy = 0.25;
    const knit = brows === -1 ? 0.008 * lift : 0;
    const leftBrow: Point[] = [[0.455, 0.2 - browLift], [0.472, 0.193 - browLift + knit], [0.49, 0.2 - browLift + knit]];
    const rightBrow: Point[] = [[0.51, 0.2 - browLift + knit], [0.528, 0.193 - browLift + knit], [0.545, 0.2 - browLift]];
    const mouthOpen = 0.004 + Math.abs(wave) * 0.08;

    out.push({
      pose,
      rightHand: lift > 0.15 ? handPoints(rw, -0.3 + wave * 3, curls, 0.1, false) : null,
      leftHand: twoHands && lift > 0.15 ? handPoints(lw, 0.3 - wave * 3, curls, 0.1, true) : null,
      face: {
        outline: ellipse(faceCx, faceCy, 0.075, 0.12, 28),
        leftBrow,
        rightBrow,
        mouth: ellipse(faceCx, 0.31, 0.025, mouthOpen, 12),
      },
    });
  }
  return out;
}
