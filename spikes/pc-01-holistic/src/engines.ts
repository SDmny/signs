/**
 * PC-01 · Motores de detección que se comparan en la prueba:
 * - holistic: HolisticLandmarker con blendshapes (AD-02 tal cual).
 * - holistic-sin-blendshapes: el mismo, sin la cabeza de 52 blendshapes.
 * - separados: PoseLandmarker lite + HandLandmarker en cada cuadro y
 *   FaceLandmarker (con blendshapes) solo cada 3 cuadros.
 */
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  HolisticLandmarker,
  PoseLandmarker,
  type ImageSource,
} from "@mediapipe/tasks-vision";
import { EveryN, MonotonicClock, combine, type FaceDetection } from "./combine.ts";
import type { Delegate, Mode } from "./report.ts";
import type { HolisticLike } from "./take.ts";

export interface Engine {
  readonly mode: Mode;
  readonly delegate: Delegate; // el que de verdad corre
  detect(frame: ImageSource, timestampMs: number): HolisticLike;
  close(): void;
}

const MODEL = (name: string) => `/mediapipe/${name}`;
export const FACE_EVERY = 3;

async function holistic(delegate: Delegate, blendshapes: boolean): Promise<Engine> {
  const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const lm = await HolisticLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL("holistic_landmarker.task"), delegate },
    runningMode: "VIDEO",
    outputFaceBlendshapes: blendshapes,
  });
  const clock = new MonotonicClock();
  return {
    mode: blendshapes ? "holistic" : "holistic-sin-blendshapes",
    delegate,
    detect: (frame, t) => lm.detectForVideo(frame, clock.next(t)),
    close: () => lm.close(),
  };
}

async function separate(delegate: Delegate): Promise<Engine> {
  const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const base = (name: string) => ({ modelAssetPath: MODEL(name), delegate });
  const [pose, hands, face] = await Promise.all([
    PoseLandmarker.createFromOptions(fileset, { baseOptions: base("pose_landmarker_lite.task"), runningMode: "VIDEO", numPoses: 1 }),
    HandLandmarker.createFromOptions(fileset, { baseOptions: base("hand_landmarker.task"), runningMode: "VIDEO", numHands: 2 }),
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: base("face_landmarker.task"),
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    }),
  ]);
  const clock = new MonotonicClock();
  const faceEvery = new EveryN<FaceDetection>(FACE_EVERY);
  return {
    mode: "separados",
    delegate,
    detect(frame, t) {
      const ts = clock.next(t);
      const p = pose.detectForVideo(frame, ts);
      const h = hands.detectForVideo(frame, ts);
      const f = faceEvery.get(() => {
        const r = face.detectForVideo(frame, ts);
        const landmarks = r.faceLandmarks[0];
        return landmarks ? { landmarks, blendshapes: r.faceBlendshapes[0]?.categories ?? [] } : null;
      });
      return combine(
        p.landmarks[0] ? { landmarks: p.landmarks[0], world: p.worldLandmarks[0] ?? [] } : null,
        h.landmarks.map((landmarks, i) => ({ landmarks, label: h.handedness[i]?.[0]?.categoryName ?? "" })),
        f,
      );
    },
    close() {
      pose.close();
      hands.close();
      face.close();
    },
  };
}

async function build(mode: Mode, delegate: Delegate): Promise<Engine> {
  if (mode === "separados") return separate(delegate);
  return holistic(delegate, mode === "holistic");
}

/** Crea el motor con el delegado pedido; si la GPU falla, cae a CPU. */
export async function createEngine(mode: Mode, wanted: Delegate): Promise<Engine> {
  try {
    return await build(mode, wanted);
  } catch (err) {
    if (wanted === "CPU") throw err;
    console.warn("GPU no disponible, se usa CPU", err);
    return build(mode, "CPU");
  }
}
