/**
 * Recorte de la cabeza para FaceLandmarker. Su detector reduce la imagen a 128 × 128: con encuadre
 * de cabeza a cadera a 1280 × 720 el rostro mide unos 10 pixeles y no lo encuentra. Como la pose ya
 * dice dónde está la cabeza, se le da solo esa parte (Holistic hace lo mismo por dentro).
 */
import { POSE, type Point } from "./types.ts";

/** Cuadrado en pixeles de la imagen. */
export interface Square {
  x: number;
  y: number;
  size: number;
}

const SHOULDERS_TO_CROP = 1.6;
const EARS_TO_CROP = 3.5; // de perfil los hombros se ven juntos; las orejas dan el tamaño mínimo
const MIN_SIZE = 64;
/** Cuánto puede moverse o crecer la cabeza sin cambiar el recorte: si cambiara en cada cuadro, MediaPipe perdería el seguimiento. */
const TOLERANCE = 0.15;

export function faceCrop(pose: Point[], width: number, height: number, previous: Square | null): Square {
  const px = (a: Point, b: Point) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  const size = Math.max(
    MIN_SIZE,
    SHOULDERS_TO_CROP * px(pose[POSE.leftShoulder], pose[POSE.rightShoulder]),
    EARS_TO_CROP * px(pose[POSE.leftEar], pose[POSE.rightEar]),
  );
  const cx = pose[POSE.nose].x * width;
  const cy = pose[POSE.nose].y * height;
  if (previous) {
    const moved = Math.hypot(previous.x + previous.size / 2 - cx, previous.y + previous.size / 2 - cy);
    if (moved < TOLERANCE * previous.size && Math.abs(size - previous.size) < TOLERANCE * previous.size) return previous;
  }
  return { x: cx - size / 2, y: cy - size / 2, size };
}

/** Puntos de 0 a 1 en el recorte → puntos de 0 a 1 en la imagen completa. `z` va en la escala de `x`. */
export function fromCrop(points: Point[], { x, y, size }: Square, width: number, height: number): Point[] {
  return points.map((p) => ({ ...p, x: (x + p.x * size) / width, y: (y + p.y * size) / height, z: (p.z * size) / width }));
}
