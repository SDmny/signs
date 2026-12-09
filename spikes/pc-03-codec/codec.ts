/**
 * PC-03 · Codec de prueba para el archivo de toma `.lsm.json.gz` (AD-05).
 *
 * Código desechable (INV-PC-1): sirve para medir tamaño y error; la versión
 * de la app vivirá en `packages/codec` a partir de la Historia 1.1.
 *
 * Reglas de codificación (arquitectura, "Formato del archivo de toma"):
 * - pose, face, left_hand, right_hand, pose_world: int16 little-endian, valor = entero × 0.0001
 * - pose_visibility, face_blendshapes: uint8, valor = entero / 255
 * - mask.*: bitset, 1 = detectado; si es 0 los valores del cuadro son 0
 * - timestamps_ms: uint32 little-endian
 * - normalization.per_frame: float32 little-endian (centro x, centro y, escala)
 */

export const SCALE = 0.0001;
export const INT16_MIN = -32768;
export const INT16_MAX = 32767;

/** Puntos por capa de MediaPipe Holistic. 33 + 478 + 21 + 21 = 553. */
export const POINTS = {
  pose: 33,
  face: 478,
  left_hand: 21,
  right_hand: 21,
} as const;
export const BLENDSHAPES = 52;

export type Layer = keyof typeof POINTS;
export type MaskedLayer = "face" | "left_hand" | "right_hand";
export const MASKED_LAYERS: readonly MaskedLayer[] = ["face", "left_hand", "right_hand"];

/** Toma en memoria, en números de punto flotante, tal como sale de la captura. */
export interface RawTake {
  frameCount: number;
  timestampsMs: Uint32Array; // cuadros
  pose: Float64Array; // cuadros × 33 × 3
  poseWorld: Float64Array; // cuadros × 33 × 3
  poseVisibility: Float64Array; // cuadros × 33
  face: Float64Array; // cuadros × 478 × 3
  faceBlendshapes: Float64Array; // cuadros × 52
  leftHand: Float64Array; // cuadros × 21 × 3
  rightHand: Float64Array; // cuadros × 21 × 3
  mask: Record<MaskedLayer, boolean[]>; // cuadros
  normPerFrame: Float32Array; // cuadros × 3
}

/** Metadatos de la toma: todo lo que no son landmarks. */
export interface TakeMeta {
  sample_id: string;
  provenance: "beta" | "demo" | "real";
  entry: { entry_id: string; variant_id: string; kind: "phrase" | "sign"; gloss: string };
  signer: {
    signer_id: string;
    profile: "sordo" | "interprete" | "aprendiz" | "autor_beta";
    region: string;
    dominant_hand: "left" | "right";
    consent_id: string;
  };
  captured_at: string;
  extractor: { name: string; version: string; fps: number };
  norm_version: string;
  quality: Record<string, number>;
}

/** Cuántos valores se recortaron por salir del rango de int16. */
export interface EncodeStats {
  clamped: number;
}

// ---------------------------------------------------------------- base64

/** base64 sin depender de Buffer, para que el mismo código sirva en el navegador. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ---------------------------------------------------------------- tipos binarios

/** Cuantiza a int16 little-endian. Pone en 0 los cuadros sin detección. */
export function packInt16(
  values: ArrayLike<number>,
  perFrame: number,
  present: boolean[] | null,
  stats: EncodeStats,
): Uint8Array {
  const out = new Uint8Array(values.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < values.length; i++) {
    const frame = Math.floor(i / perFrame);
    let q = 0;
    if (present === null || present[frame]) {
      q = Math.round(values[i] / SCALE);
      if (q > INT16_MAX) {
        q = INT16_MAX;
        stats.clamped++;
      } else if (q < INT16_MIN) {
        q = INT16_MIN;
        stats.clamped++;
      }
    }
    view.setInt16(i * 2, q, true);
  }
  return out;
}

export function unpackInt16(bytes: Uint8Array): Float64Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float64Array(bytes.byteLength / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) * SCALE;
  return out;
}

/** Valores de 0 a 1 a uint8 (entero / 255). */
export function packUint8Unit(values: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) {
    out[i] = Math.round(Math.min(1, Math.max(0, values[i])) * 255);
  }
  return out;
}

export function unpackUint8Unit(bytes: Uint8Array): Float64Array {
  const out = new Float64Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] / 255;
  return out;
}

export function packUint32(values: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < values.length; i++) view.setUint32(i * 4, values[i], true);
  return out;
}

export function unpackUint32(bytes: Uint8Array): Uint32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Uint32Array(bytes.byteLength / 4);
  for (let i = 0; i < out.length; i++) out[i] = view.getUint32(i * 4, true);
  return out;
}

export function packFloat32(values: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < values.length; i++) view.setFloat32(i * 4, values[i], true);
  return out;
}

export function unpackFloat32(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(bytes.byteLength / 4);
  for (let i = 0; i < out.length; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

/** Bitset: el bit (i % 8) del byte ⌊i / 8⌋ vale 1 si el cuadro i tiene detección. */
export function packBitset(flags: boolean[]): Uint8Array {
  const out = new Uint8Array(Math.ceil(flags.length / 8));
  flags.forEach((on, i) => {
    if (on) out[i >> 3] |= 1 << (i & 7);
  });
  return out;
}

export function unpackBitset(bytes: Uint8Array, count: number): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < count; i++) out.push((bytes[i >> 3] & (1 << (i & 7))) !== 0);
  return out;
}

// ---------------------------------------------------------------- toma completa

const b64 = bytesToBase64;

/** Arma el objeto JSON de la toma (sin comprimir). */
export function encodeTake(raw: RawTake, meta: TakeMeta, statsOut?: EncodeStats) {
  const stats = statsOut ?? { clamped: 0 };
  const f = raw.frameCount;
  const always = null;
  return {
    schema: "lsm-studio/sample",
    schema_version: "1.1.0",
    sample_id: meta.sample_id,
    provenance: meta.provenance,
    entry: meta.entry,
    signer: meta.signer,
    capture: {
      captured_at: meta.captured_at,
      extractor: meta.extractor,
      frame_count: f,
      timestamps_ms: b64(packUint32(raw.timestampsMs)),
    },
    landmarks: {
      encoding: {
        coords: "int16le-base64",
        scale: SCALE,
        unit_values: "uint8-base64/255",
        mask: "bitset-base64",
      },
      pose: b64(packInt16(raw.pose, POINTS.pose * 3, always, stats)),
      pose_world: b64(packInt16(raw.poseWorld, POINTS.pose * 3, always, stats)),
      pose_visibility: b64(packUint8Unit(raw.poseVisibility)),
      face: b64(packInt16(raw.face, POINTS.face * 3, raw.mask.face, stats)),
      left_hand: b64(packInt16(raw.leftHand, POINTS.left_hand * 3, raw.mask.left_hand, stats)),
      right_hand: b64(packInt16(raw.rightHand, POINTS.right_hand * 3, raw.mask.right_hand, stats)),
      face_blendshapes: b64(packUint8Unit(raw.faceBlendshapes)),
      mask: {
        face: b64(packBitset(raw.mask.face)),
        left_hand: b64(packBitset(raw.mask.left_hand)),
        right_hand: b64(packBitset(raw.mask.right_hand)),
      },
    },
    normalization: {
      norm_version: meta.norm_version,
      per_frame: b64(packFloat32(raw.normPerFrame)),
    },
    quality: meta.quality,
  };
}

export type EncodedTake = ReturnType<typeof encodeTake>;

/** Lee el objeto JSON y devuelve los arreglos en punto flotante. */
export function decodeTake(doc: EncodedTake): RawTake {
  if (doc.schema !== "lsm-studio/sample") throw new Error(`schema inesperado: ${doc.schema}`);
  if (!/^1\.\d+\.\d+$/.test(doc.schema_version)) {
    throw new Error(`schema_version no soportada: ${doc.schema_version}`);
  }
  const f = doc.capture.frame_count;
  const lm = doc.landmarks;
  const take: RawTake = {
    frameCount: f,
    timestampsMs: unpackUint32(base64ToBytes(doc.capture.timestamps_ms)),
    pose: unpackInt16(base64ToBytes(lm.pose)),
    poseWorld: unpackInt16(base64ToBytes(lm.pose_world)),
    poseVisibility: unpackUint8Unit(base64ToBytes(lm.pose_visibility)),
    face: unpackInt16(base64ToBytes(lm.face)),
    faceBlendshapes: unpackUint8Unit(base64ToBytes(lm.face_blendshapes)),
    leftHand: unpackInt16(base64ToBytes(lm.left_hand)),
    rightHand: unpackInt16(base64ToBytes(lm.right_hand)),
    mask: {
      face: unpackBitset(base64ToBytes(lm.mask.face), f),
      left_hand: unpackBitset(base64ToBytes(lm.mask.left_hand), f),
      right_hand: unpackBitset(base64ToBytes(lm.mask.right_hand), f),
    },
    normPerFrame: unpackFloat32(base64ToBytes(doc.normalization.per_frame)),
  };
  const expected: Array<[string, number, number]> = [
    ["timestamps_ms", take.timestampsMs.length, f],
    ["pose", take.pose.length, f * POINTS.pose * 3],
    ["pose_world", take.poseWorld.length, f * POINTS.pose * 3],
    ["pose_visibility", take.poseVisibility.length, f * POINTS.pose],
    ["face", take.face.length, f * POINTS.face * 3],
    ["face_blendshapes", take.faceBlendshapes.length, f * BLENDSHAPES],
    ["left_hand", take.leftHand.length, f * POINTS.left_hand * 3],
    ["right_hand", take.rightHand.length, f * POINTS.right_hand * 3],
    ["normalization.per_frame", take.normPerFrame.length, f * 3],
  ];
  for (const [name, got, want] of expected) {
    if (got !== want) throw new Error(`${name}: ${got} valores, se esperaban ${want}`);
  }
  return take;
}

// ---------------------------------------------------------------- gzip y hash

async function pipeThrough(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

export function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipeThrough(bytes, new CompressionStream("gzip"));
}

export function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipeThrough(bytes, new DecompressionStream("gzip"));
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Toma → bytes del archivo `.lsm.json.gz`. */
export async function writeTakeFile(raw: RawTake, meta: TakeMeta, stats?: EncodeStats) {
  const json = JSON.stringify(encodeTake(raw, meta, stats));
  return gzip(new TextEncoder().encode(json));
}

/** Bytes del archivo `.lsm.json.gz` → toma. */
export async function readTakeFile(bytes: Uint8Array): Promise<RawTake> {
  const json = new TextDecoder().decode(await gunzip(bytes));
  return decodeTake(JSON.parse(json) as EncodedTake);
}
