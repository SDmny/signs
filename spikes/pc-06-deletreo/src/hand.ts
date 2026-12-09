/**
 * PC-06 · La mano dominante en un cuadro y su forma normalizada.
 *
 * Un cuadro guarda los 21 puntos de la mano (63 valores x, y, z) en
 * coordenadas "cuadradas": x se multiplica por ancho/alto para que una
 * distancia horizontal y una vertical midan lo mismo en una cámara 16:9.
 * Si la persona es zurda, x se refleja: el modelo siempre ve una mano derecha.
 */

export interface Point {
  x: number;
  y: number;
  z: number;
}

export const HAND_POINTS = 21;
export const HAND_VALUES = HAND_POINTS * 3;
const WRIST = 0;
const MIDDLE_MCP = 9; // nudillo del dedo medio

/** Un cuadro: marca de tiempo en ms y la mano dominante (o null si no se vio). */
export interface HandFrame {
  t: number;
  lm: number[] | null;
}

export interface HandDetection {
  landmarks: Point[];
  /** "Left" o "Right": con la imagen sin espejo, HandLandmarker 1.3.0 nombra la mano de la persona (PC-01). */
  label: string;
}

/** Elige la mano dominante; si solo se ve una mano, se usa esa. */
export function pickHand(hands: HandDetection[], dominant: "left" | "right"): Point[] | null {
  const wanted = dominant === "right" ? "Right" : "Left";
  const match = hands.find((h) => h.label === wanted);
  if (match) return match.landmarks;
  return hands.length === 1 ? hands[0].landmarks : null;
}

/** 63 valores del cuadro, con x en unidades de alto de imagen y reflejada para zurdos. */
export function frameValues(points: Point[], aspect: number, mirror: boolean): number[] {
  const out = new Array<number>(HAND_VALUES);
  for (let i = 0; i < HAND_POINTS; i++) {
    const p = points[i];
    out[i * 3] = (mirror ? 1 - p.x : p.x) * aspect;
    out[i * 3 + 1] = p.y;
    out[i * 3 + 2] = (mirror ? -p.z : p.z) * aspect;
  }
  return out;
}

/** Tamaño de la palma: distancia de la muñeca al nudillo del medio (en x, y). */
export function palmSize(lm: ArrayLike<number>): number {
  const dx = lm[MIDDLE_MCP * 3] - lm[WRIST * 3];
  const dy = lm[MIDDLE_MCP * 3 + 1] - lm[WRIST * 3 + 1];
  return Math.hypot(dx, dy);
}

export function wrist(lm: ArrayLike<number>): [number, number] {
  return [lm[WRIST * 3], lm[WRIST * 3 + 1]];
}

/**
 * Forma de la mano: cada punto respecto a la muñeca, dividido entre el tamaño de la palma.
 * No depende de dónde está la mano ni de qué tan cerca de la cámara, pero sí de
 * hacia dónde apunta (en LSM la orientación distingue letras).
 */
export function shape(lm: ArrayLike<number>, out: Float32Array = new Float32Array(HAND_VALUES), offset = 0): Float32Array {
  const palm = palmSize(lm);
  const [wx, wy] = wrist(lm);
  const wz = lm[2];
  if (palm < 1e-6) {
    out.fill(0, offset, offset + HAND_VALUES);
    return out;
  }
  for (let i = 0; i < HAND_POINTS; i++) {
    out[offset + i * 3] = (lm[i * 3] - wx) / palm;
    out[offset + i * 3 + 1] = (lm[i * 3 + 1] - wy) / palm;
    out[offset + i * 3 + 2] = (lm[i * 3 + 2] - wz) / palm;
  }
  return out;
}

/** Distancia media entre dos formas (por punto); sirve para saber si la mano cambió de letra. */
export function shapeDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const sa = shape(a);
  const sb = shape(b);
  let sum = 0;
  for (let i = 0; i < HAND_POINTS; i++) {
    sum += Math.hypot(sa[i * 3] - sb[i * 3], sa[i * 3 + 1] - sb[i * 3 + 1], sa[i * 3 + 2] - sb[i * 3 + 2]);
  }
  return sum / HAND_POINTS;
}
