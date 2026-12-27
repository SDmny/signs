/** Abre la cámara a 1280 × 720 y, si el equipo no lo da con fluidez, a 640 × 480 (Historia 1.3). */
import { MIN_CAMERA_FPS } from "./precheck.ts";

export type CameraSize = "hd" | "vga";
export type CameraFailure = "denied" | "busy" | "unavailable";

/**
 * `exact` y `min` hacen que el navegador rechace el modo en vez de dar algo parecido: hay cámaras
 * que solo dan 720p a 10 fps, y para una seña importan más los cuadros que los pixeles.
 */
const HD: MediaTrackConstraints = {
  width: { exact: 1280 },
  height: { exact: 720 },
  frameRate: { min: MIN_CAMERA_FPS, ideal: 30 },
};
const VGA: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };

const errorName = (err: unknown) => (err instanceof Error || err instanceof DOMException ? err.name : "");

export async function openCamera(media: Pick<MediaDevices, "getUserMedia">, size: CameraSize = "hd"): Promise<MediaStream> {
  if (size === "hd") {
    try {
      return await media.getUserMedia({ video: HD, audio: false });
    } catch (err) {
      if (errorName(err) !== "OverconstrainedError") throw err;
    }
  }
  return media.getUserMedia({ video: VGA, audio: false });
}

export function cameraFailure(err: unknown): CameraFailure {
  const name = errorName(err);
  if (name === "NotAllowedError") return "denied";
  return name === "NotReadableError" ? "busy" : "unavailable";
}
