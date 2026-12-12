/**
 * PC-06 · Grabar la cámara como video y recorrerlo cuadro por cuadro después
 * (la ruta de AD-02 tras PC-01: el Studio no analiza en vivo).
 *
 * El video solo vive en memoria: al terminar la extracción se descarta.
 * Cada cuadro se procesa con el video en pausa, así que no se pierden cuadros
 * aunque el detector sea lento.
 */

export function recordVideo(stream: MediaStream, ms: number, onTick: (leftMs: number) => void): Promise<Blob> {
  const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => onTick(Math.max(0, ms - (performance.now() - started))), 250);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      clearInterval(timer);
      resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
    };
    rec.onerror = () => {
      clearInterval(timer);
      reject(new Error("MediaRecorder falló"));
    };
    rec.start();
    setTimeout(() => rec.stop(), ms);
  });
}

/** Llama a `onFrame` con cada cuadro del video (en pausa) y su tiempo en ms. Devuelve cuántos cuadros se saltaron. */
export async function forEachFrame(
  blob: Blob,
  onFrame: (video: HTMLVideoElement, ms: number) => void,
  onProgress: (seconds: number) => void,
): Promise<{ frames: number; skipped: number }> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error("No se pudo abrir el video grabado"));
  });
  let frames = 0;
  let skipped = 0;
  let presented = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      const step: VideoFrameRequestCallback = (_now, meta) => {
        video.pause();
        if (presented > 0 && meta.presentedFrames - presented > 1) {
          skipped += meta.presentedFrames - presented - 1;
          video.playbackRate = Math.max(0.0625, video.playbackRate * 0.7);
        }
        presented = meta.presentedFrames;
        onFrame(video, meta.mediaTime * 1000);
        frames++;
        onProgress(meta.mediaTime);
        if (video.ended) return resolve();
        video.requestVideoFrameCallback(step);
        video.play().catch(reject);
      };
      video.onended = () => resolve();
      video.requestVideoFrameCallback(step);
      video.playbackRate = 0.5;
      video.play().catch(reject);
    });
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
  return { frames, skipped };
}
