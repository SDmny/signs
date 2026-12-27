/** Calidad de una toma ya extraída (E01-REQ-09). */
import type { RawHolisticTake } from "@signs/codec";
import { aspectOf } from "@signs/norm";
import type { CaptureDevice } from "@signs/schema";
import { handsUp } from "./neutral.ts";
import type { Point } from "./types.ts";

export interface TakeQuality {
  fps: number;
  durationMs: number;
  /** Fracción de cuadros con cada mano, contada solo mientras se seña: con las manos abajo es normal que salgan de la imagen. */
  leftHand: number;
  rightHand: number;
  /** Fracción de todos los cuadros con rostro. */
  face: number;
  /** La toma empezó o terminó con las manos arriba: la seña puede estar cortada. */
  startsHandsUp: boolean;
  endsHandsUp: boolean;
}

/** Cuadros que se miran en cada extremo: uno solo puede ser un error de MediaPipe. */
const EDGE_FRAMES = 3;

function poseAt(take: RawHolisticTake, frame: number): Point[] {
  return Array.from({ length: 33 }, (_, i) => {
    const at = (frame * 33 + i) * 3;
    return { x: take.pose[at], y: take.pose[at + 1], z: take.pose[at + 2], visibility: take.poseVisibility[frame * 33 + i] };
  });
}

const ratio = (flags: readonly boolean[]) => (flags.length === 0 ? 0 : flags.filter(Boolean).length / flags.length);

export function takeQuality(take: RawHolisticTake, device: CaptureDevice): TakeQuality {
  const aspect = aspectOf(device);
  const up = Array.from({ length: take.frameCount }, (_, f) => handsUp(poseAt(take, f), aspect));
  const first = up.indexOf(true);
  const signing = (mask: readonly boolean[]) => ratio(first === -1 ? mask : mask.slice(first, up.lastIndexOf(true) + 1));
  const durationMs = take.timestampsMs.at(-1) ?? 0;
  return {
    fps: durationMs > 0 ? ((take.frameCount - 1) * 1000) / durationMs : 0,
    durationMs,
    leftHand: signing(take.mask.left_hand),
    rightHand: signing(take.mask.right_hand),
    face: ratio(take.mask.face),
    startsHandsUp: ratio(up.slice(0, EDGE_FRAMES)) > 0.5,
    endsHandsUp: ratio(up.slice(-EDGE_FRAMES)) > 0.5,
  };
}
