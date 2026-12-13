/**
 * Toma en memoria ⇄ documento JSON del esquema 1.1.0.
 *
 * Dos formas (AD-12):
 * - Holistic (frases y señas sueltas): cuerpo, rostro, las dos manos y blendshapes.
 * - Mano (deletreo y números): solo la mano dominante.
 */
import type {
  FingerspellingSample,
  HolisticSample,
  SampleCapture,
  SampleDocument,
  SampleEntry,
  SampleSigner,
  Provenance,
} from "@signs/schema";
import { SCHEMA_VERSION } from "@signs/schema";
import {
  SCALE,
  base64ToBytes,
  bytesToBase64 as b64,
  packBitset,
  packFloat32,
  packInt16,
  packUint32,
  packUint8Unit,
  unpackBitset,
  unpackFloat32,
  unpackInt16,
  unpackUint32,
  unpackUint8Unit,
  type EncodeStats,
} from "./binary.ts";

/** Puntos por capa de MediaPipe. 33 + 478 + 21 + 21 = 553. */
export const POINTS = { pose: 33, face: 478, hand: 21 } as const;
export const BLENDSHAPES = 52;

const ENCODING = {
  coords: "int16le-base64",
  scale: SCALE,
  unit_values: "uint8-base64/255",
  mask: "bitset-base64",
} as const;

interface RawBase {
  frameCount: number;
  timestampsMs: Uint32Array;
  /** Centro x, centro y y escala del cuerpo por cuadro (cuadros × 3). */
  normPerFrame: Float32Array;
}

export interface RawHolisticTake extends RawBase {
  kind: "holistic";
  pose: Float64Array; // cuadros × 33 × 3
  poseWorld: Float64Array; // cuadros × 33 × 3
  poseVisibility: Float64Array; // cuadros × 33
  face: Float64Array; // cuadros × 478 × 3
  faceBlendshapes: Float64Array; // cuadros × 52
  leftHand: Float64Array; // cuadros × 21 × 3
  rightHand: Float64Array; // cuadros × 21 × 3
  mask: { face: boolean[]; left_hand: boolean[]; right_hand: boolean[] };
}

export interface RawHandTake extends RawBase {
  kind: "hand";
  hand: Float64Array; // cuadros × 21 × 3
  mask: { hand: boolean[] };
}

export type RawTake = RawHolisticTake | RawHandTake;

/** Todo lo que no son landmarks. `capture` sin frame_count ni timestamps, que salen de la toma. */
export interface TakeMeta {
  sample_id: string;
  provenance: Provenance;
  entry: SampleEntry;
  signer: SampleSigner;
  capture: Omit<SampleCapture, "frame_count" | "timestamps_ms">;
  norm_version: string;
  quality: Record<string, number>;
}

function capture(raw: RawTake, meta: TakeMeta): SampleCapture {
  return { ...meta.capture, frame_count: raw.frameCount, timestamps_ms: b64(packUint32(raw.timestampsMs)) };
}

/** Arma el documento JSON de la toma (sin comprimir). */
export function encodeSample(raw: RawTake, meta: TakeMeta, statsOut?: EncodeStats): SampleDocument {
  const stats = statsOut ?? { clamped: 0 };
  const base = {
    schema: "lsm-studio/sample" as const,
    schema_version: SCHEMA_VERSION,
    sample_id: meta.sample_id,
    provenance: meta.provenance,
    signer: meta.signer,
    capture: capture(raw, meta),
    normalization: { norm_version: meta.norm_version, per_frame: b64(packFloat32(raw.normPerFrame)) },
    quality: meta.quality,
  };
  if (raw.kind === "hand") {
    if (meta.entry.kind !== "fingerspelling") throw new Error("una toma de mano solo sirve para entry.kind = fingerspelling");
    const doc: FingerspellingSample = {
      ...base,
      entry: { ...meta.entry, kind: "fingerspelling" },
      landmarks: {
        encoding: ENCODING,
        dominant_hand: b64(packInt16(raw.hand, POINTS.hand * 3, raw.mask.hand, stats)),
        mask: { dominant_hand: b64(packBitset(raw.mask.hand)) },
      },
    };
    return doc;
  }
  if (meta.entry.kind === "fingerspelling") throw new Error("una toma de deletreo guarda solo la mano dominante");
  const doc: HolisticSample = {
    ...base,
    entry: { ...meta.entry, kind: meta.entry.kind },
    landmarks: {
      encoding: ENCODING,
      pose: b64(packInt16(raw.pose, POINTS.pose * 3, null, stats)),
      pose_world: b64(packInt16(raw.poseWorld, POINTS.pose * 3, null, stats)),
      pose_visibility: b64(packUint8Unit(raw.poseVisibility)),
      face: b64(packInt16(raw.face, POINTS.face * 3, raw.mask.face, stats)),
      left_hand: b64(packInt16(raw.leftHand, POINTS.hand * 3, raw.mask.left_hand, stats)),
      right_hand: b64(packInt16(raw.rightHand, POINTS.hand * 3, raw.mask.right_hand, stats)),
      face_blendshapes: b64(packUint8Unit(raw.faceBlendshapes)),
      mask: {
        face: b64(packBitset(raw.mask.face)),
        left_hand: b64(packBitset(raw.mask.left_hand)),
        right_hand: b64(packBitset(raw.mask.right_hand)),
      },
    },
  };
  return doc;
}

function checkLengths(f: number, items: Array<[string, number, number]>): void {
  for (const [name, got, perFrame] of items) {
    if (got !== f * perFrame) throw new Error(`${name}: ${got} valores, se esperaban ${f * perFrame}`);
  }
}

/** Documento JSON → arreglos en punto flotante. Revisa que cada arreglo tenga el tamaño correcto. */
export function decodeSample(doc: SampleDocument): RawTake {
  const f = doc.capture.frame_count;
  const bytes = base64ToBytes;
  const base = {
    frameCount: f,
    timestampsMs: unpackUint32(bytes(doc.capture.timestamps_ms)),
    normPerFrame: unpackFloat32(bytes(doc.normalization.per_frame)),
  };
  if (doc.entry.kind === "fingerspelling") {
    const lm = (doc as FingerspellingSample).landmarks;
    const take: RawHandTake = {
      ...base,
      kind: "hand",
      hand: unpackInt16(bytes(lm.dominant_hand)),
      mask: { hand: unpackBitset(bytes(lm.mask.dominant_hand), f) },
    };
    checkLengths(f, [
      ["timestamps_ms", take.timestampsMs.length, 1],
      ["normalization.per_frame", take.normPerFrame.length, 3],
      ["dominant_hand", take.hand.length, POINTS.hand * 3],
    ]);
    return take;
  }
  const lm = (doc as HolisticSample).landmarks;
  const take: RawHolisticTake = {
    ...base,
    kind: "holistic",
    pose: unpackInt16(bytes(lm.pose)),
    poseWorld: unpackInt16(bytes(lm.pose_world)),
    poseVisibility: unpackUint8Unit(bytes(lm.pose_visibility)),
    face: unpackInt16(bytes(lm.face)),
    faceBlendshapes: unpackUint8Unit(bytes(lm.face_blendshapes)),
    leftHand: unpackInt16(bytes(lm.left_hand)),
    rightHand: unpackInt16(bytes(lm.right_hand)),
    mask: {
      face: unpackBitset(bytes(lm.mask.face), f),
      left_hand: unpackBitset(bytes(lm.mask.left_hand), f),
      right_hand: unpackBitset(bytes(lm.mask.right_hand), f),
    },
  };
  checkLengths(f, [
    ["timestamps_ms", take.timestampsMs.length, 1],
    ["normalization.per_frame", take.normPerFrame.length, 3],
    ["pose", take.pose.length, POINTS.pose * 3],
    ["pose_world", take.poseWorld.length, POINTS.pose * 3],
    ["pose_visibility", take.poseVisibility.length, POINTS.pose],
    ["face", take.face.length, POINTS.face * 3],
    ["face_blendshapes", take.faceBlendshapes.length, BLENDSHAPES],
    ["left_hand", take.leftHand.length, POINTS.hand * 3],
    ["right_hand", take.rightHand.length, POINTS.hand * 3],
  ]);
  return take;
}
