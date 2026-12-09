/**
 * PC-01 · Grabador de tomas: copia cada resultado de MediaPipe a arreglos
 * preasignados y los convierte en el `RawTake` del codec de PC-03, que arma
 * el archivo `.lsm.json.gz` ya validado.
 *
 * No importa @mediapipe/tasks-vision: usa un tipo estructural mínimo para
 * poder probarlo en Node con resultados inventados.
 */
import {
  BLENDSHAPES,
  POINTS,
  readTakeFile,
  sha256Hex,
  writeTakeFile,
  type EncodeStats,
  type RawTake,
  type TakeMeta,
} from "../../pc-03-codec/codec.ts";
import { maxCoordError } from "../../pc-03-codec/metrics.ts";
import type { FrameDetections } from "./stats.ts";
import { MEDIAPIPE_VERSION } from "./version.ts";

export interface Point {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

/** Lo que usamos de HolisticLandmarkerResult. */
export interface HolisticLike {
  poseLandmarks: Point[][];
  poseWorldLandmarks: Point[][];
  faceLandmarks: Point[][];
  faceBlendshapes: { categories: { score: number }[] }[];
  leftHandLandmarks: Point[][];
  rightHandLandmarks: Point[][];
}

/** 20 s a 30 fps: el máximo de cuadros que admite el formato. */
export const MAX_FRAMES = 600;
export const NORM_VERSION = "0.0.0-pc01";

/** Primer elemento de un arreglo de detecciones, o null si no hubo. */
function first<T>(list: T[][] | undefined): T[] | null {
  return list && list.length > 0 && list[0].length > 0 ? list[0] : null;
}

export function detections(r: HolisticLike): FrameDetections {
  const pose = first(r.poseLandmarks);
  const face = first(r.faceLandmarks);
  const left = first(r.leftHandLandmarks);
  const right = first(r.rightHandLandmarks);
  const shapes = r.faceBlendshapes?.[0]?.categories ?? [];
  return {
    pose: pose !== null,
    face: face !== null,
    leftHand: left !== null,
    rightHand: right !== null,
    points: (pose?.length ?? 0) + (face?.length ?? 0) + (left?.length ?? 0) + (right?.length ?? 0),
    blendshapes: shapes.length,
  };
}

/**
 * Normalización provisional de la prueba (la v1 real es la Historia 1.x, AD-06):
 * centro = punto medio de los hombros (pose 11 y 12), escala = distancia entre hombros.
 */
export function shoulderFrame(pose: Point[] | null): [number, number, number] {
  if (!pose || pose.length < 13) return [0, 0, 0];
  const l = pose[11];
  const r = pose[12];
  return [(l.x + r.x) / 2, (l.y + r.y) / 2, Math.hypot(l.x - r.x, l.y - r.y)];
}

function copyPoints(src: Point[] | null, dst: Float64Array, frame: number, count: number): void {
  const base = frame * count * 3;
  for (let i = 0; i < count; i++) {
    const p = src?.[i];
    dst[base + i * 3] = p ? p.x : 0;
    dst[base + i * 3 + 1] = p ? p.y : 0;
    dst[base + i * 3 + 2] = p ? p.z : 0;
  }
}

export class TakeRecorder {
  private n = 0;
  private readonly timestamps = new Uint32Array(MAX_FRAMES);
  private readonly pose = new Float64Array(MAX_FRAMES * POINTS.pose * 3);
  private readonly poseWorld = new Float64Array(MAX_FRAMES * POINTS.pose * 3);
  private readonly poseVisibility = new Float64Array(MAX_FRAMES * POINTS.pose);
  private readonly face = new Float64Array(MAX_FRAMES * POINTS.face * 3);
  private readonly blend = new Float64Array(MAX_FRAMES * BLENDSHAPES);
  private readonly left = new Float64Array(MAX_FRAMES * POINTS.left_hand * 3);
  private readonly right = new Float64Array(MAX_FRAMES * POINTS.right_hand * 3);
  private readonly norm = new Float32Array(MAX_FRAMES * 3);
  private readonly mask = {
    face: new Array<boolean>(MAX_FRAMES).fill(false),
    left_hand: new Array<boolean>(MAX_FRAMES).fill(false),
    right_hand: new Array<boolean>(MAX_FRAMES).fill(false),
  };
  private t0: number | null = null;

  get frameCount(): number {
    return this.n;
  }

  get full(): boolean {
    return this.n >= MAX_FRAMES;
  }

  reset(): void {
    this.n = 0;
    this.t0 = null;
  }

  /** Copia un cuadro. Devuelve false si la toma ya está llena. */
  push(r: HolisticLike, timestampMs: number): boolean {
    if (this.full) return false;
    const f = this.n;
    this.t0 ??= timestampMs;
    this.timestamps[f] = Math.max(0, Math.round(timestampMs - this.t0));

    const pose = first(r.poseLandmarks);
    const face = first(r.faceLandmarks);
    const left = first(r.leftHandLandmarks);
    const right = first(r.rightHandLandmarks);

    copyPoints(pose, this.pose, f, POINTS.pose);
    copyPoints(first(r.poseWorldLandmarks), this.poseWorld, f, POINTS.pose);
    for (let i = 0; i < POINTS.pose; i++) {
      this.poseVisibility[f * POINTS.pose + i] = pose?.[i]?.visibility ?? 0;
    }
    copyPoints(face, this.face, f, POINTS.face);
    copyPoints(left, this.left, f, POINTS.left_hand);
    copyPoints(right, this.right, f, POINTS.right_hand);

    const shapes = r.faceBlendshapes?.[0]?.categories ?? [];
    for (let i = 0; i < BLENDSHAPES; i++) this.blend[f * BLENDSHAPES + i] = shapes[i]?.score ?? 0;

    this.mask.face[f] = face !== null;
    this.mask.left_hand[f] = left !== null;
    this.mask.right_hand[f] = right !== null;
    this.norm.set(shoulderFrame(pose), f * 3);
    this.n++;
    return true;
  }

  /** Copia de los cuadros grabados, lista para `writeTakeFile`. */
  toRawTake(): RawTake {
    const n = this.n;
    return {
      frameCount: n,
      timestampsMs: this.timestamps.slice(0, n),
      pose: this.pose.slice(0, n * POINTS.pose * 3),
      poseWorld: this.poseWorld.slice(0, n * POINTS.pose * 3),
      poseVisibility: this.poseVisibility.slice(0, n * POINTS.pose),
      face: this.face.slice(0, n * POINTS.face * 3),
      faceBlendshapes: this.blend.slice(0, n * BLENDSHAPES),
      leftHand: this.left.slice(0, n * POINTS.left_hand * 3),
      rightHand: this.right.slice(0, n * POINTS.right_hand * 3),
      mask: {
        face: this.mask.face.slice(0, n),
        left_hand: this.mask.left_hand.slice(0, n),
        right_hand: this.mask.right_hand.slice(0, n),
      },
      normPerFrame: this.norm.slice(0, n * 3),
    };
  }
}

function ratio(flags: boolean[]): number {
  return flags.length === 0 ? 0 : flags.filter(Boolean).length / flags.length;
}

/** Metadatos de una toma de prueba de la beta (autor único, región MX-BETA). */
export function takeMeta(
  raw: RawTake,
  opts: { sampleId: string; capturedAt: string; fps: number; dominantHand: "left" | "right"; extractor?: string },
): TakeMeta {
  const vis = raw.poseVisibility;
  return {
    sample_id: opts.sampleId,
    provenance: "beta",
    entry: { entry_id: "pc01-prueba", variant_id: "v1", kind: "sign", gloss: "PRUEBA" },
    signer: {
      signer_id: "autor-beta",
      profile: "autor_beta",
      region: "MX-BETA",
      dominant_hand: opts.dominantHand,
      consent_id: "beta-autor",
    },
    captured_at: opts.capturedAt,
    extractor: { name: opts.extractor ?? "mediapipe-holistic-tasks-vision", version: MEDIAPIPE_VERSION, fps: Math.round(opts.fps) },
    norm_version: NORM_VERSION,
    quality: {
      face_detected_ratio: round3(ratio(raw.mask.face)),
      left_hand_detected_ratio: round3(ratio(raw.mask.left_hand)),
      right_hand_detected_ratio: round3(ratio(raw.mask.right_hand)),
      mean_pose_visibility: round3(vis.length === 0 ? 0 : vis.reduce((a, b) => a + b, 0) / vis.length),
    },
  };
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

export interface SavedTake {
  bytes: Uint8Array;
  sha256: string;
  sizeKb: number;
  encodeMs: number;
  maxCoordError: number; // tras escribir y volver a leer el archivo
  clamped: number; // valores recortados al rango de int16
}

/** Escribe el `.lsm.json.gz`, lo vuelve a leer y mide el error, como en PC-03. */
export async function saveTake(raw: RawTake, meta: TakeMeta): Promise<SavedTake> {
  const stats: EncodeStats = { clamped: 0 };
  const t0 = performance.now();
  const bytes = await writeTakeFile(raw, meta, stats);
  const encodeMs = performance.now() - t0;
  const decoded = await readTakeFile(bytes);
  return {
    bytes,
    sha256: await sha256Hex(bytes),
    sizeKb: bytes.byteLength / 1024,
    encodeMs,
    maxCoordError: maxCoordError(raw, decoded),
    clamped: stats.clamped,
  };
}
