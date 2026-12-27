/**
 * Extrae los puntos de un video ya grabado con Holistic y blendshapes (AD-02). Importa MediaPipe:
 * se carga con `import("@signs/capture/extract")` al terminar la primera toma.
 */
import { FilesetResolver, HolisticLandmarker, type HolisticLandmarkerResult } from "@mediapipe/tasks-vision";
import type { RawHolisticTake } from "@signs/codec";
import type { CaptureDevice, SampleCapture } from "@signs/schema";
import { BlobSource, Input, MP4, VideoSampleSink, WEBM } from "mediabunny";
import { MonotonicClock } from "./combine.ts";
import { withGpu } from "./delegate.ts";
import { takeQuality, type TakeQuality } from "./quality.ts";
import { TakeRecorder, type HolisticFrame } from "./take-recorder.ts";

const EXTRACTOR = { name: "mediapipe-holistic-tasks-vision", version: "1.3.0" } as const;

export interface RecordedVideo {
  blob: Blob;
  durationMs: number;
}

export interface ExtractedTake {
  raw: RawHolisticTake;
  quality: TakeQuality;
  device: CaptureDevice;
  extractor: SampleCapture["extractor"];
}

export interface TakeExtractor {
  extract(video: RecordedVideo, gate: () => Promise<void>, onProgress: (fraction: number) => void): Promise<ExtractedTake>;
  close(): void;
}

function toFrame(r: HolisticLandmarkerResult): HolisticFrame {
  const first = <T>(list: T[][]) => (list[0]?.length ? list[0] : null);
  return {
    pose: first(r.poseLandmarks),
    poseWorld: first(r.poseWorldLandmarks),
    face: first(r.faceLandmarks),
    leftHand: first(r.leftHandLandmarks),
    rightHand: first(r.rightHandLandmarks),
    blendshapes: r.faceBlendshapes[0]?.categories.map((c) => c.score) ?? [],
  };
}

/** Deja que la pantalla responda entre un cuadro y otro. */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function createTakeExtractor(assetsUrl = "/mediapipe"): Promise<TakeExtractor> {
  const fileset = await FilesetResolver.forVisionTasks(`${assetsUrl}/wasm`);
  const holistic = await withGpu((delegate) =>
    HolisticLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${assetsUrl}/holistic_landmarker.task`, delegate },
      runningMode: "VIDEO",
      outputFaceBlendshapes: true,
    }),
  );
  const clock = new MonotonicClock();

  return {
    async extract(video, gate, onProgress) {
      const recorder = new TakeRecorder();
      const device: CaptureDevice = { width: 0, height: 0 };
      const start = performance.now(); // cada toma sigue en el tiempo a la anterior, como exige MediaPipe
      // Se decodifica cuadro por cuadro, sin reproducir el video: así no se pierde ninguno aunque el análisis sea lento.
      const input = new Input({ source: new BlobSource(video.blob), formats: [WEBM, MP4] });
      try {
        const track = await input.getPrimaryVideoTrack();
        if (!track) throw new Error("El video de la toma está vacío. Vuelve a grabar.");
        for await (const sample of new VideoSampleSink(track).samples()) {
          const frame = sample.toVideoFrame();
          sample.close();
          try {
            await gate();
            device.width = frame.displayWidth;
            device.height = frame.displayHeight;
            const ms = frame.timestamp / 1000;
            recorder.push(toFrame(holistic.detectForVideo(frame, clock.next(start + ms))), ms);
            onProgress(Math.min(1, ms / video.durationMs));
          } finally {
            frame.close();
          }
          await nextTask();
        }
      } finally {
        input.dispose();
      }
      const raw = recorder.finish(device);
      const quality = takeQuality(raw, device);
      return { raw, device, quality, extractor: { ...EXTRACTOR, fps: Math.round(quality.fps * 10) / 10 } };
    },
    close: () => holistic.close(),
  };
}
