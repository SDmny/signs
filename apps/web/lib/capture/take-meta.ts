/** Lo que acompaña a los puntos dentro del archivo de una toma, y sus métricas de calidad (Historia 1.4). */
import type { TakeMeta } from "@signs/codec";
import { NORM_VERSION, type CaptureDevice, type SampleCapture } from "@signs/schema";
import { provenanceFor } from "../domain/samples.ts";
import type { Entry, Profile, QualityMetrics } from "../domain/types.ts";
import type { RecordingSession } from "./session.ts";

/** Quién, qué y cuándo. Se fija al terminar de grabar: la extracción acaba después y la pantalla pudo cambiar. */
export interface TakeContext {
  sampleId: string;
  entry: Entry;
  variantId: string;
  signerId: string;
  profile: Profile;
  consentId: string;
  session: RecordingSession;
  capturedAt: string;
}

/** Una pantalla del catálogo trata letras y números como señas, pero se graban distinto (AD-12, Historia 1.12). */
export const isFingerspelling = (entry: Pick<Entry, "packageId">) => entry.packageId === "pkg_deletreo";

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Métricas como van en `quality` del archivo y de la fila. El peso no va: el archivo no puede decir su propio tamaño. */
export function serializeQuality(q: Omit<QualityMetrics, "sizeKb">): Record<string, number> {
  return {
    fps: round(q.fps),
    duration_ms: q.durationMs,
    face_detected_ratio: round(q.face),
    left_hand_detected_ratio: round(q.leftHand),
    right_hand_detected_ratio: round(q.rightHand),
    hands_up_at_start: Number(q.startsHandsUp ?? false),
    hands_up_at_end: Number(q.endsHandsUp ?? false),
  };
}

export function parseQuality(value: Record<string, unknown>, sizeBytes: number): QualityMetrics {
  const n = (key: string) => (typeof value[key] === "number" ? value[key] : 0);
  return {
    fps: n("fps"),
    durationMs: n("duration_ms"),
    face: n("face_detected_ratio"),
    leftHand: n("left_hand_detected_ratio"),
    rightHand: n("right_hand_detected_ratio"),
    startsHandsUp: n("hands_up_at_start") === 1,
    endsHandsUp: n("hands_up_at_end") === 1,
    sizeKb: Math.round(sizeBytes / 1024),
  };
}

export function takeMeta(
  { sampleId, entry, variantId, signerId, profile, consentId, session, capturedAt }: TakeContext,
  device: CaptureDevice,
  extractor: SampleCapture["extractor"],
  quality: Record<string, number>,
): TakeMeta {
  return {
    sample_id: sampleId,
    provenance: provenanceFor(profile),
    entry: { entry_id: entry.id, variant_id: variantId, kind: entry.kind, gloss: entry.gloss },
    signer: {
      signer_id: signerId,
      profile: profile.signerProfile,
      region: profile.region,
      dominant_hand: profile.dominantHand === "derecha" ? "right" : "left",
      consent_id: consentId,
    },
    capture: { captured_at: capturedAt, session_id: session.id, device, extractor, calibration: session.calibration },
    norm_version: NORM_VERSION,
    quality,
  };
}
