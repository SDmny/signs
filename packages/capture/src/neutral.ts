/**
 * Pose neutra (las dos manos abajo): dice cuándo terminó la seña y si la toma empezó o acabó con
 * las manos arriba. Las reglas vienen de PC-04 (`spikes/pc-04-onnx/web/src/segment.ts`).
 */
import { POSE, type Point } from "./types.ts";

/** Una muñeca está «abajo» si queda a más de 1.4 anchos de hombros por debajo de ellos. */
const DROP = 1.4;
const MIN_VISIBILITY = 0.5;
/** Con las manos abajo este tiempo después de señar, la toma termina sola. */
export const NEUTRAL_HOLD_MS = 500;
/** Con las manos arriba menos de esto no hubo seña: un ajuste de postura no debe cerrar la toma. */
const MIN_SIGN_MS = 400;

/** ¿Alguna mano está arriba? `aspect` es ancho / alto de la imagen. Sin pose cuenta como abajo. */
export function handsUp(pose: Point[] | null, aspect: number): boolean {
  if (!pose) return false;
  const left = pose[POSE.leftShoulder];
  const right = pose[POSE.rightShoulder];
  const width = Math.hypot((left.x - right.x) * aspect, left.y - right.y);
  if (width < 1e-6) return false;
  const shoulders = (left.y + right.y) / 2;
  return [pose[POSE.leftWrist], pose[POSE.rightWrist]].some((w) => (w.visibility ?? 1) >= MIN_VISIBILITY && w.y - shoulders < DROP * width);
}

/** Recibe la pose mientras se graba y avisa cuando la persona ya señó y bajó las manos. */
export class NeutralStop {
  private upSince: number | null = null;
  private downSince: number | null = null;
  private signed = false;

  /** Devuelve `true` cuando la toma debe terminar. */
  push(at: number, up: boolean): boolean {
    if (up) {
      this.upSince ??= at;
      this.downSince = null;
      if (at - this.upSince >= MIN_SIGN_MS) this.signed = true;
      return false;
    }
    this.upSince = null;
    this.downSince ??= at;
    return this.signed && at - this.downSince >= NEUTRAL_HOLD_MS;
  }
}
