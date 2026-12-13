/**
 * Normalización v1 y rasgos f1 (AD-06). Debe dar lo mismo que `ml/lsm_ml/norm.py`
 * dentro de 1e-5: lo comprueba la prueba de contrato sobre `fixtures/golden/` (INV-9).
 *
 * Viene de PC-04 (`spikes/pc-04-onnx/web/src/features.ts`) con un cambio: la relación
 * de aspecto ya no es 4/3 fija, sale de `capture.device` de cada toma (PC-04, hallazgo 4).
 *
 * Por cuadro, 381 valores: pose de cintura arriba (75), manos en marco del cuerpo
 * (63 + 63), manos en marco local (63 + 63), 52 blendshapes y 2 máscaras de mano.
 * Luego la seña se remuestrea a 64 cuadros igualmente espaciados en el tiempo.
 */
import type { RawHolisticTake } from "@signs/codec";
import type { CaptureDevice } from "@signs/schema";

export { NORM_VERSION, FEATURE_VERSION } from "@signs/schema";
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

/** Lo que los rasgos necesitan de una toma. */
export type FrameSource = Pick<RawHolisticTake, "frameCount" | "timestampsMs" | "pose" | "leftHand" | "rightHand" | "faceBlendshapes" | "mask">;

/**
 * MediaPipe da x e y de 0 a 1 en ancho y en alto: en 640 × 480 una unidad horizontal
 * mide 4/3 de una vertical. Se multiplica x (y z, que va en la escala de x) por ancho/alto.
 */
export function aspectOf(device: CaptureDevice): number {
  if (!(device.width > 0 && device.height > 0)) throw new Error("capture.device necesita width y height positivos");
  return device.width / device.height;
}

/** Centro (x, y, z) y escala del cuerpo por cuadro; los cuadros sin pose usan el último válido. */
export function bodyFrame(pose: ArrayLike<number>, aspect: number, start: number, count: number): { center: Float64Array; scale: Float64Array } {
  const center = new Float64Array(count * 3);
  const scale = new Float64Array(count);
  const valid: boolean[] = [];
  for (let f = 0; f < count; f++) {
    const b = (start + f) * 99;
    const lx = pose[b + 33] * aspect; // punto 11: hombro izquierdo
    const ly = pose[b + 34];
    const lz = pose[b + 35] * aspect;
    const rx = pose[b + 36] * aspect; // punto 12: hombro derecho
    const ry = pose[b + 37];
    const rz = pose[b + 38] * aspect;
    center.set([(lx + rx) / 2, (ly + ry) / 2, (lz + rz) / 2], f * 3);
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
      center.copyWithin(f * 3, src * 3, src * 3 + 3);
      scale[f] = scale[src];
    }
  }
  return { center, scale };
}

function handBody(hand: ArrayLike<number>, frame: number, aspect: number, cx: number, cy: number, s: number, out: Float64Array, at: number): void {
  const b = frame * 63;
  for (let p = 0; p < 21; p++) {
    out[at + p * 3] = (hand[b + p * 3] * aspect - cx) / s;
    out[at + p * 3 + 1] = (hand[b + p * 3 + 1] - cy) / s;
    out[at + p * 3 + 2] = (hand[b + p * 3 + 2] * aspect) / s; // z de la mano ya es relativa a su muñeca
  }
}

/** Mano en su propio marco: origen en la muñeca, escala = muñeca a nudillo del dedo medio. */
export function handLocal(hand: ArrayLike<number>, frame: number, aspect: number, out: Float64Array, at: number): void {
  const b = frame * 63;
  const wx = hand[b] * aspect;
  const wy = hand[b + 1];
  const wz = hand[b + 2] * aspect;
  const dx = hand[b + 27] * aspect - wx; // punto 9
  const dy = hand[b + 28] - wy;
  const dz = hand[b + 29] * aspect - wz;
  const ref = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (!(ref > EPS)) return; // se queda en 0
  for (let p = 0; p < 21; p++) {
    out[at + p * 3] = (hand[b + p * 3] * aspect - wx) / ref;
    out[at + p * 3 + 1] = (hand[b + p * 3 + 1] - wy) / ref;
    out[at + p * 3 + 2] = (hand[b + p * 3 + 2] * aspect - wz) / ref;
  }
}

/** Rasgos f1 por cuadro de los cuadros [start, end] (inclusive): (cuadros × 381) en float64. */
export function frameFeatures(src: FrameSource, device: CaptureDevice, start = 0, end = src.frameCount - 1): Float64Array {
  const aspect = aspectOf(device);
  const count = Math.max(0, end - start + 1);
  const out = new Float64Array(count * FEATURES);
  const { center, scale } = bodyFrame(src.pose, aspect, start, count);
  for (let k = 0; k < count; k++) {
    const f = start + k;
    const row = k * FEATURES;
    const [cx, cy, cz] = center.subarray(k * 3, k * 3 + 3);
    const s = scale[k];
    const pb = f * 99;
    let shoulders = 0;
    for (let i = 33; i < 39; i++) shoulders += Math.abs(src.pose[pb + i]);
    if (shoulders > 0) {
      for (let p = 0; p < UPPER_POSE; p++) {
        out[row + p * 3] = (src.pose[pb + p * 3] * aspect - cx) / s;
        out[row + p * 3 + 1] = (src.pose[pb + p * 3 + 1] - cy) / s;
        out[row + p * 3 + 2] = (src.pose[pb + p * 3 + 2] * aspect - cz) / s;
      }
    }
    if (src.mask.left_hand[f]) {
      handBody(src.leftHand, f, aspect, cx, cy, s, out, row + RANGES.leftBody[0]);
      handLocal(src.leftHand, f, aspect, out, row + RANGES.leftLocal[0]);
      out[row + MASK_LEFT] = 1;
    }
    if (src.mask.right_hand[f]) {
      handBody(src.rightHand, f, aspect, cx, cy, s, out, row + RANGES.rightBody[0]);
      handLocal(src.rightHand, f, aspect, out, row + RANGES.rightLocal[0]);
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
    const w = span > 0 ? Math.min(Math.max((t - timestamps[j]) / span, 0), 1) : 0;
    const a = j * width;
    const b = (j + 1) * width;
    for (let d = 0; d < width; d++) out[k * width + d] = feats[a + d] * (1 - w) + feats[b + d] * w;
  }
  return out;
}

/** Entrada del modelo de frases para los cuadros [start, end]: 64 × 381 en float32. */
export function featuresF1(src: FrameSource, device: CaptureDevice, start = 0, end = src.frameCount - 1): Float32Array {
  const feats = frameFeatures(src, device, start, end);
  const ts = Array.from({ length: end - start + 1 }, (_, k) => src.timestampsMs[start + k]);
  return Float32Array.from(resample(feats, ts));
}
