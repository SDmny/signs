/** Toma grabada → cuadros del visor de esqueleto. */
import type { RawTake } from "@signs/codec";
import type { SampleDocument } from "@signs/schema";
import type { Point, SkeletonFrame } from "./synthetic.ts";

/** Trazos del rostro en la malla de 478 puntos de MediaPipe. */
const FACE = {
  outline: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 10],
  leftBrow: [336, 296, 334, 293, 300],
  rightBrow: [107, 66, 105, 63, 70],
  mouth: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 61],
} as const;

export interface TakeFrames {
  frames: SkeletonFrame[];
  fps: number;
  /** Ancho / alto de la imagen original. */
  aspect: number;
}

export function framesFromTake(doc: SampleDocument, raw: RawTake): TakeFrames {
  if (raw.kind !== "holistic") throw new Error("El visor todavía no muestra tomas de deletreo.");
  const layer = (values: Float64Array, frame: number, count: number): Point[] =>
    Array.from({ length: count }, (_, i) => [values[(frame * count + i) * 3], values[(frame * count + i) * 3 + 1]] as const);
  const { width, height } = doc.capture.device;
  const frames = Array.from({ length: raw.frameCount }, (_, f): SkeletonFrame => {
    const pose = layer(raw.pose, f, 33);
    const face = raw.mask.face[f] ? layer(raw.face, f, 478) : null;
    const line = (ids: readonly number[]) => ids.map((i) => (face as Point[])[i]);
    return {
      pose: pose.some(([x, y]) => x !== 0 || y !== 0) ? pose : null,
      leftHand: raw.mask.left_hand[f] ? layer(raw.leftHand, f, 21) : null,
      rightHand: raw.mask.right_hand[f] ? layer(raw.rightHand, f, 21) : null,
      face: face && { outline: line(FACE.outline), leftBrow: line(FACE.leftBrow), rightBrow: line(FACE.rightBrow), mouth: line(FACE.mouth) },
    };
  });
  return { frames, fps: doc.capture.extractor.fps, aspect: width / height };
}
