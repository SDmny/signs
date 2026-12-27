/**
 * Grabar la cámara como video en memoria (AD-02). El video nunca se guarda ni se sube (INV-2).
 * `extract.ts` lo recorre después cuadro por cuadro.
 */
const BITS_PER_SECOND = 8_000_000;

export function pickMimeType(isSupported: (type: string) => boolean): string {
  return ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find(isSupported) ?? "";
}

export interface CameraRecording {
  /** Termina y entrega el video. `null` si la cámara se apagó antes o no hay nada grabado. */
  stop(): Promise<Blob | null>;
}

export function recordCamera(stream: MediaStream): CameraRecording {
  const mimeType = pickMimeType((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: BITS_PER_SECOND });
  const chunks: Blob[] = [];
  let failed = false;
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.onerror = () => {
    failed = true;
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start();
  return {
    async stop() {
      // Si la cámara se apagó, el navegador ya detuvo la grabación: la toma está cortada.
      if (recorder.state === "inactive") return null;
      recorder.stop();
      await stopped;
      return failed || chunks.length === 0 ? null : new Blob(chunks, { type: recorder.mimeType });
    },
  };
}
