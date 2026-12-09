/**
 * PC-01 · Grabar video y extraer los landmarks después.
 *
 * Mientras se graba no se analiza nada: la cámara se guarda como video WebM
 * a su velocidad completa. Al terminar, el video se reproduce en cámara lenta
 * y MediaPipe procesa cada cuadro sin prisa. El video vive solo en memoria y
 * se descarta al terminar (no se guarda ni se sube).
 */
import type { Engine } from "./engines.ts";
import { TakeRecorder } from "./take.ts";

export function pickMimeType(isSupported: (t: string) => boolean): string {
  return ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(isSupported) ?? "";
}

export function recordVideo(stream: MediaStream, ms: number): Promise<Blob> {
  const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  return new Promise((resolve, reject) => {
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
    rec.onerror = () => reject(new Error("MediaRecorder falló"));
    rec.start();
    setTimeout(() => rec.stop(), ms);
  });
}

export interface Extraction {
  recorder: TakeRecorder;
  videoFrames: number; // cuadros que tenía el video
  dropped: number; // cuadros que se saltaron por ir demasiado rápido
  extractMs: number;
}

/** Velocidad inicial de reproducción: 30 fps × 0.2 = 6 cuadros por segundo a analizar. */
export const START_RATE = 0.2;
export const MIN_RATE = 0.0625; // lo más lento que permite Chrome

export function slowerRate(rate: number): number {
  return Math.max(MIN_RATE, rate * 0.7);
}

export async function extractFromVideo(
  blob: Blob,
  engine: Engine,
  onProgress: (seconds: number) => void,
): Promise<Extraction> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error("No se pudo abrir el video grabado"));
  });

  const recorder = new TakeRecorder();
  const t0 = performance.now();
  let lastPresented = 0;
  let dropped = 0;
  let processed = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      const onFrame: VideoFrameRequestCallback = (_now, meta) => {
        if (lastPresented > 0 && meta.presentedFrames - lastPresented > 1) {
          dropped += meta.presentedFrames - lastPresented - 1;
          video.playbackRate = slowerRate(video.playbackRate);
        }
        lastPresented = meta.presentedFrames;
        const ms = meta.mediaTime * 1000;
        // Marcas de tiempo reales del video, desplazadas para que sigan creciendo tras el modo en vivo.
        recorder.push(engine.detect(video, t0 + ms), ms);
        processed++;
        onProgress(meta.mediaTime);
        if (!video.ended) video.requestVideoFrameCallback(onFrame);
      };
      video.onended = () => resolve();
      video.onerror = () => reject(new Error("Error al reproducir el video grabado"));
      video.requestVideoFrameCallback(onFrame);
      video.playbackRate = START_RATE;
      video.play().catch(reject);
    });
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
  return { recorder, videoFrames: processed + dropped, dropped, extractMs: performance.now() - t0 };
}
