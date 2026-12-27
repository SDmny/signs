/**
 * Motor en vivo (AD-02): PoseLandmarker lite + HandLandmarker en cada cuadro y FaceLandmarker
 * cada 3. Corre en el hilo principal. Importa MediaPipe, así que se carga con `import()` al
 * encender la cámara: `const { createLiveEngine } = await import("@signs/capture/engine")`.
 */
import { FaceLandmarker, FilesetResolver, HandLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { ExtractorName } from "@signs/schema";
import { EveryN, MonotonicClock, combine, type FaceDetection } from "./combine.ts";
import { withGpu, type Delegate } from "./delegate.ts";
import { faceCrop, fromCrop, type Square } from "./face-crop.ts";
import type { LiveFrame, Point } from "./types.ts";

export const LIVE_EXTRACTOR: ExtractorName = "mediapipe-separados-tasks-vision";
const FACE_EVERY = 3;
const FACE_INPUT = 256; // lado de la entrada del modelo de rostro

export interface LiveEngine {
  /** El que de verdad corre. */
  readonly delegate: Delegate;
  detect(video: HTMLVideoElement, timestampMs: number): LiveFrame;
  /** Solo la pose: mientras se graba basta para saber si las manos ya bajaron, y cuesta mucho menos. */
  detectPose(video: HTMLVideoElement, timestampMs: number): Point[] | null;
  close(): void;
}

/** Espera todas las promesas; si una falla, cierra las que sí cargaron para no dejar memoria de la GPU ocupada. */
async function allOrClose<T extends { close(): void }[]>(tasks: { [K in keyof T]: Promise<T[K]> }): Promise<T> {
  const results = await Promise.allSettled(tasks);
  const failed = results.find((r) => r.status === "rejected");
  if (failed) {
    for (const r of results) if (r.status === "fulfilled") r.value.close();
    throw failed.reason;
  }
  return results.map((r) => (r as PromiseFulfilledResult<T[number]>).value) as T;
}

async function build(assetsUrl: string, delegate: Delegate): Promise<LiveEngine> {
  const fileset = await FilesetResolver.forVisionTasks(`${assetsUrl}/wasm`);
  const options = (model: string) => ({
    baseOptions: { modelAssetPath: `${assetsUrl}/${model}`, delegate },
    runningMode: "VIDEO" as const,
  });
  const [pose, hands, face] = await allOrClose<[PoseLandmarker, HandLandmarker, FaceLandmarker]>([
    PoseLandmarker.createFromOptions(fileset, { ...options("pose_landmarker_lite.task"), numPoses: 1 }),
    HandLandmarker.createFromOptions(fileset, { ...options("hand_landmarker.task"), numHands: 2 }),
    FaceLandmarker.createFromOptions(fileset, { ...options("face_landmarker.task"), numFaces: 1, outputFaceBlendshapes: true }),
  ]);
  const clock = new MonotonicClock();
  const faceEvery = new EveryN<FaceDetection>(FACE_EVERY);
  const canvas = document.createElement("canvas");
  canvas.width = FACE_INPUT;
  canvas.height = FACE_INPUT;
  const ctx = canvas.getContext("2d");
  let crop: Square | null = null;

  const detectFace = (video: HTMLVideoElement, body: Point[] | null, t: number): FaceDetection | null => {
    const { videoWidth: width, videoHeight: height } = video;
    crop = body && ctx ? faceCrop(body, width, height, crop) : null;
    if (crop && ctx) {
      ctx.fillRect(0, 0, FACE_INPUT, FACE_INPUT); // borra lo que quede si el recorte se sale de la imagen
      ctx.drawImage(video, crop.x, crop.y, crop.size, crop.size, 0, 0, FACE_INPUT, FACE_INPUT);
    }
    const r = face.detectForVideo(crop ? canvas : video, t);
    const landmarks = r.faceLandmarks[0];
    if (!landmarks) return null;
    return {
      landmarks: crop ? fromCrop(landmarks, crop, width, height) : landmarks,
      blendshapes: r.faceBlendshapes[0]?.categories.map((c) => c.score) ?? [],
    };
  };

  return {
    delegate,
    detect(video, timestampMs) {
      const t = clock.next(timestampMs);
      const p = pose.detectForVideo(video, t);
      const h = hands.detectForVideo(video, t);
      const body = p.landmarks[0] ?? null;
      const f = faceEvery.get(() => detectFace(video, body, t));
      return combine(
        body,
        h.landmarks.map((landmarks, i) => ({ landmarks, label: h.handedness[i]?.[0]?.categoryName ?? "" })),
        f,
      );
    },
    detectPose: (video, timestampMs) => pose.detectForVideo(video, clock.next(timestampMs)).landmarks[0] ?? null,
    close() {
      for (const task of [pose, hands, face]) {
        try {
          task.close();
        } catch (err) {
          console.warn("MediaPipe no cerró bien", err); // pasa si ya había abortado; no debe tirar la pantalla
        }
      }
    },
  };
}

/** Crea el motor con GPU; si falla, cae a CPU. `assetsUrl` es la carpeta que llena `prepareAssets`. */
export const createLiveEngine = (assetsUrl = "/mediapipe"): Promise<LiveEngine> => withGpu((delegate) => build(assetsUrl, delegate));
