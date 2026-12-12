/**
 * PC-06 · Detector de manos de MediaPipe (HandLandmarker), sin cuerpo ni rostro:
 * para deletrear solo importa la mano dominante, y así corre más rápido.
 */
import { FilesetResolver, HandLandmarker, type ImageSource } from "@mediapipe/tasks-vision";
import type { HandDetection } from "./hand.ts";

export type Delegate = "GPU" | "CPU";

export interface Detector {
  delegate: Delegate;
  detect(frame: ImageSource, timestampMs: number): HandDetection[];
  close(): void;
}

async function build(delegate: Delegate): Promise<Detector> {
  const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const lm = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate },
    runningMode: "VIDEO",
    numHands: 2,
  });
  let last = -Infinity;
  return {
    delegate,
    detect(frame, t) {
      last = t > last ? t : last + 1; // detectForVideo exige tiempos crecientes
      const r = lm.detectForVideo(frame, last);
      return r.landmarks.map((landmarks, i) => ({ landmarks, label: r.handedness[i]?.[0]?.categoryName ?? "" }));
    },
    close: () => lm.close(),
  };
}

/** Con GPU si se puede; si falla, CPU. */
export async function createDetector(wanted: Delegate): Promise<Detector> {
  try {
    return await build(wanted);
  } catch (err) {
    if (wanted === "CPU") throw err;
    console.warn("GPU no disponible, se usa CPU", err);
    return build("CPU");
  }
}
