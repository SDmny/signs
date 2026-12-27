/**
 * Recorte de una toma grabada (Historia 1.5). Un archivo de toma no cambia nunca (INV-E01-1):
 * el recorte es otra toma, con otro identificador, otro sha256 y sus métricas vueltas a medir.
 *
 * Se carga solo al recortar: arrastra el codec y el validador del esquema.
 */
import { takeQuality } from "@signs/capture";
import { readTakeFile, sliceTake, writeTakeFile } from "@signs/codec";
import type { Sample } from "../domain/types.ts";
import type { DeviceTake } from "./device-takes.ts";
import { serializeQuality } from "./take-meta.ts";

export interface TrimRequest {
  id: string;
  path: string;
  createdAt: string;
  startMs: number;
  endMs: number;
}

export async function trimTake(source: Sample, bytes: Uint8Array, { id, path, createdAt, startMs, endMs }: TrimRequest): Promise<DeviceTake> {
  const { doc, raw } = await readTakeFile(bytes);
  if (raw.kind !== "holistic") throw new Error("Las letras y los números todavía no se recortan.");
  const times = [...raw.timestampsMs];
  const start = times.findIndex((t) => t >= startMs);
  const end = times.findLastIndex((t) => t <= endMs) + 1;
  const cut = sliceTake(raw, start, end);
  const quality = takeQuality(cut, doc.capture.device);
  const { segments, ...entry } = doc.entry;
  const file = await writeTakeFile(cut, {
    sample_id: id,
    provenance: doc.provenance,
    // Las señas marcadas dentro de la frase se recorren con el inicio; las que quedaron fuera se quitan.
    entry: segments
      ? {
          ...entry,
          segments: segments
            .filter((s) => s.end_frame >= start && s.start_frame < end)
            .map((s) => ({ ...s, start_frame: Math.max(s.start_frame, start) - start, end_frame: Math.min(s.end_frame, end - 1) - start })),
        }
      : entry,
    signer: doc.signer,
    capture: {
      captured_at: doc.capture.captured_at,
      session_id: doc.capture.session_id,
      device: doc.capture.device,
      extractor: { ...doc.capture.extractor, fps: Math.round(quality.fps * 10) / 10 },
      ...(doc.capture.calibration && { calibration: doc.capture.calibration }),
    },
    norm_version: doc.normalization.norm_version,
    quality: serializeQuality(quality),
  });
  const sample: Sample = {
    ...source,
    id,
    path,
    createdAt,
    state: "borrador",
    quality: { ...quality, sizeKb: Math.round(file.bytes.length / 1024) },
    sha256: file.sha256,
    trim: { startMs, endMs },
    derivedFrom: source.id,
    file: "equipo",
    unregistered: false,
  };
  return {
    id,
    signerId: source.signerId,
    sessionId: doc.capture.session_id,
    file: { bytes: file.bytes, sha256: file.sha256, frameCount: cut.frameCount, extractor: doc.capture.extractor.name },
    sample,
  };
}
