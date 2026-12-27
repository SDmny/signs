/** Archivo de toma sintético para las pruebas: mismo formato que una grabación, con puntos inventados. */
import { writeTakeFile } from "@signs/codec";
import { syntheticHolistic, syntheticMeta } from "@signs/codec/synthetic";
import type { TakeFileInfo } from "./device-takes.ts";

export async function syntheticTakeFile(sampleId: string, frames = 125, fps = 25): Promise<TakeFileInfo & { durationMs: number }> {
  const raw = syntheticHolistic(frames, fps);
  const { bytes, sha256 } = await writeTakeFile(raw, syntheticMeta("phrase", sampleId, fps));
  return { bytes, sha256, frameCount: frames, extractor: "mediapipe-holistic-tasks-vision", durationMs: raw.timestampsMs[frames - 1] };
}
