/** Mediciones de PC-03: error de cuantización, tamaño y tiempos. */
import {
  BLENDSHAPES,
  POINTS,
  encodeTake,
  gzip,
  readTakeFile,
  sha256Hex,
  type EncodeStats,
  type RawTake,
  type TakeMeta,
} from "./codec.ts";

type CoordField = "pose" | "poseWorld" | "face" | "leftHand" | "rightHand";
const COORD_FIELDS: Array<[CoordField, number, keyof RawTake["mask"] | null]> = [
  ["pose", POINTS.pose * 3, null],
  ["poseWorld", POINTS.pose * 3, null],
  ["face", POINTS.face * 3, "face"],
  ["leftHand", POINTS.left_hand * 3, "left_hand"],
  ["rightHand", POINTS.right_hand * 3, "right_hand"],
];

/** Error máximo por coordenada, solo en cuadros con detección (los demás se guardan en 0 a propósito). */
export function maxCoordError(original: RawTake, decoded: RawTake): number {
  let max = 0;
  for (const [field, perFrame, maskName] of COORD_FIELDS) {
    const a = original[field];
    const b = decoded[field];
    for (let i = 0; i < a.length; i++) {
      const frame = Math.floor(i / perFrame);
      if (maskName && !original.mask[maskName][frame]) continue;
      max = Math.max(max, Math.abs(a[i] - b[i]));
    }
  }
  return max;
}

/** Error máximo de los campos de 0 a 1 guardados en uint8 (visibilidad y blendshapes). */
export function maxUnitError(original: RawTake, decoded: RawTake): number {
  let max = 0;
  for (const field of ["poseVisibility", "faceBlendshapes"] as const) {
    const a = original[field];
    const b = decoded[field];
    for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
  }
  return max;
}

export interface Measurement {
  frames: number;
  points: number;
  jsonBytes: number;
  gzipBytes: number;
  maxCoordError: number;
  maxUnitError: number;
  clamped: number;
  encodeMs: number;
  sha256Ms: number;
  decodeMs: number;
  sha256: string;
  file: Uint8Array;
}

export async function measure(raw: RawTake, meta: TakeMeta): Promise<Measurement> {
  const stats: EncodeStats = { clamped: 0 };
  const t0 = performance.now();
  const json = new TextEncoder().encode(JSON.stringify(encodeTake(raw, meta, stats)));
  const file = await gzip(json);
  const t1 = performance.now();
  const sha256 = await sha256Hex(file);
  const t2 = performance.now();
  const decoded = await readTakeFile(file);
  const t3 = performance.now();
  return {
    frames: raw.frameCount,
    points: POINTS.pose + POINTS.face + POINTS.left_hand + POINTS.right_hand,
    jsonBytes: json.byteLength,
    gzipBytes: file.byteLength,
    maxCoordError: maxCoordError(raw, decoded),
    maxUnitError: maxUnitError(raw, decoded),
    clamped: stats.clamped,
    encodeMs: t1 - t0,
    sha256Ms: t2 - t1,
    decodeMs: t3 - t2,
    sha256,
    file,
  };
}

/** Cuadros que se copian completos a la salida esperada de la toma dorada. */
export const GOLDEN_FRAMES = [0, 12, 75, 149];

function pick(values: ArrayLike<number>, perFrame: number, frames: number[]) {
  const out: Record<string, number[]> = {};
  for (const f of frames) out[String(f)] = Array.from(values).slice(f * perFrame, (f + 1) * perFrame);
  return out;
}

function sum(values: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i];
  return s;
}

/** Salida esperada de decodificar la toma dorada: la comparten las pruebas de TypeScript y Python. */
export function expectedOutput(take: RawTake, sha256: string) {
  const fields = {
    pose: [take.pose, POINTS.pose * 3],
    pose_world: [take.poseWorld, POINTS.pose * 3],
    pose_visibility: [take.poseVisibility, POINTS.pose],
    face: [take.face, POINTS.face * 3],
    face_blendshapes: [take.faceBlendshapes, BLENDSHAPES],
    left_hand: [take.leftHand, POINTS.left_hand * 3],
    right_hand: [take.rightHand, POINTS.right_hand * 3],
    normalization_per_frame: [take.normPerFrame, 3],
  } as const;
  const out: Record<string, unknown> = {
    file_sha256: sha256,
    frame_count: take.frameCount,
    timestamps_ms: Array.from(take.timestampsMs),
    mask: take.mask,
    frames: GOLDEN_FRAMES,
  };
  for (const [name, [values, perFrame]] of Object.entries(fields)) {
    out[name] = { length: values.length, sum: sum(values), frames: pick(values, perFrame, GOLDEN_FRAMES) };
  }
  return out;
}
