/**
 * PC-04 · Normalización v1 y rasgos f1 (AD-06). Debe dar exactamente lo mismo que
 * `ml/lsm_pc04/features.py`; la prueba de paridad lo compara con tolerancia 1e-5.
 *
 * Por cuadro, 381 valores: pose de cintura arriba (75), manos en marco del cuerpo
 * (63 + 63), manos en marco local (63 + 63), 52 blendshapes y 2 máscaras de mano.
 * Luego cada seña se remuestrea a 64 cuadros igualmente espaciados en el tiempo.
 */
import type { RawTake } from "../../../pc-03-codec/codec.ts";

export const NORM_VERSION = "v1";
export const FEATURE_VERSION = "f1";
/** La prueba captura siempre a 640 × 480: x y z se multiplican por 4/3. */
export const ASPECT = 4 / 3;
export const UPPER_POSE = 25;
export const FEATURES = 381;
export const FRAMES = 64;
const EPS = 1e-6;

export const RANGES = {
  pose: [0, 75],
  leftBody: [75, 138],
  rightBody: [138, 201],
  leftLocal: [201, 264],
  rightLocal: [264, 327],
  blend: [327, 379],
} as const;
export const MASK_LEFT = 379;
export const MASK_RIGHT = 380;

/** Lo que los rasgos necesitan de una toma (el `RawTake` del codec lo cumple). */
export type FrameSource = Pick<
  RawTake,
  "frameCount" | "timestampsMs" | "pose" | "leftHand" | "rightHand" | "faceBlendshapes" | "mask"
>;

/** Centro (x, y, z) y escala del cuerpo por cuadro; los cuadros sin pose usan el último válido. */
export function bodyFrame(pose: ArrayLike<number>, start: number, count: number): { center: Float64Array; scale: Float64Array } {
  const center = new Float64Array(count * 3);
  const scale = new Float64Array(count);
  const valid: boolean[] = [];
  for (let f = 0; f < count; f++) {
    const b = (start + f) * 33 * 3;
    const lx = pose[b + 33] * ASPECT; // punto 11
    const ly = pose[b + 34];
    const lz = pose[b + 35] * ASPECT;
    const rx = pose[b + 36] * ASPECT; // punto 12
    const ry = pose[b + 37];
    const rz = pose[b + 38] * ASPECT;
    center[f * 3] = (lx + rx) / 2;
    center[f * 3 + 1] = (ly + ry) / 2;
    center[f * 3 + 2] = (lz + rz) / 2;
    scale[f] = Math.hypot(lx - rx, ly - ry);
    valid.push(scale[f] > EPS);
  }
  const first = valid.indexOf(true);
  if (first < 0) {
    center.fill(0);
    scale.fill(1);
    return { center, scale };
  }
  let last = first;
  for (let f = 0; f < count; f++) {
    if (valid[f]) last = f;
    const src = f < first ? first : last;
    if (src !== f) {
      center[f * 3] = center[src * 3];
      center[f * 3 + 1] = center[src * 3 + 1];
      center[f * 3 + 2] = center[src * 3 + 2];
      scale[f] = scale[src];
    }
  }
  return { center, scale };
}

function handBody(hand: ArrayLike<number>, frame: number, cx: number, cy: number, s: number, out: Float64Array, at: number) {
  const b = frame * 63;
  for (let p = 0; p < 21; p++) {
    out[at + p * 3] = (hand[b + p * 3] * ASPECT - cx) / s;
    out[at + p * 3 + 1] = (hand[b + p * 3 + 1] - cy) / s;
    out[at + p * 3 + 2] = (hand[b + p * 3 + 2] * ASPECT) / s; // z de la mano ya es relativa a su muñeca
  }
}

function handLocal(hand: ArrayLike<number>, frame: number, out: Float64Array, at: number) {
  const b = frame * 63;
  const wx = hand[b] * ASPECT;
  const wy = hand[b + 1];
  const wz = hand[b + 2] * ASPECT;
  const dx = hand[b + 27] * ASPECT - wx; // punto 9: nudillo del dedo medio
  const dy = hand[b + 28] - wy;
  const dz = hand[b + 29] * ASPECT - wz;
  const ref = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (!(ref > EPS)) return; // se queda en 0
  for (let p = 0; p < 21; p++) {
    out[at + p * 3] = (hand[b + p * 3] * ASPECT - wx) / ref;
    out[at + p * 3 + 1] = (hand[b + p * 3 + 1] - wy) / ref;
    out[at + p * 3 + 2] = (hand[b + p * 3 + 2] * ASPECT - wz) / ref;
  }
}

/** Rasgos f1 por cuadro de los cuadros [start, end] (inclusive): (cuadros × 381) en float64. */
export function frameFeatures(src: FrameSource, start = 0, end = src.frameCount - 1): Float64Array {
  const count = Math.max(0, end - start + 1);
  const out = new Float64Array(count * FEATURES);
  const { center, scale } = bodyFrame(src.pose, start, count);
  for (let k = 0; k < count; k++) {
    const f = start + k;
    const row = k * FEATURES;
    const cx = center[k * 3];
    const cy = center[k * 3 + 1];
    const cz = center[k * 3 + 2];
    const s = scale[k];
    const pb = f * 33 * 3;
    const hasPose =
      Math.abs(src.pose[pb + 33]) + Math.abs(src.pose[pb + 34]) + Math.abs(src.pose[pb + 35]) +
        (Math.abs(src.pose[pb + 36]) + Math.abs(src.pose[pb + 37]) + Math.abs(src.pose[pb + 38])) > 0;
    if (hasPose) {
      for (let p = 0; p < UPPER_POSE; p++) {
        out[row + p * 3] = (src.pose[pb + p * 3] * ASPECT - cx) / s;
        out[row + p * 3 + 1] = (src.pose[pb + p * 3 + 1] - cy) / s;
        out[row + p * 3 + 2] = (src.pose[pb + p * 3 + 2] * ASPECT - cz) / s;
      }
    }
    if (src.mask.left_hand[f]) {
      handBody(src.leftHand, f, cx, cy, s, out, row + RANGES.leftBody[0]);
      handLocal(src.leftHand, f, out, row + RANGES.leftLocal[0]);
      out[row + MASK_LEFT] = 1;
    }
    if (src.mask.right_hand[f]) {
      handBody(src.rightHand, f, cx, cy, s, out, row + RANGES.rightBody[0]);
      handLocal(src.rightHand, f, out, row + RANGES.rightLocal[0]);
      out[row + MASK_RIGHT] = 1;
    }
    if (src.mask.face[f]) {
      for (let i = 0; i < 52; i++) out[row + RANGES.blend[0] + i] = src.faceBlendshapes[f * 52 + i];
    }
  }
  return out;
}

/** Interpolación lineal en el tiempo a `n` cuadros igualmente espaciados. */
export function resample(feats: Float64Array, timestamps: ArrayLike<number>, n = FRAMES, width = FEATURES): Float64Array {
  const f = feats.length / width;
  const out = new Float64Array(n * width);
  if (f === 0) return out;
  const t0 = timestamps[0];
  const t1 = timestamps[f - 1];
  if (f === 1 || t1 <= t0) {
    for (let k = 0; k < n; k++) out.set(feats.subarray(0, width), k * width);
    return out;
  }
  let i = 0;
  for (let k = 0; k < n; k++) {
    const t = t0 + ((t1 - t0) * k) / (n - 1);
    while (i < f - 1 && timestamps[i + 1] <= t) i++;
    const j = Math.min(Math.max(i, 0), f - 2);
    const span = timestamps[j + 1] - timestamps[j];
    let w = span > 0 ? (t - timestamps[j]) / span : 0;
    w = Math.min(Math.max(w, 0), 1);
    const a = j * width;
    const b = (j + 1) * width;
    for (let d = 0; d < width; d++) out[k * width + d] = feats[a + d] * (1 - w) + feats[b + d] * w;
  }
  return out;
}

/** Entrada del modelo para los cuadros [start, end]: 64 × 381 en float32. */
export function featuresF1(src: FrameSource, start = 0, end = src.frameCount - 1): Float32Array {
  const feats = frameFeatures(src, start, end);
  const ts = Array.from({ length: end - start + 1 }, (_, k) => src.timestampsMs[start + k]);
  return Float32Array.from(resample(feats, ts));
}
