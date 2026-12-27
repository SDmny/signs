export interface Point {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

/** Lo detectado en un cuadro. Izquierda y derecha son las de la persona, no las de la imagen. */
export interface LiveFrame {
  pose: Point[] | null; // 33 puntos
  face: Point[] | null; // 478 puntos
  leftHand: Point[] | null; // 21 puntos
  rightHand: Point[] | null; // 21 puntos
  blendshapes: number[]; // 52, o vacío si no hay rostro
}

/** Índices de la pose de MediaPipe que usa este paquete. */
export const POSE = {
  nose: 0,
  leftEye: 2,
  rightEye: 5,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
} as const;
