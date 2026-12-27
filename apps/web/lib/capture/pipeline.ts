/** Del video en memoria al borrador guardado: extraer, codificar y registrar. Es pegamento con el navegador. */
import type { RawTake, TakeMeta } from "@signs/codec";
import type { RecordedVideo, TakeExtractor } from "@signs/capture/extract";
import type { DataSource } from "../data/mock-source.ts";
import type { EncodeRequest, EncodeResponse } from "./encode.worker.ts";
import { ExtractionQueue } from "./queue.ts";
import { serializeQuality, takeMeta, type TakeContext } from "./take-meta.ts";

export interface TakeJob {
  video: RecordedVideo;
  context: TakeContext;
}

function encode(raw: RawTake, meta: TakeMeta): Promise<{ bytes: Uint8Array; sha256: string }> {
  const worker = new Worker(new URL("./encode.worker.ts", import.meta.url), { type: "module" });
  return new Promise<{ bytes: Uint8Array; sha256: string }>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<EncodeResponse>) => (data.ok ? resolve(data) : reject(new Error(data.error)));
    worker.onerror = () => reject(new Error("No se pudo codificar la toma."));
    worker.postMessage({ raw, meta } satisfies EncodeRequest);
  }).finally(() => worker.terminate());
}

let extractor: Promise<TakeExtractor> | null = null;

/** Holistic se carga con la primera toma y se queda en memoria para las siguientes. */
function getExtractor(): Promise<TakeExtractor> {
  extractor ??= import("@signs/capture/extract")
    .then((m) => m.createTakeExtractor())
    .catch((err: unknown) => {
      extractor = null; // la próxima toma lo vuelve a intentar
      console.error("No se pudo cargar Holistic", err);
      throw new Error("No se pudo cargar el modelo que extrae los puntos. Revisa tu conexión y vuelve a grabar.");
    });
  return extractor;
}

let queue: ExtractionQueue<TakeJob> | null = null;

/** Una sola cola por pestaña: sigue trabajando aunque se cambie de pantalla. */
export function getTakeQueue(source: DataSource): ExtractionQueue<TakeJob> {
  queue ??= new ExtractionQueue<TakeJob>(async ({ video, context }, gate, onProgress) => {
    const { extract } = await getExtractor();
    const take = await extract(video, gate, onProgress);
    const quality = serializeQuality(take.quality);
    const { bytes, sha256 } = await encode(take.raw, takeMeta(context, take.device, take.extractor, quality));
    const saved = await source.addSample({
      id: context.sampleId,
      entryId: context.entry.id,
      consentId: context.consentId,
      sessionId: context.session.id,
      createdAt: context.capturedAt,
      file: { bytes, sha256, frameCount: take.raw.frameCount, extractor: take.extractor.name },
      quality: { ...take.quality, sizeKb: Math.round(bytes.length / 1024) },
    });
    if (!saved.ok) throw new Error(saved.error);
  });
  return queue;
}
