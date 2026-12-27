/** Junta los cuadros que devuelve Holistic en la toma que codifica `@signs/codec`. */
import type { RawHolisticTake } from "@signs/codec";
import { bodyFrame, aspectOf } from "@signs/norm";
import type { CaptureDevice } from "@signs/schema";
import type { LiveFrame, Point } from "./types.ts";

/** Límite del formato: 20 s a 30 fps. */
export const MAX_FRAMES = 600;
const POSE_POINTS = 33;
const FACE_POINTS = 478;
const HAND_POINTS = 21;
const BLENDSHAPES = 52;

/** Un cuadro completo de Holistic: lo mismo que en vivo más la pose en metros. */
export interface HolisticFrame extends LiveFrame {
  poseWorld: Point[] | null;
}

export class TakeTooLongError extends Error {
  constructor() {
    super(`La toma pasó de ${MAX_FRAMES} cuadros. Graba una toma más corta.`);
    this.name = "TakeTooLongError";
  }
}

/** Agrega `count` puntos (x, y, z), o ceros si la capa no se detectó. */
function pushPoints(out: number[], points: Point[] | null, count: number): void {
  for (let i = 0; i < count; i++) {
    const p = points?.[i];
    out.push(p?.x ?? 0, p?.y ?? 0, p?.z ?? 0);
  }
}

/** El formato pide al menos 5 cuadros. */
export const MIN_FRAMES = 5;

export class TakeTooShortError extends Error {
  constructor() {
    super("La toma salió casi vacía. Vuelve a grabarla.");
    this.name = "TakeTooShortError";
  }
}

export class TakeRecorder {
  private readonly times: number[] = [];
  private readonly pose: number[] = [];
  private readonly poseWorld: number[] = [];
  private readonly poseVisibility: number[] = [];
  private readonly face: number[] = [];
  private readonly blendshapes: number[] = [];
  private readonly leftHand: number[] = [];
  private readonly rightHand: number[] = [];
  private readonly mask: RawHolisticTake["mask"] = { face: [], left_hand: [], right_hand: [] };

  /** `ms` es el momento del cuadro dentro del video. */
  push(frame: HolisticFrame, ms: number): void {
    if (this.times.length >= MAX_FRAMES) throw new TakeTooLongError();
    this.times.push(ms);
    pushPoints(this.pose, frame.pose, POSE_POINTS);
    pushPoints(this.poseWorld, frame.poseWorld, POSE_POINTS);
    for (let i = 0; i < POSE_POINTS; i++) this.poseVisibility.push(frame.pose?.[i]?.visibility ?? 0);
    pushPoints(this.face, frame.face, FACE_POINTS);
    for (let i = 0; i < BLENDSHAPES; i++) this.blendshapes.push(frame.face ? (frame.blendshapes[i] ?? 0) : 0);
    pushPoints(this.leftHand, frame.leftHand, HAND_POINTS);
    pushPoints(this.rightHand, frame.rightHand, HAND_POINTS);
    this.mask.face.push(frame.face !== null);
    this.mask.left_hand.push(frame.leftHand !== null);
    this.mask.right_hand.push(frame.rightHand !== null);
  }

  finish(device: CaptureDevice): RawHolisticTake {
    const frameCount = this.times.length;
    if (frameCount < MIN_FRAMES) throw new TakeTooShortError();
    const { center, scale } = bodyFrame(this.pose, aspectOf(device), 0, frameCount);
    const normPerFrame = new Float32Array(frameCount * 3);
    for (let f = 0; f < frameCount; f++) normPerFrame.set([center[f * 3], center[f * 3 + 1], scale[f]], f * 3);
    return {
      kind: "holistic",
      frameCount,
      timestampsMs: Uint32Array.from(this.times, (t) => Math.round(t - this.times[0])),
      normPerFrame,
      pose: Float64Array.from(this.pose),
      poseWorld: Float64Array.from(this.poseWorld),
      poseVisibility: Float64Array.from(this.poseVisibility),
      face: Float64Array.from(this.face),
      faceBlendshapes: Float64Array.from(this.blendshapes),
      leftHand: Float64Array.from(this.leftHand),
      rightHand: Float64Array.from(this.rightHand),
      mask: this.mask,
    };
  }
}
