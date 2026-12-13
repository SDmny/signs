/**
 * Tomas sintéticas reproducibles (con semilla) para pruebas y para las tomas
 * doradas de `fixtures/golden/`. Misma forma que la salida de MediaPipe; los
 * valores no son señas reales. Adaptado de PC-03 (`spikes/pc-03-codec/synthetic.ts`).
 */
import type { TakeMeta } from "./take.ts";
import { BLENDSHAPES, POINTS, type RawHandTake, type RawHolisticTake } from "./take.ts";

/** Generador pseudoaleatorio con semilla (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function template(rand: () => number, count: number, w: number, h: number): number[] {
  const pts: number[] = [];
  for (let i = 0; i < count; i++) pts.push((rand() - 0.5) * w, (rand() - 0.5) * h, (rand() - 0.5) * 0.05);
  return pts;
}

function fill(dst: Float64Array, tpl: number[], n: number, f: number, cx: number, cy: number, jitter: () => number): void {
  for (let p = 0; p < n; p++) {
    const i = (f * n + p) * 3;
    dst[i] = cx + tpl[p * 3] + jitter();
    dst[i + 1] = cy + tpl[p * 3 + 1] + jitter();
    dst[i + 2] = tpl[p * 3 + 2] + jitter();
  }
}

function timestamps(frames: number, fps: number, rand: () => number): Uint32Array {
  const ts = new Uint32Array(frames);
  for (let f = 1; f < frames; f++) ts[f] = Math.round(f * (1000 / fps) + (rand() - 0.5) * 6);
  return ts;
}

/** Frase: cuerpo y cabeza casi quietos, manos que suben, señan y bajan; temblor de ±0.002. */
export function syntheticHolistic(frames = 100, fps = 20, seed = 42): RawHolisticTake {
  const rand = rng(seed);
  const jitter = () => (rand() - 0.5) * 0.004;
  const take: RawHolisticTake = {
    kind: "holistic",
    frameCount: frames,
    timestampsMs: timestamps(frames, fps, rand),
    pose: new Float64Array(frames * POINTS.pose * 3),
    poseWorld: new Float64Array(frames * POINTS.pose * 3),
    poseVisibility: new Float64Array(frames * POINTS.pose),
    face: new Float64Array(frames * POINTS.face * 3),
    faceBlendshapes: new Float64Array(frames * BLENDSHAPES),
    leftHand: new Float64Array(frames * POINTS.hand * 3),
    rightHand: new Float64Array(frames * POINTS.hand * 3),
    mask: { face: [], left_hand: [], right_hand: [] },
    normPerFrame: new Float32Array(frames * 3),
  };
  const poseT = template(rand, POINTS.pose, 0.5, 0.8);
  const faceT = template(rand, POINTS.face, 0.16, 0.22);
  const handT = template(rand, POINTS.hand, 0.08, 0.1);
  const blendBase = Array.from({ length: BLENDSHAPES }, () => rand() * 0.3);
  const edge = Math.round(frames * 0.1);

  for (let f = 0; f < frames; f++) {
    const t = f / fps;
    const bodyX = 0.5 + 0.01 * Math.sin(t * 1.3);
    const bodyY = 0.55;
    const handsUp = f >= edge && f < frames - edge;
    take.mask.face.push(f % 17 !== 5); // el rostro se pierde un cuadro de vez en cuando
    take.mask.left_hand.push(handsUp && f % 11 !== 3);
    take.mask.right_hand.push(handsUp);
    fill(take.pose, poseT, POINTS.pose, f, bodyX, bodyY, jitter);
    fill(take.face, faceT, POINTS.face, f, bodyX + 0.005 * Math.sin(t * 2.1), 0.3, jitter);
    if (handsUp) {
      fill(take.leftHand, handT, POINTS.hand, f, 0.38 + 0.08 * Math.sin(t * 3), 0.45 + 0.06 * Math.cos(t * 2.4), jitter);
      fill(take.rightHand, handT, POINTS.hand, f, 0.62 + 0.1 * Math.sin(t * 2.7 + 1), 0.42 + 0.07 * Math.sin(t * 3.3), jitter);
    }
    for (let p = 0; p < POINTS.pose; p++) {
      const i = (f * POINTS.pose + p) * 3;
      take.poseWorld[i] = (take.pose[i] - bodyX) * 1.7;
      take.poseWorld[i + 1] = (take.pose[i + 1] - bodyY) * 1.7;
      take.poseWorld[i + 2] = take.pose[i + 2] * 1.7;
      take.poseVisibility[f * POINTS.pose + p] = 0.9 + rand() * 0.1;
    }
    for (let b = 0; b < BLENDSHAPES; b++) {
      const v = blendBase[b] + 0.1 * Math.sin(t * (1 + b / 10)) + jitter();
      take.faceBlendshapes[f * BLENDSHAPES + b] = Math.min(1, Math.max(0, v));
    }
    take.normPerFrame.set([bodyX, bodyY - 0.15, 0.22], f * 3);
  }
  return take;
}

/** Repetición de una letra: la mano sube, se sostiene con temblor y baja. */
export function syntheticHand(frames = 18, fps = 15, seed = 7): RawHandTake {
  const rand = rng(seed);
  const jitter = () => (rand() - 0.5) * 0.004;
  const take: RawHandTake = {
    kind: "hand",
    frameCount: frames,
    timestampsMs: timestamps(frames, fps, rand),
    hand: new Float64Array(frames * POINTS.hand * 3),
    mask: { hand: [] },
    normPerFrame: new Float32Array(frames * 3),
  };
  const handT = template(rand, POINTS.hand, 0.1, 0.12);
  for (let f = 0; f < frames; f++) {
    const seen = f > 0 && f < frames - 1;
    take.mask.hand.push(seen);
    if (seen) fill(take.hand, handT, POINTS.hand, f, 0.6, 0.5 - 0.02 * Math.sin(f / 3), jitter);
    take.normPerFrame.set([0.5, 0.4, 0.22], f * 3);
  }
  return take;
}

export function syntheticMeta(kind: "phrase" | "fingerspelling", sampleId: string, fps: number): TakeMeta {
  const fingerspelling = kind === "fingerspelling";
  return {
    sample_id: sampleId,
    provenance: "demo",
    entry: fingerspelling
      ? { entry_id: "letra-a", variant_id: "letra-a-v1", kind, gloss: "A", segments: [{ gloss: "A", start_frame: 1, end_frame: 16 }] }
      : { entry_id: "phr_urg_001", variant_id: "phr_urg_001-v1", kind, gloss: "TU NOMBRE CUÁL", segments: [{ gloss: "TU NOMBRE CUÁL", start_frame: 10, end_frame: 89 }] },
    signer: { signer_id: "signer-demo", profile: "autor_beta", region: "MX-BETA", dominant_hand: "right", consent_id: "consent-demo" },
    capture: {
      captured_at: "2026-12-13T00:00:00Z",
      session_id: "sesion-sintetica-1",
      device: { width: 640, height: 480, label: "sintética" },
      extractor: { name: fingerspelling ? "mediapipe-hand-tasks-vision" : "mediapipe-holistic-tasks-vision", version: "1.3.0", fps },
      ...(fingerspelling ? {} : { calibration: { brow_eye: 0.052, frames: 40 } }),
    },
    norm_version: "v1",
    quality: fingerspelling ? { hand_detected_ratio: 0.89 } : { face_detected_ratio: 0.94, left_hand_detected_ratio: 0.73, right_hand_detected_ratio: 0.8 },
  };
}
