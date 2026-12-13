/**
 * Esquema 1.1.0 de la toma, del manifiesto de paquete y del de modelo.
 *
 * Los JSON Schema de `json/` son la fuente de verdad: los usan el validador de
 * `@signs/codec` y el de `ml/lsm_ml`. Estos tipos los describen para TypeScript.
 * Solo tipos y constantes (sin enum ni clases) para que Node corra las pruebas
 * quitando los tipos, sin compilar.
 */
import sampleSchema from "../json/sample.schema.json" with { type: "json" };
import packageSchema from "../json/package.schema.json" with { type: "json" };
import modelSchema from "../json/model.schema.json" with { type: "json" };

export { sampleSchema, packageSchema, modelSchema };

export const SCHEMA_VERSION = "1.1.0";
export const NORM_VERSION = "v1";
export const FEATURE_VERSION = "f1";

export type Provenance = "beta" | "demo" | "real";
export type EntryKind = "phrase" | "sign" | "fingerspelling";
export type SignerProfile = "sordo" | "interprete" | "aprendiz" | "autor_beta";
export type Hand = "left" | "right";
export type ExtractorName =
  | "mediapipe-holistic-tasks-vision"
  | "mediapipe-separados-tasks-vision"
  | "mediapipe-hand-tasks-vision";

export interface Segment {
  gloss: string;
  start_frame: number;
  end_frame: number;
}

export interface SampleEntry {
  entry_id: string;
  variant_id: string;
  kind: EntryKind;
  gloss: string;
  segments?: Segment[];
}

export interface SampleSigner {
  signer_id: string;
  profile: SignerProfile;
  region: string;
  dominant_hand: Hand;
  consent_id: string;
}

export interface CaptureDevice {
  width: number;
  height: number;
  label?: string;
}

export interface SampleCapture {
  captured_at: string;
  session_id: string;
  device: CaptureDevice;
  extractor: { name: ExtractorName; version: string; fps: number };
  frame_count: number;
  /** uint32 little-endian en base64. */
  timestamps_ms: string;
  calibration?: { brow_eye: number; frames?: number };
}

export interface LandmarkEncoding {
  coords: "int16le-base64";
  scale: 0.0001;
  unit_values: "uint8-base64/255";
  mask: "bitset-base64";
}

/** Capas de una toma de frase o seña suelta (Holistic). */
export interface HolisticLandmarks {
  encoding: LandmarkEncoding;
  pose: string;
  pose_world: string;
  pose_visibility: string;
  face: string;
  left_hand: string;
  right_hand: string;
  face_blendshapes: string;
  mask: { face: string; left_hand: string; right_hand: string };
}

/** Capas de una toma de deletreo o número: solo la mano dominante (AD-12). */
export interface HandLandmarks {
  encoding: LandmarkEncoding;
  dominant_hand: string;
  mask: { dominant_hand: string };
}

interface SampleBase {
  schema: "lsm-studio/sample";
  schema_version: string;
  sample_id: string;
  provenance: Provenance;
  signer: SampleSigner;
  capture: SampleCapture;
  normalization: { norm_version: string; per_frame: string };
  quality: Record<string, number>;
}

export interface HolisticSample extends SampleBase {
  entry: SampleEntry & { kind: "phrase" | "sign" };
  landmarks: HolisticLandmarks;
}

export interface FingerspellingSample extends SampleBase {
  entry: SampleEntry & { kind: "fingerspelling" };
  landmarks: HandLandmarks;
}

export type SampleDocument = HolisticSample | FingerspellingSample;

export interface PackageManifestSample {
  sample_id: string;
  path: string;
  sha256: string;
  entry_id: string;
  kind: EntryKind;
  signer_id: string;
  session_id: string;
  provenance: Provenance;
}

export interface PackageManifest {
  schema: "lsm-studio/package";
  schema_version: string;
  package: { slug: string; version: string; notes?: string };
  norm_version: string;
  published_at: string;
  samples: PackageManifestSample[];
}

export interface ModelManifest {
  schema: "lsm-studio/model";
  model_id: "phrases" | "signs" | "fingerspelling";
  version: string;
  package: { slug: string; version: string };
  norm_version: string;
  feature_version: string;
  input: { name: string; shape: number[]; dtype: "float32" };
  labels: string[];
  files: Record<string, { path: string; sha256: string }>;
  metrics: { split: "by_session" | "by_signer" | "ultimas_tomas_por_clase"; accuracy?: number | null; f1_macro?: number | null };
  trained_on: { signers: number; sessions?: number; provenance: Provenance[] };
}
